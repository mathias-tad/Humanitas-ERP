import { useMemo, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { errorMessage } from '@/lib/errors';
import { useProductSpecs, useSetProductSpecs, type SpecDefinition, type SpecValue } from '@/hooks/useProducts';

interface Props {
  productId: string;
  categoryId: string | null;
  readOnly?: boolean;
}

export function SpecificationsPanel({ productId, categoryId, readOnly }: Props) {
  const { data, isLoading } = useProductSpecs(productId);
  const save = useSetProductSpecs();
  const [dirty, setDirty] = useState<Record<string, { value_text?: string | null; value_number?: number | null; value_boolean?: boolean | null }>>({});

  const definitions = data?.definitions ?? [];
  const valueMap = useMemo(() => {
    const m: Record<string, SpecValue> = {};
    for (const v of data?.values ?? []) m[v.spec_id] = v;
    return m;
  }, [data?.values]);

  if (!categoryId) {
    return <p className="text-sm text-muted-foreground">Assign a category to see its specification fields.</p>;
  }

  if (isLoading) {
    return <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading specifications…</div>;
  }

  if (!definitions.length) {
    return <p className="text-sm text-muted-foreground">This category has no specification fields yet. Add them in the Categories page.</p>;
  }

  function currentValue(def: SpecDefinition) {
    if (dirty[def.id]) return dirty[def.id];
    const v = valueMap[def.id];
    if (!v) return {};
    return { value_text: v.value_text, value_number: v.value_number, value_boolean: v.value_boolean };
  }

  function setField(defId: string, field: 'value_text' | 'value_number' | 'value_boolean', value: unknown) {
    setDirty((prev) => ({ ...prev, [defId]: { ...currentValue(definitions.find((d) => d.id === defId)!), [field]: value } }));
  }

  async function handleSave() {
    const specs = Object.entries(dirty).map(([spec_id, vals]) => ({ spec_id, ...vals }));
    if (!specs.length) return;
    try {
      await save.mutateAsync({ productId, specs });
      setDirty({});
      toast.success('Specifications saved');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">Specifications</h3>
        {!readOnly && Object.keys(dirty).length > 0 && (
          <Button size="sm" onClick={handleSave} disabled={save.isPending}>
            {save.isPending ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Save className="mr-1 h-3 w-3" />}
            Save
          </Button>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {definitions.map((def) => {
          const val = currentValue(def);
          return (
            <div key={def.id} className="space-y-1">
              <Label className="text-xs">
                {def.name}
                {def.unit && <span className="ml-1 text-muted-foreground">({def.unit})</span>}
                {def.is_required && <span className="ml-1 text-destructive">*</span>}
              </Label>
              {def.spec_type === 'text' && (
                <Input
                  value={val.value_text ?? ''}
                  onChange={(e) => setField(def.id, 'value_text', e.target.value || null)}
                  disabled={readOnly}
                  placeholder={`Enter ${def.name.toLowerCase()}`}
                />
              )}
              {def.spec_type === 'number' && (
                <Input
                  type="number"
                  value={val.value_number ?? ''}
                  onChange={(e) => setField(def.id, 'value_number', e.target.value ? Number(e.target.value) : null)}
                  disabled={readOnly}
                  placeholder="0"
                />
              )}
              {def.spec_type === 'boolean' && (
                <Switch
                  checked={!!val.value_boolean}
                  onCheckedChange={(checked) => setField(def.id, 'value_boolean', checked)}
                  disabled={readOnly}
                />
              )}
              {def.spec_type === 'select' && def.options?.length && (
                <Select
                  value={val.value_text ?? ''}
                  onValueChange={(v) => setField(def.id, 'value_text', v || null)}
                  disabled={readOnly}
                >
                  <SelectTrigger><SelectValue placeholder="Select…" /></SelectTrigger>
                  <SelectContent className="z-[1100]">
                    {def.options.map((opt) => (
                      <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
