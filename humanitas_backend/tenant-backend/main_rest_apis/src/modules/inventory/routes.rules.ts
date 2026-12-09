/**
 * Warehouse routes and putaway (featureslist §2; Odoo Inventory -> Warehouses -> routes, and
 * Configuration -> Putaway Rules). Pure rules, tested; the service reads and writes the rows.
 */

export const RECEPTION_STEPS = ['one_step', 'two_steps', 'three_steps'] as const;
export type ReceptionSteps = (typeof RECEPTION_STEPS)[number];
export const DELIVERY_STEPS = ['ship_only', 'pick_ship', 'pick_pack_ship'] as const;
export type DeliverySteps = (typeof DELIVERY_STEPS)[number];
/**
 * Steps a chained transfer can be. dispatch / arrival: an internal transfer between two warehouses
 * that goes through transit (ship into the source warehouse's Transit location, then receive at the
 * other warehouse, featureslist §2).
 */
export const STEPS = ['receive', 'quality', 'store', 'pick', 'pack', 'ship', 'dispatch', 'arrival'] as const;
export type Step = (typeof STEPS)[number];

/** The warehouse locations a route goes through (ids; null when not set up). */
export interface RouteLocations {
  input: string | null;
  quality: string | null;
  stock: string | null;
  pack: string | null;
  output: string | null;
}

export const STEP_LABELS: Record<Step, string> = {
  receive: 'Receive', quality: 'Quality check', store: 'Store', pick: 'Pick', pack: 'Pack', ship: 'Ship',
  dispatch: 'Ship to warehouse', arrival: 'Receive from transit',
};

/** The steps of each route, in order, for the warehouse page (Odoo's route diagrams in words). */
export function receptionSteps(steps: ReceptionSteps): Step[] {
  return steps === 'three_steps' ? ['receive', 'quality', 'store'] : steps === 'two_steps' ? ['receive', 'store'] : ['receive'];
}
export function deliverySteps(steps: DeliverySteps): Step[] {
  return steps === 'pick_pack_ship' ? ['pick', 'pack', 'ship'] : steps === 'pick_ship' ? ['pick', 'ship'] : ['ship'];
}

/** Where a receipt puts its goods: straight into stock in one step, else into Input to be checked or stored. */
export function receiptLanding(steps: string | null | undefined, l: RouteLocations): string | null {
  return (steps ?? 'one_step') === 'one_step' ? l.stock : l.input;
}

/** Where a delivery takes its goods from: stock when it ships in one step, else Output (already picked). */
export function deliverySource(steps: string | null | undefined, l: RouteLocations): string | null {
  return (steps ?? 'ship_only') === 'ship_only' ? l.stock : l.output;
}

/**
 * The step that follows a finished receipt step, and where it goes: Receive -> Quality check ->
 * Store (three steps) or Receive -> Store (two steps). Null when the goods are where they belong.
 */
export function nextReceiptStep(steps: string | null | undefined, done: Step | null, l: RouteLocations): { step: Step; to: string | null } | null {
  const s = (steps ?? 'one_step') as ReceptionSteps;
  const from = done ?? 'receive';
  if (s === 'one_step') return null;
  if (from === 'receive') return s === 'three_steps' ? { step: 'quality', to: l.quality } : { step: 'store', to: l.stock };
  if (from === 'quality') return { step: 'store', to: l.stock };
  return null;
}

/**
 * The transfers a delivery is split into when the warehouse picks (and packs) first: each step
 * with where it takes the goods from and where it leaves them. The last one is the delivery itself.
 */
export function deliveryPlan(steps: string | null | undefined, l: RouteLocations): { step: Step; from: string | null; to: string | null }[] {
  const s = (steps ?? 'ship_only') as DeliverySteps;
  if (s === 'pick_pack_ship') return [{ step: 'pick', from: l.stock, to: l.pack }, { step: 'pack', from: l.pack, to: l.output }, { step: 'ship', from: l.output, to: null }];
  if (s === 'pick_ship') return [{ step: 'pick', from: l.stock, to: l.output }, { step: 'ship', from: l.output, to: null }];
  return [{ step: 'ship', from: l.stock, to: null }];
}

/** The locations a route needs that the warehouse does not have yet. */
export function missingLocations(reception: string, delivery: string, l: RouteLocations): ('input' | 'quality' | 'pack' | 'output')[] {
  const out: ('input' | 'quality' | 'pack' | 'output')[] = [];
  if (reception !== 'one_step' && !l.input) out.push('input');
  if (reception === 'three_steps' && !l.quality) out.push('quality');
  if (delivery === 'pick_pack_ship' && !l.pack) out.push('pack');
  if (delivery !== 'ship_only' && !l.output) out.push('output');
  return out;
}

// ── Putaway ──────────────────────────────────────────────────────────────────────────

export interface PutawayRule {
  id: string;
  location_in_id: string;
  location_out_id: string;
  product_id: string | null;
  category_id: string | null;
  sequence: number;
  /** Beyond Odoo: the most the target may hold; a full target hands over to the next rule. */
  max_quantity: number | null;
  is_active?: boolean;
}

/** How specific a rule is: a product rule beats a category rule, which beats a rule for anything. */
export function specificity(r: Pick<PutawayRule, 'product_id' | 'category_id'>): number {
  return r.product_id ? 2 : r.category_id ? 1 : 0;
}

/**
 * Where an arriving product goes (Odoo putaway rules, plus capacity): among the active rules for
 * the location it arrives in, the most specific that matches (product, then category, then
 * anything; then by sequence) whose target has room for the quantity. `held` is what each target
 * holds now. No rule, or every matching target full: it stays where it arrives.
 */
export function putawayTarget(
  rules: PutawayRule[],
  move: { to_location_id: string; product_id: string; category_id: string | null; quantity: number },
  held: Record<string, number> = {},
): { location_id: string; rule_id: string | null; skipped_full: string[] } {
  const matching = rules
    .filter((r) => r.is_active !== false && r.location_in_id === move.to_location_id)
    .filter((r) => (r.product_id ? r.product_id === move.product_id : r.category_id ? r.category_id === move.category_id : true))
    .sort((a, b) => specificity(b) - specificity(a) || a.sequence - b.sequence || a.id.localeCompare(b.id));
  const skipped: string[] = [];
  for (const r of matching) {
    if (r.max_quantity != null && Number(held[r.location_out_id] ?? 0) + Number(move.quantity) > Number(r.max_quantity)) {
      skipped.push(r.id);
      continue;
    }
    return { location_id: r.location_out_id, rule_id: r.id, skipped_full: skipped };
  }
  return { location_id: move.to_location_id, rule_id: null, skipped_full: skipped };
}

/** A rule names a product or a category, not both (the product already says its category). */
export function ruleProblem(r: { product_id?: string | null; category_id?: string | null; location_in_id?: string; location_out_id?: string; max_quantity?: number | null }): string | null {
  if (r.product_id && r.category_id) return 'A putaway rule is for a product or for a category, not both';
  if (r.location_in_id && r.location_in_id === r.location_out_id) return 'The rule must put the goods somewhere other than where they arrive';
  if (r.max_quantity != null && !(Number(r.max_quantity) > 0)) return 'The most the location may hold must be more than zero';
  return null;
}
