import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/utils/ethiopian_date.dart';

void main() {
  test('converts known reference dates', () {
    expect(toEthiopian('2026-11-29'), const EthiopianDate(year: 2019, month: 3, day: 20));
    expect(toEthiopian('2026-09-11'), const EthiopianDate(year: 2019, month: 1, day: 1));
    expect(toEthiopian(DateTime(2026, 11, 29)), const EthiopianDate(year: 2019, month: 3, day: 20));
  });

  test('matches the dates printed on MoR invoices', () {
    expect(toEthiopian('2026-08-11'), const EthiopianDate(year: 2018, month: 12, day: 5));
    expect(ethiopianNumeric('2026-08-11'), '05-12-2018');
    expect(ethiopianNumeric('2026-11-29'), '20-03-2019');
  });

  test('handles 2027-09-11 / 2027-09-12 leap boundary', () {
    expect(isEthiopianLeap(2019), isTrue);
    expect(pagumeDays(2019), 6);
    expect(toEthiopian('2027-09-11'), const EthiopianDate(year: 2019, month: 13, day: 6));
    expect(toEthiopian('2027-09-12'), const EthiopianDate(year: 2020, month: 1, day: 1));
    expect(fromEthiopian(2019, 13, 6), '2027-09-11');
    expect(fromEthiopian(2020, 1, 1), '2027-09-12');
  });

  test('validates Pagume 5 vs 6 days', () {
    expect(pagumeDays(2018), 5);
    expect(fromEthiopian(2018, 13, 5), '2026-09-10');
    expect(() => fromEthiopian(2018, 13, 6), throwsRangeError);

    expect(pagumeDays(2015), 6);
    expect(fromEthiopian(2015, 13, 6), '2023-09-11');
    expect(fromEthiopian(2016, 1, 1), '2023-09-12');
    expect(() => fromEthiopian(2015, 13, 7), throwsRangeError);
  });

  test('formats Amharic and English dates', () {
    final d = toEthiopian('2026-11-29');
    expect(formatEthiopian(d, 'am'), 'ኅዳር 20 ቀን 2019 ዓ.ም.');
    expect(formatEthiopian(d, 'en'), 'Hidar 20, 2019 E.C.');
    expect(ethiopianMonthsEn, hasLength(13));
    expect(ethiopianMonthsAm, hasLength(13));
  });

  test('round-trips every day from 2020-01-01 to 2030-12-31', () {
    var dt = DateTime.utc(2020, 1, 1);
    final end = DateTime.utc(2030, 12, 31);
    var count = 0;
    while (!dt.isAfter(end)) {
      final iso =
          '${dt.year.toString().padLeft(4, '0')}-${dt.month.toString().padLeft(2, '0')}-${dt.day.toString().padLeft(2, '0')}';
      final eth = toEthiopian(iso);
      expect(eth.month, inInclusiveRange(1, 13));
      expect(eth.day, greaterThanOrEqualTo(1));
      expect(fromEthiopian(eth.year, eth.month, eth.day), iso);
      dt = dt.add(const Duration(days: 1));
      count++;
    }
    expect(count, 4018);
  });
}
