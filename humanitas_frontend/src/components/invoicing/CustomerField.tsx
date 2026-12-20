import { useEffect, useMemo, useState } from 'react';
import { Loader2, SquarePen, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { useRecordDrawer } from '@/components/platform/RecordDrawer';
import { tinProblem, useCompleteCustomer, useContact, useSaveContact, type Contact } from '@/hooks/useContacts';
import { BUYER_FIELD_LABELS, buyerMissingFor, buyerNeedsText, useMorRegions, type BuyerField, type TransactionType } from '@/hooks/useInvoicing';

export interface CustomerFieldProps {
  id?: string;
  value: string | null;
  valueLabel?: string | null;
  transactionType: TransactionType;
  disabled?: boolean;
  /** A customer was picked or created (record is the contact). */
  onChange: (id: string | null, record?: Contact) => void;
  /** The customer's details were filled in or edited here (refresh what depends on them). */
  onUpdated?: (contact: Contact) => void;
}

/**
 * The customer of a sale, invoice or POS ticket (featureslist §29 and §39): search, create in one
 * step or with "Create and edit…" beside the page, and — for the transaction type chosen — the TIN,
 * region and city it needs, filled in right here. Sellers fill only empty fields
 * (edit_missing_customer_details); "Edit customer" opens the full contact form (edit_contacts).
 */
export function CustomerField({ id, value, valueLabel, transactionType, disabled, onChange, onUpdated }: CustomerFieldProps) {
  const { hasPermission } = useAuth();
  const drawer = useRecordDrawer();
  const contact = useContact(value ?? undefined);
  const regions = useMorRegions(!!value && hasPermission('view_products'));
  const complete = useCompleteCustomer();
  const edit = useSaveContact();
  const c = value ? contact.data : undefined;
  const codes = regions.data ?? [];
  const missing = useMemo(() => buyerMissingFor(transactionType, c, codes), [transactionType, c, codes]);
  const [draft, setDraft] = useState<Record<BuyerField, string>>({ tin: '', region: '', city: '' });
  useEffect(() => setDraft({ tin: '', region: '', city: '' }), [value]);
  const canComplete = hasPermission('edit_missing_customer_details');
  const canEdit = hasPermission('edit_contacts');
  const tinError = draft.tin ? tinProblem(draft.tin) : null;
  const ready = missing.every((f) => draft[f].trim()) && !tinError;

  const save = async () => {
    if (!c || !ready) return;
    const input = Object.fromEntries(missing.map((f) => [f, draft[f].trim()]));
    try {
      // Someone who may edit contacts can also replace a region MoR does not know; a seller fills empty fields only.
      const saved = canEdit ? await edit.mutateAsync({ id: c.id, input }) : await complete.mutateAsync({ id: c.id, input });
      toast.success(`${saved.name} now has what ${transactionType} needs`);
      onUpdated?.(saved);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const openEdit = () => drawer.open({
    type: 'contact', mode: 'edit', id: c?.id, title: 'Customer',
    onSaved: (r) => { void contact.refetch(); onUpdated?.(r as Contact); },
  });

  const unknownRegion = !!c?.region && missing.includes('region') && codes.length > 0;

  return (
    <div className="space-y-1.5">
      <EntityPicker id={id} type="customer" value={value} valueLabel={valueLabel} disabled={disabled}
        onChange={(cid, rec) => onChange(cid, rec as Contact | undefined)} placeholder="Customer…" />
      {value && contact.isLoading && <p className="flex items-center gap-1 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> Checking the customer…</p>}
      {c && !disabled && missing.length > 0 && (
        <div className="space-y-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm" role="status" aria-live="polite">
          <p className="flex items-start gap-2 font-medium text-warning-foreground">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{buyerNeedsText(transactionType, missing)}{unknownRegion ? ` “${c.region}” is not a region MoR knows.` : ''} Fill it in here; the {transactionType === 'B2C' ? 'sale' : 'document'} uses it at once.</span>
          </p>
          {canComplete || canEdit ? (
            <>
              <div className="grid gap-2 sm:grid-cols-3">
                {missing.map((f) => (
                  <div key={f} className="space-y-1">
                    <Label htmlFor={`cf-${f}`} className="text-xs capitalize">{BUYER_FIELD_LABELS[f]}</Label>
                    {f === 'region' && codes.length ? (
                      <Select value={draft.region} onValueChange={(v) => setDraft((d) => ({ ...d, region: v }))}>
                        <SelectTrigger id="cf-region" aria-label="Region"><SelectValue placeholder="Pick the region" /></SelectTrigger>
                        <SelectContent>{codes.map((r) => <SelectItem key={r.code} value={r.name}>{r.name}</SelectItem>)}</SelectContent>
                      </Select>
                    ) : (
                      <Input id={`cf-${f}`} value={draft[f]} maxLength={f === 'tin' ? 14 : 100} inputMode={f === 'tin' ? 'numeric' : undefined}
                        placeholder={f === 'tin' ? '0012345678' : f === 'city' ? 'Addis Ababa' : ''}
                        onChange={(e) => setDraft((d) => ({ ...d, [f]: e.target.value }))} />
                    )}
                    {f === 'tin' && tinError && <p className="text-xs text-destructive">{tinError}</p>}
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" onClick={save} disabled={!ready || complete.isPending || edit.isPending}>
                  {(complete.isPending || edit.isPending) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save to {c.name}
                </Button>
                {canEdit && (
                  <Button type="button" size="sm" variant="ghost" onClick={openEdit}>
                    <SquarePen className="mr-1 h-4 w-4" /> Edit customer
                  </Button>
                )}
              </div>
            </>
          ) : (
            <p className="text-xs">Ask someone with "edit_missing_customer_details" to add it, or choose another sales type.</p>
          )}
        </div>
      )}
      {c && !disabled && missing.length === 0 && canEdit && (
        <button type="button" className="text-xs text-primary underline-offset-2 hover:underline" onClick={openEdit}>Edit customer</button>
      )}
    </div>
  );
}
