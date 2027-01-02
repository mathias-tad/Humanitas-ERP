/**
 * Fleet <-> Accounting bridge rules: fleet costs (fuel, maintenance, insurance, fines, etc.)
 * become journal entries. The bridge config (account_fleet_bridge_mappings) maps each cost_type
 * to a debit/credit account pair. Only mapped cost types are booked (the bridge skips the rest, since
 * they are usually paid through a vendor bill or an expense claim that the ledger already has).
 */
import { cents, type EntryLine } from '../accounting/accounting.rules';
import type { DefaultAccountKey } from '../accounting/chart-template';

export type FleetDefaults = Pick<Record<DefaultAccountKey, string>, 'fleet_expense' | 'payable'>;

export interface FleetMapping {
  debit_account_id: string | null;
  credit_account_id: string | null;
}

export interface FleetCostForPosting {
  amount: number;
  description: string;
  vehicle_name?: string | null;
  analytic_account_id?: string | null;
}

export function fleetCostLines(cost: FleetCostForPosting, mapping: FleetMapping | null, defaults: FleetDefaults): EntryLine[] {
  const v = cents(cost.amount);
  if (v === 0) return [];
  const label = [cost.description, cost.vehicle_name].filter(Boolean).join(' — ');
  const debit = mapping?.debit_account_id ?? defaults.fleet_expense;
  const credit = mapping?.credit_account_id ?? defaults.payable;
  return [
    { account_id: debit, debit: v / 100, credit: 0, label, partner_id: null, analytic_account_id: cost.analytic_account_id ?? null },
    { account_id: credit, debit: 0, credit: v / 100, label, partner_id: null },
  ];
}

