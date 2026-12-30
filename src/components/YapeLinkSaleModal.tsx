import React, { useState } from "react";
import { useMutation, useQuery } from "@apollo/client";
import { LINK_YAPE_RECEIPT } from "../graphql/mutations";
import { GET_YAPE_LINKABLE_PAYMENTS } from "../graphql/queries";
import { useToast } from "../context/ToastContext";
import {
    formatSoles,
    formatYapeTime,
    type YapeLinkablePayment,
    type YapeReceipt,
} from "../utils/yape";

type YapeLinkSaleModalProps = {
    receipt: YapeReceipt;
    onLinked: () => void;
    onClose: () => void;
};

/** Para el yapeo que llegó después de cobrar: elige a qué venta ya cobrada con Yape pertenece. */
const YapeLinkSaleModal: React.FC<YapeLinkSaleModalProps> = ({ receipt, onLinked, onClose }) => {
    const { showToast } = useToast();
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const { data, loading, error, refetch } = useQuery<{
        yapeLinkablePayments: YapeLinkablePayment[];
    }>(GET_YAPE_LINKABLE_PAYMENTS, {
        variables: { receiptId: receipt.id },
        fetchPolicy: "network-only",
    });
    const [linkReceipt, { loading: saving }] = useMutation(LINK_YAPE_RECEIPT);
    const payments = data?.yapeLinkablePayments ?? [];

    const confirm = async () => {
        if (!selectedId) return;
        try {
            const { data: result } = await linkReceipt({
                variables: { receiptId: receipt.id, paymentId: selectedId },
            });
            const linked = result?.linkYapeReceipt;
            showToast(
                linked?.message || "No se pudo vincular",
                linked?.success ? "success" : "error",
            );
            onLinked();
            if (linked?.success) {
                onClose();
            } else {
                setSelectedId(null);
                await refetch();
            }
        } catch {
            showToast("No se pudo vincular. Revise la conexión e intente otra vez.", "error");
        }
    };

    return (
        <div className="fixed inset-0 z-[11000] flex items-center justify-center bg-slate-900/40 p-4">
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="yape-link-title"
                className="flex max-h-[85vh] w-full max-w-md flex-col rounded-2xl bg-white shadow-2xl dark:bg-slate-900"
            >
                <div className="border-b border-slate-200 p-5 dark:border-slate-700">
                    <h3
                        id="yape-link-title"
                        className="text-lg font-bold text-slate-900 dark:text-white"
                    >
                        ¿De qué venta es este yapeo?
                    </h3>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                        {formatSoles(receipt.amount)} de {receipt.payerName || "sin nombre"},{" "}
                        {formatYapeTime(receipt.receivedAt)}
                        {receipt.securityCode && ` · cód. ${receipt.securityCode}`}
                    </p>
                </div>
                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-5">
                    {loading ? (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                            Buscando ventas...
                        </p>
                    ) : error ? (
                        <p className="text-sm text-rose-700 dark:text-rose-300">
                            No se pudieron cargar las ventas. Cierre esta ventana e intente otra vez.
                        </p>
                    ) : !payments.length ? (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                            No hay ventas cobradas con Yape, por ese monto o menos, que estén sin
                            yapeo.
                        </p>
                    ) : (
                        payments.map((p) => {
                            const selected = p.id === selectedId;
                            return (
                                <button
                                    key={p.id}
                                    type="button"
                                    aria-pressed={selected}
                                    disabled={saving}
                                    onClick={() => setSelectedId(p.id)}
                                    className={`flex min-h-12 w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-slate-900 transition-colors disabled:opacity-50 dark:text-slate-100 ${
                                        selected
                                            ? "border-violet-600 bg-violet-50 dark:border-violet-400 dark:bg-violet-950/40"
                                            : "border-slate-300 hover:border-violet-500 dark:border-slate-600"
                                    }`}
                                >
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-bold">
                                            {p.place}
                                            {p.order && ` · pedido ${p.order}`}
                                        </span>
                                        <span className="block text-xs text-slate-600 dark:text-slate-300">
                                            Cobrado {formatYapeTime(p.paidAt)}
                                            {p.document && ` · ${p.document}`}
                                        </span>
                                    </span>
                                    <span className="shrink-0 text-right text-sm font-extrabold">
                                        {formatSoles(p.amount)}
                                        {Math.abs(p.amount - receipt.amount) < 0.01 && (
                                            <span className="block text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                                mismo monto
                                            </span>
                                        )}
                                    </span>
                                </button>
                            );
                        })
                    )}
                </div>
                <div className="flex gap-3 border-t border-slate-200 p-5 dark:border-slate-700">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={saving}
                        className="min-h-11 flex-1 rounded-xl border border-slate-300 text-sm font-bold text-slate-700 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200"
                    >
                        Cancelar
                    </button>
                    <button
                        type="button"
                        onClick={() => void confirm()}
                        disabled={!selectedId || saving}
                        className="min-h-11 flex-1 rounded-xl bg-violet-700 text-sm font-bold text-white hover:bg-violet-800 disabled:opacity-50"
                    >
                        {saving ? "Vinculando..." : "Vincular"}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default YapeLinkSaleModal;
