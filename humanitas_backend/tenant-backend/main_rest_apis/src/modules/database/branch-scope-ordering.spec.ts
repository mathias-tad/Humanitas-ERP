import * as fs from 'fs';
import * as path from 'path';

/**
 * Rule 16, ordering: a scope migration only wires the tables that exist when it runs, because it
 * skips every table it cannot find. A table created by a LATER migration therefore gets its
 * company_id / branch_id columns but no trigger at all. A table is covered when ANY scope migration
 * that lists it sorts after the file that creates it: a scope migration may have been written (and
 * skipped the table) before the table existed, so long as a later one wires it. Only a table named
 * exclusively by scope migrations that all sort BEFORE its creation is a real gap.
 *
 * This guard reads the migration files in the order the engine applies them, collects the scope
 * migrations that name each table, and fails for any table no scope migration wires after its
 * creation. Tables with branch_id written inline are not exempt: the column is not the trigger.
 */
const MIGRATIONS = path.join(__dirname, '..', '..', 'migrations', 'tenant');

/** Migrations that wire scope triggers for the tables they list. */
const SCOPE_MIGRATIONS = [
  '20261022000001_add_company_branch_to_all_operational_tables.sql',
  '20261122000023_branch_scope_every_table.sql',
  '20261123000002_inventory_branch_scope.sql',
  '20261127000001_branch_scope_late_tables.sql',
  '20261127000003_branch_scope_runtime_tables.sql',
  // Humanitas-ERP only (packages); skipped where the file does not exist.
  '20261129000004_inventory_packages_scope.sql',
  // Humanitas-ERP only (sales and the sales-inventory bridge).
  '20261129000008_sales_scope.sql',
  // Humanitas-ERP only (invoicing).
  '20261129000012_invoicing_scope.sql',
  '20261129000016_eims_scope.sql',
  // Humanitas-ERP only (batch and wave transfers).
  '20261209000006_inventory_batches_scope.sql',
  // Humanitas-ERP only (stock requests between warehouses).
  '20261209000008_inventory_stock_requests_scope.sql',
  // Humanitas-ERP only (standard-cost variances).
  '20261210000021_inventory_cost_variances_scope.sql',
  // Humanitas-ERP only (stock reservations).
  '20261210000041_inventory_reservations_scope.sql',
  // Humanitas-ERP only (sales commissions).
  '20261210000051_sales_commissions_scope.sql',
  // Humanitas-ERP only (proofs of delivery).
  '20261210000061_inventory_delivery_proofs_scope.sql',
  // Humanitas-ERP only (quotation templates and optional products).
  '20261211000002_sales_quotation_templates_scope.sql',
  // Humanitas-ERP only (sales returns & store credit).
  '20261211000101_sales_returns_scope.sql',
  // Humanitas-ERP only (subscriptions).
  '20261211000201_subscriptions_scope.sql',
  // Humanitas-ERP only (Purchasing and its Inventory bridge).
  '20261211000302_purchasing_scope.sql',
  // Humanitas-ERP only (vendor bills).
  '20261213000602_vendor_bills_scope.sql',
  // Humanitas-ERP only (Fleet Management).
  '20261214000103_fleet_scope.sql',
  // Humanitas-ERP only (module notifications).
  '20261215000101_module_notifications_scope.sql',
  // Humanitas-ERP only (Point of Sale).
  '20261217000101_pos_scope.sql',
  // Humanitas-ERP only (Withholding certificates).
  '20261217000201_withholding_cert_scope.sql',
  '20261219000101_accounting_scope.sql',
  '20261221000101_bank_reconciliation_scope.sql',
  '20261222000101_fixed_assets_scope.sql',
  '20261223000101_tax_declarations_scope.sql',
  // Humanitas-ERP only (Accounting: payment follow-up).
  '20261226000101_payment_followups_scope.sql',
  // Humanitas-ERP only (Invoicing: vendor payment batches; Accounting: transfers and petty cash).
  '20261227000101_vendor_payment_batches_scope.sql',
  '20261227000201_cash_transfers_scope.sql',
  // Humanitas-ERP only (E-invoicing: INSA certificates).
  '20261228000101_eims_certificates_scope.sql',
  // Humanitas-ERP only (E-invoicing: MoR source systems per branch or POS terminal).
  '20270109000104_eims_source_systems_scope.sql',
  '20270109000109_eims_branch_settings_scope.sql',
  '20270116000201_eims_cancel_approval_scope.sql',
  '20270116000301_eims_credential_codes_scope.sql',
  // Humanitas-ERP only (Sales: down payments, portal, carriers, FX rates, tax rules, phone orders).
  '20270106000101_sales_enhancements_scope.sql',
  // Humanitas-ERP only (CRM: teams, territories, complaints, web forms, routing).
  '20270108000101_crm_completion_scope.sql',
  // Humanitas-ERP only (CRM: related companies, feedback).
  '20270111000104_crm_customer_enrich_scope.sql',
  // Humanitas-ERP only (CRM: health scores).
  '20270118000101_crm_health_scores_scope.sql',
  // Humanitas-ERP only (Products: barcode audit log, specifications).
  '20270107000102_barcode_audit_scope.sql',
  '20270107000104_product_spec_scope.sql',
  // Humanitas-ERP only (Accounting: chart, assets, multi-currency, analytics, IFRS, OCR).
  '20270105000101_accounting_coa_scope.sql',
  '20270105000201_fixed_assets_enhancements_scope.sql',
  '20270105000301_multi_currency_scope.sql',
  '20270105000401_analytic_accounting_scope.sql',
  '20270105000801_ifrs_reporting_scope.sql',
  '20270105000901_ai_ocr_scope.sql',
  '20270109000107_accounting_round_scope.sql',
  // Humanitas-ERP only (SMS gateway and customer messages).
  '20261229000101_sms_scope.sql',
  '20261229000201_customer_messages_scope.sql',
  '20261225000101_biometric_template_sync_scope.sql',
  // Humanitas-ERP only (Withholding tax rate settings).
  '20261219000201_withholding_rates_scope.sql',
  // Humanitas-ERP only (VoIP & Contact Center).
  '20270102000101_voip_scope.sql',
  '20270104000700_voip_v2_scope.sql',
  '20270104000960_call_v2_scope.sql',
  // Humanitas-ERP only (Inventory: stock routes and consignment consumptions).
  '20270113000002_inventory_stock_routes_scope.sql',
  // Humanitas-ERP only (Accounting round 4: fleet bridge mappings).
  '20270113000201_accounting_round4_scope.sql',
  // Humanitas-ERP only (POS: payment gateway transactions).
  '20270117000301_pos_gateway_scope.sql',
  '20270117000101_purchasing_round3_scope.sql',
  '20270118000101_purchasing_round4_scope.sql',
  // Humanitas-ERP only (Manufacturing §38: company/branch scope for MRP tables).
  '20270103000961_mrp_s38_completion_scope.sql',
  // Humanitas-ERP only (Accounting round 5: landed-cost indexes).
  '20270113000301_inventory_landed_costs_scope.sql',
];

/** The hierarchy itself, the migration log and the access table that defines branch access. */
const EXEMPT = new Set(['companies', 'branches', 'schema_migrations', 'user_company_access']);

/**
 * Tables a scope migration listed before they existed and no later one wired yet. Empty: the
 * seven HR tables 20261022000001 missed are wired by 20261127000001_branch_scope_late_tables.sql.
 * Never add a name here to pass the test; write a scope migration that sorts after the table.
 */
const KNOWN_UNWIRED = new Set<string>([]);

const files = fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort();
const read = (f: string) => fs.readFileSync(path.join(MIGRATIONS, f), 'utf8');

/** Table -> the migration that creates it. */
function createdIn(): Map<string, string> {
  const out = new Map<string, string>();
  for (const f of files) {
    for (const m of read(f).matchAll(/CREATE TABLE(?: IF NOT EXISTS)?\s+"?([a-z_][a-z0-9_]*)"?\s*\(/gi)) {
      if (!out.has(m[1])) out.set(m[1], f);
    }
  }
  return out;
}

/** Table -> every scope migration that names it (a table may be listed by several). */
function scopedIn(): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const f of SCOPE_MIGRATIONS) {
    if (!files.includes(f)) continue;
    // Quoted table names only: the lists are written as 'schema_table' string literals and the SQL
    // keywords around them (public, uuid, branches...) are not tables.
    for (const m of read(f).matchAll(/'([a-z][a-z0-9]*(?:_[a-z0-9]+)+)'/g)) {
      if (!out.has(m[1])) out.set(m[1], new Set());
      out.get(m[1])!.add(f);
    }
  }
  return out;
}

/** True when some scope migration naming the table sorts after the file that creates it. */
function coveredBy(scoped: Map<string, Set<string>>, table: string, creation: string): boolean {
  const named = scoped.get(table);
  if (!named) return false;
  for (const f of named) if (f > creation) return true;
  return false;
}

describe('company and branch scope triggers are wired after the tables exist (rule 16)', () => {
  it('every table some scope migration names is wired by one that sorts after its creation', () => {
    const created = createdIn();
    const scoped = scopedIn();
    const broken: string[] = [];
    for (const [table, named] of scoped) {
      const creation = created.get(table);
      // Candidates are only checked when the table belongs to this edition.
      if (!creation || EXEMPT.has(table) || KNOWN_UNWIRED.has(table)) continue;
      if (!coveredBy(scoped, table, creation)) {
        const worst = [...named].sort()[named.size - 1];
        broken.push(`${table} (last scope listing ${worst} sorts before its creation ${creation})`);
      }
    }
    expect(broken).toEqual([]);
  });

  it('every inventory table is wired by a scope migration that sorts after its creation', () => {
    const created = createdIn();
    const scoped = scopedIn();
    const uncovered = [...created.keys()]
      .filter((t) => t.startsWith('inventory_') && t !== 'inventory_movement_history' && t !== 'inventory_stock_on_hand')
      .filter((t) => !coveredBy(scoped, t, created.get(t) as string));
    expect(uncovered).toEqual([]);
  });
});