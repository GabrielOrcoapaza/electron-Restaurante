import { formatLocalDateYYYYMMDD } from "./localDateTime";
import {
    normalizeSunatDocCode,
    saleDocumentSlotFromDoc,
    type BranchDocument,
} from "./sunatDocumentCodes";

/** Días hacia atrás (incluye hoy) permitidos para anular o convertir. */
const VOID_CONVERT_DAYS_BY_CODE: Record<string, number> = {
    "01": 3, // Factura
    "03": 5, // Boleta
};

/** Comprobante de venta (código SUNAT y/o descripción de sucursal). */
export type SaleDocumentRef = Pick<BranchDocument, "code" | "description">;

function maxDaysForSlot(
    slot: ReturnType<typeof saleDocumentSlotFromDoc>,
): number | null {
    if (slot === "F") return 3;
    if (slot === "B") return 5;
    return null;
}

/**
 * Tope de días por código SUNAT (GraphQL enum `A_01`, etc.) o por slot NV/B/F
 * según código y descripción, igual que en caja.
 */
export function getVoidConvertMaxDays(
    documentCodeOrDoc: string | SaleDocumentRef,
): number | null {
    if (typeof documentCodeOrDoc === "string") {
        const code = normalizeSunatDocCode(documentCodeOrDoc);
        const byCode = VOID_CONVERT_DAYS_BY_CODE[code];
        if (byCode != null) return byCode;
        return null;
    }
    return maxDaysForSlot(saleDocumentSlotFromDoc(documentCodeOrDoc));
}

function docLabelFromRef(documentCodeOrDoc: string | SaleDocumentRef): string {
    if (typeof documentCodeOrDoc === "string") {
        const code = normalizeSunatDocCode(documentCodeOrDoc);
        if (code === "01") return "factura";
        if (code === "03") return "boleta";
        return "comprobante";
    }
    const slot = saleDocumentSlotFromDoc(documentCodeOrDoc);
    if (slot === "F") return "factura";
    if (slot === "B") return "boleta";
    return "comprobante";
}

function parseLocalDateOnly(dateYYYYMMDD: string): Date {
    const normalized = dateYYYYMMDD.trim().slice(0, 10);
    const [y, m, d] = normalized.split("-").map(Number);
    return new Date(y, m - 1, d);
}

function startOfLocalDay(date: Date = new Date()): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function isWithinMaxDaysWindow(
    emissionDate: string,
    maxDays: number,
    referenceDate: Date = new Date(),
): boolean {
    const today = startOfLocalDay(referenceDate);
    const minAllowed = new Date(today);
    minAllowed.setDate(minAllowed.getDate() - maxDays);

    const emission = parseLocalDateOnly(emissionDate);
    if (Number.isNaN(emission.getTime())) return false;

    return emission >= minAllowed && emission <= today;
}

export function getVoidConvertMinAllowedDate(
    documentCodeOrDoc: string | SaleDocumentRef,
    referenceDate: Date = new Date(),
): Date | null {
    const maxDays = getVoidConvertMaxDays(documentCodeOrDoc);
    if (maxDays === null) return null;

    const today = startOfLocalDay(referenceDate);
    const minAllowed = new Date(today);
    minAllowed.setDate(minAllowed.getDate() - maxDays);
    return minAllowed;
}

export function isWithinVoidConvertWindow(
    emissionDate: string,
    documentCodeOrDoc: string | SaleDocumentRef,
    referenceDate: Date = new Date(),
): boolean {
    const maxDays = getVoidConvertMaxDays(documentCodeOrDoc);
    if (maxDays === null) return true;
    return isWithinMaxDaysWindow(emissionDate, maxDays, referenceDate);
}

export function getVoidConvertBlockedMessage(
    emissionDate: string,
    documentCodeOrDoc: string | SaleDocumentRef,
    referenceDate: Date = new Date(),
): string {
    const maxDays = getVoidConvertMaxDays(documentCodeOrDoc);
    if (maxDays === null) return "";

    const minAllowed = getVoidConvertMinAllowedDate(
        documentCodeOrDoc,
        referenceDate,
    )!;
    const today = startOfLocalDay(referenceDate);
    const docLabel = docLabelFromRef(documentCodeOrDoc);

    return `No se puede anular ni convertir esta ${docLabel}. Solo se permiten comprobantes emitidos del ${formatLocalDateYYYYMMDD(minAllowed)} al ${formatLocalDateYYYYMMDD(today)} (${maxDays} días). Fecha de emisión: ${emissionDate.slice(0, 10)}.`;
}

/** Ventana al convertir hacia boleta (5 d) o factura (3 d); otros tipos destino sin tope. */
export function isWithinConvertTargetWindow(
    emissionDate: string,
    targetDocument: string | SaleDocumentRef,
    referenceDate: Date = new Date(),
): boolean {
    const maxDays = getVoidConvertMaxDays(targetDocument);
    if (maxDays === null) return true;
    return isWithinMaxDaysWindow(emissionDate, maxDays, referenceDate);
}

export function getConvertBlockedMessage(
    emissionDate: string,
    targetDocument: string | SaleDocumentRef,
    referenceDate: Date = new Date(),
): string {
    const maxDays = getVoidConvertMaxDays(targetDocument);
    if (maxDays === null) return "";

    const minAllowed = getVoidConvertMinAllowedDate(
        targetDocument,
        referenceDate,
    )!;
    const today = startOfLocalDay(referenceDate);
    const docLabel = docLabelFromRef(targetDocument);

    return `No se puede convertir a ${docLabel}. Solo se permiten comprobantes emitidos del ${formatLocalDateYYYYMMDD(minAllowed)} al ${formatLocalDateYYYYMMDD(today)} (${maxDays} días). Fecha de emisión: ${emissionDate.slice(0, 10)}.`;
}

/** Al menos un destino boleta/factura activo dentro de su ventana (notas de venta no abren el plazo). */
export function canConvertToAnyActiveTarget(
    emissionDate: string,
    activeTargets: SaleDocumentRef[],
    referenceDate: Date = new Date(),
): boolean {
    return activeTargets.some((doc) => {
        const maxDays = getVoidConvertMaxDays(doc);
        if (maxDays === null) return false;
        return isWithinMaxDaysWindow(emissionDate, maxDays, referenceDate);
    });
}