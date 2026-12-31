import type { ReactNode } from 'react';
import { MorQr } from './MorQr';
import { ethiopianNumeric } from '@/lib/ethiopianDate';
import { gcDate, localIso, money, na, time } from '@/lib/printFormat';
import { RETAIL_TYPES, printTitle, printTotals, receiptDescription, type InvoicePrint, type PaymentPrint } from '@/hooks/useInvoicing';
import { words } from './MorDocument';

/** Thermal roll widths (featureslist §39 Printing & Delivery). */
export type PaperSize = 'a4' | '80mm' | '58mm';
export const PAPER_SIZES: { value: PaperSize; label: string }[] = [
  { value: 'a4', label: 'A4' },
  { value: '80mm', label: 'Receipt 80 mm' },
  { value: '58mm', label: 'Receipt 58 mm' },
];
export const isThermal = (p: string | null | undefined): p is '80mm' | '58mm' => p === '80mm' || p === '58mm';

/**
 * The MoR invoice and cash receipt on a thermal roll (80 or 58 mm): the same content as the A4
 * layout (seller with TIN and VAT number, document number, both calendars, IRN/RRN and system
 * number or the "not registered" warning, buyer with TIN for B2B, lines with tax codes, the MoR
 * totals, the amount in words, payment method and QR), one column, sized for the roll.
 */
function thermalCss(w: '80mm' | '58mm') {
  const body = w === '58mm' ? 48 : 72; // printable width in mm
  return `
@page { size: ${w} auto; margin: 2mm; }
.mor-thermal { font-family: 'Noto Sans Ethiopic', 'Nyala', 'Abyssinica SIL', Arial, sans-serif; color: black; background: white;
  width: ${body}mm; margin: 0 auto; font-size: ${w === '58mm' ? 8 : 9}px; line-height: 1.3; }
.mor-thermal .c { text-align: center; }
.mor-thermal .b { font-weight: 700; }
.mor-thermal .r { display: flex; justify-content: space-between; gap: 4px; }
.mor-thermal .r > span:last-child { text-align: right; font-variant-numeric: tabular-nums; }
.mor-thermal .hr { border-top: 1px dashed black; margin: 3px 0; }
.mor-thermal .mono { font-family: monospace; word-break: break-all; font-size: ${w === '58mm' ? 7 : 8}px; }
.mor-thermal .warn { font-weight: 700; text-align: center; border: 1px solid black; padding: 2px; margin: 2px 0; }
@media print {
  body * { visibility: hidden !important; }
  .mor-thermal, .mor-thermal * { visibility: visible !important; }
  .mor-thermal { position: absolute; left: 0; top: 0; }
  .no-print { display: none !important; }
}`;
}

function Row({ l, v, b }: { l: ReactNode; v: ReactNode; b?: boolean }) {
  return <div className={`r${b ? ' b' : ''}`}><span>{l}</span><span>{v}</span></div>;
}

function Seller({ s }: { s: InvoicePrint['seller'] }) {
  return (
    <div className="c">
      {s.logo_url && <img src={s.logo_url} alt="" style={{ maxHeight: '12mm', maxWidth: '60%', margin: '0 auto 2px', display: 'block' }} />}
      <div className="b" style={{ fontSize: '1.25em' }}>{na(s.legal_name)}</div>
      {s.trade_name && s.trade_name !== s.legal_name && <div>{s.trade_name}</div>}
      <div>TIN: {na(s.tin)}{s.vat_number ? ` · VAT: ${s.vat_number}` : ''}</div>
      <div>{[s.city, s.subcity, s.wereda ? `W. ${s.wereda}` : null, s.house_number ? `H.No ${s.house_number}` : null].filter(Boolean).join(', ')}</div>
      {s.phone && <div>Tel: {s.phone}</div>}
    </div>
  );
}

function MorBlock({ label, value, system, qr, einvoicing, w }: { label: string; value: string | null; system: string | null; qr: string | null; einvoicing: boolean; w: '80mm' | '58mm' }) {
  if (!value && !einvoicing) return null;
  return (
    <>
      {value ? (
        <>
          <div className="b">{label}:</div>
          <div className="mono">{value}</div>
        </>
      ) : (
        <div className="warn">{label === 'IRN' ? 'Not registered with MoR – not a valid tax invoice' : 'Not registered with MoR'}</div>
      )}
      <Row l="System No." v={na(system)} />
      {qr && <div className="c" style={{ margin: '3px 0' }}><MorQr value={qr} fallback={value} size={w === '58mm' ? 110 : 140} style={{ margin: '0 auto', display: 'block' }} /></div>}
    </>
  );
}

/** An invoice, credit or debit note on a thermal roll. */
export function MorThermalInvoice({ data, width, printedAt = new Date() }: { data: InvoicePrint; width: '80mm' | '58mm'; printedAt?: Date }) {
  const i = data;
  const posted = i.posted_at ? new Date(i.posted_at) : new Date(`${String(i.invoice_date).slice(0, 10)}T00:00:00`);
  const t = printTotals(i);
  const title = printTitle(i);
  const products = i.lines.filter((l) => !l.display_type);
  const zero = ['EXP', 'G2B', 'G2C'].includes(i.transaction_type);
  const b2b = !RETAIL_TYPES.includes(i.transaction_type);
  return (
    <div className="mor-thermal" data-paper={width}>
      <style>{thermalCss(width)}</style>
      <Seller s={i.seller} />
      <div className="hr" />
      <div className="c b">{title.am}</div>
      <div className="c">{title.en}</div>
      {i.document_type !== 'INV' && i.reason && <div className="c">{i.reason}{i.reversed_invoice_name ? ` · ${i.reversed_invoice_name}` : ''}</div>}
      <div className="c">Type: {i.transaction_type}</div>
      <div className="hr" />
      <Row l="Doc No" v={i.eims_document_number ?? i.name ?? 'Draft'} />
      <Row l="Date" v={`${gcDate(posted)} G.C`} />
      <Row l="ቀን" v={`${ethiopianNumeric(localIso(posted))} ዓ/ም`} />
      <Row l="Time" v={time(posted)} />
      <Row l="Ref" v={i.name ?? 'Draft'} />
      <MorBlock label="IRN" value={i.irn} system={i.eims_system_number ?? i.seller.system_number} qr={i.irn ? (i.eims_signed_qr || i.irn) : null}
        einvoicing={i.seller.einvoicing !== false} w={width} />
      {i.related_irn && <><div className="b">Related IRN:</div><div className="mono">{i.related_irn}</div></>}
      <div className="hr" />
      <div><span className="b">To:</span> {na(i.customer_name)}</div>
      {b2b && <Row l="TIN" v={na(i.customer_tin)} />}
      {b2b && i.customer_vat_number && <Row l="VAT No" v={i.customer_vat_number} />}
      {i.customer_phone && <Row l="Phone" v={i.customer_phone} />}
      <div className="hr" />
      {products.map((l, n) => (
        <div key={l.id ?? n} style={{ marginBottom: 2 }}>
          <div>{n + 1}. {l.name}</div>
          <Row
            l={<>{Number(l.quantity).toFixed(2)} {l.unit_code ?? ''} × {money(l.unit_price)} · {zero && ['VAT15', 'TOT2', 'TOT10'].includes(l.tax_code ?? '') ? 'VAT0' : l.tax_code}</>}
            v={money(l.line_total)}
          />
          {Number(l.discount_amount) > 0 && <Row l="  Discount" v={`-${money(l.discount_amount)}`} />}
          {Number(l.excise_amount) > 0 && <Row l="  Excise" v={money(l.excise_amount)} />}
        </div>
      ))}
      <div className="hr" />
      <Row l={`Total Amount (${i.currency})`} v={money(t.total_amount)} />
      {t.excise > 0 && <Row l="Excise / EXT" v={money(t.excise)} />}
      {t.discount > 0 && <Row l="Discount" v={money(t.discount)} />}
      <Row l="Taxable Total" v={money(t.taxable_total)} />
      <Row l="VAT 15%" v={money(t.vat)} />
      <Row l="VAT 0 / EX total" v={money(t.non_taxable_total)} />
      {t.withheld_3 > 0 && <Row l="Withheld 3%" v={money(t.withheld_3)} />}
      {t.vat_withheld > 0 && <Row l="VAT Withheld" v={money(t.vat_withheld)} />}
      <div className="hr" />
      <Row l="TOTAL incl. tax" v={money(t.total_including_tax)} b />
      <div style={{ marginTop: 2 }}>{words(t.total_including_tax, i.currency)}</div>
      <Row l="Payment" v={i.payment_term === 'CREDIT' ? 'CREDIT' : i.payment_mode} />
      {i.state === 'cancel' && <div className="warn">CANCELLED{i.cancel_reason ? `: ${i.cancel_reason}` : ''}</div>}
      <div className="hr" />
      <div className="c">Printed {gcDate(printedAt)} {time(printedAt)}</div>
    </div>
  );
}

/** A payment as the MoR cash receipt voucher on a thermal roll. */
export function MorThermalReceipt({ data, width, printedAt = new Date() }: { data: PaymentPrint; width: '80mm' | '58mm'; printedAt?: Date }) {
  const { payment: p, invoice: i, seller } = data;
  const at = new Date(p.payment_date ? `${String(p.payment_date).slice(0, 10)}T${time(new Date())}` : Date.now());
  const total = Number(i.amount_total) - Number(i.amount_vat_withheld);
  const b2b = !RETAIL_TYPES.includes(i.transaction_type);
  return (
    <div className="mor-thermal" data-paper={width}>
      <style>{thermalCss(width)}</style>
      <Seller s={seller} />
      <div className="hr" />
      <div className="c b">የገንዘብ መቀበያ ደረሰኝ</div>
      <div className="c">Cash Receipt Voucher</div>
      <div className="hr" />
      <Row l="Doc No" v={p.name} />
      <Row l="Date" v={`${gcDate(at)} G.C`} />
      <Row l="ቀን" v={`${ethiopianNumeric(localIso(at))} ዓ/ም`} />
      <Row l="Time" v={time(at)} />
      <MorBlock label="Receipt RRN" value={p.rrn} system={i.eims_system_number ?? seller.system_number} qr={p.rrn} einvoicing={seller.einvoicing !== false} w={width} />
      <div className="hr" />
      <div><span className="b">From:</span> {na(i.customer_name)}</div>
      {b2b && <Row l="TIN" v={na(i.customer_tin)} />}
      <div className="b" style={{ marginTop: 2 }}>Invoice IRN:</div>
      <div className="mono">{i.irn ?? (seller.einvoicing === false ? i.name : 'NOT REGISTERED WITH MoR')}</div>
      <div className="hr" />
      <Row l={`Invoice total (${i.currency})`} v={money(total)} />
      <Row l="Previously paid" v={money(p.previously_paid)} />
      <Row l="Remaining" v={money(p.remaining_amount)} />
      <Row l="Collected" v={money(p.amount)} b />
      <div style={{ marginTop: 2 }}>{words(total, i.currency)}</div>
      <Row l="Payment" v={receiptDescription(p)} />
      {p.state === 'cancelled' && <div className="warn">CANCELLED{p.cancel_reason ? `: ${p.cancel_reason}` : ''}</div>}
      <div className="hr" />
      <div className="c">Printed {gcDate(printedAt)} {time(printedAt)}</div>
    </div>
  );
}
