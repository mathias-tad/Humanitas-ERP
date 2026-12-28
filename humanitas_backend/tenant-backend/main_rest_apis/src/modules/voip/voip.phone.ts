/**
 * Ethiopian & international phone number normalization helpers.
 * Converts 09..., 07..., +2519..., 2519..., 002519... to canonical +2519...
 * and produces match variants for contact / lead / order lookup.
 */

export function normalizePhoneNumber(raw: string | null | undefined): string {
  if (!raw) return '';
  let cleaned = String(raw).trim();
  if (!cleaned) return '';

  // Strip SIP URI wrapper if present (e.g., sip:+251911000000@pbx.example.com)
  if (cleaned.toLowerCase().startsWith('sip:')) {
    cleaned = cleaned.slice(4);
  }
  const atIdx = cleaned.indexOf('@');
  if (atIdx !== -1) {
    cleaned = cleaned.slice(0, atIdx);
  }

  const hasPlus = cleaned.startsWith('+');
  const digits = cleaned.replace(/\D/g, '');
  if (!digits) return '';

  // 00251... -> +251...
  if (digits.startsWith('00251') && digits.length >= 14) {
    return `+${digits.slice(2)}`;
  }
  // 2519... / 2517... / 2511... -> +251...
  if (digits.startsWith('251') && digits.length >= 12) {
    return `+${digits}`;
  }
  // Ethiopian local mobile/landline: 09..., 07..., 01... (10 digits starting with 0)
  if (digits.startsWith('0') && digits.length === 10 && /^0[1-9]/.test(digits)) {
    return `+251${digits.slice(1)}`;
  }
  // Bare 9-digit Ethiopian mobile/landline starting with 9 or 7
  if ((digits.startsWith('9') || digits.startsWith('7')) && digits.length === 9) {
    return `+251${digits}`;
  }

  return hasPlus ? `+${digits}` : digits;
}

/**
 * All reasonable string variants a contact record might store for a given phone number.
 */
export function phoneMatchVariants(raw: string | null | undefined): string[] {
  const normalized = normalizePhoneNumber(raw);
  if (!normalized) return [];
  const out = new Set<string>([normalized]);
  const digits = normalized.replace(/\D/g, '');
  if (digits) out.add(digits);

  if (normalized.startsWith('+251') && normalized.length >= 13) {
    const subscriber = normalized.slice(4); // e.g. 911000000
    out.add(subscriber);
    out.add(`0${subscriber}`);
    out.add(`251${subscriber}`);
    out.add(`+251${subscriber}`);
    out.add(`00251${subscriber}`);
  }
  return [...out];
}
