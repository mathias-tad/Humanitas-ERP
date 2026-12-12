import { ethiopianNumeric } from '@/lib/ethiopianDate';
import { gcDate, localIso, money, na } from '@/lib/printFormat';
import { Footer, Header, PRINT_CSS, Party, sellerRows } from '@/components/print/documentParts';
import { PURCHASE_TAX_LABELS, purchaseTotals, type PurchasePrintData, type PurchaseTaxCode } from '@/hooks/usePurchasing';

const isoDate = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : null);

function bothDates(v: string | null | undefined): string {
  const iso = isoDate(v);
  if (!iso) return 'N/A';
  return `${gcDate(new Date(`${iso}T00:00:00`))} / ${ethiopianNumeric(iso)} ዓ/ም`;
}

function vendorRows(o: PurchasePrintData): [string, string | null | undefined][] {
  const a = o.vendor_address;
  return [
    ["የአቅራቢ የግብር ከፋይ መለያ ቁጥር / Vendor's TIN", o.vendor_tin],
    ["የአቅራቢ ተ.እ.ታ ቁጥር / Vendor's VAT Reg.No", o.vendor_vat_number],
    ['ከተማ / City/Town', a?.city ?? o.vendor_city],
    ['ዞን / ክ/ሲ / Zone/Sub city', a?.subcity || a?.zone],
    ['ወረዳ / Woreda', a?.woreda],
    ['ቀበሌ / Kebele', a?.kebele],
    ['ስልክ ቁጥር / Phone.No', o.vendor_phone],
    ['ኢሜይል / Email', o.vendor_email],
  ];
}

/**
 * Printable Request for Quotation / Purchase Order (A4, featureslist §41) in the same layout as the
 * other printouts: our company at the top, the vendor in the To block, lines with Ethiopian VAT or
 * turnover tax, totals per tax, expected dates, terms and signatures. Not a tax document.
 */
export function PurchaseDocument({ data, printedAt = new Date() }: { data: PurchasePrintData; printedAt?: Date }) {
  const o = data;
  const isOrder = o.document_title.en === 'Purchase Order';
  const headerRows: [string, string][] = [
    ['ሰነድ ቁጥር / Number', o.name],
    ['ቀን / Date', bothDates(isoDate(o.order_date) ?? localIso(printedAt))],
    ...(isOrder && o.confirmed_at ? [['የተረጋገጠበት ቀን / Confirmed Date', bothDates(o.confirmed_at)] as [string, string]] : []),
    ...(o.date_planned ? [['የሚደርስበት ቀን / Expected Arrival', bothDates(o.date_planned)] as [string, string]] : []),
    ...(o.vendor_reference ? [['የአቅራቢ ማጣቀሻ / Vendor Ref.', o.vendor_reference] as [string, string]] : []),
    ['ገዢ / Buyer', na(o.buyer_name)],
  ];
  const totals = purchaseTotals(o.lines);
  let rowIndex = 0;

  return (
    <div className="mor-print">
      <style>{PRINT_CSS}</style>
      <Header seller={o.buyer} type={isOrder ? 'Purchase' : 'Request'} typeLabel="የሰነድ አይነት / Document Type" title={o.document_title} rows={headerRows} />
      {o.state === 'cancel' && (
        <div style={{ textAlign: 'center', color: '#c00', fontWeight: 700, fontSize: 12, margin: '4px 0 6px' }}>
          CANCELLED{o.cancel_reason ? ` — ${o.cancel_reason}` : ''}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 6 }}>
        <Party role="from" name={na(o.buyer.legal_name)} rows={sellerRows(o.buyer).map(([l, v]) => [l.replace("የሻጭ", 'የገዢ').replace("Seller's", "Buyer's"), v] as [string, string | null | undefined])} />
        <Party role="to" name={na(o.vendor_name)} rows={vendorRows(o)} />
      </div>
      <table style={{ marginTop: 8 }}>
        <thead>
          <tr>
            <th>#</th>
            <th>ምርት / Product</th>
            <th style={{ width: '26%' }}>መግለጫ / Description</th>
            <th>የሚደርስበት / Expected</th>
            <th className="num">ብዛት / Qty</th>
            <th>መለኪያ / Unit</th>
            <th className="num">የአንዱ ዋጋ / Unit Price</th>
            <th className="num">ቅናሽ % / Disc. %</th>
            <th className="num">ታክስ / Tax</th>
            <th className="num">ንዑስ ድምር / Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {o.lines.map((l, idx) => {
            if (l.display_type) {
              return (
                <tr key={l.id ?? idx} style={l.display_type === 'section' ? { background: '#f5f5f5', fontWeight: 700 } : { color: '#555', fontStyle: 'italic' }}>
                  <td colSpan={10}>{l.name}</td>
                </tr>
              );
            }
            rowIndex += 1;
            return (
              <tr key={l.id ?? idx}>
                <td>{rowIndex}</td>
                <td>{l.product_name || l.name}{l.vendor_product_code ? ` [${l.vendor_product_code}]` : ''}</td>
                <td>{l.name}</td>
                <td>{l.date_planned ? gcDate(new Date(`${String(l.date_planned).slice(0, 10)}T00:00:00`)) : ''}</td>
                <td className="num">{Number(l.quantity).toFixed(2)}</td>
                <td>{l.uom_name ?? ''}</td>
                <td className="num">{money(l.unit_price)}</td>
                <td className="num">{Number(l.discount_percent ?? 0).toFixed(2)}%</td>
                <td className="num">{l.tax_code ? PURCHASE_TAX_LABELS[l.tax_code as PurchaseTaxCode] : ''}</td>
                <td className="num">{money(l.pre_tax_value ?? 0)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <table style={{ width: 'auto', marginLeft: 'auto', marginTop: 6 }}>
        <tbody>
          <tr><td className="lbl">ያለ ታክስ ድምር ({o.currency}) / Untaxed Amount</td><td className="num">{money(o.amount_untaxed)}</td></tr>
          {totals.taxes.map((t) => (
            <tr key={t.code}><td className="lbl">ታክስ / Tax ({PURCHASE_TAX_LABELS[t.code as PurchaseTaxCode] ?? t.code})</td><td className="num">{money(t.amount)}</td></tr>
          ))}
          <tr><td className="lbl" style={{ fontWeight: 700 }}>ጠቅላላ ድምር ({o.currency}) / Total</td><td className="num" style={{ fontWeight: 700 }}>{money(o.amount_total)}</td></tr>
        </tbody>
      </table>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 6 }}>
        <div className="box" style={{ padding: 6 }}>
          <div className="lbl">የክፍያ ውል / Payment Terms</div>
          <div className="val">{o.payment_terms_days > 0 ? `${o.payment_terms_days} days` : 'Immediate'}</div>
        </div>
        <div className="box" style={{ padding: 6 }}>
          <div className="lbl">የሚረከበው መጋዘን / Deliver To</div>
          <div className="val">{na(o.warehouse_name)}</div>
        </div>
      </div>
      {o.terms && (
        <div className="box" style={{ padding: 6, marginTop: 6 }}>
          <span className="lbl">ውሎች / Terms &amp; Conditions: </span>
          <span style={{ whiteSpace: 'pre-line' }}>{o.terms}</span>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16, marginTop: 28 }}>
        {['Prepared by', 'Approved by', 'Vendor'].map((label) => (
          <div key={label} style={{ borderTop: '1px solid #888', paddingTop: 4, textAlign: 'center', fontSize: 9 }}>{label}</div>
        ))}
      </div>
      <Footer seller={o.buyer} printedAt={printedAt} note={isOrder ? 'Purchase order. This is not a tax invoice.' : 'Request for quotation: please send your best price and delivery date.'} />
    </div>
  );
}
