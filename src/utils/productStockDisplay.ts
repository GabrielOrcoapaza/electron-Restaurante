export type ProductStockInfo = {
    productType?: string | null;
    managesStock?: boolean | null;
    currentStock?: number | null;
    stockMin?: number | null;
};

/** Desde cuántas unidades se avisa si no hay stock mínimo. Mismo valor en el backend. */
export const DEFAULT_LOW_STOCK_LIMIT = 10;

/** Quedan pocas unidades (o ninguna) de un producto que controla stock. */
export function isLowStock(p: ProductStockInfo): boolean {
    if (!shouldShowProductStock(p)) return false;
    const min = Number(p.stockMin ?? 0);
    return Number(p.currentStock ?? 0) <= (min > 0 ? min : DEFAULT_LOW_STOCK_LIMIT);
}

/** Muestra stock solo si el producto maneja inventario (managesStock). */
export function shouldShowProductStock(p: ProductStockInfo): boolean {
    const t = p.productType;
    if (t === "PROMOTION" || t === "INGREDIENT") return false;
    return Boolean(p.managesStock);
}

import { formatQuantityUpToFourDecimals } from "./quantityFourDecimals";

export function formatProductStockQty(
    stock: number | null | undefined,
): string {
    return formatQuantityUpToFourDecimals(stock ?? 0);
}

export function productStockLabel(p: ProductStockInfo): string | null {
    if (!shouldShowProductStock(p)) return null;
    if (isLowStock(p)) {
        const stock = Number(p.currentStock ?? 0);
        if (stock <= 0) return "Agotado";
        return `${stock === 1 ? "Queda" : "Quedan"} ${formatProductStockQty(stock)}`;
    }
    return `Cant: ${formatProductStockQty(p.currentStock)}`;
}

/** Cantidad formateada para listados de productos (admin). Incluye insumos. */
export function productListStockDisplay(p: ProductStockInfo): string | null {
    const t = p.productType;
    if (t === "PROMOTION") return null;
    if (t === "INGREDIENT" || Boolean(p.managesStock)) {
        return formatProductStockQty(p.currentStock);
    }
    return null;
}
