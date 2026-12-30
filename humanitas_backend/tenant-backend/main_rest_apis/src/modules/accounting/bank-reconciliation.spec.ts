import {
  applyRules, autoMatches, camtToLines, guessMapping, matchesRule, matchRemainder, ofxToLines, parseAmount, parseCamt053, parseCsv,
  parseDate, parseOfx, parseStatementCsv, rankCandidates, statementProblem, writeOffLines,
  type ReconciliationRule,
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

// ── OFX parser ────────────────────────────────────────────────────────────────

describe('OFX parser', () => {
  const OFX_SAMPLE = [
    'OFXHEADER:100',
    '<BANKMSGSRSV1>',
    '<STMTTRNRS>',
    '<BANKACCTFROM><ACCTID>123456789</BANKACCTFROM>',
    '<STMTTRN>',
    '<DTPOSTED>20261219',
    '<TRNAMT>-500.00',
    '<FITID>TXN001',
    '<NAME>Office Supplies',
    '<MEMO>Staples store',
    '<CHECKNUM>4521',
    '</STMTTRN>',
    '<STMTTRN>',
    '<DTPOSTED>20261220',
    '<TRNAMT>1200.50',
    '<FITID>TXN002',
    '<NAME>Customer Payment',
    '</STMTTRN>',
    '<LEDGERBAL>',
    '<BALAMT>45000.00',
    '<DTASOF>20261220',
    '</LEDGERBAL>',
    '</STMTTRNRS>',
    '</BANKMSGSRSV1>',
  ].join('\r\n');

  it('extracts account id, balance and transactions from OFX', () => {
    const result = parseOfx(OFX_SAMPLE);
    expect(result.account_id).toBe('123456789');
    expect(result.balance).toBe(45000);
    expect(result.balance_date).toBe('2026-12-20');
    expect(result.transactions).toHaveLength(2);
    expect(result.transactions[0]).toMatchObject({ date: '2026-12-19', amount: -500, fitid: 'TXN001', name: 'Office Supplies', ref: '4521' });
    expect(result.transactions[1]).toMatchObject({ date: '2026-12-20', amount: 1200.5, fitid: 'TXN002', name: 'Customer Payment' });
  });

  it('converts OFX transactions to statement lines with unique import keys', () => {
    const result = parseOfx(OFX_SAMPLE);
    const lines = ofxToLines(result);
    expect(lines).toHaveLength(2);
    expect(lines[0].import_key).toBe('ofx|TXN001');
    expect(lines[0].label).toBe('Office Supplies');
    expect(lines[0].ref).toBe('4521');
    expect(lines[1].import_key).toBe('ofx|TXN002');
  });

  it('skips transactions with zero amount or missing date', () => {
    const bad = '<STMTTRN><TRNAMT>0.00<FITID>Z1<DTPOSTED>20261219</STMTTRN><STMTTRN><TRNAMT>100<FITID>Z2</STMTTRN>';
    const result = parseOfx(bad);
    expect(result.transactions).toHaveLength(0);
  });

  it('handles OFX with no balance section', () => {
    const nobal = '<STMTTRN><DTPOSTED>20261219<TRNAMT>-10.00<FITID>X1<NAME>Fee</STMTTRN>';
    const result = parseOfx(nobal);
    expect(result.balance).toBeNull();
    expect(result.transactions).toHaveLength(1);
  });
});

// ── CAMT.053 parser ───────────────────────────────────────────────────────────

describe('CAMT.053 parser', () => {
  const CAMT_SAMPLE = `<?xml version="1.0"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02">
<BkToCstmrStmt>
<Stmt>
<Acct><Id><IBAN>ET123456789012</IBAN></Id></Acct>
<Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="ETB">10000.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
<Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="ETB">12500.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
<Ntry>
<Amt Ccy="ETB">3000.00</Amt>
<CdtDbtInd>CRDT</CdtDbtInd>
<BookgDt><Dt>2026-12-18</Dt></BookgDt>
<NtryDtls><TxDtls><Refs><EndToEndId>INV-2026-001</EndToEndId></Refs><RmtInf><Ustrd>Invoice payment</Ustrd></RmtInf></TxDtls></NtryDtls>
</Ntry>
<Ntry>
<Amt Ccy="ETB">500.00</Amt>
<CdtDbtInd>DBIT</CdtDbtInd>
<BookgDt><Dt>2026-12-19</Dt></BookgDt>
<NtryDtls><TxDtls><Refs><AcctSvcrRef>REF999</AcctSvcrRef></Refs><RmtInf><Ustrd>Bank charges</Ustrd></RmtInf></TxDtls></NtryDtls>
</Ntry>
</Stmt>
</BkToCstmrStmt>
</Document>`;

  it('extracts IBAN, opening/closing balances and entries', () => {
    const result = parseCamt053(CAMT_SAMPLE);
    expect(result.iban).toBe('ET123456789012');
    expect(result.balance_opening).toBe(10000);
    expect(result.balance_closing).toBe(12500);
    expect(result.transactions).toHaveLength(2);
    expect(result.transactions[0]).toMatchObject({ date: '2026-12-18', amount: 3000, name: 'Invoice payment' });
    expect(result.transactions[1]).toMatchObject({ date: '2026-12-19', amount: -500, ref: 'REF999', name: 'Bank charges' });
  });

  it('converts CAMT entries to statement lines with camt| import keys', () => {
    const result = parseCamt053(CAMT_SAMPLE);
    const lines = camtToLines(result);
    expect(lines).toHaveLength(2);
    expect(lines[0].import_key).toMatch(/^camt\|INV-2026-001/);
    expect(lines[0].amount).toBe(3000);
    expect(lines[1].import_key).toMatch(/^camt\|REF999/);
    expect(lines[1].amount).toBe(-500);
  });

  it('marks DBIT amounts as negative', () => {
    const result = parseCamt053(CAMT_SAMPLE);
    expect(result.transactions[1].amount).toBe(-500);
  });
});

// ── Reconciliation rules ──────────────────────────────────────────────────────

describe('Reconciliation rules', () => {
  const baseRule: ReconciliationRule = {
    id: 'r1', name: 'Bank Fee', account_id: 'acc-fee', label: 'Bank charges', is_write_off: true,
    match_label: 'bank charge', match_ref: null, match_partner: null,
    match_amount_min: null, match_amount_max: null,
  };

  it('matches a line by label substring (case insensitive)', () => {
    expect(matchesRule({ label: 'Monthly Bank Charge', ref: null, partner_name: null, amount: -15 }, baseRule)).toBe(true);
    expect(matchesRule({ label: 'Customer payment', ref: null, partner_name: null, amount: -15 }, baseRule)).toBe(false);
  });

  it('matches a line by ref substring', () => {
    const rule = { ...baseRule, match_label: null, match_ref: 'FEE' };
    expect(matchesRule({ label: 'Charge', ref: 'FEE-2026-12', partner_name: null, amount: -10 }, rule)).toBe(true);
    expect(matchesRule({ label: 'Charge', ref: null, partner_name: null, amount: -10 }, rule)).toBe(false);
  });

  it('matches a line by partner name', () => {
    const rule = { ...baseRule, match_label: null, match_partner: 'acme' };
    expect(matchesRule({ label: 'Invoice', ref: null, partner_name: 'Acme Corp', amount: 100 }, rule)).toBe(true);
    expect(matchesRule({ label: 'Invoice', ref: null, partner_name: null, amount: 100 }, rule)).toBe(false);
  });

  it('filters by amount range', () => {
    const rule = { ...baseRule, match_label: null, match_amount_min: 50, match_amount_max: 200 };
    expect(matchesRule({ label: 'x', ref: null, partner_name: null, amount: 100 }, rule)).toBe(true);
    expect(matchesRule({ label: 'x', ref: null, partner_name: null, amount: -100 }, rule)).toBe(true);
    expect(matchesRule({ label: 'x', ref: null, partner_name: null, amount: 10 }, rule)).toBe(false);
    expect(matchesRule({ label: 'x', ref: null, partner_name: null, amount: 300 }, rule)).toBe(false);
  });

  it('requires all conditions to pass (AND logic)', () => {
    const rule = { ...baseRule, match_ref: 'XYZ', match_amount_min: 10, match_amount_max: 20 };
    expect(matchesRule({ label: 'bank charge here', ref: 'XYZ', partner_name: null, amount: 15 }, rule)).toBe(true);
    expect(matchesRule({ label: 'bank charge here', ref: 'ABC', partner_name: null, amount: 15 }, rule)).toBe(false);
  });

  it('applyRules returns the first matching rule or null', () => {
    const rule2: ReconciliationRule = { ...baseRule, id: 'r2', name: 'Interest', match_label: 'interest', account_id: 'acc-interest', label: 'Interest income' };
    const line = { label: 'Interest earned', ref: null, partner_name: null, amount: 50 };
    expect(applyRules(line, [baseRule, rule2])?.id).toBe('r2');
    expect(applyRules({ label: 'nothing', ref: null, partner_name: null, amount: 1 }, [baseRule, rule2])).toBeNull();
  });
});
