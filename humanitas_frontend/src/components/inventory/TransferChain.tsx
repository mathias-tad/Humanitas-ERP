import { ChevronRight } from 'lucide-react';
import { useRecordDrawer } from '@/components/platform/RecordDrawer';
import { STEP_LABELS, chainTone, type ChainStep } from '@/hooks/useInventoryRoutes';

const TONE: Record<ReturnType<typeof chainTone>, string> = {
  done: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300',
  current: 'border-primary bg-primary/10 text-primary',
  later: 'border-muted-foreground/30 text-muted-foreground',
  cancelled: 'border-destructive/40 text-destructive line-through',
};

/** The steps of a multi-step receipt or delivery (Receive → Store, Pick → Pack → Ship); each opens its transfer. */
export function TransferChain({ chain, currentId }: { chain: ChainStep[] | undefined; currentId: string }) {
  const drawer = useRecordDrawer();
  if (!chain || chain.length < 2) return null;
  return (
    <nav aria-label="Steps of this operation" className="flex flex-wrap items-center gap-1 text-xs">
      {chain.map((s, i) => (
        <span key={s.id} className="flex items-center gap-1">
          {i > 0 && <ChevronRight className="h-3 w-3 text-muted-foreground" aria-hidden />}
          <button type="button" disabled={s.id === currentId}
            title={s.id === currentId ? 'This transfer' : `Open ${s.name}`}
            onClick={() => drawer.open({ type: 'transfer', mode: 'edit', id: s.id, title: `Transfer ${s.name}` })}
            className={`rounded-full border px-2 py-0.5 ${TONE[chainTone(s.state)]} ${s.id === currentId ? 'font-semibold ring-1 ring-offset-1' : 'hover:underline'}`}>
            {s.step ? STEP_LABELS[s.step] : 'Step'} · {s.name}
          </button>
        </span>
      ))}
    </nav>
  );
}
