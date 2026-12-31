import { registerSlot } from '@/lib/moduleSlots';
import { CrmOpportunityPanel } from './CrmOpportunityPanel';

registerSlot('sales.order.panels', {
  id: 'crm_sales.opportunity',
  module: 'crm',
  requires: ['sales'],
  permission: 'view_crm_opportunities',
  label: 'CRM Opportunity',
  order: 20,
  Component: CrmOpportunityPanel,
});
