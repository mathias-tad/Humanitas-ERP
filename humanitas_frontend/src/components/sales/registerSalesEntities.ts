import { api } from '@/lib/api';
import { registerEntity } from '@/components/platform/entityRegistry';
import { ORDER_STATE_LABELS, money, type OrderRow } from '@/hooks/useSales';
import { STATE_LABELS, money as subMoney, type SubscriptionRow } from '@/hooks/useSubscriptions';

/**
 * Sales registers its record type once (featureslist §29): Ctrl+K finds quotations and orders by
 * number, customer or reference, and other modules can pick an order. Orders are created on their
 * own page (lines need room), so there is no quick create here.
 */
registerEntity<OrderRow>({
  type: 'sale_order',
  label: 'sales order',
  module: 'sales',
  permissions: { view: 'view_sales_orders', create: 'create_sales_orders' },
  search: (query) =>
    api
      .get<{ data: OrderRow[] }>(`/sales/orders?limit=20${query.trim() ? `&search=${encodeURIComponent(query.trim())}` : ''}`)
      .then((r) => r.data),
  toOption: (o) => ({
    id: o.id,
    label: o.name,
    description: [o.customer_name, ORDER_STATE_LABELS[o.state], `${money(o.amount_total)} ${o.currency}`].filter(Boolean).join(' · '),
  }),
});

registerEntity<SubscriptionRow>({
  type: 'subscription',
  label: 'subscription',
  module: 'sales',
  permissions: { view: 'view_subscriptions', create: 'edit_subscriptions' },
  search: (query) =>
    api
      .get<{ data: SubscriptionRow[] }>(`/sales/subscriptions?limit=20${query.trim() ? `&search=${encodeURIComponent(query.trim())}` : ''}`)
      .then((r) => r.data),
  toOption: (s) => ({
    id: s.id,
    label: s.number,
    description: [s.customer_name, STATE_LABELS[s.state], `${subMoney(s.amount_recurring)} ${s.currency}`].filter(Boolean).join(' · '),
  }),
});
