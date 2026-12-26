/**
 * The calendar day of a value as YYYY-MM-DD, or '' when there is none.
 *
 * node-postgres returns DATE and TIMESTAMP columns as Date objects, so String(row.invoice_date)
 * is "Fri Dec 25 2026 …" and slicing it gives "Fri Dec 25" (posting an invoice then numbered it
 * for year NaN). A Date is read with local getters: a DATE comes back as local midnight, so
 * toISOString() could move it to the previous day. Text is cut to its first 10 characters.
 */
export function dayText(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return '';
    const p = (n: number) => String(n).padStart(2, '0');
    return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
  }
  return String(v).slice(0, 10);
}
