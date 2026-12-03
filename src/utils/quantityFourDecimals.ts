/** Cantidades con hasta 4 decimales (recetas, compras, inventario). */
export const QUANTITY_FOUR_DECIMALS = 4;

const INPUT_PATTERN = /^\d*\.?\d{0,4}$/;

export function quantityDecimalPlaces(value: string): number {
  const trimmed = value.trim();
  const dot = trimmed.indexOf('.');
  if (dot === -1) return 0;
  return trimmed.length - dot - 1;
}

export function sanitizeFourDecimalQuantityInput(raw: string): string {
  const normalized = raw.replace(',', '.');
  if (normalized === '') return '';
  if (INPUT_PATTERN.test(normalized)) return normalized;
  const truncated = normalized.match(/^(\d*\.?\d{0,4})/)?.[1];
  return truncated ?? '';
}

export function normalizeQuantityDecimalInput(value: string): string {
  return value.trim().replace(',', '.');
}

export function parseQuantityToFourDecimalNumber(value: string): number {
  const normalized = normalizeQuantityDecimalInput(value);
  const n = parseFloat(normalized);
  if (!Number.isFinite(n)) return NaN;
  return parseFloat(n.toFixed(QUANTITY_FOUR_DECIMALS));
}

export function formatQuantityUpToFourDecimals(quantity: number | string): string {
  if (typeof quantity === 'string' && quantity.trim() !== '') {
    const trimmed = quantity.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      const [whole, frac = ''] = trimmed.split('.');
      const frac4 = frac.slice(0, QUANTITY_FOUR_DECIMALS).replace(/0+$/, '');
      return frac4.length ? `${whole}.${frac4}` : whole;
    }
  }
  const n = typeof quantity === 'number' ? quantity : parseFloat(String(quantity));
  if (!Number.isFinite(n)) {
    return String(quantity ?? '');
  }
  const fixed = n.toFixed(QUANTITY_FOUR_DECIMALS);
  return fixed.replace(/\.?0+$/, '');
}