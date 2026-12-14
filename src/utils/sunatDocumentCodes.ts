/** Normaliza códigos SUNAT de comprobante (01, 03, 80, etc.). */
export function normalizeSunatDocCode(code: unknown): string {
    let raw = String(code ?? "").trim();
    if (!raw) return "";
    // GraphQL suele enviar enums con prefijo A_ (p. ej. A_01, A_03, A_80).
    if (raw.startsWith("A_")) raw = raw.slice(2);
    if (raw === "1") return "01";
    if (raw === "3") return "03";
    if (/^\d+$/.test(raw) && raw.length <= 2) return raw.padStart(2, "0");
    return raw;
}

export function isFacturaDocumentCode(code: unknown): boolean {
    return normalizeSunatDocCode(code) === "01";
}

export function isBoletaDocumentCode(code: unknown): boolean {
    return normalizeSunatDocCode(code) === "03";
}

export function isSunatBillableDocumentCode(code: unknown): boolean {
    return isFacturaDocumentCode(code) || isBoletaDocumentCode(code);
}

export type SaleDocumentSlot = "NV" | "B" | "F";

export type BranchDocument = {
    id?: string;
    code?: unknown;
    description?: string | null;
    isActive?: boolean;
    serials?: { serial?: string }[];
};

function activeBranchDocuments(docs: BranchDocument[]): BranchDocument[] {
    return docs.filter((d) => d && d.isActive !== false);
}

function descriptionMatches(
    doc: BranchDocument,
    pattern: RegExp,
): boolean {
    return pattern.test(String(doc.description ?? ""));
}

/** Resuelve NV / Boleta / Factura como en delivery y caja. */
export function findSaleDocumentBySlot(
    docs: BranchDocument[],
    slot: SaleDocumentSlot,
): BranchDocument | undefined {
    const active = activeBranchDocuments(docs);

    if (slot === "F") {
        return (
            active.find((d) => isFacturaDocumentCode(d.code)) ??
            active.find(
                (d) =>
                    descriptionMatches(d, /FACTURA/i) &&
                    !descriptionMatches(d, /NOTA\s+DE\s+CREDITO|NOTA\s+DE\s+D[EÉ]BITO/i),
            )
        );
    }

    if (slot === "B") {
        return (
            active.find((d) => isBoletaDocumentCode(d.code)) ??
            active.find((d) => descriptionMatches(d, /BOLETA/i))
        );
    }

    return (
        active.find((d) => normalizeSunatDocCode(d.code) === "80") ??
        active.find((d) => {
            const c = normalizeSunatDocCode(d.code);
            return c !== "" && c !== "01" && c !== "03";
        }) ??
        active.find((d) => descriptionMatches(d, /NOTA\s+DE\s+VENTA/i)) ??
        active.find(
            (d) =>
                descriptionMatches(d, /NOTA/i) &&
                !descriptionMatches(d, /BOLETA|FACTURA/i),
        )
    );
}

export function saleDocumentSlotFromDoc(
    doc: BranchDocument | null | undefined,
): SaleDocumentSlot {
    if (!doc) return "NV";
    if (isFacturaDocumentCode(doc.code)) return "F";
    if (isBoletaDocumentCode(doc.code)) return "B";
    if (descriptionMatches(doc, /FACTURA/i) && !descriptionMatches(doc, /BOLETA/i)) {
        return "F";
    }
    if (descriptionMatches(doc, /BOLETA/i)) return "B";
    return "NV";
}