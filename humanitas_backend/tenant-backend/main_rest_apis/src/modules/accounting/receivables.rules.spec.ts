import {
  DEFAULT_FOLLOWUP_LEVELS, ageBucket, ageDocuments, buildStatement, daysPastDue, followupDue, levelReached, levelsProblem, openAsOf,
} from './receivables.rules';

describe('receivables and payables: ageing', () => {
  it('days past due count from the due date, or the document date without one', () => {
    expect(daysPastDue('2026-12-01', '2026-11-01', '2026-12-21')).toBe(20);
    expect(daysPastDue(null, '2026-12-01', '2026-12-21')).toBe(20);
    expect(daysPastDue('2026-12-31', '2026-12-01', '2026-12-21')).toBe(-10);
    expect([0, 1, 30, 31, 60, 61, 90, 91].map(ageBucket)).toEqual(['current', 'd1_30', 'd1_30', 'd31_60', 'd31_60', 'd61_90', 'd61_90', 'd90_plus']);
  });

  it('a document open on a date is its amount less what was paid and credited by then', () => {
    expect(openAsOf('1150.00', '400', '50.5')).toBe(699.5);
    expect(openAsOf(100, 150, 0)).toBe(0);
  });

  it('groups per partner and age, credits lowering the balance, largest first', () => {
    const { rows, totals } = ageDocuments([
      { id: '1', partner_id: 'a', partner_name: 'Abebe Trading', name: 'INV/1', doc_date: '2026-10-01', due_date: '2026-10-31', open: 1000 },
      { id: '2', partner_id: 'a', partner_name: 'Abebe Trading', name: 'INV/2', doc_date: '2026-12-10', due_date: '2026-12-31', open: 500.25 },
      { id: '3', partner_id: 'a', partner_name: 'Abebe Trading', name: 'CRE/1', doc_date: '2026-12-11', due_date: null, open: 100, credit: true },
      { id: '4', partner_id: 'b', partner_name: 'Bole Shop', name: 'INV/3', doc_date: '2026-08-01', due_date: '2026-08-01', open: 3000 },
      { id: '5', partner_id: 'b', partner_name: 'Bole Shop', name: 'INV/4', doc_date: '2026-08-01', due_date: '2026-08-01', open: 0 },
    ], '2026-12-21');
    expect(rows.map((r) => r.partner_name)).toEqual(['Bole Shop', 'Abebe Trading']);
    expect(rows[1]).toMatchObject({ current: 500.25, d31_60: 1000, credits: -100, total: 1400.25, overdue: 1000, documents: 3, oldest_days: 51 });
    expect(rows[0]).toMatchObject({ d90_plus: 3000, total: 3000, documents: 1, oldest_days: 142 });
    expect(totals).toMatchObject({ current: 500.25, d31_60: 1000, d90_plus: 3000, credits: -100, total: 4400.25, overdue: 4000, documents: 4, oldest_days: 142 });
  });
});

describe('partner statements', () => {
  it('runs the balance from the opening through the movements in date order', () => {
    const st = buildStatement(200, [
      { date: '2026-12-05', type: 'payment', doc_id: 'i1', reference: 'PAY/1', increase: 0, decrease: 300 },
      { date: '2026-12-01', type: 'invoice', doc_id: 'i1', reference: 'INV/1', due_date: '2026-12-31', increase: 1150, decrease: 0 },
      { date: '2026-12-05', type: 'invoice', doc_id: 'i2', reference: 'INV/2', increase: 100, decrease: 0 },
      { date: '2026-12-07', type: 'credit_note', doc_id: 'c1', reference: 'CRE/1', increase: 0, decrease: 50.1 },
    ]);
    expect(st.lines.map((l) => [l.reference, l.balance])).toEqual([['INV/1', 1350], ['INV/2', 1450], ['PAY/1', 1150], ['CRE/1', 1099.9]]);
    expect(st).toMatchObject({ opening: 200, increases: 1250, decreases: 350.1, closing: 1099.9 });
    expect(st.lines[0].due_date).toBe('2026-12-31');
  });
});

describe('payment follow-up levels', () => {
  it('the defaults are valid; levels need names, distinct whole days and a known action', () => {
    expect(levelsProblem(DEFAULT_FOLLOWUP_LEVELS)).toBeNull();
    expect(levelsProblem([{ name: ' ', days_overdue: 1, action: 'email', message: '' }])).toBe('Each level needs a name');
    expect(levelsProblem([{ name: 'A', days_overdue: 5, action: 'email', message: '' }, { name: 'B', days_overdue: 5, action: 'call', message: '' }])).toBe('Two levels start at 5 days overdue');
    expect(levelsProblem([{ name: 'A', days_overdue: 1.5, action: 'email', message: '' }])).toMatch(/whole number/);
    expect(levelsProblem([{ name: 'A', days_overdue: 1, action: 'fax' as never, message: '' }])).toMatch(/email, letter, call or note/);
  });

  it('the level reached is the highest the oldest overdue invoice has passed', () => {
    expect(levelReached(DEFAULT_FOLLOWUP_LEVELS, 0)).toBeNull();
    expect(levelReached(DEFAULT_FOLLOWUP_LEVELS, 1)?.name).toBe('Friendly reminder');
    expect(levelReached(DEFAULT_FOLLOWUP_LEVELS, 20)?.name).toBe('Second reminder');
    expect(levelReached(DEFAULT_FOLLOWUP_LEVELS, 400)?.name).toBe('Final notice');
  });

  it('a follow-up is due at a level not yet done for these invoices', () => {
    const second = { days_overdue: 15 };
    expect(followupDue({ reached: null, lastLevelDays: null, lastActionDate: null, oldestDueDate: '2026-12-01' })).toBe(false);
    expect(followupDue({ reached: second, lastLevelDays: null, lastActionDate: null, oldestDueDate: '2026-12-01' })).toBe(true);
    expect(followupDue({ reached: second, lastLevelDays: 1, lastActionDate: '2026-12-05', oldestDueDate: '2026-12-01' })).toBe(true);
    expect(followupDue({ reached: second, lastLevelDays: 15, lastActionDate: '2026-12-18', oldestDueDate: '2026-12-01' })).toBe(false);
    // The last reminder was about older invoices, paid since: these are new.
    expect(followupDue({ reached: second, lastLevelDays: 15, lastActionDate: '2026-11-10', oldestDueDate: '2026-12-01' })).toBe(true);
  });
});
