import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@apollo/client";
import type {
    BranchReservation,
    Table,
    TableActiveReservation,
} from "../../types/table";
import {
    CANCEL_TABLE_RESERVATION,
    CANCEL_TABLE_RESERVATION_WITH_DEPOSIT,
    CONFIRM_TABLE_RESERVATION,
    CONFIRM_TABLE_RESERVATION_WITH_DEPOSIT,
    MARK_TABLE_RESERVATION_NO_SHOW,
    SEAT_TABLE_RESERVATION,
    UPDATE_TABLE_RESERVATION,
} from "../../graphql/mutations";
import { GET_TABLES_FOR_RESERVATION } from "../../graphql/queries";
import {
    canSeatReservation,
    formatScheduledDisplay,
} from "../../utils/tableReservations";

/** Métodos con que se puede recibir un adelanto (PAYMENT_METHODS del backend, sin crédito). */
const DEPOSIT_METHODS: { value: string; label: string }[] = [
    { value: "CASH", label: "Efectivo" },
    { value: "YAPE", label: "Yape" },
    { value: "PLIN", label: "Plin" },
    { value: "CARD", label: "Tarjeta" },
    { value: "TRANSFER", label: "Transferencia Bancaria" },
    { value: "OTROS", label: "Otros" },
];

function toDatetimeLocalValue(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function datetimeLocalToIso(value: string): string {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return value;
    return d.toISOString();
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
    const [depositMethod, setDepositMethod] = useState("");
    const [error, setError] = useState<string | null>(null);

    const [confirmReservation, { loading: confirming }] = useMutation(
        CONFIRM_TABLE_RESERVATION,
    );
    const [confirmWithDeposit, { loading: confirmingDeposit }] = useMutation(
        CONFIRM_TABLE_RESERVATION_WITH_DEPOSIT,
    );
    const loading = confirming || confirmingDeposit;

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
            const depNum = Number(depRaw);
            if (!Number.isFinite(depNum) || depNum < 0) {
                setError("Monto de adelanto inválido");
                return;
            }
            if (depNum > 0) {
                if (!depositMethod) {
                    setError("Indique cómo se recibió el adelanto");
                    return;
                }
                deposit = depNum.toFixed(2);
            }
        }

        try {
            const variables = {
                branchId,
                tableId: table.id,
                userId,
                scheduledAt: datetimeLocalToIso(scheduledAt),
                guestName: name,
                guestPhone: guestPhone.trim() || null,
                guestCount: count,
                notes: notes.trim() || null,
            };
            const res = deposit
                ? await confirmWithDeposit({
                      variables: {
                          ...variables,
                          depositAmount: deposit,
                          depositMethod,
                      },
                  })
                : await confirmReservation({ variables });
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
                    La mesa se bloquea (azul) 2 horas antes de la reserva.
                    Mientras tanto se puede seguir usando.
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
                    {depositAmount.trim() !== "" && (
                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                            Adelanto recibido en *
                            <select
                                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
                                value={depositMethod}
                                onChange={(e) =>
                                    setDepositMethod(e.target.value)
                                }
                            >
                                <option value="">Seleccione…</option>
                                {DEPOSIT_METHODS.map((m) => (
                                    <option key={m.value} value={m.value}>
                                        {m.label}
                                    </option>
                                ))}
                            </select>
                            <span className="mt-1 block text-xs font-normal text-slate-500 dark:text-slate-400">
                                Entra a caja al confirmar la reserva.
                            </span>
                        </label>
                    )}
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

const FIELD_LABEL =
    "block text-sm font-medium text-slate-700 dark:text-slate-300";
const FIELD_INPUT =
    "mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-900";

interface ReservationTableOption {
    id: string;
    name: string;
    capacity: number;
    status: string;
    isActive?: boolean;
    floor?: { id: string; name: string } | null;
}

type EditReservationModalProps = {
    reservation: TableActiveReservation;
    table: Table;
    branchId: string;
    onClose: () => void;
    onSaved: () => void;
};

const EditReservationModal: React.FC<EditReservationModalProps> = ({
    reservation,
    table,
    branchId,
    onClose,
    onSaved,
}) => {
    const initialWhen = toDatetimeLocalValue(new Date(reservation.scheduledAt));
    const [tableId, setTableId] = useState(String(table.id));
    const [scheduledAt, setScheduledAt] = useState(initialWhen);
    const [guestCount, setGuestCount] = useState(
        String(reservation.guestCount),
    );
    const [guestPhone, setGuestPhone] = useState(reservation.guestPhone ?? "");
    const [notes, setNotes] = useState(reservation.notes ?? "");
    const [error, setError] = useState<string | null>(null);

    const { data } = useQuery(GET_TABLES_FOR_RESERVATION, {
        variables: { branchId },
        fetchPolicy: "network-only",
    });
    const tables = ((data?.tablesByBranch ?? []) as ReservationTableOption[])
        .filter(
            (t) =>
                String(t.id) === String(table.id) ||
                (t.isActive !== false && t.status !== "MAINTENANCE"),
        );
    const [updateReservation, { loading }] = useMutation(
        UPDATE_TABLE_RESERVATION,
    );

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        const count = Number(guestCount);
        if (!Number.isInteger(count) || count < 1) {
            setError("Cantidad de comensales inválida");
            return;
        }
        if (!scheduledAt) {
            setError("Indique la fecha y hora");
            return;
        }
        try {
            const result = await updateReservation({
                variables: {
                    branchId,
                    reservationId: reservation.id,
                    // Solo lo que cambió: una reserva atrasada se puede editar sin tocar su hora.
                    ...(tableId !== String(table.id) && { tableId }),
                    ...(scheduledAt !== initialWhen && {
                        scheduledAt: datetimeLocalToIso(scheduledAt),
                    }),
                    guestCount: count,
                    guestPhone: guestPhone.trim(),
                    notes: notes.trim(),
                },
            });
            const payload = result.data?.updateTableReservation;
            if (!payload?.success) {
                setError(payload?.message || "No se pudo guardar la reserva");
                return;
            }
            onSaved();
        } catch (err: unknown) {
            setError(
                err instanceof Error ? err.message : "Error al guardar la reserva",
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
                    Editar reserva — {reservation.guestName}
                </h3>
                {Number(reservation.depositAmount) > 0 && (
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                        El adelanto de S/ {reservation.depositAmount} se
                        mantiene.
                    </p>
                )}

                <div className="mt-5 space-y-4">
                    <label className={FIELD_LABEL}>
                        Fecha y hora *
                        <input
                            type="datetime-local"
                            className={FIELD_INPUT}
                            value={scheduledAt}
                            onChange={(e) => setScheduledAt(e.target.value)}
                        />
                    </label>
                    <label className={FIELD_LABEL}>
                        Mesa *
                        <select
                            className={FIELD_INPUT}
                            value={tableId}
                            onChange={(e) => setTableId(e.target.value)}
                        >
                            {!tables.some(
                                (t) => String(t.id) === String(table.id),
                            ) && (
                                <option value={String(table.id)}>
                                    {table.name}
                                </option>
                            )}
                            {tables.map((t) => (
                                <option key={t.id} value={String(t.id)}>
                                    {t.name}
                                    {t.floor?.name && ` — ${t.floor.name}`} (
                                    {t.capacity} pers.)
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={FIELD_LABEL}>
                        Comensales
                        <input
                            type="number"
                            min={1}
                            max={99}
                            className={FIELD_INPUT}
                            value={guestCount}
                            onChange={(e) => setGuestCount(e.target.value)}
                        />
                    </label>
                    <label className={FIELD_LABEL}>
                        Teléfono
                        <input
                            className={FIELD_INPUT}
                            maxLength={30}
                            value={guestPhone}
                            onChange={(e) => setGuestPhone(e.target.value)}
                        />
                    </label>
                    <label className={FIELD_LABEL}>
                        Notas
                        <textarea
                            rows={2}
                            className={FIELD_INPUT}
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
                        Volver
                    </button>
                    <button
                        type="submit"
                        disabled={loading}
                        className="flex-1 rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                        {loading ? "Guardando…" : "Guardar cambios"}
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
    /** Se canceló o se marcó que no asistió; recibe el aviso para mostrar. */
    onCancelled: (message: string) => void;
    onEdited: () => void;
    onSeated: (operationId: string | number) => void;
    onNewReservation?: () => void;
    seatLabel?: string;
};

export const ReservedTableModal: React.FC<ReservedTableModalProps> = ({
    table,
    branchId,
    userId,
    onClose,
    onCancelled,
    onEdited,
    onSeated,
    onNewReservation,
    seatLabel = "Cliente llegó — tomar orden",
}) => {
    const res = table.activeReservation;
    const [cancelReason, setCancelReason] = useState("");
    const [error, setError] = useState<string | null>(null);

    /** Cierre que espera saber qué hacer con el adelanto. */
    const [askDeposit, setAskDeposit] = useState<"cancel" | "noShow" | null>(
        null,
    );
    const [editing, setEditing] = useState(false);

    const [cancelReservation, { loading: cancellingPlain }] = useMutation(
        CANCEL_TABLE_RESERVATION,
    );
    const [cancelWithDeposit, { loading: cancellingDeposit }] = useMutation(
        CANCEL_TABLE_RESERVATION_WITH_DEPOSIT,
    );
    const [markNoShow, { loading: markingNoShow }] = useMutation(
        MARK_TABLE_RESERVATION_NO_SHOW,
    );
    const cancelling = cancellingPlain || cancellingDeposit;
    const [seatReservation, { loading: seating }] = useMutation(
        SEAT_TABLE_RESERVATION,
    );

    useEffect(() => {
        setCancelReason("");
        setAskDeposit(null);
        setEditing(false);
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

    if (editing) {
        return (
            <EditReservationModal
                reservation={res}
                table={table}
                branchId={branchId}
                onClose={() => setEditing(false)}
                onSaved={onEdited}
            />
        );
    }

    const depositLabel =
        res.depositAmount != null && String(res.depositAmount) !== ""
            ? `S/ ${res.depositAmount}`
            : null;
    const depositPayment = res.depositPayment ?? null;
    const depositMethodLabel = depositPayment
        ? (DEPOSIT_METHODS.find((m) => m.value === depositPayment.paymentMethod)
              ?.label ?? depositPayment.paymentMethod)
        : null;

    /** `refundDeposit` solo se envía cuando el adelanto está en caja. */
    const handleClose = async (
        kind: "cancel" | "noShow",
        refundDeposit?: boolean,
    ) => {
        setError(null);
        const variables = {
            branchId,
            reservationId: res.id,
            userId,
            reason: cancelReason.trim() || null,
        };
        try {
            const result =
                kind === "noShow"
                    ? await markNoShow({
                          variables: { ...variables, refundDeposit },
                      })
                    : refundDeposit === undefined
                      ? await cancelReservation({ variables })
                      : await cancelWithDeposit({
                            variables: { ...variables, refundDeposit },
                        });
            const payload = result.data?.cancelTableReservation;
            if (!payload?.success) {
                setError(payload?.message || "No se pudo cerrar la reserva");
                return;
            }
            onCancelled(
                kind === "noShow"
                    ? "Reserva marcada como no asistió"
                    : "Reserva cancelada",
            );
        } catch (err: unknown) {
            setError(
                err instanceof Error ? err.message : "Error al cerrar la reserva",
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

    const busy = cancelling || markingNoShow || seating;
    const isPast = new Date(res.scheduledAt).getTime() < Date.now();

    const requestClose = (kind: "cancel" | "noShow") =>
        depositPayment ? setAskDeposit(kind) : void handleClose(kind);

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
                            <dd>
                                {depositLabel}
                                {depositMethodLabel &&
                                    ` — ${depositMethodLabel}, en caja`}
                            </dd>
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
                    Motivo si se cancela o no asistió (opcional)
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
                    {canSeatReservation(res) && (
                        <button
                            type="button"
                            disabled={busy}
                            onClick={handleSeat}
                            className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                        >
                            {seating ? "Abriendo…" : seatLabel}
                        </button>
                    )}
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => setEditing(true)}
                        className="w-full rounded-xl border border-slate-300 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-900"
                    >
                        Editar reserva
                    </button>
                    {onNewReservation && (
                        <button
                            type="button"
                            disabled={busy}
                            onClick={onNewReservation}
                            className="w-full rounded-xl border border-blue-200 bg-blue-50 py-3 text-sm font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300"
                        >
                            Nueva reserva en esta mesa
                        </button>
                    )}
                    {askDeposit ? (
                        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 dark:border-rose-900 dark:bg-rose-950/40">
                            <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">
                                {cancelling || markingNoShow
                                    ? "Guardando…"
                                    : `${askDeposit === "noShow" ? "No asistió. " : ""}¿Qué hacer con el adelanto de ${depositLabel}?`}
                            </p>
                            <div className="mt-2 flex gap-2">
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleClose(askDeposit, true)}
                                    className="flex-1 rounded-lg bg-rose-600 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                                >
                                    Devolver ({depositMethodLabel})
                                </button>
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleClose(askDeposit, false)}
                                    className="flex-1 rounded-lg border border-rose-300 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-900/40"
                                >
                                    Retener
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="flex gap-2">
                            {isPast && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => requestClose("noShow")}
                                    className="flex-1 rounded-xl border border-amber-300 bg-amber-50 py-3 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300"
                                >
                                    {markingNoShow
                                        ? "Guardando…"
                                        : "No asistió"}
                                </button>
                            )}
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => requestClose("cancel")}
                                className="flex-1 rounded-xl border border-rose-200 bg-rose-50 py-3 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                            >
                                {cancelling
                                    ? "Cancelando…"
                                    : "Cancelar reserva"}
                            </button>
                        </div>
                    )}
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

type ReservationsListModalProps = {
    reservations: BranchReservation[];
    loading: boolean;
    error?: string;
    onSelect: (reservation: BranchReservation) => void;
    onClose: () => void;
};

/** Reservas confirmadas de la sucursal: las futuras no se ven en azul en el plano. */
export const ReservationsListModal: React.FC<ReservationsListModalProps> = ({
    reservations,
    loading,
    error,
    onSelect,
    onClose,
}) => (
    <div className="fixed inset-0 z-[10050] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
        <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-950">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Reservas pendientes
            </h3>
            <div className="mt-4 flex-1 space-y-2 overflow-y-auto">
                {error ? (
                    <p className="text-sm font-medium text-red-600 dark:text-red-400">
                        {error}
                    </p>
                ) : reservations.length === 0 ? (
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                        {loading ? "Cargando…" : "No hay reservas pendientes."}
                    </p>
                ) : (
                    reservations.map((r) => {
                        const isPast =
                            new Date(r.scheduledAt).getTime() < Date.now();
                        return (
                            <button
                                key={r.id}
                                type="button"
                                onClick={() => onSelect(r)}
                                className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3 text-left hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-900"
                            >
                                <span className="min-w-0">
                                    <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">
                                        {r.tableName} — {r.guestName}
                                    </span>
                                    <span
                                        className={`block text-xs ${
                                            isPast
                                                ? "font-semibold text-rose-600 dark:text-rose-400"
                                                : "text-slate-500 dark:text-slate-400"
                                        }`}
                                    >
                                        {formatScheduledDisplay(r.scheduledAt)}
                                        {isPast && " · hora pasada"} ·{" "}
                                        {r.guestCount} pers.
                                    </span>
                                </span>
                                {Number(r.depositAmount) > 0 && (
                                    <span className="shrink-0 text-xs font-semibold text-sky-700 dark:text-sky-300">
                                        Adelanto S/ {r.depositAmount}
                                    </span>
                                )}
                            </button>
                        );
                    })
                )}
            </div>
            <button
                type="button"
                onClick={onClose}
                className="mt-4 w-full rounded-xl bg-slate-100 py-2.5 text-sm font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
                Cerrar
            </button>
        </div>
    </div>
);
