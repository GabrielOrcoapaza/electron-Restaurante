import React, { useEffect, useMemo, useState } from "react";
import { useApolloClient, useQuery } from "@apollo/client";
import { useAuth } from "../../hooks/useAuth";
import { useUserPermissions } from "../../hooks/useUserPermissions";
import { GET_SALES_REPORT, GET_DOCUMENTS } from "../../graphql/queries";
import ReportSaleList from "./reportSaleList";
import ReportSaleCharts from "./reportSaleCharts";
import { formatLocalDateYYYYMMDD } from "../../utils/localDateTime";
import ReportExportExcelButton from "../../components/ReportExportExcelButton";
import { useToast } from "../../context/ToastContext";
import { downloadSalesReport } from "./reportExcelExports";
import {
    getUsedSalesReportPaymentMethods,
    type SalesReportPaymentSummary,
} from "../../utils/salesReportPaymentSummary";

interface SalesReportSummary extends SalesReportPaymentSummary {
    totalDocuments: number;
    totalAmount: number;
}

interface IssuedDocument {
    id: string;
    serial: string;
    number: string | number;
    cdrPath?: string | null;
    signedXmlPath?: string | null;
    xmlPath?: string | null;
    sunatOperationId?: string | number | null;
    emissionDate: string;
    emissionTime: string;
    totalAmount: number;
    totalDiscount: number;
    globalDiscount?: number;
    globalDiscountPercent?: number;
    igvAmount: number;
    hashCode?: string | null;
    billingStatus: string;
    notes?: string;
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
    };
    operation?: {
        id: string;
        order: string;
        status: string;
        operationType?: string;
        user?: {
            id: string;
            fullName: string;
        } | null;
        table?: {
            id: string;
            name: string;
            floor?: {
                id: string;
                name: string;
            } | null;
        } | null;
    };
    items: Array<{
        id: string;
        quantity: number;
        unitValue?: number;
        unitPrice: number;
        total: number;
        notes?: string;
        operationDetail?: {
            product: {
                id: string;
                code: string;
                name: string;
            };
        };
    }>;
    payments: Array<{
        id: string;
        paymentMethod: string;
        paidAmount: number;
        paymentDate: string;
        status: string;
        user?: {
            id: string;
            fullName: string;
        } | null;
    }>;
    user: {
        id: string;
        fullName: string;
    };
    branch: {
        id: string;
        name: string;
        igvPercentage?: number;
    };
}

interface SalesReportChartDaily {
    date: string;
    amount: number;
    documentCount: number;
}

interface SalesReportChartDocType {
    documentCode?: string | null;
    documentDescription?: string | null;
    amount: number;
    documentCount: number;
}

interface SalesReportChartBillingStatus {
    billingStatus: string;
    documentCount: number;
}

interface SalesReportData {
    documents: IssuedDocument[];
    summary: SalesReportSummary;
    listTotalCount?: number;
    page?: number;
    pageSize?: number;
    chartDailySales?: SalesReportChartDaily[];
    chartByDocumentType?: SalesReportChartDocType[];
    chartByBillingStatus?: SalesReportChartBillingStatus[];
}

interface Document {
    id: string;
    code: string;
    description: string;
    isActive: boolean;
}

const currencyFormatter = new Intl.NumberFormat("es-PE", {
    style: "currency",
    currency: "PEN",
    minimumFractionDigits: 2,
});

const SALES_REPORT_PAGE_SIZE = 10;

const ReportSale: React.FC = () => {
    const { companyData } = useAuth();
    const { hasPermission } = useUserPermissions();
    const canViewCashSummary = hasPermission("cash.view_summary");
    const { showToast } = useToast();
    const apolloClient = useApolloClient();
    const branchId = companyData?.branch?.id;

    const [startDate, setStartDate] = useState<string>(() =>
        formatLocalDateYYYYMMDD(),
    );
    const [endDate, setEndDate] = useState<string>(() =>
        formatLocalDateYYYYMMDD(),
    );
    const [selectedDocumentId, setSelectedDocumentId] = useState<string>("");
    const [viewMode, setViewMode] = useState<"list" | "charts">("list");
    const allowCashOpenings = Boolean(companyData?.branch?.allowCashOpenings);
    const [byCashOpening, setByCashOpening] = useState(false);
    const [page, setPage] = useState(1);

    useEffect(() => {
        setPage(1);
    }, [startDate, endDate, selectedDocumentId, byCashOpening]);

    const { data: documentsData } = useQuery(GET_DOCUMENTS, {
        variables: { branchId: branchId! },
        skip: !branchId,
        fetchPolicy: "network-only",
    });

    const documentsList: Document[] = documentsData?.documentsByBranch || [];

    const { data, loading, error, refetch } = useQuery(GET_SALES_REPORT, {
        variables: {
            branchId: branchId!,
            startDate: startDate,
            endDate: endDate,
            documentId: selectedDocumentId || null,
            byCashOpening: allowCashOpenings && byCashOpening ? true : false,
            page,
            pageSize: SALES_REPORT_PAGE_SIZE,
            exportAll: false,
        },
        skip: !branchId || !startDate || !endDate,
        fetchPolicy: "network-only",
    });

    const reportData: SalesReportData | null = data?.salesReport || null;
    const summary: SalesReportSummary | null = reportData?.summary || null;
    const salesDocuments: IssuedDocument[] = reportData?.documents || [];
    const listTotalCount = Number(reportData?.listTotalCount ?? 0);
    const totalPages = Math.max(
        1,
        Math.ceil(listTotalCount / SALES_REPORT_PAGE_SIZE),
    );
    const chartDailySales = reportData?.chartDailySales ?? [];
    const chartByDocumentType = reportData?.chartByDocumentType ?? [];
    const chartByBillingStatus = reportData?.chartByBillingStatus ?? [];

    const usedPaymentMethods = useMemo(
        () => getUsedSalesReportPaymentMethods(summary),
        [summary],
    );

    const handleExportExcel = async () => {
        if (!branchId || !startDate || !endDate) return;
        if (listTotalCount <= 0 && !loading) {
            showToast("No hay documentos para exportar en este periodo.", "warning");
            return;
        }

        try {
            showToast("Preparando exportación…", "info");
            const { data: exportData } = await apolloClient.query({
                query: GET_SALES_REPORT,
                variables: {
                    branchId,
                    startDate,
                    endDate,
                    documentId: selectedDocumentId || null,
                    byCashOpening:
                        allowCashOpenings && byCashOpening ? true : false,
                    page: 1,
                    pageSize: SALES_REPORT_PAGE_SIZE,
                    exportAll: true,
                },
                fetchPolicy: "network-only",
            });
            const docs: IssuedDocument[] =
                exportData?.salesReport?.documents ?? [];
            const exportSummary: SalesReportSummary | null =
                exportData?.salesReport?.summary ?? summary;
            if (!docs.length) {
                showToast("No hay documentos para exportar en este periodo.", "warning");
                return;
            }
            if (
                listTotalCount > 5000 &&
                docs.length >= 5000
            ) {
                showToast(
                    "Se exportaron los primeros 5000 comprobantes. Acote el rango de fechas si necesita el resto.",
                    "warning",
                );
            }
            const sessionLabel = byCashOpening
                ? `Ventas por aperturas del ${startDate} al ${endDate}`
                : undefined;
            const result = await downloadSalesReport(docs, exportSummary, {
                startDate,
                endDate,
                sessionLabel,
            });
            showToast(result.message || "Reporte descargado en Excel.", "success");
        } catch (error) {
            const message =
                error instanceof Error
                    ? error.message
                    : "No se pudo exportar el reporte.";
            showToast(message, "error");
        }
    };

    if (!branchId) {
        return (
            <div className="flex min-h-[400px] items-center justify-center rounded-[32px] bg-white p-8 shadow-sm dark:bg-slate-900">
                <div className="text-center text-rose-500 font-bold">
                    No se encontró información de la sucursal activa.
                </div>
            </div>
        );
    }

    return (
        <div className="flex w-full flex-col gap-6 p-4 sm:p-6 lg:p-8">
            {/* Header */}
            <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-center gap-4">
                    <div className="flex h-14 w-14 items-center justify-center rounded-[22px] bg-indigo-600 text-white shadow-lg shadow-indigo-200 dark:shadow-none">
                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            className="h-7 w-7"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                        >
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                            />
                        </svg>
                    </div>
                    <div>
                        <h1 className="text-2xl font-black tracking-tight text-slate-800 dark:text-slate-100 sm:text-3xl">
                            Reporte de Ventas
                        </h1>
                        <p className="text-xs font-bold uppercase tracking-widest text-slate-400 sm:text-sm">
                            Análisis detallado de facturación y cobranzas
                        </p>
                    </div>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <div className="flex rounded-2xl border border-slate-100 bg-white p-1 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                        <button
                            type="button"
                            onClick={() => setViewMode("list")}
                            className={`rounded-xl px-4 py-2 text-[10px] font-black uppercase tracking-widest transition-all ${
                                viewMode === "list"
                                    ? "bg-indigo-600 text-white shadow-sm"
                                    : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                            }`}
                        >
                            Lista
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode("charts")}
                            className={`rounded-xl px-4 py-2 text-[10px] font-black uppercase tracking-widest transition-all ${
                                viewMode === "charts"
                                    ? "bg-indigo-600 text-white shadow-sm"
                                    : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                            }`}
                        >
                            Gráficos
                        </button>
                    </div>
                    <ReportExportExcelButton
                        onClick={handleExportExcel}
                        disabled={loading || listTotalCount === 0}
                    />
                    <button
                        onClick={() => refetch()}
                        disabled={loading}
                        className="flex h-11 items-center justify-center gap-2 rounded-2xl bg-white px-6 text-xs font-black uppercase tracking-widest text-slate-600 shadow-sm transition-all hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                    <svg
                        xmlns="http://www.w3.org/2000/svg"
                        className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                    >
                        <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                        />
                    </svg>
                    {loading ? "Actualizando" : "Refrescar"}
                    </button>
                </div>
            </div>

            {/* Unified Filter Toolbar */}
            <div className="rounded-[28px] border border-slate-100 bg-white p-2 shadow-sm dark:border-slate-800/50 dark:bg-slate-900">
                {allowCashOpenings && (
                    <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                        <label className="flex cursor-pointer items-start gap-3">
                            <input
                                type="checkbox"
                                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                                checked={byCashOpening}
                                onChange={(e) =>
                                    setByCashOpening(e.target.checked)
                                }
                            />
                            <span>
                                <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                                    Por apertura de caja
                                </span>
                                <span className="mt-0.5 block text-[11px] font-medium leading-snug text-slate-500 dark:text-slate-400">
                                    Aperturas con fecha entre Desde y Hasta:
                                    todas las ventas de cada sesión hasta su
                                    cierre (aunque cobren al día siguiente).
                                </span>
                            </span>
                        </label>
                    </div>
                )}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0">
                    <div className="flex flex-col justify-center px-6 py-3 lg:border-r lg:border-slate-100 dark:lg:border-slate-800">
                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                            Desde
                        </label>
                        <input
                            type="date"
                            value={startDate}
                            onChange={(e) => setStartDate(e.target.value)}
                            className="report-date-field w-full bg-transparent text-sm font-bold text-slate-700 outline-none dark:text-slate-200"
                        />
                    </div>

                    <div className="flex flex-col justify-center px-6 py-3 lg:border-r lg:border-slate-100 dark:lg:border-slate-800">
                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                            Hasta
                        </label>
                        <input
                            type="date"
                            value={endDate}
                            onChange={(e) => setEndDate(e.target.value)}
                            className="report-date-field w-full bg-transparent text-sm font-bold text-slate-700 outline-none dark:text-slate-200"
                        />
                    </div>

                    <div className="flex flex-col justify-center px-6 py-3 lg:border-r lg:border-slate-100 dark:lg:border-slate-800">
                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                            Documento
                        </label>
                        <select
                            value={selectedDocumentId}
                            onChange={(e) =>
                                setSelectedDocumentId(e.target.value)
                            }
                            className="w-full cursor-pointer bg-transparent text-sm font-bold text-slate-700 outline-none dark:bg-slate-800/60 dark:text-slate-100 dark:[color-scheme:light]"
                        >
                            <option
                                value=""
                                className="bg-white text-slate-900"
                            >
                                Todos los documentos
                            </option>
                            {documentsList
                                .filter((doc) => doc.isActive)
                                .map((doc) => (
                                    <option
                                        key={doc.id}
                                        value={doc.id}
                                        className="bg-white text-slate-900"
                                    >
                                        {doc.code} - {doc.description}
                                    </option>
                                ))}
                        </select>
                    </div>

                    <div className="flex items-center p-2">
                        <button
                            onClick={() => refetch()}
                            disabled={loading}
                            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 text-xs font-black uppercase tracking-widest text-white shadow-lg shadow-indigo-200 transition-all hover:bg-indigo-700 hover:shadow-indigo-300 disabled:opacity-50 dark:shadow-none"
                        >
                            <svg
                                xmlns="http://www.w3.org/2000/svg"
                                className="h-4 w-4"
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                            >
                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={2.5}
                                    d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                                />
                            </svg>
                            Filtrar Reporte
                        </button>
                    </div>
                </div>
            </div>

            {byCashOpening && (
                <div className="rounded-2xl border border-indigo-100 bg-indigo-50/80 px-4 py-3 text-sm font-bold text-indigo-900 dark:border-indigo-900/40 dark:bg-indigo-950/40 dark:text-indigo-100">
                    Ventas por apertura de caja: aperturas del {startDate} al{" "}
                    {endDate} (ventas de cada turno completas hasta el cierre).
                </div>
            )}

            {/* Summary Cards */}
            {summary && canViewCashSummary && (
                <div className="flex flex-col gap-4 lg:flex-row lg:items-stretch">
                    <div className="flex shrink-0 gap-3">
                        <div className="relative min-w-[132px] overflow-hidden rounded-2xl bg-indigo-600 px-4 py-3 text-white shadow-md shadow-indigo-200 dark:shadow-none">
                            <div className="relative z-10">
                                <span className="text-[9px] font-black uppercase tracking-widest opacity-80">
                                    Total Documentos
                                </span>
                                <div className="mt-0.5 text-xl font-black">
                                    {summary.totalDocuments}
                                </div>
                            </div>
                            <div className="absolute -right-3 -top-3 h-14 w-14 rounded-full bg-white/10" />
                        </div>

                        <div className="relative min-w-[152px] overflow-hidden rounded-2xl bg-emerald-500 px-4 py-3 text-white shadow-md shadow-emerald-200 dark:shadow-none">
                            <div className="relative z-10">
                                <span className="text-[9px] font-black uppercase tracking-widest opacity-80">
                                    Venta Total Bruta
                                </span>
                                <div className="mt-0.5 text-lg font-black leading-tight">
                                    {currencyFormatter.format(summary.totalAmount)}
                                </div>
                            </div>
                            <div className="absolute -right-3 -top-3 h-14 w-14 rounded-full bg-white/10" />
                        </div>
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col gap-2 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm dark:border-slate-800/50 dark:bg-slate-900">
                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                            Distribución por Método de Pago
                        </span>
                        {usedPaymentMethods.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                                {usedPaymentMethods.map((item) => (
                                    <div
                                        key={item.key}
                                        className={`flex min-w-[96px] flex-col rounded-xl px-3 py-2 ${item.bg}`}
                                    >
                                        <span className="text-[9px] font-black uppercase tracking-tighter opacity-70">
                                            {item.label}
                                        </span>
                                        <span
                                            className={`text-[11px] font-black ${item.color}`}
                                        >
                                            {currencyFormatter.format(item.amount)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="text-xs font-bold text-slate-400">
                                Sin cobros registrados en el periodo seleccionado.
                            </p>
                        )}
                    </div>
                </div>
            )}

            {/* Charts or Documents List */}
            {viewMode === "charts" ? (
                <div className="flex flex-col overflow-hidden rounded-[32px] border border-slate-100 bg-white shadow-sm dark:border-slate-800/50 dark:bg-slate-900">
                    <div className="flex items-center justify-between border-b border-slate-50 p-6 dark:border-slate-800/50">
                        <h2 className="text-lg font-black text-slate-800 dark:text-slate-100">
                            Análisis Visual de Ventas
                        </h2>
                        <span className="rounded-full bg-slate-50 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-slate-400 dark:bg-slate-800">
                            {salesDocuments.length} documentos analizados
                        </span>
                    </div>
                    <div className="p-4 sm:p-6">
                        {loading ? (
                            <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                                {Array(4)
                                    .fill(0)
                                    .map((_, i) => (
                                        <div
                                            key={i}
                                            className="h-64 animate-pulse rounded-[32px] bg-slate-50 dark:bg-slate-800/50"
                                        />
                                    ))}
                            </div>
                        ) : (
                            <ReportSaleCharts
                                summary={summary}
                                chartDailySales={chartDailySales}
                                chartByDocumentType={chartByDocumentType}
                                chartByBillingStatus={chartByBillingStatus}
                            />
                        )}
                    </div>
                </div>
            ) : (
            <div className="flex flex-col overflow-visible rounded-[32px] border border-slate-100 bg-white shadow-sm dark:border-slate-800/50 dark:bg-slate-900">
                <div className="flex items-center justify-between border-b border-slate-50 p-6 dark:border-slate-800/50">
                    <h2 className="text-lg font-black text-slate-800 dark:text-slate-100">
                        Documentos Emitidos
                    </h2>
                    <span className="rounded-full bg-slate-50 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-slate-400 dark:bg-slate-800">
                        {listTotalCount} registro
                        {listTotalCount !== 1 ? "s" : ""}
                        {listTotalCount > SALES_REPORT_PAGE_SIZE
                            ? ` · pág. ${page}/${totalPages}`
                            : ""}
                    </span>
                </div>

                <div className="p-4 sm:p-6">
                    {loading ? (
                        <div className="flex min-h-[300px] flex-col gap-4">
                            {Array(5)
                                .fill(0)
                                .map((_, i) => (
                                    <div
                                        key={i}
                                        className="h-20 animate-pulse rounded-2xl bg-slate-50 dark:bg-slate-800/50"
                                    />
                                ))}
                        </div>
                    ) : (
                        <>
                            <ReportSaleList
                                documents={salesDocuments}
                                loading={loading}
                                error={error}
                                isSmallDesktop={false}
                                isSmall={false}
                                isXs={false}
                                onRefetch={refetch}
                            />
                            {listTotalCount > SALES_REPORT_PAGE_SIZE && (
                                <div className="mt-6 flex flex-col items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800 sm:flex-row">
                                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                                        Mostrando{" "}
                                        {(page - 1) * SALES_REPORT_PAGE_SIZE + 1}
                                        –
                                        {Math.min(
                                            page * SALES_REPORT_PAGE_SIZE,
                                            listTotalCount,
                                        )}{" "}
                                        de {listTotalCount}
                                    </p>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            disabled={loading || page <= 1}
                                            onClick={() =>
                                                setPage((p) =>
                                                    Math.max(1, p - 1),
                                                )
                                            }
                                            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-black uppercase tracking-wider text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                        >
                                            Anterior
                                        </button>
                                        <span className="min-w-[5rem] text-center text-xs font-black text-slate-600 dark:text-slate-300">
                                            {page} / {totalPages}
                                        </span>
                                        <button
                                            type="button"
                                            disabled={
                                                loading || page >= totalPages
                                            }
                                            onClick={() =>
                                                setPage((p) =>
                                                    Math.min(totalPages, p + 1),
                                                )
                                            }
                                            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-black uppercase tracking-wider text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                        >
                                            Siguiente
                                        </button>
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
            )}

            {error && (
                <div className="rounded-2xl border border-rose-100 bg-rose-50 p-4 text-sm font-bold text-rose-600 dark:border-rose-900/30 dark:bg-rose-900/10">
                    Error al cargar el reporte: {error.message}
                </div>
            )}
        </div>
    );
};

export default ReportSale;