import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey } from '@/hooks/useProducts';
import type { BillDetail, BillRow } from '@/hooks/useVendorBills';

/**
 * The Purchasing <-> Invoicing bridge on the web (rule 30): an order's bills and the 3-way match of a
 * bill made from an order. Neither module's pages import the other; these are shown through slots.
 */
export interface OrderBills {
  control: 'received' | 'ordered';
  billing_status: 'nothing' | 'to_bill' | 'billed';
  billing_label: string;
  amount_billed: number;
  amount_to_pay: number;
  has_draft: boolean;
  bills: (Pick<BillRow, 'id' | 'name' | 'state' | 'payment_state' | 'vendor_reference' | 'bill_date' | 'amount_total' | 'amount_residual' | 'match_state' | 'currency'> & {
    amount_withholding?: string | number | null; vendor_invoice_irn?: string | null;
    /** The bill's withholding certificate (MoR withholding receipt), if any. */
    withholding_id?: string | null; withholding_number?: string | null; withholding_state?: string | null; withholding_eims_status?: string | null;
  })[];
  lines: { line_id: string; name: string; quantity: number; qty_received: number; qty_billed: number; to_bill: number; product_type: string | null }[];
}

export function useOrderBills(orderId: string) {
  return useQuery({ queryKey: ['purchasing', 'order-bills', ...scopeKey(), orderId], queryFn: () => api.get<OrderBills>(`/purchasing/orders/${orderId}/bills`) });
}

export function useCreateOrderBill() {
  const qc = useQueryClient();
  const invalidate = () => Promise.all([qc.invalidateQueries({ queryKey: ['vendor-bills'] }), qc.invalidateQueries({ queryKey: ['purchasing'] })]);
  return useMutation({
    mutationFn: ({ orderId, vendorReference }: { orderId: string; vendorReference?: string }) =>
      api.post<BillDetail>(`/purchasing/orders/${orderId}/bills`, vendorReference ? { vendor_reference: vendorReference } : {}),
    onSuccess: invalidate,
  });
}

export interface BillMatch {
  order: { id: string; name: string; state: string } | null;
  control?: 'received' | 'ordered';
  differences: string[];
  lines: { name: string; billed: number; bill_price: number; ordered: number | null; received: number | null; order_price: number | null; product_type: string | null }[];
}

export function useBillMatch(billId: string) {
  return useQuery({ queryKey: ['vendor-bills', 'match', ...scopeKey(), billId], queryFn: () => api.get<BillMatch>(`/invoicing/bills/${billId}/purchase-match`) });
}
