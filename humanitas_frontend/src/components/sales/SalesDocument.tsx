import { ethiopianNumeric } from '@/lib/ethiopianDate';
import { na } from '@/hooks/useInvoicing';
import { money, optionAmount, orderDocumentTitle, taxTotalsByCode, type OrderPrintData } from '@/hooks/useSales';
import {
  Footer, Header, PRINT_CSS, Party, TotalRow, gcDate, localIso, sellerRows, words,
} from '@/components/invoicing/MorDocument';

const isoDate = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : null);

function bothDates(v: string | null | undefined): string {
  const iso = isoDate(v);
  if (!iso) return 'N/A';
  const d = new Date(`${iso}T00:00:00`);
  return `${gcDate(d)} / ${ethiopianNumeric(iso)} ዓ/ም`;
}

function customerRows(o: OrderPrintData): [string, string | null | undefined][] {
  return [
    ["የገዢ የግብር ከፋይ መለያ ቁጥር / Customer's TIN", o.customer_tin],
    ["የገዢ ተ.እ.ታ ቁጥር / Customer's VAT Reg.No", o.customer_vat_number],
    ['ከተማ / City/Town', o.customer_city],
    ['ዞን / ክ/ሲ / Zone/Sub city', o.customer_subcity || o.customer_zone],
    ['ወረዳ / Woreda', o.customer_woreda],
    ['ቀበሌ / Kebele', o.customer_kebele],
    ['የቤ./ቁ / H/No', o.customer_house_number],
    ['ስልክ ቁጥር / Phone.No', o.customer_phone],
    ['ኢሜይል / Email', o.customer_email],
  ];
}

/**
 * Printable Quotation / Sales Order (A4, featureslist §41) in the MoR visual style without IRN or QR.
 */
export function SalesDocument({ data, printedAt = new Date() }: { data: OrderPrintData; printedAt?: Date }) {
  const o = data;
  const title = o.document_title ?? orderDocumentTitle(o.state, o.confirmed_at);
  const isOrder = o.state === 'sale' || o.state === 'done' || (o.state === 'cancel' && Boolean(o.confirmed_at));
  const orderIso = isoDate(o.order_date) ?? localIso(printedAt);
  const headerRows: [string, string][] = [
    ['ሰነድ ቁጥር / Order No', o.name],
    ['ቀን / Order Date', bothDates(orderIso)],
    ...(!isOrder && o.validity_date ? [['የሚያበቃበት ቀን / Expiration Date', bothDates(o.validity_date)] as [string, string]] : []),
    ...(isOrder && o.confirmed_at ? [['የተረጋገጠበት ቀን / Confirmed Date', bothDates(o.confirmed_at)] as [string, string]] : []),
    ...(o.customer_reference ? [['የደንበኛ ማጣቀሻ / Customer Ref.', o.customer_reference] as [string, string]] : []),
    ['ሻጭ / Salesperson', na(o.salesperson_name)],
  ];
  const taxBreakdown = taxTotalsByCode(o.lines);
  let rowIndex = 0;

  return (
    <div className="mor-print">
      <style>{PRINT_CSS}</style>
      <Header
        seller={o.seller}
        type={o.transaction_type}
        typeLabel="የሽያጭ አይነት / Sales Type"
        title={{ am: title.am, en: title.en }}
        rows={headerRows}
      />
      {title.cancelled && (
        <div style={{ textAlign: 'center', color: '#c00', fontWeight: 700, fontSize: 12, margin: '4px 0 6px' }}>
          CANCELLED{o.cancel_reason ? ` — ${o.cancel_reason}` : ''}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 6 }}>
        <Party role="from" name={na(o.seller.legal_name)} rows={sellerRows(o.seller)} />
        <Party role="to" name={na(o.customer_name)} rows={customerRows(o)} />
      </div>
      <table style={{ marginTop: 8 }}>
        <thead>
          <tr>
            <th>#</th>
            <th>ምርት / Product</th>
            <th style={{ width: '28%' }}>መግለጫ / Description</th>
            <th className="num">ብዛት / Qty</th>
            <th>መለኪያ / Unit</th>
            <th className="num">የአንዱ ዋጋ / Unit Price</th>
            <th className="num">ቅናሽ % / Disc. %</th>
            <th className="num">ታክስ / Taxes</th>
            <th className="num">ንዑስ ድምር / Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {o.lines.map((l, idx) => {
            if (l.display_type === 'section') {
              return (
                <tr key={l.id ?? idx} style={{ background: '#f5f5f5', fontWeight: 700 }}>
                  <td colSpan={9}>{l.name}</td>
                </tr>
              );
            }
            if (l.display_type === 'note') {
              return (
                <tr key={l.id ?? idx} style={{ color: '#555', fontStyle: 'italic' }}>
                  <td colSpan={9}>{l.name}</td>
                </tr>
              );
            }
            rowIndex += 1;
            return (
              <tr key={l.id ?? idx}>
                <td>{rowIndex}</td>
                <td>{l.product_name || l.name}</td>
                <td>{l.name}</td>
                <td className="num">{Number(l.quantity).toFixed(2)}</td>
                <td>{l.uom_name ?? ''}</td>
                <td className="num">{money(l.unit_price)}</td>
                <td className="num">{Number(l.discount_percent ?? 0).toFixed(2)}%</td>
                <td className="num">{l.tax_code ? `${l.tax_code} (${money(l.tax_amount ?? 0)})` : money(l.tax_amount ?? 0)}</td>
                <td className="num">{money(l.pre_tax_value ?? l.line_total ?? 0)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <table style={{ width: 'auto', marginLeft: 'auto', marginTop: 6 }}>
        <tbody>
          <TotalRow label={`ያለ ታክስ ድምር (${o.currency}) / Untaxed Amount`} value={Number(o.amount_untaxed)} />
          {taxBreakdown.length > 0
            ? taxBreakdown.map((t) => <TotalRow key={t.code} label={`ታክስ / Tax (${t.code})`} value={t.amount} />)
            : <TotalRow label="ታክስ / Taxes" value={Number(o.amount_tax)} />}
          <TotalRow label={`ጠቅላላ ድምር (${o.currency}) / Total`} value={Number(o.amount_total)} strong />
        </tbody>
      </table>
      <div className="box" style={{ padding: 6, marginTop: 8, textAlign: 'center' }}>
        <div className="lbl">ጠቅላላ መጠን በፊደል / Total (in words)</div>
        <div style={{ fontWeight: 700, fontSize: 11 }}>{words(Number(o.amount_total), o.currency)}</div>
      </div>
      {title.en === 'Quotation' && (o.options ?? []).length > 0 && (
        <>
          <div className="lbl" style={{ marginTop: 8, fontWeight: 700 }}>አማራጭ ምርቶች / Optional products (not in the total)</div>
          <table style={{ marginTop: 2 }}>
            <thead>
              <tr>
                <th>ምርት / Product</th>
                <th style={{ width: '34%' }}>መግለጫ / Description</th>
                <th className="num">ብዛት / Qty</th>
                <th className="num">የአንዱ ዋጋ / Unit Price</th>
                <th className="num">ቅናሽ % / Disc. %</th>
                <th className="num">መጠን / Amount</th>
              </tr>
            </thead>
            <tbody>
              {(o.options ?? []).map((op, i) => (
                <tr key={op.id ?? i}>
                  <td>{op.product_name || op.name}</td>
                  <td>{op.name}</td>
                  <td className="num">{Number(op.quantity).toFixed(2)}</td>
                  <td className="num">{money(op.unit_price ?? 0)}</td>
                  <td className="num">{Number(op.discount_percent ?? 0).toFixed(2)}%</td>
                  <td className="num">{money(optionAmount({ quantity: op.quantity, unit_price: op.unit_price ?? 0, discount_percent: op.discount_percent }) ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 6 }}>
        <div className="box" style={{ padding: 6 }}>
          <div className="lbl">የክፍያ ውል / Payment Terms</div>
          <div className="val">{o.payment_terms_days > 0 ? `${o.payment_terms_days} days` : 'Immediate'}</div>
        </div>
        <div className="box" style={{ padding: 6 }}>
          <div className="lbl">የማቅረቢያ ቀን / Delivery Date</div>
          <div className="val">{o.commitment_date ? bothDates(o.commitment_date) : 'N/A'}</div>
        </div>
      </div>
      {(o.notes || o.terms) && (
        <div className="box" style={{ padding: 6, marginTop: 6 }}>
          {o.notes && (
            <div style={{ marginBottom: o.terms ? 4 : 0 }}>
              <span className="lbl">ማስታወሻ / Notes: </span>
              <span style={{ whiteSpace: 'pre-line' }}>{o.notes}</span>
            </div>
          )}
          {o.terms && (
            <div>
              <span className="lbl">ውሎች / Terms &amp; Conditions: </span>
              <span style={{ whiteSpace: 'pre-line' }}>{o.terms}</span>
            </div>
          )}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16, marginTop: 28 }}>
        {['Prepared by', 'Approved by', 'Customer'].map((label) => (
          <div key={label} style={{ borderTop: '1px solid #888', paddingTop: 4, textAlign: 'center', fontSize: 9 }}>
            {label}
          </div>
        ))}
      </div>
      <Footer seller={o.seller} printedAt={printedAt} note="This is not a tax invoice." />
    </div>
  );
}
