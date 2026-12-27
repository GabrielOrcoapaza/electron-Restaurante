import React from "react";
import { useQuery } from "@apollo/client";
import { GET_DISH_STOCK_HISTORY } from "../../graphql/queries";
import { formatProductStockQty } from "../../utils/productStockDisplay";

type StockLog = {
    id: string;
    date: string;
    changeType: string;
    description: string;
    previousStock: number;
    newStock: number;
    order: string | null;
    userName: string;
};

const PAGE = 50;

const StockHistoryModal: React.FC<{
    productId: string;
    productName: string;
    onClose: () => void;
}> = ({ productId, productName, onClose }) => {
    const { data, loading, error, fetchMore } = useQuery(GET_DISH_STOCK_HISTORY, {
        variables: { productId, limit: PAGE, offset: 0 },
        fetchPolicy: "network-only",
        notifyOnNetworkStatusChange: true,
    });
    const items: StockLog[] = data?.dishStockHistory?.items ?? [];
    const total: number = data?.dishStockHistory?.totalCount ?? 0;

    const loadMore = () =>
        fetchMore({
            variables: { offset: items.length },
            updateQuery: (prev, { fetchMoreResult }) => {
                if (!fetchMoreResult) return prev;
                const known = new Set(
                    prev.dishStockHistory.items.map((i: StockLog) => i.id),
                );
                return {
                    dishStockHistory: {
                        ...fetchMoreResult.dishStockHistory,
                        items: [
                            ...prev.dishStockHistory.items,
                            ...fetchMoreResult.dishStockHistory.items.filter(
                                (i: StockLog) => !known.has(i.id),
                            ),
                        ],
                    },
                };
            },
        });

    return (
        <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-slate-950/60 p-4">
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="stock-history-title"
                className="flex max-h-full w-full max-w-3xl flex-col rounded-2xl bg-white shadow-2xl dark:bg-slate-900"
            >
                <div className="flex items-start justify-between gap-4 border-b border-slate-200 p-5 dark:border-slate-700">
                    <div>
                        <h3
                            id="stock-history-title"
                            className="text-lg font-bold text-slate-900 dark:text-slate-100"
                        >
                            Historial de stock
                        </h3>
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                            {productName}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                        Cerrar
                    </button>
                </div>

                <div className="min-h-0 flex-1 overflow-auto">
                    {error ? (
                        <p className="p-6 text-sm text-rose-700 dark:text-rose-300">
                            No se pudo cargar el historial: {error.message}
                        </p>
                    ) : !items.length ? (
                        <p className="p-6 text-sm text-slate-500 dark:text-slate-400">
                            {loading
                                ? "Cargando..."
                                : "Todavía no hay cambios registrados. Se guardan desde que se instaló esta función."}
                        </p>
                    ) : (
                        <table className="w-full text-left text-sm text-slate-700 dark:text-slate-200">
                            <thead className="sticky top-0 bg-white text-xs text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                                <tr>
                                    <th className="px-5 py-3 font-semibold">Fecha</th>
                                    <th className="px-3 py-3 font-semibold">Qué pasó</th>
                                    <th className="px-3 py-3 text-right font-semibold">Antes</th>
                                    <th className="px-3 py-3 text-right font-semibold">Cambio</th>
                                    <th className="px-3 py-3 text-right font-semibold">Después</th>
                                    <th className="px-5 py-3 font-semibold">Usuario</th>
                                </tr>
                            </thead>
                            <tbody>
                                {items.map((i) => {
                                    const diff = i.newStock - i.previousStock;
                                    const isControl = i.changeType.startsWith("CONTROL");
                                    return (
                                        <tr
                                            key={i.id}
                                            className="border-t border-slate-100 dark:border-slate-800"
                                        >
                                            <td className="whitespace-nowrap px-5 py-2.5">
                                                {new Date(i.date).toLocaleString("es-PE", {
                                                    dateStyle: "short",
                                                    timeStyle: "short",
                                                })}
                                            </td>
                                            <td className="px-3 py-2.5 font-semibold">
                                                {i.description}
                                                {i.order ? ` (orden ${i.order})` : ""}
                                            </td>
                                            <td className="px-3 py-2.5 text-right tabular-nums">
                                                {formatProductStockQty(i.previousStock)}
                                            </td>
                                            <td
                                                className={`px-3 py-2.5 text-right font-semibold tabular-nums ${
                                                    diff > 0
                                                        ? "text-emerald-700 dark:text-emerald-400"
                                                        : diff < 0
                                                          ? "text-rose-700 dark:text-rose-400"
                                                          : ""
                                                }`}
                                            >
                                                {isControl
                                                    ? "—"
                                                    : `${diff > 0 ? "+" : diff < 0 ? "−" : ""}${formatProductStockQty(Math.abs(diff))}`}
                                            </td>
                                            <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                                                {formatProductStockQty(i.newStock)}
                                            </td>
                                            <td className="px-5 py-2.5">{i.userName || "—"}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                </div>

                {items.length > 0 && (
                    <div className="flex items-center justify-between gap-3 border-t border-slate-200 p-4 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                        <span>
                            {items.length} de {total} cambios
                        </span>
                        {items.length < total && (
                            <button
                                type="button"
                                onClick={() => void loadMore()}
                                disabled={loading}
                                className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                                {loading ? "Cargando..." : "Ver más"}
                            </button>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

export default StockHistoryModal;
