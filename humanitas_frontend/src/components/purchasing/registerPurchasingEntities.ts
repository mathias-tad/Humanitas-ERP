import { api } from '@/lib/api';
import { registerEntity } from '@/components/platform/entityRegistry';
import type { AgreementRow, PurchaseReturnRow, PurchaseRow } from '@/hooks/usePurchasing';
import { AGREEMENT_STATE_LABELS, AGREEMENT_TYPE_LABELS, PURCHASE_RETURN_STATE_LABELS, PURCHASE_STATE_LABELS } from '@/hooks/usePurchasing';

registerEntity<PurchaseRow>({
  type: 'purchase_order',
  label: 'purchase order',
  module: 'purchasing',
  permissions: { view: 'view_purchase_orders', create: 'create_purchase_orders' },
  search: (query) =>
    api
      .get<{ data: PurchaseRow[] }>(`/purchasing/orders?limit=20${query.trim() ? `&search=${encodeURIComponent(query.trim())}` : ''}`)
      .then((r) => r.data),
  toOption: (o) => ({
    id: o.id,
    label: o.name,
    description: [o.vendor_name, PURCHASE_STATE_LABELS[o.state]].filter(Boolean).join(' · '),
  }),
});

registerEntity<AgreementRow>({
  type: 'purchase_agreement',
  label: 'purchase agreement',
  module: 'purchasing',
  permissions: { view: 'view_purchase_agreements', create: 'create_purchase_agreements' },
  search: (query) =>
    api
      .get<{ data: AgreementRow[] }>(`/purchasing/agreements?limit=20${query.trim() ? `&search=${encodeURIComponent(query.trim())}` : ''}`)
      .then((r) => r.data),
  toOption: (a) => ({
    id: a.id,
    label: a.name,
    description: [AGREEMENT_TYPE_LABELS[a.agreement_type], a.vendor_name, AGREEMENT_STATE_LABELS[a.state]].filter(Boolean).join(' · '),
  }),
});

registerEntity<PurchaseReturnRow>({
  type: 'purchase_return',
  label: 'purchase return',
  module: 'purchasing',
  permissions: { view: 'view_purchase_returns', create: 'create_purchase_returns' },
  search: (query) =>
    api
      .get<{ data: PurchaseReturnRow[] }>(`/purchasing/returns?limit=20${query.trim() ? `&search=${encodeURIComponent(query.trim())}` : ''}`)
      .then((r) => r.data),
  toOption: (r) => ({
    id: r.id,
    label: r.name,
    description: [r.vendor_name, PURCHASE_RETURN_STATE_LABELS[r.state], r.reason_name].filter(Boolean).join(' · '),
  }),
});
