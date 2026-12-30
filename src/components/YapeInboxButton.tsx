import React, { useEffect, useRef, useState } from "react";
import { useMutation } from "@apollo/client";
import {
    DISMISS_YAPE_RECEIPT,
    UNLINK_YAPE_DEVICE,
} from "../graphql/mutations";
import { useUserPermissions } from "../hooks/useUserPermissions";
import { useYapeInbox } from "../hooks/useYapeInbox";
import { useToast } from "../context/ToastContext";
import { playReservationChime } from "../utils/reservationChime";
import ConfirmModal from "./ConfirmModal";
import YapeLinkSaleModal from "./YapeLinkSaleModal";
import {
    formatAgo,
    formatSoles,
    formatYapeTime,
    isDeviceSilent,
    type YapeDevice,
    type YapeReceipt,
} from "../utils/yape";

/** Botón del encabezado con los yapeos recibidos. No aparece si la sucursal no vinculó un celular. */
const YapeInboxButton: React.FC = () => {
    const { devices, receipts, refetch } = useYapeInbox();
    const { hasPermission } = useUserPermissions();
    const { showToast } = useToast();
    const [open, setOpen] = useState(false);
    const [deviceToUnlink, setDeviceToUnlink] = useState<YapeDevice | null>(null);
    const [receiptToLink, setReceiptToLink] = useState<YapeReceipt | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const knownIdsRef = useRef<Set<string> | null>(null);
    const [dismissReceipt] = useMutation(DISMISS_YAPE_RECEIPT);
    const [unlinkDevice] = useMutation(UNLINK_YAPE_DEVICE);

    // Avisa solo de los que llegan con la app abierta, no de los que ya estaban al entrar.
    useEffect(() => {
        if (!devices.length) return;
        const known = knownIdsRef.current;
        knownIdsRef.current = new Set(receipts.map((r) => r.id));
        if (!known) return;
        const fresh = receipts.filter(
            (r) => r.status === "AVAILABLE" && !r.released && !known.has(r.id),
        );
        if (!fresh.length) return;
        playReservationChime();
        fresh.forEach((r) =>
            showToast(
                `Yape recibido: ${formatSoles(r.amount)} de ${r.payerName || "sin nombre"}${
                    r.securityCode ? ` (cód. ${r.securityCode})` : ""
                }`,
                "success",
                false,
                10000,
            ),
        );
    }, [devices.length, receipts, showToast]);

    useEffect(() => {
        if (!open) return;
        const close = (event: MouseEvent) => {
            if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
        };
        document.addEventListener("mousedown", close);
        return () => document.removeEventListener("mousedown", close);
    }, [open]);

    if (!devices.length) return null;

    const available = receipts.filter((r) => r.status === "AVAILABLE");
    const others = receipts.filter((r) => r.status !== "AVAILABLE");
    const silent = devices.every((d) => isDeviceSilent(d));

    const setDismissed = async (receipt: YapeReceipt, dismissed: boolean) => {
        try {
            const { data } = await dismissReceipt({
                variables: { receiptId: receipt.id, dismissed },
            });
            if (!data?.dismissYapeReceipt?.success) {
                showToast(data?.dismissYapeReceipt?.message || "No se pudo guardar", "error");
            }
            await refetch();
        } catch {
            showToast("No se pudo guardar. Revise la conexión e intente otra vez.", "error");
        }
    };

    const confirmUnlink = async () => {
        if (!deviceToUnlink) return;
        try {
            const { data } = await unlinkDevice({
                variables: { deviceId: deviceToUnlink.id },
            });
            showToast(
                data?.unlinkYapeDevice?.message || "No se pudo desvincular",
                data?.unlinkYapeDevice?.success ? "success" : "error",
            );
            await refetch();
        } catch {
            showToast("No se pudo desvincular. Revise la conexión e intente otra vez.", "error");
        } finally {
            setDeviceToUnlink(null);
        }
    };

    const row = (r: YapeReceipt) => (
        <li key={r.id} className="flex items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {r.payerName || "Sin nombre"}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                    {formatYapeTime(r.receivedAt)}
                    {r.securityCode && ` · cód. ${r.securityCode}`}
                    {r.status === "USED" && (r.order ? ` · pedido ${r.order}` : " · usado")}
                    {r.released && " · de una venta anulada"}
                </p>
            </div>
            <span className="shrink-0 text-sm font-extrabold text-slate-900 dark:text-white">
                {formatSoles(r.amount)}
            </span>
            {r.status === "AVAILABLE" && (
                <button
                    type="button"
                    onClick={() => setReceiptToLink(r)}
                    title="Vincularlo a una venta que ya se cobró con Yape"
                    className="min-h-9 shrink-0 px-1 text-xs font-semibold text-violet-700 underline underline-offset-2 dark:text-violet-300"
                >
                    Ya cobrado
                </button>
            )}
            {r.status !== "USED" && (
                <button
                    type="button"
                    onClick={() => void setDismissed(r, r.status === "AVAILABLE")}
                    title={
                        r.status === "AVAILABLE"
                            ? "Quitar de la lista: no es un pago del local"
                            : "Volver a la lista por usar"
                    }
                    className="min-h-9 shrink-0 px-1 text-xs font-semibold text-slate-700 underline underline-offset-2 dark:text-slate-200"
                >
                    {r.status === "AVAILABLE" ? "Descartar" : "Recuperar"}
                </button>
            )}
        </li>
    );

    return (
        <div ref={containerRef} className="relative shrink-0">
            <button
                type="button"
                aria-label={`Yapeos recibidos: ${available.length} por usar`}
                aria-expanded={open}
                onClick={() => setOpen((v) => !v)}
                className="relative flex h-12 items-center justify-center rounded-xl bg-slate-50 px-3 text-sm font-extrabold text-violet-700 transition-colors duration-200 hover:bg-slate-100 dark:bg-slate-800 dark:text-violet-300 dark:hover:bg-slate-700"
            >
                Yape
                {available.length > 0 && (
                    <span className="ml-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-violet-700 px-1 text-xs font-bold text-white">
                        {available.length > 99 ? "99+" : available.length}
                    </span>
                )}
                {silent && (
                    <span
                        className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-amber-500"
                        title="El celular no reporta hace rato"
                    />
                )}
            </button>

            {open && (
                <div className="absolute right-0 top-[110%] z-[1200] max-h-[70vh] w-[28rem] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Yapeos por usar
                    </h3>
                    {available.length ? (
                        <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                            {available.map(row)}
                        </ul>
                    ) : (
                        <p className="py-2 text-sm text-slate-600 dark:text-slate-300">
                            No hay yapeos por usar en las últimas 24 horas.
                        </p>
                    )}
                    {others.length > 0 && (
                        <details className="mt-2">
                            <summary className="min-h-9 cursor-pointer py-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                                Usados y descartados ({others.length})
                            </summary>
                            <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                                {others.map(row)}
                            </ul>
                        </details>
                    )}
                    <div className="mt-3 space-y-2 border-t border-slate-200 pt-3 dark:border-slate-700">
                        {devices.map((d) => (
                            <div key={d.id} className="flex items-center gap-3">
                                <div className="min-w-0 flex-1 text-xs text-slate-600 dark:text-slate-300">
                                    <p className="truncate font-semibold text-slate-900 dark:text-white">
                                        {d.holderName}
                                        {d.holderPhoneEnd && ` · termina en ${d.holderPhoneEnd}`}
                                    </p>
                                    <p
                                        className={
                                            isDeviceSilent(d)
                                                ? "font-semibold text-amber-800 dark:text-amber-300"
                                                : ""
                                        }
                                    >
                                        {d.name}: última señal {formatAgo(d.lastSeenAt)}
                                        {isDeviceSilent(d) &&
                                            ". Revise que esté encendido y con internet."}
                                    </p>
                                </div>
                                {hasPermission("config.manage") && (
                                    <button
                                        type="button"
                                        onClick={() => setDeviceToUnlink(d)}
                                        className="min-h-9 shrink-0 px-1 text-xs font-semibold text-rose-700 underline underline-offset-2 dark:text-rose-300"
                                    >
                                        Desvincular
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            )}
            {receiptToLink && (
                <YapeLinkSaleModal
                    receipt={receiptToLink}
                    onLinked={() => void refetch().catch(() => undefined)}
                    onClose={() => setReceiptToLink(null)}
                />
            )}
            <ConfirmModal
                isOpen={!!deviceToUnlink}
                title="¿Desvincular este celular?"
                message={`${deviceToUnlink?.name ?? ""} (${deviceToUnlink?.holderName ?? ""}) dejará de avisar los yapeos. Para volver a usarlo habrá que vincularlo desde SumApp.`}
                confirmLabel="Desvincular"
                variant="danger"
                onConfirm={() => void confirmUnlink()}
                onClose={() => setDeviceToUnlink(null)}
            />
        </div>
    );
};

export default YapeInboxButton;
