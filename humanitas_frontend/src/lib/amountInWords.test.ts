import { describe, expect, it } from 'vitest';
import { amountInWords } from './amountInWords';

describe('amountInWords', () => {
  it('formats English birr and cents', () => {
    expect(amountInWords(117300.5, 'ETB', 'en')).toBe(
      'One hundred seventeen thousand, three hundred birr and fifty cents',
    );
    expect(amountInWords(0, 'ETB', 'en')).toBe('Zero birr');
    expect(amountInWords(100, 'ETB', 'en')).toBe('One hundred birr');
    expect(amountInWords(1.01, 'ETB', 'en')).toBe('One birr and one cent');
  });

  it('formats Amharic birr and cents', () => {
    expect(amountInWords(117300.5, 'ETB', 'am')).toBe(
      'አንድ መቶ አስራ ሰባት ሺህ ሶስት መቶ ብር ከሃምሳ ሳንቲም',
    );
    expect(amountInWords(0, 'ETB', 'am')).toBe('ዜሮ ብር');
    expect(amountInWords(100, 'ETB', 'am')).toBe('አንድ መቶ ብር');
    expect(amountInWords(25.1, 'ETB', 'am')).toBe('ሃያ አምስት ብር ከአስር ሳንቲም');
  });

  it('supports up to 999,999,999,999.99', () => {
    expect(amountInWords(999_999_999_999.99, 'ETB', 'en')).toBe(
      'Nine hundred ninety-nine billion, nine hundred ninety-nine million, nine hundred ninety-nine thousand, nine hundred ninety-nine birr and ninety-nine cents',
    );
    expect(amountInWords(999_999_999_999.99, 'ETB', 'am')).toBe(
      'ዘጠኝ መቶ ዘጠና ዘጠኝ ቢሊዮን ዘጠኝ መቶ ዘጠና ዘጠኝ ሚሊዮን ዘጠኝ መቶ ዘጠና ዘጠኝ ሺህ ዘጠኝ መቶ ዘጠና ዘጠኝ ብር ከዘጠና ዘጠኝ ሳንቲም',
    );
  });

  it('applies round-half-to-even before formatting', () => {
    expect(amountInWords(0.125, 'ETB', 'en')).toBe('Zero birr and twelve cents');
    expect(amountInWords(0.135, 'ETB', 'en')).toBe('Zero birr and fourteen cents');
    expect(amountInWords(10.005, 'ETB', 'en')).toBe('Ten birr');
    expect(amountInWords(10.015, 'ETB', 'en')).toBe('Ten birr and two cents');
  });

  it('reads like the amounts on MoR invoices', () => {
    expect(amountInWords(110646, 'ETB', 'en')).toBe('One hundred ten thousand, six hundred forty-six birr');
    expect(amountInWords(2808, 'ETB', 'en')).toBe('Two thousand, eight hundred eight birr');
  });

  it('supports USD and EUR', () => {
    expect(amountInWords(1, 'USD', 'en')).toBe('One dollar');
    expect(amountInWords(2, 'EUR', 'en')).toBe('Two euros');
    expect(amountInWords(5, 'USD', 'am')).toBe('አምስት ዶላር');
  });
});
