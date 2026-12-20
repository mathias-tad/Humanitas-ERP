import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/accounting/models/bank_models.dart';

void main() {
  test('BankStatement reads its lines and match states', () {
    final s = BankStatement.fromJson({
      'id': 's1',
      'name': 'BNK 2026-12',
      'date': '2026-12-10',
      'state': 'open',
      'balance_start': '50000.00',
      'balance_end': '62487.00',
      'lines_total': '12487.00',
      'computed_end': '62487.00',
      'reconciled_count': 1,
      'problem': '1 line(s) are not reconciled yet',
      'lines': [
        {'id': 'l1', 'date': '2026-12-02', 'label': 'Transfer', 'amount': '11500.00', 'match_count': 1, 'reconciled': true, 'needs_review': false},
        {'id': 'l2', 'date': '2026-12-06', 'label': 'Fee', 'amount': '-25.00', 'match_count': 0, 'reconciled': false, 'write_off_entry_id': null},
        {'id': 'l3', 'date': '2026-12-07', 'label': 'Reversed', 'amount': '10.00', 'match_count': 1, 'reconciled': true, 'needs_review': true, 'write_off_entry_id': 'e1'},
      ],
    });
    expect(s.summary.name, 'BNK 2026-12');
    expect(s.summary.confirmed, isFalse);
    expect(s.computedEnd, 62487);
    expect(s.problem, isNotNull);
    expect(s.lines.map((l) => l.reconciled), [true, false, true]);
    expect(s.lines[1].amount, -25);
    expect(s.lines[2].needsReview, isTrue);
    expect(s.lines[2].writeOff, isTrue);
  });

  test('remainderCents adds payments in cents', () {
    const a = BankCandidate(id: 'a', amount: 0.1);
    const b = BankCandidate(id: 'b', amount: 0.2);
    expect(remainderCents(0.3, [a, b]), 0);
    expect(remainderCents(-1025, [const BankCandidate(id: 'c', amount: -1000)]), -2500);
    expect(remainderCents(500, const []), 50000);
  });

  test('BankJournal and BankCandidate parse the API', () {
    final j = BankJournal.fromJson({'id': 'j1', 'code': 'BNK', 'name': 'Bank', 'journal_type': 'bank', 'book_balance': '1687.00', 'lines_to_reconcile': 2});
    expect(j.bookBalance, 1687);
    expect(j.linesToReconcile, 2);
    expect(j.lastStatementBalance, isNull);
    final c = BankCandidate.fromJson({'id': 'i1', 'date': '2026-12-02', 'entry_name': 'BNK/2026/00001', 'amount': '11500.00', 'exact': true});
    expect(c.exact, isTrue);
    expect(c.amount, 11500);
  });
}
