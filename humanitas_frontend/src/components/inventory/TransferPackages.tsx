import { useState } from 'react';
import { Package, PackagePlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { errorMessage } from '@/lib/errors';
import { PACKAGE_TYPES, PACKAGE_TYPE_LABELS, packageLine, useAddPackageToTransfer, usePackages, usePutInPack, type PackageType } from '@/hooks/usePackages';

/** Odoo "Put in pack" and "Add package" on a transfer that is not done yet. */
export function TransferPackages({ transferId, transferType, step, fromWarehouseId, hasUnpacked, onChanged }: {
  transferId: string; transferType: string; step?: string | null; fromWarehouseId: string | null; hasUnpacked: boolean; onChanged: () => void;
}) {
  const putInPack = usePutInPack();
  const addPackage = useAddPackageToTransfer();
  const [type, setType] = useState<PackageType>('box');
  const [adding, setAdding] = useState(false);
  const canPack = transferType !== 'delivery' && transferType !== 'return_out' && step !== 'ship' && hasUnpacked;
  const canAdd = transferType !== 'receipt' && transferType !== 'return_in';
  const packages = usePackages({ state: 'in_use', warehouse_id: fromWarehouseId ?? undefined });
  if (!canPack && !canAdd) return null;

  const pack = async () => {
    try {
      const r = await putInPack.mutateAsync({ transferId, package_type: type });
      toast.success(`${r.lines} line${r.lines === 1 ? '' : 's'} go into ${r.package.name} when done`);
      onChanged();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const add = async (packageId: string) => {
    try {
      const r = await addPackage.mutateAsync({ transferId, packageId });
      toast.success(`Package added (${r.lines} line${r.lines === 1 ? '' : 's'})`);
      setAdding(false);
      onChanged();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed p-2 text-xs">
      {canPack && (
        <>
          <Select value={type} onValueChange={(v) => setType(v as PackageType)}>
            <SelectTrigger className="h-8 w-28" aria-label="Package type"><SelectValue /></SelectTrigger>
            <SelectContent>{PACKAGE_TYPES.map((t) => <SelectItem key={t} value={t}>{PACKAGE_TYPE_LABELS[t]}</SelectItem>)}</SelectContent>
          </Select>
          <Button type="button" size="sm" variant="outline" disabled={putInPack.isPending} onClick={() => void pack()}
            title="Put every line without a package into a new package">
            <Package className="mr-1 h-3.5 w-3.5" /> Put in pack
          </Button>
        </>
      )}
      {canAdd && !adding && (
        <Button type="button" size="sm" variant="outline" onClick={() => setAdding(true)} title="Add every product in a package, as the package">
          <PackagePlus className="mr-1 h-3.5 w-3.5" /> Add package
        </Button>
      )}
      {canAdd && adding && (
        <Select onValueChange={(v) => void add(v)}>
          <SelectTrigger className="h-8 w-72" aria-label="Package to add"><SelectValue placeholder="Choose a package…" /></SelectTrigger>
          <SelectContent>
            {(packages.data?.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.name} · {packageLine(p)}</SelectItem>)}
            {!packages.data?.data.length && <SelectItem value="__none__" disabled>No package with stock here</SelectItem>}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}
