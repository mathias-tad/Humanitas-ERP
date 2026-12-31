import { useState } from 'react';
import { Code2, Globe, Link2, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { UserSelect } from '@/components/crm/CrmCommon';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useCrmList, useWebForms, useSaveWebForm, type WebForm, type WebFormField } from '@/hooks/useCrm';

/* ── Helpers ──────────────────────────────────────────────────────────────────── */

function toSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function toFieldName(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\s+/g, '_')
    .replace(/^_|_$/g, '');
}

const FIELD_TYPES: WebFormField['type'][] = ['text', 'email', 'phone', 'textarea', 'select'];
const MAP_TO_OPTIONS = ['none', 'title', 'person_name', 'company_name', 'email', 'phone', 'mobile', 'city', 'notes', 'need'] as const;
const MAP_TO_LABELS: Record<string, string> = {
  none: 'None', title: 'Title', person_name: 'Person name', company_name: 'Company name',
  email: 'Email', phone: 'Phone', mobile: 'Mobile', city: 'City', notes: 'Notes', need: 'Need',
};

const NONE = '__none__';

function emptyField(): WebFormField {
  return { name: '', label: '', type: 'text', required: false, map_to: '' };
}

/* ── Field builder row ────────────────────────────────────────────────────────── */

function FieldRow({ field, onChange, onRemove }: {
  field: WebFormField;
  onChange: (f: WebFormField) => void;
  onRemove: () => void;
}) {
  return (
    <div className="grid grid-cols-[1fr_1fr_120px_60px_140px_36px] items-end gap-2">
      <div className="space-y-1">
        <Label className="text-xs">Label</Label>
        <Input
          value={field.label}
          onChange={(e) => {
            const label = e.target.value;
            const autoName = toFieldName(label);
            onChange({ ...field, label, name: autoName });
          }}
          placeholder="e.g. Full Name"
          className="h-8 text-sm"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Name</Label>
        <Input
          value={field.name}
          onChange={(e) => onChange({ ...field, name: e.target.value })}
          placeholder="field_name"
          className="h-8 text-sm"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Type</Label>
        <Select value={field.type} onValueChange={(v) => onChange({ ...field, type: v as WebFormField['type'] })}>
          <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
          <SelectContent>
            {FIELD_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Req.</Label>
        <div className="flex h-8 items-center">
          <Switch checked={field.required} onCheckedChange={(v) => onChange({ ...field, required: v })} />
        </div>
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Map to</Label>
        <Select value={field.map_to || 'none'} onValueChange={(v) => onChange({ ...field, map_to: v === 'none' ? '' : v })}>
          <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
          <SelectContent>
            {MAP_TO_OPTIONS.map((m) => <SelectItem key={m} value={m}>{MAP_TO_LABELS[m]}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Remove field" onClick={onRemove}>
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
}

/* ── Create / Edit dialog ─────────────────────────────────────────────────────── */

function FormDialog({ form, onClose }: { form: WebForm | 'new' | null; onClose: () => void }) {
  const save = useSaveWebForm();
  const { data: sources } = useCrmList('sources');
  const editing = form && form !== 'new' ? form : null;

  const [name, setName] = useState(editing?.name ?? '');
  const [slug, setSlug] = useState(editing?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(!!editing);
  const [fields, setFields] = useState<WebFormField[]>(editing?.fields ?? [emptyField()]);
  const [campaignTag, setCampaignTag] = useState(editing?.campaign_tag ?? '');
  const [sourceId, setSourceId] = useState(editing?.source_id ?? null);
  const [ownerId, setOwnerId] = useState(editing?.owner_id ?? null);
  const [captcha, setCaptcha] = useState<'none' | 'turnstile'>(editing?.captcha ?? 'none');
  const [redirectUrl, setRedirectUrl] = useState(editing?.redirect_url ?? '');
  const [thankYou, setThankYou] = useState(editing?.thank_you ?? '');
  const [isActive, setIsActive] = useState(editing?.is_active ?? true);

  if (!form) return null;

  const updateField = (index: number, updated: WebFormField) => {
    setFields((prev) => prev.map((f, i) => (i === index ? updated : f)));
  };
  const removeField = (index: number) => {
    setFields((prev) => prev.filter((_, i) => i !== index));
  };
  const addField = () => {
    setFields((prev) => [...prev, emptyField()]);
  };

  const submit = async () => {
    if (!name.trim()) { toast.error('Name is required'); return; }
    const finalSlug = slug.trim() || toSlug(name);
    if (!finalSlug) { toast.error('Slug is required'); return; }
    const validFields = fields.filter((f) => f.label.trim() && f.name.trim());
    try {
      await save.mutateAsync({
        id: editing?.id,
        input: {
          name: name.trim(),
          slug: finalSlug,
          fields: validFields,
          campaign_tag: campaignTag.trim() || null,
          source_id: sourceId || null,
          owner_id: ownerId || null,
          captcha,
          redirect_url: redirectUrl.trim() || null,
          thank_you: thankYou.trim() || null,
          is_active: isActive,
        } as Partial<WebForm>,
      });
      toast.success(editing ? 'Web form updated' : 'Web form created');
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <Dialog open onOpenChange={() => onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit Web Form' : 'New Web-to-Lead Form'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Name */}
          <div className="space-y-1.5">
            <Label htmlFor="wf-name">Name <span className="text-destructive">*</span></Label>
            <Input
              id="wf-name"
              autoFocus
              value={name}
              onChange={(e) => {
                const v = e.target.value;
                setName(v);
                if (!slugTouched) setSlug(toSlug(v));
              }}
              placeholder="e.g. Contact Us"
            />
          </div>

          {/* Slug */}
          <div className="space-y-1.5">
            <Label htmlFor="wf-slug">Slug</Label>
            <Input
              id="wf-slug"
              value={slug}
              onChange={(e) => {
                setSlug(e.target.value);
                setSlugTouched(true);
              }}
              placeholder="contact-us"
            />
            <p className="text-xs text-muted-foreground">URL-friendly identifier. Auto-generated from name if left empty.</p>
          </div>

          {/* Fields builder */}
          <div className="space-y-2">
            <Label>Fields</Label>
            <div className="space-y-2 rounded-md border p-3">
              {fields.map((f, i) => (
                <FieldRow key={i} field={f} onChange={(u) => updateField(i, u)} onRemove={() => removeField(i)} />
              ))}
              {fields.length === 0 && (
                <p className="py-3 text-center text-sm text-muted-foreground">No fields yet. Add at least one.</p>
              )}
              <Button type="button" size="sm" variant="outline" onClick={addField}>
                <Plus className="mr-1 h-3 w-3" /> Add field
              </Button>
            </div>
          </div>

          {/* Campaign Tag */}
          <div className="space-y-1.5">
            <Label htmlFor="wf-campaign">Campaign Tag</Label>
            <Input id="wf-campaign" value={campaignTag} onChange={(e) => setCampaignTag(e.target.value)} placeholder="e.g. landing-2027" />
          </div>

          {/* Source */}
          <div className="space-y-1.5">
            <Label htmlFor="wf-source">Source</Label>
            <Select value={sourceId ?? NONE} onValueChange={(v) => setSourceId(v === NONE ? null : v)}>
              <SelectTrigger id="wf-source"><SelectValue placeholder="No source" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No source</SelectItem>
                {(sources ?? []).filter((s) => s.is_active).map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Default Owner */}
          <div className="space-y-1.5">
            <Label htmlFor="wf-owner">Default Owner</Label>
            <UserSelect id="wf-owner" value={ownerId} onChange={setOwnerId} placeholder="Nobody" />
          </div>

          {/* Captcha */}
          <div className="space-y-1.5">
            <Label htmlFor="wf-captcha">Captcha</Label>
            <Select value={captcha} onValueChange={(v) => setCaptcha(v as 'none' | 'turnstile')}>
              <SelectTrigger id="wf-captcha"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>
                <SelectItem value="turnstile">Cloudflare Turnstile</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Redirect URL */}
          <div className="space-y-1.5">
            <Label htmlFor="wf-redirect">Redirect URL</Label>
            <Input id="wf-redirect" value={redirectUrl} onChange={(e) => setRedirectUrl(e.target.value)} placeholder="https://example.com/thank-you" />
          </div>

          {/* Thank You Message */}
          <div className="space-y-1.5">
            <Label htmlFor="wf-thanks">Thank You Message</Label>
            <Textarea id="wf-thanks" value={thankYou} onChange={(e) => setThankYou(e.target.value)}
              placeholder="Thank you for your interest! We'll be in touch soon." rows={2} />
          </div>

          {/* Active toggle (edit only) */}
          {editing && (
            <div className="flex items-center gap-2">
              <Switch id="wf-active" checked={isActive} onCheckedChange={setIsActive} />
              <Label htmlFor="wf-active">Active</Label>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={save.isPending}>
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {editing ? 'Save' : 'Create'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ── Main page ────────────────────────────────────────────────────────────────── */

/** The public page of a form (no sign-in): /form/<tenant>/<token>. */
const publicLink = (tenantSlug: string, token: string) => `${window.location.origin}/form/${encodeURIComponent(tenantSlug)}/${encodeURIComponent(token)}`;

async function copy(text: string, done: string) {
  try { await navigator.clipboard.writeText(text); toast.success(done); } catch { toast.error('Could not copy; select and copy it by hand'); }
}

/** CRM -> Web Forms (CRM 1.1): embeddable web-to-lead capture forms. */
export default function CrmWebFormsPage() {
  const { hasPermission, tenant } = useAuth();
  const { data: forms, isLoading } = useWebForms();
  const { data: sources } = useCrmList('sources');
  const [editing, setEditing] = useState<WebForm | 'new' | null>(null);

  const canCreate = hasPermission('create_crm_web_forms');
  const canEdit = hasPermission('edit_crm_web_forms');

  const sourceName = (id: string | null) => {
    if (!id) return '—';
    return (sources ?? []).find((s) => s.id === id)?.name ?? '—';
  };

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Web-to-Lead Forms"
        description="Create embeddable forms for your website that automatically capture leads into your CRM pipeline."
        actions={
          canCreate ? (
            <Button onClick={() => setEditing('new')}>
              <Plus className="mr-2 h-4 w-4" /> New form
            </Button>
          ) : undefined
        }
      />

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : !forms?.length ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <Globe className="h-12 w-12 text-muted-foreground" />
          <p className="text-lg font-medium">No web forms yet</p>
          <p className="text-sm text-muted-foreground">Create a form to start capturing leads from your website.</p>
          {canCreate && (
            <Button onClick={() => setEditing('new')}>
              <Plus className="mr-2 h-4 w-4" /> Create your first form
            </Button>
          )}
        </div>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Slug</TableHead>
                <TableHead className="text-center">Fields</TableHead>
                <TableHead>Campaign Tag</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Status</TableHead>
                {canEdit && <TableHead className="w-12" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {forms.map((f) => (
                <TableRow
                  key={f.id}
                  className="erp-table-row cursor-pointer"
                  tabIndex={0}
                  onClick={() => canEdit && setEditing(f)}
                  onKeyDown={(e) => e.key === 'Enter' && canEdit && setEditing(f)}
                >
                  <TableCell className="font-medium">{f.name}</TableCell>
                  <TableCell>
                    <span className="font-mono text-xs text-muted-foreground">/{f.slug}</span>
                  </TableCell>
                  <TableCell className="text-center tabular-nums">{f.fields?.length ?? 0}</TableCell>
                  <TableCell>{f.campaign_tag || '—'}</TableCell>
                  <TableCell>{sourceName(f.source_id)}</TableCell>
                  <TableCell>
                    {f.is_active
                      ? <Badge variant="success-surface">Active</Badge>
                      : <Badge variant="secondary">Inactive</Badge>}
                  </TableCell>
                  {canEdit && (
                    <TableCell className="whitespace-nowrap">
                      {f.form_token && tenant?.slug && (
                        <>
                          <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Copy the public link of ${f.name}`} title="Copy the public link"
                            onClick={(e) => { e.stopPropagation(); void copy(publicLink(tenant.slug, f.form_token!), 'Link copied'); }}>
                            <Link2 className="h-3 w-3" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Copy the embed code of ${f.name}`} title="Copy the embed code for your website"
                            onClick={(e) => { e.stopPropagation(); void copy(`<iframe src="${publicLink(tenant.slug, f.form_token!)}" style="width:100%;min-height:560px;border:0" title="${f.name.replace(/"/g, '&quot;')}"></iframe>`, 'Embed code copied'); }}>
                            <Code2 className="h-3 w-3" />
                          </Button>
                        </>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        title="Edit"
                        aria-label={`Edit ${f.name}`}
                        onClick={(e) => { e.stopPropagation(); setEditing(f); }}
                      >
                        <Pencil className="h-3 w-3" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <FormDialog form={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
