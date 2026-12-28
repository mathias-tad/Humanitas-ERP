import { registerSlot } from '@/lib/moduleSlots';
import { ProductBomsTab } from './ProductBomsTab';

registerSlot('product.tabs', {
  id: 'manufacturing.boms',
  module: 'manufacturing',
  permission: 'view_boms',
  label: 'Manufacturing',
  order: 50,
  when: (p) => !p.isParent && p.productType !== 'service',
  Component: ProductBomsTab,
});
