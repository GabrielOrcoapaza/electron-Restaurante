import type { IPromotion } from "../types/promotions";

// Producto mínimo necesario para evaluar promociones
export interface PromotionProduct {
    id: string;
    salePrice?: number;
    subcategoryId?: string | null;
    subcategory?: { category?: { id?: string } | null } | null;
    category?: { id?: string } | null;
    productType?: string | null;
    categoryId?: string | null; // Añade este campo
}

export interface CartLine {
    index: number;
    product: PromotionProduct;
    unitPrice: number;
    quantity: number;
    isGift: boolean;
}
function getProductCategoryId(
    product: PromotionProduct,
    subcategoriesOfCategory?: any[],
    selectedCategoryId?: string | null,
    allSubcategories?: any[], // ← NUEVO PARÁMETRO: todas las subcategorías de la sucursal
): string | null {
    // 1. Si ya tiene categoryId directo
    if (product.category?.id) return product.category.id;
    if (product?.categoryId) return product?.categoryId;

    // 2. Si tiene subcategory con category
    if (product.subcategory?.category?.id)
        return product.subcategory.category.id;

    // 3. Buscar en subcategoriesOfCategory (solo si tiene selectedCategory)
    if (product.subcategoryId && subcategoriesOfCategory) {
        const subcat = subcategoriesOfCategory.find(
            (s) => String(s.id) === String(product.subcategoryId),
        );
        if (subcat?.category?.id) {
            return subcat.category.id;
        }
    }

    // 4. NUEVO: Buscar en todas las subcategorías de la sucursal
    if (product.subcategoryId && allSubcategories) {
        const subcat = allSubcategories.find(
            (s) => String(s.id) === String(product.subcategoryId),
        );
        if (subcat?.category?.id) {
            return subcat.category.id;
        }
    }

    // 5. FALLBACK: si selectedCategory está presente, usarlo
    if (selectedCategoryId) {
        return selectedCategoryId;
    }

    return null;
}
/** Cantidad mínima de unidades del producto para que aplique Descuento S/ (buy_quantity). */
export function minQuantityForDiscountAmount(promo: IPromotion): number {
    const n =
        typeof promo.buyQuantity === "string"
            ? parseInt(promo.buyQuantity, 10)
            : promo.buyQuantity;
    if (n == null || Number.isNaN(n) || n < 1) return 1;
    return n;
}

/** S/ por unidad (DISCOUNT_AMOUNT) o monto del scope (DISCOUNT_PER_PRODUCT). */
export function fixedDiscountAmountForProduct(
    promo: IPromotion,
    productId: string,
): number {
    if (promo.promotionType === 'DISCOUNT_AMOUNT') {
        const amount =
            typeof promo.discountAmount === 'string'
                ? parseFloat(promo.discountAmount)
                : (promo.discountAmount ?? 0);
        return amount > 0 ? amount : 0;
    }
    if (promo.promotionType === 'DISCOUNT_PER_PRODUCT') {
        const scope = promo.scopes.find(
            (s) =>
                s.product?.id != null &&
                String(s.product.id) === String(productId),
        );
        if (!scope) return 0;
        const raw = scope.discountAmount;
        const amount =
            typeof raw === 'string' ? parseFloat(raw) : (raw ?? 0);
        return amount > 0 ? amount : 0;
    }
    return 0;
}

/** Devuelve true si la promoción aplica al producto (según appliesTo y scopes). */
export function promotionAppliesToProduct(
    promo: IPromotion,
    product: PromotionProduct | null | undefined,
    subcategoriesOfCategory?: any[], // Nuevo parámetro opcional
    selectedCategoryId?: string | null, // ← NUEVO PARÁMETRO
): boolean {
    // Si no hay producto, la promoción no aplica
    if (!product) {
        return false;
    }
    switch (promo.appliesTo) {
        case "ALL":
            return true;
        case "CATEGORY": {
            const productCategoryId = getProductCategoryId(
                product,
                subcategoriesOfCategory,
                selectedCategoryId,
            );

            if (!productCategoryId) return false;

            return promo.scopes.some((scope) => {
                if (!scope.category?.id) return false;
                return String(scope.category.id) === String(productCategoryId);
            });
        }
        case "SUBCATEGORY":
            return promo.scopes.some(
                (scope) =>
                    scope.subcategory?.id != null &&
                    String(scope.subcategory.id) ===
                        String(product.subcategoryId),
            );
        case "PRODUCT":
            return promo.scopes.some(
                (scope) =>
                    scope.product?.id != null &&
                    String(scope.product.id) === String(product.id),
            );
        default:
            return false;
    }
}

/**
 * Encuentra la mejor promoción de tipo DISCOUNT_PERCENT o DISCOUNT_AMOUNT para un producto.
 * Usa `priority` para desempatar (mayor = primero).
 */
export function findBestDiscountPromotion(
    product: PromotionProduct | null | undefined,
    promotions: IPromotion[],
    cartTotal: number,
    subcategoriesOfCategory?: any[],
    selectedCategoryId?: string | null, // ← NUEVO PARÁMETRO
    /** Unidades del mismo producto en el pedido (para Descuento S/). */
    productQuantityInOrder: number = 1,
): IPromotion | null {
    if (!product) {
        return null;
    }
    const candidates = promotions.filter(
        (promo) =>
            (promo.promotionType === "DISCOUNT_PERCENT" ||
                promo.promotionType === "DISCOUNT_AMOUNT" ||
                promo.promotionType === "DISCOUNT_PER_PRODUCT") &&
            promotionAppliesToProduct(
                promo,
                product,
                subcategoriesOfCategory,
                selectedCategoryId, // ← PASA EL PARÁMETRO
            ) &&
            (promo.promotionType === "DISCOUNT_PER_PRODUCT" ||
                cartTotal >= (promo.minPurchaseAmount || 0)) &&
            (promo.promotionType !== "DISCOUNT_PER_PRODUCT" ||
                fixedDiscountAmountForProduct(promo, String(product.id)) > 0) &&
            (promo.promotionType !== "DISCOUNT_AMOUNT" ||
                productQuantityInOrder >=
                    minQuantityForDiscountAmount(promo)),
    );
    if (candidates.length === 0) return null;
    return candidates.reduce((best, curr) =>
        curr.priority > best.priority ? curr : best,
    );
}
/**
 * Calcula el descuento total para una línea del carrito.
 * Resultado = descuento total de TODA la línea (precio × cantidad × factor).
 */
export function calculateLineDiscount(
    unitPrice: number,
    quantity: number,
    promo: IPromotion,
): number {
    switch (promo.promotionType) {
        case "DISCOUNT_PERCENT": {
            const pct =
                typeof promo.discountPercent === "string"
                    ? parseFloat(promo.discountPercent)
                    : (promo.discountPercent ?? 0);
            return Math.round(((unitPrice * quantity * pct) / 100) * 100) / 100;
        }
        case "DISCOUNT_AMOUNT": {
            const amount =
                typeof promo.discountAmount === "string"
                    ? parseFloat(promo.discountAmount)
                    : (promo.discountAmount ?? 0);
            return Math.min(
                Math.round(amount * quantity * 100) / 100,
                Math.round(unitPrice * quantity * 100) / 100,
            );
        }
        default:
            return 0;
    }
}

/**
 * Determina, agrupando por PRODUCTO (todas sus líneas juntas), la promoción DISCOUNT_PERCENT
 * o DISCOUNT_AMOUNT ganadora (mayor priority) y el descuento resultante por línea.
 * - DISCOUNT_PERCENT: se calcula por línea (precio×cantidad×%) — matemáticamente igual
 *   repartido en varias líneas que agrupado en una sola, sin necesidad de agrupar.
 * - DISCOUNT_AMOUNT: S/ por unidad × cantidad de cada línea, si el total de unidades del
 *   producto alcanza buy_quantity (mínimo); capado al subtotal de la línea.
 * - DISCOUNT_PER_PRODUCT: monto del scope × cantidad de cada línea, capado al subtotal de la línea.
 */
export function computeDiscountPromotions(
    lines: CartLine[],
    promotions: IPromotion[],
    cartTotal: number,
    subcategoriesOfCategory?: any[],
    selectedCategoryId?: string | null,
): Map<number, { promoName: string; discount: number }> {
    const result = new Map<number, { promoName: string; discount: number }>();

    const groups = new Map<string, CartLine[]>();
    for (const line of lines) {
        if (line.isGift || !line.product) continue;
        const key = String(line.product.id);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(line);
    }

    groups.forEach((group) => {
        const anchor = group[0];
        const totalProductQty = group.reduce(
            (sum, l) => sum + l.quantity,
            0,
        );
        const promo = findBestDiscountPromotion(
            anchor.product,
            promotions,
            cartTotal,
            subcategoriesOfCategory,
            selectedCategoryId,
            totalProductQty,
        );
        if (!promo) return;

        if (promo.promotionType === "DISCOUNT_PERCENT") {
            group.forEach((line) => {
                result.set(line.index, {
                    promoName: promo.name,
                    discount: calculateLineDiscount(
                        line.unitPrice,
                        line.quantity,
                        promo,
                    ),
                });
            });
        } else if (promo.promotionType === "DISCOUNT_PER_PRODUCT") {
            const unitDiscount = fixedDiscountAmountForProduct(
                promo,
                String(anchor.product.id),
            );
            group.forEach((line) => {
                const lineValue = line.unitPrice * line.quantity;
                const discount = Math.min(
                    Math.round(unitDiscount * line.quantity * 100) / 100,
                    Math.round(lineValue * 100) / 100,
                );
                result.set(line.index, { promoName: promo.name, discount });
            });
        } else if (promo.promotionType === "DISCOUNT_AMOUNT") {
            if (totalProductQty < minQuantityForDiscountAmount(promo)) {
                return;
            }
            const unitDiscount = fixedDiscountAmountForProduct(
                promo,
                String(anchor.product.id),
            );
            group.forEach((line) => {
                const lineValue = line.unitPrice * line.quantity;
                const discount = Math.min(
                    Math.round(unitDiscount * line.quantity * 100) / 100,
                    Math.round(lineValue * 100) / 100,
                );
                result.set(line.index, { promoName: promo.name, discount });
            });
        }
    });

    return result;
}

/** Badge para mostrar en la tarjeta de producto (ej: "20% OFF", "3×2", "REGALO"). */
export function promotionBadgeLabel(promo: IPromotion): string {
    switch (promo.promotionType) {
        case "DISCOUNT_PERCENT": {
            const pct =
                typeof promo.discountPercent === "string"
                    ? parseFloat(promo.discountPercent)
                    : (promo.discountPercent ?? 0);
            return `${Math.round(pct)}% OFF`;
        }
        case "DISCOUNT_AMOUNT": {
            const amount =
                typeof promo.discountAmount === "string"
                    ? parseFloat(promo.discountAmount)
                    : (promo.discountAmount ?? 0);
            const minQ = minQuantityForDiscountAmount(promo);
            const suffix = minQ > 1 ? ` (mín. ${minQ})` : "";
            return `-S/ ${amount.toFixed(2)}/u${suffix}`;
        }
        case "DISCOUNT_PER_PRODUCT": {
            const scope = promo.scopes.find((s) => s.product?.id);
            const raw = scope?.discountAmount;
            const amount =
                typeof raw === "string" ? parseFloat(raw) : (raw ?? 0);
            if (amount > 0) return `-S/ ${amount.toFixed(2)}`;
            return "DESCUENTO";
        }
        case "NXM":
            return `${promo.buyQuantity}×${promo.getQuantity}`;
        case "GIFT":
            return "REGALO";
        default:
            return "";
    }
}

/** Encuentra la mejor promoción (no COMBO) para mostrar badge en un producto. */
export function findBadgePromotion(
    product: PromotionProduct,
    promotions: IPromotion[],
): IPromotion | null {
    const candidates = promotions.filter(
        (promo) =>
            promo.promotionType !== "COMBO" &&
            promotionAppliesToProduct(promo, product),
    );
    if (candidates.length === 0) return null;
    return candidates.reduce((best, curr) =>
        curr.priority > best.priority ? curr : best,
    );
}

/**
 * Para cada promoción NxM, determina qué líneas del carrito obtienen descuento 100%.
 * Los más baratos son los que quedan gratis.
 * Devuelve un Map<lineIndex, { promoName: string; freeUnits: number }>.
 */
export function computeNxMFreeSet(
    lines: CartLine[],
    nxmPromotions: IPromotion[],
    subcategoriesOfCategory?: any[],
    selectedCategoryId?: string | null,
): Map<number, { promoName: string; freeUnits: number }> {
    console.log("[promotionUtils] computeNxMFreeSet called with lines:", lines);
    const result = new Map<number, { promoName: string; freeUnits: number }>();
    for (const promo of nxmPromotions) {
        console.log("[promotionUtils] Checking NxM promo:", promo);
        const N = promo.buyQuantity;
        const M = promo.getQuantity;
        console.log("[promotionUtils] N:", N, "M:", M);
        if (!N || !M || M >= N || N <= 0) continue;
        const freePerGroup = N - M;
        console.log("[promotionUtils] Free per group:", freePerGroup);

        // Primero, filtrar líneas que aplican
        const applicableLines = lines.filter((l) => {
            console.log(
                "[promotionUtils] Checking line for promo",
                promo.name,
                ":",
                l.product ? { id: l.product.id } : null,
            );
            const applies =
                !l.isGift &&
                promotionAppliesToProduct(
                    promo,
                    l.product,
                    subcategoriesOfCategory,
                    selectedCategoryId,
                );
            console.log("[promotionUtils] Does it apply?", applies);
            return applies;
        });

        // Expandir líneas con quantity > 1 en unidades individuales
        const expandedUnits: { originalIndex: number; unitPrice: number }[] =
            [];
        applicableLines.forEach((line) => {
            for (let i = 0; i < line.quantity; i++) {
                expandedUnits.push({
                    originalIndex: line.index,
                    unitPrice: line.unitPrice,
                });
            }
        });

        // Ordenar unidades por precio (más baratos primero)
        expandedUnits.sort((a, b) => a.unitPrice - b.unitPrice);
        console.log(
            "[promotionUtils] Expanded qualifying units for promo",
            promo.name,
            ":",
            expandedUnits,
        );

        if (expandedUnits.length < N) {
            console.log(
                "[promotionUtils] Not enough qualifying units (need",
                N,
                "have",
                expandedUnits.length,
                ")",
            );
            continue;
        }

        // Contar cuántas unidades gratis hay por índice original (Versión A: solo grupos completos)
        const totalGroups = Math.floor(expandedUnits.length / N);
        const totalFreeUnits = totalGroups * freePerGroup;
        console.log(
            "[promotionUtils] Total units:",
            expandedUnits.length,
            "N:",
            N,
            "Complete groups:",
            totalGroups,
            "Total free units:",
            totalFreeUnits,
        );

        const freeUnitsByIndex = new Map<number, number>();
        expandedUnits.forEach((unit, pos) => {
            if (pos < totalFreeUnits) {
                const current = freeUnitsByIndex.get(unit.originalIndex) || 0;
                freeUnitsByIndex.set(unit.originalIndex, current + 1);
            }
        });

        // Aplicar descuento a las líneas originales
        freeUnitsByIndex.forEach((freeUnits, originalIndex) => {
            result.set(originalIndex, {
                promoName: promo.name,
                freeUnits: freeUnits,
            });
        });
    }
    console.log(
        "[promotionUtils] Final free set:",
        Array.from(result.entries()),
    );
    return result;
}
