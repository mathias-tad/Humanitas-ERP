/// Pure, dependency-free Ethiopian calendar conversion and formatting helpers.
library;

class EthiopianDate {
  final int year;
  final int month;
  final int day;

  const EthiopianDate({required this.year, required this.month, required this.day});

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is EthiopianDate && year == other.year && month == other.month && day == other.day;

  @override
  int get hashCode => Object.hash(year, month, day);

  @override
  String toString() => 'EthiopianDate(year: $year, month: $month, day: $day)';
}

const ethiopianMonthsEn = <String>[
  'Meskerem',
  'Tikimt',
  'Hidar',
  'Tahsas',
  'Tir',
  'Yekatit',
  'Megabit',
  'Miazia',
  'Ginbot',
  'Sene',
  'Hamle',
  'Nehase',
  'Pagume',
];

const ethiopianMonthsAm = <String>[
  'መስከረም',
  'ጥቅምት',
  'ኅዳር',
  'ታኅሣሥ',
  'ጥር',
  'የካቲት',
  'መጋቢት',
  'ሚያዝያ',
  'ግንቦት',
  'ሰኔ',
  'ሐምሌ',
  'ነሐሴ',
  'ጳጉሜ',
];

bool _isGregorianLeap(int year) => (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;

bool isEthiopianLeap(int year) => (year + 1) % 4 == 0;

int pagumeDays(int year) => isEthiopianLeap(year) ? 6 : 5;

({int year, int month, int day}) _parseGregorian(Object date) {
  if (date is DateTime) {
    return (year: date.year, month: date.month, day: date.day);
  }
  if (date is String) {
    final m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(date.trim());
    if (m == null) {
      throw ArgumentError('Expected YYYY-MM-DD date string, got "$date"');
    }
    final y = int.parse(m.group(1)!);
    final mo = int.parse(m.group(2)!);
    final d = int.parse(m.group(3)!);
    final probe = DateTime.utc(y, mo, d);
    if (probe.year != y || probe.month != mo || probe.day != d) {
      throw ArgumentError('Invalid Gregorian date "$date"');
    }
    return (year: y, month: mo, day: d);
  }
  throw ArgumentError('Expected DateTime or YYYY-MM-DD String');
}

/// Convert a Gregorian [DateTime] or 'YYYY-MM-DD' [String] to [EthiopianDate].
EthiopianDate toEthiopian(Object date) {
  final g = _parseGregorian(date);
  final utcTarget = DateTime.utc(g.year, g.month, g.day);
  final newYearDay = _isGregorianLeap(g.year + 1) ? 12 : 11;
  final utcNewYear = DateTime.utc(g.year, 9, newYearDay);

  final int ethYear;
  final int diffDays;
  if (!utcTarget.isBefore(utcNewYear)) {
    ethYear = g.year - 7;
    diffDays = utcTarget.difference(utcNewYear).inDays;
  } else {
    final prevNewYearDay = _isGregorianLeap(g.year) ? 12 : 11;
    final utcPrevNewYear = DateTime.utc(g.year - 1, 9, prevNewYearDay);
    ethYear = g.year - 8;
    diffDays = utcTarget.difference(utcPrevNewYear).inDays;
  }

  return EthiopianDate(
    year: ethYear,
    month: (diffDays ~/ 30) + 1,
    day: (diffDays % 30) + 1,
  );
}

/// Convert an Ethiopian ([year], [month], [day]) to Gregorian 'YYYY-MM-DD'.
String fromEthiopian(int year, int month, int day) {
  if (month < 1 || month > 13) {
    throw RangeError.range(month, 1, 13, 'month');
  }
  final maxDay = month == 13 ? pagumeDays(year) : 30;
  if (day < 1 || day > maxDay) {
    throw RangeError.range(day, 1, maxDay, 'day');
  }

  final newYearGregYear = year + 7;
  final newYearDay = _isGregorianLeap(newYearGregYear + 1) ? 12 : 11;
  final offsetDays = (month - 1) * 30 + (day - 1);
  final dt = DateTime.utc(newYearGregYear, 9, newYearDay).add(Duration(days: offsetDays));
  final y = dt.year.toString().padLeft(4, '0');
  final m = dt.month.toString().padLeft(2, '0');
  final d = dt.day.toString().padLeft(2, '0');
  return '$y-$m-$d';
}

/// Format an [EthiopianDate] in Amharic ('am') or English ('en').
String formatEthiopian(EthiopianDate d, [String lang = 'en']) {
  if (d.month < 1 || d.month > 13) {
    throw RangeError.range(d.month, 1, 13, 'month');
  }
  if (lang == 'am') {
    final monthName = ethiopianMonthsAm[d.month - 1];
    return '$monthName ${d.day} ቀን ${d.year} ዓ.ም.';
  }
  final monthName = ethiopianMonthsEn[d.month - 1];
  return '$monthName ${d.day}, ${d.year} E.C.';
}

/// DD-MM-YYYY with the Ethiopian date, as MoR invoices print it ("05-12-2018" + " ዓ/ም").
String ethiopianNumeric(Object date) {
  final d = toEthiopian(date);
  return '${d.day.toString().padLeft(2, '0')}-${d.month.toString().padLeft(2, '0')}-${d.year}';
}
