import React, { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation, useLazyQuery } from "@apollo/client";
import {
    GET_DOCUMENTS,
    GET_SERIALS_BY_DOCUMENT,
    GET_PERSONS_BY_BRANCH,
    SEARCH_PERSON_BY_DOCUMENT,
} from "../../graphql/queries";
import { CONVERT_DOCUMENT, CREATE_PERSON } from "../../graphql/mutations";
import { useAuth } from "../../hooks/useAuth";
import { useToast } from "../../context/ToastContext";
import CreateClient from "../user/createClient";
import EditClient from "../user/editClient";
import { normalizeLocalTimeHHMMSS } from "../../utils/localDateTime";
import { filterPersonsForCustomerSearch } from "../../utils/clientSearchUtils";
import {
    getConvertBlockedMessage,
    getVoidConvertMaxDays,
    isWithinConvertTargetWindow,
} from "../../utils/issuedDocumentVoidPolicy";
import {
    isBoletaDocumentCode,
    isFacturaDocumentCode,
    saleDocumentSlotFromDoc,
} from "../../utils/sunatDocumentCodes";

function digitsOnlyDocumentTerm(term: string): string {
    return (term || "").trim().replace(/\s/g, "");
}

/** Factura: solo RUC (11). Boleta/NV: DNI (8) o RUC (11). */
function canLookupClientByDocument(
    term: string,
    options: { rucOnly: boolean },
): boolean {
    const digits = digitsOnlyDocumentTerm(term);
    if (/^\d{11}$/.test(digits)) return true;
    if (options.rucOnly) return false;
    return /^\d{8}$/.test(digits);
}

interface SelectedClient {
    id: string;
    name: string;
    documentType?: string;
    documentNumber?: string;
}

interface SourceDocument {
    id: string;
    serial: string;
    number: string | number;
    emissionDate: string;
    emissionTime?: string;
    document: {
        id: string;
        code: string;
        description: string;
    };
    person?: {
        id: string;
        name: string;
        documentNumber: string;
        documentType: string;
    } | null;
    totalAmount?: number;
    branch?: {
        igvPercentage?: number;
    };
}

interface ConvertDocumentModalProps {
    isOpen: boolean;
    onClose: () => void;
    sourceDocument: SourceDocument;
    onSuccess: () => void;
}

const ConvertDocumentModal: React.FC<ConvertDocumentModalProps> = ({
    isOpen,
    onClose,
    sourceDocument,
    onSuccess,
}) => {
    const { companyData, user } = useAuth();
    const branchId = companyData?.branch?.id;
    const { showToast } = useToast();

    const [targetDocumentId, setTargetDocumentId] = useState("");
    const [targetSerial, setTargetSerial] = useState("");
    const [selectedClient, setSelectedClient] = useState<SelectedClient | null>(
        null,
    );
    const [clientSearchTerm, setClientSearchTerm] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [successMsg, setSuccessMsg] = useState<string | null>(null);
    const [showCreateClientModal, setShowCreateClientModal] = useState(false);
    const [showEditClientModal, setShowEditClientModal] = useState(false);

    const { data: documentsData } = useQuery(GET_DOCUMENTS, {
        variables: { branchId: branchId! },
        skip: !branchId,
        fetchPolicy: "network-only",
    });

    const { data: serialsData } = useQuery(GET_SERIALS_BY_DOCUMENT, {
        variables: { documentId: targetDocumentId },
        skip: !targetDocumentId,
        fetchPolicy: "network-only",
    });

    const { data: clientsData, loading: clientsLoading, refetch: refetchClients } =
        useQuery(GET_PERSONS_BY_BRANCH, {
            variables: { branchId: branchId! },
            skip: !branchId,
            fetchPolicy: "network-only",
        });

    const [searchPersonByDocument, { loading: sunatSearchLoading }] =
        useLazyQuery(SEARCH_PERSON_BY_DOCUMENT, {
            fetchPolicy: "network-only",
        });

    const [createPersonMutation] = useMutation(CREATE_PERSON);
    const [convertDocument, { loading: converting }] =
        useMutation(CONVERT_DOCUMENT);

    useEffect(() => {
        if (!isOpen) return;
        setTargetDocumentId(sourceDocument.document.id);
        setTargetSerial("");
        if (sourceDocument.person?.id) {
            setSelectedClient({
                id: sourceDocument.person.id,
                name: sourceDocument.person.name || "",
                documentType: sourceDocument.person.documentType,
                documentNumber: sourceDocument.person.documentNumber,
            });
            setClientSearchTerm(
                sourceDocument.person.documentNumber ||
                    sourceDocument.person.name ||
                    "",
            );
        } else {
            setSelectedClient(null);
            setClientSearchTerm("");
        }
        setError(null);
        setSuccessMsg(null);
    }, [isOpen, sourceDocument?.id, sourceDocument.person]);

    useEffect(() => {
        if (serialsData?.serialsByDocument?.length > 0) {
            setTargetSerial(serialsData.serialsByDocument[0].serial);
        } else {
            setTargetSerial("");
        }
    }, [serialsData]);

    const targetDocuments = useMemo(() => {
        return (documentsData?.documentsByBranch || []).filter(
            (doc: { id: string; isActive: boolean }) => doc.isActive,
        );
    }, [documentsData]);

    const isSameTypeConversion =
        targetDocumentId === sourceDocument.document.id;

    const selectedTargetDoc = targetDocuments.find(
        (d: { id: string }) => d.id === targetDocumentId,
    );
    const isFactura =
        isFacturaDocumentCode(selectedTargetDoc?.code) ||
        saleDocumentSlotFromDoc(selectedTargetDoc) === "F";
    const isBoleta =
        isBoletaDocumentCode(selectedTargetDoc?.code) ||
        saleDocumentSlotFromDoc(selectedTargetDoc) === "B";

    useEffect(() => {
        if (!isFactura) return;
        if (
            selectedClient &&
            (selectedClient.documentType || "").toUpperCase() !== "RUC"
        ) {
            setSelectedClient(null);
            const digits = digitsOnlyDocumentTerm(clientSearchTerm);
            if (/^\d{8}$/.test(digits)) setClientSearchTerm("");
        }
    }, [targetDocumentId, isFactura]);

    const runDocumentLookup = () => {
        const digits = digitsOnlyDocumentTerm(clientSearchTerm);
        if (!canLookupClientByDocument(clientSearchTerm, { rucOnly: isFactura })) {
            showToast(
                isFactura
                    ? "Para factura ingrese solo RUC (11 dígitos) y pulse la lupa."
                    : "Ingrese DNI (8 dígitos) o RUC (11 dígitos) y pulse la lupa.",
                "warning",
            );
            return;
        }
        void handleSearchSunat(digits);
    };

    const handleSearchSunat = async (termOverride?: string) => {
        const term = termOverride ?? digitsOnlyDocumentTerm(clientSearchTerm);
        if (!/^\d+$/.test(term) || !companyData?.branch?.id) return;
        const isRuc = term.length === 11;
        const isDni = term.length === 8;
        if (isFactura && !isRuc) {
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
            if (!result?.person) {
                showToast(
                    "No se encontró el documento en SUNAT ni en el sistema.",
                    "error",
                );
                return;
            }
            const person = result.person;
            const applySelectedClient = (client: SelectedClient) => {
                setSelectedClient(client);
                setClientSearchTerm(client.name || "");
            };

            if (person.id && (result.foundLocally || result.foundInSunat)) {
                applySelectedClient({
                    id: person.id,
                    name: person.name || "",
                    documentType: person.documentType || documentType,
                    documentNumber: person.documentNumber || term,
                });
                const { data: refetched } = await refetchClients();
                const updated = (refetched?.personsByBranch || []).find(
                    (p: { id: string }) => p.id === person.id,
                );
                if (updated?.name) {
                    applySelectedClient({
                        id: updated.id,
                        name: updated.name,
                        documentType:
                            updated.documentType ||
                            person.documentType ||
                            documentType,
                        documentNumber:
                            updated.documentNumber ||
                            person.documentNumber ||
                            term,
                    });
                }
                return;
            }
            const { data: createData } = await createPersonMutation({
                variables: {
                    branchId: companyData.branch.id,
                    documentType: person.documentType || documentType,
                    documentNumber: person.documentNumber || term,
                    name:
                        person.name ||
                        (documentType === "RUC" ? "Empresa" : "Cliente"),
                    address: person.address || undefined,
                    phone: person.phone || undefined,
                    email: person.email || undefined,
                    isCustomer: true,
                    isSupplier: false,
                },
            });
            if (
                createData?.createPerson?.success &&
                createData?.createPerson?.person
            ) {
                const newPerson = createData.createPerson.person;
                applySelectedClient({
                    id: newPerson.id,
                    name: newPerson.name || "",
                    documentType: newPerson.documentType || documentType,
                    documentNumber: newPerson.documentNumber || term,
                });
                await refetchClients();
            } else {
                showToast(
                    createData?.createPerson?.message ||
                        "Error al registrar el cliente.",
                    "error",
                );
            }
        } catch (err: unknown) {
            const msg =
                err instanceof Error ? err.message : "Error al buscar en SUNAT.";
            showToast(msg, "error");
        }
    };

    const filteredClients = useMemo(
        () =>
            filterPersonsForCustomerSearch(
                clientsData?.personsByBranch || [],
                clientSearchTerm,
                { isFactura },
            ),
        [clientsData, clientSearchTerm, isFactura],
    );

    const convertWindowBlockedMessage = useMemo(() => {
        if (!targetDocumentId || !selectedTargetDoc) return null;
        const maxDays =
            isFactura ? 3 : isBoleta ? 5 : getVoidConvertMaxDays(selectedTargetDoc);
        if (maxDays === null) return null;
        if (
            isWithinConvertTargetWindow(
                sourceDocument.emissionDate,
                selectedTargetDoc,
            )
        ) {
            return null;
        }
        return getConvertBlockedMessage(
            sourceDocument.emissionDate,
            selectedTargetDoc,
        );
    }, [
        targetDocumentId,
        selectedTargetDoc,
        isFactura,
        isBoleta,
        sourceDocument.emissionDate,
    ]);

    const handleConvert = async () => {
        setError(null);
        setSuccessMsg(null);

        if (!targetDocumentId || !targetSerial) {
            setError("Seleccione tipo de documento y serie");
            return;
        }

        if (!selectedTargetDoc) {
            setError("Seleccione tipo de documento y serie");
            return;
        }

        const mustRespectWindow = isFactura || isBoleta;
        if (
            mustRespectWindow &&
            !isWithinConvertTargetWindow(
                sourceDocument.emissionDate,
                selectedTargetDoc,
            )
        ) {
            setError(
                getConvertBlockedMessage(
                    sourceDocument.emissionDate,
                    selectedTargetDoc,
                ),
            );
            return;
        }

        if (isFactura) {
            if (!selectedClient?.id) {
                setError("Debe seleccionar un cliente con RUC para Factura");
                return;
            }
            if ((selectedClient.documentType || "").toUpperCase() !== "RUC") {
                setError("El cliente para Factura debe tener RUC");
                return;
            }
        }

        if (
            isSameTypeConversion &&
            isBoleta &&
            !sourceDocument.person?.id &&
            !selectedClient?.id
        ) {
            setError(
                "Seleccione un cliente para re-emitir la boleta con nombre",
            );
            return;
        }

        if (!user?.id || !branchId) {
            setError("No se encontró el usuario o la sucursal activa");
            return;
        }

        try {
            const result = await convertDocument({
                variables: {
                    issuedDocumentId: sourceDocument.id,
                    newDocumentId: targetDocumentId,
                    serial: targetSerial,
                    personId: selectedClient?.id || null,
                    userId: user.id,
                    emissionDate: sourceDocument.emissionDate.trim().slice(0, 10),
                    emissionTime: normalizeLocalTimeHHMMSS(
                        sourceDocument.emissionTime,
                    ),
                },
            });

            const payload = result.data?.convertDocument;
            if (!payload?.success) {
                throw new Error(
                    payload?.message || "No se pudo convertir el documento.",
                );
            }

            setSuccessMsg(
                payload.message || "Documento convertido correctamente",
            );
            setTimeout(() => {
                onSuccess();
                onClose();
            }, 2000);
        } catch (err: unknown) {
            const msg =
                err instanceof Error
                    ? err.message
                    : "Error al convertir documento";
            setError(msg);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-5 sm:p-8 bg-slate-900/60 backdrop-blur-sm">
            <div className="flex w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xl ring-1 ring-black/5 dark:border-slate-700 dark:bg-slate-900 max-h-[min(85vh,40rem)] sm:max-w-lg">
                <div className="relative flex-shrink-0 bg-emerald-600 px-5 py-4 text-white sm:px-6 sm:py-5">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={converting}
                        aria-label="Cerrar"
                        className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white transition-all hover:bg-white/25 disabled:cursor-not-allowed disabled:opacity-40 sm:right-4 sm:top-4 sm:h-9 sm:w-9"
                    >
                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            className="h-5 w-5"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                        >
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2.5}
                                d="M6 18L18 6M6 6l12 12"
                            />
                        </svg>
                    </button>
                    <div className="flex gap-3 pr-10 sm:pr-12">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/20 sm:h-12 sm:w-12">
                            <svg
                                xmlns="http://www.w3.org/2000/svg"
                                className="h-6 w-6 sm:h-7 sm:w-7"
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                            >
                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={2}
                                    d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"
                                />
                            </svg>
                        </div>
                        <div className="min-w-0 flex-1">
                            <h3 className="text-lg font-black leading-tight sm:text-xl">
                                Convertir Documento
                            </h3>
                            <p className="mt-1 text-[11px] font-bold leading-snug opacity-85 sm:text-xs">
                                Cambia el tipo de comprobante o re-emítelo con
                                otro cliente. Los pagos se mantienen vinculados.
                            </p>
                            <p className="mt-1.5 truncate text-[10px] font-bold opacity-70 sm:text-xs">
                                Origen: {sourceDocument.document.description}{" "}
                                {sourceDocument.serial}-{sourceDocument.number}
                            </p>
                        </div>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto p-5 custom-scrollbar sm:p-6">
                    {error && (
                        <div className="mb-4 p-3 rounded-xl border border-rose-100 bg-rose-50 text-xs font-bold text-rose-600 dark:border-rose-900/20 dark:bg-rose-900/10 sm:text-sm">
                            {error}
                        </div>
                    )}
                    {successMsg && (
                        <div className="mb-4 p-3 rounded-xl border border-emerald-100 bg-emerald-50 text-xs font-bold text-emerald-600 dark:border-emerald-900/20 dark:bg-emerald-900/10 sm:text-sm">
                            {successMsg}
                        </div>
                    )}

                    {targetDocuments.length === 0 ? (
                        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 dark:border-amber-900/40 dark:bg-amber-950/30">
                            <p className="text-sm font-bold text-amber-800 dark:text-amber-200">
                                No hay tipos de documento activos disponibles
                                para convertir.
                            </p>
                        </div>
                    ) : (
                        <>
                            <div className="mb-4 rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                                    <div>
                                        <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                                            Actual
                                        </span>
                                        <p className="text-sm font-black text-slate-700 dark:text-slate-200">
                                            {sourceDocument.document.description}
                                        </p>
                                        <p className="text-xs font-bold text-slate-400">
                                            {sourceDocument.serial}-
                                            {sourceDocument.number}
                                        </p>
                                    </div>
                                    <span className="text-emerald-500 font-black">
                                        ?
                                    </span>
                                    <div className="text-right">
                                        <span className="text-[9px] font-black uppercase tracking-widest text-emerald-500">
                                            Nuevo
                                        </span>
                                        <p className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                                            {selectedTargetDoc?.description ||
                                                "Sin seleccionar"}
                                        </p>
                                        {targetSerial && (
                                            <p className="text-xs font-bold text-emerald-500/70">
                                                {targetSerial}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {convertWindowBlockedMessage && (
                                <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-900/40 dark:bg-amber-950/30">
                                    <p className="text-xs font-bold text-amber-800 dark:text-amber-200 sm:text-sm">
                                        {convertWindowBlockedMessage}
                                    </p>
                                </div>
                            )}

                            {isSameTypeConversion && (
                                <div className="mb-4 rounded-xl border border-sky-100 bg-sky-50 p-3 dark:border-sky-900/40 dark:bg-sky-950/30">
                                    <p className="text-xs font-bold text-sky-800 dark:text-sky-200 sm:text-sm">
                                        Re-emisión del mismo tipo: el comprobante
                                        actual se anulará y se emitirá uno nuevo
                                        con el cliente seleccionado.
                                    </p>
                                </div>
                            )}

                            <div className="mb-4 flex flex-col gap-2">
                                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                    Tipo destino
                                </label>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    {targetDocuments.map(
                                        (doc: {
                                            id: string;
                                            description: string;
                                            code: string;
                                        }) => {
                                            const selected =
                                                targetDocumentId === doc.id;
                                            const isSameAsSource =
                                                doc.id ===
                                                sourceDocument.document.id;
                                            return (
                                                <button
                                                    key={doc.id}
                                                    type="button"
                                                    onClick={() =>
                                                        setTargetDocumentId(
                                                            doc.id,
                                                        )
                                                    }
                                                    className={`rounded-xl border p-3 text-left transition-all ${
                                                        selected
                                                            ? "border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-900/20"
                                                            : "border-slate-100 bg-white hover:border-emerald-200 dark:border-slate-800 dark:bg-slate-900"
                                                    }`}
                                                >
                                                    <span className="text-sm font-black text-slate-700 dark:text-slate-200">
                                                        {doc.description}
                                                    </span>
                                                    <span className="mt-1 block text-[10px] font-bold text-slate-400">
                                                        Código {doc.code}
                                                        {isSameAsSource
                                                            ? " · mismo tipo"
                                                            : ""}
                                                    </span>
                                                </button>
                                            );
                                        },
                                    )}
                                </div>
                            </div>

                            {targetDocumentId && (
                                <div className="mb-4 flex flex-col gap-2">
                                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                        Serie
                                    </label>
                                    <select
                                        value={targetSerial}
                                        onChange={(e) =>
                                            setTargetSerial(e.target.value)
                                        }
                                        className="w-full rounded-xl border border-slate-100 bg-slate-50/50 py-2.5 px-3 text-sm font-bold text-slate-700 outline-none dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-200"
                                    >
                                        {(serialsData?.serialsByDocument || []).map(
                                            (s: { id: string; serial: string }) => (
                                                <option
                                                    key={s.id}
                                                    value={s.serial}
                                                >
                                                    {s.serial}
                                                </option>
                                            ),
                                        )}
                                    </select>
                                </div>
                            )}

                            <div className="mb-2 flex flex-col gap-2">
                                    <div className="flex items-center justify-between">
                                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                            {isFactura
                                                ? "RUC (obligatorio)"
                                                : "Cliente"}
                                        </label>
                                        <div className="flex gap-2">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setShowCreateClientModal(true)
                                                }
                                                className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-600 text-[10px] font-black uppercase tracking-widest hover:bg-emerald-600 hover:text-white transition-all dark:bg-emerald-900/20"
                                            >
                                                + Nuevo
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setShowEditClientModal(true)
                                                }
                                                disabled={!selectedClient?.id}
                                                className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-600 text-[10px] font-black uppercase tracking-widest hover:bg-indigo-600 hover:text-white transition-all dark:bg-indigo-900/20 disabled:opacity-30"
                                            >
                                                Editar
                                            </button>
                                        </div>
                                    </div>

                                    <div className="relative">
                                        <div className="flex overflow-hidden rounded-xl border border-slate-100 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-800/50">
                                            <input
                                                type="text"
                                                placeholder={
                                                    isFactura
                                                        ? "RUC (11 dígitos) o razón social..."
                                                        : "DNI, RUC o nombre..."
                                                }
                                                value={clientSearchTerm}
                                                onChange={(e) => {
                                                    setClientSearchTerm(
                                                        e.target.value,
                                                    );
                                                    setSelectedClient(null);
                                                }}
                                                onKeyDown={(e) => {
                                                    if (e.key === "Enter") {
                                                        e.preventDefault();
                                                        runDocumentLookup();
                                                    }
                                                }}
                                                className="flex-1 bg-transparent py-2.5 px-3 text-sm font-bold text-slate-700 outline-none dark:text-slate-200"
                                            />
                                            <button
                                                type="button"
                                                onClick={runDocumentLookup}
                                                disabled={
                                                    clientsLoading ||
                                                    sunatSearchLoading
                                                }
                                                className="flex items-center justify-center px-4 bg-indigo-600 text-white hover:bg-indigo-700 transition-all disabled:opacity-50"
                                            >
                                                {sunatSearchLoading ? (
                                                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                                                ) : (
                                                    <svg
                                                        xmlns="http://www.w3.org/2000/svg"
                                                        className="h-5 w-5"
                                                        fill="none"
                                                        viewBox="0 0 24 24"
                                                        stroke="currentColor"
                                                    >
                                                        <path
                                                            strokeLinecap="round"
                                                            strokeLinejoin="round"
                                                            strokeWidth={2}
                                                            d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                                                        />
                                                    </svg>
                                                )}
                                            </button>
                                        </div>

                                        {clientSearchTerm &&
                                            !selectedClient?.id &&
                                            filteredClients.length > 0 && (
                                                <div className="absolute top-full left-0 right-0 z-50 mt-2 max-h-60 overflow-y-auto rounded-2xl border border-slate-100 bg-white p-2 shadow-xl dark:border-slate-800 dark:bg-slate-900 custom-scrollbar">
                                                    {!isFactura && (
                                                        <div
                                                            onClick={() => {
                                                                setSelectedClient(
                                                                    null,
                                                                );
                                                                setClientSearchTerm(
                                                                    "",
                                                                );
                                                            }}
                                                            className="flex cursor-pointer items-center rounded-xl p-3 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all border-b border-slate-50 dark:border-slate-800 mb-1"
                                                        >
                                                            <span className="text-sm font-bold text-slate-500">
                                                                Consumidor final
                                                            </span>
                                                        </div>
                                                    )}
                                                    {filteredClients.map(
                                                        (client: any) => (
                                                            <div
                                                                key={client.id}
                                                                onClick={() => {
                                                                    setSelectedClient(
                                                                        {
                                                                            id: client.id,
                                                                            name: client.name,
                                                                            documentType:
                                                                                client.documentType,
                                                                            documentNumber:
                                                                                client.documentNumber,
                                                                        },
                                                                    );
                                                                    setClientSearchTerm(
                                                                        client.name,
                                                                    );
                                                                }}
                                                                className="flex cursor-pointer items-center rounded-xl p-3 hover:bg-indigo-50/50 dark:hover:bg-indigo-900/20 transition-all"
                                                            >
                                                                <div className="flex flex-col">
                                                                    <span className="text-sm font-bold text-slate-700 dark:text-slate-200">
                                                                        {
                                                                            client.name
                                                                        }
                                                                    </span>
                                                                    <span className="text-[10px] font-bold text-slate-400">
                                                                        {
                                                                            client.documentNumber
                                                                        }
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        ),
                                                    )}
                                                </div>
                                            )}
                                    </div>

                                    {selectedClient?.id && (
                                        <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                                            Cliente seleccionado:{" "}
                                            {selectedClient.name}
                                            {selectedClient.documentNumber
                                                ? ` (${selectedClient.documentNumber})`
                                                : ""}
                                        </p>
                                    )}
                                </div>
                        </>
                    )}

                    <div className="mt-3 flex gap-2 sm:gap-3">
                        <button
                            onClick={onClose}
                            disabled={converting}
                            className="flex-1 h-11 rounded-xl bg-white border border-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-500 transition-all hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400 sm:h-12 sm:text-xs"
                        >
                            Regresar
                        </button>
                        <button
                            onClick={handleConvert}
                            disabled={
                                converting ||
                                targetDocuments.length === 0 ||
                                !targetDocumentId ||
                                !targetSerial ||
                                Boolean(convertWindowBlockedMessage)
                            }
                            className="flex-[2] h-11 rounded-xl bg-emerald-600 text-[10px] font-black uppercase tracking-widest text-white shadow-lg shadow-emerald-200 transition-all hover:bg-emerald-700 disabled:opacity-50 dark:shadow-none sm:h-12 sm:text-xs"
                        >
                            {converting ? "Procesando..." : "Confirmar Conversión"}
                        </button>
                    </div>
                </div>
            </div>

            {showCreateClientModal && (
                <CreateClient
                    onSuccess={async (clientId) => {
                        setShowCreateClientModal(false);
                        const result = await refetchClients();
                        const persons = result.data?.personsByBranch || [];
                        const newClient = persons.find(
                            (p: {
                                id: string;
                                name?: string;
                                documentType?: string;
                                documentNumber?: string;
                            }) => p.id === clientId,
                        );
                        if (newClient) {
                            setSelectedClient({
                                id: newClient.id,
                                name: newClient.name || "",
                                documentType: newClient.documentType,
                                documentNumber: newClient.documentNumber,
                            });
                            if (newClient.name)
                                setClientSearchTerm(newClient.name);
                        }
                    }}
                    onClose={() => setShowCreateClientModal(false)}
                />
            )}

            {showEditClientModal &&
                selectedClient?.id &&
                (() => {
                    const selectedClientRow = (
                        clientsData?.personsByBranch || []
                    ).find(
                        (c: { id: string }) => c.id === selectedClient.id,
                    );
                    return selectedClientRow ? (
                        <EditClient
                            client={selectedClientRow}
                            onSuccess={async () => {
                                const result = await refetchClients();
                                const updated = (
                                    result.data?.personsByBranch || []
                                ).find(
                                    (c: {
                                        id: string;
                                        name?: string;
                                        documentType?: string;
                                        documentNumber?: string;
                                    }) => c.id === selectedClient.id,
                                );
                                if (updated) {
                                    setSelectedClient({
                                        id: updated.id,
                                        name: updated.name || "",
                                        documentType: updated.documentType,
                                        documentNumber: updated.documentNumber,
                                    });
                                    if (updated.name)
                                        setClientSearchTerm(updated.name);
                                }
                                setShowEditClientModal(false);
                            }}
                            onClose={() => setShowEditClientModal(false)}
                        />
                    ) : null;
                })()}
        </div>
    );
};

export default ConvertDocumentModal;
