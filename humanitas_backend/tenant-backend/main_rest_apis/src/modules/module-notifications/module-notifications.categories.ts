/**
 * Notification categories of the ERP modules (Fleet, Purchasing, Sales, Invoicing, Inventory, CRM).
 * Registered into the shared notification maps at start-up, so they show in Notification preferences
 * (grouped by module, only for subscribed modules and for users with the permission) and follow each
 * user's channel choice (email, push, both, off).
 */
export interface ModuleNotificationCategory {
  key: string;
  /** Module key of the tenant subscription, as in @RequireModule. */
  module: string;
  /** Permission a user needs to see the category in preferences (null: everyone). */
  permission: string | null;
  label: string;
  description: string;
  /** Preferences group (the module's name). */
  group: string;
}

export const MODULE_NOTIFICATION_CATEGORIES: ModuleNotificationCategory[] = [
  // Fleet
  { key: 'fleet_critical_alarm', module: 'fleet', permission: 'view_fleet_alerts', group: 'Fleet',
    label: 'Critical vehicle alarms', description: 'SOS, power cut, crash, tamper, jamming or a sudden fuel drop from a tracker' },
  { key: 'fleet_driving_alert', module: 'fleet', permission: 'view_fleet_alerts', group: 'Fleet',
    label: 'Driving alerts', description: 'Speeding, harsh driving, idling, low fuel or battery: one per vehicle per day, counted' },
  { key: 'fleet_device_offline', module: 'fleet', permission: 'view_gps_devices', group: 'Fleet',
    label: 'GPS tracker offline', description: 'A tracker on an active vehicle stopped sending for 15 minutes' },
  { key: 'fleet_maintenance_due', module: 'fleet', permission: 'view_maintenance', group: 'Fleet',
    label: 'Maintenance due', description: 'Daily: service plans due soon, due today or overdue' },
  { key: 'fleet_document_expiry', module: 'fleet', permission: 'view_fleet_documents', group: 'Fleet',
    label: 'Vehicle documents expiring', description: 'Daily: insurance, inspection, road fund and other documents about to expire or just expired' },
  { key: 'fleet_rental_return', module: 'fleet', permission: 'view_rentals', group: 'Fleet',
    label: 'Rental returns', description: 'Daily: rented vehicles due back within a day, or late' },
  { key: 'fleet_timesheet_approval', module: 'fleet', permission: 'approve_rental_timesheets', group: 'Fleet',
    label: 'Timesheets to approve', description: 'A new rental timesheet waits for approval' },
  // Purchasing
  { key: 'purchase_approval_request', module: 'purchasing', permission: 'approve_purchase_orders', group: 'Purchasing',
    label: 'Purchase orders to approve', description: 'An order above the approval amount waits for you' },
  { key: 'purchase_goods_received', module: 'purchasing', permission: 'view_purchase_orders', group: 'Purchasing',
    label: 'Goods received', description: 'A receipt of a purchase order you buy or made is done' },
  { key: 'purchase_bill_due', module: 'purchasing', permission: 'view_vendor_bills', group: 'Purchasing',
    label: 'Vendor bills due', description: 'Daily: posted vendor bills due within 3 days or overdue' },
  { key: 'purchase_match_exception', module: 'purchasing', permission: 'post_vendor_bills', group: 'Purchasing',
    label: '3-way match differences', description: 'A vendor bill differs from its order price or the received quantity' },
  { key: 'purchase_mto_needs_vendor', module: 'purchasing', permission: 'edit_vendor_prices', group: 'Purchasing',
    label: 'MTO product needs a vendor', description: 'A make-to-order sale line cannot be sourced because the product has no vendor price' },
  { key: 'purchase_mto_rfq_created', module: 'purchasing', permission: 'view_purchase_orders', group: 'Purchasing',
    label: 'RFQ created from sale', description: 'An RFQ was automatically created or extended for a make-to-order sale line' },
  { key: 'consignment_bill_created', module: 'purchasing', permission: 'view_vendor_bills', group: 'Purchasing',
    label: 'Consignment vendor bill', description: 'A vendor bill was created for consumed consignment stock' },
  // Sales
  { key: 'sales_order_confirmed', module: 'sales', permission: 'view_sales_orders', group: 'Sales',
    label: 'Your orders confirmed', description: 'A quotation of yours became a sales order' },
  { key: 'sales_delivery_done', module: 'sales', permission: 'view_sales_orders', group: 'Sales',
    label: 'Deliveries done', description: 'A delivery of your sales order left the warehouse' },
  { key: 'sales_quotation_expiring', module: 'sales', permission: 'view_sales_orders', group: 'Sales',
    label: 'Quotations expiring', description: 'Daily: your quotations that expire tomorrow' },
  // Invoicing
  { key: 'invoice_payment_received', module: 'invoicing', permission: 'view_invoices', group: 'Invoicing',
    label: 'Payments received', description: 'A customer paid an invoice of yours' },
  { key: 'invoice_overdue', module: 'invoicing', permission: 'view_invoices', group: 'Invoicing',
    label: 'Invoices overdue', description: 'Daily: customer invoices past their due date and not fully paid' },
  { key: 'einvoice_send_failed', module: 'invoicing', permission: 'manage_einvoicing', group: 'Invoicing',
    label: 'E-invoice not accepted by MoR', description: 'An invoice or receipt was refused or could not be sent to the Ministry of Revenues' },
  { key: 'einvoice_cancel_approval', module: 'invoicing', permission: 'approve_einvoice_cancellations', group: 'Invoicing',
    label: 'Cancellation at MoR to approve', description: 'Someone asked to cancel registered documents at MoR; a second person approves or rejects it' },
  // Inventory
  { key: 'inventory_low_stock', module: 'inventory', permission: 'view_stock', group: 'Inventory',
    label: 'Low stock', description: 'Daily: products at or below their reorder minimum, per warehouse' },
  { key: 'inventory_transfer_assigned', module: 'inventory', permission: 'view_transfers', group: 'Inventory',
    label: 'Transfers assigned to you', description: 'A receipt, delivery or internal transfer was assigned to you' },
  { key: 'inventory_transfer_late', module: 'inventory', permission: 'view_transfers', group: 'Inventory',
    label: 'Late transfers', description: 'Daily: transfers past their scheduled date and not done' },
  { key: 'inventory_count_approval', module: 'inventory', permission: 'approve_stocktakes', group: 'Inventory',
    label: 'Stock counts to approve', description: 'A stock count waits for review or approval' },
  // CRM
  { key: 'crm_assigned', module: 'crm', permission: 'view_crm_leads', group: 'CRM',
    label: 'Leads and opportunities assigned', description: 'Someone assigned a lead or an opportunity to you' },
  { key: 'crm_activity_due', module: 'crm', permission: 'view_crm_activities', group: 'CRM',
    label: 'Activities due', description: 'Daily: your calls, meetings and to-dos due today, and overdue ones' },
  { key: 'crm_deal_rotting', module: 'crm', permission: 'view_crm_opportunities', group: 'CRM',
    label: 'Deals stuck in a stage', description: 'Daily: your opportunities that stayed in a stage longer than the stage allows' },
  // Manufacturing
  { key: 'manufacturing_order_ready', module: 'manufacturing', permission: 'view_manufacturing_orders', group: 'Manufacturing',
    label: 'Manufacturing orders ready', description: 'A manufacturing order was confirmed and materials are available' },
  { key: 'manufacturing_order_completed', module: 'manufacturing', permission: 'view_manufacturing_orders', group: 'Manufacturing',
    label: 'Manufacturing orders completed', description: 'A manufacturing order finished production' },
  { key: 'manufacturing_quality_failed', module: 'manufacturing', permission: 'view_quality_checks', group: 'Manufacturing',
    label: 'Quality check failed', description: 'A blocking quality check failed on a work order' },
  { key: 'manufacturing_material_shortage', module: 'manufacturing', permission: 'view_manufacturing_orders', group: 'Manufacturing',
    label: 'Material shortage', description: 'A confirmed manufacturing order cannot start because components are unavailable' },
  { key: 'manufacturing_work_order_assigned', module: 'manufacturing', permission: 'view_work_orders', group: 'Manufacturing',
    label: 'Work orders assigned', description: 'A work order was assigned to you at your work center' },
  { key: 'manufacturing_machine_down', module: 'manufacturing', permission: 'view_equipment', group: 'Manufacturing',
    label: 'Machine down alert', description: 'An equipment breakdown was reported at a work center' },
  { key: 'manufacturing_excise_posted', module: 'manufacturing', permission: 'view_manufacturing_orders', group: 'Manufacturing',
    label: 'Excise tax posted', description: 'Excise tax was computed and posted on a production order' },
  { key: 'manufacturing_iot_alert', module: 'manufacturing', permission: 'view_iot_devices', group: 'Manufacturing',
    label: 'IoT device alert', description: 'An IoT sensor reading exceeded the configured threshold' },
  { key: 'manufacturing_calibration_due', module: 'manufacturing', permission: 'view_calibration_records', group: 'Manufacturing',
    label: 'Calibration due', description: 'An instrument calibration is approaching its due date' },
  { key: 'manufacturing_env_out_of_limits', module: 'manufacturing', permission: 'view_environmental_monitoring', group: 'Manufacturing',
    label: 'Environment out of limits', description: 'An environmental reading (temperature, humidity, etc.) is outside specification' },
  { key: 'manufacturing_registration_expiring', module: 'manufacturing', permission: 'view_product_standards', group: 'Manufacturing',
    label: 'Registration expiring', description: 'A product registration or ES mark is approaching its expiry date' },
  { key: 'manufacturing_effluent_non_compliant', module: 'manufacturing', permission: 'view_effluent_logs', group: 'Manufacturing',
    label: 'Effluent non-compliant', description: 'An effluent discharge reading exceeds the permitted limit' },
  { key: 'manufacturing_ai_run_completed', module: 'manufacturing', permission: 'view_ai_planning', group: 'Manufacturing',
    label: 'AI analysis completed', description: 'An AI planning run or quality analysis has finished' },
  // Accounting
  { key: 'accounting_period_closed', module: 'accounting', permission: 'view_accounting', group: 'Accounting',
    label: 'Fiscal period closed', description: 'Notified when a fiscal period is closed or reopened' },
  { key: 'accounting_recurring_entry_posted', module: 'accounting', permission: 'manage_recurring_entries', group: 'Accounting',
    label: 'Recurring entry posted', description: 'Notified when a scheduled recurring journal entry is automatically posted' },
  { key: 'accounting_fx_revaluation_completed', module: 'accounting', permission: 'run_fx_revaluation', group: 'Accounting',
    label: 'FX revaluation completed', description: 'Notified when a foreign exchange revaluation run finishes' },
  { key: 'accounting_tax_declaration_filed', module: 'accounting', permission: 'view_accounting_reports', group: 'Accounting',
    label: 'Tax declaration filed', description: 'Notified when a tax declaration (VAT, withholding, TOT, excise, profit tax) is filed' },
  { key: 'accounting_ocr_scan_completed', module: 'accounting', permission: 'view_ocr_scans', group: 'Accounting',
    label: 'OCR scan completed', description: 'Notified when an AI OCR scan of a vendor bill finishes processing' },
  { key: 'accounting_budget_exceeded', module: 'accounting', permission: 'manage_accounting_budgets', group: 'Accounting',
    label: 'Budget threshold exceeded', description: 'Notified when actual spending exceeds a budget line threshold' },
];

export const MODULE_NOTIFICATION_KEYS: ReadonlySet<string> = new Set(MODULE_NOTIFICATION_CATEGORIES.map((c) => c.key));

export function categoryOf(key: string): ModuleNotificationCategory {
  const c = MODULE_NOTIFICATION_CATEGORIES.find((x) => x.key === key);
  if (!c) throw new Error(`Unknown module notification category ${key}`);
  return c;
}
