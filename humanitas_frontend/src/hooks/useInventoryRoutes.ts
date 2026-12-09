import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString } from '@/hooks/useProducts';

// ── Types (mirror /inventory/routes, /inventory/putaway-rules, /inventory/operations) ──
export type ReceptionSteps = 'one_step' | 'two_steps' | 'three_steps';
export type DeliverySteps = 'ship_only' | 'pick_ship' | 'pick_pack_ship';
/** dispatch / arrival: a transfer between two warehouses through transit (ship, then receive). */
export type Step = 'receive' | 'quality' | 'store' | 'pick' | 'pack' | 'ship' | 'dispatch' | 'arrival';

export const STEP_LABELS: Record<Step, string> = {
  receive: 'Receive', quality: 'Quality check', store: 'Store', pick: 'Pick', pack: 'Pack', ship: 'Ship',
  dispatch: 'Ship to warehouse', arrival: 'Receive from transit',
};

export const RECEPTION_OPTIONS: { value: ReceptionSteps; label: string; hint: string }[] = [
  { value: 'one_step', label: '1 step', hint: 'Receive straight into stock' },
  { value: 'two_steps', label: '2 steps', hint: 'Receive into Input, then store' },
  { value: 'three_steps', label: '3 steps', hint: 'Receive into Input, quality check, then store' },
];
export const DELIVERY_OPTIONS: { value: DeliverySteps; label: string; hint: string }[] = [
  { value: 'ship_only', label: '1 step', hint: 'Ship straight from stock' },
  { value: 'pick_ship', label: '2 steps', hint: 'Pick to Output, then ship' },
  { value: 'pick_pack_ship', label: '3 steps', hint: 'Pick, pack, then ship' },
];

export interface WarehouseRoutes {
  warehouse_id: string;
  warehouse_name: string;
  reception_steps: ReceptionSteps;
  delivery_steps: DeliverySteps;
  locations: { input: string | null; quality: string | null; stock: string | null; pack: string | null; output: string | null };
  reception_flow: string[];
  delivery_flow: string[];
}

export interface PutawayRule {
  id: string;
  warehouse_id: string | null;
  warehouse_name: string | null;
  location_in_id: string;
  location_in_code: string;
  location_out_id: string;
  location_out_code: string;
  product_id: string | null;
  product_name: string | null;
  sku: string | null;
  category_id: string | null;
  category_name: string | null;
  sequence: number;
  max_quantity: number | null;
  held_quantity: number;
  full: boolean;
  notes: string | null;
  is_active: boolean;
}

export interface PutawayRuleInput {
  location_in_id?: string;
  location_out_id?: string;
  product_id?: string | null;
  category_id?: string | null;
  sequence?: number;
  max_quantity?: number | null;
  notes?: string;
  is_active?: boolean;
}

export interface PutawayPreview {
  arrives_in: { id: string; code: string };
  goes_to: { id: string; code: string; name: string } | null;
  rule_id: string | null;
  skipped_full: number;
  held: number | null;
}

export interface ChainStep { id: string; name: string; step?: Step | null; state: string; transfer_type: string }

export interface OperationRow {
  id: string;
  name: string;
  transfer_type: string;
  state: string;
  step: Step | null;
  origin: string | null;
  partner_name: string | null;
  scheduled_date: string | null;
  warehouse_name: string | null;
  move_count: number;
  quantity: number;
  late: boolean;
}

// ── Pure helpers (tested) ─────────────────────────────────────────────────────────────
/** "Receive → Quality check → Store" for the warehouse form. */
export function flowText(flow: string[]): string {
  return flow.join(' → ');
}

/** What a rule applies to: the product, the category, or anything. */
export function ruleScope(r: Pick<PutawayRule, 'product_name' | 'category_name' | 'sku'>): string {
  if (r.product_name) return r.sku ? `${r.product_name} [${r.sku}]` : r.product_name;
  if (r.category_name) return `Category: ${r.category_name}`;
  return 'Any product';
}

/** "12 / 40" or just "12" when the target has no limit. */
export function capacityText(r: Pick<PutawayRule, 'held_quantity' | 'max_quantity'>): string {
  const held = Number(r.held_quantity ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 });
  return r.max_quantity == null ? held : `${held} / ${Number(r.max_quantity).toLocaleString(undefined, { maximumFractionDigits: 4 })}`;
}

/** The toast after Start / Mark done when routes are involved. */
export function routeMessage(r: { planned?: { name: string; step: Step } | null; next?: { name: string; step: Step } | null } | undefined, action: 'start' | 'validate'): string | null {
  if (r?.planned) return `${STEP_LABELS[r.planned.step]} ${r.planned.name} created; this delivery waits until it is done`;
  if (action === 'validate' && r?.next?.step === 'arrival') return `Shipped: the goods are in transit until ${r.next.name} is received at the other warehouse`;
  if (action === 'validate' && r?.next) return `Done. Next step: ${STEP_LABELS[r.next.step]} ${r.next.name} is ready`;
  return null;
}

/** Where a chain step stands: done, the one to do now, or still to come. */
export function chainTone(state: string): 'done' | 'current' | 'later' | 'cancelled' {
  if (state === 'done') return 'done';
  if (state === 'cancelled') return 'cancelled';
  if (state === 'waiting') return 'later';
  return 'current';
}

// ── Queries ───────────────────────────────────────────────────────────────────────────
const keys = {
  routes: (id: string) => ['inventory', 'routes', ...scopeKey(), id] as const,
  putaway: (f: object) => ['inventory', 'putaway', ...scopeKey(), f] as const,
  preview: (f: object) => ['inventory', 'putaway-preview', ...scopeKey(), f] as const,
  operations: (f: object) => ['inventory', 'operations', ...scopeKey(), f] as const,
};

export function useWarehouseRoutes(warehouseId: string | undefined) {
  return useQuery({
    queryKey: keys.routes(warehouseId ?? ''),
    queryFn: () => api.get<WarehouseRoutes>(`/inventory/routes/${warehouseId}`),
    enabled: !!warehouseId,
  });
}

export function useSetWarehouseRoutes() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: { reception_steps?: ReceptionSteps; delivery_steps?: DeliverySteps } }) =>
      api.patch<WarehouseRoutes>(`/inventory/routes/${id}`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['inventory'] }),
  });
}

export function usePutawayRules(filters: { warehouse_id?: string; location_id?: string; search?: string }) {
  return useQuery({
    queryKey: keys.putaway(filters),
    queryFn: () => api.get<{ data: PutawayRule[] }>(`/inventory/putaway-rules${toQueryString({ ...filters })}`),
    placeholderData: (prev) => prev,
  });
}

export function usePutawayPreview(q: { product_id?: string; location_id?: string; quantity?: number }) {
  return useQuery({
    queryKey: keys.preview(q),
    queryFn: () => api.get<PutawayPreview>(`/inventory/putaway-rules/preview${toQueryString({ ...q })}`),
    enabled: !!q.product_id && !!q.location_id,
  });
}

export function useSavePutawayRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: PutawayRuleInput }) =>
      id ? api.patch<PutawayRule>(`/inventory/putaway-rules/${id}`, input) : api.post<PutawayRule>('/inventory/putaway-rules', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['inventory'] }),
  });
}

export function useDeletePutawayRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ id: string }>(`/inventory/putaway-rules/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['inventory'] }),
  });
}

export function useOperations(filters: { step?: Step; warehouse_id?: string; show?: 'ready' | 'waiting' | 'all' }) {
  return useQuery({
    queryKey: keys.operations(filters),
    queryFn: () => api.get<{ data: OperationRow[]; counts: Record<string, number> }>(`/inventory/operations${toQueryString({ ...filters })}`),
  });
}
