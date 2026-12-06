/// Pure, dependency-free monetary amount-in-words helper (English & Amharic).
library;

const _enOnes = <String>[
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen',
];

const _enTens = <String>[
  '', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety',
];

const _enScales = <String>['', 'thousand', 'million', 'billion'];

const _amOnes = <String>[
  'ዜሮ', 'አንድ', 'ሁለት', 'ሶስት', 'አራት', 'አምስት', 'ስድስት', 'ሰባት', 'ስምንት', 'ዘጠኝ',
];

const _amTens = <String>[
  '', 'አስር', 'ሃያ', 'ሰላሳ', 'አርባ', 'ሃምሳ', 'ስልሳ', 'ሰባ', 'ሰማንያ', 'ዘጠና',
];

const _amScales = <String>['', 'ሺህ', 'ሚሊዮን', 'ቢሊዮን'];

int _roundHalfToEvenCents(double amount) {
  if (!amount.isFinite || amount < 0 || amount > 999999999999.995) {
    throw RangeError('Amount out of supported range [0, 999999999999.99]: $amount');
  }
  final scaled = double.parse((amount * 100).toStringAsPrecision(15));
  final floor = scaled.floor();
  final frac = scaled - floor;
  if ((frac - 0.5).abs() < 1e-9) {
    return floor.isEven ? floor : floor + 1;
  }
  return scaled.round();
}

String _underThousandEn(int n) {
  final parts = <String>[];
  final hundreds = n ~/ 100;
  final rem = n % 100;
  if (hundreds > 0) {
    parts.add('${_enOnes[hundreds]} hundred');
  }
  if (rem > 0) {
    if (rem < 20) {
      parts.add(_enOnes[rem]);
    } else {
      final t = rem ~/ 10;
      final u = rem % 10;
      parts.add(u > 0 ? '${_enTens[t]}-${_enOnes[u]}' : _enTens[t]);
    }
  }
  return parts.join(' ');
}

String _intToWordsEn(int n) {
  if (n == 0) return 'zero';
  final groups = <int>[];
  var rem = n;
  while (rem > 0) {
    groups.add(rem % 1000);
    rem ~/= 1000;
  }
  final parts = <String>[];
  for (var i = groups.length - 1; i >= 0; i--) {
    final g = groups[i];
    if (g == 0) continue;
    final chunk = _underThousandEn(g);
    parts.add(_enScales[i].isNotEmpty ? '$chunk ${_enScales[i]}' : chunk);
  }
  // As MoR invoices print it: "One hundred ten thousand, six hundred forty-six birr".
  return parts.join(', ');
}

String _underThousandAm(int n) {
  final parts = <String>[];
  final hundreds = n ~/ 100;
  final rem = n % 100;
  if (hundreds > 0) {
    parts.add('${_amOnes[hundreds]} መቶ');
  }
  if (rem > 0) {
    if (rem < 10) {
      parts.add(_amOnes[rem]);
    } else if (rem == 10) {
      parts.add(_amTens[1]);
    } else if (rem < 20) {
      parts.add('አስራ ${_amOnes[rem - 10]}');
    } else {
      final t = rem ~/ 10;
      final u = rem % 10;
      parts.add(u > 0 ? '${_amTens[t]} ${_amOnes[u]}' : _amTens[t]);
    }
  }
  return parts.join(' ');
}

String _intToWordsAm(int n) {
  if (n == 0) return 'ዜሮ';
  final groups = <int>[];
  var rem = n;
  while (rem > 0) {
    groups.add(rem % 1000);
    rem ~/= 1000;
  }
  final parts = <String>[];
  for (var i = groups.length - 1; i >= 0; i--) {
    final g = groups[i];
    if (g == 0) continue;
    final chunk = _underThousandAm(g);
    parts.add(_amScales[i].isNotEmpty ? '$chunk ${_amScales[i]}' : chunk);
  }
  return parts.join(' ');
}

String _currencyUnitEn(String currency, int whole) {
  switch (currency) {
    case 'USD':
      return whole == 1 ? 'dollar' : 'dollars';
    case 'EUR':
      return whole == 1 ? 'euro' : 'euros';
    case 'ETB':
    default:
      return 'birr';
  }
}

String _currencyUnitAm(String currency) {
  switch (currency) {
    case 'USD':
      return 'ዶላር';
    case 'EUR':
      return 'ዩሮ';
    case 'ETB':
    default:
      return 'ብር';
  }
}

/// Convert [amount] (up to 999,999,999,999.99) into English ('en') or Amharic ('am') words.
String amountInWords(double amount, [String currency = 'ETB', String lang = 'en']) {
  final totalCents = _roundHalfToEvenCents(amount);
  final whole = totalCents ~/ 100;
  final cents = totalCents % 100;

  if (lang == 'am') {
    final unit = _currencyUnitAm(currency);
    final wholeWords = _intToWordsAm(whole);
    if (cents == 0) {
      return '$wholeWords $unit';
    }
    final centWords = _intToWordsAm(cents);
    return '$wholeWords $unit ከ$centWords ሳንቲም';
  }

  final unit = _currencyUnitEn(currency, whole);
  final wholeWords = _intToWordsEn(whole);
  final raw = cents == 0
      ? '$wholeWords $unit'
      : '$wholeWords $unit and ${_intToWordsEn(cents)} ${cents == 1 ? 'cent' : 'cents'}';
  return raw[0].toUpperCase() + raw.substring(1);
}
