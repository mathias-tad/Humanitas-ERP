import { QRCodeSVG } from 'qrcode.react';
import { gcDate, na, time, type PrintSeller } from '@/lib/printFormat';

/**
 * The parts every printed document shares (featureslist §41), in the layout MoR-accredited systems
 * print: the A4 print CSS, the seller header with the document's numbers, the From/To party blocks
 * and the footer. Platform code: Invoicing, Sales and Inventory print with it without importing
 * one another (AGENTS.md rule 30).
 */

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
  seller, rows, title, subtitle, type, typeLabel = 'የሽያጭ አይነት / Sales Receipt Type', qr,
}: {
  seller: PrintSeller; rows: [string, string][]; title: { am: string; en: string }; subtitle?: string; type: string; typeLabel?: string; qr?: string | null;
}) {
  return (
    <>
      <div className="box" style={{ display: 'grid', gridTemplateColumns: qr ? '1fr 62mm auto' : '1fr 62mm' }}>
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
        {qr ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '6px', borderLeft: '1px solid #cfcfcf' }}>
            <QRCodeSVG value={qr} size={58} level="M" />
          </div>
        ) : null}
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

export function sellerRows(s: PrintSeller): [string, string | null | undefined][] {
  return [
    ["የሻጭ የግብር ከፋይ መለያ ቁጥር / Seller's TIN", s.tin], ["የሻጭ ተ.እ.ታ ቁጥር / Seller's VAT Reg.No", s.vat_number],
    ['ንዑስ/ቁ / Sub-TIN', s.sub_tin], ['ለተ.እ.ታ የተመዘገበበት ቀን / Date of VAT Registration', s.vat_registered_on ? gcDate(new Date(`${s.vat_registered_on.slice(0, 10)}T00:00:00`)) : null],
    ['ከተማ / City/Town', s.city], ['ዞን / ክ/ሲ / Zone/Sub city', s.subcity || s.zone],
    ['ወረዳ / Woreda', s.wereda], ['ቀበሌ / Kebele', s.kebele],
    ['የቤ./ቁ / H/No', s.house_number], ['ስልክ ቁጥር / Phone.No', s.phone],
    ['ኢሜይል / Email', s.email],
  ];
}

export function Footer({ seller, printedAt, note }: { seller: PrintSeller; printedAt: Date; note?: string }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#777', borderTop: '1px solid #ddd', paddingTop: 4, marginTop: 24 }}>
      <span>{note ?? `Powered by ${na(seller.legal_name)}`}</span>
      <span>Printed: {gcDate(printedAt)} {time(printedAt).slice(0, 5)}</span>
    </div>
  );
}
