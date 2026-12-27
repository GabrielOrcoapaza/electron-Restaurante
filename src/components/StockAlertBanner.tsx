import React, { useState } from "react";
import { useQuery } from "@apollo/client";
import { GET_MENU_STOCK_ALERTS } from "../graphql/queries";
import { formatProductStockQty } from "../utils/productStockDisplay";

type StockAlert = { id: string; name: string; currentStock: number };

const VISIBLE = 5;
const storageKey = (branchId: string) => `stockAlertsDismissed:${branchId}`;

function readDismissed(branchId: string): string[] {
    try {
        const ids = JSON.parse(localStorage.getItem(storageKey(branchId)) ?? "[]");
        return Array.isArray(ids) ? ids : [];
    } catch {
        return [];
    }
}

type StockAlertBannerProps = {
    branchId: string;
    /** Permite ocultarlo: vuelve a salir cuando otro producto baja o uno se agota. */
    dismissible?: boolean;
    /** Cambia para volver a consultar (por ejemplo, tras editar un producto). */
    refreshKey?: number;
};

/** Platos y bebidas con control de stock que están agotados o por agotarse. */
const StockAlertBanner: React.FC<StockAlertBannerProps> = ({
    branchId,
    dismissible = false,
    refreshKey = 0,
}) => {
    const [dismissed, setDismissed] = useState(() => readDismissed(branchId));
    const [expanded, setExpanded] = useState(false);
    const { data, refetch } = useQuery(GET_MENU_STOCK_ALERTS, {
        variables: { branchId },
        fetchPolicy: "network-only",
        pollInterval: 5 * 60 * 1000,
    });

    React.useEffect(() => {
        if (refreshKey > 0) void refetch();
    }, [refreshKey, refetch]);

    const alerts: StockAlert[] = data?.menuStockAlerts ?? [];
    // La clave distingue "queda poco" de "agotado": al agotarse vuelve a avisar.
    const keyOf = (a: StockAlert) => `${a.id}:${a.currentStock <= 0 ? "out" : "low"}`;
    if (!alerts.length) return null;
    if (dismissible && alerts.every((a) => dismissed.includes(keyOf(a)))) return null;

    const out = alerts.filter((a) => a.currentStock <= 0).length;
    const low = alerts.length - out;
    const title = [
        out > 0 && `${out} ${out === 1 ? "producto agotado" : "productos agotados"}`,
        low > 0 && `${low} con pocas unidades`,
    ]
        .filter(Boolean)
        .join(" y ");
    // Primero lo que aún se puede reponer a tiempo
    const ordered = [
        ...alerts.filter((a) => a.currentStock > 0),
        ...alerts.filter((a) => a.currentStock <= 0),
    ];
    const visible = expanded ? ordered : ordered.slice(0, VISIBLE);

    const dismiss = () => {
        const ids = alerts.map(keyOf);
        localStorage.setItem(storageKey(branchId), JSON.stringify(ids));
        setDismissed(ids);
    };

    return (
        <div
            role="status"
            className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
        >
            <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-bold">{title}</p>
                {dismissible && (
                    <button
                        type="button"
                        onClick={dismiss}
                        className="shrink-0 text-xs font-semibold underline underline-offset-2"
                    >
                        Ocultar
                    </button>
                )}
            </div>
            <div className="mt-2 flex max-h-32 flex-wrap items-center gap-1.5 overflow-y-auto text-xs">
                {visible.map((a) => (
                    <span
                        key={a.id}
                        className={`rounded-md px-2 py-1 font-semibold ${
                            a.currentStock <= 0
                                ? "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
                                : "bg-amber-100 dark:bg-amber-900/50"
                        }`}
                    >
                        {a.name.trim()}:{" "}
                        {a.currentStock <= 0
                            ? "agotado"
                            : `${a.currentStock === 1 ? "queda" : "quedan"} ${formatProductStockQty(a.currentStock)}`}
                    </span>
                ))}
                {alerts.length > VISIBLE && (
                    <button
                        type="button"
                        onClick={() => setExpanded((v) => !v)}
                        className="px-1 font-semibold underline underline-offset-2"
                    >
                        {expanded ? "Ver menos" : `Ver ${alerts.length - VISIBLE} más`}
                    </button>
                )}
            </div>
        </div>
    );
};

export default StockAlertBanner;
