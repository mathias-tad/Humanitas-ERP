import { forwardRef } from 'react';
import { MorQr } from '@/components/invoicing/MorQr';
import { money } from '@/lib/printFormat';

export interface ReceiptData {
  companyName?: string;
  companyTin?: string;
  companyAddress?: string;
  orderName: string;
  orderDate: string;
  transactionType: string;
  lines: { product_name: string; quantity: number; unit_price: number; subtotal: number }[];
  vat: number;
  excise: number;
  total: number;
  payments: { method: string; amount: number }[];
  change: number;
  irn?: string | null;
  qrCode?: string | null;
  receiptHeader?: string | null;
  receiptFooter?: string | null;
  paperSize?: '80mm' | '58mm';
  /** A reprint of a receipt already printed once: marked as a copy. */
  copy?: boolean;
}

const PosReceipt = forwardRef<HTMLDivElement, { data: ReceiptData }>(function PosReceipt({ data }, ref) {
  const width = data.paperSize === '58mm' ? '58mm' : '80mm';

  return (
    <div ref={ref} className="pos-receipt-print" style={{ width, fontFamily: 'monospace', fontSize: '12px', margin: '0 auto', padding: '4px' }}>
      {/* Company header */}
      <div style={{ textAlign: 'center', marginBottom: '8px' }}>
        {data.receiptHeader && <div style={{ whiteSpace: 'pre-wrap', marginBottom: '4px' }}>{data.receiptHeader}</div>}
        {data.companyName && <div style={{ fontWeight: 'bold', fontSize: '14px' }}>{data.companyName}</div>}
        {data.companyTin && <div>TIN: {data.companyTin}</div>}
        {data.companyAddress && <div>{data.companyAddress}</div>}
        <div style={{ borderBottom: '1px dashed currentColor', margin: '8px 0' }} />
      </div>

      {data.copy && (
        <div style={{ textAlign: 'center', fontWeight: 'bold', marginBottom: '6px' }}>*** COPY / ቅጂ ***</div>
      )}

      {/* Order info */}
      <div style={{ marginBottom: '8px' }}>
        <div style={{ fontWeight: 'bold' }}>{data.orderName}</div>
        <div>{new Date(data.orderDate).toLocaleString()}</div>
        <div>Type: {data.transactionType}</div>
      </div>

      <div style={{ borderBottom: '1px dashed currentColor', margin: '8px 0' }} />

      {/* Lines */}
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th style={{ textAlign: 'left', fontSize: '11px', paddingBottom: '4px' }}>Item</th>
            <th style={{ textAlign: 'right', fontSize: '11px', paddingBottom: '4px' }}>Qty</th>
            <th style={{ textAlign: 'right', fontSize: '11px', paddingBottom: '4px' }}>Price</th>
            <th style={{ textAlign: 'right', fontSize: '11px', paddingBottom: '4px' }}>Total</th>
          </tr>
        </thead>
        <tbody>
          {data.lines.map((l, i) => (
            <tr key={i}>
              <td style={{ maxWidth: width === '58mm' ? '80px' : '120px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.product_name}</td>
              <td style={{ textAlign: 'right' }}>{l.quantity}</td>
              <td style={{ textAlign: 'right' }}>{money(l.unit_price)}</td>
              <td style={{ textAlign: 'right' }}>{money(l.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div style={{ borderBottom: '1px dashed currentColor', margin: '8px 0' }} />

      {/* Tax breakdown */}
      {data.excise > 0 && (
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>Excise</span><span>{money(data.excise)}</span>
        </div>
      )}
      {data.vat > 0 && (
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>VAT 15%</span><span>{money(data.vat)}</span>
        </div>
      )}

      {/* Total */}
      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', fontSize: '16px', margin: '8px 0' }}>
        <span>TOTAL</span><span>{money(data.total)} ETB</span>
      </div>

      <div style={{ borderBottom: '1px dashed currentColor', margin: '8px 0' }} />

      {/* Payments */}
      {data.payments.map((p, i) => (
        <div key={i} style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>{p.method}</span><span>{money(p.amount)}</span>
        </div>
      ))}
      {data.change > 0 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold' }}>
          <span>Change</span><span>{money(data.change)}</span>
        </div>
      )}

      {/* MoR / EIMS */}
      {(data.irn || data.qrCode) && (
        <>
          <div style={{ borderBottom: '1px dashed currentColor', margin: '8px 0' }} />
          {data.irn && <div style={{ fontSize: '10px', textAlign: 'center' }}>IRN: {data.irn}</div>}
          {data.qrCode && (
            <div style={{ textAlign: 'center', margin: '8px 0' }}>
              <MorQr value={data.qrCode} fallback={data.irn} size={88} style={{ margin: '0 auto', display: 'block' }} />
            </div>
          )}
        </>
      )}

      {/* Footer */}
      {data.receiptFooter && (
        <>
          <div style={{ borderBottom: '1px dashed currentColor', margin: '8px 0' }} />
          <div style={{ textAlign: 'center', whiteSpace: 'pre-wrap', fontSize: '11px' }}>{data.receiptFooter}</div>
        </>
      )}
    </div>
  );
});

export default PosReceipt;
