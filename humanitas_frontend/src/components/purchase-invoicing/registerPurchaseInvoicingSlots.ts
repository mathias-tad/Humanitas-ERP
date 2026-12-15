import { registerSlot } from '@/lib/moduleSlots';
import { PurchaseBillsPanel } from './PurchaseBillsPanel';
import { BillMatchPanel } from './BillMatchPanel';

/**
 * The Purchasing <-> Invoicing bridge on the web (featureslist §28, rule 30): a Bills panel on a
 * confirmed purchase order, and the 3-way match on a bill made from an order. Shown only when the
 * tenant has both modules; neither imports the other.
 */
registerSlot('purchasing.order.panels', {
  id: 'purchase_invoicing.bills',
  module: 'purchasing',
  requires: ['invoicing'],
  permission: 'view_vendor_bills',
  label: 'Bills',
  order: 20,
  when: (p) => p.state === 'purchase' || p.state === 'done',
  Component: PurchaseBillsPanel,
});

registerSlot('invoicing.bill.panels', {
  id: 'purchase_invoicing.match',
  module: 'invoicing',
  requires: ['purchasing'],
  permission: 'view_vendor_bills',
  label: '3-way match',
  order: 10,
  when: (p) => p.sourceModel === 'purchase_order' && p.state !== 'cancel',
  Component: BillMatchPanel,
});
