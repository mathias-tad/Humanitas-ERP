import { useEffect, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/context/AuthContext';
import { useCommissionMutations, useCommissionPeople, useOrderCommissionSplits } from '@/hooks/useSalesCommissions';

interface SplitDraft {
  user_id: string;
  role_label: string;
  split_percent: number;
}

const ROLES = ['Account Executive', 'Sales Engineer', 'Territory Manager', 'Sales Manager', 'Inside Sales'];

export function OrderCommissionSplitsCard({ orderId }: { orderId: string }) {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('edit_commission_splits');
  const { data: splits, isLoading } = useOrderCommissionSplits(orderId);
  const { data: people = [] } = useCommissionPeople(canEdit);
  const { saveOrderSplits } = useCommissionMutations();
  const [rows, setRows] = useState<SplitDraft[]>([]);

  useEffect(() => {
    if (splits) {
      setRows(
        splits.map((s) => ({
          user_id: s.user_id,
          role_label: s.role_label || 'Account Executive',
          split_percent: Number(s.split_percent),
        })),
      );
    }
  }, [splits]);

  const totalPct = rows.reduce((s, r) => s + (Number(r.split_percent) || 0), 0);

  const addRow = () => {
    if (rows.length >= 5) return;
    const unused = people.find((p) => !rows.some((r) => r.user_id === p.id));
    setRows([...rows, { user_id: unused?.id ?? '', role_label: 'Sales Engineer', split_percent: Math.max(0, 100 - totalPct) }]);
  };

  const handleSave = async () => {
    try {
      await saveOrderSplits.mutateAsync({ orderId, splits: rows });
      toast.success('Commission split saved');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save commission split');
    }
  };

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading commission split…</p>;

  return (
    <div className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold">Commission Split (up to 5 recipients, total 100%)</h4>
          <p className="text-xs text-muted-foreground">
            Total allocated: <span className={Math.abs(totalPct - 100) < 0.01 ? 'font-semibold text-emerald-600' : 'font-semibold text-destructive'}>{totalPct.toFixed(2)}%</span>
          </p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={addRow} disabled={rows.length >= 5}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Add Rep
            </Button>
            <Button type="button" size="sm" onClick={handleSave} disabled={saveOrderSplits.isPending || Math.abs(totalPct - 100) > 0.01}>
              <Save className="mr-1 h-3.5 w-3.5" /> Save Split
            </Button>
          </div>
        )}
      </div>

      <div className="space-y-2">
        {rows.map((r, idx) => (
          <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-center">
            <div className="sm:col-span-5">
              {canEdit ? (
                <Select value={r.user_id} onValueChange={(v) => setRows(rows.map((x, i) => (i === idx ? { ...x, user_id: v } : x)))}>
                  <SelectTrigger><SelectValue placeholder="Select salesperson" /></SelectTrigger>
                  <SelectContent>
                    {people.map((p) => (
                      <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <span className="text-sm">{splits?.[idx]?.user_name || r.user_id}</span>
              )}
            </div>
            <div className="sm:col-span-4">
              {canEdit ? (
                <Select value={r.role_label} onValueChange={(v) => setRows(rows.map((x, i) => (i === idx ? { ...x, role_label: v } : x)))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROLES.map((role) => (
                      <SelectItem key={role} value={role}>{role}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <span className="text-sm text-muted-foreground">{r.role_label}</span>
              )}
            </div>
            <div className="sm:col-span-2">
              <Input
                type="number"
                min={0.01}
                max={100}
                step={0.01}
                disabled={!canEdit}
                value={r.split_percent}
                onChange={(e) => setRows(rows.map((x, i) => (i === idx ? { ...x, split_percent: Number(e.target.value) } : x)))}
              />
            </div>
            <div className="sm:col-span-1 flex justify-end">
              {canEdit && rows.length > 1 && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="Remove split recipient"
                  title="Remove split recipient"
                  onClick={() => setRows(rows.filter((_, i) => i !== idx))}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
