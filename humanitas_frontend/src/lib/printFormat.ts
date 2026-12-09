/**
 * Formatting shared by every printed document (featureslist §41): invoices and receipts, quotations
 * and sales orders, delivery slips, picking lists and packing slips. Platform code, so any module
 * can print without importing another module (AGENTS.md rule 30).
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** 08-12-2026 */
export const gcDate = (d: Date) => `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
/** 14:05:09 */
export const time = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
/** 2026-12-08 in local time */
export const localIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Empty values print as N/A, as MoR's layout does. */
export const na = (v: string | number | null | undefined) => (v === null || v === undefined || String(v).trim() === '' ? 'N/A' : String(v));

/** Format a number with two decimals and thousands separators, with an optional currency suffix. */
export function money(v: string | number | null | undefined, currency?: string): string {
  const n = Number(v ?? 0);
  const s = (Number.isFinite(n) ? n : 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency ? `${s} ${currency}` : s;
}

/** The company block at the top of a printed document. */
export interface PrintSeller {
  legal_name: string | null;
  trade_name?: string | null;
  tin: string | null;
  sub_tin?: string | null;
  vat_number: string | null;
  vat_registered_on?: string | null;
  region?: string | null;
  city: string | null;
  zone?: string | null;
  subcity?: string | null;
  wereda?: string | null;
  kebele?: string | null;
  house_number?: string | null;
  phone: string | null;
  email: string | null;
  logo_url?: string | null;
}
