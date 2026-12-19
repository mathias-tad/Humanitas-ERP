import { Link } from 'react-router-dom';
import { BookOpen } from 'lucide-react';
import { useJournalEntriesBySource } from '@/hooks/useAccounting';
import type { SlotProps } from '@/lib/moduleSlots';

/**
 * Small link to the Accounting journal entry for an invoice, credit note, vendor bill or payment.
 * Registered through the 'invoicing.journal_entry' slot so Invoicing never imports Accounting (rule 30).
 */
export function JournalEntryLinkPanel({ sourceModel, sourceId, compact }: SlotProps['invoicing.journal_entry']) {
  const q = useJournalEntriesBySource(sourceModel, sourceId, !!sourceId);
  const entries = q.data?.data ?? [];
  // The live entry: posted, not reversed, and not itself a reversal. A reset or cancelled
  // document has none, so nothing is shown.
  const active = entries.find((e) => !e.reversed_by_id && !e.reversed_entry_id);
  if (!active) return null;

  if (compact) {
    return (
      <Link
        to={`/accounting/entries/${active.id}`}
        className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
      >
        <BookOpen className="h-3 w-3" /> {active.name ?? 'Journal entry'}
      </Link>
    );
  }

  return (
    <div className="rounded-lg border p-4 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-semibold text-foreground">
          <BookOpen className="h-3.5 w-3.5" /> Journal entry
        </span>
        <Link to={`/accounting/entries/${active.id}`} className="font-mono font-medium text-primary hover:underline">
          {active.name ?? 'Draft entry'}
        </Link>
      </div>
    </div>
  );
}
