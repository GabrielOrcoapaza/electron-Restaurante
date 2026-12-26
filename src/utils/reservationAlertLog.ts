/** Avisos de reserva ya mostrados y cerrados en este equipo, para que suenen una sola vez. */
export interface ReservationAlertLog {
    /** Clave del aviso → momento en que se mostró. */
    shown: Record<string, number>;
    closed: Record<string, number>;
}

const LOG_KEY = "reservationAlertLog";
const MUTED_KEY = "reservationAlertsMuted";
const KEEP_MS = 2 * 24 * 60 * 60 * 1000;

function recent(value: unknown): Record<string, number> {
    const limit = Date.now() - KEEP_MS;
    return Object.fromEntries(
        Object.entries((value ?? {}) as Record<string, number>).filter(
            ([, at]) => at > limit,
        ),
    );
}

export function loadReservationAlertLog(): ReservationAlertLog {
    try {
        const saved = JSON.parse(localStorage.getItem(LOG_KEY) || "{}");
        return { shown: recent(saved.shown), closed: recent(saved.closed) };
    } catch {
        return { shown: {}, closed: {} };
    }
}

export function saveReservationAlertLog(log: ReservationAlertLog): void {
    localStorage.setItem(LOG_KEY, JSON.stringify(log));
}

export function areReservationAlertsMuted(): boolean {
    return localStorage.getItem(MUTED_KEY) === "1";
}

export function setReservationAlertsMuted(muted: boolean): void {
    localStorage.setItem(MUTED_KEY, muted ? "1" : "0");
}
