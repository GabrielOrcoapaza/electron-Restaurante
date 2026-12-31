import React, { useState, useEffect, useRef, useMemo } from "react";
import {
    useQuery,
    useMutation,
    useLazyQuery,
    useApolloClient,
} from "@apollo/client";
import { useAuth } from "../../hooks/useAuth";
import { useUserPermissions } from "../../hooks/useUserPermissions";
import { useWebSocket } from "../../context/WebSocketContext";
import { useToast } from "../../context/ToastContext";
import YapeReceiptPicker from "../../components/YapeReceiptPicker";
import { applyReceiptToRow, receiptIdOf, trimRowsToDue } from "../../utils/yape";
import { useResponsive } from "../../hooks/useResponsive";
import {
    getBranchIgvPercentage,
    getBranchTaxAffectationType,
} from "../../utils/getBranchIgvPercentage";
import type { Table } from "../../types/table";
import {
    CREATE_ISSUED_DOCUMENT,
    CHANGE_OPERATION_TABLE,
    CHANGE_OPERATION_USER,
    TRANSFER_ITEMS,
    CANCEL_OPERATION_DETAIL,
    UPDATE_TABLE_STATUS,
    CANCEL_OPERATION,
    PRINT_PARTIAL_PRECUENTA,
    CREATE_PERSON,
    RELEASE_TABLE_SESSION_LOCK,
} from "../../graphql/mutations";
import {
    GET_DOCUMENTS,
    GET_CASH_REGISTERS,
    GET_SERIALS_BY_DOCUMENT,
    GET_OPERATION_BY_ID_FOR_CASH,
    GET_FLOORS_BY_BRANCH,
    GET_TABLES_BY_FLOOR,
    GET_PERSONS_BY_BRANCH,
    GET_USERS_BY_BRANCH_LIGHT,
    SEARCH_PERSON_BY_DOCUMENT,
    GET_ACTIVE_PROMOTIONS,
} from "../../graphql/queries";
import ClientSearchBar from "../../components/ClientSearchBar";
import {
    formatLocalDateYYYYMMDD,
    formatLocalTimeHHMMSS,
    formatInstantISO,
} from "../../utils/localDateTime";
import { invokeLocalIssuedDocumentPrint } from "../../utils/localDocumentPrint";
import { unitValueFromInclusivePrice } from "../../utils/taxAmounts";
import {
    promotionBadgeLabel,
    findBadgePromotion,
} from "../../utils/promotionUtils";
import type { IPromotion } from "../../types/promotions";
import type { DocumentPreviewAction } from "../../utils/issuedDocumentPrintWithPreview";
import { DocumentPrintPreviewModal } from "../../components/DocumentPrintPreviewModal";
import { isElectronRenderer } from "../../utils/electronPrint";
import {
    useTableSessionLock,
    isTableSessionLockApiEnabled,
    releaseTableSessionLockImmediately,
} from "../../hooks/useTableSessionLock";
import { fetchSystemPrinters } from "../../utils/systemPrinters";
import {
    getIntegratedPrinterCashUiEnabled,
    getLocalTicketPrinterStorage,
} from "../../utils/localPrinterPreference";
import { normalizeGraphQLId } from "../../utils/sanitizeGraphQLVariables";
import { resolveClientDeviceIdForPrint } from "../../utils/deviceIdForPrint";
import {
    filterPersonsForCustomerSearch,
    logPersonSearchResult,
} from "../../utils/clientSearchUtils";
import { buildTipGraphqlPayments } from "../../utils/buildTipGraphqlPayments";
import {
    isBoletaDocumentCode,
    isFacturaDocumentCode,
    isSunatBillableDocumentCode,
    saleDocumentSlotFromDoc,
} from "../../utils/sunatDocumentCodes";

function isFacturaPayDocument(doc: { code?: unknown } | null | undefined) {
    return (
        isFacturaDocumentCode(doc?.code) ||
        saleDocumentSlotFromDoc(doc) === "F"
    );
}

function isBoletaPayDocument(doc: { code?: unknown } | null | undefined) {
    return (
        isBoletaDocumentCode(doc?.code) ||
        saleDocumentSlotFromDoc(doc) === "B"
    );
}

type CashPayProps = {
    table: Table | null;
    onBack: () => void;
    /** Atajo a order.tsx con los productos de la orden activa (inverso del botón Caja). */
    onOpenOrder?: (table: Table) => void;
    onPaymentSuccess?: () => void;
    onTableChange?: (newTable: Table) => void;
};

const currencyFormatter = new Intl.NumberFormat("es-PE", {
    style: "currency",
    currency: "PEN",
    minimumFractionDigits: 2,
});

/** Evita artefactos de punto flotante (ej. 9.560000000000002) en montos de pago. */
const roundMoney2 = (n: number): number =>
    Math.round((Number(n) || 0) * 100) / 100;

const parsePromoInfo = (
    promoInfo: string | null | undefined,
): { discount: number; promotionName: string | null } => {
    if (!promoInfo) return { discount: 0, promotionName: null };
    try {
        const parsed = JSON.parse(promoInfo);
        return {
            discount: typeof parsed.discount === "number" ? parsed.discount : 0,
            promotionName: parsed.promotionName || null,
        };
    } catch {
        return { discount: 0, promotionName: null };
    }
};

/** Descuento de la línea prorrateado según cantidad visible (pagos parciales / split). */
const getDetailLineDiscount = (detail: any): number => {
    const { discount } = parsePromoInfo(detail?.promoInfo);
    if (!discount) return 0;
    const originalQty =
        Number(detail?.originalQuantity ?? detail?.quantity) || 0;
    const currentQty = Number(detail?.quantity) || 0;
    if (originalQty <= 0 || currentQty <= 0) return 0;
    return roundMoney2((discount * currentQty) / originalQty);
};

const getDetailPromotionName = (detail: any): string | null =>
    parsePromoInfo(detail?.promoInfo).promotionName;

/** Coincide con PAYMENT_METHODS en backend (Django). */
const PAYMENT_METHODS: { value: string; label: string }[] = [
    { value: "CASH", label: "Efectivo" },
    { value: "YAPE", label: "Yape" },
    { value: "PLIN", label: "Plin" },
    { value: "CARD", label: "Tarjeta" },
    { value: "TRANSFER", label: "Transferencia Bancaria" },
    { value: "RAPPI", label: "Rappi" },
    { value: "PEDIDO_YA", label: "Pedido Ya" },
    { value: "LLAMA_FOOD", label: "LlamaFood" },
    {
        value: "CREDITO",
        label: "Crédito",
    },
    { value: "OTROS", label: "Otros" },
];

const paymentMethodSendsReference = (method: string): boolean =>
    method === "YAPE" ||
    method === "PLIN" ||
    method === "TRANSFER" ||
    method === "OTROS";

const CashPay: React.FC<CashPayProps> = ({
    table,
    onBack,
    onOpenOrder,
    onPaymentSuccess,
    onTableChange,
}) => {
    const {
        companyData,
        user,
        getDeviceId,
        getMacAddress,
        updateTableInContext,
    } = useAuth();
    const { hasPermission } = useUserPermissions();
    const canVoidInCashPay =
        hasPermission("cash.view") || hasPermission("cash.void");
    const { sendMessage, subscribe } = useWebSocket();
    const apolloClient = useApolloClient();
    const { showToast } = useToast();
    const { breakpoint, isStackedLayout, width: viewportWidth } =
        useResponsive();

    useTableSessionLock({
        tableId: table?.id,
        userId: user?.id ? String(user.id) : undefined,
        enabled: Boolean(table?.id && user?.id),
        onLockDenied: (msg) => {
            showToast(msg, "error");
            onBack();
        },
    });

    const isXs = breakpoint === "xs";
    const isNarrow = isStackedLayout;
    /** Barra de acciones: en laptops/POS el ancho útil es menor que el breakpoint global. */
    const isToolbarNarrow = isStackedLayout || viewportWidth < 1400;
    const isElectron = isElectronRenderer();

    const cashModalOverlayClass =
        "fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4";
    const cashModalPanelClass =
        "w-full max-w-[300px] rounded-lg border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
    const cashModalPanelWideClass =
        "w-full max-w-[380px] rounded-lg border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
    const cashModalTitleClass =
        "mb-3 text-base font-semibold text-slate-900 dark:text-slate-100";
    const cashModalTextClass =
        "mb-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400";
    const cashModalLabelClass = [
        "mb-1",
        "block",
        "text-xs",
        "font-semibold",
        "text-slate-700",
        "dark:text-slate-300",
    ].join(" ");
    const cashModalSelectClass =
        "mb-2 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100";
    const cashModalTextareaClass =
        "mb-4 w-full min-h-[72px] resize-y rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500";
    const cashModalActionsClass = "flex gap-2";
    const cashModalBtnSecondaryClass =
        "flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700";
    const cashModalBtnPrimaryClass =
        "flex-1 rounded-md bg-sky-600 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-sky-700 dark:bg-sky-600 dark:hover:bg-sky-500";
    const cashModalBtnDangerClass =
        "flex-1 rounded-md bg-red-600 px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-slate-400 dark:disabled:bg-slate-600";

    /**
     * device_id para impresión/backend: MAC en Electron (SumApp), getDeviceId() como respaldo.
     */
    const getDeviceIdOrMac = async (): Promise<string> =>
        resolveClientDeviceIdForPrint({
            getMacAddress,
            getDeviceId,
            logPrefix: "[PAGO]",
        });

    // Solo para diferentes tamaños de pantalla de PC (desktop)
    // lg: 1024px-1279px, xl: 1280px-1535px, 2xl: >=1536px
    const isSmallDesktop = breakpoint === "lg"; // 1024px - 1279px

    const [selectedCashRegisterId, setSelectedCashRegisterId] =
        useState<string>("");
    const [selectedClientId, setSelectedClientId] = useState<string>("");
    const [selectedClientSnapshot, setSelectedClientSnapshot] = useState<{
        id: string;
        name: string;
        documentType: string;
        documentNumber: string;
        email?: string;
        phone?: string;
        address?: string;
    } | null>(null);
    const [showCreateClientModal, setShowCreateClientModal] = useState(false);
    const [showEditClientModal, setShowEditClientModal] = useState(false);
    const [clientSearchTerm, setClientSearchTerm] = useState("");
    /** Tras elegir Factura, el buscador solo admite RUC hasta tener cliente válido. */
    const [requireRucClient, setRequireRucClient] = useState(false);
    /** Evita cargar toda la lista de personas al abrir caja (suele ser la query más pesada). */
    const [enableBranchClientsQuery, setEnableBranchClientsQuery] =
        useState(false);

    // Estado para múltiples pagos
    type Payment = {
        id: string;
        method: string;
        amount: number;
        referenceNumber: string;
        yapeReceiptId?: string | null;
    };
    /** Al cobrar por partes, el cajero elige en cuál se descuenta el adelanto de la reserva. */
    const [useDepositInPart, setUseDepositInPart] = useState(false);
    const [payments, setPayments] = useState<Payment[]>([
        { id: "1", method: "CASH", amount: 0, referenceNumber: "" },
    ]);

    type TipLine = {
        id: string;
        method: string;
        amount: number;
        referenceNumber: string;
    };
    const [tipLines, setTipLines] = useState<TipLine[]>([
        { id: "tip-1", method: "CASH", amount: 0, referenceNumber: "" },
    ]);
    const [tipWaiterId, setTipWaiterId] = useState("");
    const [tipSectionOpen, setTipSectionOpen] = useState(false);

    const [isProcessing, setIsProcessing] = useState(false);
    const [discountAmount, setDiscountAmount] = useState<number>(0);
    const [discountPercent, setDiscountPercent] = useState<number>(0);
    const isProcessingRef = useRef(false);
    const isPrintPreviewOpenRef = useRef(false);
    const [cashDocPreview, setCashDocPreview] = useState<{
        title: string;
    } | null>(null);
    const cashDocPreviewResolverRef = useRef<
        ((action: DocumentPreviewAction) => void) | null
    >(null);
    const [itemAssignments, setItemAssignments] = useState<
        Record<string, boolean>
    >({});
    /** IDs de detalle ya vistos en la operación actual (para marcar solo ítems nuevos). */
    const knownDetailIdsRef = useRef<Set<string>>(new Set());
    /** Sesión mesa+operación ya aplicada en checkboxes (evita reset espurio 5 vs "5"). */
    const lastAppliedCashSessionKeyRef = useRef<string | null>(null);
    const operationWsRefetchDebounceRef = useRef<ReturnType<
        typeof setTimeout
    > | null>(null);
    const [modifiedDetails, setModifiedDetails] = useState<any[]>([]);
    const [showChangeTableModal, setShowChangeTableModal] = useState(false);
    const [selectedFloorId, setSelectedFloorId] = useState<string>("");
    const [selectedTableId, setSelectedTableId] = useState<string>("");
    const [showChangeUserModal, setShowChangeUserModal] = useState(false);
    const [selectedUserId, setSelectedUserId] = useState<string>("");
    const [showTransferPlatesModal, setShowTransferPlatesModal] =
        useState(false);
    const [selectedTransferFloorId, setSelectedTransferFloorId] =
        useState<string>("");
    const [selectedTransferTableId, setSelectedTransferTableId] =
        useState<string>("");
    const [showCancelOperationModal, setShowCancelOperationModal] =
        useState(false);
    const [cancellationReason, setCancellationReason] = useState<string>("");
    const [detailCancellationReason, setDetailCancellationReason] =
        useState<string>("");
    const [pendingDeleteItem, setPendingDeleteItem] = useState<{
        detailId: string;
        originalId: string;
        isSplit: boolean;
        productLabel: string;
        /** Varios renglones de UI comparten el mismo detalle de BD (divisiones) o fila hija: solo quitar la cantidad de esta fila */
        removalIsPartial: boolean;
        rowQuantity: number;
    } | null>(null);
    const [isRemovingItem, setIsRemovingItem] = useState(false);

    /** Impresora del equipo para ticket cuando el backend devuelve print_locally (nombre `name` de Chromium). */
    const [selectedLocalPrinterName] = useState(() =>
        getLocalTicketPrinterStorage(),
    );

    /**
     * Preferencia solo en este equipo (localStorage). Actívala en Configuración → Impresoras locales
     * si esta caja usa impresora USB/integrada; no requiere cambios en el backend.
     */
    const [showLocalPrinterPicker, setShowLocalPrinterPicker] = useState(() =>
        getIntegratedPrinterCashUiEnabled(),
    );

    useEffect(() => {
        const sync = () =>
            setShowLocalPrinterPicker(getIntegratedPrinterCashUiEnabled());
        window.addEventListener("sumapp-integrated-printer-cash-ui", sync);
        window.addEventListener("storage", sync);
        return () => {
            window.removeEventListener(
                "sumapp-integrated-printer-cash-ui",
                sync,
            );
            window.removeEventListener("storage", sync);
        };
    }, []);

    useEffect(() => {
        if (!showLocalPrinterPicker || !table?.currentOperationId) return;
        (async () => {
            try {
                await fetchSystemPrinters();
            } catch (e) {
                console.warn("Error fetching printers", e);
            }
        })();
    }, [table?.currentOperationId, showLocalPrinterPicker]);

    const operationIdFromTable = normalizeGraphQLId(table?.currentOperationId);

    const tableSessionKey = useMemo(() => {
        if (table?.id == null) return null;
        const tableId = String(table.id);
        return operationIdFromTable
            ? `${tableId}:${operationIdFromTable}`
            : tableId;
    }, [table?.id, operationIdFromTable]);

    const {
        data: dataOperation,
        loading: operationLoading,
        refetch,
    } = useQuery(GET_OPERATION_BY_ID_FOR_CASH, {
        variables: {
            operationId: operationIdFromTable as string,
        },
        skip: !operationIdFromTable,
        fetchPolicy: "network-only",
    });

    const operation = dataOperation?.operationById;

    const branchTipsEnabled = Boolean(companyData?.branch?.tipsEnabled);
    const branchSuggestedTipPercent =
        companyData?.branch?.suggestedTipPercent != null
            ? Number(companyData.branch.suggestedTipPercent)
            : null;
    const branchTipDefaultMode =
        companyData?.branch?.tipDefaultRecipientMode ?? "OPERATION_WAITER";
    /** Como en SumApp: documentos, cajas y promos solo después de tener la operación. */
    const operationReady = Boolean(operation?.id);

    const branchId = normalizeGraphQLId(companyData?.branch?.id);

    const { data: documentsData } = useQuery(GET_DOCUMENTS, {
        variables: { branchId: branchId as string },
        skip: !branchId || !operationReady,
        fetchPolicy: "cache-and-network",
    });

    const { data: cashRegistersData } = useQuery(GET_CASH_REGISTERS, {
        variables: { branchId: branchId as string },
        skip: !branchId || !operationReady,
        fetchPolicy: "cache-and-network",
    });

    const { data: floorsData } = useQuery(GET_FLOORS_BY_BRANCH, {
        variables: { branchId: branchId as string },
        skip: !branchId || !showChangeTableModal,
        fetchPolicy: "network-only",
    });

    const { data: tablesData } = useQuery(GET_TABLES_BY_FLOOR, {
        variables: { floorId: selectedFloorId },
        skip: !normalizeGraphQLId(selectedFloorId),
        fetchPolicy: "network-only",
    });

    const { data: transferFloorsData } = useQuery(GET_FLOORS_BY_BRANCH, {
        variables: { branchId: branchId as string },
        skip: !branchId || !showTransferPlatesModal,
        fetchPolicy: "network-only",
    });

    const { data: transferTablesData } = useQuery(GET_TABLES_BY_FLOOR, {
        variables: { floorId: selectedTransferFloorId },
        skip: !normalizeGraphQLId(selectedTransferFloorId),
        fetchPolicy: "network-only",
    });

    const { data: clientsData, refetch: refetchClients } = useQuery(
        GET_PERSONS_BY_BRANCH,
        {
            variables: { branchId: branchId as string },
            skip: !branchId || !enableBranchClientsQuery,
            fetchPolicy: "cache-and-network",
        },
    );

    const { data: usersData } = useQuery(GET_USERS_BY_BRANCH_LIGHT, {
        variables: {
            branchId: branchId as string,
            includeInactive: false,
        },
        skip: !branchId || (!showChangeUserModal && !branchTipsEnabled),
        fetchPolicy: "network-only",
    });

    const [searchPersonByDocument, { loading: sunatSearchLoading }] =
        useLazyQuery(SEARCH_PERSON_BY_DOCUMENT, {
            fetchPolicy: "network-only",
        });
    const [fetchSerialsForDocument] = useLazyQuery(GET_SERIALS_BY_DOCUMENT, {
        fetchPolicy: "network-only",
    });
    const [createPersonMutation] = useMutation(CREATE_PERSON);
    const [createIssuedDocumentMutation] = useMutation(CREATE_ISSUED_DOCUMENT);
    const [changeOperationTableMutation] = useMutation(CHANGE_OPERATION_TABLE);
    const [changeOperationUserMutation] = useMutation(CHANGE_OPERATION_USER);
    const { data: promotionsData } = useQuery(GET_ACTIVE_PROMOTIONS, {
        variables: { branchId: branchId as string },
        skip: !branchId || !operationReady,
        fetchPolicy: "cache-and-network",
    });
    const [transferItemsMutation] = useMutation(TRANSFER_ITEMS);
    const [releaseTableSessionLockMutation] = useMutation(
        RELEASE_TABLE_SESSION_LOCK,
    );

    const releaseOriginTableSessionLock = async (
        tableId?: string | number | null,
    ) => {
        const tid =
            tableId != null && String(tableId).trim() !== ""
                ? String(tableId)
                : table?.id
                  ? String(table.id)
                  : null;
        const uid = user?.id ? String(user.id) : undefined;
        if (!tid || !uid || !isTableSessionLockApiEnabled()) return;
        try {
            await releaseTableSessionLockImmediately(
                releaseTableSessionLockMutation,
                tid,
                uid,
            );
        } catch (error) {
            console.error("Error al liberar candado de mesa origen:", error);
        }
    };

    const notifyTableStatusUpdate = (updatedTable: {
        id: string | number;
        status?: string | null;
        currentOperationId?: string | number | null;
        occupiedById?: string | number | null;
        userName?: string | null;
    }) => {
        sendMessage({
            type: "table_status_update",
            table_id: updatedTable.id,
            status: updatedTable.status ?? "AVAILABLE",
            current_operation_id: updatedTable.currentOperationId ?? null,
            occupied_by_user_id: updatedTable.occupiedById ?? null,
            waiter_name: updatedTable.userName ?? null,
        });
        setTimeout(() => {
            sendMessage({ type: "table_update_request" });
        }, 500);
    };
    const [cancelOperationDetailMutation] = useMutation(
        CANCEL_OPERATION_DETAIL,
    );
    const [updateTableStatusMutation] = useMutation(UPDATE_TABLE_STATUS);
    const [cancelOperationMutation] = useMutation(CANCEL_OPERATION);
    const [printPartialPrecuentaMutation] = useMutation(
        PRINT_PARTIAL_PRECUENTA,
    );

    const notifyTableUpdate = (
        tableId: string,
        status: string,
        currentOperationId?: string | number | null,
        occupiedById?: string | number | null,
        waiterName?: string | null,
    ) => {
        setTimeout(() => {
            sendMessage({
                type: "table_status_update",
                table_id: tableId,
                status: status,
                current_operation_id: currentOperationId || null,
                occupied_by_user_id: occupiedById || null,
                waiter_name: waiterName || null,
            });
            setTimeout(() => {
                sendMessage({ type: "table_update_request" });
            }, 500);
        }, 300);
    };

    const isOperationLoading =
        Boolean(operationIdFromTable) && !operation && operationLoading;

    useEffect(() => {
        const currentTableId =
            table?.id != null ? String(table.id) : null;
        const currentOperationId = normalizeGraphQLId(
            operation?.id ?? operationIdFromTable,
        );

        const wsOperationIdFromMessage = (
            message: Record<string, unknown>,
        ): string | null => {
            const fromRoot = message.operation_id ?? message.operationId;
            if (fromRoot != null && String(fromRoot).trim() !== "") {
                return String(fromRoot);
            }
            const op = message.operation;
            if (op && typeof op === "object") {
                const nested = (op as Record<string, unknown>).id;
                if (nested != null && String(nested).trim() !== "") {
                    return String(nested);
                }
            }
            return null;
        };

        const matchesCurrentOperation = (
            message: Record<string, unknown>,
        ): boolean => {
            if (!currentOperationId) return false;
            const wsOpId = normalizeGraphQLId(wsOperationIdFromMessage(message));
            return (
                wsOpId != null &&
                String(wsOpId) === String(currentOperationId)
            );
        };

        const scheduleOperationRefetch = () => {
            if (!currentOperationId) return;
            if (operationWsRefetchDebounceRef.current) {
                clearTimeout(operationWsRefetchDebounceRef.current);
            }
            operationWsRefetchDebounceRef.current = setTimeout(() => {
                operationWsRefetchDebounceRef.current = null;
                void refetch({ fetchPolicy: "network-only" });
            }, 400);
        };

        const unsubscribeOperationCancelled = subscribe(
            "operation_cancelled",
            (message: any) => {
                if (matchesCurrentOperation(message)) scheduleOperationRefetch();
            },
        );
        const unsubscribeOperationStatusUpdate = subscribe(
            "operation_status_update",
            (message: any) => {
                if (matchesCurrentOperation(message)) scheduleOperationRefetch();
            },
        );
        const unsubscribeOperationUpdate = subscribe(
            "operation_update",
            (message: any) => {
                if (matchesCurrentOperation(message)) scheduleOperationRefetch();
            },
        );
        const unsubscribeTableUpdate = subscribe(
            "table_update",
            (message: any) => {
                const wsTableId = message.table_id ?? message.tableId;
                if (
                    currentTableId &&
                    wsTableId != null &&
                    String(wsTableId) === currentTableId
                ) {
                    scheduleOperationRefetch();
                }
            },
        );
        const unsubscribeKitchenItemUpdate = subscribe(
            "kitchen_item_update",
            (message: any) => {
                if (matchesCurrentOperation(message)) scheduleOperationRefetch();
            },
        );

        return () => {
            if (operationWsRefetchDebounceRef.current) {
                clearTimeout(operationWsRefetchDebounceRef.current);
                operationWsRefetchDebounceRef.current = null;
            }
            unsubscribeOperationCancelled();
            unsubscribeOperationStatusUpdate();
            unsubscribeOperationUpdate();
            unsubscribeTableUpdate();
            unsubscribeKitchenItemUpdate();
        };
    }, [
        subscribe,
        operation?.id,
        operationIdFromTable,
        table?.id,
        refetch,
    ]);

    const documents = (documentsData?.documentsByBranch || []).filter(
        (doc: any) => doc.isActive !== false,
    );

    // Derive promotion categories
    const activePromotions = (promotionsData?.activePromotions ||
        []) as IPromotion[];
    const allClients = (clientsData?.personsByBranch || []).filter(
        (person: any) => !person.isSupplier && person.isActive !== false,
    );

    const selectedClient =
        allClients.find((c: any) => c.id === selectedClientId) ??
        (selectedClientSnapshot?.id === selectedClientId
            ? selectedClientSnapshot
            : undefined);

    const selectClient = (client: {
        id: string;
        name?: string | null;
        documentType?: string | null;
        documentNumber?: string | null;
        email?: string | null;
        phone?: string | null;
        address?: string | null;
    }) => {
        setSelectedClientId(client.id);
        setClientSearchTerm(client.name || "");
        setSelectedClientSnapshot({
            id: client.id,
            name: client.name || "",
            documentType: client.documentType || "DNI",
            documentNumber: client.documentNumber || "",
            email: client.email || undefined,
            phone: client.phone || undefined,
            address: client.address || undefined,
        });
    };

    const clearClientSelection = () => {
        setSelectedClientId("");
        setClientSearchTerm("");
        setSelectedClientSnapshot(null);
    };

    /** Orden: nota / otros, boleta (03), factura (01) — coincide con el flujo típico de caja. */
    const payDocumentsOrdered = useMemo(() => {
        const weight = (d: any) =>
            isFacturaPayDocument(d) ? 3 : isBoletaPayDocument(d) ? 2 : 1;
        return [...documents].sort((a, b) => weight(a) - weight(b));
    }, [documents]);

    const payDocumentButtonLabel = (doc: any) => {
        if (isFacturaPayDocument(doc)) return "Factura";
        if (isBoletaPayDocument(doc)) return "Boleta";
        return doc.description || "Documento";
    };

    const filteredClients = filterPersonsForCustomerSearch(
        allClients,
        clientSearchTerm,
        { isFactura: requireRucClient },
    );

    const cashRegisters = cashRegistersData?.cashRegistersByBranch || [];

    const igvPercentage = getBranchIgvPercentage(companyData);
    const branchTaxAffectationType = getBranchTaxAffectationType(companyData);

    const getFacturedItemsFromStorage = (
        operationId: string,
    ): Map<string, number> => {
        try {
            const storageKey = `factured_items_${operationId}`;
            const storedData = sessionStorage.getItem(storageKey);
            if (storedData) {
                const parsed = JSON.parse(storedData);
                const map = new Map<string, number>();
                Object.entries(parsed).forEach(([key, value]) => {
                    map.set(String(key), Number(value) || 0);
                });
                return map;
            }
        } catch (error) {
            console.warn(error);
        }
        return new Map<string, number>();
    };

    const saveFacturedItemsToStorage = (
        operationId: string,
        facturedItemsMap: Map<string, number>,
    ) => {
        try {
            const storageKey = `factured_items_${operationId}`;
            const existingData = getFacturedItemsFromStorage(operationId);
            facturedItemsMap.forEach((quantity, detailId) => {
                const existingQty = existingData.get(detailId) || 0;
                existingData.set(detailId, existingQty + quantity);
            });
            const dataToStore: Record<string, number> = {};
            existingData.forEach((value, key) => {
                dataToStore[key] = value;
            });
            sessionStorage.setItem(storageKey, JSON.stringify(dataToStore));
        } catch (error) {
            console.warn(error);
        }
    };

    /** Comprobantes que ya no deben restar cantidad “facturada” (reapertura tras anulación, etc.). */
    const isIssuedItemActiveForDebt = (item: any): boolean => {
        const st = item?.issuedDocument?.billingStatus;
        if (st == null) return true;
        const excluded = new Set([
            "CANCELLED",
            "PROCESSING_CANCELLATION",
            "CANCELLATION_PENDING",
            "CANCELLATION_ERROR",
            "REJECTED",
            "ERROR",
        ]);
        return !excluded.has(String(st).toUpperCase());
    };

    const filterCanceledDetails = (details: any[], operationId?: string) => {
        if (!details || !Array.isArray(details)) return [];
        const facturedItemsMap = operationId
            ? getFacturedItemsFromStorage(operationId)
            : new Map<string, number>();
        const adjustedDetails: any[] = [];
        details.forEach((detail: any) => {
            const isCanceled =
                detail.isCanceled === true ||
                detail.isCanceled === 1 ||
                String(detail.isCanceled).toLowerCase() === "true";
            if (isCanceled) return;
            const detailId = String(detail.id);
            const originalQuantity = Number(detail.quantity) || 0;
            const paidFromStorage = facturedItemsMap.get(detailId);
            const quantityFacturedBackend = (detail.issuedItems || [])
                .filter(isIssuedItemActiveForDebt)
                .reduce(
                    (sum: number, item: any) =>
                        sum + (Number(item.quantity) || 0),
                    0,
                );
            let remainingQty: number;
            if (detailId.includes("-split-")) {
                remainingQty = originalQuantity;
            } else if (paidFromStorage !== undefined) {
                remainingQty = originalQuantity - paidFromStorage;
            } else {
                remainingQty = originalQuantity - quantityFacturedBackend;
            }
            if (remainingQty <= 0) return;
            adjustedDetails.push({
                ...detail,
                quantity: remainingQty,
                remainingQuantity: remainingQty,
                originalQuantity,
            });
        });
        return adjustedDetails;
    };

    const getRealOperationDetailId = (detail: any): string | null => {
        if (!detail) return null;
        let realId: string | null = null;
        if (detail.originalDetailId) {
            realId = String(detail.originalDetailId);
        } else if (String(detail.id).includes("-split-")) {
            realId = String(detail.id).split("-split-")[0];
        } else {
            realId = String(detail.id);
        }
        if (realId && !/^\d+$/.test(realId)) {
            console.error(
                `getRealOperationDetailId: ID no numérico: "${realId}"`,
            );
            return null;
        }
        return realId;
    };

    const detailsToUse =
        modifiedDetails.length > 0
            ? modifiedDetails
            : filterCanceledDetails(operation?.details || [], operation?.id);
    const selectedDetailIds = Object.keys(itemAssignments).filter(
        (id) => itemAssignments[id],
    );
    const detailsForTotal =
        selectedDetailIds.length > 0
            ? detailsToUse.filter((detail: any) =>
                  selectedDetailIds.includes(String(detail.id)),
              )
            : detailsToUse;

    // Optimize expensive calculations by moving them out of render path
    const calculatedValues = useMemo(() => {
        const grossTotal = detailsForTotal.reduce((sum: number, detail: any) => {
            const quantity = Number(detail.quantity) || 0;
            const unitPrice = Number(detail.unitPrice) || 0;
            return sum + quantity * unitPrice;
        }, 0);
        const itemsPromoDiscount = roundMoney2(
            detailsForTotal.reduce(
                (sum: number, detail: any) => sum + getDetailLineDiscount(detail),
                0,
            ),
        );
        const totalAfterItemDiscount = Math.max(0, grossTotal - itemsPromoDiscount);
        const discountPct = Number(discountPercent) || 0;
        const globalDiscount = Math.max(
            0,
            discountPct > 0
                ? roundMoney2((totalAfterItemDiscount * discountPct) / 100)
                : Number(discountAmount) || 0,
        );
        const totalToPay = Math.max(0, totalAfterItemDiscount - globalDiscount);
        const igvDecimal = igvPercentage / 100;
        const subtotal = parseFloat(
            (Math.round((totalToPay / (1 + igvDecimal)) * 100) / 100).toFixed(2),
        );
        const igvAmount = parseFloat(
            (Math.round((totalToPay - subtotal) * 100) / 100).toFixed(2),
        );

        return {
            itemsPromoDiscount,
            discountPct,
            globalDiscount,
            totalToPay,
            subtotal,
            igvAmount
        };
    }, [detailsForTotal, discountAmount, discountPercent, igvPercentage]);

    // Destructure calculated values for use in the component
    const {
        itemsPromoDiscount,
        discountPct,
        globalDiscount,
        totalToPay,
        subtotal,
        igvAmount
    } = calculatedValues;

    const reservationDepositAmount = roundMoney2(
        Math.max(0, Number(operation?.reservationDepositAmount) || 0),
    );
    const reservationDepositPending = roundMoney2(
        Math.max(0, Number(operation?.reservationDepositPending) || 0),
    );
    const reservationDepositApplied = Boolean(
        operation?.reservationDepositApplied,
    );
    const isPayingPart = detailsForTotal.length < detailsToUse.length;
    /** Al cobrar lo último siempre se descuenta lo que quede del adelanto. */
    const depositInUse =
        !isPayingPart || useDepositInPart ? reservationDepositPending : 0;
    const amountDueNow = roundMoney2(Math.max(0, totalToPay - depositInUse));

    const addPayment = () => {
        const currentTotalPaid = payments.reduce(
            (sum, p) => sum + (Number(p.amount) || 0),
            0,
        );
        if (
            roundMoney2(amountDueNow) <= 0.01 ||
            roundMoney2(currentTotalPaid) >= roundMoney2(amountDueNow)
        ) {
            return;
        }
        const remainingAmount = roundMoney2(
            Math.max(0, amountDueNow - currentTotalPaid),
        );
        setPayments([
            ...payments,
            {
                id: String(Date.now()),
                method: "CASH",
                amount: remainingAmount,
                referenceNumber: "",
            },
        ]);
    };
    const removePayment = (id: string) => {
        if (payments.length > 1)
            setPayments(payments.filter((p) => p.id !== id));
    };
    const updatePayment = (
        id: string,
        field: keyof Payment,
        value: string | number,
    ) => {
        setPayments(
            payments.map((p) => (p.id === id ? { ...p, [field]: value } : p)),
        );
    };
    const totalPaid = payments.reduce(
        (sum, p) => sum + (Number(p.amount) || 0),
        0,
    );
    const remaining = amountDueNow - totalPaid;
    /** Parte del adelanto que no se consumió: el backend la registra como egreso con el método elegido. */
    const depositChange = isPayingPart
        ? 0
        : roundMoney2(Math.max(0, reservationDepositPending - totalToPay));
    const vuelto = roundMoney2(
        Math.max(0, totalPaid - amountDueNow) + depositChange,
    );
    /** Misma tolerancia que al enviar el pago (pagos >= deuda neta tras adelanto). */
    const paymentsCoverDebt =
        roundMoney2(amountDueNow) <= 0.01 ||
        roundMoney2(totalPaid) >= roundMoney2(amountDueNow) - 0.01;
    /** Solo permitir otro método si la suma de pagos es menor que la deuda (DEUDA). */
    const canAddPaymentMethod =
        roundMoney2(amountDueNow) > 0.01 &&
        roundMoney2(totalPaid) < roundMoney2(amountDueNow);

    useEffect(() => {
        if (payments.length === 1 && payments[0].amount === 0)
            setPayments([{ ...payments[0], amount: roundMoney2(amountDueNow) }]);
    }, [amountDueNow, operation?.id]);

    useEffect(() => {
        if (payments.length === 0) return;
        setPayments((prev) =>
            prev.map((p, i) =>
                i === 0
                    ? { ...p, amount: roundMoney2(amountDueNow), yapeReceiptId: null }
                    : { ...p, amount: 0, yapeReceiptId: null },
            ),
        );
    }, [amountDueNow]);

    useEffect(() => {
        setDiscountAmount(0);
        setDiscountPercent(0);
        setUseDepositInPart(false);
    }, [operation?.id]);

    useEffect(() => {
        setTipSectionOpen(false);
        setTipLines([
            { id: "tip-1", method: "CASH", amount: 0, referenceNumber: "" },
        ]);
        if (!branchTipsEnabled) {
            setTipWaiterId("");
            return;
        }
        const opUserId =
            operation?.user?.id ?? operation?.userId ?? null;
        if (branchTipDefaultMode === "MANUAL_ONLY") {
            setTipWaiterId("");
        } else if (opUserId != null) {
            setTipWaiterId(String(opUserId));
        } else {
            setTipWaiterId("");
        }
    }, [operation?.id, branchTipsEnabled, branchTipDefaultMode]);

    const tipTotal = tipLines.reduce(
        (sum, line) => sum + (Number(line.amount) || 0),
        0,
    );

    const updateTipLine = (
        id: string,
        field: keyof TipLine,
        value: string | number,
    ) => {
        setTipLines((prev) =>
            prev.map((line) =>
                line.id === id ? { ...line, [field]: value } : line,
            ),
        );
    };

    const applySuggestedTipPercent = () => {
        const pct = branchSuggestedTipPercent;
        if (pct == null || !Number.isFinite(pct) || pct <= 0) return;
        const amount = roundMoney2((totalToPay * pct) / 100);
        setTipLines((prev) => {
            const first = prev[0];
            if (!first) {
                return [
                    {
                        id: "tip-1",
                        method: "CASH",
                        amount,
                        referenceNumber: "",
                    },
                ];
            }
            return prev.map((line, i) =>
                i === 0 ? { ...line, amount } : line,
            );
        });
    };

    useEffect(() => {
        if (cashRegisters.length > 0 && !selectedCashRegisterId)
            setSelectedCashRegisterId(cashRegisters[0].id);
    }, [cashRegisters, selectedCashRegisterId]);

    useEffect(() => {
        setRequireRucClient(false);
    }, [operation?.id]);

    useEffect(() => {
        if (!requireRucClient) return;
        if (
            selectedClient &&
            (selectedClient.documentType || "").toUpperCase() !== "RUC"
        ) {
            clearClientSelection();
        }
    }, [requireRucClient, selectedClient?.id, selectedClient?.documentType]);

    const validateFacturaClientForPay = (): boolean => {
        if (!selectedClientId) {
            showToast(
                "Para emitir una FACTURA debe ingresar y seleccionar un cliente con RUC (11 dígitos).",
                "error",
            );
            return false;
        }
        if ((selectedClient?.documentType || "").toUpperCase() !== "RUC") {
            showToast(
                "Para emitir una FACTURA el cliente debe tener RUC, no DNI.",
                "error",
            );
            return false;
        }
        const rucDigits = (selectedClient?.documentNumber || "").replace(
            /\s/g,
            "",
        );
        if (!/^\d{11}$/.test(rucDigits)) {
            showToast(
                "Para FACTURA el RUC del cliente debe tener 11 dígitos.",
                "error",
            );
            return false;
        }
        return true;
    };

    const handleSearchSunat = async () => {
        const term = (clientSearchTerm || "").trim().replace(/\s/g, "");
        if (!/^\d+$/.test(term) || !companyData?.branch?.id) return;
        const isRuc = term.length === 11;
        const isDni = term.length === 8;
        if (requireRucClient && !isRuc) {
            showToast(
                "Para factura solo se permite RUC (11 dígitos), no DNI.",
                "warning",
            );
            return;
        }
        if (!isRuc && !isDni) return;
        const documentType = isRuc ? "RUC" : "DNI";
        try {
            const { data } = await searchPersonByDocument({
                variables: {
                    documentType,
                    documentNumber: term,
                    branchId: companyData.branch.id,
                },
            });
            const result = data?.searchPersonByDocument;
            logPersonSearchResult("Caja", documentType, term, result);
            if (!result?.person) {
                showToast("No se encontró el documento.", "error");
                return;
            }
            const person = result.person;
            const selectFoundPerson = (p: typeof person) => {
                selectClient({
                    id: p.id,
                    name: p.name,
                    documentType: p.documentType || documentType,
                    documentNumber: p.documentNumber || term,
                    email: p.email,
                    phone: p.phone,
                    address: p.address,
                });
            };

            if (person.id && (result.foundLocally || result.foundInSunat)) {
                setEnableBranchClientsQuery(true);
                selectFoundPerson(person);
                const { data: refetched } = await refetchClients();
                const updated = (refetched?.personsByBranch || []).find(
                    (p: any) => p.id === person.id,
                );
                if (updated) selectFoundPerson(updated);
                return;
            }

            const { data: createData } = await createPersonMutation({
                variables: {
                    branchId: companyData.branch.id,
                    documentType: person.documentType || documentType,
                    documentNumber: person.documentNumber || term,
                    name: person.name || "Cliente",
                    isCustomer: true,
                    isSupplier: false,
                },
            });
            if (createData?.createPerson?.success) {
                setEnableBranchClientsQuery(true);
                const newPerson = createData.createPerson.person;
                selectClient(newPerson);
                queueMicrotask(() => {
                    void refetchClients();
                });
            } else {
                showToast(
                    createData?.createPerson?.message ||
                        "Error al registrar el cliente.",
                    "error",
                );
            }
        } catch (err: any) {
            showToast(err?.message, "error");
        }
    };

    /**
     * Al entrar a una mesa: marcar todos los productos.
     * Si llegan ítems nuevos (p. ej. desde el celular), marcar solo los nuevos.
     * Usa clave normalizada mesa+operación para no borrar selección por 5 vs "5".
     */
    useEffect(() => {
        if (!tableSessionKey) return;

        const sessionChanged =
            lastAppliedCashSessionKeyRef.current !== tableSessionKey;

        const operationIdMatches =
            operation?.id != null &&
            operationIdFromTable != null &&
            normalizeGraphQLId(operation.id) === operationIdFromTable;

        if (!operation?.details || !operation?.id || !operationIdMatches) {
            if (sessionChanged) {
                setItemAssignments({});
                setModifiedDetails([]);
                knownDetailIdsRef.current = new Set();
            }
            return;
        }

        const nonCanceledDetails = filterCanceledDetails(
            operation.details,
            operation.id,
        );
        setModifiedDetails([...nonCanceledDetails]);

        if (sessionChanged) {
            const initialAssignments: Record<string, boolean> = {};
            nonCanceledDetails.forEach((detail: any) => {
                if (detail.id) initialAssignments[String(detail.id)] = true;
            });
            knownDetailIdsRef.current = new Set(
                nonCanceledDetails
                    .filter((detail: any) => detail.id)
                    .map((detail: any) => String(detail.id)),
            );
            lastAppliedCashSessionKeyRef.current = tableSessionKey;
            setItemAssignments(initialAssignments);
            return;
        }

        setItemAssignments((prev) => {
            const isInitialSelection = Object.keys(prev).length === 0;
            if (isInitialSelection) {
                const initialAssignments: Record<string, boolean> = {};
                nonCanceledDetails.forEach((detail: any) => {
                    if (detail.id) initialAssignments[String(detail.id)] = true;
                });
                knownDetailIdsRef.current = new Set(
                    nonCanceledDetails
                        .filter((detail: any) => detail.id)
                        .map((detail: any) => String(detail.id)),
                );
                lastAppliedCashSessionKeyRef.current = tableSessionKey;
                return initialAssignments;
            }

            const next = { ...prev };
            let changed = false;
            nonCanceledDetails.forEach((detail: any) => {
                if (!detail.id) return;
                const key = String(detail.id);
                if (!knownDetailIdsRef.current.has(key)) {
                    knownDetailIdsRef.current.add(key);
                    next[key] = true;
                    changed = true;
                }
            });
            return changed ? next : prev;
        });
    }, [
        tableSessionKey,
        operation?.details,
        operation?.id,
        operationIdFromTable,
    ]);

    const handleSplitItem = (detailId: string) => {
        const idx = modifiedDetails.findIndex(
            (d: any) => String(d.id) === String(detailId),
        );
        if (idx === -1) return;
        const d = modifiedDetails[idx];
        const q = Number(d.quantity) || 0;
        if (q <= 1) {
            showToast(
                "No se puede dividir: la cantidad debe ser mayor a 1.",
                "warning",
            );
            return;
        }
        const splitDetailId = `${detailId}-split-${Date.now()}`;
        const productLabel = d.productName || "Producto";
        showToast(
            `Se separó 1 unidad de "${productLabel}" para cobrar aparte.`,
            "info",
        );
        setModifiedDetails((prev) => {
            const i = prev.findIndex(
                (row: any) => String(row.id) === String(detailId),
            );
            if (i === -1) return prev;
            const row = prev[i];
            const qty = Number(row.quantity) || 0;
            if (qty <= 1) return prev;
            const next = [...prev];
            next[i] = { ...row, quantity: qty - 1, remainingQuantity: qty - 1 };
            next.splice(i + 1, 0, {
                ...row,
                id: splitDetailId,
                originalDetailId: detailId,
                quantity: 1,
                remainingQuantity: 1,
            });
            setItemAssignments((p) => ({
                ...p,
                [detailId]: true,
                [splitDetailId]: true,
            }));
            return next;
        });
    };

    const handleMergeItem = (splitDetailId: string) => {
        const originalId = splitDetailId.split("-split")[0];
        setModifiedDetails((prev) => {
            const sIdx = prev.findIndex(
                (d: any) => String(d.id) === String(splitDetailId),
            );
            const oIdx = prev.findIndex(
                (d: any) => String(d.id) === String(originalId),
            );
            if (sIdx === -1 || oIdx === -1) return prev;
            const next = [...prev];
            const sD = next[sIdx];
            const oD = next[oIdx];
            next[oIdx] = {
                ...oD,
                quantity:
                    (Number(oD.quantity) || 0) + (Number(sD.quantity) || 0),
            };
            next.splice(sIdx, 1);
            return next;
        });
    };

    const handleToggleItemSelection = (id: string) => {
        setItemAssignments((p) => {
            const n = { ...p };
            if (n[id]) delete n[id];
            else n[id] = true;
            return n;
        });
    };

    const handleSelectAllLineItems = () => {
        const next: Record<string, boolean> = {};
        detailsToUse.forEach((d: any) => {
            if (d.id != null && d.id !== "") next[String(d.id)] = true;
        });
        setItemAssignments(next);
    };

    const handleDeselectAllLineItems = () => {
        setItemAssignments({});
    };

    const handleDeleteItem = (detailId: string) => {
        if (!canVoidInCashPay) {
            showToast(
                "No tienes permiso para quitar ítems de la orden en caja.",
                "error",
            );
            return;
        }
        const isSplit = detailId?.includes("-split");
        const originalId = isSplit ? detailId.split("-split")[0] : detailId;
        const row = detailsToUse.find(
            (d: any) => String(d.id) === String(detailId),
        );
        const productLabel = row?.productName || "este producto";
        const realId = row ? getRealOperationDetailId(row) : null;
        const sameGroupCount = realId
            ? detailsToUse.filter(
                  (d: any) => getRealOperationDetailId(d) === realId,
              ).length
            : 0;
        // Misma lógica que al confirmar: si hay 2+ filas para el mismo detalle de BD, o fila hija (split), no anular toda la línea en el servidor
        const removalIsPartial = sameGroupCount > 1 || isSplit;
        const rowQuantity = Math.max(0, Number(row?.quantity) || 0) || 1;
        setDetailCancellationReason("");
        setPendingDeleteItem({
            detailId,
            originalId,
            isSplit,
            productLabel,
            removalIsPartial,
            rowQuantity,
        });
    };

    const handleConfirmRemoveItem = async () => {
        if (!pendingDeleteItem || !user?.id) return;
        if (!detailCancellationReason.trim()) {
            showToast("Indica el motivo por el que quitas este ítem.", "error");
            return;
        }
        const { detailId } = pendingDeleteItem;
        const row = detailsToUse.find(
            (d: any) => String(d.id) === String(detailId),
        );
        if (!row) {
            showToast("No se encontró el ítem a quitar.", "error");
            return;
        }
        const realDetailId = getRealOperationDetailId(row);
        if (!realDetailId) {
            showToast("No se pudo identificar el detalle a anular.", "error");
            return;
        }
        const sameGroup = detailsToUse.filter(
            (d: any) => getRealOperationDetailId(d) === realDetailId,
        );
        const q = Number(row.quantity) || 0;
        // Varias filas de UI = mismo detalle de BD: solo cancelar la cantidad de ESTA fila. La fila "padre" (id sin -split) antes anulaba todo el detalle.
        const usePartial =
            sameGroup.length > 1 || String(detailId).includes("-split");
        const quantity = usePartial ? (q > 0 ? q : 1) : undefined;

        setIsRemovingItem(true);
        try {
            const deviceId = await getDeviceIdOrMac();
            const res = await cancelOperationDetailMutation({
                variables: {
                    detailId: realDetailId,
                    quantity,
                    userId: user.id,
                    deviceId,
                    cancellationReason: detailCancellationReason.trim(),
                },
            });
            if (res.data?.cancelOperationDetail?.success) {
                showToast(
                    quantity != null
                        ? `Se quitó ${quantity} unidad(es) del pedido.`
                        : "Plato quitado del pedido.",
                    "success",
                );
                setDetailCancellationReason("");
                setPendingDeleteItem(null);
                await refetch();
                if (onPaymentSuccess) onPaymentSuccess();
            } else {
                showToast(
                    res.data?.cancelOperationDetail?.message ||
                        "No se pudo quitar el ítem.",
                    "error",
                );
            }
        } catch (e: any) {
            console.error(e);
            showToast(e?.message || "Error al quitar el ítem.", "error");
        } finally {
            setIsRemovingItem(false);
        }
    };

    const closeDeleteItemModal = () => {
        if (!isRemovingItem) {
            setDetailCancellationReason("");
            setPendingDeleteItem(null);
        }
    };

    /** Al pulsar Boleta / Factura / Nota: confirmación y luego el pago. */
    const handleDocumentPayClick = async (documentId: string) => {
        if (
            isProcessingRef.current ||
            isProcessing ||
            isPrintPreviewOpenRef.current
        ) {
            return;
        }

        if (!operation || !documentId || !user?.id) {
            showToast("No se puede procesar el pago", "error");
            return;
        }

        const docForPay = documents.find(
            (doc: any) => String(doc.id) === String(documentId),
        );
        if (!docForPay) {
            showToast("Tipo de documento no válido", "error");
            return;
        }

        const isFacturaDoc = isFacturaPayDocument(docForPay);
        if (isFacturaDoc) {
            setRequireRucClient(true);
            if (!validateFacturaClientForPay()) return;
        } else {
            setRequireRucClient(false);
        }

        const cashRegisterIdToUse =
            selectedCashRegisterId ||
            (cashRegisters.length > 0 ? cashRegisters[0].id : null);
        if (!cashRegisterIdToUse) {
            showToast("No hay cajas registradoras disponibles", "error");
            return;
        }

        if (!paymentsCoverDebt) {
            showToast(
                "La suma de los pagos debe cubrir el total a pagar",
                "error",
            );
            return;
        }

        if (detailsForTotal.length === 0) {
            showToast("No hay productos para facturar", "error");
            return;
        }

        isPrintPreviewOpenRef.current = true;
        try {
            const previewTitle = payDocumentButtonLabel(docForPay);

            const userAction = await new Promise<DocumentPreviewAction>(
                (resolve) => {
                    cashDocPreviewResolverRef.current = resolve;
                    setCashDocPreview({ title: previewTitle });
                },
            );

            setCashDocPreview(null);
            cashDocPreviewResolverRef.current = null;

            if (userAction === "cancel") {
                return;
            }

            await handleProcessPayment(documentId, userAction === "print");
        } finally {
            isPrintPreviewOpenRef.current = false;
        }
    };

    const handleProcessPayment = async (
        documentId: string,
        shouldPrint: boolean = true,
    ) => {
        // ⚠️ PROTECCIÓN CONTRA DOBLE CLIC - Verificar ref primero (más confiable que estado)
        if (isProcessingRef.current) {
            console.warn(
                "⚠️ Pago ya en proceso (ref check), ignorando solicitud duplicada",
            );
            return;
        }

        // ⚠️ PROTECCIÓN CONTRA DOBLE CLIC - Verificar también estado
        if (isProcessing) {
            console.warn(
                "⚠️ Pago ya en proceso (state check), ignorando solicitud duplicada",
            );
            return;
        }

        if (!operation || !documentId || !user?.id) {
            showToast("No se puede procesar el pago", "error");
            return;
        }

        const docForPay = documents.find(
            (doc: any) => String(doc.id) === String(documentId),
        );
        if (!docForPay) {
            showToast("Tipo de documento no válido", "error");
            return;
        }

        const isFacturaDoc = isFacturaPayDocument(docForPay);

        if (isFacturaDoc && !validateFacturaClientForPay()) {
            return;
        }

        // Si no hay caja seleccionada, usar la primera disponible
        const cashRegisterIdToUse =
            selectedCashRegisterId ||
            (cashRegisters.length > 0 ? cashRegisters[0].id : null);

        if (!cashRegisterIdToUse) {
            showToast("No hay cajas registradoras disponibles", "error");
            return;
        }

        // Bloqueo síncrono antes de cualquier await (evita varios createIssuedDocument por doble clic / invocaciones concurrentes)
        isProcessingRef.current = true;
        setIsProcessing(true);

        try {
            let serial: string;
            try {
                const { data: serialsFetched } = await fetchSerialsForDocument({
                    variables: { documentId },
                });
                const serialList = (
                    serialsFetched?.serialsByDocument || []
                ).filter((ser: any) => ser.isActive !== false);
                if (serialList.length === 0) {
                    showToast(
                        "No hay serie activa para este documento",
                        "error",
                    );
                    return;
                }
                serial = serialList[0].serial || "";
            } catch {
                showToast(
                    "No se pudieron cargar las series del documento",
                    "error",
                );
                return;
            }

            // device_id = identificador del equipo cliente (MAC en Electron, getDeviceId en este equipo)
            const resolvedDeviceId = await getDeviceIdOrMac();
            const isMacAddress = resolvedDeviceId.includes(":");
            console.log(
                "📋 [PAGO] device_id final (equipo cliente) enviado en createIssuedDocument:",
                resolvedDeviceId,
                isMacAddress
                    ? "(MAC PC ✓)"
                    : "(id local — en Electron debería ser MAC si hay red)",
            );

            if (!isMacAddress) {
                console.warn(
                    "⚠️ [PAGO] device_id no tiene formato MAC. En escritorio use SumApp/Electron para que sea la MAC de la PC; impresión Raspberry/local puede depender de este valor.",
                );
            }

            const now = new Date();
            const emissionDate = formatLocalDateYYYYMMDD(now);
            const emissionTime = formatLocalTimeHHMMSS(now);

            // Solo lo que el cajero ve en pantalla (como en celular). Nada de mezclar ítems del servidor
            // que aún no se renderizaron: eso inflaba payment Total y fallaba la validación de montos.
            const availableDetails =
                modifiedDetails.length > 0
                    ? modifiedDetails
                    : filterCanceledDetails(
                          operation.details || [],
                          operation?.id,
                      );

            const operationIdForPay =
                normalizeGraphQLId(operation?.id) ||
                normalizeGraphQLId(table?.currentOperationId) ||
                null;
            if (!operationIdForPay) {
                showToast(
                    "No se encontró la operación a pagar. Vuelva al plano de mesas.",
                    "error",
                );
                return;
            }

            const { data: freshPayData } = await apolloClient.query({
                query: GET_OPERATION_BY_ID_FOR_CASH,
                variables: {
                    operationId: String(operationIdForPay),
                },
                fetchPolicy: "no-cache",
            });
            const freshOp = freshPayData?.operationById;
            if (!freshOp) {
                showToast(
                    "No se pudo verificar la orden antes del pago. Intente de nuevo.",
                    "error",
                );
                return;
            }
            if (freshOp.status === "COMPLETED") {
                showToast(
                    "Esta orden ya está completada en el servidor. Vuelva al plano de mesas.",
                    "error",
                );
                return;
            }

            const freshAvailable = filterCanceledDetails(
                freshOp.details || [],
                freshOp.id,
            );
            const visibleRealIds = new Set(
                availableDetails
                    .map((d) => getRealOperationDetailId(d))
                    .filter((id): id is string => Boolean(id)),
            );
            const serverHasUnseenUnpaidLines = freshAvailable.some((fr) => {
                const rid = getRealOperationDetailId(fr);
                return rid && !visibleRealIds.has(rid);
            });

            const payAssignments: Record<string, boolean> = {
                ...itemAssignments,
            };

            const selectedDetailIds = Object.keys(payAssignments).filter(
                (id) => payAssignments[id],
            );

            // Si hay productos seleccionados, filtrar solo esos
            let detailsToPay = availableDetails;
            if (selectedDetailIds.length > 0) {
                detailsToPay = availableDetails.filter((detail: any) => {
                    return selectedDetailIds.includes(String(detail.id));
                });

                if (detailsToPay.length === 0) {
                    showToast(
                        "No hay productos seleccionados para pagar",
                        "error",
                    );
                    return;
                }
            }

            // Parcial si no cubre todo lo visible o en el servidor hay líneas que esta pantalla aún no muestra
            const isPartialPayment =
                (selectedDetailIds.length > 0 &&
                    selectedDetailIds.length < availableDetails.length) ||
                serverHasUnseenUnpaidLines;

            const operationToPay = freshOp;

            // Preparar items para el documento usando los detalles seleccionados
            // Agrupar detalles por ID original (sin el sufijo -split si existe)
            // let items: any[] = [];
            // ==================================================
            // 🔑 PARTE CRÍTICA: AGRUPAR POR ID REAL
            // ==================================================
            const groupedByRealId: Record<
                string,
                {
                    details: any[];
                    totalQuantity: number;
                    totalLineDiscount: number;
                }
            > = {};
            const invalidDetails: any[] = [];

            detailsToPay.forEach((detail: any) => {
                console.log(`\n📦 Procesando: ${detail.productName}`);

                // ✅ OBTENER ID REAL VALIDADO
                const realId = getRealOperationDetailId(detail);

                if (!realId) {
                    console.error(`  ❌ No se pudo obtener ID real`);
                    invalidDetails.push(detail);
                    return;
                }

                if (!groupedByRealId[realId]) {
                    groupedByRealId[realId] = {
                        details: [],
                        totalQuantity: 0,
                        totalLineDiscount: 0,
                    };
                }

                groupedByRealId[realId].details.push(detail);
                groupedByRealId[realId].totalQuantity +=
                    Number(detail.quantity) || 0;
                groupedByRealId[realId].totalLineDiscount = roundMoney2(
                    groupedByRealId[realId].totalLineDiscount +
                        getDetailLineDiscount(detail),
                );

                console.log(
                    `  ✅ Agregado al grupo ${realId} (qty total: ${groupedByRealId[realId].totalQuantity})`,
                );
            });

            // Validar que no haya items inválidos
            if (invalidDetails.length > 0) {
                console.error(
                    "❌ ITEMS INVÁLIDOS:",
                    invalidDetails.map((d) => d.id),
                );
                showToast(
                    "Error: No se pudieron validar todos los productos.",
                    "error",
                );
                return;
            }

            // ==================================================
            // 🔑 CREAR ITEMS CON IDs REALES
            // ==================================================
            const items = Object.entries(groupedByRealId).map(
                ([realId, group]) => {
                    const firstDetail = group.details[0];

                    const unitPrice = Number(firstDetail.unitPrice) || 0;
                    return {
                        operationDetailId: realId, // ✅ USAR ID REAL, NO EL ID DIVIDIDO
                        quantity: group.totalQuantity,
                        unitValue: unitValueFromInclusivePrice(
                            unitPrice,
                            igvPercentage,
                        ),
                        unitPrice,
                        discount: group.totalLineDiscount || 0,
                        notes: firstDetail.notes || "",
                    };
                },
            );

            console.log("✅ Items a enviar:", items);

            // Calcular totales para el pago (con descuento aplicado)
            // NOTA: Los precios unitarios ya incluyen IGV
            const rawPaymentGross = detailsToPay.reduce(
                (sum: number, detail: any) => {
                    const quantity = Number(detail.quantity) || 0;
                    const unitPrice = Number(detail.unitPrice) || 0;
                    return sum + quantity * unitPrice;
                },
                0,
            );
            const paymentItemsDiscount = roundMoney2(
                detailsToPay.reduce(
                    (sum: number, detail: any) =>
                        sum + getDetailLineDiscount(detail),
                    0,
                ),
            );
            const paymentAfterItemDiscount = Math.max(
                0,
                rawPaymentGross - paymentItemsDiscount,
            );
            const payPct = Number(discountPercent) || 0;
            const paymentGlobalDiscount = Math.max(
                0,
                payPct > 0
                    ? roundMoney2((paymentAfterItemDiscount * payPct) / 100)
                    : Number(discountAmount) || 0,
            );
            // Si el cajero usó el campo de monto (S/), el % no quedó escrito en
            // ningún input — se calcula aquí a partir del monto realmente
            // aplicado para que el comprobante/SUNAT no reciban 0% con un
            // descuento en soles real.
            const effectiveDiscountPercent =
                payPct > 0
                    ? payPct
                    : paymentAfterItemDiscount > 0
                      ? (paymentGlobalDiscount / paymentAfterItemDiscount) *
                        100
                      : 0;
            const paymentTotalDiscount = roundMoney2(
                paymentItemsDiscount + paymentGlobalDiscount,
            );
            const paymentTotal = Math.max(
                0,
                paymentAfterItemDiscount - paymentGlobalDiscount,
            );
            const igvDecimal = igvPercentage / 100;
            // Sunat exige el descuento global sobre la base imponible (sin IGV);
            // paymentGlobalDiscount está expresado con IGV (mismo monto que ve el cliente en pantalla).
            const paymentGlobalDiscountOnBase = roundMoney2(
                paymentGlobalDiscount / (1 + igvDecimal),
            );
            const paymentSubtotal = parseFloat(
                (
                    Math.round((paymentTotal / (1 + igvDecimal)) * 100) / 100
                ).toFixed(2),
            );
            const paymentIgvAmount = parseFloat(
                (
                    Math.round((paymentTotal - paymentSubtotal) * 100) / 100
                ).toFixed(2),
            );

            // Validar que la suma de pagos sea al menos el total a pagar (permite pagar de más y dar vuelto; total 0 no exige montos > 0)
            const reservationPendingAtPay = depositInUse;
            const amountDueAtPay = roundMoney2(
                Math.max(0, paymentTotal - reservationPendingAtPay),
            );
            // Al cobrar una parte, lo que sobra del adelanto queda para la siguiente.
            const returnsDepositChange =
                !isPartialPayment &&
                reservationPendingAtPay > paymentTotal + 0.01;
            const totalPaymentsAmount = payments.reduce(
                (sum, p) => sum + (Number(p.amount) || 0),
                0,
            );
            if (
                paymentTotal > 0.01 &&
                totalPaymentsAmount < amountDueAtPay - 0.01
            ) {
                showToast(
                    reservationPendingAtPay > 0.01
                        ? `La suma de los pagos (${currencyFormatter.format(totalPaymentsAmount)}) debe ser al menos el saldo tras adelanto (${currencyFormatter.format(amountDueAtPay)}; consumo ${currencyFormatter.format(paymentTotal)} − adelanto ${currencyFormatter.format(reservationPendingAtPay)})`
                        : `La suma de los pagos (${currencyFormatter.format(totalPaymentsAmount)}) debe ser al menos el total a pagar (${currencyFormatter.format(paymentTotal)})`,
                    "error",
                );
                return;
            }

            // Preparar pagos para enviar al backend: siempre enviar exactamente el saldo a cobrar (amountDueAtPay),
            // es decir el documento menos el adelanto de reserva, que el backend registra aparte.
            // Si el cliente pagó de más, el vuelto se da en caja y no se registra en el backend
            let paymentsToSend: Array<{
                cashRegisterId: string;
                paymentType: string;
                paymentMethod: string;
                transactionType: string;
                totalAmount: number;
                paidAmount: number;
                paymentDate: string;
                dueDate: null;
                referenceNumber: string | null;
                yapeReceiptId?: string;
                notes: null;
            }>;
            if (returnsDepositChange && payments[0]?.method === "CREDITO") {
                showToast(
                    "Elija con qué método se devuelve el resto del adelanto (no puede ser crédito).",
                    "error",
                );
                return;
            }
            if (amountDueAtPay <= 0.01) {
                // Nada por cobrar (total 0 o cubierto por el adelanto)
                paymentsToSend = [
                    {
                        cashRegisterId: cashRegisterIdToUse,
                        paymentType: "CASH",
                        paymentMethod: payments[0]?.method || "CASH",
                        transactionType: "INCOME",
                        totalAmount: 0,
                        paidAmount: 0,
                        paymentDate: formatInstantISO(now),
                        dueDate: null,
                        referenceNumber: null,
                        notes: null,
                    },
                ];
            } else if (
                Math.abs(totalPaymentsAmount - amountDueAtPay) <= 0.01 ||
                payments.some(receiptIdOf)
            ) {
                // Monto exacto: usar los pagos tal cual. Con yapeos elegidos y vuelto, cada pago
                // conserva su monto y el vuelto se descuenta del efectivo.
                paymentsToSend = (
                    Math.abs(totalPaymentsAmount - amountDueAtPay) <= 0.01
                        ? payments
                        : trimRowsToDue(payments, amountDueAtPay)
                )
                    .filter((p) => Number(p.amount) > 0)
                    .map((p) => ({
                        cashRegisterId: cashRegisterIdToUse,
                        paymentType: "CASH",
                        paymentMethod: p.method,
                        transactionType: "INCOME",
                        totalAmount: Number(p.amount),
                        paidAmount: Number(p.amount),
                        paymentDate: formatInstantISO(now),
                        dueDate: null,
                        referenceNumber: paymentMethodSendsReference(p.method)
                            ? p.referenceNumber || null
                            : null,
                        ...(receiptIdOf(p) && { yapeReceiptId: receiptIdOf(p)! }),
                        notes: null,
                    }));
            } else {
                // Cliente pagó de más (habrá vuelto): enviar un solo pago por el saldo a cobrar
                const firstPayment = payments.find((p) => Number(p.amount) > 0);
                paymentsToSend = [
                    {
                        cashRegisterId: cashRegisterIdToUse,
                        paymentType: "CASH",
                        paymentMethod: firstPayment?.method || "CASH",
                        transactionType: "INCOME",
                        totalAmount: amountDueAtPay,
                        paidAmount: amountDueAtPay,
                        paymentDate: formatInstantISO(now),
                        dueDate: null,
                        referenceNumber: null,
                        notes: null,
                    },
                ];
            }

            if (paymentsToSend.length === 0) {
                showToast(
                    "Debe agregar al menos un pago con monto mayor a 0",
                    "error",
                );
                return;
            }

            // Igual que SumApp Android (CashViewModel): siempre enviar tableId de la mesa.
            // El backend solo libera la mesa si is_fully_paid(); no usar null en parciales en web.
            const payOperationId = normalizeGraphQLId(operationToPay.id);
            if (!payOperationId) {
                showToast(
                    "La operación no tiene un identificador válido. Vuelva al plano de mesas.",
                    "error",
                );
                return;
            }

            const payBranchId = normalizeGraphQLId(companyData?.branch?.id);
            const payUserId = normalizeGraphQLId(user.id);
            const payDocumentIdValue = normalizeGraphQLId(documentId);
            if (!payBranchId || !payUserId || !payDocumentIdValue) {
                showToast(
                    "Faltan datos de sucursal, usuario o documento para el pago.",
                    "error",
                );
                return;
            }

            const payCashRegisterId = normalizeGraphQLId(cashRegisterIdToUse);
            if (!payCashRegisterId) {
                showToast("La caja registradora seleccionada no es válida.", "error");
                return;
            }

            const tipGraphqlPayments =
                branchTipsEnabled && tipTotal > 0.001
                    ? buildTipGraphqlPayments({
                          lines: tipLines,
                          tipWaiterId,
                          cashRegisterId: payCashRegisterId,
                          paymentDate: formatInstantISO(now),
                      })
                    : [];

            if (
                branchTipsEnabled &&
                tipTotal > 0.001 &&
                tipGraphqlPayments.length === 0
            ) {
                showToast(
                    "Seleccione el mozo beneficiario de la propina.",
                    "error",
                );
                return;
            }

            const allPaymentsToSend = [
                ...paymentsToSend.map((payment) => ({
                    ...payment,
                    cashRegisterId: payCashRegisterId,
                })),
                ...tipGraphqlPayments,
            ];

            const sanitizedItems = items.filter((item) =>
                Boolean(normalizeGraphQLId(item.operationDetailId)),
            );
            if (sanitizedItems.length === 0) {
                showToast(
                    "No hay líneas válidas para facturar. Revise los productos.",
                    "error",
                );
                return;
            }

            const tableIdForPayment = normalizeGraphQLId(table?.id) || null;

            const variables = {
                operationId: payOperationId,
                branchId: payBranchId,
                documentId: payDocumentIdValue,
                serial: serial,
                personId: normalizeGraphQLId(selectedClientId) || null,
                userId: payUserId,
                emissionDate: emissionDate,
                emissionTime: emissionTime,
                currency: "PEN",
                exchangeRate: 1.0,
                itemsTotalDiscount: paymentItemsDiscount,
                globalDiscount: paymentGlobalDiscountOnBase,
                globalDiscountPercent: parseFloat(
                    effectiveDiscountPercent.toFixed(2),
                ),
                totalDiscount: paymentTotalDiscount,
                globalDiscountOnTotal: paymentGlobalDiscount,
                igvPercent: igvPercentage,
                igvAmount: paymentIgvAmount,
                // Catálogo SUNAT 07: el neto va al casillero según el tipo de afectación de la sucursal
                totalTaxable:
                    branchTaxAffectationType === "10" ? paymentSubtotal : 0.0,
                totalUnaffected:
                    branchTaxAffectationType === "30" ? paymentSubtotal : 0.0,
                totalExempt:
                    branchTaxAffectationType === "20" ? paymentSubtotal : 0.0,
                totalFree: 0.0,
                totalAmount: paymentTotal,
                items: sanitizedItems.map((item) => ({
                    ...item,
                    operationDetailId: normalizeGraphQLId(
                        item.operationDetailId,
                    ) as string,
                })),
                payments: allPaymentsToSend,
                notes: null,
                useReservationDeposit: !isPayingPart || useDepositInPart,
                tableId: tableIdForPayment,
                deviceId: resolvedDeviceId,
                shouldPrint,
            };

            // 🧪 LOG COMPLETO ANTES DEL PAGO - ESPECIALMENTE PARA PAGOS PARCIALES
            console.log(
                "═══════════════════════════════════════════════════════════",
            );
            console.log(
                `💰 ${isPartialPayment ? "PAGO PARCIAL" : "PAGO COMPLETO"}`,
            );
            console.log(
                "═══════════════════════════════════════════════════════════",
            );
            console.log("📋 INFORMACIÓN DE LA OPERACIÓN:");
            console.log(`   - ID de Operación: ${operationToPay.id}`);
            console.log(
                `   - Tipo de pago: ${isPartialPayment ? "PARCIAL" : "COMPLETO"}`,
            );
            console.log(`   - Mesa ID: ${table?.id || "N/A"}`);
            console.log(
                `   - TableId para pago (siempre si hay mesa, como Android): ${tableIdForPayment || "null"}`,
            );
            console.log("");
            console.log("📄 INFORMACIÓN DEL DOCUMENTO:");
            // ✅ Obtener información completa del documento seleccionado
            const selectedDocument = documents.find(
                (doc: any) => String(doc.id) === String(documentId),
            );
            const documentCode = selectedDocument?.code || "N/A";
            const documentDescription = selectedDocument?.description || "N/A";
            const isBillableDocument =
                isSunatBillableDocumentCode(documentCode);
            console.log(`   - ID de Documento: ${documentId}`);
            console.log(
                `   - Código de Documento: ${documentCode} (${documentDescription})`,
            );
            console.log(
                `   - Es documento facturable (01/FACTURA o 03/BOLETA): ${isBillableDocument ? "SÍ ✅" : "NO ⚠️"}`,
            );
            console.log(
                `   - Facturación habilitada en sucursal: ${companyData?.branch?.isBilling ? "SÍ ✅" : "NO ⚠️"}`,
            );
            if (isBillableDocument && companyData?.branch?.isBilling) {
                console.log(
                    `   ✅ Este documento será enviado a SUNAT automáticamente`,
                );
            } else {
                if (!isBillableDocument) {
                    console.log(
                        `   ⚠️ Documento con código '${documentCode}' NO se enviará a SUNAT (solo se envían 01/FACTURA y 03/BOLETA)`,
                    );
                }
                if (!companyData?.branch?.isBilling) {
                    console.log(
                        `   ⚠️ Facturación electrónica deshabilitada en esta sucursal`,
                    );
                }
            }
            console.log(`   - Serie: ${serial}`);
            console.log(`   - ID de Sucursal: ${companyData?.branch.id}`);
            console.log(`   - ID de Usuario: ${user.id}`);
            console.log(`   - Fecha de Emisión: ${emissionDate}`);
            console.log(`   - Hora de Emisión: ${emissionTime}`);
            console.log("");
            console.log("📊 CÁLCULOS Y TOTALES:");
            console.log(`   - Porcentaje de IGV: ${igvPercentage}%`);
            console.log(
                `   - Subtotal: ${currencyFormatter.format(paymentSubtotal)}`,
            );
            console.log(
                `   - Monto de IGV: ${currencyFormatter.format(paymentIgvAmount)}`,
            );
            console.log(
                `   - Monto Total: ${currencyFormatter.format(paymentTotal)}`,
            );
            console.log("");
            console.log("📦 ITEMS A PAGAR:");
            console.log(`   - Cantidad de items: ${items.length}`);
            items.forEach((item, index) => {
                console.log(
                    `   ${index + 1}. ID de Detalle de Operación: ${item.operationDetailId}`,
                );
                console.log(`      - Cantidad: ${item.quantity}`);
                console.log(
                    `      - Valor Unitario: ${currencyFormatter.format(item.unitValue)}`,
                );
                console.log(
                    `      - Precio Unitario: ${currencyFormatter.format(item.unitPrice)}`,
                );
                console.log(
                    `      - Subtotal del Item: ${currencyFormatter.format(item.quantity * item.unitPrice)}`,
                );
                if (item.notes) {
                    console.log(`      - Notas: ${item.notes}`);
                }
            });
            console.log("");
            console.log("💳 INFORMACIÓN DE PAGO:");
            paymentsToSend.forEach((payment, index) => {
                console.log(`   Pago ${index + 1}:`);
                console.log(
                    `      - ID de Caja Registradora: ${payment.cashRegisterId}`,
                );
                console.log(`      - Tipo de Pago: ${payment.paymentType}`);
                console.log(`      - Método de Pago: ${payment.paymentMethod}`);
                console.log(
                    `      - Tipo de Transacción: ${payment.transactionType}`,
                );
                console.log(
                    `      - Monto Total: ${currencyFormatter.format(payment.totalAmount)}`,
                );
                console.log(
                    `      - Monto Pagado: ${currencyFormatter.format(payment.paidAmount)}`,
                );
                if (payment.referenceNumber) {
                    console.log(
                        `      - Número de Referencia: ${payment.referenceNumber}`,
                    );
                }
            });
            console.log("");
            console.log("🖨️ IMPRESIÓN (device_id = equipo PC cliente):");
            console.log(
                `   - deviceId (PC / esta máquina): ${resolvedDeviceId || "No disponible"}`,
            );
            console.log(`   - ID de Impresora: No especificado`);
            console.log("");
            if (isPartialPayment) {
                console.log("⚠️ PAGO PARCIAL DETECTADO:");
                console.log(
                    `   - Productos seleccionados para pagar: ${selectedDetailIds.length}`,
                );
                console.log(
                    `   - Productos totales disponibles: ${availableDetails.length}`,
                );
                console.log(
                    `   - Productos que quedan por pagar: ${availableDetails.length - selectedDetailIds.length}`,
                );
                console.log(`   - TableId será null (mesa NO se liberará)`);
            }
            console.log(
                "═══════════════════════════════════════════════════════════",
            );
            console.log("📤 Enviando mutación CREATE_ISSUED_DOCUMENT...");
            console.log(
                "═══════════════════════════════════════════════════════════",
            );
            console.log("");

            // ⚠️ GUARDAR información de items facturados ANTES de enviar (para usar después del refetch)
            // Esto nos permite calcular remainingQuantity localmente si el backend no lo devuelve
            const facturedItemsMap = new Map<string, number>(); // operationDetailId (string) -> cantidad facturada
            items.forEach((item: any) => {
                const detailId = String(item.operationDetailId); // Asegurar que sea string
                const qty = Number(item.quantity) || 0;
                const existingQty = facturedItemsMap.get(detailId) || 0;
                facturedItemsMap.set(detailId, existingQty + qty);
            });

            console.log("✅ Enviando mutación al backend...");
            console.log(
                "   - Items facturados (para cálculo local):",
                Array.from(facturedItemsMap.entries()).map(
                    ([id, qty]) => `ID:${id}=${qty}`,
                ),
            );

            const result = await createIssuedDocumentMutation({
                variables,
            });

            if (result.data?.createIssuedDocument?.success) {
                // El documento (boleta/factura) se ha creado exitosamente
                // El backend debería haber impreso el documento si deviceId estaba disponible

                const issuedDocResult = result.data
                    .createIssuedDocument as typeof result.data.createIssuedDocument & {
                    print_locally?: boolean;
                    print_via_bluetooth?: boolean;
                    document_data?: string | null;
                };
                if (shouldPrint) {
                    const printLocallyFlag =
                        issuedDocResult?.printLocally === true ||
                        issuedDocResult?.print_locally === true;

                    const openCashDrawer = paymentsToSend.some(
                        (p) =>
                            p.paymentMethod === "CASH" &&
                            (Number(p.paidAmount) > 0 ||
                                // Hay que sacar el vuelto del adelanto
                                returnsDepositChange),
                    );
                    const localPrintOk = await invokeLocalIssuedDocumentPrint(
                        {
                            printLocally:
                                issuedDocResult?.printLocally ??
                                issuedDocResult?.print_locally,
                            printViaBluetooth:
                                issuedDocResult?.printViaBluetooth ??
                                issuedDocResult?.print_via_bluetooth,
                            documentData:
                                issuedDocResult?.documentData ??
                                issuedDocResult?.document_data ??
                                null,
                        },
                        {
                            label: isPartialPayment
                                ? "pago parcial"
                                : "pago completo",
                            operationId: variables.operationId,
                            deviceId: variables.deviceId ?? null,
                            localPrinterName:
                                getLocalTicketPrinterStorage().trim() ||
                                selectedLocalPrinterName.trim() ||
                                null,
                            openCashDrawer,
                        },
                    );

                    if (printLocallyFlag && !localPrintOk) {
                        showToast(
                            "El pago se registró, pero no se pudo imprimir en la impresora local. Recompile SumApp (npm run build-electron), revise el nombre de la impresora o use la predeterminada de Windows.",
                            "warning",
                        );
                    }
                }

                // ✅ VERIFICAR SI EL DOCUMENTO SERÁ ENVIADO A SUNAT
                const selectedDocumentOk = documents.find(
                    (doc: any) => String(doc.id) === String(documentId),
                );
                const documentCode = selectedDocumentOk?.code || "";
                const documentDescription =
                    selectedDocumentOk?.description || "";
                const isBillableDocument =
                    isSunatBillableDocumentCode(documentCode);
                const isBranchBillingEnabled =
                    companyData?.branch?.isBilling || false;

                if (isBillableDocument && isBranchBillingEnabled) {
                    console.log(
                        "✅ SUNAT: El documento será enviado a facturación electrónica",
                    );
                    console.log(
                        `  - Tipo: ${documentDescription} (Código: ${documentCode})`,
                    );
                    console.log(
                        `  - Serial: ${result.data?.createIssuedDocument?.issuedDocument?.serial || "N/A"}`,
                    );
                    console.log(
                        `  - Número: ${result.data?.createIssuedDocument?.issuedDocument?.number || "N/A"}`,
                    );
                    console.log(
                        `  - Proceso: ${isPartialPayment ? "PAGO PARCIAL" : "PAGO COMPLETO"}`,
                    );
                } else {
                    if (!isBillableDocument) {
                        console.log(
                            `ℹ️ SUNAT: Documento "${documentDescription}" (Código: ${documentCode}) no se enviará a SUNAT`,
                        );
                        console.log(
                            "   - Solo se envían FACTURAS (01) y BOLETAS (03)",
                        );
                    }
                    if (!isBranchBillingEnabled) {
                        console.log(
                            "ℹ️ SUNAT: La sucursal no tiene facturación electrónica habilitada",
                        );
                    }
                }

                // ✅ GUARDAR información de facturación en sessionStorage para pago parcial
                if (isPartialPayment && operation?.id) {
                    saveFacturedItemsToStorage(operation.id, facturedItemsMap);
                } else if (!isPartialPayment && operation?.id) {
                    // Si es pago total, limpiar la memoria de esta operación
                    sessionStorage.removeItem(`factured_items_${operation.id}`);
                }

                // Refetch para obtener la operación actualizada
                // Usar fetchPolicy: 'network-only' para forzar la actualización
                const refetchResult = await refetch({
                    fetchPolicy: "network-only",
                });

                // Limpiar selecciones y descuento después del pago
                setItemAssignments({});
                setDiscountAmount(0);
                setDiscountPercent(0);
                setUseDepositInPart(false);

                if (isPartialPayment && refetchResult.data?.operationById) {
                    // ✅ Después de un pago parcial exitoso y refetch, limpiamos la memoria local
                    // para que el sistema use la cantidad que devuelva el servidor (la verdad de la BD)
                    const opId = refetchResult.data.operationById.id;
                    sessionStorage.removeItem(`factured_items_${opId}`);

                    // Actualizar detalles manualmente con los datos frescos del backend
                    const freshDetails = filterCanceledDetails(
                        refetchResult.data.operationById.details,
                        refetchResult.data.operationById.id,
                    );
                    setModifiedDetails(freshDetails);

                    // Calcular el nuevo total restante
                    const newTotal = freshDetails.reduce(
                        (sum: number, detail: any) => {
                            const quantity = Number(detail.quantity) || 0;
                            const unitPrice = Number(detail.unitPrice) || 0;
                            return sum + quantity * unitPrice;
                        },
                        0,
                    );

                    // Actualizar el monto del pago para reflejar lo que falta pagar
                    setPayments([
                        {
                            id: String(Date.now()),
                            method: "CASH",
                            amount: roundMoney2(newTotal),
                            referenceNumber: "",
                        },
                    ]);

                    console.log(
                        "✅ Pago parcial completado - Detalles actualizados desde el backend:",
                        freshDetails.length,
                    );
                    console.log(
                        "💰 Monto actualizado para el siguiente pago:",
                        newTotal,
                    );
                } else {
                    // Pago que en la UI se interpretó como "completo" (todos los checks).
                    // Liberar mesa en UI solo si el backend lo indicó (como LaunchedEffect en Android).
                    const wasTableFreedFlag =
                        result.data?.createIssuedDocument?.wasTableFreed ===
                        true;
                    const wasCompletedFlag =
                        result.data?.createIssuedDocument?.wasCompleted ===
                        true;
                    const refetchedOperation =
                        refetchResult.data?.operationById;

                    if (
                        (wasTableFreedFlag || wasCompletedFlag) &&
                        table?.id &&
                        updateTableInContext
                    ) {
                        const freedTable =
                            result.data?.createIssuedDocument?.table;
                        updateTableInContext({
                            id: table.id,
                            status: freedTable?.status || "AVAILABLE",
                            currentOperationId: null,
                            occupiedById: null,
                            userName: null,
                        });
                        notifyTableUpdate(
                            table.id,
                            freedTable?.status || "AVAILABLE",
                            null,
                            null,
                            null,
                        );
                        console.log(
                            "✅ Mesa liberada (wasTableFreed/wasCompleted del backend) - mesa:",
                            table.id,
                        );
                    } else if (
                        !refetchedOperation &&
                        table?.id &&
                        updateTableInContext
                    ) {
                        updateTableInContext({
                            id: table.id,
                            status: "AVAILABLE",
                            currentOperationId: null,
                            occupiedById: null,
                            userName: null,
                        });
                        notifyTableUpdate(
                            table.id,
                            "AVAILABLE",
                            null,
                            null,
                            null,
                        );
                        console.log(
                            "✅ Mesa liberada - operación ya no existe para mesa:",
                            table.id,
                        );
                    }

                    if (onPaymentSuccess) onPaymentSuccess();
                    setTimeout(() => onBack(), 1500);
                }

                // Llamar callback de éxito si existe
                if (onPaymentSuccess) {
                    onPaymentSuccess();
                }

                // Limpiar errores
            } else {
                showToast(
                    result.data?.createIssuedDocument?.message ||
                        "Error al procesar el pago",
                    "error",
                );
            }
        } catch (err: any) {
            console.error("❌ ERROR:", err);
            console.error("Error procesando pago:", err);
            showToast(err.message || "Error al procesar el pago", "error");
        } finally {
            // ⚠️ Siempre resetear ambos flags al finalizar
            isProcessingRef.current = false;
            setIsProcessing(false);
        }
    };

    const handlePrecuenta = async () => {
        const logPp = (msg: string, extra?: unknown) => {
            if (extra !== undefined) {
                console.log(`[PrintPartialPrecuenta] ${msg}`, extra);
            } else {
                console.log(`[PrintPartialPrecuenta] ${msg}`);
            }
        };

        if (!operation || !table?.id || !companyData?.branch.id || !user?.id) {
            logPp("abort: faltan operation, mesa, sucursal o usuario");
            showToast("No hay orden", "error");
            return;
        }
        if (operation.status === "COMPLETED") {
            logPp("abort: operación COMPLETED", { operationId: operation.id });
            showToast("Orden completada", "error");
            return;
        }
        setIsProcessing(true);
        try {
            const resolvedDeviceId = await getDeviceIdOrMac();
            if (!resolvedDeviceId?.trim()) {
                logPp("abort: sin deviceId");
                showToast("No se pudo identificar el equipo", "error");
                return;
            }
            const selectedDetailIds = Object.keys(itemAssignments).filter(
                (id) => itemAssignments[id],
            );
            logPp("filas UI seleccionadas (itemAssignments)", {
                count: selectedDetailIds.length,
                rowIds: selectedDetailIds,
            });
            if (selectedDetailIds.length === 0) {
                showToast("Selecciona ítems para precuenta", "error");
                return;
            }

            const qtyByRealDetailId = new Map<string, number>();
            for (const rowId of selectedDetailIds) {
                const row = detailsToUse.find(
                    (d: any) => String(d.id) === String(rowId),
                );
                if (!row) continue;
                const realId = getRealOperationDetailId(row);
                if (!realId) continue;
                const q = Number(row.quantity) || 0;
                if (q <= 0) continue;
                qtyByRealDetailId.set(
                    realId,
                    (qtyByRealDetailId.get(realId) || 0) + q,
                );
            }
            const detailItems = Array.from(qtyByRealDetailId.entries()).map(
                ([id, quantity]) => ({ id, quantity }),
            );
            logPp(
                "payload para backend detailItems (id BD + cantidad agregada)",
                detailItems,
            );
            if (detailItems.length === 0) {
                logPp("abort: detailItems vacío tras agregar por detalle real");
                showToast("No hay cantidades válidas para precuenta", "error");
                return;
            }

            const variables = {
                operationId: normalizeGraphQLId(operation.id) as string,
                detailItems,
                tableId: normalizeGraphQLId(table.id) as string,
                branchId: normalizeGraphQLId(companyData.branch.id) as string,
                userId: normalizeGraphQLId(user.id) as string,
                deviceId: resolvedDeviceId,
            };
            logPp("mutación printPartialPrecuenta variables", variables);

            const res = await printPartialPrecuentaMutation({
                variables,
            });
            if (res.errors?.length) {
                logPp("respuesta con errores GraphQL", res.errors);
            }
            logPp("respuesta GraphQL (raw)", res.data?.printPartialPrecuenta);

            if (res.data?.printPartialPrecuenta?.success) {
                const partialRes = res.data
                    .printPartialPrecuenta as typeof res.data.printPartialPrecuenta & {
                    print_locally?: boolean;
                    printLocally?: boolean;
                    document_data?: string | null;
                    documentData?: string | null;
                };
                const printLocallyFlag =
                    partialRes?.printLocally === true ||
                    partialRes?.print_locally === true;
                const docData =
                    partialRes?.documentData ??
                    partialRes?.document_data ??
                    null;
                logPp("éxito servidor", {
                    message: partialRes?.message,
                    printLocally: printLocallyFlag,
                    documentDataChars:
                        docData != null && String(docData).trim() !== ""
                            ? String(docData).length
                            : 0,
                    tableStatus: partialRes?.table?.status,
                });

                const localPrintOk = await invokeLocalIssuedDocumentPrint(
                    {
                        printLocally:
                            partialRes?.printLocally ??
                            partialRes?.print_locally,
                        documentData: docData,
                    },
                    {
                        label: "precuenta parcial",
                        operationId: operation.id,
                        deviceId: resolvedDeviceId,
                        localPrinterName:
                            getLocalTicketPrinterStorage().trim() ||
                            selectedLocalPrinterName.trim() ||
                            null,
                    },
                );
                logPp("impresión local (invokeLocalIssuedDocumentPrint)", {
                    printLocallyFlag,
                    localPrintOk,
                });

                if (printLocallyFlag && !localPrintOk) {
                    showToast(
                        "La precuenta se registró, pero no se pudo imprimir en la impresora local. Revise la impresora o SumApp Electron.",
                        "warning",
                    );
                }

                const t = res.data.printPartialPrecuenta.table || table;
                try {
                    await updateTableStatusMutation({
                        variables: {
                            tableId: table.id,
                            status: "TO_PAY",
                            userId: user.id,
                        },
                    });
                } catch (e) {}
                updateTableInContext?.({
                    id: t.id,
                    status: "TO_PAY",
                    currentOperationId: t.currentOperationId,
                    occupiedById: t.occupiedById,
                    userName: t.userName,
                });
                notifyTableUpdate(
                    t.id,
                    "TO_PAY",
                    t.currentOperationId,
                    t.occupiedById,
                    t.userName,
                );
                if (onTableChange)
                    onTableChange({ ...table, status: "TO_PAY" });
                await refetch();
                if (onPaymentSuccess) onPaymentSuccess();
                logPp("flujo OK: mesa TO_PAY, refetch hecho");
                showToast("Precuenta enviada exitosamente", "success");
            } else {
                logPp("error lógico (success=false)", {
                    message: res.data?.printPartialPrecuenta?.message,
                    data: res.data?.printPartialPrecuenta,
                });
                showToast(
                    res.data?.printPartialPrecuenta?.message ||
                        "Error al enviar precuenta",
                    "error",
                );
            }
        } catch (e: any) {
            console.error("[PrintPartialPrecuenta] excepción", e);
            showToast(e.message, "error");
        } finally {
            setIsProcessing(false);
        }
    };

    const handleCancelOperation = async () => {
        if (!canVoidInCashPay) {
            showToast(
                "No tienes permiso para anular la orden en caja.",
                "error",
            );
            return;
        }
        if (!cancellationReason.trim()) {
            showToast("Indica el motivo de la anulación.", "error");
            return;
        }
        setIsProcessing(true);
        try {
            const deviceId = await getDeviceIdOrMac();
            const res = await cancelOperationMutation({
                variables: {
                    operationId: operation?.id,
                    branchId: companyData?.branch.id,
                    userId: user?.id,
                    cancellationReason: cancellationReason.trim(),
                    deviceId,
                },
            });
            if (res.data?.cancelOperation?.success) {
                setCancellationReason("");
                setShowCancelOperationModal(false);
                updateTableInContext?.({
                    id: table?.id || "",
                    status: "AVAILABLE",
                    currentOperationId: null,
                    occupiedById: null,
                    userName: null,
                });
                onBack();
            }
        } catch (e: any) {
            showToast(e.message, "error");
        } finally {
            setIsProcessing(false);
        }
    };

    const handleTransferPlates = async () => {
        if (!selectedTransferTableId) {
            showToast("Selecciona mesa destino", "error");
            return;
        }
        setIsProcessing(true);
        try {
            const res = await transferItemsMutation({
                variables: {
                    fromOperationId: operation?.id,
                    toTableId: selectedTransferTableId,
                    detailIds: selectedDetailIds,
                    branchId: companyData?.branch.id,
                },
            });
            if (res.data?.transferItems?.success) {
                const transferData = res.data.transferItems;
                const oldTable = transferData.oldTable;
                const fromOperation = transferData.fromOperation;
                const remainingDetails = (fromOperation?.details ?? []).filter(
                    (d: { isCanceled?: boolean }) => !d.isCanceled,
                );
                const originTableFreed =
                    oldTable?.status === "AVAILABLE" ||
                    oldTable?.currentOperationId == null ||
                    remainingDetails.length === 0;

                await refetch();
                setShowTransferPlatesModal(false);

                if (originTableFreed) {
                    await releaseOriginTableSessionLock(
                        oldTable?.id ?? table?.id,
                    );
                    if (oldTable && updateTableInContext) {
                        updateTableInContext({
                            id: oldTable.id,
                            status: oldTable.status,
                            currentOperationId:
                                oldTable.currentOperationId ?? null,
                            occupiedById: oldTable.occupiedById ?? null,
                            userName: oldTable.userName ?? null,
                        });
                    }
                    notifyTableStatusUpdate(
                        oldTable ?? {
                            id: table?.id ?? "",
                            status: "AVAILABLE",
                            currentOperationId: null,
                            occupiedById: null,
                            userName: null,
                        },
                    );
                    onBack();
                }
            }
        } catch (e: any) {
            showToast(e.message, "error");
        } finally {
            setIsProcessing(false);
        }
    };

    const handleChangeTable = async () => {
        setIsProcessing(true);
        try {
            const res = await changeOperationTableMutation({
                variables: {
                    operationId: operation?.id,
                    newTableId: selectedTableId,
                    branchId: companyData?.branch.id,
                },
            });
            if (res.data?.changeOperationTable?.success) {
                const changeData = res.data.changeOperationTable;
                const oldTable = changeData.oldTable;
                await releaseOriginTableSessionLock(oldTable?.id ?? table?.id);
                if (oldTable && updateTableInContext) {
                    updateTableInContext({
                        id: oldTable.id,
                        status: oldTable.status,
                        currentOperationId: null,
                        occupiedById: null,
                        userName: null,
                    });
                }
                notifyTableStatusUpdate(
                    oldTable ?? {
                        id: table?.id ?? "",
                        status: "AVAILABLE",
                        currentOperationId: null,
                        occupiedById: null,
                        userName: null,
                    },
                );
                onBack();
            }
        } catch (e: any) {
            showToast(e.message, "error");
        } finally {
            setIsProcessing(false);
        }
    };

    const handleChangeUser = async () => {
        setIsProcessing(true);
        try {
            const res = await changeOperationUserMutation({
                variables: {
                    operationId: operation?.id,
                    newUserId: selectedUserId,
                    branchId: companyData?.branch.id,
                },
            });
            if (res.data?.changeOperationUser?.success) {
                await refetch();
                setShowChangeUserModal(false);
            }
        } catch (e: any) {
            showToast(e.message, "error");
        } finally {
            setIsProcessing(false);
        }
    };

    // Obtener lista de mozos disponibles: del servidor cuando el modal está abierto (evita caché al agregar empleados)
    const serverUsers = (usersData?.usersByBranch || []).filter(
        (u: any) => u.isActive !== false,
    );
    const contextUsers = (companyData?.branch?.users || []).filter(
        (u: any) => u.isActive !== false,
    );
    const availableUsers = showChangeUserModal
        ? serverUsers.length > 0
            ? serverUsers
            : contextUsers
        : contextUsers;

    const availableWaiters = useMemo(() => {
        const src =
            serverUsers.length > 0 ? serverUsers : contextUsers;
        return src.filter(
            (u: { role?: string }) =>
                (u.role || "").toUpperCase() === "WAITER",
        );
    }, [serverUsers, contextUsers]);

    const activeChangeTableFloors = useMemo(
        () =>
            (floorsData?.floorsByBranch ?? []).filter(
                (f: { isActive?: boolean }) => f.isActive !== false,
            ),
        [floorsData?.floorsByBranch],
    );

    const activeChangeTableTables = useMemo(
        () =>
            (tablesData?.tablesByFloor ?? []).filter(
                (t: { isActive?: boolean }) => t.isActive !== false,
            ),
        [tablesData?.tablesByFloor],
    );

    const activeTransferFloors = useMemo(
        () =>
            (transferFloorsData?.floorsByBranch ?? []).filter(
                (f: { isActive?: boolean }) => f.isActive !== false,
            ),
        [transferFloorsData?.floorsByBranch],
    );

    const activeTransferTables = useMemo(
        () =>
            (transferTablesData?.tablesByFloor ?? []).filter(
                (t: { isActive?: boolean }) => t.isActive !== false,
            ),
        [transferTablesData?.tablesByFloor],
    );

    const resolvedFloorName = useMemo(() => {
        if (!table) return null;
        if (table.floorName) return table.floorName;
        const floors = companyData?.branch?.floors;
        if (!floors?.length) return null;
        for (const f of floors) {
            if (f.tables?.some((t: any) => String(t.id) === String(table.id)))
                return f.name;
        }
        return null;
    }, [table, companyData?.branch?.floors]);

    const canOpenOrderShortcut = Boolean(
        (operation?.id ?? table?.currentOperationId) &&
            operation?.status !== "COMPLETED",
    );

    const handleOpenOrderFromCash = () => {
        if (!table || !onOpenOrder) return;

        const operationId = operation?.id ?? table.currentOperationId;
        if (operationId == null || operationId === "") {
            showToast(
                "Esta mesa no tiene una orden activa para editar.",
                "error",
            );
            return;
        }

        const coercedId =
            typeof operationId === "string" ? Number(operationId) : operationId;

        let floorId: string | undefined;
        let floorName = resolvedFloorName ?? table.floorName;
        const floors = companyData?.branch?.floors ?? [];
        for (const floor of floors) {
            if (
                floor.tables?.some(
                    (t) => String(t.id) === String(table.id),
                )
            ) {
                floorId = String(floor.id);
                floorName = floor.name;
                break;
            }
        }

        onOpenOrder({
            ...table,
            ...(floorId ? { floorId } : {}),
            floorName,
            currentOperationId: Number.isFinite(coercedId as number)
                ? (coercedId as number)
                : table.currentOperationId,
        });
    };

    /** Mozo asignado a la operación (API) o nombre en contexto de mesa (floor). */
    const resolvedWaiterName = useMemo(() => {
        const u = operation?.user as
            | {
                  fullName?: string | null;
                  firstName?: string | null;
                  lastName?: string | null;
              }
            | null
            | undefined;
        if (u) {
            const fn =
                (u.fullName && String(u.fullName).trim()) ||
                [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
            if (fn) return fn;
        }
        if (table?.userName && String(table.userName).trim())
            return String(table.userName).trim();
        return null;
    }, [operation?.user, table?.userName]);

    if (!table) return null;

    return (
        <div
            style={{
                height: "100%",
                maxHeight: "100%",
                display: "flex",
                flexDirection: "column",
                background: "#f8fafc",
                overflow: "hidden",
                fontFamily: "'Inter', sans-serif",
            }}
        >
            <header
                className="border-b border-slate-200 bg-white/95 text-slate-800 shadow-sm dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100"
                style={{
                    flexShrink: 0,
                    padding: isToolbarNarrow ? "0.5rem" : "0.65rem 1rem",
                    display: "flex",
                    flexDirection: isToolbarNarrow ? "column" : "row",
                    justifyContent: "space-between",
                    alignItems: isToolbarNarrow ? "stretch" : "center",
                    gap: isToolbarNarrow ? "0.75rem" : "1rem",
                    minWidth: 0,
                    overflow: "hidden",
                }}
            >
                <div
                    style={{
                        display: "flex",
                        gap: "1rem",
                        alignItems: "center",
                    }}
                >
                    <button
                        onClick={onBack}
                        type="button"
                        className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-slate-100 text-slate-700 transition-colors hover:bg-slate-200 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        style={{
                            padding: "0.45rem 0.55rem",
                            cursor: "pointer",
                            fontSize: "1.125rem",
                            lineHeight: 1,
                        }}
                        aria-label="Volver"
                    >
                        ←
                    </button>
                    <div style={{ minWidth: 0 }}>
                        <div
                            className="text-slate-600 dark:text-slate-300"
                            style={{
                                fontSize: "0.8125rem",
                                display: "flex",
                                flexWrap: "wrap",
                                alignItems: "center",
                                gap: "0.4rem 0.95rem",
                                lineHeight: 1.4,
                            }}
                        >
                            <span>
                                <span style={{ fontWeight: 700 }}>Piso:</span>{" "}
                                {resolvedFloorName ?? "—"}
                            </span>
                            <span aria-hidden>·</span>
                            <span>
                                <span style={{ fontWeight: 700 }}>Mozo:</span>{" "}
                                {resolvedWaiterName ?? "—"}
                            </span>
                        </div>
                        <div
                            className="text-slate-900 dark:text-slate-100"
                            style={{
                                fontWeight: 800,
                                fontSize: "1.2rem",
                                marginTop: "0.15rem",
                                letterSpacing: "0.01em",
                            }}
                        >
                            {table.name}
                        </div>
                    </div>
                </div>
                <div
                    style={{
                        display: isToolbarNarrow ? "grid" : "flex",
                        gridTemplateColumns: isToolbarNarrow
                            ? isXs
                                ? "repeat(2, minmax(0, 1fr))"
                                : "repeat(3, minmax(0, 1fr))"
                            : undefined,
                        gap: isToolbarNarrow ? "0.4rem" : "0.5rem",
                        flexWrap: isToolbarNarrow ? undefined : "wrap",
                        justifyContent: isToolbarNarrow
                            ? undefined
                            : "flex-end",
                        minWidth: 0,
                        width: isToolbarNarrow ? "100%" : "auto",
                        maxWidth: "100%",
                    }}
                >
                    <button
                        onClick={() => setShowChangeTableModal(true)}
                        className="rounded-lg border border-sky-200 bg-sky-50 text-sky-700 transition-colors hover:bg-sky-100 dark:border-sky-700 dark:bg-sky-900/30 dark:text-sky-300 dark:hover:bg-sky-900/45"
                        style={{
                            padding: isToolbarNarrow
                                ? "0.5rem 0.35rem"
                                : "0.45rem 0.6rem",
                            fontSize: isToolbarNarrow ? "0.65rem" : "0.7rem",
                            borderRadius: "6px",
                            cursor: "pointer",
                            boxSizing: "border-box",
                            width: isToolbarNarrow ? "100%" : "150px",
                            flex: isToolbarNarrow ? undefined : "0 1 150px",
                            minHeight: isToolbarNarrow ? "2.85rem" : undefined,
                            fontWeight: 600,
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            lineHeight: 1.15,
                            textAlign: "center",
                        }}
                    >
                        <span>Cambiar</span>
                        <span>Mesa</span>
                    </button>
                    <button
                        onClick={() => setShowTransferPlatesModal(true)}
                        className="rounded-lg border border-slate-300 bg-slate-100 text-slate-700 transition-colors hover:bg-slate-200 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        style={{
                            padding: isToolbarNarrow
                                ? "0.5rem 0.35rem"
                                : "0.45rem 0.6rem",
                            fontSize: isToolbarNarrow ? "0.65rem" : "0.7rem",
                            borderRadius: "6px",
                            cursor: "pointer",
                            boxSizing: "border-box",
                            width: isToolbarNarrow ? "100%" : "150px",
                            flex: isToolbarNarrow ? undefined : "0 1 150px",
                            minHeight: isToolbarNarrow ? "2.85rem" : undefined,
                            fontWeight: 600,
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            lineHeight: 1.15,
                            textAlign: "center",
                        }}
                    >
                        <span>Pasar</span>
                        <span>Platos</span>
                    </button>
                    <button
                        onClick={() => setShowChangeUserModal(true)}
                        className="rounded-lg border border-orange-200 bg-orange-50 text-orange-700 transition-colors hover:bg-orange-100 dark:border-orange-700 dark:bg-orange-900/30 dark:text-orange-300 dark:hover:bg-orange-900/45"
                        style={{
                            padding: isToolbarNarrow
                                ? "0.5rem 0.35rem"
                                : "0.4rem 0.8rem",
                            fontSize: isToolbarNarrow ? "0.65rem" : "0.75rem",
                            borderRadius: "6px",
                            cursor: "pointer",
                            boxSizing: "border-box",
                            width: isToolbarNarrow ? "100%" : "150px",
                            flex: isToolbarNarrow ? undefined : "0 1 150px",
                            minHeight: isToolbarNarrow ? "2.85rem" : undefined,
                            fontWeight: 600,
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            lineHeight: 1.15,
                            textAlign: "center",
                        }}
                    >
                        Mozo
                    </button>
                    {onOpenOrder && (
                        <button
                            type="button"
                            onClick={handleOpenOrderFromCash}
                            disabled={!canOpenOrderShortcut}
                            title="Ir a editar la orden de esta mesa"
                            className="rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 transition-colors hover:bg-indigo-100 disabled:cursor-not-allowed dark:border-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300 dark:hover:bg-indigo-900/45"
                            style={{
                                padding: isToolbarNarrow
                                    ? "0.5rem 0.35rem"
                                    : "0.45rem 0.6rem",
                                fontSize: isToolbarNarrow ? "0.65rem" : "0.7rem",
                                borderRadius: "6px",
                                cursor: "pointer",
                                boxSizing: "border-box",
                                width: isToolbarNarrow ? "100%" : "150px",
                                flex: isToolbarNarrow ? undefined : "0 1 150px",
                                minHeight: isToolbarNarrow
                                    ? "2.85rem"
                                    : undefined,
                                fontWeight: 600,
                                display: "flex",
                                flexDirection: "column",
                                alignItems: "center",
                                justifyContent: "center",
                                lineHeight: 1.15,
                                textAlign: "center",
                                opacity: canOpenOrderShortcut ? 1 : 0.6,
                            }}
                        >
                            <span>Dirigirse</span>
                            <span>a la Orden</span>
                        </button>
                    )}
                    <button
                        onClick={handlePrecuenta}
                        disabled={
                            !operation ||
                            operation.status === "COMPLETED" ||
                            isProcessing
                        }
                        className="rounded-lg border border-amber-200 bg-amber-50 text-amber-700 transition-colors hover:bg-amber-100 disabled:cursor-not-allowed dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-300 dark:hover:bg-amber-900/45"
                        style={{
                            padding: isToolbarNarrow
                                ? "0.5rem 0.35rem"
                                : "0.4rem 0.8rem",
                            fontSize: isToolbarNarrow ? "0.65rem" : "0.75rem",
                            borderRadius: "6px",
                            cursor: "pointer",
                            boxSizing: "border-box",
                            width: isToolbarNarrow ? "100%" : "150px",
                            flex: isToolbarNarrow ? undefined : "0 1 150px",
                            minHeight: isToolbarNarrow ? "2.85rem" : undefined,
                            fontWeight: 600,
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            lineHeight: 1.15,
                            textAlign: "center",
                            opacity:
                                !operation ||
                                operation.status === "COMPLETED" ||
                                isProcessing
                                    ? 0.6
                                    : 1,
                        }}
                    >
                        Precuenta
                    </button>
                    {branchTipsEnabled && (
                        <button
                            type="button"
                            onClick={() =>
                                setTipSectionOpen((open) => !open)
                            }
                            title={
                                tipSectionOpen
                                    ? "Ocultar propina"
                                    : "Agregar propina"
                            }
                            className={`rounded-lg border transition-colors ${
                                tipSectionOpen
                                    ? "border-amber-500 bg-amber-200 text-amber-950 hover:bg-amber-300 dark:border-amber-500 dark:bg-amber-700 dark:text-amber-50 dark:hover:bg-amber-600"
                                    : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-300 dark:hover:bg-amber-900/45"
                            }`}
                            style={{
                                padding: isToolbarNarrow
                                    ? "0.5rem 0.35rem"
                                    : "0.4rem 0.8rem",
                                fontSize: isToolbarNarrow ? "0.65rem" : "0.75rem",
                                borderRadius: "6px",
                                cursor: "pointer",
                                boxSizing: "border-box",
                                width: isToolbarNarrow ? "100%" : "150px",
                                flex: isToolbarNarrow ? undefined : "0 1 150px",
                                minHeight: isToolbarNarrow
                                    ? "2.85rem"
                                    : undefined,
                                fontWeight: 700,
                                display: "flex",
                                flexDirection: "column",
                                alignItems: "center",
                                justifyContent: "center",
                                lineHeight: 1.15,
                                textAlign: "center",
                            }}
                        >
                            <span>Propina</span>
                            {tipTotal > 0.001 && (
                                <span
                                    style={{
                                        fontSize: "0.62rem",
                                        fontWeight: 800,
                                        marginTop: "0.08rem",
                                        opacity: 0.95,
                                        lineHeight: 1.1,
                                    }}
                                >
                                    {currencyFormatter.format(tipTotal)}
                                </span>
                            )}
                        </button>
                    )}
                </div>
            </header>

            <section
                className="border-b border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                style={{
                    flexShrink: 0,
                    padding: isNarrow ? "0.5rem" : "0.5rem 1rem",
                    display: "flex",
                    flexDirection: isXs ? "column" : "row",
                    gap: isNarrow ? "0.5rem" : "1rem",
                    alignItems: isNarrow ? "stretch" : "center",
                }}
            >
                <div
                    style={{
                        flex: 1,
                        position: "relative",
                    }}
                >
                    <ClientSearchBar
                        variant="cash"
                        compactPlaceholder={isXs}
                        isFactura={requireRucClient}
                        label={
                            requireRucClient
                                ? "RUC (obligatorio para factura)"
                                : undefined
                        }
                        onInvalidSunatSearch={() =>
                            showToast(
                                requireRucClient
                                    ? "Para factura ingrese solo RUC (11 dígitos) y pulse la lupa."
                                    : "Ingrese DNI (8 dígitos) o RUC (11 dígitos) y pulse la lupa.",
                                "warning",
                            )
                        }
                        searchTerm={clientSearchTerm}
                        onSearchTermChange={(value) => {
                            setEnableBranchClientsQuery(true);
                            setClientSearchTerm(value);
                            setSelectedClientId("");
                            setSelectedClientSnapshot(null);
                        }}
                        selectedClient={
                            selectedClientId && selectedClient
                                ? {
                                      id: selectedClient.id,
                                      name: selectedClient.name || "",
                                      documentType:
                                          selectedClient.documentType || "DNI",
                                      documentNumber:
                                          selectedClient.documentNumber || "",
                                  }
                                : null
                        }
                        onSelectClient={(client) => selectClient(client)}
                        onClearClient={clearClientSelection}
                        filteredClients={filteredClients}
                        sunatSearchLoading={sunatSearchLoading}
                        onSearchSunat={handleSearchSunat}
                        onOpenCreateClient={() => {
                            setEnableBranchClientsQuery(true);
                            setShowCreateClientModal(true);
                        }}
                        onOpenEditClient={() => setShowEditClientModal(true)}
                        showCreateClientModal={showCreateClientModal}
                        onCloseCreateClientModal={() =>
                            setShowCreateClientModal(false)
                        }
                        onCreateClientSuccess={() => {
                            setEnableBranchClientsQuery(true);
                            queueMicrotask(() => {
                                void refetchClients();
                            });
                        }}
                        showEditClientModal={showEditClientModal}
                        editClientForModal={
                            showEditClientModal && selectedClient
                                ? {
                                      id: selectedClient.id,
                                      name: selectedClient.name || "",
                                      documentType:
                                          selectedClient.documentType || "",
                                      documentNumber:
                                          selectedClient.documentNumber || "",
                                      email: selectedClient.email,
                                      phone: selectedClient.phone,
                                      address: selectedClient.address,
                                  }
                                : null
                        }
                        onCloseEditClientModal={() =>
                            setShowEditClientModal(false)
                        }
                        onEditClientSuccess={async () => {
                            setEnableBranchClientsQuery(true);
                            const result = await refetchClients();
                            const updated = (
                                result.data?.personsByBranch || []
                            ).find(
                                (c: { id: string }) =>
                                    c.id === selectedClient?.id,
                            );
                            if (updated) {
                                selectClient(updated);
                            }
                            setShowEditClientModal(false);
                        }}
                    />
                </div>
            </section>

            <main
                className="bg-slate-50 dark:bg-slate-950"
                style={{
                    flex: 1,
                    display: "flex",
                    flexDirection: isNarrow ? "column" : "row",
                    minHeight: 0,
                    overflowY: isNarrow ? "auto" : "hidden",
                    padding: isNarrow ? "0.25rem" : "0.5rem",
                    gap: isNarrow ? "0.75rem" : "0.5rem",
                }}
            >
                <section
                    className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900"
                    style={{
                        flex: isSmallDesktop ? "65%" : "70%",
                        display: "flex",
                        flexDirection: "column",
                    }}
                >
                    <div
                        className="border-b border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        style={{
                            display: "grid",
                            gridTemplateColumns: isNarrow
                                ? "40px 40px 1fr 90px"
                                : "40px 40px 1fr 80px 80px 100px",
                            padding: isNarrow ? "0.6rem 0.4rem" : "0.5rem",
                            fontWeight: 800,
                            fontSize: isNarrow ? "0.75rem" : "0.7rem",
                        }}
                    >
                        <div>SEL</div>
                        <div>CANT</div>
                        <div>PRODUCTO</div>
                        <div style={{ textAlign: "right" }}>
                            {isNarrow ? "TOTAL" : "UNIT"}
                        </div>
                        {!isNarrow && (
                            <div style={{ textAlign: "right" }}>TOTAL</div>
                        )}
                        {!isNarrow && (
                            <div style={{ textAlign: "center" }}>OPC</div>
                        )}
                    </div>
                    <div
                        className="border-b border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80"
                        style={{
                            padding: "0.35rem 0.5rem",
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            gap: "0.5rem 0.75rem",
                            fontSize: "0.7rem",
                        }}
                    >
                        <span
                            className="text-slate-500 dark:text-slate-400"
                            style={{ fontWeight: 600 }}
                        >
                            Selección:
                        </span>

                        <label
                            className="inline-flex cursor-pointer items-center gap-1.5 text-slate-700 dark:text-slate-200"
                            style={{ userSelect: "none" }}
                        >
                            <input
                                type="checkbox"
                                checked={
                                    detailsToUse.length > 0 &&
                                    detailsToUse.every(
                                        (d: any) =>
                                            !!itemAssignments[String(d.id)],
                                    )
                                }
                                ref={(el) => {
                                    if (!el) return;
                                    const anyChecked = detailsToUse.some(
                                        (d: any) =>
                                            !!itemAssignments[String(d.id)],
                                    );
                                    const allChecked =
                                        detailsToUse.length > 0 &&
                                        detailsToUse.every(
                                            (d: any) =>
                                                !!itemAssignments[String(d.id)],
                                        );
                                    el.indeterminate =
                                        anyChecked && !allChecked;
                                }}
                                onChange={() => {
                                    const allOn =
                                        detailsToUse.length > 0 &&
                                        detailsToUse.every(
                                            (d: any) =>
                                                !!itemAssignments[String(d.id)],
                                        );
                                    if (allOn) handleDeselectAllLineItems();
                                    else handleSelectAllLineItems();
                                }}
                                disabled={
                                    !operation ||
                                    operation.status === "COMPLETED" ||
                                    detailsToUse.length === 0 ||
                                    isProcessing
                                }
                                style={{
                                    width: "16px",
                                    height: "16px",
                                    accentColor: "#4f46e5",
                                }}
                            />
                            Marcar todo
                        </label>
                        <label
                            className="inline-flex cursor-pointer items-center gap-1.5 text-slate-700 dark:text-slate-200"
                            style={{ userSelect: "none" }}
                        >
                            <input
                                type="checkbox"
                                checked={false}
                                onChange={() => {
                                    handleDeselectAllLineItems();
                                }}
                                disabled={
                                    !operation ||
                                    operation.status === "COMPLETED" ||
                                    detailsToUse.length === 0 ||
                                    isProcessing
                                }
                                style={{
                                    width: "16px",
                                    height: "16px",
                                    accentColor: "#64748b",
                                }}
                            />
                            Desmarcar todo
                        </label>
                    </div>
                    <div style={{ flex: 1, overflowY: "auto" }}>
                        {isOperationLoading ? (
                            <div className="flex flex-col items-center justify-center gap-3 py-16 text-slate-500 dark:text-slate-400">
                                <div className="h-10 w-10 animate-spin rounded-full border-2 border-indigo-500/30 border-t-indigo-500" />
                                <span className="text-sm font-medium">
                                    Cargando orden…
                                </span>
                            </div>
                        ) : (
                        detailsToUse.map((d: any) => {
                            const lineDiscount = getDetailLineDiscount(d);
                            const promotionName = getDetailPromotionName(d);
                            const lineGross =
                                (Number(d.quantity) || 0) *
                                (Number(d.unitPrice) || 0);
                            const lineNet = roundMoney2(
                                lineGross - lineDiscount,
                            );
                            const badgePromo = findBadgePromotion(
                                { id: d.productId, name: d.productName, ...d },
                                activePromotions,
                            );

                            return (
                                <div
                                    key={d.id}
                                    className={`${itemAssignments[d.id] ? "bg-sky-50 dark:bg-sky-900/20" : "bg-white dark:bg-slate-900"} border-b border-slate-100 dark:border-slate-800`}
                                    style={{
                                        display: "grid",
                                        gridTemplateColumns: isNarrow
                                            ? "40px 40px 1fr 90px"
                                            : "40px 40px 1fr 80px 80px 100px",
                                        padding: isNarrow
                                            ? "0.75rem 0.4rem"
                                            : "0.5rem",
                                        fontSize: isNarrow
                                            ? "0.9rem"
                                            : "0.8rem",
                                        alignItems: "center",
                                    }}
                                >
                                    <input
                                        type="checkbox"
                                        checked={!!itemAssignments[d.id]}
                                        onChange={() =>
                                            handleToggleItemSelection(d.id)
                                        }
                                        style={{
                                            width: "20px",
                                            height: "20px",
                                            accentColor: "#4f46e5",
                                        }}
                                    />
                                    <div
                                        className="text-slate-800 dark:text-slate-100"
                                        style={{ fontWeight: 800 }}
                                    >
                                        {d.quantity}
                                    </div>
                                    <div className="text-slate-700 dark:text-slate-200">
                                        <div
                                            style={{
                                                fontWeight: 600,
                                                display: "flex",
                                                alignItems: "center",
                                                gap: "0.35rem",
                                                flexWrap: "wrap",
                                            }}
                                        >
                                            <span>{d.productName}</span>
                                            {badgePromo && (
                                                <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[0.65rem] font-bold text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">
                                                    {promotionBadgeLabel(
                                                        badgePromo,
                                                    )}
                                                </span>
                                            )}
                                        </div>
                                        {lineDiscount > 0 && (
                                            <div className="mt-0.5 flex items-center gap-1 text-xs text-green-600 dark:text-green-400">
                                                <span>
                                                    Descuento: -
                                                    {currencyFormatter.format(
                                                        lineDiscount,
                                                    )}
                                                </span>
                                                {promotionName && (
                                                    <span className="text-slate-400 dark:text-slate-500">
                                                        ({promotionName})
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                        {d.productType === "PROMOTION" &&
                                            d.comboComponents?.length > 0 && (
                                                <div className="mt-1 space-y-0.5">
                                                    {d.comboComponents.map(
                                                        (
                                                            comp: any,
                                                            ci: number,
                                                        ) => (
                                                            <div
                                                                key={ci}
                                                                className="flex items-center gap-1 text-xs text-orange-600 dark:text-orange-300"
                                                            >
                                                                <span>•</span>
                                                                <span>
                                                                    {
                                                                        comp.productName
                                                                    }
                                                                </span>
                                                                {Number(
                                                                    comp.quantity,
                                                                ) > 1 && (
                                                                    <span className="text-slate-400 dark:text-slate-500">
                                                                        ×
                                                                        {
                                                                            comp.quantity
                                                                        }
                                                                    </span>
                                                                )}
                                                            </div>
                                                        ),
                                                    )}
                                                </div>
                                            )}
                                        {d.notes && (
                                            <div className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                                                {d.notes}
                                            </div>
                                        )}
                                        {isNarrow && (
                                            <div
                                                className="text-slate-500 dark:text-slate-400"
                                                style={{
                                                    fontSize: "0.7rem",
                                                    marginTop: "2px",
                                                }}
                                            >
                                                PU:{" "}
                                                {currencyFormatter.format(
                                                    d.unitPrice,
                                                )}
                                                {d.quantity > 1 &&
                                                    !String(d.id).includes(
                                                        "-split",
                                                    ) && (
                                                        <button
                                                            onClick={() =>
                                                                handleSplitItem(
                                                                    d.id,
                                                                )
                                                            }
                                                            className="ml-2 text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
                                                            style={{
                                                                background:
                                                                    "none",
                                                                border: "none",
                                                                padding: 0,
                                                            }}
                                                        >
                                                            Dividir
                                                        </button>
                                                    )}
                                                {String(d.id).includes(
                                                    "-split",
                                                ) && (
                                                    <button
                                                        onClick={() =>
                                                            handleMergeItem(
                                                                d.id,
                                                            )
                                                        }
                                                        className="ml-2 text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
                                                        style={{
                                                            background: "none",
                                                            border: "none",
                                                            padding: 0,
                                                        }}
                                                    >
                                                        Unir
                                                    </button>
                                                )}
                                                {canVoidInCashPay && (
                                                    <button
                                                        onClick={() =>
                                                            handleDeleteItem(
                                                                d.id,
                                                            )
                                                        }
                                                        className="ml-2 text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                                                        style={{
                                                            background: "none",
                                                            border: "none",
                                                            padding: 0,
                                                        }}
                                                    >
                                                        Quitar
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                    {isNarrow && (
                                        <div
                                            style={{
                                                textAlign: "right",
                                                fontWeight: 700,
                                            }}
                                        >
                                            {lineDiscount > 0 && (
                                                <div className="text-[0.65rem] font-normal text-slate-400 line-through dark:text-slate-500">
                                                    {currencyFormatter.format(
                                                        lineGross,
                                                    )}
                                                </div>
                                            )}
                                            {currencyFormatter.format(lineNet)}
                                        </div>
                                    )}
                                    {!isNarrow && (
                                        <>
                                            <div style={{ textAlign: "right" }}>
                                                {currencyFormatter.format(
                                                    d.unitPrice,
                                                )}
                                            </div>
                                            <div
                                                style={{
                                                    textAlign: "right",
                                                    fontWeight: 700,
                                                }}
                                            >
                                                {lineDiscount > 0 && (
                                                    <div className="text-[0.65rem] font-normal text-slate-400 line-through dark:text-slate-500">
                                                        {currencyFormatter.format(
                                                            lineGross,
                                                        )}
                                                    </div>
                                                )}
                                                {currencyFormatter.format(
                                                    lineNet,
                                                )}
                                            </div>
                                            <div
                                                style={{ textAlign: "center" }}
                                            >
                                                {d.quantity > 1 &&
                                                    !String(d.id).includes(
                                                        "-split",
                                                    ) && (
                                                        <button
                                                            onClick={() =>
                                                                handleSplitItem(
                                                                    d.id,
                                                                )
                                                            }
                                                            className="text-lg"
                                                        >
                                                            ✂️
                                                        </button>
                                                    )}
                                                {String(d.id).includes(
                                                    "-split",
                                                ) && (
                                                    <button
                                                        onClick={() =>
                                                            handleMergeItem(
                                                                d.id,
                                                            )
                                                        }
                                                        className="text-lg"
                                                    >
                                                        🔗
                                                    </button>
                                                )}
                                                {canVoidInCashPay && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            handleDeleteItem(
                                                                d.id,
                                                            )
                                                        }
                                                        className="text-lg"
                                                        title="Quitar ítem"
                                                    >
                                                        🗑️
                                                    </button>
                                                )}
                                            </div>
                                        </>
                                    )}
                                </div>
                            );
                        })
                        )}
                    </div>
                    <div
                        className="border-t border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
                        style={{
                            padding: "0.5rem",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-end",
                        }}
                    >
                        <div
                            style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: "0.5rem",
                            }}
                        >
                            <div
                                className="text-slate-500 dark:text-slate-400"
                                style={{
                                    fontSize: "0.7rem",
                                    fontWeight: 600,
                                }}
                            >
                                Descuentos:
                            </div>

                            <div
                                style={{
                                    display: "flex",
                                    gap: "0.5rem",
                                    flexWrap: "wrap",
                                }}
                            >
                                <input
                                    type="number"
                                    placeholder="Desc S/"
                                    min={0}
                                    step={0.01}
                                    value={discountAmount || ""}
                                    disabled={discountPct > 0}
                                    onChange={(e) => {
                                        const v = Math.max(
                                            0,
                                            parseFloat(e.target.value) || 0,
                                        );
                                        setDiscountAmount(v);
                                        if (v > 0) setDiscountPercent(0);
                                    }}
                                    className="rounded-md border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:disabled:bg-slate-700 dark:disabled:text-slate-500"
                                    style={{
                                        width: isNarrow ? "100px" : "80px",
                                        padding: "0.4rem",
                                        fontSize: isNarrow
                                            ? "0.9rem"
                                            : "0.75rem",
                                        borderRadius: "6px",
                                    }}
                                />
                                <input
                                    type="number"
                                    placeholder="Desc %"
                                    min={0}
                                    max={100}
                                    step={0.5}
                                    value={discountPercent || ""}
                                    disabled={discountAmount > 0}
                                    onChange={(e) => {
                                        const v = Math.max(
                                            0,
                                            Math.min(
                                                100,
                                                parseFloat(e.target.value) || 0,
                                            ),
                                        );
                                        setDiscountPercent(v);
                                        if (v > 0) setDiscountAmount(0);
                                    }}
                                    className="rounded-md border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:disabled:bg-slate-700 dark:disabled:text-slate-500"
                                    style={{
                                        width: isNarrow ? "100px" : "80px",
                                        padding: "0.4rem",
                                        fontSize: isNarrow
                                            ? "0.9rem"
                                            : "0.75rem",
                                        borderRadius: "6px",
                                    }}
                                />
                            </div>
                        </div>
                        <div
                            style={{
                                display: "flex",
                                flexDirection: "column",
                                alignItems: "flex-end",
                                gap: "0.2rem",
                            }}
                        >
                            <div
                                className="text-slate-500 dark:text-slate-400"
                                style={{
                                    fontSize: "0.75rem",
                                    fontWeight: 600,
                                }}
                            >
                                Subtotal: {currencyFormatter.format(subtotal)}
                            </div>
                            <div
                                className="text-slate-500 dark:text-slate-400"
                                style={{
                                    fontSize: "0.75rem",
                                    fontWeight: 600,
                                }}
                            >
                                IGV ({igvPercentage}%):{" "}
                                {currencyFormatter.format(igvAmount)}
                            </div>
                            {itemsPromoDiscount > 0 && (
                                <div
                                    className="text-green-600 dark:text-green-400"
                                    style={{
                                        fontSize: "0.75rem",
                                        fontWeight: 600,
                                    }}
                                >
                                    Desc. promoción: -
                                    {currencyFormatter.format(
                                        itemsPromoDiscount,
                                    )}
                                </div>
                            )}
                            {globalDiscount > 0 && (
                                <div
                                    className="text-red-600 dark:text-red-400"
                                    style={{
                                        fontSize: "0.75rem",
                                        fontWeight: 600,
                                    }}
                                >
                                    Descuento manual: -
                                    {currencyFormatter.format(globalDiscount)}
                                </div>
                            )}
                            <div
                                className="text-slate-500 dark:text-slate-400"
                                style={{
                                    fontSize: isNarrow ? "1.1rem" : "0.9rem",
                                }}
                            >
                                Total:{" "}
                                {currencyFormatter.format(subtotal + igvAmount)}
                            </div>
                            <div
                                className="text-slate-900 dark:text-slate-100"
                                style={{
                                    fontSize: isNarrow ? "1.5rem" : "1.2rem",
                                    fontWeight: 900,
                                }}
                            >
                                Pagar: {currencyFormatter.format(totalToPay)}
                            </div>
                        </div>
                    </div>
                </section>

                <section
                    className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900"
                    style={{
                        flex: isNarrow
                            ? "auto"
                            : isSmallDesktop
                              ? "35%"
                              : "30%",
                        padding: isNarrow ? "0.75rem" : "1rem",
                        display: "flex",
                        flexDirection: "column",
                        gap: "1rem",
                    }}
                >
                    {reservationDepositAmount > 0.01 && (
                        <div
                            className="rounded-lg border border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-900/30 dark:text-sky-100"
                            style={{
                                padding: "0.5rem",
                                fontSize: "0.72rem",
                                fontWeight: 600,
                            }}
                        >
                            <div>
                                Adelanto reserva
                                {operation?.reservationDepositGuestName
                                    ? ` (${operation.reservationDepositGuestName})`
                                    : ""}
                                :{" "}
                                {currencyFormatter.format(reservationDepositAmount)}
                                {reservationDepositApplied && (
                                    <span className="text-sky-600 dark:text-sky-300">
                                        {" "}
                                        (aplicado)
                                    </span>
                                )}
                            </div>
                            {reservationDepositPending > 0.01 && (
                                <div style={{ marginTop: "0.2rem" }}>
                                    {depositInUse > 0
                                        ? "Se descontará al cobrar: "
                                        : "Queda para otra parte: "}
                                    {currencyFormatter.format(
                                        depositInUse > 0
                                            ? Math.min(depositInUse, totalToPay)
                                            : reservationDepositPending,
                                    )}
                                </div>
                            )}
                            {isPayingPart &&
                                depositInUse - totalToPay > 0.01 && (
                                    <div style={{ marginTop: "0.2rem" }}>
                                        Quedará para la siguiente parte:{" "}
                                        {currencyFormatter.format(
                                            depositInUse - totalToPay,
                                        )}
                                    </div>
                                )}
                            {reservationDepositPending > 0.01 &&
                                isPayingPart && (
                                    <label className="mt-1.5 flex cursor-pointer items-center gap-2">
                                        <input
                                            type="checkbox"
                                            checked={useDepositInPart}
                                            onChange={(e) =>
                                                setUseDepositInPart(
                                                    e.target.checked,
                                                )
                                            }
                                        />
                                        Usar adelanto en esta parte
                                    </label>
                                )}
                        </div>
                    )}
                    <div
                        className="rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-200"
                        style={{
                            padding: "0.5rem",
                            textAlign: "center",
                            borderRadius: "4px",
                        }}
                    >
                        <div style={{ fontSize: "0.7rem" }}>
                            {reservationDepositPending > 0.01
                                ? "A COBRAR AHORA"
                                : "DEUDA"}
                        </div>
                        <div style={{ fontSize: "1.5rem", fontWeight: 900 }}>
                            {currencyFormatter.format(
                                reservationDepositPending > 0.01
                                    ? amountDueNow
                                    : totalToPay,
                            )}
                        </div>
                        {reservationDepositPending > 0.01 && (
                            <div
                                className="text-indigo-600/80 dark:text-indigo-300/80"
                                style={{ fontSize: "0.65rem" }}
                            >
                                Consumo: {currencyFormatter.format(totalToPay)}
                            </div>
                        )}
                    </div>
                    <div style={{ flex: 1, overflowY: "auto" }}>
                        <div
                            style={{
                                display: "flex",
                                justifyContent: "space-between",
                                marginBottom: "0.3rem",
                                alignItems: "center",
                            }}
                        >
                            <span
                                className="text-slate-700 dark:text-slate-200"
                                style={{ fontSize: "0.8rem", fontWeight: 800 }}
                            >
                                PAGOS
                            </span>
                            <button
                                type="button"
                                onClick={addPayment}
                                disabled={!canAddPaymentMethod}
                                className="rounded-md border border-slate-300 bg-slate-100 px-2 py-1 text-slate-700 transition-colors hover:bg-slate-200 disabled:cursor-not-allowed dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                                style={{
                                    fontSize: "1.0rem",
                                    padding: "0.5rem",
                                    opacity: canAddPaymentMethod ? 1 : 0.45,
                                    cursor: canAddPaymentMethod
                                        ? "pointer"
                                        : "not-allowed",
                                }}
                            >
                                + Pago
                            </button>
                        </div>
                        {depositChange > 0.01 && (
                            <div className="mb-2 rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-xs font-semibold text-emerald-800 dark:border-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-200">
                                El adelanto cubre la cuenta. Devuelva{" "}
                                {currencyFormatter.format(depositChange)} al
                                cliente y elija abajo con qué método: saldrá de
                                caja como egreso.
                            </div>
                        )}
                        {payments.map((p) => (
                            <div
                                key={p.id}
                                className="rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/50"
                                style={{
                                    padding: "0.4rem",
                                    marginBottom: "0.4rem",
                                    borderRadius: "4px",
                                }}
                            >
                                <div
                                    style={{
                                        display: "flex",
                                        justifyContent: "space-between",
                                        marginBottom: "0.2rem",
                                    }}
                                >
                                    <select
                                        value={p.method}
                                        onChange={(e) =>
                                            updatePayment(
                                                p.id,
                                                "method",
                                                e.target.value,
                                            )
                                        }
                                        className="rounded-md border border-slate-300 bg-white text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                                        style={{
                                            flex: 1,
                                            marginRight: "0.4rem",
                                            padding: "0.75rem",
                                            fontSize: "1rem",
                                            borderRadius: "6px",
                                        }}
                                    >
                                        {PAYMENT_METHODS.map(
                                            ({ value, label }) => (
                                                <option
                                                    key={value}
                                                    value={value}
                                                >
                                                    {label}
                                                </option>
                                            ),
                                        )}
                                    </select>
                                    {payments.length > 1 && (
                                        <button
                                            onClick={() => removePayment(p.id)}
                                            className="rounded-md border border-red-300 bg-red-50 text-red-700 transition-colors hover:bg-red-100 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300 dark:hover:bg-red-900/45"
                                            style={{
                                                padding: "0 1rem",
                                                borderRadius: "6px",
                                                cursor: "pointer",
                                                fontWeight: 900,
                                                fontSize: "1.2rem",
                                            }}
                                        >
                                            ✕
                                        </button>
                                    )}
                                </div>
                                <input
                                    type="number"
                                    step="0.01"
                                    value={p.amount === 0 ? "" : p.amount}
                                    onChange={(e) =>
                                        updatePayment(
                                            p.id,
                                            "amount",
                                            Number(e.target.value),
                                        )
                                    }
                                    className="rounded-md border border-slate-300 bg-white text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                                    style={{
                                        width: "100%",
                                        fontWeight: 800,
                                        padding: "0.75rem",
                                        fontSize: "1.2rem",
                                        borderRadius: "6px",
                                    }}
                                />
                                {paymentMethodSendsReference(p.method) && (
                                    <input
                                        type="text"
                                        placeholder="Nº operación (opcional)"
                                        value={p.referenceNumber}
                                        onChange={(e) =>
                                            updatePayment(
                                                p.id,
                                                "referenceNumber",
                                                e.target.value,
                                            )
                                        }
                                        className="mt-2 w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                                    />
                                )}
                                {p.method === "YAPE" && (
                                    <YapeReceiptPicker
                                        amount={Number(p.amount) || 0}
                                        selectedId={p.yapeReceiptId}
                                        takenIds={payments.flatMap((o) =>
                                            o.id !== p.id && o.yapeReceiptId
                                                ? [o.yapeReceiptId]
                                                : [],
                                        )}
                                        disabled={isProcessing}
                                        onPick={(receipt) =>
                                            setPayments((prev) =>
                                                applyReceiptToRow(
                                                    prev,
                                                    p.id,
                                                    receipt,
                                                    amountDueNow,
                                                ),
                                            )
                                        }
                                    />
                                )}
                            </div>
                        ))}
                    </div>
                    {branchTipsEnabled && tipSectionOpen && (
                        <div style={{ marginBottom: "0.5rem" }}>
                                <div
                                    className="rounded-lg border border-amber-400/80 bg-amber-50/80 p-3 dark:border-amber-700 dark:bg-slate-950/80"
                                    style={{
                                        boxShadow:
                                            "inset 0 0 0 1px rgba(251, 191, 36, 0.08)",
                                    }}
                                >
                                    <div
                                        style={{
                                            display: "flex",
                                            justifyContent: "space-between",
                                            alignItems: "center",
                                            marginBottom: "0.35rem",
                                        }}
                                    >
                                        <span
                                            className="text-amber-900 dark:text-amber-300"
                                            style={{
                                                fontSize: "0.75rem",
                                                fontWeight: 800,
                                                letterSpacing: "0.02em",
                                            }}
                                        >
                                            PROPINA (opcional)
                                        </span>
                                        <div className="flex items-center gap-2">
                                            {branchSuggestedTipPercent != null &&
                                                branchSuggestedTipPercent >
                                                    0 && (
                                                    <button
                                                        type="button"
                                                        onClick={
                                                            applySuggestedTipPercent
                                                        }
                                                        className="rounded border border-amber-400 bg-white px-2 py-0.5 text-xs font-bold text-amber-800 dark:border-amber-600 dark:bg-slate-900 dark:text-amber-200"
                                                    >
                                                        {
                                                            branchSuggestedTipPercent
                                                        }
                                                        %
                                                    </button>
                                                )}
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setTipSectionOpen(false)
                                                }
                                                className="rounded border border-amber-300 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:border-amber-700 dark:text-amber-300"
                                                title="Ocultar propina"
                                            >
                                                Ocultar
                                            </button>
                                        </div>
                                    </div>
                                    <select
                                        value={tipWaiterId}
                                        onChange={(e) =>
                                            setTipWaiterId(e.target.value)
                                        }
                                        className="mb-2 w-full rounded-md border border-amber-400/70 bg-white px-2 py-2 text-sm dark:border-amber-700 dark:bg-slate-900 dark:text-slate-100"
                                    >
                                        <option value="">
                                            Mozo beneficiario…
                                        </option>
                                        {availableWaiters.map((u: any) => (
                                            <option key={u.id} value={u.id}>
                                                {[u.firstName, u.lastName]
                                                    .filter(Boolean)
                                                    .join(" ") || u.dni}
                                            </option>
                                        ))}
                                    </select>
                                    {tipLines.map((line) => (
                                        <div key={line.id} className="mb-2">
                                            <div className="flex gap-2">
                                                <select
                                                    value={line.method}
                                                    onChange={(e) =>
                                                        updateTipLine(
                                                            line.id,
                                                            "method",
                                                            e.target.value,
                                                        )
                                                    }
                                                    className="flex-1 rounded-md border border-amber-400/70 bg-white px-2 py-2 text-sm dark:border-amber-700 dark:bg-slate-900 dark:text-slate-100"
                                                >
                                                    {PAYMENT_METHODS.filter(
                                                        (m) =>
                                                            m.value !==
                                                            "CREDITO",
                                                    ).map(
                                                        ({ value, label }) => (
                                                            <option
                                                                key={value}
                                                                value={value}
                                                            >
                                                                {label}
                                                            </option>
                                                        ),
                                                    )}
                                                </select>
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    min={0}
                                                    placeholder="0.00"
                                                    value={
                                                        line.amount === 0
                                                            ? ""
                                                            : line.amount
                                                    }
                                                    onChange={(e) =>
                                                        updateTipLine(
                                                            line.id,
                                                            "amount",
                                                            Number(
                                                                e.target.value,
                                                            ),
                                                        )
                                                    }
                                                    className="w-28 rounded-md border border-amber-400/70 bg-white px-2 py-2 text-right text-sm font-bold text-slate-800 dark:border-amber-700 dark:bg-slate-900 dark:text-slate-100"
                                                />
                                            </div>
                                            {paymentMethodSendsReference(
                                                line.method,
                                            ) && (
                                                <input
                                                    type="text"
                                                    placeholder="Nº operación Yape/Plin"
                                                    value={line.referenceNumber}
                                                    onChange={(e) =>
                                                        updateTipLine(
                                                            line.id,
                                                            "referenceNumber",
                                                            e.target.value,
                                                        )
                                                    }
                                                    className="mt-1 w-full rounded-md border border-amber-400/70 bg-white px-2 py-1 text-sm dark:border-amber-700 dark:bg-slate-900 dark:text-slate-100"
                                                />
                                            )}
                                        </div>
                                    ))}
                                    {tipTotal > 0 && (
                                        <div
                                            className="text-amber-900 dark:text-amber-200"
                                            style={{
                                                fontSize: "0.7rem",
                                                fontWeight: 700,
                                            }}
                                        >
                                            Propina:{" "}
                                            {currencyFormatter.format(tipTotal)}{" "}
                                            (no incluida en el comprobante)
                                        </div>
                                    )}
                                </div>
                        </div>
                    )}
                    <div
                        className="border-t border-slate-200 pt-2 dark:border-slate-700"
                        style={{
                            paddingTop: "0.5rem",
                        }}
                    >
                        <div
                            style={{
                                display: "flex",
                                justifyContent: "space-between",
                                fontSize: "0.8rem",
                                fontWeight: 800,
                                marginBottom: "0.5rem",
                            }}
                            className="text-slate-700 dark:text-slate-200"
                        >
                            <span>
                                RESTA:{" "}
                                {currencyFormatter.format(
                                    Math.max(0, remaining),
                                )}
                            </span>
                            {vuelto > 0 && (
                                <span className="text-emerald-600 dark:text-emerald-400">
                                    Vuelto: {currencyFormatter.format(vuelto)}
                                </span>
                            )}
                        </div>
                        <div
                            style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: isNarrow ? "0.75rem" : "0.5rem",
                            }}
                        >
                            <div
                                className="text-slate-500 dark:text-slate-400"
                                style={{
                                    fontSize: "0.65rem",
                                    fontWeight: 700,
                                }}
                            >
                                {isElectron ? "Cobrar e imprimir" : "Cobrar"}
                            </div>
                            {!isElectron && (
                                <div
                                    className="rounded-md border border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
                                    style={{
                                        fontSize: "0.6rem",
                                        marginBottom: "0.2rem",
                                        fontWeight: 600,
                                        padding: "0.3rem",
                                        borderRadius: "4px",
                                    }}
                                >
                                    ⚠️ La impresión física directa solo está
                                    disponible en la versión de escritorio.
                                </div>
                            )}
                            {payDocumentsOrdered.length === 0 ? (
                                <div
                                    className="text-slate-400 dark:text-slate-500"
                                    style={{
                                        fontSize: "0.75rem",
                                        padding: "0.5rem 0",
                                    }}
                                >
                                    No hay tipos de documento configurados en la
                                    sucursal.
                                </div>
                            ) : (
                                <div
                                    style={{
                                        display: "flex",
                                        flexWrap: "wrap",
                                        gap: "0.4rem",
                                    }}
                                >
                                    {payDocumentsOrdered.map((d: any) => {
                                        const bg = isFacturaPayDocument(d)
                                            ? "#4f46e5"
                                            : isBoletaPayDocument(d)
                                              ? "#059669"
                                              : "#475569";
                                        const disabled =
                                            isProcessing || !paymentsCoverDebt;
                                        return (
                                            <button
                                                key={d.id}
                                                type="button"
                                                onClick={() =>
                                                    void handleDocumentPayClick(
                                                        String(d.id),
                                                    )
                                                }
                                                disabled={disabled}
                                                title={d.description}
                                                className="rounded-md border border-transparent bg-slate-600 text-white transition-colors hover:brightness-110 disabled:cursor-not-allowed disabled:bg-slate-300 dark:disabled:bg-slate-700"
                                                style={{
                                                    flex: "1 1 calc(33.33% - 0.4rem)",
                                                    minWidth: "5.5rem",
                                                    padding: "0.65rem 0.35rem",
                                                    background: disabled
                                                        ? "#cbd5e0"
                                                        : bg,
                                                    color: "white",
                                                    borderRadius: "6px",
                                                    fontWeight: 800,
                                                    fontSize: "0.72rem",
                                                    cursor: disabled
                                                        ? "not-allowed"
                                                        : "pointer",
                                                    lineHeight: 1.2,
                                                }}
                                            >
                                                {payDocumentButtonLabel(d)}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                        {canVoidInCashPay && (
                            <button
                                type="button"
                                onClick={() => {
                                    setCancellationReason("");
                                    setShowCancelOperationModal(true);
                                }}
                                className="w-full rounded-md border border-red-300 bg-red-50 text-red-700 transition-colors hover:bg-red-100 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300 dark:hover:bg-red-900/45"
                                style={{
                                    width: "100%",
                                    marginTop: "0.8rem",
                                    padding: "0.5rem",
                                    borderRadius: "6px",
                                    fontSize: "0.75rem",
                                    fontWeight: 800,
                                    cursor: "pointer",
                                }}
                            >
                                Anular Orden
                            </button>
                        )}
                        
                    </div>
                </section>
            </main>

            {showChangeTableModal && (
                <div className={cashModalOverlayClass}>
                    <div className={cashModalPanelClass}>
                        <h3 className={cashModalTitleClass}>Cambiar Mesa</h3>
                        <select
                            value={selectedFloorId}
                            onChange={(e) => setSelectedFloorId(e.target.value)}
                            className={cashModalSelectClass}
                        >
                            <option value="">Piso...</option>
                            {activeChangeTableFloors.map((f: any) => (
                                <option key={f.id} value={f.id}>
                                    {f.name}
                                </option>
                            ))}
                        </select>
                        <select
                            value={selectedTableId}
                            onChange={(e) => setSelectedTableId(e.target.value)}
                            className={`${cashModalSelectClass} mb-4`}
                        >
                            <option value="">Mesa...</option>
                            {activeChangeTableTables.map((t: any) => (
                                <option key={t.id} value={t.id}>
                                    {t.name}
                                </option>
                            ))}
                        </select>
                        <div className={cashModalActionsClass}>
                            <button
                                type="button"
                                onClick={() => setShowChangeTableModal(false)}
                                className={cashModalBtnSecondaryClass}
                            >
                                Volver
                            </button>
                            <button
                                type="button"
                                onClick={handleChangeTable}
                                className={cashModalBtnPrimaryClass}
                            >
                                Cambiar
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showTransferPlatesModal && (
                <div className={cashModalOverlayClass}>
                    <div className={cashModalPanelClass}>
                        <h3 className={cashModalTitleClass}>Transferir Platos</h3>
                        <select
                            value={selectedTransferFloorId}
                            onChange={(e) =>
                                setSelectedTransferFloorId(e.target.value)
                            }
                            className={cashModalSelectClass}
                        >
                            <option value="">Piso...</option>
                            {activeTransferFloors.map((f: any) => (
                                <option key={f.id} value={f.id}>
                                    {f.name}
                                </option>
                            ))}
                        </select>
                        <select
                            value={selectedTransferTableId}
                            onChange={(e) =>
                                setSelectedTransferTableId(e.target.value)
                            }
                            className={`${cashModalSelectClass} mb-4`}
                        >
                            <option value="">Mesa destino...</option>
                            {activeTransferTables.map((t: any) => (
                                <option key={t.id} value={t.id}>
                                    {t.name}
                                </option>
                            ))}
                        </select>
                        <div className={cashModalActionsClass}>
                            <button
                                type="button"
                                onClick={() =>
                                    setShowTransferPlatesModal(false)
                                }
                                className={cashModalBtnSecondaryClass}
                            >
                                Cerrar
                            </button>
                            <button
                                type="button"
                                onClick={handleTransferPlates}
                                className={cashModalBtnPrimaryClass}
                            >
                                Transferir
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showChangeUserModal && (
                <div className={cashModalOverlayClass}>
                    <div className={cashModalPanelClass}>
                        <h3 className={cashModalTitleClass}>Cambiar Mozo</h3>
                        <select
                            value={selectedUserId}
                            onChange={(e) => setSelectedUserId(e.target.value)}
                            className={`${cashModalSelectClass} mb-4`}
                        >
                            <option value="">Mozo...</option>
                            {availableUsers.map((u: any) => (
                                <option key={u.id} value={u.id}>
                                    {u.firstName} {u.lastName}
                                </option>
                            ))}
                        </select>
                        <div className={cashModalActionsClass}>
                            <button
                                type="button"
                                onClick={() => setShowChangeUserModal(false)}
                                className={cashModalBtnSecondaryClass}
                            >
                                Cerrar
                            </button>
                            <button
                                type="button"
                                onClick={handleChangeUser}
                                className={cashModalBtnPrimaryClass}
                            >
                                Cambiar
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {pendingDeleteItem && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="delete-item-modal-title"
                    className={cashModalOverlayClass}
                    onClick={closeDeleteItemModal}
                >
                    <div
                        className={cashModalPanelWideClass}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h3
                            id="delete-item-modal-title"
                            className={cashModalTitleClass}
                        >
                            Quitar producto
                        </h3>
                        <p className={cashModalTextClass}>
                            {pendingDeleteItem.removalIsPartial ? (
                                <>
                                    ¿Quitar{" "}
                                    <strong className="text-slate-800 dark:text-slate-200">
                                        {pendingDeleteItem.rowQuantity === 1
                                            ? "1 unidad"
                                            : `${pendingDeleteItem.rowQuantity} unidades`}
                                    </strong>{" "}
                                    de «{pendingDeleteItem.productLabel}» de la
                                    orden?
                                </>
                            ) : (
                                <>
                                    ¿Quitar por completo «
                                    <strong className="text-slate-800 dark:text-slate-200">
                                        {pendingDeleteItem.productLabel}
                                    </strong>
                                    » de la orden?
                                </>
                            )}
                        </p>
                        <label
                            htmlFor="delete-item-reason"
                            className={cashModalLabelClass}
                        >
                            Motivo (obligatorio)
                        </label>
                        <textarea
                            id="delete-item-reason"
                            value={detailCancellationReason}
                            onChange={(e) =>
                                setDetailCancellationReason(e.target.value)
                            }
                            placeholder="Describe el motivo (obligatorio)…"
                            required
                            aria-required="true"
                            disabled={isRemovingItem}
                            rows={3}
                            className={cashModalTextareaClass}
                        />
                        <div className={cashModalActionsClass}>
                            <button
                                type="button"
                                onClick={closeDeleteItemModal}
                                disabled={isRemovingItem}
                                className={cashModalBtnSecondaryClass}
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirmRemoveItem}
                                disabled={isRemovingItem}
                                className={cashModalBtnDangerClass}
                            >
                                {isRemovingItem ? "Quitando…" : "Quitar"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showCancelOperationModal && (
                <div className={cashModalOverlayClass}>
                    <div className={cashModalPanelWideClass}>
                        <h3 className={cashModalTitleClass}>Anular orden</h3>
                        <p className={cashModalTextClass}>
                            Debes indicar por qué se anula la orden.
                        </p>
                        <label
                            htmlFor="cancel-operation-reason"
                            className={cashModalLabelClass}
                        >
                            Motivo (obligatorio)
                        </label>
                        <textarea
                            id="cancel-operation-reason"
                            placeholder="Describe el motivo (obligatorio)…"
                            value={cancellationReason}
                            onChange={(e) =>
                                setCancellationReason(e.target.value)
                            }
                            required
                            aria-required="true"
                            disabled={isProcessing}
                            rows={3}
                            className={cashModalTextareaClass}
                        />
                        <div className={cashModalActionsClass}>
                            <button
                                type="button"
                                onClick={() => {
                                    setShowCancelOperationModal(false);
                                    setCancellationReason("");
                                }}
                                disabled={isProcessing}
                                className={cashModalBtnSecondaryClass}
                            >
                                Cerrar
                            </button>
                            <button
                                type="button"
                                onClick={handleCancelOperation}
                                disabled={isProcessing}
                                className={cashModalBtnDangerClass}
                            >
                                {isProcessing ? "Anulando…" : "Anular"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {cashDocPreview && (
                <DocumentPrintPreviewModal
                    title={cashDocPreview.title}
                    onPrint={() => {
                        cashDocPreviewResolverRef.current?.("print");
                    }}
                    onContinuePay={() => {
                        cashDocPreviewResolverRef.current?.("continue");
                    }}
                    onCancel={() => {
                        cashDocPreviewResolverRef.current?.("cancel");
                    }}
                />
            )}
        </div>
    );
};

export default CashPay;
