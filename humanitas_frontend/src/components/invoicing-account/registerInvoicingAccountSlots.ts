import { registerSlot } from '@/lib/moduleSlots';
import { JournalEntryLinkPanel } from './JournalEntryLinkPanel';

/**
 * The Invoicing <-> Accounting bridge on the web (rule 30): shows the posted Journal entry link
 * on invoices, credit notes, vendor bills, and payments when Accounting is active and the user has view_accounting.
 */
registerSlot('invoicing.journal_entry', {
  id: 'invoicing_account.journal_entry',
  module: 'accounting',
  requires: ['invoicing'],
  permission: 'view_accounting',
  label: 'Journal entry',
  order: 50,
  when: (p) => !!p.sourceId,
  Component: JournalEntryLinkPanel,
});
