import {
  autoMatches, guessMapping, matchRemainder, parseAmount, parseCsv, parseDate, parseStatementCsv, rankCandidates, statementProblem, writeOffLines,
} from './bank-reconciliation.rules';

describe('Bank reconciliation rules', () => {
  it('reads CSV with quotes, commas inside fields and semicolon files', () => {
    expect(parseCsv('a,b\n"x, y","he said ""hi"""\n')).toEqual([['a', 'b'], ['x, y', 'he said "hi"']]);
    expect(parseCsv('Date;Amount\r\n01/12/2026;1.234,50\r\n')).toEqual([['Date', 'Amount'], ['01/12/2026', '1.234,50']]);
  });

  it('understands bank amounts and dates', () => {
    expect(parseAmount('1,234.50')).toBe(1234.5);
    expect(parseAmount('1.234,50')).toBe(1234.5);
    expect(parseAmount('(120.00)')).toBe(-120);
    expect(parseAmount('-75')).toBe(-75);
    expect(parseAmount('120 DR')).toBe(-120);
    expect(parseAmount('ETB 99.99')).toBe(99.99);
    expect(parseAmount('')).toBe(0);
    expect(Number.isNaN(parseAmount('abc'))).toBe(true);
    expect(parseDate('2026-12-19')).toBe('2026-12-19');
    expect(parseDate('19/12/2026')).toBe('2026-12-19');
    expect(parseDate('19.12.2026')).toBe('2026-12-19');
    expect(parseDate('19 Dec 2026')).toBe('2026-12-19');
    expect(parseDate('31/02/2026')).toBeNull();
    expect(parseDate('yesterday')).toBeNull();
  });

  it('finds the columns of common bank exports, or refuses with a clear message', () => {
    expect(guessMapping(['Transaction Date', 'Narration', 'Ref No', 'Debit', 'Credit', 'Balance'])).toMatchObject({
      date: 'Transaction Date', label: 'Narration', ref: 'Ref No', debit: 'Debit', credit: 'Credit',
    });
    expect(() => guessMapping(['When', 'What'])).toThrow(/date column/);
    expect(() => guessMapping(['Date', 'Balance'])).toThrow(/description column/);
  });

  it('turns a statement CSV into signed lines with import keys, reporting rows it cannot read', () => {
    const csv = [
      'Date,Description,Reference,Debit,Credit',
      '01/12/2026,Transfer from Abebe PLC INV/2026/00001,TRX1,,"11,500.00"',
      '02/12/2026,Service charge,,25.00,',
      '02/12/2026,Service charge,,25.00,',
      '03/12/2026,Opening balance,,,',
      'not a date,Something,,1,',
    ].join('\n');
    const r = parseStatementCsv(csv);
    expect(r.lines.map((l) => [l.date, l.amount, l.ref])).toEqual([
      ['2026-12-01', 11500, 'TRX1'], ['2026-12-02', -25, null], ['2026-12-02', -25, null],
    ]);
    // The same fee twice on one day stays two lines; importing the file again gives the same keys.
    expect(r.lines[1].import_key).not.toBe(r.lines[2].import_key);
    expect(parseStatementCsv(csv).lines.map((l) => l.import_key)).toEqual(r.lines.map((l) => l.import_key));
    expect(r.errors).toEqual([{ row: 6, message: 'Date not understood: "not a date"' }]);
  });

  const item = (id: string, amount: number, date: string, extra: Partial<Parameters<typeof rankCandidates>[1][number]> = {}) =>
    ({ id, amount, date, entry_name: `BNK/2026/${id}`, ref: null, label: null, partner_id: null, partner_name: null, ...extra });

  it('ranks the same amount first, then the document number, partner and date', () => {
    const line = { date: '2026-12-05', amount: 11500, label: 'Transfer Abebe PLC INV/2026/00001', ref: 'TRX1', partner_name: null, partner_id: null };
    const ranked = rankCandidates(line, [
      item('A', 11500, '2026-11-01'),
      item('B', 11500, '2026-12-04', { ref: 'INV/2026/00001', partner_name: 'Abebe PLC' }),
      item('C', 500, '2026-12-05'),
      item('D', -11500, '2026-12-05'),
    ]);
    expect(ranked.map((r) => r.id)).toEqual(['B', 'A', 'C']);
    expect(ranked[0].exact).toBe(true);
  });

  it('auto-matches only when one item has the amount and no other line wants it', () => {
    const lines = [
      { id: 'l1', date: '2026-12-05', amount: 100, label: '', ref: null, partner_name: null, partner_id: null },
      { id: 'l2', date: '2026-12-06', amount: 250, label: '', ref: null, partner_name: null, partner_id: null },
      { id: 'l3', date: '2026-12-07', amount: 250, label: '', ref: null, partner_name: null, partner_id: null },
      { id: 'l4', date: '2026-12-07', amount: 40, label: '', ref: null, partner_name: null, partner_id: null },
    ];
    const items = [item('i1', 100, '2026-12-03'), item('i2', 250, '2026-12-06'), item('i3', 40, '2026-12-07'), item('i4', 40, '2026-12-01')];
    // l1 -> i1; l2 and l3 both want i2 (no guess); l4 has two candidates (no guess).
    expect(autoMatches(lines, items)).toEqual([{ line_id: 'l1', item_id: 'i1' }]);
    // Outside the date window: no match.
    expect(autoMatches([lines[0]], [item('i1', 100, '2026-10-01')])).toEqual([]);
  });

  it('computes what a match leaves and posts it against the chosen account', () => {
    expect(matchRemainder(-1025, [-1000])).toBe(-2500);
    expect(matchRemainder(500, ['250.00', 250])).toBe(0);
    expect(writeOffLines(-2500, 'bank', 'fees', 'Charge', null)).toEqual([
      { account_id: 'fees', debit: 25, credit: 0, label: 'Charge', partner_id: null },
      { account_id: 'bank', debit: 0, credit: 25, label: 'Charge', partner_id: null },
    ]);
    expect(writeOffLines(1200, 'bank', 'interest', 'Interest', null)[0]).toEqual({ account_id: 'bank', debit: 12, credit: 0, label: 'Interest', partner_id: null });
  });

  it('confirms a statement only when every line is reconciled and the balances add up', () => {
    const lines = [{ amount: 100, reconciled: true }, { amount: -25, reconciled: true }];
    expect(statementProblem({ balance_start: 1000, balance_end: 1075 }, lines)).toBeNull();
    expect(statementProblem({ balance_start: 1000, balance_end: 1080 }, lines)).toMatch(/1075.00.*1080.00/);
    expect(statementProblem({ balance_start: 1000, balance_end: 1075 }, [{ amount: 100, reconciled: false }])).toMatch(/1 line/);
  });
});
