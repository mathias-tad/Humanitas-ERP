import { ethiopianNumeric } from '@/lib/ethiopianDate';
import {
  TRANSFER_TYPE_LABELS, groupMovesByPackage, sortMovesByLocation, transferDocumentTitle, transferHasBackorder,
  type TransferPrintData, type TransferPrintPartner,
} from '@/hooks/useInventory';
import { gcDate, localIso, na } from '@/lib/printFormat';
import { Footer, Header, PRINT_CSS, Party, sellerRows } from '@/components/print/documentParts';

const isoDate = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : null);

function bothDates(v: string | null | undefined): string {
  const iso = isoDate(v);
  if (!iso) return 'N/A';
  const d = new Date(`${iso}T00:00:00`);
  return `${gcDate(d)} / ${ethiopianNumeric(iso)} ዓ/ም`;
}

function partnerRows(p: TransferPrintPartner | null): [string, string | null | undefined][] {
  return [
    ["የደንበኛ የግብር ከፋይ መለያ / TIN", p?.tin],
    ["የደንበኛ ተ.እ.ታ ቁጥር / VAT Reg.No", p?.vat_number],
    ['ከተማ / City/Town', p?.city],
    ['ዞን / ክ/ሲ / Zone/Sub city', p?.subcity || p?.zone],
    ['ወረዳ / Woreda', p?.woreda],
    ['ቀበሌ / Kebele', p?.kebele],
    ['የቤ./ቁ / H/No', p?.house_number],
    ['ስልክ ቁጥር / Phone.No', p?.phone],
    ['ኢሜይል / Email', p?.email],
  ];
}

function StateBanner({ banner, reason }: { banner: 'CANCELLED' | 'DRAFT' | null; reason?: string | null }) {
  if (!banner) return null;
  const color = banner === 'CANCELLED' ? '#c00' : '#b45309';
  return (
    <div style={{ textAlign: 'center', color, fontWeight: 700, fontSize: 12, margin: '4px 0 6px' }}>
      {banner}{banner === 'CANCELLED' && reason ? ` — ${reason}` : ''}
    </div>
  );
}

/** 1. Delivery Slip (outgoing transfer, for the customer to sign — no prices). */
export function DeliverySlip({ data, printedAt = new Date() }: { data: TransferPrintData; printedAt?: Date }) {
  const title = transferDocumentTitle('delivery', data.state);
  const scheduled = isoDate(data.scheduled_date) ?? localIso(printedAt);
  const backorder = transferHasBackorder(data);
  const rows: [string, string][] = [
    ['ሰነድ ቁጥር / Transfer No', data.name],
    ['ምንጭ ሰነድ / Source Document', na(data.origin)],
    ['የታቀደበት ቀን / Scheduled Date', bothDates(scheduled)],
    ...(data.done_date ? [['የተጠናቀቀበት ቀን / Date Done', bothDates(data.done_date)] as [string, string]] : []),
    ['መጋዘን / Warehouse', na(data.from_warehouse_name)],
  ];

  return (
    <div className="mor-print">
      <style>{PRINT_CSS}</style>
      <Header
        seller={data.seller}
        type={TRANSFER_TYPE_LABELS[data.transfer_type] ?? data.transfer_type}
        typeLabel="የዝውውር አይነት / Operation Type"
        title={{ am: title.am, en: title.en }}
        subtitle={title.banner ?? undefined}
        rows={rows}
        qr={data.qr_code ?? `HTR:${data.id}`}
      />
      <StateBanner banner={title.banner} reason={data.reason} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 6 }}>
        <Party role="from" name={na(data.seller.legal_name)} rows={sellerRows(data.seller)} />
        <Party role="to" name={na(data.partner?.legal_name || data.partner?.name || data.partner_name)} rows={partnerRows(data.partner)} />
      </div>
      <table style={{ marginTop: 8 }}>
        <thead>
          <tr>
            <th>#</th>
            <th>ኮድ / Code</th>
            <th style={{ width: '32%' }}>ዕቃ / Product</th>
            <th>ሎት / Lot / Serial</th>
            <th className="num">የታዘዘ / Ordered</th>
            <th className="num">የተላከ / Delivered</th>
            <th>መለኪያ / Unit</th>
          </tr>
        </thead>
        <tbody>
          {data.moves.map((m, idx) => {
            const delivered = m.done_quantity != null ? Number(m.done_quantity) : data.state === 'done' ? Number(m.quantity) : 0;
            return (
              <tr key={m.id}>
                <td>{idx + 1}</td>
                <td>{na(m.sku)}</td>
                <td>{m.product_name}</td>
                <td>{m.lot_name ?? '—'}</td>
                <td className="num">{Number(m.quantity).toFixed(2)}</td>
                <td className="num">{delivered.toFixed(2)}</td>
                <td>{m.uom_name ?? ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {backorder && (
        <div className="box" style={{ padding: 6, marginTop: 8, background: '#fffbeb', borderColor: '#f59e0b' }}>
          <b>Backorder notice:</b> Remaining quantities will be delivered later.
        </div>
      )}
      {data.notes && (
        <div className="box" style={{ padding: 6, marginTop: 6 }}>
          <span className="lbl">ማስታወሻ / Notes: </span>
          <span style={{ whiteSpace: 'pre-line' }}>{data.notes}</span>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginTop: 28 }}>
        <div style={{ borderTop: '1px solid #888', paddingTop: 4, fontSize: 9 }}>
          <div><b>Delivered by:</b> __________________________</div>
          <div style={{ marginTop: 6 }}>Signature &amp; Date: _______________________</div>
        </div>
        <div style={{ borderTop: '1px solid #888', paddingTop: 4, fontSize: 9 }}>
          <div><b>Received by (Name):</b> _____________________</div>
          <div style={{ marginTop: 6 }}>Signature &amp; Date: _______________________</div>
        </div>
      </div>
      <Footer seller={data.seller} printedAt={printedAt} note="This is not a tax invoice." />
    </div>
  );
}

/** 2. Picking List (for the warehouse — lines sorted by source location, with Picked column to tick). */
export function PickingList({ data, printedAt = new Date() }: { data: TransferPrintData; printedAt?: Date }) {
  const title = transferDocumentTitle('picking', data.state);
  const scheduled = isoDate(data.scheduled_date) ?? localIso(printedAt);
  const sorted = sortMovesByLocation(data.picking_moves ?? data.moves);
  const rows: [string, string][] = [
    ['ሰነድ ቁጥር / Transfer No', data.name],
    ['የዝውውር አይነት / Operation', TRANSFER_TYPE_LABELS[data.transfer_type] ?? data.transfer_type],
    ['የታቀደበት ቀን / Scheduled', bothDates(scheduled)],
    ['ኃላፊ / Responsible', na(data.responsible_name)],
    ['መነሻ መጋዘን / Source WH', na(data.from_warehouse_name)],
    ['መድረሻ መጋዘን / Dest WH', na(data.to_warehouse_name)],
  ];

  return (
    <div className="mor-print">
      <style>{PRINT_CSS}</style>
      <Header
        seller={data.seller}
        type={TRANSFER_TYPE_LABELS[data.transfer_type] ?? data.transfer_type}
        typeLabel="የዝውውር አይነት / Operation Type"
        title={{ am: title.am, en: title.en }}
        subtitle={title.banner ?? undefined}
        rows={rows}
        qr={data.qr_code ?? `HTR:${data.id}`}
      />
      <StateBanner banner={title.banner} reason={data.reason} />
      <table style={{ marginTop: 8 }}>
        <thead>
          <tr>
            <th>#</th>
            <th>መነሻ ቦታ / Source Location</th>
            <th>ኮድ / Code</th>
            <th style={{ width: '24%' }}>ዕቃ / Product</th>
            <th>ባርኮድ / Barcode</th>
            <th>ሎት / Lot / Serial</th>
            <th>ጥቅል / Package</th>
            <th className="num">ብዛት / Qty</th>
            <th>መለኪያ / Unit</th>
            <th style={{ textAlign: 'center' }}>ተወስዷል / Picked</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((m, idx) => (
            <tr key={m.id}>
              <td>{idx + 1}</td>
              <td>{m.from_location_code ?? na(data.from_warehouse_name)}</td>
              <td>{na(m.sku)}</td>
              <td>{m.product_name}</td>
              <td style={{ fontFamily: 'monospace' }}>{m.barcode ?? '—'}</td>
              <td>{m.lot_name ?? '—'}</td>
              <td>{m.package_name ?? m.result_package_name ?? '—'}</td>
              <td className="num">{Number(m.quantity).toFixed(2)}</td>
              <td>{m.uom_name ?? ''}</td>
              <td style={{ textAlign: 'center' }}>☐</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginTop: 28 }}>
        <div style={{ borderTop: '1px solid #888', paddingTop: 4, textAlign: 'center', fontSize: 9 }}>Picked by</div>
        <div style={{ borderTop: '1px solid #888', paddingTop: 4, textAlign: 'center', fontSize: 9 }}>Checked by</div>
      </div>
      <Footer seller={data.seller} printedAt={printedAt} note="This is not a tax invoice." />
    </div>
  );
}

/** 3. Packing Slip (one page per package of the transfer). */
export function PackingSlip({ data, printedAt = new Date() }: { data: TransferPrintData; printedAt?: Date }) {
  const title = transferDocumentTitle('packing', data.state);
  const groups = groupMovesByPackage(data.moves);
  const scheduled = isoDate(data.scheduled_date) ?? localIso(printedAt);

  if (!groups.length) {
    return (
      <div className="mor-print">
        <style>{PRINT_CSS}</style>
        <Header
          seller={data.seller}
          type={TRANSFER_TYPE_LABELS[data.transfer_type] ?? data.transfer_type}
          typeLabel="የዝውውር አይነት / Operation Type"
          title={{ am: title.am, en: title.en }}
          rows={[['ሰነድ ቁጥር / Transfer No', data.name]]}
          qr={data.qr_code ?? `HTR:${data.id}`}
        />
        <div className="box" style={{ padding: 12, marginTop: 12, textAlign: 'center' }}>
          No packages are assigned to this transfer.
        </div>
        <Footer seller={data.seller} printedAt={printedAt} note="This is not a tax invoice." />
      </div>
    );
  }

  return (
    <>
      {groups.map((pkg, pageIdx) => (
        <div
          key={pkg.key}
          className="mor-print"
          style={pageIdx < groups.length - 1 ? { pageBreakAfter: 'always' } : undefined}
        >
          <style>{PRINT_CSS}</style>
          <Header
            seller={data.seller}
            type={TRANSFER_TYPE_LABELS[data.transfer_type] ?? data.transfer_type}
            typeLabel="የዝውውር አይነት / Operation Type"
            title={{ am: title.am, en: title.en }}
            subtitle={`Package ${pkg.name}${pkg.weight != null ? ` · Max weight: ${pkg.weight} kg` : ''}`}
            rows={[
              ['ጥቅል / Package', pkg.name],
              ['ሰነድ ቁጥር / Transfer No', data.name],
              ['ቀን / Scheduled Date', bothDates(scheduled)],
              ...(pkg.weight != null ? [['ክብደት / Max Weight', `${pkg.weight} kg`] as [string, string]] : []),
              ['ገጽ / Page', `${pageIdx + 1} / ${groups.length}`],
            ]}
            qr={data.qr_code ?? `HTR:${data.id}`}
          />
          <StateBanner banner={title.banner} reason={data.reason} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 6 }}>
            <Party role="from" name={na(data.seller.legal_name)} rows={sellerRows(data.seller)} />
            <Party role="to" name={na(data.partner?.legal_name || data.partner?.name || data.partner_name)} rows={partnerRows(data.partner)} />
          </div>
          <table style={{ marginTop: 8 }}>
            <thead>
              <tr>
                <th>#</th>
                <th>ኮድ / Code</th>
                <th style={{ width: '36%' }}>ዕቃ / Product</th>
                <th>ሎት / Lot / Serial</th>
                <th className="num">ብዛት / Qty</th>
                <th>መለኪያ / Unit</th>
              </tr>
            </thead>
            <tbody>
              {pkg.moves.map((m, idx) => (
                <tr key={m.id}>
                  <td>{idx + 1}</td>
                  <td>{na(m.sku)}</td>
                  <td>{m.product_name}</td>
                  <td>{m.lot_name ?? '—'}</td>
                  <td className="num">{Number(data.state === 'done' ? m.done_quantity ?? m.quantity : m.quantity).toFixed(2)}</td>
                  <td>{m.uom_name ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Footer seller={data.seller} printedAt={printedAt} note="This is not a tax invoice." />
        </div>
      ))}
    </>
  );
}
