import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ALL_ERP_MODULES, useERPModules, type ERPModuleKey } from "@/context/ModuleContext";
import { Check, Sparkles, Search, Clock, Lock } from "lucide-react";
import { ModuleIcon } from "@/components/shared/ModuleIcon";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/context/AuthContext";
import { MODULE_NAV_CONFIGS } from "@/components/navigation/ContextualModuleDock";

const RECENT_KEY = "humanitas_recent_modules";
const MAX_RECENT = 4;

interface CatalogEntry {
  key: ERPModuleKey;
  category: string;
  comingSoon?: boolean;
}

const MODULE_CATALOG: CatalogEntry[] = [
  { key: "hrms", category: "People" },
  { key: "pms", category: "People" },
  { key: "products", category: "Commercial" },
  { key: "inventory", category: "Logistics" },
  { key: "purchasing", category: "Commercial" },
  { key: "sales", category: "Commercial" },
  { key: "crm", category: "Commercial" },
  { key: "pos", category: "Commercial" },
  { key: "accounting", category: "Finance" },
  { key: "fleet", category: "Logistics" },
  { key: "ai", category: "Platform" },
  { key: "system", category: "Platform" },
];

const CATEGORY_ORDER = ["People", "Commercial", "Finance", "Logistics", "Platform"];

function getRecent(): ERPModuleKey[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function pushRecent(key: ERPModuleKey) {
  try {
    const list = getRecent().filter((k) => k !== key);
    list.unshift(key);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
  } catch {
    // localStorage not available
  }
}

export const AppLauncherModal: React.FC = () => {
  const {
    isAppLauncherOpen,
    setIsAppLauncherOpen,
    activeModule,
    switchModule,
    isModuleSubscribed,
  } = useERPModules();
  const { hasPermission } = useAuth();
  const isAdmin = hasPermission?.("manage_settings") || hasPermission?.("view_roles");

  const [search, setSearch] = useState("");
  const [focusIndex, setFocusIndex] = useState(-1);
  const searchRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const tileRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  const recentKeys = useMemo(() => getRecent(), [isAppLauncherOpen]);

  const visibleEntries = useMemo(() => {
    const q = search.toLowerCase().trim();
    return MODULE_CATALOG.filter((entry) => {
      const mod = ALL_ERP_MODULES[entry.key];
      if (!mod) return false;
      const subscribed = isModuleSubscribed(entry.key);
      if (!subscribed && !isAdmin && !entry.comingSoon) return false;
      if (!q) return true;
      if (mod.label.toLowerCase().includes(q)) return true;
      if (mod.shortLabel.toLowerCase().includes(q)) return true;
      if (mod.description.toLowerCase().includes(q)) return true;
      if (entry.category.toLowerCase().includes(q)) return true;
      const navConfig = MODULE_NAV_CONFIGS[entry.key];
      if (navConfig) {
        for (const section of navConfig) {
          for (const item of section.items) {
            if (item.title.toLowerCase().includes(q)) return true;
          }
        }
      }
      return false;
    });
  }, [search, isModuleSubscribed, isAdmin]);

  const flatTiles = useMemo(() => {
    const grouped = new Map<string, CatalogEntry[]>();
    for (const entry of visibleEntries) {
      const list = grouped.get(entry.category) || [];
      list.push(entry);
      grouped.set(entry.category, list);
    }
    const tiles: CatalogEntry[] = [];
    for (const cat of CATEGORY_ORDER) {
      const entries = grouped.get(cat);
      if (entries) tiles.push(...entries);
    }
    return tiles;
  }, [visibleEntries]);

  useEffect(() => {
    if (isAppLauncherOpen) {
      setSearch("");
      setFocusIndex(-1);
      requestAnimationFrame(() => searchRef.current?.focus());
    }
  }, [isAppLauncherOpen]);

  const handleSwitch = useCallback(
    (key: ERPModuleKey) => {
      pushRecent(key);
      switchModule(key);
    },
    [switchModule]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const cols = window.innerWidth >= 640 ? 4 : 3;
      const len = flatTiles.length;
      if (!len) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setFocusIndex((i) => (i + cols >= len ? i % cols : i < 0 ? 0 : i + cols));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setFocusIndex((i) => (i - cols < 0 ? (i < 0 ? len - 1 : i) : i - cols));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setFocusIndex((i) => (i + 1 >= len ? 0 : i + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setFocusIndex((i) => (i <= 0 ? len - 1 : i - 1));
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (focusIndex >= 0 && focusIndex < len) {
          const entry = flatTiles[focusIndex];
          if (!entry.comingSoon && isModuleSubscribed(entry.key)) {
            handleSwitch(entry.key);
          }
        } else if (len > 0) {
          const first = flatTiles[0];
          if (!first.comingSoon && isModuleSubscribed(first.key)) {
            handleSwitch(first.key);
          }
        }
      }
    },
    [flatTiles, focusIndex, handleSwitch, isModuleSubscribed]
  );

  useEffect(() => {
    if (focusIndex >= 0) {
      tileRefs.current.get(focusIndex)?.focus();
    }
  }, [focusIndex]);

  const recentModules = recentKeys
    .map((k) => ALL_ERP_MODULES[k])
    .filter((m) => m && isModuleSubscribed(m.key));

  const grouped = useMemo(() => {
    const map = new Map<string, CatalogEntry[]>();
    for (const entry of visibleEntries) {
      const list = map.get(entry.category) || [];
      list.push(entry);
      map.set(entry.category, list);
    }
    return CATEGORY_ORDER.filter((c) => map.has(c)).map((c) => ({
      category: c,
      entries: map.get(c)!,
    }));
  }, [visibleEntries]);

  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  let tileIndex = 0;

  return (
    <Dialog open={isAppLauncherOpen} onOpenChange={setIsAppLauncherOpen}>
      <DialogContent
        className="w-[95vw] sm:max-w-3xl lg:max-w-4xl bg-card border-border shadow-2xl p-0 gap-0 overflow-hidden"
        onKeyDown={handleKeyDown}
      >
        {/* Search header */}
        <div className="px-4 pt-4 pb-3 border-b border-border/60">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <input
              ref={searchRef}
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setFocusIndex(-1);
              }}
              placeholder="Search modules, pages, features..."
              className="w-full pl-9 pr-4 py-2 rounded-xl border border-border bg-surface-1 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary/50 transition-colors"
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground text-xs"
                aria-label="Clear search"
              >
                Esc
              </button>
            )}
          </div>
        </div>

        <div className="px-4 pb-4 max-h-[70vh] overflow-y-auto" ref={gridRef}>
          {/* Recently used */}
          {!search && recentModules.length > 0 && (
            <div className="pt-3 pb-2">
              <div className="flex items-center gap-1.5 mb-2">
                <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Recently Used
                </span>
              </div>
              <div className="flex gap-3">
                {recentModules.map((mod) => (
                  <button
                    key={mod.key}
                    onClick={() => handleSwitch(mod.key)}
                    className={`flex flex-col items-center gap-1.5 p-2 rounded-xl transition-all ${
                      reducedMotion ? "" : "duration-150"
                    } hover:bg-surface-1 cursor-pointer group min-w-[72px]`}
                  >
                    <div className="relative">
                      <ModuleIcon
                        moduleKey={mod.key}
                        size={48}
                        alt={mod.label}
                        fallbackIcon={mod.icon}
                      />
                      {activeModule === mod.key && (
                        <div className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground ring-2 ring-card">
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </div>
                      )}
                    </div>
                    <span className="text-[11px] font-medium text-muted-foreground group-hover:text-foreground truncate max-w-[80px]">
                      {mod.shortLabel}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Grouped module grid */}
          {grouped.map(({ category, entries }) => (
            <div key={category} className="pt-3">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                {category}
              </span>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mt-2">
                {entries.map((entry) => {
                  const mod = ALL_ERP_MODULES[entry.key];
                  const isActive = activeModule === entry.key;
                  const subscribed = isModuleSubscribed(entry.key);
                  const comingSoon = !!entry.comingSoon;
                  const disabled = comingSoon || (!subscribed && !isAdmin);
                  const thisIndex = tileIndex++;

                  return (
                    <button
                      key={entry.key}
                      ref={(el) => {
                        if (el) tileRefs.current.set(thisIndex, el);
                        else tileRefs.current.delete(thisIndex);
                      }}
                      onClick={() => {
                        if (!disabled && subscribed) handleSwitch(entry.key);
                      }}
                      disabled={disabled}
                      tabIndex={focusIndex === thisIndex ? 0 : -1}
                      className={`group relative flex flex-col items-center gap-2 p-3 rounded-xl border transition-all ${
                        reducedMotion ? "" : "duration-150"
                      } focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                        isActive
                          ? "border-primary ring-2 ring-primary/20 bg-primary/5"
                          : disabled
                            ? "border-border/40 opacity-50 cursor-not-allowed"
                            : !subscribed
                              ? "border-border/40 opacity-60 hover:opacity-80 cursor-pointer"
                              : "border-border/60 hover:border-border hover:bg-surface-1 hover:shadow-sm cursor-pointer"
                      }`}
                      title={
                        comingSoon
                          ? `${mod.label} — Coming Soon`
                          : !subscribed
                            ? `${mod.label} — Not in your plan`
                            : mod.description
                      }
                    >
                      <div className={`relative ${reducedMotion ? "" : "transition-transform group-hover:scale-105"}`}>
                        <ModuleIcon
                          moduleKey={entry.key}
                          size={72}
                          alt={mod.label}
                          fallbackIcon={mod.icon}
                          className={disabled ? "grayscale" : ""}
                        />
                        {isActive && (
                          <div className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground ring-2 ring-card">
                            <Check className="h-3 w-3 stroke-[3]" />
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col items-center gap-0.5 min-w-0 w-full">
                        <span className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors truncate max-w-full text-center">
                          {mod.shortLabel}
                        </span>
                        {mod.badge && (
                          <Badge variant="info-surface" className="text-[9px] px-1.5 py-0 h-4">
                            <Sparkles className="h-2.5 w-2.5 mr-0.5" />
                            {mod.badge}
                          </Badge>
                        )}
                        {comingSoon && (
                          <Badge variant="secondary" className="text-[9px] px-1.5 py-0 h-4">
                            Coming Soon
                          </Badge>
                        )}
                        {!subscribed && !comingSoon && isAdmin && (
                          <span className="flex items-center gap-0.5 text-[9px] text-muted-foreground">
                            <Lock className="h-2.5 w-2.5" />
                            Not in plan
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {/* No results */}
          {grouped.length === 0 && search && (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
              <Search className="h-8 w-8 mb-2 opacity-40" />
              <p className="text-sm">No modules match "{search}"</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
