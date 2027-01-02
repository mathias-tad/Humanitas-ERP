import { Activity, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useHealthScore } from '@/hooks/useCrm';

const RISK_VARIANT: Record<string, 'success-surface' | 'warning-surface' | 'destructive-surface' | 'destructive'> = {
  low: 'success-surface',
  medium: 'warning-surface',
  high: 'destructive-surface',
  critical: 'destructive',
};

const RISK_LABEL: Record<string, string> = { low: 'Low Risk', medium: 'Medium Risk', high: 'High Risk', critical: 'Critical Risk' };

export function HealthScoreBadge({ contactId }: { contactId: string }) {
  const { data: hs, isLoading } = useHealthScore(contactId);

  if (isLoading) return <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />;
  if (!hs) return null;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant={RISK_VARIANT[hs.risk_level] ?? 'secondary'} className="cursor-help gap-1">
          <Activity className="h-3 w-3" />
          {hs.overall_score} · {RISK_LABEL[hs.risk_level] ?? hs.risk_level}
        </Badge>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-xs text-xs">
        {hs.factors.map((f) => (
          <div key={f.name}><strong>{f.name}</strong> {f.score}/100 ({f.weight}%) — {f.explanation}</div>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}
