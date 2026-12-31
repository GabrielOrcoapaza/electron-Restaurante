import type {
    IPromotion,
    PromotionFormData,
    ScopeFormItem,
} from '../../types/promotions';
import {
    parseDaysOfWeekFormState,
    serializeDaysOfWeek,
    timeToInput,
} from '../../types/promotions';

export function promotionPhotoSrc(
    value?: string | null,
): string | null {
    if (!value || value === 'NULL' || value === 'null') return null;
    if (value.startsWith('data:') || value.startsWith('http')) return value;

    const graphqlUrl = import.meta.env.VITE_GRAPHQL_URL || '';
    const apiMediaUrl = graphqlUrl
        ? graphqlUrl.replace('/graphql', '/media/')
        : '/media/';

    if (value.startsWith('/media/')) {
        const base = apiMediaUrl.replace(/\/media\/?$/, '');
        try {
            return new URL(value, base || window.location.origin).toString();
        } catch {
            return `${base}${value}`.replace(/\/+/g, '/');
        }
    }

    if (value.startsWith('/')) {
        try {
            const base = apiMediaUrl.startsWith('http')
                ? apiMediaUrl
                : `${window.location.origin}${apiMediaUrl.startsWith('/') ? '' : '/'}${apiMediaUrl}`;
            return new URL(value, base).toString();
        } catch {
            return `${apiMediaUrl}${value}`.replace(/\/+/g, '/');
        }
    }

    // Compatibilidad si el backend devolviera base64 sin prefijo
    return `data:image/jpeg;base64,${value}`;
}

function scopeRequiredQuantity(value: unknown): number {
    const qty = Number(value);
    if (!Number.isFinite(qty) || qty < 1) return 1;
    return Math.floor(qty);
}

export function promotionToFormData(promo: IPromotion & Record<string, any>): PromotionFormData {
    const scopes: ScopeFormItem[] = (promo.scopes || []).map((scope: any) => {
        let scopeType: ScopeFormItem['scopeType'] = 'subcategory';
        if (scope.product?.id) scopeType = 'product';
        else if (scope.category?.id) scopeType = 'category';

        return {
            id: scope.id,
            label: scope.label || '',
            scopeLabel: scope.scopeLabel || '',
            requiredQuantity: scopeRequiredQuantity(scope.requiredQuantity),
            scopeType,
            subcategoryId: scope.subcategory?.id || '',
            categoryId: scope.category?.id || '',
            productId: scope.product?.id || scope.fixedProduct?.id || '',
            productName: scope.product?.name || scope.fixedProduct?.name || '',
            discountAmount:
                scope.discountAmount != null
                    ? String(scope.discountAmount)
                    : '',
        };
    });

    if (
        promo.promotionType === 'DISCOUNT_PER_PRODUCT' &&
        promo.discountAmount != null
    ) {
        const legacy = String(promo.discountAmount);
        for (const s of scopes) {
            if (!s.discountAmount?.trim()) {
                s.discountAmount = legacy;
            }
        }
    }

    return {
        name: promo.name || '',
        description: promo.description || '',
        promotionType: promo.promotionType,
        isActive: promo.isActive ?? true,
        validFrom: promo.validFrom || '',
        validTo: promo.validTo || '',
        ...parseDaysOfWeekFormState(promo.daysOfWeek),
        timeFrom: timeToInput(promo.timeFrom),
        timeTo: timeToInput(promo.timeTo),
        discountPercent:
            promo.discountPercent != null ? String(promo.discountPercent) : '',
        discountAmount:
            promo.discountAmount != null ? String(promo.discountAmount) : '',
        buyQuantity: promo.buyQuantity != null ? String(promo.buyQuantity) : '',
        getQuantity: promo.getQuantity != null ? String(promo.getQuantity) : '',
        giftProductId: promo.giftProduct?.id || '',
        giftProductName: promo.giftProduct?.name || '',
        giftQuantity:
            promo.giftQuantity != null ? String(promo.giftQuantity) : '1',
        minPurchaseAmount:
            promo.minPurchaseAmount != null
                ? String(promo.minPurchaseAmount)
                : '0',
        appliesTo: promo.appliesTo || 'ALL',
        priority: promo.priority != null ? String(promo.priority) : '0',
        scopes,
        comboProductId: promo.comboProduct?.id || '',
        salePrice:
            promo.comboProduct?.salePrice != null
                ? String(promo.comboProduct.salePrice)
                : '',
        existingPhoto: promo.photoUrl || null,
    };
}

export function buildPromotionVariables(
    formData: PromotionFormData,
    branchId?: string,
) {
    const base: Record<string, unknown> = {
        name: formData.name.trim(),
        description: formData.description.trim() || '',
        promotionType: formData.promotionType,
        isActive: formData.isActive,
        validFrom: formData.validFrom,
        validTo: formData.validTo || null,
        daysOfWeek: serializeDaysOfWeek(formData),
        timeFrom: formData.timeFrom || null,
        timeTo: formData.timeTo || null,
        discountPercent: formData.discountPercent
            ? parseFloat(formData.discountPercent)
            : null,
        discountAmount:
            formData.promotionType === 'DISCOUNT_PER_PRODUCT'
                ? null
                : formData.discountAmount
                  ? parseFloat(formData.discountAmount)
                  : null,
        buyQuantity:
            formData.promotionType === 'DISCOUNT_AMOUNT'
                ? parseInt(formData.buyQuantity || '1', 10)
                : formData.buyQuantity
                  ? parseInt(formData.buyQuantity, 10)
                  : null,
        getQuantity: formData.getQuantity
            ? parseInt(formData.getQuantity, 10)
            : null,
        giftProductId: formData.giftProductId || null,
        giftQuantity: formData.giftQuantity
            ? parseFloat(formData.giftQuantity)
            : null,
        minPurchaseAmount: formData.minPurchaseAmount
            ? parseFloat(formData.minPurchaseAmount)
            : 0,
        appliesTo: formData.appliesTo,
        priority: formData.priority ? parseInt(formData.priority, 10) : 0,
    };

    if (formData.photoRemoved) {
        base.photoBase64 = '';
    } else if (formData.photoBase64) {
        base.photoBase64 = formData.photoBase64;
    }

    if (formData.promotionType === 'DISCOUNT_PER_PRODUCT') {
        base.appliesTo = 'PRODUCT';
        base.minPurchaseAmount = 0;
    }

    if (branchId) {
        base.branchId = branchId;
    }

    return base;
}

/** Campos que acepta ScopeInput en GraphQL (backend Django). */
export type GraphQLScopeInput = {
    label: string;
    categoryId: string | null;
    subcategoryId: string | null;
    productId: string | null;
    requiredQuantity: number;
    discountAmount?: number | null;
};

export function buildScopeInputs(
    formData: PromotionFormData,
): GraphQLScopeInput[] {
    const needsScopes =
        formData.promotionType === 'COMBO' ||
        formData.promotionType === 'NXM' ||
        formData.promotionType === 'DISCOUNT_PER_PRODUCT' ||
        (formData.appliesTo !== 'ALL' && formData.scopes.length > 0);

    if (!needsScopes) return [];

    return formData.scopes.map((scope): GraphQLScopeInput => {
        const input: GraphQLScopeInput = {
            label: scope.scopeLabel || scope.label || '',
            categoryId:
                scope.scopeType === 'category' ? scope.categoryId || null : null,
            subcategoryId:
                scope.scopeType === 'subcategory'
                    ? scope.subcategoryId || null
                    : null,
            productId:
                scope.scopeType === 'product' ? scope.productId || null : null,
            requiredQuantity: scopeRequiredQuantity(scope.requiredQuantity),
        };
        if (formData.promotionType === 'DISCOUNT_PER_PRODUCT') {
            const amt = parseFloat(scope.discountAmount || '');
            input.discountAmount =
                Number.isFinite(amt) && amt > 0 ? amt : null;
        }
        return input;
    });
}

export function validatePromotionForm(formData: PromotionFormData): string | null {
    if (!formData.name.trim()) return 'El nombre es obligatorio.';
    if (!formData.validFrom) return 'La fecha de inicio es obligatoria.';

    if (formData.weekdaysIndividualMode) {
        const days = formData.selectedWeekdays.filter(
            (d) => d >= 1 && d <= 7,
        );
        if (days.length === 0) {
            return 'Selecciona al menos un día de la semana.';
        }
    } else {
        const from = formData.weekdayFrom;
        const to = formData.weekdayTo;
        if (
            !Number.isFinite(from) ||
            !Number.isFinite(to) ||
            from < 1 ||
            from > 7 ||
            to < 1 ||
            to > 7
        ) {
            return 'Selecciona un rango de días válido.';
        }
    }

    if (formData.promotionType === 'DISCOUNT_PERCENT') {
        const pct = parseFloat(formData.discountPercent);
        if (!pct || pct <= 0) return 'Ingresa un porcentaje de descuento válido.';
    }

    if (formData.promotionType === 'DISCOUNT_AMOUNT') {
        const amount = parseFloat(formData.discountAmount);
        if (!amount || amount <= 0) return 'Ingresa un monto de descuento válido.';
        const minQty = parseInt(formData.buyQuantity || '1', 10);
        if (!minQty || minQty < 1) {
            return 'La cantidad mínima del producto debe ser al menos 1.';
        }
    }

    if (formData.promotionType === 'NXM') {
        const n = parseInt(formData.buyQuantity, 10);
        const m = parseInt(formData.getQuantity, 10);
        if (!n || !m || m >= n) {
            return 'NxM requiere N > M (ej: lleva 3 paga 2).';
        }
    }

    if (formData.promotionType === 'GIFT' && !formData.giftProductId) {
        return 'Selecciona el producto de regalo.';
    }

    if (formData.promotionType === 'COMBO') {
        const price = parseFloat(formData.salePrice);
        if (!price || price <= 0) {
            return 'Ingresa el precio de venta del combo.';
        }
        if (formData.scopes.length === 0) {
            return 'Agrega al menos un scope para el combo.';
        }
    }

    if (formData.promotionType === 'DISCOUNT_PER_PRODUCT') {
        if (formData.scopes.length === 0) {
            return 'Agrega al menos un producto.';
        }
        for (const scope of formData.scopes) {
            if (!scope.productId) {
                return 'Selecciona el producto en cada fila.';
            }
            const amt = parseFloat(scope.discountAmount || '');
            if (!amt || amt <= 0) {
                return 'Ingresa el descuento S/ en cada producto.';
            }
        }
    } else if (
        formData.promotionType !== 'COMBO' &&
        formData.appliesTo !== 'ALL' &&
        formData.scopes.length === 0
    ) {
        return 'Agrega al menos un scope para el alcance seleccionado.';
    }

    for (const scope of formData.scopes) {
        if (formData.promotionType === 'DISCOUNT_PER_PRODUCT') continue;
        const qty = Number(scope.requiredQuantity);
        if (!Number.isFinite(qty) || qty < 1) {
            return 'La cantidad de cada scope debe ser al menos 1.';
        }
        if (scope.scopeType === 'subcategory' && !scope.subcategoryId) {
            return 'Completa la subcategoría de todos los scopes.';
        }
        if (scope.scopeType === 'category' && !scope.categoryId) {
            return 'Completa la categoría de todos los scopes.';
        }
        if (scope.scopeType === 'product' && !scope.productId) {
            return 'Completa el producto fijo de todos los scopes.';
        }
    }

    return null;
}
