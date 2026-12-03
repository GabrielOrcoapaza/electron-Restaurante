// ─── Scopes ───────────────────────────────────────────────────────────────────

// Scope de una promoción (grupo de elección dentro de un combo O target de descuento)
export interface IPromotionScope {
    id: string;
    label: string | null;
    scopeLabel: string | null;
    requiredQuantity: number;
    discountAmount?: number | null;
    subcategory?: { id: string; name: string } | null;
    category?: { id: string; name: string } | null;
    product?: {
        id: string;
        name: string;
        salePrice: number;
        isActive: boolean;
        productType?: string | null;
        currentStock?: number | null;
        managesStock?: boolean | null;
        subcategoryId?: string | null;
        subcategory?: { id: string; name: string } | null;
    } | null;
}

export interface ScopeFormItem {
    id?: string;
    label: string;
    scopeLabel: string;
    requiredQuantity: number;
    scopeType: 'subcategory' | 'category' | 'product';
    subcategoryId?: string;
    categoryId?: string;
    productId?: string;
    productName?: string;
    discountAmount?: string;
}

export type PromotionTypeValue =
    | 'COMBO'
    | 'DISCOUNT_PERCENT'
    | 'DISCOUNT_AMOUNT'
    | 'DISCOUNT_PER_PRODUCT'
    | 'NXM'
    | 'GIFT';

export interface PromotionFormData {
    name: string;
    description: string;
    promotionType: PromotionTypeValue;
    isActive: boolean;
    validFrom: string;
    validTo: string;
    /** 1=Lunes … 7=Domingo, primer día del rango semanal */
    weekdayFrom: number;
    /** Último día del rango (inclusive) */
    weekdayTo: number;
    timeFrom: string;
    timeTo: string;
    discountPercent: string;
    discountAmount: string;
    buyQuantity: string;
    getQuantity: string;
    giftProductId: string;
    giftProductName: string;
    giftQuantity: string;
    minPurchaseAmount: string;
    appliesTo: 'ALL' | 'CATEGORY' | 'SUBCATEGORY' | 'PRODUCT';
    priority: string;
    scopes: ScopeFormItem[];
    /** Solo para promotionType==='COMBO': precio de venta del producto-combo que se
     * crea junto con la promoción (fusiona los dos pasos que antes requerían ir al
     * módulo Productos por separado). */
    salePrice: string;
    /** Base64 de foto nueva a subir (sin prefijo data:). */
    photoBase64?: string | null;
    /** URL de foto existente del servidor (solo edición / vista previa). */
    existingPhoto?: string | null;
    /** Marca eliminación de la foto al editar. */
    photoRemoved?: boolean;
}

export const PROMOTION_TYPE_LABELS: Record<PromotionTypeValue, string> = {
    COMBO: 'Combo / Menú',
    DISCOUNT_PERCENT: 'Descuento %',
    DISCOUNT_AMOUNT: 'Descuento S/',
    DISCOUNT_PER_PRODUCT: 'Descuento por producto',
    NXM: 'N × M',
    GIFT: 'Regalo',
};

export const DAY_LABELS = [
    { value: 1, label: 'Lu' },
    { value: 2, label: 'Ma' },
    { value: 3, label: 'Mi' },
    { value: 4, label: 'Ju' },
    { value: 5, label: 'Vi' },
    { value: 6, label: 'Sa' },
    { value: 7, label: 'Do' },
];

export function parseWeekdayRange(value?: string | null): {
    from: number;
    to: number;
} {
    if (!value?.trim()) return { from: 1, to: 7 };
    const raw = value.trim();
    if (raw.includes('-') && !raw.includes(',')) {
        const [a, b] = raw.split('-', 2);
        const from = parseInt(a.trim(), 10);
        const to = parseInt(b.trim(), 10);
        if (
            !Number.isNaN(from) &&
            !Number.isNaN(to) &&
            from >= 1 &&
            from <= 7 &&
            to >= 1 &&
            to <= 7
        ) {
            return { from, to };
        }
    }
    const nums = raw
        .split(',')
        .map((d) => parseInt(d.trim(), 10))
        .filter((d) => !Number.isNaN(d) && d >= 1 && d <= 7);
    if (nums.length > 0) {
        return { from: Math.min(...nums), to: Math.max(...nums) };
    }
    return { from: 1, to: 7 };
}

/** Guarda en backend como "1-5". Vacío = toda la semana (1-7). */
export function serializeWeekdayRange(from: number, to: number): string {
    const f = Math.min(7, Math.max(1, from));
    const t = Math.min(7, Math.max(1, to));
    if (f === 1 && t === 7) return '';
    return `${f}-${t}`;
}

export function timeToInput(value?: string | null): string {
    if (!value) return '';
    return value.slice(0, 5);
}

export function emptyPromotionForm(
    promotionType: PromotionTypeValue = 'COMBO',
): PromotionFormData {
    return {
        name: '',
        description: '',
        promotionType,
        isActive: true,
        validFrom: new Date().toISOString().slice(0, 10),
        validTo: '',
        weekdayFrom: 1,
        weekdayTo: 7,
        timeFrom: '',
        timeTo: '',
        discountPercent: '',
        discountAmount: '',
        buyQuantity: '',
        getQuantity: '',
        giftProductId: '',
        giftProductName: '',
        giftQuantity: '1',
        minPurchaseAmount: '0',
        appliesTo: 'ALL',
        priority: '0',
        scopes: [],
        salePrice: '',
    };
}


export interface IPromotion {
    id: string;
    name: string;
    description?: string | null;
    promotionType:
        | 'COMBO'
        | 'DISCOUNT_PERCENT'
        | 'DISCOUNT_AMOUNT'
        | 'DISCOUNT_PER_PRODUCT'
        | 'NXM'
        | 'GIFT';
    isValidNow: boolean;
    isActive: boolean;
    daysDisplay: string;
    scopes: IPromotionScope[];
    // Validity
    validFrom?: string | null;    // "YYYY-MM-DD"
    validTo?: string | null;
    daysOfWeek?: string | null;   // "1-5" rango o legado "1,2,3"
    timeFrom?: string | null;     // "HH:MM:SS"
    timeTo?: string | null;
    // Discount fields
    discountPercent?: number | null;
    discountAmount?: number | null;
    // NxM fields
    buyQuantity?: number | null;
    getQuantity?: number | null;
    // Gift fields
    giftProduct?: { id: string; name: string; salePrice: number; productType?: string } | null;
    giftQuantity?: number | null;
    // Common conditions
    minPurchaseAmount: number;
    appliesTo: 'ALL' | 'CATEGORY' | 'SUBCATEGORY' | 'PRODUCT';
    priority: number;
    photoUrl?: string | null;
}

// ─── Combos (producto PROMOTION con scopes de elección) ───────────────────────

export type ComboScope = IPromotionScope;

export interface ComboPromotion {
    id: string;
    name: string;
    description: string | null;
    photoUrl?: string | null;
    promotionType: string;
    isValidNow: boolean;
    daysDisplay: string;
    scopes: ComboScope[];
}

export interface ComboProduct {
    id: string;
    code: string;
    name: string;
    description: string | null;
    salePrice: number;
    unitMeasure: string;
    isActive: boolean;
    productType: string;
    subcategoryId?: string | null;
    subcategory?: {
        id: string;
        name: string;
        category?: {
            id: string;
            name: string;
            icon?: string | null;
        } | null;
    } | null;
    asPromotion: ComboPromotion | null;
}

export interface ComboComponentSelection {
    scopeId: string;
    scopeLabel: string;
    product: {
        id: string;
        name: string;
        salePrice: number;
    };
    quantity: number;
}

export interface ComboComponentInput {
    productId: string;
    quantity: number;
}