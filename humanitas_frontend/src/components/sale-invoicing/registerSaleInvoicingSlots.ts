import { registerSlot } from '@/lib/moduleSlots';
import { OrderInvoicesPanel } from './OrderInvoicesPanel';

/**
 * Invoicing a sales order on the web (featureslist §4, rule 30): an Invoices panel on a confirmed
 * order. Sales builds on Invoicing, so it is always there with Sales; it shows to people who may
 * see invoices.
 */
registerSlot('sales.order.panels', {
  id: 'sales.invoices',
  module: 'sales',
  permission: 'view_invoices',
  label: 'Invoices',
  order: 20,
  when: (p) => p.state === 'sale' || p.state === 'done' || p.state === 'cancel',
  Component: OrderInvoicesPanel,
});
