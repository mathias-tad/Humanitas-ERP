/** Module pictures (public/module-icons, the same files as the ERP app); one mapping for the admin app. */
export const MODULE_ICON_FILES: Record<string, string> = {
  hrms: 'hrms',
  pms: 'pms',
  products: 'products',
  inventory: 'inventory',
  purchasing: 'purchase',
  manufacturing: 'manufacturing_mrp',
  sales: 'sales',
  crm: 'crm',
  pos: 'pos',
  ecommerce: 'online_store',
  accounting: 'accounting',
  einvoicing: 'eims',
  voip: 'voip_contact_center',
  delivery: 'delivery_logistics',
  fleet: 'fleet',
  ai: 'ai_intelligence',
  system: 'system_core',
};

export function moduleIconPath(key: string): string | null {
  const file = MODULE_ICON_FILES[key];
  return file ? `/module-icons/${file}.webp` : null;
}
