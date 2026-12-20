import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ALL_ERP_MODULES, useERPModules, type ERPModuleKey } from "@/context/ModuleContext";
import { ModuleIcon } from "@/components/shared/ModuleIcon";
import { useAuth } from "@/context/AuthContext";
import { MODULE_NAV_CONFIGS } from "@/components/navigation/ContextualModuleDock";
import { buildLauncherCards, LAUNCHER_AREAS, COMING_SOON_MODULES, type LauncherArea } from "@/lib/launcherCards";

const RECENT_KEY = "humanitas_recent_modules";

function pushRecent(key: ERPModuleKey) {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    const next = [key, ...(Array.isArray(list) ? list.filter((k) => k !== key) : [])].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // storage unavailable: recent order is a convenience only
  }
}

function getRecent(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/**
 * The module menu ("command center"): areas on the left, the modules as cards with their picture,
 * a line of what they hold and links straight to their most-used pages; search finds modules and
 * pages. Arrow keys move between cards, Enter opens, Esc closes.
 */
export const AppLauncherModal: React.FC = () => {
  const { isAppLauncherOpen, setIsAppLauncherOpen, activeModule, switchModule, isModuleSubscribed } = useERPModules();
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const isAdmin = !!(hasPermission?.("manage_settings") || hasPermission?.("view_roles"));
  const [area, setArea] = useState<LauncherArea | "all">("all");
  const [query, setQuery] = useState("");
  const [focus, setFocus] = useState(0);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isAppLauncherOpen) {
      setQuery("");
      setArea("all");
      setFocus(0);
    }
  }, [isAppLauncherOpen]);

  const allCards = useMemo(
    () => buildLauncherCards({
      modules: ALL_ERP_MODULES,
      nav: MODULE_NAV_CONFIGS,
      can: (p) => !!hasPermission?.(p),
      subscribed: isModuleSubscribed,
      showLocked: isAdmin,
      recent: isAppLauncherOpen ? getRecent() : [],
      active: activeModule,
    }),
    [hasPermission, isModuleSubscribed, isAdmin, activeModule, isAppLauncherOpen],
  );
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: allCards.filter((x) => !x.locked).length };
    for (const x of allCards) if (!x.locked) c[x.area] = (c[x.area] ?? 0) + 1;
    return c;
  }, [allCards]);
  const cards = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allCards
      .filter((c) => area === "all" || c.area === area)
      .map((c) => (q ? { ...c, ...c.match(q) } : c))
      .filter((c) => !q || c.score > 0)
      .sort((a, b) => (q ? b.score - a.score : 0));
  }, [allCards, area, query]);

  useEffect(() => { setFocus(0); }, [area, query]);

  const close = () => setIsAppLauncherOpen(false);
  const openModule = useCallback((key: ERPModuleKey) => {
    pushRecent(key);
    switchModule(key);
  }, [switchModule]);
  const openPage = useCallback((key: ERPModuleKey, url: string) => {
    pushRecent(key);
    switchModule(key);
    navigate(url);
  }, [switchModule, navigate]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const n = cards.length;
    if (!n) return;
    const move = (to: number) => {
      e.preventDefault();
      const next = Math.max(0, Math.min(n - 1, to));
      setFocus(next);
      cardRefs.current[next]?.focus();
    };
    if (e.key === "ArrowRight") move(focus + 1);
    else if (e.key === "ArrowLeft") move(focus - 1);
    else if (e.key === "ArrowDown") move(focus + 2);
    else if (e.key === "ArrowUp") move(focus - 2);
    else if (e.key === "Enter" && e.target === searchRef.current) {
      e.preventDefault();
      const c = cards[focus];
      if (c && !c.locked) {
        if (c.pageHit) openPage(c.key, c.pageHit);
        else openModule(c.key);
      }
    }
  };

  return (
    <Dialog open={isAppLauncherOpen} onOpenChange={setIsAppLauncherOpen}>
      <DialogContent className="w-[96vw] max-w-[1040px] min-w-0 gap-0 overflow-hidden p-0 sm:max-w-[1040px]" onKeyDown={onKeyDown}>
        <DialogTitle className="sr-only">Modules</DialogTitle>
        <DialogDescription className="sr-only">Open a module or go straight to one of its pages.</DialogDescription>
        <div className="flex h-[min(672px,88vh)] w-full min-w-0 flex-col sm:flex-row">
          <nav aria-label="Areas" className="flex min-w-0 max-w-full shrink-0 gap-1 overflow-x-auto border-b border-border bg-muted/60 p-3 pr-12 sm:pr-4 sm:w-56 sm:flex-col sm:overflow-visible sm:border-b-0 sm:border-r sm:p-4">
            <div className="hidden px-2.5 pb-2 text-xs font-bold uppercase tracking-widest text-muted-foreground sm:block">Areas</div>
            {(["all", ...LAUNCHER_AREAS] as const).map((a) => {
              const n = counts[a] ?? 0;
              if (a !== "all" && n === 0) return null;
              const on = area === a;
              return (
                <button
                  key={a}
                  type="button"
                  onClick={() => setArea(a)}
                  aria-pressed={on}
                  className={`flex h-10 shrink-0 items-center justify-between gap-3 rounded-lg px-3 text-sm transition-colors ${on ? "bg-foreground font-semibold text-background" : "font-medium text-foreground hover:bg-background"}`}
                >
                  {a === "all" ? "All modules" : a}
                  <span className={`text-xs ${on ? "text-primary" : "text-muted-foreground"}`}>{n}</span>
                </button>
              );
            })}
            <div className="mt-auto hidden border-t border-border px-2.5 pt-3 sm:block">
              <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Coming soon</div>
              <div className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{COMING_SOON_MODULES.join(" · ")}</div>
            </div>
          </nav>

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex h-16 shrink-0 items-center gap-3 border-b border-border pl-5 pr-12">
              <Search className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
              <label htmlFor="launcher-search" className="sr-only">Search modules and pages</label>
              <input
                id="launcher-search"
                ref={searchRef}
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search modules and pages: quotations, payslip, trial balance…"
                className="h-full min-w-0 flex-1 bg-transparent text-[15px] font-medium text-foreground outline-none placeholder:text-muted-foreground"
              />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
              {cards.length === 0 ? (
                <p className="py-16 text-center text-sm text-muted-foreground">Nothing matches “{query}”.</p>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {cards.map((c, i) => {
                    const mod = ALL_ERP_MODULES[c.key];
                    const current = c.key === activeModule;
                    return (
                      <div
                        key={c.key}
                        ref={(el) => { cardRefs.current[i] = el; }}
                        tabIndex={-1}
                        data-testid={`launcher-card-${c.key}`}
                        className={`group flex gap-3.5 rounded-2xl border bg-card p-3.5 outline-none transition-shadow ${current ? "border-primary ring-1 ring-primary" : "border-border hover:border-primary/60 hover:shadow-md"} ${i === focus && query.trim() ? "ring-2 ring-ring/50" : ""} focus-visible:ring-2 focus-visible:ring-ring ${c.locked ? "opacity-60" : ""}`}
                      >
                        <button type="button" disabled={c.locked} onClick={() => openModule(c.key)} className="shrink-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Open ${mod.label}`}>
                          <ModuleIcon moduleKey={c.key} size={72} fallbackIcon={mod.icon} className={c.locked ? "grayscale" : ""} />
                        </button>
                        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                          <div className="flex items-center gap-2">
                            <button type="button" disabled={c.locked} onClick={() => openModule(c.key)} className="truncate text-left text-[15px] font-bold text-foreground hover:text-primary disabled:hover:text-foreground">
                              {mod.label}
                            </button>
                            {current && <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">Open now</span>}
                            {c.locked && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">Not in your plan</span>}
                          </div>
                          <p className="line-clamp-2 text-[12.5px] leading-snug text-muted-foreground">{mod.description}</p>
                          {!c.locked && c.links.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {c.links.map((l) => (
                                <button
                                  key={l.url}
                                  type="button"
                                  onClick={() => openPage(c.key, l.url)}
                                  className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${l.url === c.pageHit ? "bg-primary text-primary-foreground" : "bg-accent text-accent-foreground hover:bg-primary/20"}`}
                                >
                                  {l.title}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="hidden h-11 shrink-0 items-center gap-5 border-t border-border px-5 text-xs text-muted-foreground sm:flex">
              <span>← → ↑ ↓ move</span><span>Enter open</span><span>Esc close</span>
              <span className="ml-auto">{isAdmin ? "Greyed modules are not in your plan" : "Only the modules you can use are shown"}</span>
            </div>
          </div>
        </div>
        <button type="button" className="sr-only" onClick={close}>Close</button>
      </DialogContent>
    </Dialog>
  );
};

export default AppLauncherModal;
