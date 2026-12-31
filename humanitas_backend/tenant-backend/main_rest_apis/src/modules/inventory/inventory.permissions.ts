/**
 * Inventory permissions — one permission per action per resource (AGENTS.md rule 27).
 * Registered in roles.service.ts (role defaults + migration for existing tenants) and
 * permission-catalog.ts (the Access Control page). Only what is built is listed: stocktakes, lots,
 * reorder points and reports add their permissions with their screens, so Access Control never
 * offers a permission for something that does not exist yet.
 */
export const WAREHOUSE_PERMISSIONS = {
  view: 'view_warehouses',
  create: 'create_warehouses',
  edit: 'edit_warehouses',
  delete: 'delete_warehouses',
} as const;

export const LOCATION_PERMISSIONS = {
  view: 'view_inventory_locations',
  create: 'create_inventory_locations',
  edit: 'edit_inventory_locations',
  delete: 'delete_inventory_locations',
} as const;

export const STOCK_PERMISSIONS = {
  view: 'view_stock',
  adjust: 'adjust_stock',
  export: 'export_stock',
  /** Cost and valuation figures; a picker who may see quantities need not see money. */
  viewValuation: 'view_stock_valuation',
} as const;

export const TRANSFER_PERMISSIONS = {
  view: 'view_transfers',
  create: 'create_transfers',
  edit: 'edit_transfers',
  delete: 'delete_transfers',
  /** Mark done: the step that actually moves stock and consumes valuation layers. */
  validate: 'validate_transfers',
  cancel: 'cancel_transfers',
  export: 'export_transfers',
} as const;

/** Stocktakes: plan, count, approve and post (posting is what changes stock). */
export const STOCKTAKE_PERMISSIONS = {
  view: 'view_stocktakes',
  create: 'create_stocktakes',
  count: 'count_stocktakes',
  /** Post the differences as stock adjustments; also sees what a blind count expected. */
  approve: 'approve_stocktakes',
  /** Second approval of a count whose differences are worth more than the limit in Inventory settings (four eyes). */
  approveLarge: 'approve_large_stocktakes',
  cancel: 'cancel_stocktakes',
  export: 'export_stocktakes',
} as const;

/** Lots and serial numbers: look up, number, correct, quarantine and recall. */
export const LOT_PERMISSIONS = {
  view: 'view_inventory_lots',
  create: 'create_inventory_lots',
  edit: 'edit_inventory_lots',
  /** Quarantine, release or reject a lot (quality hold). */
  quarantine: 'quarantine_inventory_lots',
  /** Recall a lot from customers and stock, and end a recall. */
  recall: 'recall_inventory_lots',
  export: 'export_inventory_lots',
} as const;

/** A product's tracking (none, lot, serial) and its shelf-life and expiry rules. */
export const TRACKING_PERMISSIONS = {
  edit: 'edit_inventory_tracking',
} as const;

/** Replenishment: reordering rules and ordering (Order creates receipts and transfers). */
export const REPLENISHMENT_PERMISSIONS = {
  view: 'view_reorder_rules',
  create: 'create_reorder_rules',
  /** Change a rule, or snooze it. */
  edit: 'edit_reorder_rules',
  delete: 'delete_reorder_rules',
  /** Order now: create the draft receipts and internal transfers. */
  order: 'order_replenishment',
  export: 'export_reorder_rules',
} as const;

/** Scrap: take damaged, expired or lost stock out, and undo a scrap. */
export const SCRAP_PERMISSIONS = {
  view: 'view_scrap',
  create: 'create_scrap',
  /** Undo a scrap: the stock goes back where it came from. */
  reverse: 'reverse_scrap',
  export: 'export_scrap',
} as const;

/** Inventory settings and numbering of the company (the overview needs only view_stock). */
export const INVENTORY_SETTINGS_PERMISSIONS = {
  view: 'view_inventory_settings',
  edit: 'edit_inventory_settings',
} as const;

/** Inventory reports: valuation, moves analysis, aging, slow movers, expiring lots, stocktake variance. */
export const INVENTORY_REPORT_PERMISSIONS = {
  view: 'view_inventory_reports',
  export: 'export_inventory_reports',
} as const;

/** Putaway rules: where arriving goods are stored. */
export const PUTAWAY_PERMISSIONS = {
  view: 'view_putaway_rules',
  create: 'create_putaway_rules',
  edit: 'edit_putaway_rules',
  delete: 'delete_putaway_rules',
} as const;

/** Stock routes: per-product procurement routes (buy, make-to-order, dropship, consignment). */
export const STOCK_ROUTE_PERMISSIONS = {
  view: 'view_stock_routes',
  create: 'create_stock_routes',
  edit: 'edit_stock_routes',
  delete: 'delete_stock_routes',
} as const;

/** Consignment stock: vendor-owned goods in the warehouse, excluded from valuation until consumed. */
export const CONSIGNMENT_PERMISSIONS = {
  view: 'view_consignment_stock',
  consume: 'consume_consignment_stock',
  export: 'export_consignment_stock',
} as const;

/** Packages and pallets: see them, make them, and pack, unpack or move them. */
export const PACKAGE_PERMISSIONS = {
  view: 'view_packages',
  create: 'create_packages',
  edit: 'edit_packages',
} as const;

/** Batch and wave picking: group transfers, start them and mark them done together. */
export const BATCH_PERMISSIONS = {
  view: 'view_batch_transfers',
  create: 'create_batch_transfers',
  /** Change a batch, add or remove transfers, start it. */
  edit: 'edit_batch_transfers',
  /** Mark done: validates every transfer of the batch (moves stock). */
  validate: 'validate_batch_transfers',
  cancel: 'cancel_batch_transfers',
} as const;

/** Stock requests between warehouses: ask, approve (creates the transfer), cancel. */
export const STOCK_REQUEST_PERMISSIONS = {
  view: 'view_stock_requests',
  create: 'create_stock_requests',
  /** Change a draft and submit it. */
  edit: 'edit_stock_requests',
  /** Approve (creates the internal transfer) or reject a submitted request. */
  approve: 'approve_stock_requests',
  cancel: 'cancel_stock_requests',
} as const;

const values = <T extends Record<string, string>>(o: T) => Object.values(o) as T[keyof T][];

/** Every Inventory permission. */
export const ALL_INVENTORY_PERMISSIONS: string[] = [
  ...values(WAREHOUSE_PERMISSIONS),
  ...values(LOCATION_PERMISSIONS),
  ...values(STOCK_PERMISSIONS),
  ...values(TRANSFER_PERMISSIONS),
  ...values(STOCKTAKE_PERMISSIONS),
  ...values(LOT_PERMISSIONS),
  ...values(TRACKING_PERMISSIONS),
  ...values(REPLENISHMENT_PERMISSIONS),
  ...values(SCRAP_PERMISSIONS),
  ...values(INVENTORY_SETTINGS_PERMISSIONS),
  ...values(INVENTORY_REPORT_PERMISSIONS),
  ...values(PUTAWAY_PERMISSIONS),
  ...values(PACKAGE_PERMISSIONS),
  ...values(BATCH_PERMISSIONS),
  ...values(STOCK_REQUEST_PERMISSIONS),
  ...values(STOCK_ROUTE_PERMISSIONS),
  ...values(CONSIGNMENT_PERMISSIONS),
];

/** Destructive or stock-moving actions kept for Administrators by default. */
export const INVENTORY_ADMIN_ONLY_PERMISSIONS: string[] = [
  WAREHOUSE_PERMISSIONS.delete,
  LOCATION_PERMISSIONS.delete,
  STOCK_PERMISSIONS.adjust,
  TRANSFER_PERMISSIONS.delete,
  STOCKTAKE_PERMISSIONS.approve,
  STOCKTAKE_PERMISSIONS.approveLarge,
  LOT_PERMISSIONS.recall,
  REPLENISHMENT_PERMISSIONS.delete,
  SCRAP_PERMISSIONS.reverse,
  INVENTORY_SETTINGS_PERMISSIONS.edit,
  STOCK_ROUTE_PERMISSIONS.delete,
];

/** Managers: everything except the admin-only list. They run the warehouse day to day. */
export const INVENTORY_MANAGER_PERMISSIONS: string[] = ALL_INVENTORY_PERMISSIONS.filter(
  (p) => !INVENTORY_ADMIN_ONLY_PERMISSIONS.includes(p),
);

/** Employees (storekeepers, pickers) look stock up and receive, deliver and move it. No money, no set-up changes. */
export const INVENTORY_EMPLOYEE_PERMISSIONS: string[] = [
  WAREHOUSE_PERMISSIONS.view,
  LOCATION_PERMISSIONS.view,
  STOCK_PERMISSIONS.view,
  TRANSFER_PERMISSIONS.view,
  TRANSFER_PERMISSIONS.create,
  TRANSFER_PERMISSIONS.edit,
  TRANSFER_PERMISSIONS.validate,
  STOCKTAKE_PERMISSIONS.view,
  STOCKTAKE_PERMISSIONS.count,
  LOT_PERMISSIONS.view,
  LOT_PERMISSIONS.create,
  REPLENISHMENT_PERMISSIONS.view,
  SCRAP_PERMISSIONS.view,
  SCRAP_PERMISSIONS.create,
  BATCH_PERMISSIONS.view,
  BATCH_PERMISSIONS.edit,
  BATCH_PERMISSIONS.validate,
  STOCK_REQUEST_PERMISSIONS.view,
  STOCK_REQUEST_PERMISSIONS.create,
  STOCK_REQUEST_PERMISSIONS.edit,
  STOCK_ROUTE_PERMISSIONS.view,
  CONSIGNMENT_PERMISSIONS.view,
];
