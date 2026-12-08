import type { ReactNode } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ethiopianNumeric } from '@/lib/ethiopianDate';
import { amountInWords } from '@/lib/amountInWords';
import { money } from '@/hooks/useSales';
import {
  RETAIL_TYPES, na, printTitle, printTotals, receiptDescription,
  type InvoiceDetail, type InvoicePrint, type PaymentPrint, type Seller,
} from '@/hooks/useInvoicing';

/**
 * Printed MoR documents (featureslist §39 and §41), laid out like the e-invoices MoR-accredited
 * systems print (the sample in docs, tewosERP eims_invoice_report.xml): A4, Amharic and English
 * labels, both calendars, IRN and QR, seller and buyer blocks, the 10-column line table, the MoR
 * totals block, the amount in words and the payment method. Printed with the browser (or saved as PDF).
 */

const pad = (n: number) => String(n).padStart(2, '0');
export const gcDate = (d: Date) => `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
export const time = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
export const localIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const words = (n: number, currency: string) => amountInWords(Math.max(0, n), (['ETB', 'USD', 'EUR'].includes(currency) ? currency : 'ETB') as 'ETB' | 'USD' | 'EUR', 'en');

export const PRINT_CSS = `
@page { size: A4; margin: 10mm; }
.mor-print { font-family: 'Noto Sans Ethiopic', 'Nyala', 'Abyssinica SIL', Arial, sans-serif; color: #111; background: #fff; width: 190mm; margin: 0 auto; font-size: 9.5px; line-height: 1.35; }
.mor-print table { border-collapse: collapse; width: 100%; }
.mor-print .box { border: 1px solid #cfcfcf; border-radius: 3px; }
.mor-print .gold { border-top: 2px solid #c9a227; margin: 6px 0; }
.mor-print .lbl { color: #333; }
.mor-print .val { font-weight: 600; text-decoration: underline; text-underline-offset: 2px; }
.mor-print .num { text-align: right; font-variant-numeric: tabular-nums; }
.mor-print th { font-weight: 600; text-align: left; padding: 4px 3px; border-bottom: 1px solid #999; vertical-align: bottom; }
.mor-print td { padding: 4px 3px; border-bottom: 1px solid #eee; }
@media print {
  body * { visibility: hidden !important; }
  .mor-print, .mor-print * { visibility: visible !important; }
  .mor-print { position: absolute; left: 0; top: 0; }
  .no-print { display: none !important; }
}`;

export function Header({
  seller, rows, title, subtitle, type, typeLabel = 'የሽያጭ አይነት / Sales Receipt Type',
}: {
  seller: Seller; rows: [string, string][]; title: { am: string; en: string }; subtitle?: string; type: string; typeLabel?: string;
}) {
  return (
    <>
      <div className="box" style={{ display: 'grid', gridTemplateColumns: '1fr 62mm' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '10px', borderRight: '1px solid #cfcfcf' }}>
          {seller.logo_url && <img src={seller.logo_url} alt="" style={{ maxHeight: '14mm', marginBottom: 4 }} />}
          <div style={{ fontSize: 17, fontWeight: 700 }}>{na(seller.legal_name)}</div>
          <div style={{ color: '#444' }}>{seller.subcity || seller.city || ''}</div>
        </div>
        <table>
          <tbody>
            {rows.map(([l, v]) => (
              <tr key={l}><td className="lbl" style={{ borderBottom: '1px solid #e5e5e5' }}>{l}</td><td className="num" style={{ fontWeight: 700, borderBottom: '1px solid #e5e5e5' }}>{v}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ textAlign: 'center', margin: '8px 0 4px' }}>
        <div style={{ fontWeight: 700, fontSize: 11 }}>{title.am}</div>
        <div>{title.en}</div>
        {subtitle && <div style={{ color: '#444' }}>{subtitle}</div>}
        <div style={{ fontWeight: 700 }}>{typeLabel}: {type}</div>
      </div>
      <div className="gold" />
    </>
  );
}

export function Party({ role, name, rows }: { role: 'from' | 'to'; name: string; rows: [string, string | null | undefined][] }) {
  return (
    <div className="box" style={{ padding: 6 }}>
      <div style={{ marginBottom: 4 }}>
        <span style={{ fontWeight: 700, borderLeft: '3px solid #c9a227', paddingLeft: 4 }}>{role === 'from' ? 'ከ' : 'ለ'}</span>{' '}
        <span className="lbl">{role === 'from' ? 'From' : 'To'}</span> <span className="val" style={{ fontSize: 10.5 }}>{name}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 8, rowGap: 2 }}>
        {rows.map(([l, v]) => (
          <div key={l}><span className="lbl">{l}</span> <span className="val">{na(v)}</span></div>
        ))}
      </div>
    </div>
  );
}

export function sellerRows(s: Seller): [string, string | null | undefined][] {
  return [
    ["የሻጭ የግብር ከፋይ መለያ ቁጥር / Seller's TIN", s.tin], ["የሻጭ ተ.እ.ታ ቁጥር / Seller's VAT Reg.No", s.vat_number],
    ['ንዑስ/ቁ / Sub-TIN', s.sub_tin], ['ለተ.እ.ታ የተመዘገበበት ቀን / Date of VAT Registration', s.vat_registered_on ? gcDate(new Date(`${s.vat_registered_on.slice(0, 10)}T00:00:00`)) : null],
    ['ከተማ / City/Town', s.city], ['ዞን / ክ/ሲ / Zone/Sub city', s.subcity || s.zone],
    ['ወረዳ / Woreda', s.wereda], ['ቀበሌ / Kebele', s.kebele],
    ['የቤ./ቁ / H/No', s.house_number], ['ስልክ ቁጥር / Phone.No', s.phone],
    ['ኢሜይል / Email', s.email],
  ];
}

function buyerRows(i: InvoiceDetail): [string, string | null | undefined][] {
  const retail = RETAIL_TYPES.includes(i.transaction_type);
  return [
    ...(retail ? [] : [["የገዢ የግብር ከፋይ መለያ ቁጥር / Customer's TIN", i.customer_tin] as [string, string | null], ["የገዢ ተ.እ.ታ ቁጥር / Customer's VAT Reg.No", i.customer_vat_number] as [string, string | null],
      ['ንዑስ/ቁ / Sub-TIN', i.customer_sub_tin] as [string, string | null], ['ለተ.እ.ታ የተመዘገበበት ቀን / Date of VAT Registration', null] as [string, null]]),
    ['ከተማ / City/Town', i.customer_city], ['ዞን / ክ/ሲ / Zone/Sub city', i.customer_subcity || i.customer_zone],
    ['ወረዳ / Woreda', i.customer_wereda], ['ቀበሌ / Kebele', i.customer_kebele],
    ['የቤ./ቁ / H/No', i.customer_house_number], ['ስልክ ቁጥር / Phone.No', i.customer_phone],
    ['ኢሜይል / Email', i.customer_email],
  ];
}

function Irn({ label, irn, system, internal, qr }: { label: string; irn: string | null; system: string | null; internal: string; qr: string | null }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 30mm', alignItems: 'center', gap: 8, margin: '4px 0 8px' }}>
      <div>
        <div><b>{label}:</b> {irn ? <span style={{ fontFamily: 'monospace' }}>{irn}</span> : <span style={{ color: '#c00', fontWeight: 700 }}>NOT REGISTERED WITH MoR</span>}</div>
        <div><b>System Number:</b> {na(system)}</div>
        <div><b>Internal Ref.:</b> {internal}</div>
      </div>
      <div style={{ justifySelf: 'end' }}>{qr ? <QRCodeSVG value={qr} size={104} level="M" /> : null}</div>
    </div>
  );
}

export function Footer({ seller, printedAt, note }: { seller: Seller; printedAt: Date; note?: string }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#777', borderTop: '1px solid #ddd', paddingTop: 4, marginTop: 24 }}>
      <span>{note ?? `Powered by ${na(seller.legal_name)}`}</span>
      <span>Printed: {gcDate(printedAt)} {time(printedAt).slice(0, 5)}</span>
    </div>
  );
}

export function TotalRow({ label, value, strong }: { label: ReactNode; value: number; strong?: boolean }) {
  return (
    <tr>
      <td className="num" style={{ border: 'none', fontWeight: strong ? 700 : 400, paddingRight: 10 }}>{label}</td>
      <td className="num" style={{ border: 'none', fontWeight: 700, width: '28mm', ...(strong ? { background: '#f1f1f1', borderTop: '1px solid #999' } : {}) }}>{money(value)}</td>
    </tr>
  );
}

/** An invoice, credit or debit note in the MoR layout. */
export function MorInvoice({ data, printedAt = new Date() }: { data: InvoicePrint; printedAt?: Date }) {
  const i = data;
  const posted = i.posted_at ? new Date(i.posted_at) : new Date(`${String(i.invoice_date).slice(0, 10)}T00:00:00`);
  const t = printTotals(i);
  const products = i.lines.filter((l) => !l.display_type);
  const zero = ['EXP', 'G2B', 'G2C'].includes(i.transaction_type);
  return (
    <div className="mor-print">
      <style>{PRINT_CSS}</style>
      <Header seller={i.seller} type={i.transaction_type} title={printTitle(i)}
        subtitle={i.document_type !== 'INV' && i.reason ? `${i.reason}${i.reversed_invoice_name ? ` · ${i.reversed_invoice_name}` : ''}` : undefined}
        rows={[
          ['ደረሰኝ ቁጥር / Document No', i.eims_document_number ?? i.name ?? 'Draft'],
          ['ቀን / Date', `${gcDate(posted)} G.C`],
          ['ቀን / Date (ኢት)', `${ethiopianNumeric(localIso(posted))} ዓ/ም`],
          ['ሰዓት / Time', time(posted)],
        ]} />
      <Irn label="IRN" irn={i.irn} system={i.eims_system_number ?? i.seller.system_number} internal={i.name ?? 'Draft'} qr={i.irn ? (i.eims_signed_qr || i.irn) : null} />
      {i.related_irn && <div style={{ marginTop: -4, marginBottom: 6 }}><b>Related IRN:</b> <span style={{ fontFamily: 'monospace' }}>{i.related_irn}</span></div>}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        <Party role="from" name={na(i.seller.legal_name)} rows={sellerRows(i.seller)} />
        <Party role="to" name={na(i.customer_name)} rows={buyerRows(i)} />
      </div>
      <table style={{ marginTop: 8 }}>
        <thead>
          <tr>
            <th>ተ.ቁ<br />/ No.</th><th style={{ width: '30%' }}>የዕቃው/የአገልግሎቱ አይነት<br />/ Description</th><th>ምድብ<br />/ Nature</th><th>መለኪያ<br />/ UOM</th>
            <th className="num">ብዛት<br />/ Qty</th><th className="num">የአንዱ ዋጋ<br />/ Unit Price</th><th>የታክስ ኮድ<br />/ Tax Code</th>
            <th className="num">ኤክሳይስ ታክስ<br />/ Excise Tax</th><th className="num">ቅናሽ<br />/ Discount</th><th className="num">ጠቅላላ<br />/ Total</th>
          </tr>
        </thead>
        <tbody>
          {products.map((l, n) => (
            <tr key={l.id ?? n}>
              <td>{n + 1}</td>
              <td>{l.name}</td>
              <td>{String(l.nature_of_supply ?? 'goods').toLowerCase()}</td>
              <td>{l.unit_code ?? ''}</td>
              <td className="num">{Number(l.quantity).toFixed(2)}</td>
              <td className="num">{money(l.unit_price)}</td>
              <td>{zero && ['VAT15', 'TOT2', 'TOT10'].includes(l.tax_code ?? '') ? 'VAT0' : l.tax_code}</td>
              <td className="num">{money(l.excise_amount)}</td>
              <td className="num">{money(l.discount_amount)}</td>
              <td className="num">{money(l.line_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table style={{ width: 'auto', marginLeft: 'auto', marginTop: 6 }}>
        <tbody>
          <TotalRow label={`ጠቅላላ የደረሰኝ መጠን ${i.currency} / Total Amount`} value={t.total_amount} />
          <TotalRow label="ኤክሳይስ / EXT" value={t.excise} />
          <TotalRow label="የቅናሽ መጠን / Discount Amount" value={t.discount} />
          <TotalRow label="ተ.እ.ታክስ የሚከፈልበት ድምር / Taxable Total" value={t.taxable_total} />
          <TotalRow label="ተ.እ.ታ / VAT 15%" value={t.vat} />
          <TotalRow label="ተ.እ.ታ /VAT 0, VAT EX/ የማይከፈልበት ድምር" value={t.non_taxable_total} />
          <TotalRow label="ጠቅላላ የተያዘ መጠን / Total Withheld Amount 3%" value={t.withheld_3} />
          <TotalRow label="ጠቅላላ የተያዘ መጠንተ.እ / Total VAT Withheld Amount" value={t.vat_withheld} />
          <TotalRow label="ግብር ጨምሮ ጠቅላላ ድምር / Total Price including Tax" value={t.total_including_tax} strong />
        </tbody>
      </table>
      <div className="box" style={{ padding: 6, marginTop: 8, textAlign: 'center' }}>
        <div className="lbl">ጠቅላላ መጠን በፊደል / Total (in words)</div>
        <div style={{ fontWeight: 700, fontSize: 11 }}>{words(t.total_including_tax, i.currency)}</div>
      </div>
      <div className="box" style={{ padding: 6, marginTop: 6 }}>
        <div className="lbl">የክፍያ ዘዴ</div>
        <div>Payment Method <span className="val">{i.payment_term === 'CREDIT' ? 'CREDIT' : i.payment_mode}</span></div>
      </div>
      {i.settings?.payment_instructions && <div style={{ marginTop: 6, whiteSpace: 'pre-line' }}>{i.settings.payment_instructions}</div>}
      {i.state === 'cancel' && <div style={{ marginTop: 6, color: '#c00', fontWeight: 700 }}>CANCELLED{i.cancel_reason ? `: ${i.cancel_reason}` : ''}</div>}
      <Footer seller={i.seller} printedAt={printedAt} />
    </div>
  );
}

/** A payment as the MoR cash receipt voucher (CRV). */
export function MorReceipt({ data, printedAt = new Date() }: { data: PaymentPrint; printedAt?: Date }) {
  const { payment: p, invoice: i, seller } = data;
  const at = new Date(p.payment_date ? `${String(p.payment_date).slice(0, 10)}T${time(new Date())}` : Date.now());
  const total = Number(i.amount_total) - Number(i.amount_vat_withheld);
  return (
    <div className="mor-print">
      <style>{PRINT_CSS}</style>
      <Header seller={seller} type={i.transaction_type} title={{ am: 'የገንዘብ መቀበያ ደረሰኝ', en: 'Cash Receipt Voucher' }}
        rows={[
          ['ደረሰኝ ቁጥር / Document No', p.name],
          ['ቀን / Date', `${gcDate(at)} G.C`],
          ['ቀን / Date (ኢት)', `${ethiopianNumeric(localIso(at))} ዓ/ም`],
          ['ሰዓት / Time', time(at)],
        ]} />
      <Irn label="Receipt RRN" irn={p.rrn} system={i.eims_system_number ?? seller.system_number} internal={p.name} qr={p.rrn} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        <Party role="from" name={na(seller.legal_name)} rows={sellerRows(seller)} />
        <Party role="to" name={na(i.customer_name)} rows={buyerRows(i)} />
      </div>
      <table style={{ marginTop: 8 }}>
        <thead>
          <tr><th>ተ/ቁ<br />/ S/N</th><th>የደረሰኝ መለያ ቁጥር<br />/ IRN</th><th className="num">ጠቅላላ የደረሰኝ መጠን<br />/ Total Invoice Amount</th>
            <th className="num">Previously<br />Paid</th><th className="num">Remaining<br />Amount</th><th className="num">Collected</th></tr>
        </thead>
        <tbody>
          <tr>
            <td>1</td>
            <td style={{ fontFamily: 'monospace', fontSize: 8.5 }}>{i.irn ?? <span style={{ color: '#c00', fontFamily: 'inherit', fontWeight: 700 }}>NOT REGISTERED WITH MoR</span>}</td>
            <td className="num">{money(total)} Br</td>
            <td className="num">{money(p.previously_paid)} Br</td>
            <td className="num">{money(p.remaining_amount)} Br</td>
            <td className="num">{money(p.amount)} Br</td>
          </tr>
        </tbody>
      </table>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 11, borderBottom: '1px solid #999', padding: '6px 0' }}>
        <span>Total Invoice Amount ({i.currency})</span><span>{money(total)} Br</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 8 }}>
        <div className="box" style={{ padding: 6 }}><div className="lbl">ጠቅላላ መጠን በፊደል</div>Total amount in words <span className="val">{words(total, i.currency)}</span></div>
        <div className="box" style={{ padding: 6 }}><div className="lbl">የክፍያ መግለጫ</div>Payment Description <span className="val">{receiptDescription(p)}</span></div>
      </div>
      {p.state === 'cancelled' && <div style={{ marginTop: 6, color: '#c00', fontWeight: 700 }}>CANCELLED{p.cancel_reason ? `: ${p.cancel_reason}` : ''}</div>}
      <Footer seller={seller} printedAt={printedAt} />
    </div>
  );
}
