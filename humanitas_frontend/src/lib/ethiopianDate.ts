export interface EthiopianDate {
  year: number;
  month: number;
  day: number;
}

export const ETHIOPIAN_MONTHS_EN = [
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
] as const;

export const ETHIOPIAN_MONTHS_AM = [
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
] as const;

const MS_PER_DAY = 86_400_000;

function isGregorianLeap(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function isEthiopianLeap(year: number): boolean {
  return (year + 1) % 4 === 0;
}

export function pagumeDays(year: number): number {
  return isEthiopianLeap(year) ? 6 : 5;
}

function parseGregorian(input: Date | string): { year: number; month: number; day: number } {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      throw new RangeError('Invalid Date');
    }
    return {
      year: input.getFullYear(),
      month: input.getMonth() + 1,
      day: input.getDate(),
    };
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
  if (!match) {
    throw new RangeError(`Expected YYYY-MM-DD date string, got "${input}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid Gregorian date "${input}"`);
  }
  return { year, month, day };
}

/** Convert a Gregorian Date or 'YYYY-MM-DD' string to Ethiopian { year, month (1-13), day }. */
export function toEthiopian(date: Date | string): EthiopianDate {
  const { year: gy, month: gm, day: gd } = parseGregorian(date);
  const utcTarget = Date.UTC(gy, gm - 1, gd);

  const newYearDay = isGregorianLeap(gy + 1) ? 12 : 11;
  const utcNewYear = Date.UTC(gy, 8, newYearDay);

  let ethYear: number;
  let diffDays: number;
  if (utcTarget >= utcNewYear) {
    ethYear = gy - 7;
    diffDays = Math.round((utcTarget - utcNewYear) / MS_PER_DAY);
  } else {
    const prevNewYearDay = isGregorianLeap(gy) ? 12 : 11;
    const utcPrevNewYear = Date.UTC(gy - 1, 8, prevNewYearDay);
    ethYear = gy - 8;
    diffDays = Math.round((utcTarget - utcPrevNewYear) / MS_PER_DAY);
  }

  return {
    year: ethYear,
    month: Math.floor(diffDays / 30) + 1,
    day: (diffDays % 30) + 1,
  };
}

/** Convert an Ethiopian (year, month, day) to Gregorian 'YYYY-MM-DD'. */
export function fromEthiopian(year: number, month: number, day: number): string {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    throw new RangeError('Ethiopian date components must be integers');
  }
  if (month < 1 || month > 13) {
    throw new RangeError(`Ethiopian month must be 1-13, got ${month}`);
  }
  const maxDay = month === 13 ? pagumeDays(year) : 30;
  if (day < 1 || day > maxDay) {
    throw new RangeError(`Ethiopian day must be 1-${maxDay} for month ${month}, got ${day}`);
  }

  const newYearGregYear = year + 7;
  const newYearDay = isGregorianLeap(newYearGregYear + 1) ? 12 : 11;
  const offsetDays = (month - 1) * 30 + (day - 1);
  const utc = Date.UTC(newYearGregYear, 8, newYearDay + offsetDays);
  const dt = new Date(utc);
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Format an EthiopianDate in Amharic ('am') or English ('en'). */
export function formatEthiopian(d: EthiopianDate, lang: 'am' | 'en' = 'en'): string {
  if (d.month < 1 || d.month > 13) {
    throw new RangeError(`Ethiopian month must be 1-13, got ${d.month}`);
  }
  if (lang === 'am') {
    const monthName = ETHIOPIAN_MONTHS_AM[d.month - 1];
    return `${monthName} ${d.day} ቀን ${d.year} ዓ.ም.`;
  }
  const monthName = ETHIOPIAN_MONTHS_EN[d.month - 1];
  return `${monthName} ${d.day}, ${d.year} E.C.`;
}

/** DD-MM-YYYY with the Ethiopian date, as MoR invoices print it ("05-12-2018" + " ዓ/ም"). */
export function ethiopianNumeric(date: Date | string): string {
  const d = toEthiopian(date);
  return `${String(d.day).padStart(2, '0')}-${String(d.month).padStart(2, '0')}-${d.year}`;
}
