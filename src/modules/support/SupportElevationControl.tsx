import React, { useEffect, useState } from "react";
import { useMutation, useQuery } from "@apollo/client";
import {
    END_SUPPORT_ELEVATION,
    ELEVATE_SUPPORT_PERMISSIONS,
} from "../../graphql/mutations";
import { GET_SUPPORT_PERMISSIONS } from "../../graphql/queries";
import { useAuth } from "../../hooks/useAuth";
import { useToast } from "../../context/ToastContext";

const formatTime = (iso: string) =>
    new Date(iso).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
    });

// Motivos usuales para el autocomplete (se puede escribir otro).
const COMMON_REASONS = [
    "Revisión de cierre de caja",
    "Corrección de documento emitido",
    "Ajuste de inventario",
    "Revisión de reporte de ventas",
    "Corrección de pago o método de pago",
    "Configuración de impresora",
    "Atención de incidencia del cliente",
    "Carga o migración de datos",
];

/**
 * Control de escritura para cuentas de soporte.
 * Sin elevación la cuenta es de solo lectura; con elevación (motivo + ticket)
 * el backend acepta mutaciones durante el tiempo indicado.
 */
const SupportElevationControl: React.FC = () => {
    const { user } = useAuth();
    const { showToast } = useToast();

    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState("");
    const [ticket, setTicket] = useState("");
    const [minutes, setMinutes] = useState(30);
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 30000);
        return () => window.clearInterval(timer);
    }, []);

    const { data } = useQuery(GET_SUPPORT_PERMISSIONS, {
        skip: !user?.isSupport,
        fetchPolicy: "cache-first",
    });

    const refetchQueries = [{ query: GET_SUPPORT_PERMISSIONS }];

    const [elevate, { loading: elevating }] = useMutation(
        ELEVATE_SUPPORT_PERMISSIONS,
        { refetchQueries },
    );
    const [endElevation, { loading: ending }] = useMutation(
        END_SUPPORT_ELEVATION,
        { refetchQueries },
    );

    if (!user?.isSupport) return null;

    const expiresAt: string | null =
        data?.currentUser?.supportElevationExpiresAt ?? null;
    const savedTicket: string =
        data?.currentUser?.supportElevationTicket ?? "";
    const active =
        !!expiresAt && new Date(expiresAt).getTime() > now;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            const { data: result } = await elevate({
                variables: {
                    reason: reason.trim(),
                    ticket: ticket.trim() || undefined,
                    minutes,
                },
            });
            const res = result?.elevateSupportPermissions;
            if (!res?.success) {
                showToast(
                    res?.message || "No se pudo habilitar la escritura",
                    "error",
                );
                return;
            }
            showToast(res.message || "Escritura habilitada", "success");
            setOpen(false);
            setReason("");
            setTicket("");
        } catch (err: any) {
            showToast(
                err?.graphQLErrors?.[0]?.message ||
                    err?.message ||
                    "Error al habilitar escritura",
                "error",
            );
        }
    };

    const handleEnd = async () => {
        try {
            const { data: result } = await endElevation();
            const res = result?.endSupportElevation;
            if (!res?.success) {
                showToast(
                    res?.message || "No se pudo finalizar la escritura",
                    "error",
                );
                return;
            }
            showToast(res.message || "Escritura finalizada", "success");
        } catch (err: any) {
            showToast(
                err?.graphQLErrors?.[0]?.message ||
                    err?.message ||
                    "Error al finalizar escritura",
                "error",
            );
        }
    };

    return (
        <>
            {active ? (
                <div className="hidden items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 md:flex dark:bg-emerald-900/30 dark:text-emerald-200">
                    <span>🔓 Escritura activa</span>
                    {savedTicket && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 dark:bg-emerald-900/60">
                            {savedTicket}
                        </span>
                    )}
                    <span className="font-normal opacity-80">
                        hasta {formatTime(expiresAt!)}
                    </span>
                    <button
                        type="button"
                        onClick={handleEnd}
                        disabled={ending}
                        className="ml-1 rounded-lg bg-emerald-600 px-2 py-1 text-white transition hover:bg-emerald-700 disabled:opacity-60"
                    >
                        Finalizar
                    </button>
                </div>
            ) : (
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    title="Habilitar escritura temporal (soporte)"
                    className="hidden items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-200 md:flex dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                    🔒 Habilitar escritura
                </button>
            )}

            {open && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                    <form
                        onSubmit={handleSubmit}
                        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900"
                    >
                        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                            Habilitar escritura de soporte
                        </h2>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Quedará registrado en la auditoría con tu usuario.
                        </p>

                        <label className="mt-4 mb-1 block text-xs font-semibold uppercase tracking-widest text-slate-500">
                            Motivo
                        </label>
                        <input
                            type="text"
                            list="support-elevation-reasons"
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            placeholder="¿Qué vas a revisar o modificar?"
                            autoFocus
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        />
                        <datalist id="support-elevation-reasons">
                            {COMMON_REASONS.map((commonReason) => (
                                <option key={commonReason} value={commonReason} />
                            ))}
                        </datalist>
                        <p className="mt-1 text-[10px] text-slate-400">
                            Elige un motivo usual o escribe el tuyo.
                        </p>

                        <label className="mt-4 mb-1 block text-xs font-semibold uppercase tracking-widest text-slate-500">
                            Ticket / referencia (opcional)
                        </label>
                        <input
                            type="text"
                            value={ticket}
                            onChange={(e) => setTicket(e.target.value)}
                            placeholder="Se genera automático (SUP-AAAAMMDD-XXXX)"
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        />

                        <label className="mt-4 mb-1 block text-xs font-semibold uppercase tracking-widest text-slate-500">
                            Duración
                        </label>
                        <select
                            value={minutes}
                            onChange={(e) =>
                                setMinutes(Number(e.target.value))
                            }
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        >
                            <option value={15}>15 minutos</option>
                            <option value={30}>30 minutos</option>
                            <option value={60}>60 minutos</option>
                            <option value={120}>120 minutos</option>
                        </select>

                        <div className="mt-6 flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                disabled={elevating}
                                className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-amber-700 disabled:cursor-wait disabled:opacity-60"
                            >
                                {elevating ? "Habilitando…" : "Habilitar"}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </>
    );
};

export default SupportElevationControl;
