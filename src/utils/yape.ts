export type YapeReceipt = {
    id: string;
    payerName: string;
    amount: number;
    securityCode: string;
    receivedAt: string;
    status: "AVAILABLE" | "USED" | "DISMISSED";
    /** Disponible otra vez porque su cobro se anuló o cambió de método. */
    released: boolean;
    order: string | null;
};

/** Venta ya cobrada con Yape a la que puede pertenecer un yapeo suelto. */
export type YapeLinkablePayment = {
    id: string;
    amount: number;
    paidAt: string;
    place: string;
    order: string | null;
    document: string | null;
};

export type YapeDevice = {
    id: string;
    name: string;
    holderName: string;
    holderPhoneEnd: string;
    linkedBy: string;
    lastSeenAt: string;
};

/** Pasado este tiempo sin señal conviene revisar el celular. Dormido puede tardar más de una hora en reportar. */
const SILENT_MS = 2 * 60 * 60 * 1000;

export const isDeviceSilent = (device: YapeDevice, now = Date.now()): boolean =>
    now - new Date(device.lastSeenAt).getTime() > SILENT_MS;

export const formatSoles = (amount: number): string => `S/ ${amount.toFixed(2)}`;

export const formatYapeTime = (iso: string): string =>
    new Date(iso).toLocaleTimeString("es-PE", {
        hour: "2-digit",
        minute: "2-digit",
    });

export const formatAgo = (iso: string, now = Date.now()): string => {
    const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
    if (minutes < 1) return "ahora";
    if (minutes < 60) return `hace ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    return hours < 24 ? `hace ${hours} h` : `hace ${Math.floor(hours / 24)} d`;
};

/** Yapeos por usar: primero los del mismo monto; dentro de cada grupo, el más reciente. */
export const suggestReceipts = (
    receipts: YapeReceipt[],
    amount: number,
    takenIds: string[] = [],
): YapeReceipt[] => {
    const matches = (r: YapeReceipt) => Math.abs(r.amount - amount) < 0.01;
    return receipts
        .filter((r) => r.status === "AVAILABLE" && !takenIds.includes(r.id))
        .sort(
            (a, b) =>
                Number(matches(b)) - Number(matches(a)) ||
                b.receivedAt.localeCompare(a.receivedAt),
        );
};

type PaymentRow = {
    id: string;
    method: string;
    amount: number;
    yapeReceiptId?: string | null;
};

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Solo una fila en Yape puede llevar un yapeo (el método pudo cambiarse después de elegirlo). */
export const receiptIdOf = (row?: PaymentRow): string | null =>
    (row?.method === "YAPE" && row.yapeReceiptId) || null;

/** Aplica (o quita) el yapeo a una fila: cobra lo que falta, sin pasar del monto yapeado. */
export function applyReceiptToRow<T extends PaymentRow>(
    rows: T[],
    rowId: string,
    receipt: YapeReceipt | null,
    due: number,
): T[] {
    const others = rows
        .filter((r) => r.id !== rowId)
        .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
    return rows.map((r) => {
        if (r.id !== rowId) return r;
        if (!receipt) return { ...r, yapeReceiptId: null };
        const missing = round2(due - others);
        return {
            ...r,
            yapeReceiptId: receipt.id,
            amount: missing > 0 ? Math.min(missing, receipt.amount) : receipt.amount,
        };
    });
}

/**
 * Cliente que pagó de más: descuenta el vuelto fila por fila (primero del efectivo) para que
 * cada yapeo conserve su propio monto. Las filas que quedan en cero no se envían.
 */
export function trimRowsToDue<T extends PaymentRow>(rows: T[], due: number): T[] {
    let excess = round2(
        rows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0) - due,
    );
    const result = rows.map((r) => ({ ...r, amount: Number(r.amount) || 0 }));
    const order = [
        ...result.filter((r) => r.method === "CASH"),
        ...result.filter((r) => r.method !== "CASH").reverse(),
    ];
    for (const row of order) {
        const cut = Math.min(row.amount, Math.max(0, excess));
        row.amount = round2(row.amount - cut);
        excess = round2(excess - cut);
    }
    return result.filter((r) => r.amount > 0);
}
