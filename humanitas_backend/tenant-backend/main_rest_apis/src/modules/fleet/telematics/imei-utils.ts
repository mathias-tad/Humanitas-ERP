/**
 * IMEI validation utilities for fleet GPS device management.
 *
 * An IMEI is a 15-digit number whose last digit is a Luhn check digit.
 * Scanners and labels sometimes prefix it with "IMEI:" or contain spaces.
 */

/** Strip common prefixes and whitespace, extract the 15-digit IMEI. */
function cleanImei(raw: string): string | null {
  // Remove common prefixes
  let cleaned = raw.replace(/^IMEI[:\s]*/i, '').trim();
  // Strip all non-digits
  cleaned = cleaned.replace(/\D/g, '');
  // Some scanners include the TAC check (14 digits); we need exactly 15
  if (cleaned.length === 15) return cleaned;
  // If input has more than 15 digits, try taking first 15
  if (cleaned.length > 15) return cleaned.slice(0, 15);
  return null;
}

/** Luhn check on a string of digits. Returns true if the check digit is valid. */
function luhnCheck(digits: string): boolean {
  let sum = 0;
  const len = digits.length;
  for (let i = 0; i < len; i++) {
    let digit = parseInt(digits[len - 1 - i], 10);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

/**
 * Validate and clean an IMEI string.
 * Returns the 15-digit IMEI if valid, null otherwise.
 *
 * Usage:
 * ```ts
 * const imei = validateImei('IMEI: 356307042441013');
 * // '356307042441013'
 * ```
 */
export function validateImei(raw: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const imei = cleanImei(raw);
  if (!imei) return null;
  if (!/^\d{15}$/.test(imei)) return null;
  if (!luhnCheck(imei)) return null;
  return imei;
}
