import React, {
    useState,
    useEffect,
    useMemo,
    useRef,
    useCallback,
} from "react";
import { useQuery, useApolloClient } from "@apollo/client";
import { useAuth } from "../../hooks/useAuth";
import { useResponsive } from "../../hooks/useResponsive";
import { useUserPermissions } from "../../hooks/useUserPermissions";
import StockAlertBanner from "../../components/StockAlertBanner";
import { useWebSocket } from "../../context/WebSocketContext";
import { useToast } from "../../context/ToastContext";
import type { BranchReservation, Table } from "../../types/table";
import {
    hasVisibleTableSessionLock,
    applySessionLockToOverlayMap,
    mergeTableSessionOverlay,
    shouldDenyTableEntryForSessionLock,
    type TableSessionLockOverlay,
} from "../../types/table";
import {
    GET_CONFIRMED_RESERVATIONS,
    GET_FLOORS_BY_BRANCH,
    GET_TABLES_BY_FLOOR,
} from "../../graphql/queries";
import { prefetchOperationForCash } from "../../utils/prefetchOperationForCash";
import Order, { type OrderSuccessPayload } from "./order";
import { logTableSessionLock } from "../../utils/tableSessionLockLog";
import { useTableSessionLock } from "../../hooks/useTableSessionLock";
import { normalizeGraphQLId } from "../../utils/sanitizeGraphQLVariables";
import {
    RestrictedTableAccessModal,
    type RestrictedModalPayload,
} from "../../components/RestrictedTableAccessModal";
import { CashOpeningRequiredModal } from "../../components/CashOpeningRequiredModal";
import { useCashOpeningGate } from "../../hooks/useCashOpeningGate";
import {
    ConfirmReservationModal,
    ReservationsListModal,
    ReservedTableModal,
} from "./TableReservationModals";
import {
    formatScheduledDisplay,
    formatReservationTime,
    isReservationForToday,
    isReservationPending,
    minutesUntil,
    reservationCountdown,
    tableFromReservation,
} from "../../utils/tableReservations";

const RESERVATIONS_POLL_MS = 120_000;
const FLOOR_ORDER_START_STORAGE_PREFIX = "appsuma:floorOrderStart:v1";

type FloorTableAccessResult = {
    canAccess: boolean;
    reason?: string;
    restrictedKind?: "session_lock" | "order_occupied";
};

type FloorTableStats = {
    free: number;
    occupied: number;
    reserved: number;
};

function normalizeStatus(status: string | undefined): string {
    return (status || "AVAILABLE").toUpperCase();
}

function tableHasActiveOrder(table: Table): boolean {
    const st = normalizeStatus(table.status);
    if (
        table.currentOperationId != null &&
        String(table.currentOperationId).trim() !== ""
    ) {
        return true;
    }
    if (st === "TO_PAY") return true;
    if (st === "OCCUPIED" && table.occupiedById != null) return true;
    return false;
}

function tableCanReserveOrOpenOrder(table: Table): boolean {
    const st = normalizeStatus(table.status);
    if (st === "RESERVED" || st === "MAINTENANCE") return false;
    return !tableHasActiveOrder(table);
}

/** Caja solo en mesas ocupadas (rojo), por cobrar (amarillo) o en proceso; no en libres (verde). */
function tableShowsCashOption(table: Table): boolean {
    const st = normalizeStatus(table.status);
    return st === "OCCUPIED" || st === "TO_PAY" || st === "IN_PROCESS";
}

function computeFloorTableStats(tables: Table[]): FloorTableStats {
    let free = 0;
    let occupied = 0;
    let reserved = 0;
    for (const table of tables) {
        if (table.isActive === false) continue;
        const st = normalizeStatus(table.status);
        if (st === "AVAILABLE") {
            free += 1;
        } else if (st === "RESERVED") {
            reserved += 1;
        } else if (
            st === "OCCUPIED" ||
            st === "TO_PAY" ||
            st === "IN_PROCESS"
        ) {
            occupied += 1;
        }
    }
    return { free, occupied, reserved };
}

/** Agrupa ráfagas de eventos WS en un solo GetTablesByFloor */
const TABLES_WS_EVENT_DEBOUNCE_MS = 400;
/** Tras reconexión WS, evita N refetch si el socket tiembla */
const TABLES_WS_RECONNECT_DEBOUNCE_MS = 500;

function floorOrderStartStorageKey(
    branchId: string,
    operationId: string | number,
): string {
    return `${FLOOR_ORDER_START_STORAGE_PREFIX}:${branchId}:${String(operationId)}`;
}

function getOrderStartedAtIso(
    table: Table,
    branchId: string | undefined,
): string | null {
    if (!branchId || !table.currentOperationId) return null;
    const fromApi = table.currentOperation?.operationDate;
    if (fromApi) return fromApi;
    try {
        return localStorage.getItem(
            floorOrderStartStorageKey(branchId, table.currentOperationId),
        );
    } catch {
        return null;
    }
}

function persistOrderStart(
    branchId: string,
    payload: OrderSuccessPayload,
): void {
    const opId = payload.operationId;
    if (opId == null || opId === "") return;
    const iso = payload.operationDate || new Date().toISOString();
    try {
        localStorage.setItem(floorOrderStartStorageKey(branchId, opId), iso);
    } catch {
        /* ignore quota / private mode */
    }
}

function tableShowsOrderTimer(table: Table): boolean {
    if (!table.currentOperationId) return false;
    if (table.status === "AVAILABLE" || table.status === "MAINTENANCE")
        return false;
    return (
        table.status === "OCCUPIED" ||
        table.status === "TO_PAY" ||
        table.status === "IN_PROCESS"
    );
}

/** Tiempo transcurrido solo en minutos (sin segundos): 0–59 s → «0 min», luego «1 min», … y con horas «1h 5m». */
function formatElapsedShort(fromMs: number, nowMs: number): string {
    const elapsed = Math.max(0, nowMs - fromMs);
    const totalMinutes = Math.floor(elapsed / 60000);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    if (h > 0) {
        return `${h}h ${m}m`;
    }
    return `${totalMinutes} min`;
}

type FloorProps = {
    onOpenCash?: (table: Table) => void;
    onGoToCashRegister?: () => void;
    /** Incrementado al volver desde Caja: refetch escalonado para alinear candado visual. */
    tablesRefreshNonce?: number;
    /** Atajo desde Caja: abrir order.tsx de esta mesa al montar el plano. */
    pendingOpenOrderTable?: Table | null;
    onPendingOpenOrderConsumed?: () => void;
};

// Colores Tailwind por estado para mejor compatibilidad con dark/light
const getTableTailwindClasses = (status: string) => {
    switch (status) {
        case "AVAILABLE":
            return {
                bg: "bg-green-100 dark:bg-green-900/30",
                border: "border-green-400 dark:border-green-700",
                text: "text-green-900 dark:text-green-100",
                badgeBg: "bg-green-600 dark:bg-green-500",
                badgeText: "text-white",
            };
        case "OCCUPIED":
            return {
                bg: "bg-red-100 dark:bg-red-900/30",
                border: "border-red-400 dark:border-red-700",
                text: "text-red-900 dark:text-red-100",
                badgeBg: "bg-red-600 dark:bg-red-500",
                badgeText: "text-white",
            };
        case "TO_PAY":
            return {
                bg: "bg-yellow-100 dark:bg-yellow-900/30",
                border: "border-yellow-400 dark:border-yellow-700",
                text: "text-yellow-900 dark:text-yellow-100",
                badgeBg: "bg-yellow-600 dark:bg-yellow-500",
                badgeText: "text-white",
            };
        case "IN_PROCESS":
            return {
                bg: "bg-cyan-100 dark:bg-cyan-900/30",
                border: "border-cyan-400 dark:border-cyan-700",
                text: "text-cyan-900 dark:text-cyan-100",
                badgeBg: "bg-cyan-600 dark:bg-cyan-500",
                badgeText: "text-white",
            };
        case "RESERVED":
            return {
                bg: "bg-blue-100 dark:bg-blue-900/30",
                border: "border-blue-500 dark:border-blue-600",
                text: "text-blue-900 dark:text-blue-100",
                badgeBg: "bg-blue-600 dark:bg-blue-500",
                badgeText: "text-white",
            };
        case "MAINTENANCE":
        default:
            return {
                bg: "bg-slate-100 dark:bg-slate-800",
                border: "border-slate-400 dark:border-slate-600",
                text: "text-slate-900 dark:text-slate-100",
                badgeBg: "bg-slate-600 dark:bg-slate-500",
                badgeText: "text-white",
            };
    }
};

const Floor: React.FC<FloorProps> = ({
    onOpenCash,
    onGoToCashRegister,
    tablesRefreshNonce = 0,
    pendingOpenOrderTable = null,
    onPendingOpenOrderConsumed,
}) => {
    const { companyData, user } = useAuth();
    const { hasPermission } = useUserPermissions();
    const { showToast } = useToast();
    const { breakpoint, isPosTouchScreen } = useResponsive();
    const apolloClient = useApolloClient();
    const {
        isBlocked: isCashOpeningBlocked,
        refetch: refetchCashOpeningStatus,
    } = useCashOpeningGate();

    // Adaptar según tamaño de pantalla
    const isXs = breakpoint === "xs";
    const isSmall = breakpoint === "sm";
    const isMedium = breakpoint === "md";
    const isSmallDesktop = breakpoint === "lg";
    /** POS 4:3 (1024×768): grillas más compactas aunque el ancho sea lg. */
    const isCompactPos = isMedium || isPosTouchScreen;

    const tablesGridColumns = isXs
        ? "repeat(2, 1fr)"
        : isSmall
          ? "repeat(3, 1fr)"
          : isCompactPos
            ? "repeat(5, 1fr)"
            : isSmallDesktop
              ? "repeat(7, 1fr)"
              : "repeat(8, 1fr)";

    const floorsGridColumns = isXs
        ? "repeat(2, 1fr)"
        : isSmall
          ? "repeat(4, 1fr)"
          : isCompactPos
            ? "repeat(6, 1fr)"
            : "repeat(10, 1fr)";

    const [selectedFloorId, setSelectedFloorId] = useState<string | null>(null);
    const [selectedTable, setSelectedTable] = useState<Table | null>(null);
    const [showStatusModal, setShowStatusModal] = useState(false);
    const [showOrder, setShowOrder] = useState(false);
    const [claimSessionDenied, setClaimSessionDenied] = useState(false);
    const [restrictedAccessModal, setRestrictedAccessModal] =
        useState<RestrictedModalPayload | null>(null);
    const [showCashOpeningRequiredModal, setShowCashOpeningRequiredModal] =
        useState(false);
    const [showConfirmReservationModal, setShowConfirmReservationModal] =
        useState(false);
    const [showReservedTableModal, setShowReservedTableModal] = useState(false);
    const [showReservationsList, setShowReservationsList] = useState(false);
    const [orderTimerTick, setOrderTimerTick] = useState(() => Date.now());
    /** Candado por mesa vía WS (GraphQL producción puede aún no exponer estos campos en TableType). */
    const [sessionLockOverlayByTableId, setSessionLockOverlayByTableId] =
        useState<Record<string, TableSessionLockOverlay>>({});
    const [floorTableStatsByFloorId, setFloorTableStatsByFloorId] =
        useState<Record<string, FloorTableStats>>({});

    useEffect(() => {
        setSessionLockOverlayByTableId({});
    }, [companyData?.branch.id]);

    useEffect(() => {
        const id = window.setInterval(
            () => setOrderTimerTick(Date.now()),
            1000,
        );
        return () => window.clearInterval(id);
    }, []);

    const {
        data: floorsData,
        loading: floorsLoading,
        error: floorsError,
    } = useQuery(GET_FLOORS_BY_BRANCH, {
        variables: { branchId: companyData?.branch.id },
        skip: !companyData?.branch.id,
        fetchPolicy: "network-only",
    });

    const branchFloors = floorsData?.floorsByBranch;
    const activeFloors = useMemo(
        () =>
            (branchFloors ?? []).filter(
                (f: { isActive?: boolean }) => f.isActive !== false,
            ),
        [branchFloors],
    );
    const hasAnyFloorRecord = (branchFloors?.length ?? 0) > 0;

    useEffect(() => {
        if (activeFloors.length === 0) {
            if (selectedFloorId) setSelectedFloorId(null);
            return;
        }
        const stillValid = activeFloors.some(
            (f: { id: string }) => f.id === selectedFloorId,
        );
        if (!selectedFloorId || !stillValid) {
            setSelectedFloorId(activeFloors[0].id);
        }
    }, [activeFloors, selectedFloorId]);

    useEffect(() => {
        void refetchCashOpeningStatus();
    }, [tablesRefreshNonce, refetchCashOpeningStatus]);

    const floorIdForQuery = normalizeGraphQLId(selectedFloorId);

    const {
        data: tablesData,
        loading: tablesLoading,
        error: tablesError,
        refetch: refetchTables,
    } = useQuery(GET_TABLES_BY_FLOOR, {
        variables: { floorId: floorIdForQuery as string },
        skip: !floorIdForQuery,
        fetchPolicy: "network-only",
        nextFetchPolicy: "network-only",
        onCompleted: (data) => {
            const tables = data?.tablesByFloor ?? [];
            const withLock = tables.filter((t: Table) =>
                hasVisibleTableSessionLock(t),
            );
            logTableSessionLock("graphql:tablesByFloor", {
                floorId: selectedFloorId,
                total: tables.length,
                fromGraphqlLockCount: withLock.length,
                sample: withLock.slice(0, 6).map((t: Table) => ({
                    id: t.id,
                    sessionLockedById: t.sessionLockedById,
                    sessionLockedByName: t.sessionLockedByName,
                })),
            });
        },
    });

    const {
        data: reservationsData,
        loading: reservationsLoading,
        error: reservationsError,
        refetch: refetchReservations,
    } = useQuery(GET_CONFIRMED_RESERVATIONS, {
        variables: { branchId: String(companyData?.branch.id) },
        skip: !companyData?.branch.id,
        fetchPolicy: "network-only",
        // Con permiso, ReservationReminders ya consulta lo mismo y actualiza la caché.
        pollInterval:
            hasPermission("orders.create") || hasPermission("sales.pay")
                ? 0
                : RESERVATIONS_POLL_MS,
    });
    const reservations: BranchReservation[] =
        reservationsData?.tableReservationsByBranch ?? [];
    const now = orderTimerTick;
    const pendingReservationsCount = reservations.filter((r) =>
        isReservationPending(r, now),
    ).length;
    /** Próxima reserva de la mesa (las de hora pasada se atienden desde la lista o la mesa azul). */
    const nextReservationFor = (table: Table) =>
        reservations.find(
            (r) =>
                String(r.tableId) === String(table.id) &&
                new Date(r.scheduledAt).getTime() > now,
        );
    const reloadReservations = () => {
        void refetchReservations().catch(() => {});
    };

    /**
     * Candado de sesión solo al estar en la pantalla de orden (order.tsx).
     * El modal "Elige una opción" no toma candado: así no aparece el ícono hasta elegir Orden o ir a Caja
     * (cashPay toma su propio candado al montarse con la mesa).
     */
    useTableSessionLock({
        tableId: selectedTable?.id,
        userId: user?.id ? String(user.id) : undefined,
        enabled: Boolean(selectedTable && showOrder),
        onLockDenied: () => setClaimSessionDenied(true),
    });

    const tablesOnFloor: Table[] = tablesData?.tablesByFloor ?? [];
    const sessionMergedTables = useMemo(
        () =>
            tablesOnFloor.map((t) =>
                mergeTableSessionOverlay(t, sessionLockOverlayByTableId[t.id]),
            ),
        [tablesOnFloor, sessionLockOverlayByTableId, orderTimerTick],
    );
    const visibleTables = useMemo(
        () => sessionMergedTables.filter((t) => t.isActive !== false),
        [sessionMergedTables],
    );

    useEffect(() => {
        if (!pendingOpenOrderTable) return;

        const live = visibleTables.find(
            (t) => String(t.id) === String(pendingOpenOrderTable.id),
        );
        const tableForOrder = live
            ? {
                  ...live,
                  currentOperationId:
                      pendingOpenOrderTable.currentOperationId ??
                      live.currentOperationId,
                  floorName:
                      pendingOpenOrderTable.floorName ?? live.floorName,
              }
            : pendingOpenOrderTable;

        const floorId =
            (tableForOrder as Table & { floorId?: string }).floorId ??
            (pendingOpenOrderTable as Table & { floorId?: string }).floorId;
        if (floorId) {
            setSelectedFloorId(String(floorId));
        }

        setSelectedTable(tableForOrder);
        setShowStatusModal(false);
        setShowOrder(true);
        onPendingOpenOrderConsumed?.();
    }, [pendingOpenOrderTable, onPendingOpenOrderConsumed, visibleTables]);

    const fetchAllFloorTableStats = useCallback(async () => {
        if (activeFloors.length === 0) {
            setFloorTableStatsByFloorId({});
            return;
        }

        const results = await Promise.all(
            activeFloors.map(async (floor: { id: string }) => {
                const floorId = normalizeGraphQLId(floor.id);
                if (!floorId) {
                    return {
                        floorId: floor.id,
                        stats: { free: 0, occupied: 0, reserved: 0 },
                    };
                }

                try {
                    const { data } = await apolloClient.query({
                        query: GET_TABLES_BY_FLOOR,
                        variables: { floorId },
                        fetchPolicy: "network-only",
                    });
                    const tables: Table[] = data?.tablesByFloor ?? [];
                    return {
                        floorId: floor.id,
                        stats: computeFloorTableStats(tables),
                    };
                } catch {
                    return {
                        floorId: floor.id,
                        stats: { free: 0, occupied: 0, reserved: 0 },
                    };
                }
            }),
        );

        setFloorTableStatsByFloorId(
            Object.fromEntries(
                results.map(({ floorId, stats }) => [floorId, stats]),
            ),
        );
    }, [activeFloors, apolloClient]);

    useEffect(() => {
        void fetchAllFloorTableStats();
    }, [fetchAllFloorTableStats]);

    useEffect(() => {
        if (!selectedFloorId || !tablesData) return;
        setFloorTableStatsByFloorId((prev) => ({
            ...prev,
            [selectedFloorId]: computeFloorTableStats(visibleTables),
        }));
    }, [selectedFloorId, visibleTables, tablesData]);

    /**
     * Si otro equipo cobra la orden por caja mientras esta PC está en «Elige una opción»,
     * al llegar el refetch/WS la mesa queda sin operación: cerrar el modal para no seguir en una orden inexistente.
     * No aplica a mesas libres (Reservar / Abrir orden).
     */
    useEffect(() => {
        if (!showStatusModal || !selectedTable?.id) return;

        if (!tableHasActiveOrder(selectedTable)) return;

        const live = visibleTables.find(
            (t) => String(t.id) === String(selectedTable.id),
        );
        if (!live) return;

        const snapshotOpId =
            selectedTable.currentOperationId != null &&
            String(selectedTable.currentOperationId).trim() !== ""
                ? String(selectedTable.currentOperationId)
                : null;

        const liveOpId =
            live.currentOperationId != null &&
            String(live.currentOperationId).trim() !== ""
                ? String(live.currentOperationId)
                : null;

        const orderGoneOrTableFreed =
            normalizeStatus(live.status) === "AVAILABLE" ||
            liveOpId === null ||
            (snapshotOpId != null && liveOpId !== snapshotOpId);

        if (!orderGoneOrTableFreed) return;

        showToast(
            "La orden de esta mesa se completó o la mesa fue liberada desde otra estación.",
            "info",
        );
        setShowStatusModal(false);
        setSelectedTable(null);
    }, [showStatusModal, selectedTable, visibleTables, showToast]);

    const refetchTablesFromServer = useCallback(() => {
        if (!floorIdForQuery) {
            return Promise.resolve(null);
        }
        return refetchTables({ fetchPolicy: "network-only" });
    }, [floorIdForQuery, refetchTables]);

    /** Tras Caja: el servidor ya liberó pero la primera query a veces llega en carrera; varios refetch cortos. */
    useEffect(() => {
        if (tablesRefreshNonce === 0 || !floorIdForQuery) return;
        const delays = [0, 400, 1200];
        const ids: number[] = [];
        delays.forEach((ms) => {
            ids.push(
                window.setTimeout(() => {
                    void refetchTablesFromServer().catch(() => {});
                    void fetchAllFloorTableStats().catch(() => {});
                }, ms),
            );
        });
        return () => {
            ids.forEach((id) => window.clearTimeout(id));
        };
    }, [
        tablesRefreshNonce,
        refetchTablesFromServer,
        fetchAllFloorTableStats,
        floorIdForQuery,
    ]);

    const tablesWsEventDebounceRef = useRef<ReturnType<
        typeof setTimeout
    > | null>(null);
    const tablesWsReconnectDebounceRef = useRef<ReturnType<
        typeof setTimeout
    > | null>(null);

    const { subscribe } = useWebSocket();

    useEffect(() => {
        const runRefetch = () => {
            if (!floorIdForQuery) return;
            void refetchTablesFromServer()
                .then((res) => {
                    if (!res) return;
                    logTableSessionLock("refetch:tablesByFloor:ok", {
                        floorId: selectedFloorId,
                        count: res.data?.tablesByFloor?.length,
                    });
                })
                .catch((error) => {
                    console.error("❌ Error al refetch mesas:", error);
                    logTableSessionLock("refetch:tablesByFloor:error", {
                        message: String(error),
                    });
                });
            void fetchAllFloorTableStats().catch(() => {});
        };

        const scheduleEventRefetch = () => {
            if (!floorIdForQuery) return;
            if (tablesWsEventDebounceRef.current) {
                clearTimeout(tablesWsEventDebounceRef.current);
            }
            tablesWsEventDebounceRef.current = setTimeout(() => {
                tablesWsEventDebounceRef.current = null;
                runRefetch();
            }, TABLES_WS_EVENT_DEBOUNCE_MS);
        };

        const scheduleReconnectRefetch = () => {
            if (!floorIdForQuery) return;
            if (tablesWsReconnectDebounceRef.current) {
                clearTimeout(tablesWsReconnectDebounceRef.current);
            }
            tablesWsReconnectDebounceRef.current = setTimeout(() => {
                tablesWsReconnectDebounceRef.current = null;
                runRefetch();
            }, TABLES_WS_RECONNECT_DEBOUNCE_MS);
        };

        const unsubscribeConnected = subscribe("connected", () =>
            scheduleReconnectRefetch(),
        );
        const unsubscribeConnection = subscribe(
            "connection_established",
            () => {},
        );
        const unsubscribeSnapshot = subscribe("tables_snapshot", () => {
            logTableSessionLock("ws:tables_snapshot", {
                scheduleRefetch: true,
            });
            scheduleEventRefetch();
        });
        const unsubscribeTableUpdate = subscribe(
            "table_update",
            (message: Record<string, unknown>) => {
                logTableSessionLock("ws:table_update", {
                    table_id: message.table_id ?? message.tableId,
                    session_keys: {
                        sessionLockedById:
                            message.sessionLockedById ??
                            message.session_locked_by_id,
                        sessionLockedByUserId: message.sessionLockedByUserId,
                    },
                });
                setSessionLockOverlayByTableId((prev) =>
                    applySessionLockToOverlayMap(prev, message, "table_update"),
                );
                scheduleEventRefetch();
            },
        );
        const unsubscribeTableStatusUpdate = subscribe(
            "table_status_update",
            () => {
                logTableSessionLock("ws:table_status_update", {
                    scheduleRefetch: true,
                });
                scheduleEventRefetch();
            },
        );
        const unsubscribeTableSessionUpdate = subscribe(
            "table_session_update",
            (message: Record<string, unknown>) => {
                logTableSessionLock("ws:table_session_update", message);
                setSessionLockOverlayByTableId((prev) =>
                    applySessionLockToOverlayMap(
                        prev,
                        message,
                        "table_session_update",
                    ),
                );
                scheduleEventRefetch();
            },
        );
        const unsubscribeError = subscribe("error", (message) =>
            showToast(message.message, "error"),
        );
        const unsubscribePong = subscribe("pong", () => {});

        const onVisibilityChange = () => {
            if (document.visibilityState === "visible") {
                scheduleEventRefetch();
            }
        };
        document.addEventListener("visibilitychange", onVisibilityChange);

        return () => {
            if (tablesWsEventDebounceRef.current)
                clearTimeout(tablesWsEventDebounceRef.current);
            if (tablesWsReconnectDebounceRef.current)
                clearTimeout(tablesWsReconnectDebounceRef.current);
            document.removeEventListener(
                "visibilitychange",
                onVisibilityChange,
            );
            unsubscribeConnected();
            unsubscribeConnection();
            unsubscribeSnapshot();
            unsubscribeTableUpdate();
            unsubscribeTableStatusUpdate();
            unsubscribeTableSessionUpdate();
            unsubscribeError();
            unsubscribePong();
        };
    }, [
        subscribe,
        refetchTablesFromServer,
        fetchAllFloorTableStats,
        floorIdForQuery,
        selectedFloorId,
        showToast,
    ]);

    const handleFloorSelect = (floorId: string) => {
        setSelectedFloorId(floorId);
    };

    const canAccessTable = (table: Table): FloorTableAccessResult => {
        const sessionLockViewerDisplay =
            (user?.fullName || "").trim() ||
            `${user?.firstName || ""} ${user?.lastName || ""}`.trim();

        // 1. El candado de sesión (técnico) es prioritario: evita colisiones de edición simultánea.
        if (
            shouldDenyTableEntryForSessionLock(
                table,
                user?.id,
                sessionLockViewerDisplay,
            )
        ) {
            return {
                canAccess: false,
                restrictedKind: "session_lock",
                reason: "La pantalla de esta mesa está en uso por otro usuario.",
            };
        }

        // 2. Si tiene permiso de pago (Cajero/Admin), puede entrar aunque la mesa esté "ocupada" por otro mozo.
        if (hasPermission("sales.pay")) {
            return { canAccess: true };
        }

        // 3. Validación de negocio: ¿está ocupada por otro mozo?
        if (!table.currentOperationId || !table.occupiedById) {
            return { canAccess: true };
        }

        const isMultiWaiterEnabled =
            companyData?.branch?.isMultiWaiterEnabled || false;

        if (isMultiWaiterEnabled) {
            return { canAccess: true };
        }

        const tableOccupiedById = String(table.occupiedById);
        const currentUserId = String(user?.id);

        if (tableOccupiedById === currentUserId) {
            return { canAccess: true };
        }

        return {
            canAccess: false,
            restrictedKind: "order_occupied",
            reason: `Esta mesa está siendo atendida por ${table.userName || "otro usuario"}.`,
        };
    };

    const isMozo = (user?.role || "").toUpperCase() === "WAITER";

    const handleTableClick = (table: Table) => {
        const accessCheck = canAccessTable(table);

        if (!accessCheck.canAccess) {
            if (accessCheck.restrictedKind != null) {
                setRestrictedAccessModal({
                    table,
                    kind: accessCheck.restrictedKind,
                });
                return;
            }
            showToast(
                accessCheck.reason ||
                    "No tiene permiso para acceder a esta mesa.",
                "error",
            );
            return;
        }

        const floorRec = activeFloors.find(
            (f: { id: string }) => f.id === selectedFloorId,
        );
        setSelectedTable({
            ...table,
            ...(floorRec?.name ? { floorName: String(floorRec.name) } : {}),
        });

        const tableStatus = normalizeStatus(table.status);
        reloadReservations();

        if (tableStatus === "RESERVED") {
            setShowOrder(false);
            setShowStatusModal(false);
            setShowConfirmReservationModal(false);
            setShowReservedTableModal(true);
            return;
        }

        const hasExistingOrder = tableHasActiveOrder(table);

        if (isCashOpeningBlocked && !hasExistingOrder) {
            setShowCashOpeningRequiredModal(true);
            return;
        }

        if (tableCanReserveOrOpenOrder(table)) {
            setShowOrder(false);
            setShowReservedTableModal(false);
            setShowConfirmReservationModal(false);
            setShowStatusModal(true);
            return;
        }

        if (isMozo) {
            setShowStatusModal(false);
            setShowOrder(true);
            return;
        }

        if (hasExistingOrder) {
            setShowOrder(false);
            setShowStatusModal(true);
        } else {
            setShowStatusModal(false);
            setShowOrder(true);
        }
    };

    const selectedTableNextReservation = selectedTable
        ? nextReservationFor(selectedTable)
        : undefined;

    if (floorsLoading) {
        return (
            <div className="flex h-full items-center justify-center text-slate-500 dark:text-slate-400">
                Cargando pisos...
            </div>
        );
    }

    if (floorsError) {
        return (
            <div className="flex h-full items-center justify-center text-red-500 dark:text-red-400">
                Error al cargar los pisos: {floorsError.message}
            </div>
        );
    }

    return (
        <div className="flex h-full w-full flex-col overflow-hidden p-6">
            {companyData?.branch?.id && hasPermission("products.view") && (
                <div className="mb-3 flex-shrink-0 empty:hidden">
                    <StockAlertBanner
                        branchId={companyData.branch.id}
                        dismissible
                    />
                </div>
            )}
            {/* Sección pisos */}
            <div className="flex-shrink-0 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-950">
                {activeFloors.length === 0 ? (
                    <div className="py-8 text-center text-slate-500 dark:text-slate-400">
                        <div className="mb-3 text-4xl">🏢</div>
                        <p className="text-sm font-medium">
                            {hasAnyFloorRecord
                                ? "No hay pisos activos. Active un piso en Configuración para verlo aquí."
                                : "No hay pisos disponibles para esta sucursal"}
                        </p>
                    </div>
                ) : (
                    <div className="max-h-44 overflow-y-auto pb-1 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-800">
                        <div
                            className="grid gap-3"
                            style={{ gridTemplateColumns: floorsGridColumns }}
                        >
                            {activeFloors.map((floor: any) => {
                                const isFloorSelected =
                                    selectedFloorId === floor.id;
                                const floorStats = floorTableStatsByFloorId[
                                    floor.id
                                ] ?? { free: 0, occupied: 0, reserved: 0 };
                                return (
                                    <button
                                        key={floor.id}
                                        onClick={() =>
                                            handleFloorSelect(floor.id)
                                        }
                                        title={floor.name}
                                        className={`relative flex flex-col items-center justify-center rounded-xl border-2 px-4 py-3 text-center transition-all duration-200 min-w-0 ${
                                            isFloorSelected
                                                ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-900/30 dark:text-indigo-300"
                                                : "border-slate-200 bg-slate-50 text-slate-600 hover:border-indigo-300 hover:bg-indigo-50/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:border-indigo-700 dark:hover:bg-indigo-900/20"
                                        }`}
                                    >
                                        <span
                                            className={`mb-1 ${isXs ? "text-3xl" : "text-2xl"}`}
                                        >
                                            🏢
                                        </span>
                                        <span
                                            className={`line-clamp-2 w-full ${isXs ? "text-sm" : "text-xs"} font-semibold leading-tight`}
                                        >
                                            {floor.name}
                                        </span>
                                        <div
                                            className={`mt-1 flex w-full flex-wrap items-center justify-center gap-x-2 gap-y-0.5 ${isXs ? "text-[11px]" : "text-[10px]"} font-semibold leading-tight`}
                                        >
                                            <span className="text-green-600 dark:text-green-400">
                                                {floorStats.free} libre
                                                {floorStats.free === 1
                                                    ? ""
                                                    : "s"}
                                            </span>
                                            <span className="text-red-600 dark:text-red-400">
                                                {floorStats.occupied} ocupada
                                                {floorStats.occupied === 1
                                                    ? ""
                                                    : "s"}
                                            </span>
                                            {floorStats.reserved > 0 && (
                                                <span className="text-blue-600 dark:text-blue-400">
                                                    {floorStats.reserved} res.
                                                </span>
                                            )}
                                        </div>
                                        {isFloorSelected && (
                                            <div className="absolute right-2 top-2 flex h-2 w-2 rounded-full bg-indigo-500 dark:bg-indigo-400" />
                                        )}
                                        <span
                                            className={`absolute right-2 top-2 flex ${isXs ? "h-8 w-8 text-sm" : "h-6 w-6 text-xs"} items-center justify-center rounded-full font-bold ${
                                                isFloorSelected
                                                    ? "bg-indigo-500 text-white dark:bg-indigo-400"
                                                    : "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300"
                                            }`}
                                        >
                                            {floor.order}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>

            {/* Sección mesas */}
            {selectedFloorId && (
                <div className="mt-6 flex flex-1 flex-col overflow-hidden">
                    <div className="flex flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-950">
                        <div className="mb-3 flex shrink-0 justify-end">
                            <button
                                type="button"
                                onClick={() => {
                                    reloadReservations();
                                    setShowReservationsList(true);
                                }}
                                className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300"
                            >
                                📅 Reservas
                                {pendingReservationsCount > 0 && (
                                    <span className="ml-2 rounded-full bg-rose-600 px-2 py-0.5 text-white">
                                        {pendingReservationsCount} hoy
                                    </span>
                                )}
                            </button>
                        </div>
                        {tablesLoading ? (
                            <div className="flex flex-1 items-center justify-center text-slate-500 dark:text-slate-400">
                                Cargando mesas...
                            </div>
                        ) : tablesError ? (
                            <div className="flex flex-1 items-center justify-center text-red-500 dark:text-red-400">
                                Error al cargar las mesas: {tablesError.message}
                            </div>
                        ) : tablesOnFloor.length === 0 ? (
                            <div className="flex flex-1 flex-col items-center justify-center text-slate-500 dark:text-slate-400">
                                <div className="mb-4 text-5xl">🪑</div>
                                <p className="text-sm font-medium">
                                    No hay mesas en este piso
                                </p>
                            </div>
                        ) : visibleTables.length === 0 ? (
                            <div className="flex flex-1 flex-col items-center justify-center text-slate-500 dark:text-slate-400">
                                <div className="mb-4 text-5xl">🪑</div>
                                <p className="text-sm font-medium">
                                    No hay mesas activas en este piso.
                                </p>
                            </div>
                        ) : (
                            <div className="flex-1 overflow-y-auto pb-1 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-800">
                                <div
                                    className="grid gap-3"
                                    style={{
                                        gridTemplateColumns: tablesGridColumns,
                                    }}
                                >
                                    {visibleTables.map((table: Table) => {
                                        const classes = getTableTailwindClasses(
                                            table.status,
                                        );
                                        const tableShape =
                                            table.shape as string;
                                        const isRoundTable =
                                            tableShape === "ROUND" ||
                                            tableShape === "CIRCLE";

                                        let orderTimerLabel: string | null =
                                            null;
                                        if (tableShowsOrderTimer(table)) {
                                            const startIso =
                                                getOrderStartedAtIso(
                                                    table,
                                                    companyData?.branch?.id,
                                                );
                                            if (startIso) {
                                                const startMs = new Date(
                                                    startIso,
                                                ).getTime();
                                                if (!Number.isNaN(startMs)) {
                                                    orderTimerLabel =
                                                        formatElapsedShort(
                                                            startMs,
                                                            orderTimerTick,
                                                        );
                                                }
                                            }
                                        }

                                        const accessCheck =
                                            canAccessTable(table);
                                        const nextReservation =
                                            nextReservationFor(table);
                                        const showSessionLockIcon =
                                            hasVisibleTableSessionLock(table);
                                        const sessionLockDisplayName = (
                                            table.sessionLockedByName || ""
                                        ).trim();

                                        return (
                                            <button
                                                key={table.id}
                                                onClick={() =>
                                                    handleTableClick(table)
                                                }
                                                className={`relative flex flex-col items-stretch border-2 px-3 py-3 text-center transition-all duration-200 ${
                                                    isRoundTable
                                                        ? "aspect-square rounded-full"
                                                        : "rounded-xl min-h-24"
                                                } ${classes.bg} ${classes.border} ${
                                                    accessCheck.canAccess
                                                        ? "cursor-pointer hover:scale-[1.02] hover:shadow-md"
                                                        : "cursor-pointer opacity-[0.88] hover:opacity-100"
                                                }`}
                                            >
                                                <div className="flex min-h-0 flex-1 flex-col items-center justify-center">
                                                    <span
                                                        className={`mb-1 line-clamp-1 w-full font-bold ${classes.text}`}
                                                        style={{
                                                            fontSize: isXs
                                                                ? "1.2rem"
                                                                : "1.1rem",
                                                        }}
                                                    >
                                                        {table.name}
                                                    </span>

                                                    {orderTimerLabel !=
                                                        null && (
                                                        <div
                                                            title="Tiempo desde la apertura de la orden"
                                                            className={`mt-1 rounded-md px-2 py-0.5 text-xs font-bold ${classes.text} bg-white/30 dark:bg-black/20`}
                                                        >
                                                            ⏱ {orderTimerLabel}
                                                        </div>
                                                    )}

                                                    {table.userName &&
                                                        normalizeStatus(
                                                            table.status,
                                                        ) !== "AVAILABLE" &&
                                                        normalizeStatus(
                                                            table.status,
                                                        ) !== "RESERVED" && (
                                                            <div
                                                                className={`mt-1 max-w-full truncate rounded-lg px-2 py-0.5 ${isXs ? "text-sm" : "text-[11px]"} font-bold ${classes.badgeBg} ${classes.badgeText}`}
                                                            >
                                                                {table.userName}
                                                            </div>
                                                        )}

                                                    {normalizeStatus(
                                                        table.status,
                                                    ) === "RESERVED" &&
                                                        table.activeReservation
                                                            ?.guestName && (
                                                            <div
                                                                className={`mt-1 max-w-full truncate rounded-lg px-2 py-0.5 ${isXs ? "text-sm" : "text-[11px]"} font-bold ${classes.badgeBg} ${classes.badgeText}`}
                                                            >
                                                                {
                                                                    table
                                                                        .activeReservation
                                                                        .guestName
                                                                }
                                                            </div>
                                                        )}

                                                    {normalizeStatus(
                                                        table.status,
                                                    ) === "RESERVED" &&
                                                        table.activeReservation && (
                                                            <div
                                                                className={`mt-1 max-w-full truncate rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                                                                    minutesUntil(
                                                                        table.activeReservation,
                                                                        now,
                                                                    ) < 0
                                                                        ? "animate-pulse bg-rose-600 text-white motion-reduce:animate-none"
                                                                        : "bg-white/60 text-blue-900 dark:bg-black/30 dark:text-blue-100"
                                                                }`}
                                                            >
                                                                {reservationCountdown(
                                                                    table.activeReservation,
                                                                    now,
                                                                )}
                                                            </div>
                                                        )}

                                                    {normalizeStatus(
                                                        table.status,
                                                    ) !== "RESERVED" &&
                                                        nextReservation &&
                                                        isReservationForToday(
                                                            nextReservation,
                                                        ) && (
                                                            <div
                                                                title={`Reserva de ${nextReservation.guestName}`}
                                                                className={`mt-1 max-w-full truncate rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                                                                    minutesUntil(
                                                                        nextReservation,
                                                                        now,
                                                                    ) <= 60
                                                                        ? "bg-rose-600 text-white"
                                                                        : "bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200"
                                                                }`}
                                                            >
                                                                📅{" "}
                                                                {formatReservationTime(
                                                                    nextReservation.scheduledAt,
                                                                )}
                                                            </div>
                                                        )}

                                                    {table.currentOperation
                                                        ?.notes &&
                                                        normalizeStatus(
                                                            table.status,
                                                        ) !== "AVAILABLE" &&
                                                        normalizeStatus(
                                                            table.status,
                                                        ) !== "RESERVED" && (
                                                            <div
                                                                title={
                                                                    table
                                                                        .currentOperation
                                                                        .notes!
                                                                }
                                                                className={`mt-1 max-w-full truncate rounded-lg px-2 py-0.5 ${isXs ? "text-sm" : "text-[11px]"} font-semibold italic ${classes.text} bg-white/40 dark:bg-black/25`}
                                                            >
                                                                📝{" "}
                                                                {
                                                                    table
                                                                        .currentOperation
                                                                        .notes
                                                                }
                                                            </div>
                                                        )}
                                                </div>

                                                {showSessionLockIcon && (
                                                    <div
                                                        className="mt-1 flex w-full shrink-0 items-center justify-center gap-1.5 px-0.5 pt-1"
                                                        title={`En uso: ${sessionLockDisplayName || "sesión activa"}`}
                                                    >
                                                        <span
                                                            className="shrink-0 text-sm leading-none text-orange-500"
                                                            aria-hidden
                                                        >
                                                            🔒
                                                        </span>
                                                        <span className="min-w-0 max-w-[calc(100%-1.25rem)] truncate text-left text-[11px] font-semibold leading-tight text-blue-600 dark:text-sky-300 sm:text-xs">
                                                            {sessionLockDisplayName ||
                                                                "En uso"}
                                                        </span>
                                                    </div>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Acceso restringido (candado de sesión u orden de otro mozo) */}
            {(restrictedAccessModal ||
                (claimSessionDenied && selectedTable)) && (
                <RestrictedTableAccessModal
                    payload={
                        restrictedAccessModal || {
                            table: selectedTable!,
                            kind: "session_lock",
                        }
                    }
                    onClose={() => {
                        setRestrictedAccessModal(null);
                        setClaimSessionDenied(false);
                        setSelectedTable(null);
                        setShowStatusModal(false);
                        setShowOrder(false);
                    }}
                />
            )}

            {/* Modal de opciones de mesa */}
            {showStatusModal && selectedTable && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm">
                    <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-2xl dark:bg-slate-950">
                        <h3 className="mb-6 text-center text-lg font-bold text-slate-900 dark:text-white">
                            Elige una opción
                        </h3>

                        <div className="mb-8 text-center">
                            <div className="mb-3 text-4xl">
                                {selectedTable.shape === "CIRCLE" ? "⭕" : "🟦"}
                            </div>
                            <h4 className="mb-1 text-base font-semibold text-slate-900 dark:text-white">
                                {selectedTable.name}
                            </h4>
                            <p className="text-sm text-slate-500 dark:text-slate-400">
                                Capacidad: {selectedTable.capacity}
                            </p>
                            {selectedTableNextReservation && (
                                <p className="mt-2 text-sm font-semibold text-blue-700 dark:text-blue-300">
                                    📅 Próxima reserva:{" "}
                                    {formatScheduledDisplay(
                                        selectedTableNextReservation.scheduledAt,
                                    )}{" "}
                                    — {selectedTableNextReservation.guestName}
                                </p>
                            )}
                        </div>

                        <div className="space-y-3">
                            {selectedTable &&
                                tableCanReserveOrOpenOrder(selectedTable) &&
                                canAccessTable(selectedTable).canAccess && (
                                    <>
                                        <button
                                            onClick={() => {
                                                setShowStatusModal(false);
                                                setShowConfirmReservationModal(
                                                    true,
                                                );
                                            }}
                                            className="w-full rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition-all hover:bg-blue-700"
                                        >
                                            Reservar mesa
                                        </button>
                                        <button
                                            onClick={() => {
                                                setShowStatusModal(false);
                                                setShowOrder(true);
                                            }}
                                            className="w-full rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition-all hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
                                        >
                                            Abrir orden
                                        </button>
                                    </>
                                )}
                            {selectedTable &&
                                !tableCanReserveOrOpenOrder(selectedTable) &&
                                canAccessTable(selectedTable).canAccess && (
                                    <button
                                        onClick={() => {
                                            setShowStatusModal(false);
                                            setShowOrder(true);
                                        }}
                                        className="w-full rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition-all hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
                                    >
                                        Orden
                                    </button>
                                )}
                            {tableHasActiveOrder(selectedTable) && (
                                <button
                                    onClick={() => {
                                        setShowStatusModal(false);
                                        setShowConfirmReservationModal(true);
                                    }}
                                    className="w-full rounded-xl border border-blue-200 bg-blue-50 px-5 py-3 text-sm font-semibold text-blue-700 transition-all hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300"
                                >
                                    Reservar para más tarde
                                </button>
                            )}
                            {tableShowsCashOption(selectedTable) && (
                                <button
                                    onClick={() => {
                                        const tableForCash = selectedTable;
                                        if (!tableForCash?.currentOperationId) {
                                            showToast(
                                                "Esta mesa no tiene una orden activa para cobrar.",
                                                "error",
                                            );
                                            return;
                                        }
                                        prefetchOperationForCash(
                                            apolloClient,
                                            tableForCash.currentOperationId,
                                        );
                                        setShowStatusModal(false);
                                        setShowOrder(false);
                                        onOpenCash?.(tableForCash);
                                        setSelectedTable(null);
                                    }}
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-5 py-3 text-sm font-semibold text-slate-700 transition-all hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                                >
                                    Caja
                                </button>
                            )}
                            <button
                                onClick={() => {
                                    setShowStatusModal(false);
                                    setSelectedTable(null);
                                }}
                                className="w-full rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-600 transition-all hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400 dark:hover:bg-slate-800"
                            >
                                Cancelar
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal de Orden */}
            {showOrder && selectedTable && (
                <Order
                    table={selectedTable}
                    onOpenCash={onOpenCash}
                    onClose={() => {
                        setShowOrder(false);
                        setSelectedTable(null);
                        setClaimSessionDenied(false);
                    }}
                    onSuccess={async (payload) => {
                        if (payload && companyData?.branch?.id) {
                            persistOrderStart(companyData.branch.id, payload);
                            showToast(
                                `Orden guardada exitosamente. La mesa ${selectedTable.name} ha sido actualizada.`,
                                "success",
                            );
                        }
                        setShowOrder(false);
                        setSelectedTable(null);
                        setClaimSessionDenied(false);
                        console.log(
                            "🔄 Refetch inmediato de mesas después de guardar orden",
                        );
                        try {
                            await refetchTablesFromServer();
                            console.log("✅ Mesas actualizadas correctamente");
                        } catch (error) {
                            console.error(
                                "❌ Error al actualizar mesas:",
                                error,
                            );
                        }
                    }}
                />
            )}

            <CashOpeningRequiredModal
                isOpen={showCashOpeningRequiredModal}
                onClose={() => setShowCashOpeningRequiredModal(false)}
                onGoToCashRegister={onGoToCashRegister}
            />

            {showConfirmReservationModal &&
                selectedTable &&
                companyData?.branch?.id &&
                user?.id && (
                    <ConfirmReservationModal
                        table={selectedTable}
                        branchId={String(companyData.branch.id)}
                        userId={String(user.id)}
                        onClose={() => setShowConfirmReservationModal(false)}
                        onSuccess={async () => {
                            setShowConfirmReservationModal(false);
                            setSelectedTable(null);
                            showToast("Reserva confirmada", "success");
                            reloadReservations();
                            await refetchTablesFromServer();
                        }}
                    />
                )}

            {showReservationsList && (
                <ReservationsListModal
                    reservations={reservations}
                    loading={reservationsLoading}
                    error={reservationsError?.message}
                    onClose={() => setShowReservationsList(false)}
                    onSelect={(reservation) => {
                        const onFloor = visibleTables.find(
                            (t) => String(t.id) === String(reservation.tableId),
                        );
                        // La mesa puede ser de otro piso: basta con sus datos básicos.
                        setSelectedTable({
                            ...(onFloor ?? tableFromReservation(reservation)),
                            activeReservation: reservation,
                        });
                        setShowReservationsList(false);
                        setShowReservedTableModal(true);
                    }}
                />
            )}

            {showReservedTableModal &&
                selectedTable &&
                companyData?.branch?.id &&
                user?.id && (
                    <ReservedTableModal
                        table={selectedTable}
                        branchId={String(companyData.branch.id)}
                        userId={String(user.id)}
                        onClose={() => {
                            setShowReservedTableModal(false);
                            setSelectedTable(null);
                        }}
                        onNewReservation={
                            isCashOpeningBlocked
                                ? undefined
                                : () => {
                                      setShowReservedTableModal(false);
                                      setShowConfirmReservationModal(true);
                                  }
                        }
                        onCancelled={async (message) => {
                            setShowReservedTableModal(false);
                            setSelectedTable(null);
                            showToast(message, "success");
                            reloadReservations();
                            await refetchTablesFromServer();
                        }}
                        onEdited={async () => {
                            setShowReservedTableModal(false);
                            setSelectedTable(null);
                            showToast("Reserva actualizada", "success");
                            reloadReservations();
                            await refetchTablesFromServer();
                        }}
                        onSeated={async (operationId) => {
                            const seatedTable: Table = {
                                ...selectedTable,
                                status: "OCCUPIED",
                                currentOperationId: Number(operationId),
                                activeReservation: null,
                                occupiedById: user?.id
                                    ? Number(user.id)
                                    : undefined,
                                userName:
                                    user?.firstName ||
                                    user?.fullName ||
                                    undefined,
                            };
                            setShowReservedTableModal(false);
                            setSelectedTable(seatedTable);
                            setShowOrder(true);
                            showToast(
                                "Cliente en mesa — puede tomar la orden",
                                "success",
                            );
                            reloadReservations();
                            await refetchTablesFromServer();
                        }}
                    />
                )}
        </div>
    );
};

export default Floor;
