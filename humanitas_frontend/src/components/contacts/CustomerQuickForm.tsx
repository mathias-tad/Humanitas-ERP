import { useState, type FormEvent } from 'react';
import { Building2, Loader2, User } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import type { EntityFormProps } from '@/components/platform/entityRegistry';
import {
  ETHIOPIAN_REGIONS, contactKeys, createCustomerWhileSelling, tinProblem, type Contact, type ContactType, type CustomerDetails,
} from '@/hooks/useContacts';
import { ContactForm } from './ContactForm';

type Field = keyof CustomerDetails;
const FIELDS: { key: Field; label: string; max: number; company?: boolean; props?: Record<string, unknown> }[] = [
  { key: 'legal_name', label: 'Legal name (as registered)', max: 255, company: true },
  { key: 'tin', label: 'TIN (10 digits)', max: 14, props: { inputMode: 'numeric' } },
  { key: 'vat_number', label: 'VAT registration number', max: 30 },
  { key: 'sub_tin', label: 'Sub-TIN (branch)', max: 15, company: true },
  { key: 'phone', label: 'Phone', max: 30, props: { inputMode: 'tel' } },
  { key: 'email', label: 'Email', max: 255, props: { type: 'email' } },
  { key: 'region', label: 'Region', max: 100, props: { list: 'cq-regions' } },
  { key: 'city', label: 'City', max: 100 },
  { key: 'zone', label: 'Zone', max: 100 },
  { key: 'subcity', label: 'Sub-city', max: 100 },
  { key: 'woreda', label: 'Woreda', max: 100 },
  { key: 'kebele', label: 'Kebele', max: 100 },
  { key: 'house_number', label: 'House number', max: 50 },
];

/**
 * A customer created beside the sale, invoice or POS ticket without leaving it (featureslist §29):
 * the name and the buyer details MoR prints (TIN, VAT number, address). Price list, credit limit and
 * the rest stay in Contacts. Editing an existing customer opens the full contact form.
 */
export function CustomerForm(props: EntityFormProps<Contact>) {
  if (props.mode === 'edit') return <ContactForm {...props} />;
  return <CustomerQuickForm {...props} />;
}

export function CustomerQuickForm({ initial, onSaved, onCancel }: EntityFormProps<Contact>) {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [type, setType] = useState<ContactType>((initial?.contact_type as ContactType) ?? 'company');
  const [name, setName] = useState(String(initial?.name ?? ''));
  const [d, setD] = useState<Record<Field, string>>(() => Object.fromEntries(FIELDS.map((f) => [f.key, String(initial?.[f.key] ?? '')])) as Record<Field, string>);
  const [saving, setSaving] = useState(false);
  const [sameTin, setSameTin] = useState(false);
  const canCreate = hasPermission('create_customers_while_selling') || hasPermission('create_contacts');
  const tinError = tinProblem(d.tin);

  const submit = async (e: FormEvent, allowDuplicate = false) => {
    e.preventDefault();
    if (!name.trim() || tinError) return;
    setSaving(true);
    try {
      const details = Object.fromEntries(FIELDS.filter((f) => !f.company || type === 'company').map((f) => [f.key, d[f.key].trim() || null]).filter(([, v]) => v !== null));
      const saved = await createCustomerWhileSelling({ name: name.trim(), contact_type: type, ...details, ...(allowDuplicate ? { allow_duplicate: true } : {}) });
      await qc.invalidateQueries({ queryKey: contactKeys.all });
      toast.success(`Customer “${saved.name}” created (${saved.code})`);
      onSaved(saved);
    } catch (err) {
      const msg = errorMessage(err);
      if (/already has TIN/.test(msg)) setSameTin(true);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  if (!canCreate) return <p className="text-sm text-muted-foreground">You can't create customers. Ask someone with "create_customers_while_selling".</p>;

  return (
    <form onSubmit={(e) => submit(e)} className="space-y-4">
      <div className="flex gap-2" role="radiogroup" aria-label="Company or person">
        {(['company', 'person'] as const).map((t) => (
          <Button key={t} type="button" size="sm" variant={type === t ? 'default' : 'outline'} aria-pressed={type === t} onClick={() => setType(t)}>
            {t === 'company' ? <Building2 className="mr-1 h-4 w-4" /> : <User className="mr-1 h-4 w-4" />} {t === 'company' ? 'Company' : 'Person'}
          </Button>
        ))}
      </div>
      <div className="space-y-1">
        <Label htmlFor="cq-name" className="text-xs">{type === 'company' ? 'Company name' : 'Full name'}</Label>
        <Input id="cq-name" autoFocus value={name} maxLength={255} required onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {FIELDS.filter((f) => !f.company || type === 'company').map((f) => (
          <div key={f.key} className={f.key === 'legal_name' ? 'col-span-2 space-y-1' : 'space-y-1'}>
            <Label htmlFor={`cq-${f.key}`} className="text-xs">{f.label}</Label>
            <Input id={`cq-${f.key}`} value={d[f.key]} maxLength={f.max} onChange={(e) => setD((x) => ({ ...x, [f.key]: e.target.value }))} {...(f.props ?? {})} />
            {f.key === 'tin' && tinError && <p className="text-xs text-destructive">{tinError}</p>}
          </div>
        ))}
        <datalist id="cq-regions">{ETHIOPIAN_REGIONS.map((r) => <option key={r} value={r} />)}</datalist>
      </div>
      <p className="text-xs text-muted-foreground">B2B, B2G and G2B sales need the TIN, region and city; exports need the TIN and city.</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        {sameTin && <Button type="button" variant="outline" disabled={saving} onClick={(e) => submit(e as unknown as FormEvent, true)}>Save anyway</Button>}
        <Button type="submit" disabled={saving || !name.trim() || !!tinError}>
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Create customer
        </Button>
      </div>
    </form>
  );
}
