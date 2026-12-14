import React from "react";
import { ApolloError } from "@apollo/client";
import { getProductTypeLabel } from "../../constants/productTypes";
import { formatQuantityUpToFourDecimals } from "../../utils/quantityFourDecimals";
import type {
    PurchaseReportOperation,
    PurchasedProductItem,
} from "./reportPurchase";

const currencyFormatter = new Intl.NumberFormat("es-PE", {
    style: "currency",
    currency: "PEN",
    minimumFractionDigits: 2,
});

interface ReportPurchaseListProps {
    view: "operations" | "products";
    operations: PurchaseReportOperation[];
    products: PurchasedProductItem[];
    loading: boolean;
    error?: ApolloError;
    onSelectOperation?: (operation: PurchaseReportOperation) => void;
}

const ReportPurchaseList: React.FC<ReportPurchaseListProps> = ({
    view,
    operations,
    products,
    loading,
    error,
    onSelectOperation,
}) => {
    if (loading) return null;

    if (error) {
        return (
            <div className="flex flex-col items-center justify-center py-20 text-center">
                <h3 className="text-lg font-black text-slate-800 dark:text-slate-200">
                    Error en la consulta
                </h3>
                <p className="max-w-md text-sm font-bold text-slate-400">
                    {error.message}
                </p>
            </div>
        );
    }

    if (view === "operations") {
        if (!operations.length) {
            return (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                    <h3 className="text-lg font-black text-slate-800 dark:text-slate-200">
                        Sin compras
                    </h3>
                    <p className="max-w-xs text-sm font-bold text-slate-400">
                        No hay compras en el periodo con los filtros aplicados.
                    </p>
                </div>
            );
        }

        return (
            <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/50">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead>
                            <tr className="bg-slate-50/50 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:bg-slate-800/30 dark:text-slate-400">
                                <th className="px-6 py-4">Orden</th>
                                <th className="px-6 py-4">Fecha</th>
                                <th className="px-6 py-4">Proveedor</th>
                                <th className="px-6 py-4">Registró</th>
                                <th className="px-6 py-4 text-right">
                                    Subtotal
                                </th>
                                <th className="px-6 py-4 text-right">IGV</th>
                                <th className="px-6 py-4 text-right">Total</th>
                                <th className="px-6 py-4 text-center">
                                    Estado
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                            {operations.map((operation) => (
                                <tr
                                    key={operation.id}
                                    onClick={() =>
                                        onSelectOperation?.(operation)
                                    }
                                    className={
                                        onSelectOperation
                                            ? "cursor-pointer transition-colors hover:bg-slate-50/50 dark:hover:bg-slate-800/30"
                                            : ""
                                    }
                                >
                                    <td className="px-6 py-4 font-mono text-[11px] font-black text-indigo-600 dark:text-indigo-400">
                                        #{operation.order}
                                    </td>
                                    <td className="px-6 py-4 font-bold text-slate-700 dark:text-slate-200">
                                        {new Date(
                                            operation.operationDate,
                                        ).toLocaleString("es-PE", {
                                            day: "2-digit",
                                            month: "short",
                                            year: "numeric",
                                            hour: "2-digit",
                                            minute: "2-digit",
                                        })}
                                    </td>
                                    <td className="px-6 py-4 text-slate-600 dark:text-slate-300">
                                        {operation.person?.name ||
                                            "Sin proveedor"}
                                    </td>
                                    <td className="px-6 py-4 text-slate-500">
                                        {operation.user?.fullName || "—"}
                                    </td>
                                    <td className="px-6 py-4 text-right font-medium text-slate-600 dark:text-slate-300">
                                        {currencyFormatter.format(
                                            operation.subtotal,
                                        )}
                                    </td>
                                    <td className="px-6 py-4 text-right text-slate-500">
                                        {currencyFormatter.format(
                                            operation.igvAmount,
                                        )}
                                    </td>
                                    <td className="px-6 py-4 text-right font-black text-slate-800 dark:text-slate-100">
                                        {currencyFormatter.format(
                                            operation.total,
                                        )}
                                    </td>
                                    <td className="px-6 py-4 text-center">
                                        <span
                                            className={`inline-flex rounded-full px-3 py-1 text-[10px] font-black uppercase ${
                                                operation.status === "CANCELLED"
                                                    ? "bg-rose-50 text-rose-600 dark:bg-rose-900/20 dark:text-rose-400"
                                                    : "bg-emerald-50 text-emerald-600 dark:bg-emerald-900/20 dark:text-emerald-400"
                                            }`}
                                        >
                                            {operation.status === "CANCELLED"
                                                ? "Anulado"
                                                : "Completado"}
                                        </span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        );
    }

    if (!products.length) {
        return (
            <div className="flex flex-col items-center justify-center py-20 text-center">
                <h3 className="text-lg font-black text-slate-800 dark:text-slate-200">
                    Sin productos
                </h3>
                <p className="max-w-xs text-sm font-bold text-slate-400">
                    No hay líneas de compra en el periodo seleccionado.
                </p>
            </div>
        );
    }

    return (
        <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/50">
            <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                    <thead>
                        <tr className="bg-slate-50/50 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:bg-slate-800/30 dark:text-slate-400">
                            <th className="px-6 py-4">Código</th>
                            <th className="px-6 py-4">Producto</th>
                            <th className="px-6 py-4">Tipo</th>
                            <th className="px-6 py-4 text-right">Cantidad</th>
                            <th className="px-6 py-4 text-right">
                                Precio prom.
                            </th>
                            <th className="px-6 py-4 text-right">Total</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                        {products.map((item) => (
                            <tr key={item.id}>
                                <td className="px-6 py-4 font-mono text-xs font-bold text-slate-500">
                                    {item.code}
                                </td>
                                <td className="px-6 py-4 font-bold text-slate-800 dark:text-slate-100">
                                    {item.name}
                                </td>
                                <td className="px-6 py-4 text-slate-500">
                                    {getProductTypeLabel(item.productType)}
                                </td>
                                <td className="px-6 py-4 text-right font-black text-emerald-600 dark:text-emerald-400">
                                    {formatQuantityUpToFourDecimals(
                                        item.totalQuantity,
                                    )}
                                </td>
                                <td className="px-6 py-4 text-right text-slate-600 dark:text-slate-300">
                                    {currencyFormatter.format(
                                        item.avgUnitPrice,
                                    )}
                                </td>
                                <td className="px-6 py-4 text-right font-black text-slate-800 dark:text-slate-100">
                                    {currencyFormatter.format(item.totalAmount)}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default ReportPurchaseList;