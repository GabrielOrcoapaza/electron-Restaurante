/**
 * Permisos por defecto por rol.
 * Si un usuario no tiene permisos personalizados (customPermissions), se usarán estos.
 */
export const ROLE_DEFAULT_PERMISSIONS: Record<string, string[]> = {
    'ADMIN': [
        'users.manage', 'orders.create', 'orders.edit', 'orders.sell_misc', 'point_of_sale', 'sales.pay', 'sales.close',
        'products.view', 'products.edit_prices', 'products.edit_prices_delivery', 'recipes.manage',
        'reports.sales', 'reports.cancellations', 'reports.sold_products', 'reports.user_sales', 'reports.driver_delivery', 'reports.client_sales',
        'config.manage', 'kitchen.view', 'purchases.manage', 'kardex.view', 'messages.view', 'branch.view',
        'cash.void', 'cash.register_movements', 'cash.change_payment_method',
        // Almacenes, ingredientes maestros y transferencias entre empresas del conglomerado:
        // implícitos en ADMIN por defecto (igual que en el backend). Si se abre "Editar
        // permisos" para un ADMIN y se guarda sin tocar nada, deben quedar marcados para
        // no perder silenciosamente el acceso a estos 3 módulos.
        'warehouses.manage', 'master_ingredients.manage', 'conglomerate_transfers.manage',
        'cash.view_summary', 'reports.company_dashboard',
    ],
    'CASHIER': [
        'orders.create', 'orders.sell_misc', 'point_of_sale', 'sales.pay', 'sales.close', 'products.view',
        'reports.sales', 'reports.cancellations', 'reports.sold_products', 'reports.user_sales', 'reports.driver_delivery', 'reports.client_sales',
        'kitchen.view', 'messages.view', 'branch.view',
        'cash.void', 'cash.register_movements', 'cash.change_payment_method'
    ],
    /** Mismo conjunto que CASHIER (nombre de rol usado en algunos backends / mesas). */
    'CAJA': [
        'orders.create', 'orders.sell_misc', 'point_of_sale', 'sales.pay', 'sales.close', 'products.view',
        'reports.sales', 'reports.cancellations', 'reports.sold_products', 'reports.user_sales', 'reports.driver_delivery', 'reports.client_sales',
        'kitchen.view', 'messages.view', 'branch.view',
        'cash.void', 'cash.register_movements', 'cash.change_payment_method'
    ],
    'WAITER': [
        'orders.create', 'products.view', 'kitchen.view', 'messages.view', 'branch.view'
    ],
    'COOK': [
        'products.view', 'kitchen.view', 'messages.view', 'branch.view'
    ],
    'MOTORIZADO': [
        'branch.view'
    ],
};

/**
 * Misma regla que User.get_effective_permissions() en el backend:
 * customPermissions no vacío → solo esos; si no → defaults del rol.
 */
export function getEffectivePermissions(
    role: string,
    customPermissions?: string[] | null,
): string[] {
    const roleUpper = (role || '').toUpperCase();
    const custom = Array.isArray(customPermissions)
        ? customPermissions.filter(Boolean)
        : [];
    if (custom.length > 0) {
        return [...new Set(custom)];
    }
    return ROLE_DEFAULT_PERMISSIONS[roleUpper] ?? [];
}
