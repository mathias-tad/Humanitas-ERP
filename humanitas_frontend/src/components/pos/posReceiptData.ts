import type { PosConfig, PosOrder } from '@/hooks/usePOS';
import type { ReceiptData } from './PosReceipt';

const num = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

export interface ReceiptCompany {
  company_name?: string;
  tax_id?: string;
  company_address?: string;
}

/** The printed receipt of a saved sale (its lines, payments and MoR registration). */
export function receiptDataFromOrder(order: PosOrder, company: ReceiptCompany | undefined, config: PosConfig | null | undefined, copy = false): ReceiptData {
  const lines = (order.lines ?? []).map((l) => {
    const quantity = num(l.quantity);
    const unit = num(l.unit_price);
    return {
      product_name: l.product_name,
      quantity,
      unit_price: unit,
      subtotal: quantity * unit * (1 - num(l.discount_percent) / 100),
    };
  });
  const excise = (order.lines ?? []).reduce((sum, l) => sum + num(l.excise_amount), 0);
  return {
    companyName: company?.company_name,
    companyTin: company?.tax_id,
    companyAddress: company?.company_address,
    orderName: order.name,
    orderDate: order.date_order,
    transactionType: order.transaction_type ?? 'B2C',
    lines,
    vat: Math.max(0, num(order.amount_tax) - excise),
    excise,
    total: num(order.amount_total),
    payments: (order.payments ?? []).filter((p) => !p.is_change).map((p) => ({ method: p.payment_method_name, amount: num(p.amount) })),
    change: num(order.amount_return),
    irn: order.irn,
    qrCode: order.qr_code,
    receiptHeader: config?.receipt_header,
    receiptFooter: config?.receipt_footer,
    paperSize: config?.receipt_paper_size ?? '80mm',
    copy,
  };
}

/** Prints one receipt node on its own (the page's print styles show only `.pos-receipt-print-container`). */
export function printReceiptNode(node: HTMLElement) {
  const container = document.createElement('div');
  container.className = 'pos-receipt-print-container';
  container.appendChild(node.cloneNode(true));
  document.body.appendChild(container);
  window.print();
  document.body.removeChild(container);
}
