import React, { useState } from "react";
import { useYapeInbox } from "../hooks/useYapeInbox";
import {
    formatSoles,
    formatYapeTime,
    suggestReceipts,
    type YapeReceipt,
} from "../utils/yape";

const VISIBLE = 3;

type YapeReceiptPickerProps = {
    amount: number;
    selectedId?: string | null;
    /** Yapeos ya elegidos en otras filas del mismo cobro. */
    takenIds?: string[];
    disabled?: boolean;
    onPick: (receipt: YapeReceipt | null) => void;
};

const Detail: React.FC<{ receipt: YapeReceipt }> = ({ receipt }) => (
    <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-sm font-bold">
            {receipt.payerName || "Sin nombre"}
        </span>
        <span className="block text-xs">
            {formatYapeTime(receipt.receivedAt)}
            {receipt.securityCode && ` · cód. ${receipt.securityCode}`}
            {receipt.released && " · de una venta anulada"}
        </span>
    </span>
);

/** Sugiere los yapeos recibidos para respaldar un pago. Es opcional: sin elegir, el cobro sigue igual. */
const YapeReceiptPicker: React.FC<YapeReceiptPickerProps> = ({
    amount,
    selectedId,
    takenIds = [],
    disabled = false,
    onPick,
}) => {
    const { devices, receipts } = useYapeInbox();
    const [expanded, setExpanded] = useState(false);
    const selected = receipts.find((r) => r.id === selectedId);

    if (selected) {
        const extra = selected.amount - amount;
        return (
            <div className="mt-2 flex items-center gap-2 rounded-md border border-emerald-400 bg-emerald-50 px-2 py-1.5 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-100">
                <Detail receipt={selected} />
                <span className="shrink-0 text-right text-sm font-extrabold">
                    {formatSoles(selected.amount)}
                    {extra > 0.005 && (
                        <span className="block text-xs font-semibold">
                            yapeó {formatSoles(extra)} de más
                        </span>
                    )}
                </span>
                <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onPick(null)}
                    className="min-h-9 shrink-0 px-2 text-xs font-semibold underline underline-offset-2 disabled:opacity-50"
                >
                    Cambiar
                </button>
            </div>
        );
    }

    if (!devices.length) return null;
    const options = suggestReceipts(receipts, amount, takenIds);
    if (!options.length) {
        return (
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                No hay yapeos por usar. Verifique el pago como siempre.
            </p>
        );
    }

    return (
        <div className="mt-2 space-y-1">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                ¿Cuál es el yapeo del cliente?
            </p>
            <div className="max-h-48 space-y-1 overflow-y-auto">
                {(expanded ? options : options.slice(0, VISIBLE)).map((r) => (
                    <button
                        key={r.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => onPick(r)}
                        className="flex min-h-11 w-full items-center gap-2 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-slate-900 transition-colors hover:border-violet-500 hover:bg-violet-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-violet-950/40"
                    >
                        <Detail receipt={r} />
                        <span className="shrink-0 text-right text-sm font-extrabold">
                            {formatSoles(r.amount)}
                            {Math.abs(r.amount - amount) < 0.01 && (
                                <span className="block text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                    mismo monto
                                </span>
                            )}
                        </span>
                    </button>
                ))}
            </div>
            {options.length > VISIBLE && (
                <button
                    type="button"
                    onClick={() => setExpanded((v) => !v)}
                    className="min-h-8 text-xs font-semibold text-slate-700 underline underline-offset-2 dark:text-slate-200"
                >
                    {expanded ? "Ver menos" : `Ver ${options.length - VISIBLE} más`}
                </button>
            )}
        </div>
    );
};

export default YapeReceiptPicker;
