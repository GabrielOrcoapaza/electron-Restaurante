import React, { useEffect, useMemo, useState } from "react";
import { useMutation } from "@apollo/client";
import type { Table } from "../../types/table";
import {
    CANCEL_TABLE_RESERVATION,
    CONFIRM_TABLE_RESERVATION,
    SEAT_TABLE_RESERVATION,
} from "../../graphql/mutations";

function toDatetimeLocalValue(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function datetimeLocalToIso(value: string): string {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return value;
    return d.toISOString();
}

function formatScheduledDisplay(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString("es-PE", {
        weekday: "short",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
    });
}

type ConfirmReservationModalProps = {
    table: Table;
    branchId: string;
    userId: string;
    onClose: () => void;
    onSuccess: () => void;
};

export const ConfirmReservationModal: React.FC<ConfirmReservationModalProps> = ({
    table,
    branchId,
    userId,
    onClose,
    onSuccess,
}) => {
    const defaultWhen = useMemo(() => {
        const d = new Date();
        d.setHours(19, 0, 0, 0);
        if (d.getTime() < Date.now()) {
            d.setDate(d.getDate() + 1);
        }
        return toDatetimeLocalValue(d);
    }, []);

    const [guestName, setGuestName] = useState("");
    const [guestPhone, setGuestPhone] = useState("");
    const [guestCount, setGuestCount] = useState(
        String(Math.max(1, table.capacity || 2)),
    );
    const [scheduledAt, setScheduledAt] = useState(defaultWhen);
    const [notes, setNotes] = useState("");
    const [depositAmount, setDepositAmount] = useState("");
    const [error, setError] = useState<string | null>(null);

    const [confirmReservation, { loading }] = useMutation(
        CONFIRM_TABLE_RESERVATION,
    );

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        const name = guestName.trim();
        if (!name) {
            setError("Indique el nombre del cliente");
            return;
        }
        const count = parseInt(guestCount, 10);
        if (!Number.isFinite(count) || count < 1) {
            setError("Cantidad de comensales inválida");
            return;
        }

        let deposit: string | null = null;
        const depRaw = depositAmount.trim().replace(",", ".");
        if (depRaw !== "") {
            const depNum = parseFloat(depRaw);
            if (!Number.isFinite(depNum) || depNum < 0) {
                setError("Monto de adelanto inválido");
                return;
            }
            deposit = String(depNum);
        }

        try {
            const res = await confirmReservation({
                variables: {
                    branchId,
                    tableId: table.id,
                    userId,
                    scheduledAt: datetimeLocalToIso(scheduledAt),
                    guestName: name,
                    guestPhone: guestPhone.trim() || null,
                    guestCount: count,
                    notes: notes.trim() || null,
                    depositAmount: deposit,
                },
            });
            const payload = res.data?.confirmTableReservation;
            if (!payload?.success) {
                setError(payload?.message || "No se pudo confirmar la reserva");
                return;
            }
            onSuccess();
        } catch (err: unknown) {
            setError(
                err instanceof Error ? err.message : "Error al confirmar reserva",
            );
        }
    };

    return (
        <div className="fixed inset-0 z-[10050] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
            <form
                onSubmit={handleSubmit}
                className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-950"
            >
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    Nueva reserva — {table.name}
                </h3>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    La mesa quedará en azul hasta que llegue el cliente o cancele.
                </p>

                <div className="mt-5 space-y-4">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                        Cliente *
                        <input
                            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
                            value={guestName}
                            onChange={(e) => setGuestName(e.target.value)}
                            autoFocus
                        />
                    </label>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                        Teléfono
                        <input
                            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
                            value={guestPhone}
                            onChange={(e) => setGuestPhone(e.target.value)}
                        />
                    </label>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                        Fecha y hora *
                        <input
                            type="datetime-local"
                            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
                            value={scheduledAt}
                            onChange={(e) => setScheduledAt(e.target.value)}
                        />
                    </label>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                        Comensales
                        <input
                            type="number"
                            min={1}
                            max={99}
                            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
                            value={guestCount}
                            onChange={(e) => setGuestCount(e.target.value)}
                        />
                    </label>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                        Adelanto (S/) — opcional
                        <input
                            type="text"
                            inputMode="decimal"
                            placeholder="Ej. 50.00"
                            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
                            value={depositAmount}
                            onChange={(e) => setDepositAmount(e.target.value)}
                        />
                    </label>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                        Notas
                        <textarea
                            rows={2}
                            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                        />
                    </label>
                </div>

                {error && (
                    <p className="mt-3 text-sm font-medium text-red-600 dark:text-red-400">
                        {error}
                    </p>
                )}

                <div className="mt-6 flex gap-3">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={loading}
                        className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                    >
                        Cerrar
                    </button>
                    <button
                        type="submit"
                        disabled={loading}
                        className="flex-1 rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                        {loading ? "Guardando…" : "Confirmar reserva"}
                    </button>
                </div>
            </form>
        </div>
    );
};

type ReservedTableModalProps = {
    table: Table;
    branchId: string;
    userId: string;
    onClose: () => void;
    onCancelled: () => void;
    onSeated: (operationId: string | number) => void;
};

export const ReservedTableModal: React.FC<ReservedTableModalProps> = ({
    table,
    branchId,
    userId,
    onClose,
    onCancelled,
    onSeated,
}) => {
    const res = table.activeReservation;
    const [cancelReason, setCancelReason] = useState("");
    const [error, setError] = useState<string | null>(null);

    const [cancelReservation, { loading: cancelling }] = useMutation(
        CANCEL_TABLE_RESERVATION,
    );
    const [seatReservation, { loading: seating }] = useMutation(
        SEAT_TABLE_RESERVATION,
    );

    useEffect(() => {
        setCancelReason("");
        setError(null);
    }, [table.id]);

    if (!res?.id) {
        return (
            <div className="fixed inset-0 z-[10050] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
                <div className="w-full max-w-sm rounded-2xl bg-white p-6 dark:bg-slate-950">
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        Mesa reservada. Actualice el plano si no ve los datos.
                    </p>
                    <button
                        type="button"
                        onClick={onClose}
                        className="mt-4 w-full rounded-xl bg-slate-100 py-2 text-sm font-semibold dark:bg-slate-800"
                    >
                        Cerrar
                    </button>
                </div>
            </div>
        );
    }

    const depositLabel =
        res.depositAmount != null && String(res.depositAmount) !== ""
            ? `S/ ${res.depositAmount}`
            : null;

    const handleCancel = async () => {
        setError(null);
        try {
            const result = await cancelReservation({
                variables: {
                    branchId,
                    reservationId: res.id,
                    userId,
                    reason: cancelReason.trim() || null,
                },
            });
            const payload = result.data?.cancelTableReservation;
            if (!payload?.success) {
                setError(payload?.message || "No se pudo cancelar");
                return;
            }
            onCancelled();
        } catch (err: unknown) {
            setError(
                err instanceof Error ? err.message : "Error al cancelar reserva",
            );
        }
    };

    const handleSeat = async () => {
        setError(null);
        try {
            const result = await seatReservation({
                variables: {
                    branchId,
                    reservationId: res.id,
                    userId,
                },
            });
            const payload = result.data?.seatTableReservation;
            if (!payload?.success) {
                setError(payload?.message || "No se pudo registrar llegada");
                return;
            }
            const opId = payload.operation?.id;
            if (opId == null) {
                setError("No se recibió la orden de la mesa");
                return;
            }
            onSeated(opId);
        } catch (err: unknown) {
            setError(
                err instanceof Error ? err.message : "Error al sentar cliente",
            );
        }
    };

    const busy = cancelling || seating;

    return (
        <div className="fixed inset-0 z-[10050] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-950">
                <h3 className="text-lg font-bold text-blue-800 dark:text-blue-200">
                    📅 Reserva — {table.name}
                </h3>

                <dl className="mt-4 space-y-2 text-sm text-slate-700 dark:text-slate-300">
                    <div>
                        <dt className="font-semibold">Cliente</dt>
                        <dd>{res.guestName}</dd>
                    </div>
                    {res.guestPhone && (
                        <div>
                            <dt className="font-semibold">Teléfono</dt>
                            <dd>{res.guestPhone}</dd>
                        </div>
                    )}
                    <div>
                        <dt className="font-semibold">Hora</dt>
                        <dd>{formatScheduledDisplay(res.scheduledAt)}</dd>
                    </div>
                    <div>
                        <dt className="font-semibold">Comensales</dt>
                        <dd>{res.guestCount}</dd>
                    </div>
                    {depositLabel && (
                        <div>
                            <dt className="font-semibold">Adelanto registrado</dt>
                            <dd>{depositLabel}</dd>
                        </div>
                    )}
                    {res.notes && (
                        <div>
                            <dt className="font-semibold">Notas</dt>
                            <dd className="italic">{res.notes}</dd>
                        </div>
                    )}
                </dl>

                <label className="mt-4 block text-sm font-medium text-slate-600 dark:text-slate-400">
                    Motivo cancelación (opcional)
                    <input
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                    />
                </label>

                {error && (
                    <p className="mt-3 text-sm font-medium text-red-600 dark:text-red-400">
                        {error}
                    </p>
                )}

                <div className="mt-6 space-y-2">
                    <button
                        type="button"
                        disabled={busy}
                        onClick={handleSeat}
                        className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                    >
                        {seating ? "Abriendo…" : "Cliente llegó — tomar orden"}
                    </button>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={handleCancel}
                        className="w-full rounded-xl border border-rose-200 bg-rose-50 py-3 text-sm font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                    >
                        {cancelling ? "Cancelando…" : "Cancelar reserva"}
                    </button>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onClose}
                        className="w-full rounded-xl py-2 text-sm text-slate-500"
                    >
                        Cerrar
                    </button>
                </div>
            </div>
        </div>
    );
};