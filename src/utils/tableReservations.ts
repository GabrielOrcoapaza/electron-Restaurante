import type {
    BranchReservation,
    Table,
    TableActiveReservation,
} from "../types/table";

/** La mesa se bloquea este tiempo antes de la reserva (HOLD_BEFORE en el backend). */
const HOLD_BEFORE_MS = 2 * 60 * 60 * 1000;
/** Pasado este tiempo la reserva ya no retiene la mesa (HOLD_EXPIRES_AFTER en el backend). */
const EXPIRES_AFTER_MS = 12 * 60 * 60 * 1000;

const MINUTE_MS = 60_000;
/** Minutos antes de la reserva para avisar que la mesa sigue ocupada. */
const OCCUPIED_ALERT_MIN = 60;
const SOON_ALERT_MIN = 30;
/** Minutos de tardanza para avisar que el cliente no llegó. */
const LATE_ALERT_MIN = 15;

export function isReservationForToday(res: { scheduledAt: string }): boolean {
    return (
        new Date(res.scheduledAt).toDateString() === new Date().toDateString()
    );
}

/** Se puede registrar la llegada el mismo día o cuando la mesa ya está bloqueada. */
export function canSeatReservation(res: TableActiveReservation): boolean {
    return (
        isReservationForToday(res) ||
        new Date(res.scheduledAt).getTime() <= Date.now() + HOLD_BEFORE_MS
    );
}

export function formatScheduledDisplay(iso: string): string {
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

export type ReservationStage = "occupied" | "soon" | "now" | "late";

/** Minutos que faltan para la reserva; negativo si ya pasó la hora. */
export function minutesUntil(res: { scheduledAt: string }, now: number): number {
    return Math.ceil((new Date(res.scheduledAt).getTime() - now) / MINUTE_MS);
}

/** Reservas por atender ahora: las de hoy, las que ya bloquean su mesa y las atrasadas. */
export function isReservationPending(
    res: { scheduledAt: string },
    now: number,
): boolean {
    const at = new Date(res.scheduledAt).getTime();
    return (
        at > now - EXPIRES_AFTER_MS &&
        (at <= now + HOLD_BEFORE_MS ||
            new Date(at).toDateString() === new Date(now).toDateString())
    );
}

/** La mesa tiene clientes de otra orden. */
export function isReservedTableBusy(res: BranchReservation): boolean {
    return ["OCCUPIED", "TO_PAY", "IN_PROCESS"].includes(
        (res.table?.status || "").toUpperCase(),
    );
}

/** Aviso que corresponde a la reserva en este momento, o null. */
export function reservationStage(
    res: BranchReservation,
    now: number,
): ReservationStage | null {
    if (!isReservationPending(res, now)) return null;
    const minutes = minutesUntil(res, now);
    if (minutes <= -LATE_ALERT_MIN) return "late";
    if (minutes <= 0) return "now";
    if (minutes <= SOON_ALERT_MIN) return "soon";
    if (minutes <= OCCUPIED_ALERT_MIN && isReservedTableBusy(res)) {
        return "occupied";
    }
    return null;
}

/** "en 25 min", "en 2 h 10 min", "ahora" o "15 min tarde". */
export function reservationCountdown(
    res: { scheduledAt: string },
    now: number,
): string {
    const minutes = minutesUntil(res, now);
    if (minutes === 0) return "ahora";
    const total = Math.abs(minutes);
    const hours = Math.floor(total / 60);
    const rest = total % 60;
    const text = [hours && `${hours} h`, rest && `${rest} min`]
        .filter(Boolean)
        .join(" ");
    return minutes > 0 ? `en ${text}` : `${text} tarde`;
}

export function formatReservationTime(iso: string): string {
    return new Date(iso).toLocaleTimeString("es-PE", {
        hour: "2-digit",
        minute: "2-digit",
    });
}

/** Mesa con los datos básicos de la reserva: puede ser de un piso que no está en pantalla. */
export function tableFromReservation(res: BranchReservation): Table {
    return {
        id: String(res.tableId),
        name: res.tableName,
        shape: "SQUARE",
        positionX: 0,
        positionY: 0,
        capacity: res.guestCount,
        status: "RESERVED",
        activeReservation: res,
    };
}
