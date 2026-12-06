export type AmountCurrency = 'ETB' | 'USD' | 'EUR';
export type AmountLang = 'en' | 'am';

const EN_ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen',
];

const EN_TENS = [
  '', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety',
];

const EN_SCALES = ['', 'thousand', 'million', 'billion'];

const AM_ONES = [
  'ዜሮ', 'አንድ', 'ሁለት', 'ሶስት', 'አራት', 'አምስት', 'ስድስት', 'ሰባት', 'ስምንት', 'ዘጠኝ',
];

const AM_TENS = [
  '', 'አስር', 'ሃያ', 'ሰላሳ', 'አርባ', 'ሃምሳ', 'ስልሳ', 'ሰባ', 'ሰማንያ', 'ዘጠና',
];

const AM_SCALES = ['', 'ሺህ', 'ሚሊዮን', 'ቢሊዮን'];

function roundHalfToEvenCents(amount: number): number {
  if (!Number.isFinite(amount) || amount < 0 || amount > 999_999_999_999.995) {
    throw new RangeError(`Amount out of supported range [0, 999999999999.99]: ${amount}`);
  }
  const scaled = Number((amount * 100).toPrecision(15));
  const floor = Math.floor(scaled);
  const frac = scaled - floor;
  if (Math.abs(frac - 0.5) < 1e-9) {
    return floor % 2 === 0 ? floor : floor + 1;
  }
  return Math.round(scaled);
}

function underThousandEn(n: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rem = n % 100;
  if (hundreds > 0) {
    parts.push(`${EN_ONES[hundreds]} hundred`);
  }
  if (rem > 0) {
    if (rem < 20) {
      parts.push(EN_ONES[rem]);
    } else {
      const t = Math.floor(rem / 10);
      const u = rem % 10;
      parts.push(u > 0 ? `${EN_TENS[t]}-${EN_ONES[u]}` : EN_TENS[t]);
    }
  }
  return parts.join(' ');
}

function intToWordsEn(n: number): string {
  if (n === 0) return 'zero';
  const groups: number[] = [];
  let rem = n;
  while (rem > 0) {
    groups.push(rem % 1000);
    rem = Math.floor(rem / 1000);
  }
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g === 0) continue;
    const chunk = underThousandEn(g);
    parts.push(EN_SCALES[i] ? `${chunk} ${EN_SCALES[i]}` : chunk);
  }
  // As MoR invoices print it: "One hundred ten thousand, six hundred forty-six birr".
  return parts.join(', ');
}

function underThousandAm(n: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rem = n % 100;
  if (hundreds > 0) {
    parts.push(`${AM_ONES[hundreds]} መቶ`);
  }
  if (rem > 0) {
    if (rem < 10) {
      parts.push(AM_ONES[rem]);
    } else if (rem === 10) {
      parts.push(AM_TENS[1]);
    } else if (rem < 20) {
      parts.push(`አስራ ${AM_ONES[rem - 10]}`);
    } else {
      const t = Math.floor(rem / 10);
      const u = rem % 10;
      parts.push(u > 0 ? `${AM_TENS[t]} ${AM_ONES[u]}` : AM_TENS[t]);
    }
  }
  return parts.join(' ');
}

function intToWordsAm(n: number): string {
  if (n === 0) return 'ዜሮ';
  const groups: number[] = [];
  let rem = n;
  while (rem > 0) {
    groups.push(rem % 1000);
    rem = Math.floor(rem / 1000);
  }
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g === 0) continue;
    const chunk = underThousandAm(g);
    parts.push(AM_SCALES[i] ? `${chunk} ${AM_SCALES[i]}` : chunk);
  }
  return parts.join(' ');
}

function currencyUnitEn(currency: AmountCurrency, whole: number): string {
  switch (currency) {
    case 'USD':
      return whole === 1 ? 'dollar' : 'dollars';
    case 'EUR':
      return whole === 1 ? 'euro' : 'euros';
    case 'ETB':
    default:
      return 'birr';
  }
}

function currencyUnitAm(currency: AmountCurrency): string {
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

/** Convert a monetary amount (English as printed on MoR invoices: groups separated by commas, forty-six hyphenated) (up to 999,999,999,999.99) to English or Amharic words using banker's rounding. */
export function amountInWords(
  amount: number,
  currency: AmountCurrency = 'ETB',
  lang: AmountLang = 'en',
): string {
  const totalCents = roundHalfToEvenCents(amount);
  const whole = Math.floor(totalCents / 100);
  const cents = totalCents % 100;

  if (lang === 'am') {
    const unit = currencyUnitAm(currency);
    const wholeWords = intToWordsAm(whole);
    if (cents === 0) {
      return `${wholeWords} ${unit}`;
    }
    const centWords = intToWordsAm(cents);
    return `${wholeWords} ${unit} ከ${centWords} ሳንቲም`;
  }

  const unit = currencyUnitEn(currency, whole);
  const wholeWords = intToWordsEn(whole);
  const raw =
    cents === 0
      ? `${wholeWords} ${unit}`
      : `${wholeWords} ${unit} and ${intToWordsEn(cents)} ${cents === 1 ? 'cent' : 'cents'}`;
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}
