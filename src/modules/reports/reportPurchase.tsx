import React, { useMemo, useState } from "react";
import { useQuery } from "@apollo/client";
import { useAuth } from "../../hooks/useAuth";
import {
    GET_PURCHASES_REPORT,
    GET_SUPPLIERS_BY_BRANCH,
} from "../../graphql/queries";
import ReportPurchaseList from "./reportPurchaseList";
import PurchaseModal, {
    type PurchaseOperationForModal,
} from "../purchase/purchaseModal";
import { formatLocalDateYYYYMMDD } from "../../utils/localDateTime";
import { KARDEX_PURCHASE_PRODUCT_TYPES } from "../../constants/productTypes";
import ReportExportExcelButton from "../../components/ReportExportExcelButton";
import { useToast } from "../../context/ToastContext";
import { downloadPurchasesReport } from "./reportExcelExports";

export interface PurchaseReportOperation {
    id: string;
    order: string;
    operationDate: string;
    status: string;
    subtotal: number;
    igvAmount: number;
    igvPercentage: number;
    total: number;
    notes?: string;
    person: {
        id: string;
        name: string;
        documentNumber?: string;
    } | null;
    user: { id: string; fullName: string };
    details: PurchaseOperationForModal["details"];
}

export interface PurchasedProductItem {
    id: string;
    code: string;
    name: string;
    productType?: string;
    totalQuantity: number;
    avgUnitPrice: number;
    totalAmount: number;
}

export interface PurchasesReportSummary {
    totalOperations: number;
    totalAmount: number;
    totalSubtotal: number;
    totalIgv: number;
    totalItemsQuantity: number;
    cancelledOperations: number;
}

const currencyFormatter = new Intl.NumberFormat("es-PE", {
    style: "currency",
    currency: "PEN",
    minimumFractionDigits: 2,
});

const PRODUCT_TYPE_OPTIONS = [
    { value: "INGREDIENT", label: "Ingredientes" },
    { value: "BEVERAGE", label: "Bebidas" },
    { value: "OTHER", label: "Otros" },
    { value: "DISH", label: "Platos" },
] as const;

const ReportPurchase: React.FC = () => {
    const { companyData } = useAuth();
    const { showToast } = useToast();
    const branchId = companyData?.branch?.id;

    const [startDate, setStartDate] = useState(() =>
        formatLocalDateYYYYMMDD(),
    );
    const [endDate, setEndDate] = useState(() => formatLocalDateYYYYMMDD());
    const [personId, setPersonId] = useState("");
    const [selectedProductTypes, setSelectedProductTypes] = useState<string[]>(
        [],
    );
    const [includeCancelled, setIncludeCancelled] = useState(false);
    const [listView, setListView] = useState<"operations" | "products">(
        "operations",
    );
    const [detailPurchase, setDetailPurchase] =
        useState<PurchaseOperationForModal | null>(null);

    const productTypesFilter =
        selectedProductTypes.length > 0 ? selectedProductTypes : null;

    const { data: suppliersData } = useQuery(GET_SUPPLIERS_BY_BRANCH, {
        variables: { branchId: branchId! },
        skip: !branchId,
        fetchPolicy: "cache-first",
    });

    const suppliers = useMemo(() => {
        const persons = suppliersData?.personsByBranch ?? [];
        return persons.filter(
            (p: { isSupplier?: boolean; isActive?: boolean }) =>
                p.isSupplier && p.isActive !== false,
        );
    }, [suppliersData]);

    const { data, loading, error, refetch } = useQuery(GET_PURCHASES_REPORT, {
        variables: {
            branchId: branchId!,
            startDate,
            endDate,
            productTypes: productTypesFilter,
            personId: personId || null,
            includeCancelled,
        },
        skip: !branchId || !startDate || !endDate,
        fetchPolicy: "network-only",
    });

    const operations: PurchaseReportOperation[] =
        data?.purchasesReport?.operations ?? [];
    const products: PurchasedProductItem[] =
        data?.purchasesReport?.products ?? [];
    const summary: PurchasesReportSummary | null =
        data?.purchasesReport?.summary ?? null;

    const toggleProductType = (type: string) => {
        setSelectedProductTypes((prev) =>
            prev.includes(type)
                ? prev.filter((t) => t !== type)
                : [...prev, type],
        );
    };

    const handleSearch = () => {
        refetch();
    };

    const handleExportExcel = async () => {
        if (!operations.length && !products.length) {
            showToast("No hay datos para exportar en este periodo.", "warning");
            return;
        }
        try {
            const result = await downloadPurchasesReport(
                operations,
                products,
                summary,
                { startDate, endDate },
            );
            showToast(result.message || "Reporte descargado en Excel.", "success");
        } catch (err) {
            const message =
                err instanceof Error
                    ? err.message
                    : "No se pudo exportar el reporte.";
            showToast(message, "error");
        }
    };

    if (!branchId) {
        return (
            <div className="flex min-h-[400px] items-center justify-center rounded-[32px] bg-white p-8 shadow-sm dark:bg-slate-900">
                <div className="text-center font-bold text-rose-500">
                    No se encontró información de la sucursal activa.
                </div>
            </div>
        );
    }

    return (
        <div className="flex w-full flex-col gap-6 p-4 sm:p-6 lg:p-8">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div>
                    <h2 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">
                        Reporte de compras
                    </h2>
                    <p className="text-sm font-medium text-slate-500">
                        Compras a proveedores por fecha, proveedor y tipo de
                        producto.
                    </p>
                </div>
                <ReportExportExcelButton onClick={handleExportExcel} />
            </div>

            <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950 md:grid-cols-2 lg:grid-cols-4">
                <div>
                    <label className="mb-1 block text-xs font-bold uppercase text-slate-500">
                        Desde
                    </label>
                    <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                    />
                </div>
                <div>
                    <label className="mb-1 block text-xs font-bold uppercase text-slate-500">
                        Hasta
                    </label>
                    <input
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                    />
                </div>
                <div>
                    <label className="mb-1 block text-xs font-bold uppercase text-slate-500">
                        Proveedor
                    </label>
                    <select
                        value={personId}
                        onChange={(e) => setPersonId(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                    >
                        <option value="">Todos</option>
                        {suppliers.map(
                            (s: { id: string; name: string }) => (
                                <option key={s.id} value={s.id}>
                                    {s.name}
                                </option>
                            ),
                        )}
                    </select>
                </div>
                <div className="flex items-end">
                    <button
                        type="button"
                        onClick={handleSearch}
                        className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-indigo-700"
                    >
                        Buscar
                    </button>
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-bold uppercase text-slate-500">
                    Tipo de producto:
                </span>
                {PRODUCT_TYPE_OPTIONS.map((opt) => (
                    <button
                        key={opt.value}
                        type="button"
                        onClick={() => toggleProductType(opt.value)}
                        className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                            selectedProductTypes.includes(opt.value)
                                ? "bg-emerald-600 text-white"
                                : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                    >
                        {opt.label}
                    </button>
                ))}
                <label className="ml-auto flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300">
                    <input
                        type="checkbox"
                        checked={includeCancelled}
                        onChange={(e) =>
                            setIncludeCancelled(e.target.checked)
                        }
                        className="rounded border-slate-300"
                    />
                    Incluir anuladas
                </label>
            </div>

            {summary && (
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                    <motionCard
                        label="Compras"
                        value={String(summary.totalOperations)}
                    />
                    <motionCard
                        label="Total comprado"
                        value={currencyFormatter.format(summary.totalAmount)}
                    />
                    <motionCard
                        label="Subtotal"
                        value={currencyFormatter.format(summary.totalSubtotal)}
                    />
                    <motionCard
                        label="IGV"
                        value={currencyFormatter.format(summary.totalIgv)}
                    />
                    <motionCard
                        label="Anuladas (periodo)"
                        value={String(summary.cancelledOperations)}
                        warn={summary.cancelledOperations > 0}
                    />
                </div>
            )}

            <div className="flex flex-wrap gap-2">
                <button
                    type="button"
                    onClick={() => setListView("operations")}
                    className={`rounded-xl px-4 py-2 text-sm font-semibold ${
                        listView === "operations"
                            ? "bg-indigo-600 text-white"
                            : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                >
                    Por compra ({operations.length})
                </button>
                <button
                    type="button"
                    onClick={() => setListView("products")}
                    className={`rounded-xl px-4 py-2 text-sm font-semibold ${
                        listView === "products"
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                >
                    Por producto ({products.length})
                </button>
            </div>

            {loading && (
                <div className="flex justify-center py-16">
                    <div className="h-10 w-10 animate-spin rounded-full border-2 border-indigo-500/30 border-t-indigo-500" />
                </div>
            )}

            <ReportPurchaseList
                view={listView}
                operations={operations}
                products={products}
                loading={loading}
                error={error}
                onSelectOperation={(op) =>
                    setDetailPurchase(op as PurchaseOperationForModal)
                }
            />

            <PurchaseModal
                isOpen={detailPurchase !== null}
                onClose={() => setDetailPurchase(null)}
                purchase={detailPurchase}
            />

            {!loading && !error && listView === "products" && (
                <p className="text-center text-[11px] text-slate-400">
                    Tipos habituales en compras:{" "}
                    {KARDEX_PURCHASE_PRODUCT_TYPES.join(", ")}.
                </p>
            )}
        </div>
    );
};

function motionCard({
    label,
    value,
    warn,
}: {
    label: string;
    value: string;
    warn?: boolean;
}) {
    return (
        <div
            className={`rounded-2xl border p-4 ${
                warn
                    ? "border-rose-200 bg-rose-50/50 dark:border-rose-900/40 dark:bg-rose-950/30"
                    : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/50"
            }`}
        >
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                {label}
            </p>
            <p className="mt-1 text-lg font-black text-slate-900 dark:text-white">
                {value}
            </p>
        </div>
    );
}

export default ReportPurchase;