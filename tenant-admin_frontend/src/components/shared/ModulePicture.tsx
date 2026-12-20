import type { LucideIcon } from 'lucide-react';
import { moduleIconPath } from '@/lib/moduleIcons';

/** A module's picture in a rounded tile, or its line icon when it has none. */
export function ModulePicture({ moduleKey, fallback: Fallback, size = 40, dimmed = false }: {
  moduleKey: string; fallback?: LucideIcon; size?: number; dimmed?: boolean;
}) {
  const src = moduleIconPath(moduleKey);
  return (
    <div
      className={`shrink-0 overflow-hidden rounded-xl border border-border bg-card ${dimmed ? 'opacity-60 grayscale' : ''}`}
      style={{ width: size, height: size }}
    >
      {src ? (
        <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" className="h-full w-full object-cover" />
      ) : Fallback ? (
        <div className="flex h-full w-full items-center justify-center bg-muted"><Fallback className="h-1/2 w-1/2 text-muted-foreground" /></div>
      ) : null}
    </div>
  );
}
