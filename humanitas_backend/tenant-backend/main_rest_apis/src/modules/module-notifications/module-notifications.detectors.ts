/**
 * What each ERP module notifies about. Event detectors look at recent changes (polled every minute,
 * each record sent once by its key); digest detectors list what needs attention today (sent once a day).
 */
import { DigestItem, ModuleEvent, humanize } from './module-notifications.rules';

export interface Queryable {
  query(sql: string, params?: unknown[]): Promise<any[]>;
}

export interface EventDetector {
  name: string;
  module: string;
  run(conn: Queryable): Promise<ModuleEvent[]>;
}

export interface DigestDetector {
  name: string;
  module: string;
  category: string;
  /** Where the digest opens. */
  deepLink: string;
  run(conn: Queryable, localToday: string): Promise<DigestItem[]>;
}

const RECENT = `now() - interval '2 days'`;
const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const money = (v: unknown, currency?: unknown): string => {
  const n = Number(v ?? 0);
  return `${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${currency ? ` ${currency}` : ''}`;
};

export const EVENT_DETECTORS: EventDetector[] = [
  // ── Accounting ───────────────────────────────────────────────────────────
  {
    name: 'accounting_events',
    module: 'accounting',
    async run(conn) {
      const out: ModuleEvent[] = [];
      const ev = (e: Omit<ModuleEvent, 'users'> & { users?: ModuleEvent['users'] }): ModuleEvent => ({ users: [], bundle: false, ...e });
      for (const r of await conn.query(
        `SELECT id, name, state, company_id, branch_id, closed_by,
                floor(extract(epoch FROM COALESCE(closed_at, created_at)))::bigint AS at
           FROM account_fiscal_periods WHERE closed_at > ${RECENT}`,
      )) {
        out.push(ev({ category: 'accounting_period_closed', key: `acc_period:${r.id}:${r.state}:${r.at}`, referenceId: r.id,
          title: `Fiscal period ${r.name} ${r.state === 'closed' ? 'closed' : 'reopened'}`,
          message: r.state === 'closed' ? 'No more entries can be posted in this period.' : 'Entries can be posted in this period again.',
          deepLink: '/accounting/fiscal-periods', permission: 'view_accounting', companyId: str(r.company_id), branchId: str(r.branch_id),
          exclude: [str(r.closed_by)] }));
      }
      for (const r of await conn.query(
        `SELECT id, name, last_entry_id, company_id, branch_id FROM account_recurring_entries
          WHERE last_posted_at > ${RECENT} AND last_entry_id IS NOT NULL`,
      )) {
        out.push(ev({ category: 'accounting_recurring_entry_posted', key: `acc_recurring:${r.last_entry_id}`, referenceId: r.id,
          title: `Recurring entry posted: ${r.name}`, message: 'The scheduled journal entry was posted.',
          deepLink: `/accounting/entries/${r.last_entry_id}`, permission: 'manage_recurring_entries', companyId: str(r.company_id), branchId: str(r.branch_id) }));
      }
      for (const r of await conn.query(
        `SELECT id, date::text AS date, gain_amount, loss_amount, company_id, branch_id, created_by FROM account_fx_revaluations
          WHERE created_at > ${RECENT} AND state = 'posted'`,
      )) {
        out.push(ev({ category: 'accounting_fx_revaluation_completed', key: `acc_fx:${r.id}`, referenceId: r.id,
          title: `FX revaluation posted for ${r.date}`, message: `Gain ${money(r.gain_amount, 'ETB')}, loss ${money(r.loss_amount, 'ETB')}.`,
          deepLink: '/accounting/fx-revaluation', permission: 'run_fx_revaluation', companyId: str(r.company_id), branchId: str(r.branch_id),
          exclude: [str(r.created_by)] }));
      }
      for (const r of await conn.query(
        `SELECT id, kind, period_label, amount_payable, company_id, branch_id, filed_by FROM tax_declarations
          WHERE filed_at > ${RECENT} AND state = 'filed'`,
      )) {
        out.push(ev({ category: 'accounting_tax_declaration_filed', key: `acc_taxdecl:${r.id}`, referenceId: r.id,
          title: `${String(r.kind).toUpperCase()} declaration filed${r.period_label ? ` (${r.period_label})` : ''}`,
          message: `Payable ${money(r.amount_payable, 'ETB')}.`, deepLink: '/accounting/tax-declarations', permission: 'view_accounting_reports',
          companyId: str(r.company_id), branchId: str(r.branch_id), exclude: [str(r.filed_by)] }));
      }
      for (const r of await conn.query(
        `SELECT id, file_name, status, vendor_name, error_message, company_id, branch_id, created_by FROM account_ocr_scans
          WHERE updated_at > ${RECENT} AND status IN ('completed', 'failed')`,
      )) {
        const ok = r.status === 'completed';
        out.push(ev({ category: 'accounting_ocr_scan_completed', key: `acc_ocr:${r.id}:${r.status}`, referenceId: r.id,
          title: ok ? `Bill read: ${r.vendor_name ?? r.file_name}` : `Bill could not be read: ${r.file_name}`,
          message: ok ? 'Check the lines and confirm the vendor bill.' : String(r.error_message ?? 'Try a clearer scan.'),
          deepLink: `/accounting/ocr`, permission: 'view_ocr_scans', companyId: str(r.company_id), branchId: str(r.branch_id), users: [str(r.created_by)] }));
      }
      return out;
    },
  },
  // ── Fleet ────────────────────────────────────────────────────────────────
  {
    name: 'fleet_alerts',
    module: 'fleet',
    async run(conn) {
      const rows = await conn.query(
        `SELECT a.id, a.vehicle_id, a.alert_type, a.severity::text AS severity, a.message, a.company_id, a.branch_id,
                COALESCE(v.plate, 'a vehicle') AS plate
           FROM fleet_alerts a LEFT JOIN fleet_vehicles v ON v.id = a.vehicle_id
          WHERE a.created_at > ${RECENT} AND a.resolved_at IS NULL
            AND a.severity::text <> 'info' AND a.alert_type <> 'document_expiry'
          ORDER BY a.created_at`,
      );
      return rows.map((r): ModuleEvent => {
        const critical = r.severity === 'critical';
        return {
          category: critical ? 'fleet_critical_alarm' : 'fleet_driving_alert',
          key: `fleet_alert:${r.id}`,
          referenceId: critical ? r.id : str(r.vehicle_id) ?? r.id,
          title: `${humanize(r.alert_type)} on ${r.plate}`,
          message: String(r.message ?? ''),
          deepLink: r.vehicle_id ? `/fleet/vehicles/${r.vehicle_id}` : '/fleet/alerts',
          users: [],
          permission: 'view_fleet_alerts',
          companyId: str(r.company_id),
          branchId: str(r.branch_id),
          bundle: !critical,
        };
      });
    },
  },
  {
    name: 'fleet_device_offline',
    module: 'fleet',
    async run(conn) {
      const rows = await conn.query(
        `SELECT d.id, d.vehicle_id, v.plate, d.company_id, d.branch_id,
                floor(extract(epoch FROM d.last_message_at))::bigint AS last_epoch,
                to_char(d.last_message_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS last_at
           FROM fleet_gps_devices d JOIN fleet_vehicles v ON v.id = d.vehicle_id
          WHERE d.status::text = 'authorized' AND v.status::text = 'active'
            AND d.last_message_at < now() - interval '15 minutes' AND d.last_message_at > ${RECENT}`,
      );
      return rows.map((r): ModuleEvent => ({
        category: 'fleet_device_offline',
        key: `fleet_offline:${r.id}:${r.last_epoch}`,
        referenceId: r.id,
        title: `Tracker on ${r.plate} is offline`,
        message: `No data since ${r.last_at}. Check the tracker's power and SIM.`,
        deepLink: `/fleet/vehicles/${r.vehicle_id}`,
        users: [],
        permission: 'view_gps_devices',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
  {
    name: 'fleet_timesheets',
    module: 'fleet',
    async run(conn) {
      const rows = await conn.query(
        `SELECT t.id, t.date::text AS date, t.hours, t.company_id, t.branch_id, t.created_by, COALESCE(v.plate, '') AS plate
           FROM fleet_rental_timesheets t LEFT JOIN fleet_vehicles v ON v.id = t.vehicle_id
          WHERE COALESCE(t.approved, false) = false AND t.created_at > ${RECENT}`,
      );
      return rows.map((r): ModuleEvent => ({
        category: 'fleet_timesheet_approval',
        key: `fleet_timesheet:${r.id}`,
        referenceId: r.id,
        title: `Timesheet to approve${r.plate ? ` for ${r.plate}` : ''}`,
        message: `${Number(r.hours ?? 0)} hours on ${r.date}`,
        deepLink: '/fleet/rentals/timesheets',
        users: [],
        permission: 'approve_rental_timesheets',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
        exclude: [r.created_by],
      }));
    },
  },
  // ── Purchasing ───────────────────────────────────────────────────────────
  {
    name: 'purchase_to_approve',
    module: 'purchasing',
    async run(conn) {
      const rows = await conn.query(
        `SELECT id, name, vendor_name, amount_total, currency, company_id, branch_id, updated_by
           FROM purchase_orders WHERE state = 'to_approve' AND updated_at > ${RECENT}`,
      );
      return rows.map((r): ModuleEvent => ({
        category: 'purchase_approval_request',
        key: `po_to_approve:${r.id}`,
        referenceId: r.id,
        title: `${r.name} waits for your approval`,
        message: `${r.vendor_name ?? 'Vendor'}: ${money(r.amount_total, r.currency)}`,
        deepLink: `/purchasing/orders/${r.id}`,
        users: [],
        permission: 'approve_purchase_orders',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
        exclude: [r.updated_by],
      }));
    },
  },
  {
    // Make-to-order sales bought from a vendor, and those that cannot be bought (no vendor), and
    // consumed consignment stock put on a vendor bill (featureslist §3).
    name: 'purchase_bridges',
    module: 'purchasing',
    async run(conn) {
      const out: ModuleEvent[] = [];
      for (const r of await conn.query(
        `SELECT l.id, p.name AS product, l.quantity, so.id AS so_id, so.name AS so_name, so.company_id, so.branch_id
           FROM sales_order_lines l
           JOIN sales_orders so ON so.id = l.order_id
           JOIN products p ON p.id = l.product_id
           JOIN inventory_stock_routes sr ON sr.product_id = l.product_id AND sr.is_active AND sr.route_type = 'make_to_order'
          WHERE so.state IN ('sale', 'done') AND COALESCE(so.confirmed_at, so.updated_at) > ${RECENT}
            AND sr.vendor_contact_id IS NULL
            AND NOT EXISTS (SELECT 1 FROM purchase_order_lines pol WHERE pol.sale_line_id = l.id)
            AND NOT EXISTS (SELECT 1 FROM product_vendor_prices vp WHERE vp.product_id = l.product_id)`,
      )) {
        out.push({ category: 'purchase_mto_needs_vendor', key: `mto_no_vendor:${r.id}`, referenceId: r.so_id,
          title: `${r.product} needs a vendor`,
          message: `${r.so_name} is made to order (${Number(r.quantity)}), but the product has no vendor price, so nothing was ordered. Add a vendor price, then create the request for quotation.`,
          deepLink: `/sales/orders/${r.so_id}`, users: [], permission: 'edit_vendor_prices', companyId: str(r.company_id), branchId: str(r.branch_id) });
      }
      for (const r of await conn.query(
        `SELECT po.id, po.name, po.vendor_name, so.id AS so_id, so.name AS so_name, po.company_id, po.branch_id
           FROM purchase_order_lines pol
           JOIN purchase_orders po ON po.id = pol.order_id
           JOIN sales_order_lines sol ON sol.id = pol.sale_line_id
           JOIN sales_orders so ON so.id = sol.order_id
          WHERE pol.created_at > ${RECENT}
          GROUP BY po.id, po.name, po.vendor_name, so.id, so.name, po.company_id, po.branch_id`,
      )) {
        out.push({ category: 'purchase_mto_rfq_created', key: `mto_rfq:${r.id}:${r.so_id}`, referenceId: r.id,
          title: `${r.name} to ${r.vendor_name ?? 'the vendor'} for ${r.so_name}`,
          message: `Make-to-order goods for ${r.so_name} were added to ${r.name}. Check it and send it to the vendor.`,
          deepLink: `/purchasing/orders/${r.id}`, users: [], permission: 'view_purchase_orders', companyId: str(r.company_id), branchId: str(r.branch_id) });
      }
      for (const r of await conn.query(
        `SELECT b.id, b.vendor_name, b.company_id, b.branch_id, count(*)::int AS n
           FROM vendor_bill_lines bl
           JOIN vendor_bills b ON b.id = bl.bill_id
           JOIN inventory_consignment_consumptions c ON c.bill_line_id = bl.id
          WHERE bl.created_at > ${RECENT} AND b.state = 'draft'
          GROUP BY b.id, b.vendor_name, b.company_id, b.branch_id`,
      )) {
        out.push({ category: 'consignment_bill_created', key: `consign_bill:${r.id}`, referenceId: r.id,
          title: `Consignment bill to ${r.vendor_name ?? 'the vendor'}`,
          message: `Consumed consignment stock (${r.n} line${r.n === 1 ? '' : 's'}) is on a draft vendor bill. Check it and post it.`,
          deepLink: `/invoicing/bills/${r.id}`, users: [], permission: 'view_vendor_bills', companyId: str(r.company_id), branchId: str(r.branch_id) });
      }
      return out;
    },
  },
  {
    name: 'purchase_received',
    module: 'purchasing',
    async run(conn) {
      const rows = await conn.query(
        `SELECT t.id AS transfer_id, t.name AS transfer_name, t.updated_by, po.id, po.name, po.vendor_name,
                po.buyer_id, po.created_by, po.company_id, po.branch_id
           FROM purchase_order_receipts r
           JOIN inventory_transfers t ON t.id = r.transfer_id
           JOIN purchase_orders po ON po.id = r.purchase_order_id
          WHERE t.state = 'done' AND t.done_date > ${RECENT}`,
      );
      return rows.map((r): ModuleEvent => ({
        category: 'purchase_goods_received',
        key: `po_received:${r.transfer_id}`,
        referenceId: r.id,
        title: `Goods received for ${r.name}`,
        message: `${r.transfer_name} from ${r.vendor_name ?? 'the vendor'} is done`,
        deepLink: `/purchasing/orders/${r.id}`,
        users: [r.buyer_id, r.created_by],
        permission: null,
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
        exclude: [r.updated_by],
      }));
    },
  },
  {
    name: 'purchase_match_exception',
    module: 'purchasing',
    async run(conn) {
      const rows = await conn.query(
        `SELECT id, name, vendor_name, match_note, company_id, branch_id, created_by
           FROM vendor_bills WHERE match_state = 'exception' AND state <> 'cancel' AND updated_at > ${RECENT}`,
      );
      return rows.map((r): ModuleEvent => ({
        category: 'purchase_match_exception',
        key: `bill_match:${r.id}`,
        referenceId: r.id,
        title: `${r.name || 'Vendor bill'} differs from its order`,
        message: `${r.vendor_name ?? 'Vendor'}: ${r.match_note || 'price or quantity does not match the order or receipt'}`,
        deepLink: `/invoicing/bills/${r.id}`,
        users: [r.created_by],
        permission: 'post_vendor_bills',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
  // ── Sales ────────────────────────────────────────────────────────────────
  {
    name: 'sales_confirmed',
    module: 'sales',
    async run(conn) {
      const rows = await conn.query(
        `SELECT id, name, customer_name, amount_total, currency, salesperson_id, updated_by, company_id, branch_id
           FROM sales_orders WHERE state = 'sale' AND confirmed_at > ${RECENT} AND salesperson_id IS NOT NULL`,
      );
      return rows.map((r): ModuleEvent => ({
        category: 'sales_order_confirmed',
        key: `so_confirmed:${r.id}`,
        referenceId: r.id,
        title: `${r.name} is confirmed`,
        message: `${r.customer_name ?? 'Customer'}: ${money(r.amount_total, r.currency)}`,
        deepLink: `/sales/orders/${r.id}`,
        users: [r.salesperson_id],
        permission: null,
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
        exclude: [r.updated_by],
      }));
    },
  },
  {
    name: 'sales_delivered',
    module: 'sales',
    async run(conn) {
      const rows = await conn.query(
        `SELECT t.id AS transfer_id, t.name AS transfer_name, t.updated_by, so.id, so.name, so.customer_name,
                so.salesperson_id, so.company_id, so.branch_id
           FROM sale_order_deliveries d
           JOIN inventory_transfers t ON t.id = d.transfer_id
           JOIN sales_orders so ON so.id = d.sale_order_id
          WHERE t.state = 'done' AND t.done_date > ${RECENT} AND so.salesperson_id IS NOT NULL`,
      );
      return rows.map((r): ModuleEvent => ({
        category: 'sales_delivery_done',
        key: `so_delivered:${r.transfer_id}`,
        referenceId: r.id,
        title: `${r.name} delivered`,
        message: `${r.transfer_name} to ${r.customer_name ?? 'the customer'} is done`,
        deepLink: `/sales/orders/${r.id}`,
        users: [r.salesperson_id],
        permission: null,
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
        exclude: [r.updated_by],
      }));
    },
  },
  // ── Invoicing ────────────────────────────────────────────────────────────
  {
    name: 'invoice_payments',
    module: 'invoicing',
    async run(conn) {
      const rows = await conn.query(
        `SELECT p.id, p.amount, p.currency, p.created_by, i.id AS invoice_id, i.name, i.customer_name,
                i.salesperson_id, i.company_id, i.branch_id
           FROM invoice_payments p JOIN invoices i ON i.id = p.invoice_id
          WHERE p.created_at > ${RECENT} AND p.state = 'posted' AND p.cancelled_at IS NULL AND i.salesperson_id IS NOT NULL`,
      );
      return rows.map((r): ModuleEvent => ({
        category: 'invoice_payment_received',
        key: `inv_payment:${r.id}`,
        referenceId: r.invoice_id,
        title: `Payment received for ${r.name || 'an invoice'}`,
        message: `${r.customer_name ?? 'Customer'} paid ${money(r.amount, r.currency)}`,
        deepLink: `/invoicing/invoices/${r.invoice_id}`,
        users: [r.salesperson_id],
        permission: null,
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
        exclude: [r.created_by],
      }));
    },
  },
  {
    name: 'einvoice_failed',
    module: 'invoicing',
    async run(conn) {
      const invoices = await conn.query(
        `SELECT id, name, eims_status, eims_error_code, eims_error_message, posted_by, company_id, branch_id
           FROM invoices
          WHERE eims_status IN ('failed', 'refused') AND COALESCE(posted_at, updated_at) > now() - interval '30 days'`,
      );
      const receipts = await conn.query(
        `SELECT p.id, p.name, p.eims_status, p.eims_error_code, p.eims_error_message, p.created_by, p.invoice_id,
                p.company_id, p.branch_id
           FROM invoice_payments p
          WHERE p.eims_status IN ('failed', 'refused') AND p.created_at > now() - interval '30 days'`,
      );
      const event = (r: any, kind: 'invoice' | 'receipt', invoiceId: string, user: unknown): ModuleEvent => ({
        category: 'einvoice_send_failed',
        key: `eims:${kind}:${r.id}:${r.eims_status}:${r.eims_error_code ?? ''}`,
        referenceId: invoiceId,
        title: `MoR did not accept ${kind === 'invoice' ? 'invoice' : 'receipt'} ${r.name || ''}`.trim(),
        message: String(r.eims_error_message || (r.eims_status === 'refused' ? 'Refused by MoR' : 'Could not be sent to MoR')).slice(0, 300),
        deepLink: `/invoicing/invoices/${invoiceId}`,
        users: [str(user)],
        permission: 'manage_einvoicing',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      });
      return [
        ...invoices.map((r: any) => event(r, 'invoice', r.id, r.posted_by)),
        ...receipts.map((r: any) => event(r, 'receipt', r.invoice_id, r.created_by)),
      ];
    },
  },
  {
    name: 'einvoice_cancel_approval',
    module: 'invoicing',
    async run(conn) {
      const rows = await conn.query(
        `SELECT r.id, r.number, r.requested_by, r.company_id, r.branch_id, cardinality(r.invoice_ids) AS n, u.full_name AS requested_by_name
           FROM eims_cancel_requests r LEFT JOIN users u ON u.id = r.requested_by
          WHERE r.state = 'pending' AND r.created_at > now() - interval '30 days'`,
      ).catch(() => []);
      return rows.map((r: any): ModuleEvent => ({
        category: 'einvoice_cancel_approval',
        key: `eims:cancel-request:${r.id}`,
        referenceId: r.id,
        title: `Cancellation at MoR to approve: ${r.number}`,
        message: `${r.requested_by_name ?? 'Someone'} asked to cancel ${r.n} document${Number(r.n) === 1 ? '' : 's'} at MoR`,
        deepLink: '/settings/e-invoicing?tab=cancellations',
        users: [],
        permission: 'approve_einvoice_cancellations',
        // The person who asked does not approve it.
        exclude: [r.requested_by],
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
  // ── Inventory ────────────────────────────────────────────────────────────
  {
    name: 'inventory_assigned',
    module: 'inventory',
    async run(conn) {
      const rows = await conn.query(
        `SELECT id, name, transfer_type, partner_name, responsible_user_id, updated_by, created_by, company_id, branch_id
           FROM inventory_transfers
          WHERE responsible_user_id IS NOT NULL AND state IN ('draft', 'waiting', 'ready', 'in_progress')
            AND updated_at > ${RECENT}`,
      );
      return rows
        .filter((r: any) => r.responsible_user_id !== (r.updated_by ?? r.created_by))
        .map((r: any): ModuleEvent => ({
          category: 'inventory_transfer_assigned',
          key: `transfer_assigned:${r.id}:${r.responsible_user_id}`,
          referenceId: r.id,
          title: `${r.name} assigned to you`,
          message: `${humanize(r.transfer_type)}${r.partner_name ? ` · ${r.partner_name}` : ''}`,
          deepLink: `/inventory/transfers`,
          users: [r.responsible_user_id],
          permission: null,
          companyId: str(r.company_id),
          branchId: str(r.branch_id),
        }));
    },
  },
  {
    name: 'inventory_count_approval',
    module: 'inventory',
    async run(conn) {
      const rows = await conn.query(
        `SELECT id, name, state, updated_by, company_id, branch_id
           FROM inventory_counts WHERE state IN ('review', 'approval') AND updated_at > now() - interval '7 days'`,
      );
      return rows.map((r: any): ModuleEvent => ({
        category: 'inventory_count_approval',
        key: `count:${r.id}:${r.state}`,
        referenceId: r.id,
        title: `Stock count ${r.name} waits for ${r.state === 'approval' ? 'second approval' : 'review'}`,
        message: 'Check the differences and post or send it back.',
        deepLink: `/inventory/stocktakes`,
        users: [],
        permission: 'approve_stocktakes',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
        exclude: [r.updated_by],
      }));
    },
  },
  // ── CRM ──────────────────────────────────────────────────────────────────
  {
    name: 'crm_assigned',
    module: 'crm',
    async run(conn) {
      const leads = await conn.query(
        `SELECT id, COALESCE(NULLIF(title, ''), person_name, company_name, code) AS label, owner_id,
                COALESCE(updated_by, created_by) AS by_user, company_id, branch_id
           FROM crm_leads
          WHERE owner_id IS NOT NULL AND COALESCE(is_active, true) AND status NOT IN ('converted', 'lost')
            AND updated_at > ${RECENT}`,
      );
      const opps = await conn.query(
        `SELECT id, COALESCE(NULLIF(name, ''), code) AS label, owner_id, expected_revenue, currency,
                COALESCE(updated_by, created_by) AS by_user, company_id, branch_id
           FROM crm_opportunities
          WHERE owner_id IS NOT NULL AND COALESCE(is_active, true) AND status = 'open' AND updated_at > ${RECENT}`,
      );
      const mk = (r: any, kind: 'lead' | 'opportunity'): ModuleEvent => ({
        category: 'crm_assigned',
        key: `crm_${kind}:${r.id}:${r.owner_id}`,
        referenceId: r.id,
        title: `${kind === 'lead' ? 'Lead' : 'Opportunity'} assigned to you: ${r.label ?? ''}`.trim(),
        message: kind === 'opportunity' && r.expected_revenue ? `Expected ${money(r.expected_revenue, r.currency)}` : 'Open it to plan the next step.',
        deepLink: kind === 'lead' ? `/crm/leads` : `/crm/opportunities`,
        users: [r.owner_id],
        permission: null,
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
        exclude: [r.by_user],
      });
      return [
        ...leads.filter((r: any) => r.by_user && r.by_user !== r.owner_id).map((r: any) => mk(r, 'lead')),
        ...opps.filter((r: any) => r.by_user && r.by_user !== r.owner_id).map((r: any) => mk(r, 'opportunity')),
      ];
    },
  },
  // ── Manufacturing (MRP) ─────────────────────────────────────────────────
  {
    name: 'manufacturing_order_ready',
    module: 'manufacturing',
    async run(conn) {
      const rows = await conn.query(
        `SELECT mo.id, mo.name, mo.product_id, p.name AS product_name, mo.quantity,
                mo.company_id, mo.branch_id, mo.created_by
           FROM mrp_manufacturing_orders mo JOIN products p ON p.id = mo.product_id
          WHERE mo.state = 'confirmed' AND mo.updated_at > ${RECENT}
          ORDER BY mo.updated_at`,
      );
      return rows.map((r: any): ModuleEvent => ({
        category: 'manufacturing_order_ready',
        key: `mo_ready:${r.id}`,
        referenceId: r.id,
        title: `${r.name} confirmed — ${r.product_name}`,
        message: `${r.quantity} units ready to start production.`,
        deepLink: `/manufacturing/orders/${r.id}`,
        users: [],
        permission: 'view_manufacturing_orders',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
  {
    name: 'manufacturing_order_completed',
    module: 'manufacturing',
    async run(conn) {
      const rows = await conn.query(
        `SELECT mo.id, mo.name, mo.product_id, p.name AS product_name, mo.quantity_produced,
                mo.company_id, mo.branch_id
           FROM mrp_manufacturing_orders mo JOIN products p ON p.id = mo.product_id
          WHERE mo.state = 'done' AND mo.date_finished > ${RECENT}
          ORDER BY mo.date_finished`,
      );
      return rows.map((r: any): ModuleEvent => ({
        category: 'manufacturing_order_completed',
        key: `mo_done:${r.id}`,
        referenceId: r.id,
        title: `${r.name} completed — ${r.product_name}`,
        message: `${r.quantity_produced} units produced.`,
        deepLink: `/manufacturing/orders/${r.id}`,
        users: [],
        permission: 'view_manufacturing_orders',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
  {
    name: 'manufacturing_quality_failed',
    module: 'manufacturing',
    async run(conn) {
      if (!(await conn.query(`SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename='mrp_quality_checks' LIMIT 1`)).length) return [];
      const rows = await conn.query(
        `SELECT qc.id, qc.mo_id, mo.name AS mo_name, cp.name AS check_name,
                qc.company_id, qc.branch_id, qc.checked_by
           FROM mrp_quality_checks qc
           JOIN mrp_quality_control_points cp ON cp.id = qc.control_point_id
           LEFT JOIN mrp_manufacturing_orders mo ON mo.id = qc.mo_id
          WHERE qc.result = 'fail' AND qc.checked_at > ${RECENT}`,
      );
      return rows.map((r: any): ModuleEvent => ({
        category: 'manufacturing_quality_failed',
        key: `qc_fail:${r.id}`,
        referenceId: r.mo_id ?? r.id,
        title: `Quality check failed: ${r.check_name}`,
        message: r.mo_name ? `On ${r.mo_name}. Review and decide.` : 'Review the check and decide.',
        deepLink: `/manufacturing/quality`,
        users: [],
        permission: 'view_quality_checks',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
  {
    name: 'manufacturing_work_order_assigned',
    module: 'manufacturing',
    async run(conn) {
      const rows = await conn.query(
        `SELECT wo.id, wo.name, wo.operator_id, mo.name AS mo_name,
                wo.company_id, wo.branch_id
           FROM mrp_work_orders wo
           JOIN mrp_manufacturing_orders mo ON mo.id = wo.mo_id
          WHERE wo.operator_id IS NOT NULL AND wo.state IN ('pending', 'ready')
            AND wo.created_at > ${RECENT}`,
      );
      return rows.map((r: any): ModuleEvent => ({
        category: 'manufacturing_work_order_assigned',
        key: `wo_assigned:${r.id}:${r.operator_id}`,
        referenceId: r.id,
        title: `Work order assigned: ${r.name}`,
        message: `On ${r.mo_name}. Open it to begin.`,
        deepLink: `/manufacturing/work-orders`,
        users: [r.operator_id],
        permission: null,
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
  // ── Manufacturing machine-down alerts ────────────────────────────────────
  {
    name: 'manufacturing_machine_down',
    module: 'manufacturing',
    async run(conn) {
      if (!(await conn.query(`SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename='mrp_machine_down_events' LIMIT 1`)).length) return [];
      const rows = await conn.query(
        `SELECT mde.id, mde.equipment_id, mde.work_center_id, mde.reported_by, mde.description,
                mde.notified_user_id, mde.company_id, mde.branch_id,
                e.name AS equipment_name, wc.name AS work_center_name
           FROM mrp_machine_down_events mde
           JOIN mrp_equipment e ON e.id = mde.equipment_id
           LEFT JOIN mrp_work_centers wc ON wc.id = mde.work_center_id
          WHERE mde.created_at > ${RECENT}
          ORDER BY mde.created_at`,
      );
      return rows.map((r: any): ModuleEvent => ({
        category: 'manufacturing_machine_down',
        key: `machine_down:${r.id}`,
        referenceId: r.equipment_id,
        title: `Machine down: ${r.equipment_name}${r.work_center_name ? ` at ${r.work_center_name}` : ''}`,
        message: String(r.description ?? '').slice(0, 200),
        deepLink: `/manufacturing/maintenance/equipment/${r.equipment_id}`,
        users: r.notified_user_id ? [r.notified_user_id] : [],
        permission: 'view_equipment',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
        exclude: [str(r.reported_by)],
      }));
    },
  },
  // ── Manufacturing excise posted ─────────────────────────────────────────
  {
    name: 'manufacturing_excise_posted',
    module: 'manufacturing',
    async run(conn) {
      if (!(await conn.query(`SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename='mrp_manufacturing_orders' LIMIT 1`)).length) return [];
      const rows = await conn.query(
        `SELECT mo.id, mo.name, mo.excise_amount, mo.company_id, mo.branch_id, mo.updated_by
           FROM mrp_manufacturing_orders mo
          WHERE mo.excise_amount > 0 AND mo.updated_at > ${RECENT}
          ORDER BY mo.updated_at`,
      );
      return rows.filter((r: any) => r.excise_amount > 0).map((r: any): ModuleEvent => ({
        category: 'manufacturing_excise_posted',
        key: `excise_posted:${r.id}`,
        referenceId: r.id,
        title: `Excise tax recorded: ${r.name}`,
        message: `Excise ${Number(r.excise_amount).toFixed(2)} on ${r.name} (booked to Excise tax payable when Accounting is on)`,
        deepLink: `/manufacturing/orders/${r.id}`,
        users: [],
        permission: 'view_manufacturing_orders',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
        exclude: r.updated_by ? [str(r.updated_by)] : [],
      }));
    },
  },
  // ── IoT alerts ──────────────────────────────────────────────────────────
  {
    name: 'manufacturing_iot_alert',
    module: 'manufacturing',
    async run(conn) {
      if (!(await conn.query(`SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename='mrp_iot_alerts' LIMIT 1`)).length) return [];
      const rows = await conn.query(
        `SELECT a.id, a.message, a.severity, a.metric, a.actual_value, d.name AS device_name, a.company_id, a.branch_id
           FROM mrp_iot_alerts a LEFT JOIN mrp_iot_devices d ON d.id = a.device_id
          WHERE a.acknowledged = false AND a.created_at > ${RECENT}
          ORDER BY a.created_at`,
      );
      return rows.map((r: any): ModuleEvent => ({
        category: 'manufacturing_iot_alert',
        key: `iot_alert:${r.id}`,
        referenceId: r.id,
        title: `IoT Alert: ${r.device_name ?? 'Unknown device'} (${r.severity})`,
        message: r.message || `${r.metric} = ${r.actual_value}`,
        deepLink: '/manufacturing/iot/alerts',
        users: [],
        permission: 'view_iot_alerts',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
        exclude: [],
      }));
    },
  },
  // ── Calibration due ─────────────────────────────────────────────────────
  {
    name: 'manufacturing_calibration_due',
    module: 'manufacturing',
    async run(conn) {
      if (!(await conn.query(`SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename='mrp_calibration_records' LIMIT 1`)).length) return [];
      const rows = await conn.query(
        `SELECT c.id, c.next_calibration, e.name AS equipment_name, c.company_id, c.branch_id
           FROM mrp_calibration_records c LEFT JOIN mrp_equipment e ON e.id = c.equipment_id
          WHERE c.next_calibration IS NOT NULL AND c.next_calibration <= (CURRENT_DATE + interval '7 days')
                AND c.next_calibration >= CURRENT_DATE
          ORDER BY c.next_calibration`,
      );
      return rows.map((r: any): ModuleEvent => ({
        category: 'manufacturing_calibration_due',
        key: `cal_due:${r.id}`,
        referenceId: r.id,
        title: `Calibration due: ${r.equipment_name ?? 'Equipment'}`,
        message: `Calibration due by ${r.next_calibration}`,
        deepLink: '/manufacturing/compliance/calibration-records',
        users: [],
        permission: 'view_calibration_records',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
        exclude: [],
      }));
    },
  },
  // ── Environmental monitoring out-of-limits ─────────────────────────────
  {
    name: 'manufacturing_env_out_of_limits',
    module: 'manufacturing',
    async run(conn) {
      if (!(await conn.query(`SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename='mrp_environmental_monitoring' LIMIT 1`)).length) return [];
      const rows = await conn.query(
        `SELECT e.id, e.location, e.monitoring_type, e.reading_value, e.unit, e.company_id, e.branch_id
           FROM mrp_environmental_monitoring e
          WHERE e.result = 'out_of_limits' AND e.created_at > ${RECENT}
          ORDER BY e.created_at`,
      );
      return rows.map((r: any): ModuleEvent => ({
        category: 'manufacturing_env_out_of_limits',
        key: `env_ool:${r.id}`,
        referenceId: r.id,
        title: `Out of limits: ${r.location} (${r.monitoring_type})`,
        message: `Reading ${r.reading_value}${r.unit ? ' ' + r.unit : ''} is out of limits at ${r.location}`,
        deepLink: '/manufacturing/compliance/environmental-monitoring',
        users: [],
        permission: 'view_environmental_monitoring',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
        exclude: [],
      }));
    },
  },
  // ── Product registration expiring ──────────────────────────────────────
  {
    name: 'manufacturing_registration_expiring',
    module: 'manufacturing',
    async run(conn) {
      if (!(await conn.query(`SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename='mrp_product_registrations' LIMIT 1`)).length) return [];
      const rows = await conn.query(
        `SELECT r.id, r.registration_number, r.registration_type, r.expires_at, p.name AS product_name, r.company_id, r.branch_id
           FROM mrp_product_registrations r LEFT JOIN products p ON p.id = r.product_id
          WHERE r.expires_at IS NOT NULL AND r.expires_at <= (CURRENT_DATE + interval '30 days')
                AND r.expires_at >= CURRENT_DATE AND r.status NOT IN ('expired', 'suspended')
          ORDER BY r.expires_at`,
      );
      return rows.map((r: any): ModuleEvent => ({
        category: 'manufacturing_registration_expiring',
        key: `reg_expiring:${r.id}`,
        referenceId: r.id,
        title: `Registration expiring: ${r.product_name ?? r.registration_number}`,
        message: `${r.registration_type} registration ${r.registration_number ?? ''} expires ${r.expires_at}`,
        deepLink: '/manufacturing/compliance/product-registrations',
        users: [],
        permission: 'view_product_registrations',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
        exclude: [],
      }));
    },
  },
  // ── Effluent non-compliance ────────────────────────────────────────────
  {
    name: 'manufacturing_effluent_non_compliant',
    module: 'manufacturing',
    async run(conn) {
      if (!(await conn.query(`SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename='mrp_effluent_logs' LIMIT 1`)).length) return [];
      const rows = await conn.query(
        `SELECT e.id, e.effluent_type, e.parameter, e.measured_value, e.permitted_limit, e.company_id, e.branch_id
           FROM mrp_effluent_logs e
          WHERE e.compliant = false AND e.created_at > ${RECENT}
          ORDER BY e.created_at`,
      );
      return rows.map((r: any): ModuleEvent => ({
        category: 'manufacturing_effluent_non_compliant',
        key: `effluent_nc:${r.id}`,
        referenceId: r.id,
        title: `Effluent non-compliant: ${r.effluent_type}`,
        message: `${r.parameter ?? r.effluent_type}: ${r.measured_value} exceeds limit ${r.permitted_limit}`,
        deepLink: '/manufacturing/parks/effluent-logs',
        users: [],
        permission: 'view_effluent_logs',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
        exclude: [],
      }));
    },
  },
  // ── AI run completed ───────────────────────────────────────────────────
  {
    name: 'manufacturing_ai_run_completed',
    module: 'manufacturing',
    async run(conn) {
      if (!(await conn.query(`SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename='mrp_ai_planning_runs' LIMIT 1`)).length) return [];
      const planRows = await conn.query(
        `SELECT id, run_type, status, company_id, branch_id, requested_by
           FROM mrp_ai_planning_runs
          WHERE status IN ('completed', 'failed') AND completed_at > ${RECENT}
          ORDER BY completed_at`,
      );
      const qualRows = await conn.query(
        `SELECT id, analysis_type AS run_type, status, company_id, branch_id, requested_by
           FROM mrp_ai_quality_analyses
          WHERE status IN ('completed', 'failed') AND completed_at > ${RECENT}
          ORDER BY completed_at`,
      );
      return [...planRows, ...qualRows].map((r: any): ModuleEvent => ({
        category: 'manufacturing_ai_run_completed',
        key: `ai_run:${r.id}`,
        referenceId: r.id,
        title: `AI ${humanize(r.run_type)} ${r.status}`,
        message: `AI ${humanize(r.run_type)} run ${r.status}`,
        deepLink: '/manufacturing/ai/planning',
        users: r.requested_by ? [str(r.requested_by)] : [],
        permission: 'view_ai_planning',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
        exclude: [],
      }));
    },
  },
];

export const DIGEST_DETECTORS: DigestDetector[] = [
  {
    name: 'accounting_budget_exceeded',
    module: 'accounting',
    category: 'accounting_budget_exceeded',
    deepLink: '/accounting/budgets',
    async run(conn, today) {
      const rows = await conn.query(
        `SELECT b.name AS budget, a.code, a.name AS account, l.planned_amount, l.company_id, l.branch_id,
                COALESCE((SELECT SUM(i.debit - i.credit) FROM journal_items i JOIN journal_entries e ON e.id = i.entry_id AND e.state = 'posted'
                           WHERE i.account_id = l.account_id AND e.entry_date BETWEEN COALESCE(l.date_from, b.date_from) AND COALESCE(l.date_to, b.date_to)
                             AND (e.company_id IS NOT DISTINCT FROM l.company_id OR l.company_id IS NULL)), 0) AS actual
           FROM account_budget_lines l JOIN account_budgets b ON b.id = l.budget_id JOIN account_accounts a ON a.id = l.account_id
          WHERE b.state NOT IN ('draft', 'cancelled') AND $1::date BETWEEN b.date_from AND b.date_to AND l.planned_amount > 0`,
        [today],
      );
      return rows.filter((r: any) => Number(r.actual) > Number(r.planned_amount)).map((r: any): DigestItem => ({
        category: 'accounting_budget_exceeded',
        label: `${r.budget}: ${r.code} ${r.account} at ${money(r.actual)} of ${money(r.planned_amount)}`,
        users: [],
        permission: 'manage_accounting_budgets',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
  {
    name: 'fleet_maintenance_due',
    module: 'fleet',
    category: 'fleet_maintenance_due',
    deepLink: '/fleet/maintenance',
    async run(conn) {
      const rows = await conn.query(
        `SELECT p.name, v.plate, p.status::text AS status, p.company_id, p.branch_id
           FROM fleet_maintenance_plans p JOIN fleet_vehicles v ON v.id = p.vehicle_id
          WHERE p.status::text IN ('overdue', 'due_today', 'due_soon') AND v.status::text = 'active'
          ORDER BY (p.status::text = 'overdue') DESC, v.plate`,
      );
      return rows.map((r: any): DigestItem => ({
        category: 'fleet_maintenance_due',
        label: `${r.plate} ${r.name}${r.status === 'overdue' ? ' (overdue)' : r.status === 'due_today' ? ' (today)' : ''}`,
        users: [],
        permission: 'view_maintenance',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
  {
    name: 'fleet_document_expiry',
    module: 'fleet',
    category: 'fleet_document_expiry',
    deepLink: '/fleet/vehicles',
    async run(conn, today) {
      const rows = await conn.query(
        `SELECT d.name, d.document_type::text AS document_type, d.expiry_date::text AS expiry, COALESCE(v.plate, '') AS plate,
                d.company_id, d.branch_id
           FROM fleet_documents d LEFT JOIN fleet_vehicles v ON v.id = d.vehicle_id
          WHERE d.expiry_date IS NOT NULL
            AND d.expiry_date <= $1::date + COALESCE(d.alert_days_before, 30)
            AND d.expiry_date >= $1::date - 7
            AND (v.id IS NULL OR v.status::text = 'active')
          ORDER BY d.expiry_date`,
        [today],
      );
      return rows.map((r: any): DigestItem => ({
        category: 'fleet_document_expiry',
        label: `${r.plate ? `${r.plate} ` : ''}${r.name || humanize(r.document_type)} (${r.expiry < today ? 'expired' : 'expires'} ${r.expiry})`,
        users: [],
        permission: 'view_fleet_documents',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
  {
    name: 'fleet_rental_return',
    module: 'fleet',
    category: 'fleet_rental_return',
    deepLink: '/fleet/rentals',
    async run(conn) {
      const rows = await conn.query(
        `SELECT COALESCE(v.plate, 'Vehicle') AS plate, b.end_date < now() AS late, b.created_by, b.company_id, b.branch_id
           FROM fleet_rental_bookings b LEFT JOIN fleet_vehicles v ON v.id = b.vehicle_id
          WHERE b.status::text = 'checked_out' AND b.actual_end IS NULL AND b.end_date < now() + interval '1 day'
          ORDER BY b.end_date`,
      );
      return rows.map((r: any): DigestItem => ({
        category: 'fleet_rental_return',
        label: `${r.plate}${r.late ? ' (late)' : ''}`,
        users: [r.created_by],
        permission: 'view_rentals',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
  {
    name: 'purchase_bill_due',
    module: 'purchasing',
    category: 'purchase_bill_due',
    deepLink: '/invoicing/bills',
    async run(conn, today) {
      const rows = await conn.query(
        `SELECT name, vendor_name, due_date::text AS due, amount_residual, currency, company_id, branch_id
           FROM vendor_bills
          WHERE state = 'posted' AND payment_state IN ('not_paid', 'partial') AND due_date <= $1::date + 3
          ORDER BY due_date`,
        [today],
      );
      return rows.map((r: any): DigestItem => ({
        category: 'purchase_bill_due',
        label: `${r.name || 'Bill'} ${r.vendor_name ?? ''} ${money(r.amount_residual, r.currency)} (${r.due < today ? 'overdue' : `due ${r.due}`})`.replace(/\s+/g, ' '),
        users: [],
        permission: 'post_vendor_bills',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
  {
    name: 'invoice_overdue',
    module: 'invoicing',
    category: 'invoice_overdue',
    deepLink: '/invoicing/invoices',
    async run(conn, today) {
      const rows = await conn.query(
        `SELECT name, customer_name, amount_residual, currency, salesperson_id, company_id, branch_id
           FROM invoices
          WHERE state = 'posted' AND payment_state IN ('not_paid', 'partial') AND due_date < $1::date
          ORDER BY due_date`,
        [today],
      );
      return rows.map((r: any): DigestItem => ({
        category: 'invoice_overdue',
        label: `${r.name || 'Invoice'} ${r.customer_name ?? ''} ${money(r.amount_residual, r.currency)}`.replace(/\s+/g, ' '),
        users: [r.salesperson_id],
        permission: 'post_invoices',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
  {
    name: 'inventory_low_stock',
    module: 'inventory',
    category: 'inventory_low_stock',
    deepLink: '/inventory/replenishment',
    async run(conn, today) {
      const rows = await conn.query(
        `SELECT COALESCE(p.name, 'Product') AS product, COALESCE(w.short_name, w.name, '') AS warehouse, w.manager_id,
                op.min_qty, COALESCE(s.free, 0) AS free, op.company_id, op.branch_id
           FROM inventory_orderpoints op
           JOIN products p ON p.id = op.product_id
           LEFT JOIN inventory_warehouses w ON w.id = op.warehouse_id
           LEFT JOIN LATERAL (
             SELECT SUM(COALESCE(soh.free_quantity, 0)) AS free FROM inventory_stock_on_hand soh
              WHERE soh.product_id = op.product_id AND soh.warehouse_id IS NOT DISTINCT FROM op.warehouse_id
                AND COALESCE(soh.usage, 'internal') = 'internal'
           ) s ON true
          WHERE COALESCE(op.is_active, true) AND (op.snoozed_until IS NULL OR op.snoozed_until < $1::date)
            AND COALESCE(s.free, 0) <= COALESCE(op.min_qty, 0)
          ORDER BY w.name, p.name`,
        [today],
      );
      return rows.map((r: any): DigestItem => ({
        category: 'inventory_low_stock',
        label: `${r.product}${r.warehouse ? ` @ ${r.warehouse}` : ''} (${Number(r.free)} / min ${Number(r.min_qty)})`,
        users: [r.manager_id],
        permission: 'order_replenishment',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
  {
    name: 'inventory_transfer_late',
    module: 'inventory',
    category: 'inventory_transfer_late',
    deepLink: '/inventory/transfers',
    async run(conn, today) {
      const rows = await conn.query(
        `SELECT name, scheduled_date::date::text AS scheduled, responsible_user_id, company_id, branch_id
           FROM inventory_transfers
          WHERE state IN ('draft', 'waiting', 'ready', 'in_progress') AND scheduled_date::date < $1::date
          ORDER BY scheduled_date`,
        [today],
      );
      return rows.map((r: any): DigestItem => ({
        category: 'inventory_transfer_late',
        label: `${r.name} (planned ${r.scheduled})`,
        users: [r.responsible_user_id],
        permission: 'validate_transfers',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
  {
    name: 'sales_quotation_expiring',
    module: 'sales',
    category: 'sales_quotation_expiring',
    deepLink: '/sales/quotations',
    async run(conn, today) {
      const rows = await conn.query(
        `SELECT name, customer_name, salesperson_id, company_id, branch_id
           FROM sales_orders
          WHERE state IN ('draft', 'sent') AND validity_date = $1::date + 1 AND salesperson_id IS NOT NULL`,
        [today],
      );
      return rows.map((r: any): DigestItem => ({
        category: 'sales_quotation_expiring',
        label: `${r.name} ${r.customer_name ?? ''}`.trim(),
        users: [r.salesperson_id],
        permission: null,
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
  {
    name: 'crm_activity_due',
    module: 'crm',
    category: 'crm_activity_due',
    deepLink: '/crm/activities',
    async run(conn, today) {
      const rows = await conn.query(
        `SELECT subject, activity_type, (due_at::date < $1::date) AS overdue, assigned_to, company_id, branch_id
           FROM crm_activities
          WHERE done_at IS NULL AND COALESCE(is_active, true) AND assigned_to IS NOT NULL
            AND due_at < ($1::date + 1)::timestamptz + interval '3 hours'
          ORDER BY due_at`,
        [today],
      );
      return rows.map((r: any): DigestItem => ({
        category: 'crm_activity_due',
        label: `${r.subject || humanize(r.activity_type)}${r.overdue ? ' (overdue)' : ''}`,
        users: [r.assigned_to],
        permission: null,
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
  {
    name: 'crm_deal_rotting',
    module: 'crm',
    category: 'crm_deal_rotting',
    deepLink: '/crm/opportunities',
    async run(conn) {
      const rows = await conn.query(
        `SELECT o.name, s.name AS stage, o.owner_id, o.company_id, o.branch_id,
                floor(extract(epoch FROM now() - COALESCE(o.stage_changed_at, o.created_at)) / 86400)::int AS days
           FROM crm_opportunities o JOIN crm_stages s ON s.id = o.stage_id
          WHERE o.status = 'open' AND COALESCE(o.is_active, true) AND o.owner_id IS NOT NULL
            AND COALESCE(s.rotting_days, 0) > 0
            AND COALESCE(o.stage_changed_at, o.created_at) < now() - make_interval(days => s.rotting_days)`,
      );
      return rows.map((r: any): DigestItem => ({
        category: 'crm_deal_rotting',
        label: `${r.name} (${r.days} days in ${r.stage})`,
        users: [r.owner_id],
        permission: null,
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
  // ── Manufacturing material shortage (digest) ───────────────────────────
  {
    name: 'manufacturing_material_shortage',
    module: 'manufacturing',
    category: 'manufacturing_material_shortage',
    deepLink: '/manufacturing/orders',
    async run(conn) {
      if (!(await conn.query(`SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename='mrp_manufacturing_orders' LIMIT 1`)).length) return [];
      const rows = await conn.query(
        `SELECT mo.id, mo.name AS mo_name, cl.product_id, p.name AS product_name,
                cl.quantity_required - cl.quantity_consumed AS shortage,
                mo.company_id, mo.branch_id, mo.created_by
           FROM mrp_consume_lines cl
           JOIN mrp_manufacturing_orders mo ON mo.id = cl.mo_id
           JOIN products p ON p.id = cl.product_id
          WHERE mo.state IN ('confirmed', 'in_progress')
            AND cl.quantity_required > cl.quantity_consumed`,
      );
      return rows.map((r: any): DigestItem => ({
        category: 'manufacturing_material_shortage',
        label: `${r.mo_name}: ${r.product_name} short by ${r.shortage}`,
        users: r.created_by ? [r.created_by] : [],
        permission: 'view_manufacturing_orders',
        companyId: str(r.company_id),
        branchId: str(r.branch_id),
      }));
    },
  },
];

