import {
  allocateOldestFirst, batchProblem, batchState, batchTotal, dueGroup, dueTotals, outflowForecast, weekStart,
} from './vendor-payments.rules';

// 2026-12-23 is a Wednesday: this week runs Mon 21 to Sun 27.
const TODAY = '2026-12-23';
const bill = (id: string, due: string | null, open: number | string) => ({ id, vendor_id: 'v', due_date: due, amount_residual: open });

describe('paying vendors: due dates and the cash-out forecast', () => {
  it('weeks start on Monday and bills fall in overdue, this week, next week, later or no due date', () => {
    expect(weekStart(TODAY)).toBe('2026-12-21');
    expect(weekStart('2026-12-27')).toBe('2026-12-21'); // Sunday
    expect(weekStart('2026-12-28')).toBe('2026-12-28');
    expect(dueGroup('2026-12-22', TODAY)).toBe('overdue');
    expect(dueGroup(TODAY, TODAY)).toBe('this_week');
    expect(dueGroup('2026-12-27', TODAY)).toBe('this_week');
    expect(dueGroup('2026-12-28', TODAY)).toBe('next_week');
    expect(dueGroup('2027-01-04', TODAY)).toBe('later');
    expect(dueGroup(null, TODAY)).toBe('no_due_date');
  });

  it('totals by group and spreads what is open over the coming weeks', () => {
    const bills = [
      bill('a', '2026-12-01', 1000), bill('b', '2026-12-24', '250.10'), bill('c', '2026-12-29', 300),
      bill('d', '2027-01-20', 400), bill('e', '2027-06-01', 50), bill('f', null, 75), bill('paid', '2026-12-24', 0),
    ];
    const t = dueTotals(bills, TODAY);
    expect(t.overdue).toEqual({ amount: 1000, bills: 1 });
    expect(t.this_week).toEqual({ amount: 250.1, bills: 1 });
    expect(t.next_week).toEqual({ amount: 300, bills: 1 });
    expect(t.later).toEqual({ amount: 450, bills: 2 });
    expect(t.no_due_date).toEqual({ amount: 75, bills: 1 });

    const f = outflowForecast(bills, TODAY, 8);
    expect(f).toHaveLength(10);
    expect(f[0]).toMatchObject({ label: 'Overdue', amount: 1000, bills: 1 });
    expect(f[1]).toMatchObject({ week_start: '2026-12-21', label: 'This week', amount: 250.1 });
    expect(f[2]).toMatchObject({ week_start: '2026-12-28', label: 'Next week', amount: 300 });
    expect(f[5]).toMatchObject({ week_start: '2027-01-18', amount: 400 });
    expect(f[9]).toMatchObject({ label: 'Later or no due date', amount: 125, bills: 2 });
    const sum = f.reduce((s, r) => s + r.amount, 0);
    expect(Math.round(sum * 100) / 100).toBe(2075.1);
  });

  it('spreads an amount over a vendor\'s bills, oldest due first, the last in part', () => {
    const bills = [bill('later', '2027-01-10', 500), bill('none', null, 100), bill('old', '2026-11-01', 300), bill('mid', '2026-12-15', 200)];
    expect(allocateOldestFirst(bills, 650)).toEqual([{ id: 'old', amount: 300 }, { id: 'mid', amount: 200 }, { id: 'later', amount: 150 }]);
    expect(allocateOldestFirst(bills, 5000).map((a) => a.id)).toEqual(['old', 'mid', 'later', 'none']);
    expect(allocateOldestFirst(bills, '0.10')).toEqual([{ id: 'old', amount: 0.1 }]);
    expect(allocateOldestFirst(bills, 0)).toEqual([]);
  });
});

describe('checking a payment batch', () => {
  const b = (id: string, over: Record<string, unknown> = {}) => ({
    id, name: `BILL/2026/0000${id}`, state: 'posted', vendor_name: 'Vendor', company_id: 'c1', amount_residual: 1000, currency: 'ETB', ...over,
  });

  it('pays posted bills, each at most what it still owes, once, in one company and currency', () => {
    expect(batchProblem([], [])).toMatch(/at least one/);
    expect(batchProblem([{ bill_id: '1', amount: 1000 }, { bill_id: '2', amount: 400.5 }], [b('1'), b('2')])).toBeNull();
    expect(batchProblem([{ bill_id: '1', amount: 1 }, { bill_id: '1', amount: 1 }], [b('1')])).toMatch(/twice/);
    expect(batchProblem([{ bill_id: '9', amount: 1 }], [b('1')])).toMatch(/not found/);
    expect(batchProblem([{ bill_id: '1', amount: 1 }], [b('1', { state: 'draft' })])).toMatch(/not posted/);
    expect(batchProblem([{ bill_id: '1', amount: 0 }], [b('1')])).toMatch(/more than zero/);
    expect(batchProblem([{ bill_id: '1', amount: 1.005 }], [b('1')])).toMatch(/2 decimals/);
    expect(batchProblem([{ bill_id: '1', amount: 1000.01 }], [b('1')])).toBe('BILL/2026/00001: 1000.01 is more than the 1000.00 still due');
    expect(batchProblem([{ bill_id: '1', amount: 5 }], [b('1', { amount_residual: 0 })])).toMatch(/already paid/);
    expect(batchProblem([{ bill_id: '1', amount: 5 }, { bill_id: '2', amount: 5 }], [b('1'), b('2', { company_id: 'c2' })])).toMatch(/different companies/);
    expect(batchProblem([{ bill_id: '1', amount: 5 }, { bill_id: '2', amount: 5 }], [b('1'), b('2', { currency: 'USD' })])).toMatch(/different currencies/);
  });

  it('adds up exactly and tells paid, partly cancelled and cancelled batches apart', () => {
    expect(batchTotal([{ bill_id: '1', amount: 0.1 }, { bill_id: '2', amount: 0.2 }])).toBe(0.3);
    expect(batchState([{ state: 'posted' }, { state: 'posted' }])).toBe('paid');
    expect(batchState([{ state: 'posted' }, { state: 'cancel' }])).toBe('partly_cancelled');
    expect(batchState([{ state: 'cancel' }])).toBe('cancelled');
  });
});
