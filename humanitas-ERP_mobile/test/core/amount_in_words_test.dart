import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/utils/amount_in_words.dart';

void main() {
  test('formats English birr and cents', () {
    expect(
      amountInWords(117300.5, 'ETB', 'en'),
      'One hundred seventeen thousand, three hundred birr and fifty cents',
    );
    expect(amountInWords(0, 'ETB', 'en'), 'Zero birr');
    expect(amountInWords(100, 'ETB', 'en'), 'One hundred birr');
    expect(amountInWords(1.01, 'ETB', 'en'), 'One birr and one cent');
  });

  test('formats Amharic birr and cents', () {
    expect(
      amountInWords(117300.5, 'ETB', 'am'),
      'አንድ መቶ አስራ ሰባት ሺህ ሶስት መቶ ብር ከሃምሳ ሳንቲም',
    );
    expect(amountInWords(0, 'ETB', 'am'), 'ዜሮ ብር');
    expect(amountInWords(100, 'ETB', 'am'), 'አንድ መቶ ብር');
    expect(amountInWords(25.1, 'ETB', 'am'), 'ሃያ አምስት ብር ከአስር ሳንቲም');
  });

  test('supports up to 999,999,999,999.99', () {
    expect(
      amountInWords(999999999999.99, 'ETB', 'en'),
      'Nine hundred ninety-nine billion, nine hundred ninety-nine million, nine hundred ninety-nine thousand, nine hundred ninety-nine birr and ninety-nine cents',
    );
    expect(
      amountInWords(999999999999.99, 'ETB', 'am'),
      'ዘጠኝ መቶ ዘጠና ዘጠኝ ቢሊዮን ዘጠኝ መቶ ዘጠና ዘጠኝ ሚሊዮን ዘጠኝ መቶ ዘጠና ዘጠኝ ሺህ ዘጠኝ መቶ ዘጠና ዘጠኝ ብር ከዘጠና ዘጠኝ ሳንቲም',
    );
  });

  test('applies round-half-to-even before formatting', () {
    expect(amountInWords(0.125, 'ETB', 'en'), 'Zero birr and twelve cents');
    expect(amountInWords(0.135, 'ETB', 'en'), 'Zero birr and fourteen cents');
    expect(amountInWords(10.005, 'ETB', 'en'), 'Ten birr');
    expect(amountInWords(10.015, 'ETB', 'en'), 'Ten birr and two cents');
  });

  test('supports USD and EUR', () {
    expect(amountInWords(1, 'USD', 'en'), 'One dollar');
    expect(amountInWords(2, 'EUR', 'en'), 'Two euros');
    expect(amountInWords(5, 'USD', 'am'), 'አምስት ዶላር');
  });

  test('reads like the amounts on MoR invoices', () {
    expect(amountInWords(110646, 'ETB', 'en'), 'One hundred ten thousand, six hundred forty-six birr');
    expect(amountInWords(2808, 'ETB', 'en'), 'Two thousand, eight hundred eight birr');
  });
}
