import * as fs from 'fs';
import * as path from 'path';

/**
 * Rule 16: every table carries company_id and branch_id, so no data loses its company or branch.
 * A table is covered when its CREATE TABLE has branch_id, a later ALTER TABLE adds it, or it is
 * listed in a scope migration (owned, child and catalog tables).
 *
 * Table bodies are read by matching parentheses, not by looking for "\n);": the consolidated
 * runtime schema (20261115000001) writes its tables as $ddlN$CREATE TABLE ... )$ddlN$ strings,
 * and a "\n);" search read straight past 53 of them without ever checking them.
 */
const MIGRATIONS = path.join(__dirname, '..', '..', 'migrations', 'tenant');
// The hierarchy itself, the migration logs and the access table that defines branch access.
// employee_setup_state: one-row flag for the one-time employee set-up (like schema_migrations).
const EXEMPT = new Set(['companies', 'branches', 'schema_migrations', '_permission_migrations', 'user_company_access', 'employee_setup_state']);
const LISTS = [
  '20261022000001_add_company_branch_to_all_operational_tables.sql',
  '20261122000023_branch_scope_every_table.sql',
  '20261123000002_inventory_branch_scope.sql',
  '20261127000001_branch_scope_late_tables.sql',
  '20261127000003_branch_scope_runtime_tables.sql',
  '20261129000004_inventory_packages_scope.sql',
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
  // Humanitas-ERP only (POS v10: denomination catalog).
  '20261220000401_pos_v10_scope.sql',
  // Humanitas-ERP only (POS: payment gateway transactions).
  '20270117000301_pos_gateway_scope.sql',
  '20270117000101_purchasing_round3_scope.sql',
  // Humanitas-ERP only (Purchasing round 4: agreements, vendor scorecards, returns workflow).
  '20270118000101_purchasing_round4_scope.sql',
  // Humanitas-ERP only (VoIP & Contact Center).
  '20270102000101_voip_scope.sql',
  '20270104000700_voip_v2_scope.sql',
  '20270104000960_call_v2_scope.sql',
  // Humanitas-ERP only (Manufacturing / MRP).
  '20270101000101_manufacturing_branch_scope.sql',
  // Humanitas-ERP only (Inventory: stock routes and consignment consumptions).
  '20270113000002_inventory_stock_routes_scope.sql',
  // Humanitas-ERP only (Manufacturing Phase 2).
  '20270103000201_mrp_mps_branch_scope.sql',
  '20270103000301_mrp_scheduling_branch_scope.sql',
  '20270103000401_mrp_labour_branch_scope.sql',
  '20270103000501_mrp_subcontracting_branch_scope.sql',
  '20270103000601_mrp_quality_advanced_branch_scope.sql',
  '20270103000701_mrp_maintenance_branch_scope.sql',
  '20270103000801_mrp_plm_branch_scope.sql',
  '20270103000901_mrp_ethiopia_branch_scope.sql',
  '20270115000101_mrp_excise_machine_down_scope.sql',
  // Humanitas-ERP only (Accounting round 4: fleet bridge mappings).
  '20270113000201_accounting_round4_scope.sql',
  // Humanitas-ERP only (Manufacturing §38 completion).
  '20270103000961_mrp_s38_completion_scope.sql',
  // Humanitas-ERP only (Accounting round 5: landed-cost indexes).
  '20270113000301_inventory_landed_costs_scope.sql',
];

const files = fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort();
const sql = files.map((f) => fs.readFileSync(path.join(MIGRATIONS, f), 'utf8')).join('\n');

/** Every CREATE TABLE with its column list, found by matching parentheses. */
function tableBodies(text: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const m of text.matchAll(/CREATE TABLE(?: IF NOT EXISTS)?\s+"?([a-z_][a-z0-9_]*)"?\s*\(/gi)) {
    const start = (m.index as number) + m[0].length;
    let depth = 1;
    let i = start;
    while (depth > 0 && i < text.length) {
      if (text[i] === '(') depth++;
      else if (text[i] === ')') depth--;
      i++;
    }
    out.push([m[1], text.slice(start, i - 1)]);
  }
  return out;
}

function listed(): Set<string> {
  const covered = new Set<string>();
  for (const f of LISTS) {
    if (!files.includes(f)) continue;
    for (const m of fs.readFileSync(path.join(MIGRATIONS, f), 'utf8').matchAll(/'([a-z_]+)'/g)) covered.add(m[1]);
  }
  return covered;
}

describe('branch scope on every table (rule 16)', () => {
  it('reads dollar-quoted table bodies', () => {
    const bodies = tableBodies("x := $d$CREATE TABLE IF NOT EXISTS a (id int, n numeric(5, 2))$d$,\n$e$CREATE TABLE b (\n branch_id uuid\n)$e$");
    expect(bodies).toEqual([
      ['a', 'id int, n numeric(5, 2)'],
      ['b', '\n branch_id uuid\n'],
    ]);
  });

  it('gives every table a company and a branch', () => {
    const covered = listed();
    for (const m of sql.matchAll(/ALTER TABLE(?: IF EXISTS)?\s+"?(\w+)"?\s+ADD COLUMN(?: IF NOT EXISTS)?\s+branch_id\b/gi)) covered.add(m[1]);
    const missing: string[] = [];
    for (const [table, body] of tableBodies(sql)) {
      if (EXEMPT.has(table) || covered.has(table) || /\bbranch_id\b/.test(body)) continue;
      missing.push(table);
    }
    expect([...new Set(missing)]).toEqual([]);
  });

  it('says how every table with inline company/branch columns is filled', () => {
    // A column nobody fills is no scope: each such table is listed as owned, child or set-up
    // (NULL = shared) in a scope migration, or has a scope trigger of its own.
    const covered = listed();
    const triggered = new Set<string>();
    for (const m of sql.matchAll(/CREATE TRIGGER\s+\w+\s+BEFORE INSERT[^;]*?ON\s+"?(\w+)"?[^;]*?(?:set_company_branch|inherit_company_branch)/gi)) {
      triggered.add(m[1]);
    }
    const unexplained: string[] = [];
    for (const [table, body] of tableBodies(sql)) {
      if (EXEMPT.has(table) || covered.has(table) || triggered.has(table)) continue;
      if (/\bbranch_id\b/.test(body)) unexplained.push(table);
    }
    expect([...new Set(unexplained)]).toEqual([]);
  });
});
