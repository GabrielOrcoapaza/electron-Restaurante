/**
 * Lista de códigos de permiso y etiquetas en español.
 * Debe coincidir con el backend (ej. PermissionLabels en Kotlin).
 * Los códigos se manejan en inglés en backend; al usuario se muestra en español.
 */

export const ALL_PERMISSION_CODES: string[] = [
  'users.manage',
  'orders.create',
  'orders.edit',
  'orders.sell_misc',
  'point_of_sale',
  'sales.pay',
  'sales.close',
  'products.view',
  'products.edit_prices',
  'products.edit_prices_delivery',
  'recipes.manage',
  'reports.sales',
  'reports.cancellations',
  'reports.sold_products',
  'reports.user_sales',
  'reports.driver_delivery',
  'reports.client_sales',
  'config.manage',
  'kitchen.view',
  'purchases.manage',
  'kardex.view',
  'messages.view',
  'branch.view',
  // cash.void: alias en algunos backends; mismo uso que cash.view en cobro
  'cash.void',
  'cash.register_movements',
  'cash.change_payment_method',
  // Implícitos en ADMIN por defecto (ver ROLE_DEFAULT_PERMISSIONS en rolePermissions.ts);
  // se listan aquí para poder asignarlos manualmente a otros roles (ej. Cajero) y para
  // que "Editar permisos" no se los quite a un ADMIN al guardar sin tocarlos.
  'warehouses.manage',
  'master_ingredients.manage',
  'conglomerate_transfers.manage',
  'cash.view_summary',
  'reports.company_dashboard',
];

const LABELS_ES: Record<string, string> = {
  'users.manage': 'Gestionar usuarios',
  'orders.create': 'Órdenes (mesas / pedidos)',
  'orders.edit': 'Editar órdenes',
  'orders.sell_misc': 'Vender misceláneos',
  'point_of_sale': 'Punto de venta (para llevar)',
  'sales.pay': 'Cobrar ventas (registrar pagos)',
  'sales.close': 'Cierre de caja',
  'products.view': 'Ver productos',
  'products.edit_prices': 'Editar precios de productos',
  'products.edit_prices_delivery': 'Editar precio en Delivery',
  'recipes.manage': 'Gestionar recetas',
  'reports.sales': 'Reporte de ventas',
  'reports.cancellations': 'Reporte de anulados',
  'reports.sold_products': 'Ventas por producto',
  'reports.user_sales': 'Ventas por usuario',
  'reports.driver_delivery': 'Reporte de motorizados',
  'reports.client_sales': 'Reporte de clientes',
  'config.manage': 'Configuración (impresoras, categorías)',
  'kitchen.view': 'Ver cocina',
  'purchases.manage': 'Gestionar compras',
  'kardex.view': 'Ver kardex',
  'messages.view': 'Ver mensajes',
  'branch.view': 'Ver sede',
  'cash.void': 'Anulacion(operacion,items,reportes)',
  'cash.register_movements': 'Registrar ingresos y egresos en cierre',
  'cash.change_payment_method': 'Cambiar método de pago (mov. manual)',
  'warehouses.manage': 'Gestionar almacenes',
  'master_ingredients.manage': 'Gestionar ingredientes maestros',
  'conglomerate_transfers.manage': 'Transferencias entre empresas (conglomerado)',
  'cash.view_summary': 'Ver resúmenes de caja (ingresos, egresos, saldo)',
  'reports.company_dashboard': 'Dashboard empresa (todas las sedes)',
};

const DESCRIPTIONS_ES: Record<string, string> = {
  'users.manage': 'Crear, editar usuarios y asignar permisos',
  'orders.create': 'Ver y usar Órdenes (mesas / pedidos)',
  'orders.edit': 'Modificar órdenes ya creadas',
  'orders.sell_misc': 'Vender algo fuera de carta escribiendo su nombre y precio',
  'point_of_sale': 'Ver y usar Punto de venta (para llevar)',
  'sales.pay': 'Cobrar órdenes y registrar pagos (efectivo, Yape, Plin, etc.)',
  'sales.close': 'Cerrar caja y ver resumen',
  'products.view': 'Consultar productos y precios',
  'products.edit_prices': 'Cambiar precios de platos/productos',
  'products.edit_prices_delivery': 'Cambiar el precio de un ítem al hacer una venta en Delivery',
  'recipes.manage': 'Agregar, editar y quitar ingredientes en recetas de platos',
  'reports.sales': 'Ver reporte de ventas',
  'reports.cancellations': 'Ver reporte de anulados',
  'reports.sold_products': 'Ver ventas por producto',
  'reports.user_sales': 'Ver ventas por usuario',
  'reports.driver_delivery': 'Ver entregas delivery por motorizado',
  'reports.client_sales': 'Ver ventas por cliente agrupadas por método de pago',
  'config.manage': 'Impresoras, categorías y ajustes',
  'kitchen.view': 'Pantalla de cocina y pedidos',
  'purchases.manage': 'Registrar compras e ingresos',
  'kardex.view': 'Ver movimientos de inventario',
  'messages.view': 'Ver mensajes broadcast',
  'branch.view': 'Ver datos de la sede',
  'cash.void':
    'Anular operación o ítems en caja y anulación completa en reporte de ventas',
  'cash.register_movements': 'Registrar ingresos o egresos manuales al cerrar caja',
  'cash.change_payment_method': 'Elegir método de pago en ingresos/egresos manuales (cierre de caja)',
  'warehouses.manage': 'Crear almacenes, transferir stock entre ellos y entre sucursales',
  'master_ingredients.manage': 'Crear/vincular ingredientes maestros y transferirlos entre sucursales',
  'conglomerate_transfers.manage': 'Enviar y recibir transferencias de productos con otras empresas del conglomerado',
  'cash.view_summary': 'Ver los montos de Ingresos por ventas, Ingresos por movimientos, Egresos y Saldo neto en Gestión de Cajas',
  'reports.company_dashboard':
    'Ver ventas, plato más vendido, egresos y métodos de pago por sede y totales de la empresa',
};

/**
 * Devuelve el nombre del permiso en español para mostrar al usuario.
 */
export function getPermissionLabel(code: string): string {
  return LABELS_ES[code] ?? code;
}

/**
 * Descripción corta opcional en español para algunos permisos.
 */
export function getPermissionDescription(code: string): string {
  return DESCRIPTIONS_ES[code] ?? '';
}

/**
 * Lista de permisos con código, etiqueta y descripción para usar en listas/checkboxes.
 */
export interface PermissionOption {
  code: string;
  label: string;
  description: string;
}

export function getPermissionOptions(): PermissionOption[] {
  return ALL_PERMISSION_CODES.map((code) => ({
    code,
    label: getPermissionLabel(code),
    description: getPermissionDescription(code),
  }));
}
