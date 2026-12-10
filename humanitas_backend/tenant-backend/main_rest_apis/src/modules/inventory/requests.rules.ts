/**
 * Stock requests between warehouses (featureslist §2, transfer requisition). Pure rules, tested;
 * the service reads and writes the rows.
 */

export const REQUEST_STATES = ['draft', 'submitted', 'approved', 'rejected', 'cancelled'] as const;
export type RequestState = (typeof REQUEST_STATES)[number];

/** What may happen to a request in each state. */
const FLOW: Record<RequestState, string[]> = {
  draft: ['edit', 'submit', 'cancel'],
  submitted: ['approve', 'reject', 'cancel'],
  approved: [],
  rejected: [],
  cancelled: [],
};

export function canDo(state: string, action: 'edit' | 'submit' | 'approve' | 'reject' | 'cancel'): boolean {
  return (FLOW[state as RequestState] ?? []).includes(action);
}

const ACTION_WORDS: Record<string, string> = {
  edit: 'changed', submit: 'submitted', approve: 'approved', reject: 'rejected', cancel: 'cancelled',
};

/** Why an action is not possible in this state. */
export function stateMessage(name: string, state: string, action: string): string {
  return `${name} is ${state === 'submitted' ? 'waiting for approval' : state}; it cannot be ${ACTION_WORDS[action] ?? action} now`;
}

export interface RequestLine {
  product_id: string;
  quantity: number;
  approved_quantity?: number | null;
  notes?: string | null;
}

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

/**
 * Clean request lines: products once each (quantities of a repeated product added up), every
 * quantity above zero, at most 200 lines. Returns the lines or the problem.
 */
export function cleanLines(lines: { product_id: string; quantity: number | string; notes?: string | null }[]): RequestLine[] | string {
  if (!lines?.length) return 'Add at least one product';
  if (lines.length > 200) return 'A request holds at most 200 lines';
  const by = new Map<string, RequestLine>();
  for (const l of lines) {
    const q = Number(l.quantity);
    if (!l.product_id) return 'Every line needs a product';
    if (!Number.isFinite(q) || q <= 0) return 'Every quantity must be more than zero';
    const prev = by.get(l.product_id);
    const notes = (l.notes ?? '').toString().trim() || null;
    if (prev) {
      prev.quantity = round4(prev.quantity + q);
      if (notes) prev.notes = prev.notes ? `${prev.notes}; ${notes}` : notes;
    } else by.set(l.product_id, { product_id: l.product_id, quantity: round4(q), notes });
  }
  return [...by.values()];
}

/**
 * The quantities to send, decided at approval: as asked unless the approver set another for the
 * line (0 = send none). Never more than asked. Returns the approved lines or the problem.
 */
export function approvedLines(lines: RequestLine[], decided: { product_id: string; approved_quantity: number | string }[] = []): RequestLine[] | string {
  const set = new Map(decided.map((d) => [d.product_id, Number(d.approved_quantity)]));
  for (const [pid, q] of set) {
    if (!lines.some((l) => l.product_id === pid)) return 'An approved line is not on the request';
    if (!Number.isFinite(q) || q < 0) return 'An approved quantity cannot be negative';
  }
  const out = lines.map((l) => {
    const q = set.has(l.product_id) ? (set.get(l.product_id) as number) : l.quantity;
    return { ...l, approved_quantity: round4(Math.min(q, l.quantity)) };
  });
  if (!out.some((l) => (l.approved_quantity ?? 0) > 0)) return 'Nothing to send: approve at least one line, or reject the request';
  return out;
}

/** Whoever asked cannot approve or reject their own request; owners and admins may. */
export function selfDecision(requestedBy: string | null | undefined, actorId: string | null | undefined, role: string | null | undefined): boolean {
  if (role === 'owner' || role === 'admin') return false;
  return !!requestedBy && !!actorId && requestedBy === actorId;
}

/** Where the goods of an approved request are: from its transfer and the receipt that follows it. */
export function fulfilment(transferState: string | null | undefined, arrivalState: string | null | undefined): 'to_ship' | 'in_transit' | 'received' | 'cancelled' | null {
  if (!transferState) return null;
  if (transferState === 'cancelled') return 'cancelled';
  if (transferState !== 'done') return 'to_ship';
  if (arrivalState === undefined || arrivalState === null) return 'received';
  if (arrivalState === 'done') return 'received';
  if (arrivalState === 'cancelled') return 'cancelled';
  return 'in_transit';
}
