import React, { createContext, useContext, useState, useEffect, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { MODULE_FAMILIES } from "@/lib/moduleManifest";
import {
  Users,
  Briefcase,
  Package,
  Boxes,
  ShoppingCart,
  TrendingUp,
  CreditCard,
  Calculator,
  Bot,
  Activity,
  Target,
  Truck,
  Factory,
  PhoneCall,
  type LucideIcon,
} from "lucide-react";

export type ERPModuleKey =
  | "hrms"
  | "pms"
  | "products"
  | "inventory"
  | "purchasing"
  | "sales"
  | "crm"
  | "pos"
  | "accounting"
  | "manufacturing"
  | "fleet"
  | "voip"
  | "ai"
  | "system";

export interface ERPModuleInfo {
  key: ERPModuleKey;
  label: string;
  shortLabel: string;
  description: string;
  icon: LucideIcon;
  defaultRoute: string;
  color: string;
  badge?: string;
  bgLight: string;
  isCommon?: boolean;
}

export const ALL_ERP_MODULES: Record<ERPModuleKey, ERPModuleInfo> = {
  hrms: {
    key: "hrms",
    label: "Human Capital (HRMS)",
    shortLabel: "HRMS",
    description: "Employees, Attendance, Leave, Shifts & Payroll",
    icon: Users,
    defaultRoute: "/dashboard",
    color: "text-blue-600 dark:text-blue-400",
    bgLight: "bg-blue-500/10 dark:bg-blue-500/20",
  },
  pms: {
    key: "pms",
    label: "Projects & Tasks (PMS)",
    shortLabel: "PMS",
    description: "Sprints, Kanban Boards, Time Tracking & KPIs",
    icon: Briefcase,
    defaultRoute: "/pms/dashboard",
    color: "text-indigo-600 dark:text-indigo-400",
    bgLight: "bg-indigo-500/10 dark:bg-indigo-500/20",
  },
  products: {
    key: "products",
    label: "Products & Catalog",
    shortLabel: "Products",
    description: "Variants, Price Lists & Automated QR Codes",
    icon: Package,
    defaultRoute: "/products",
    color: "text-emerald-600 dark:text-emerald-400",
    bgLight: "bg-emerald-500/10 dark:bg-emerald-500/20",
  },
  inventory: {
    key: "inventory",
    label: "Inventory & Warehouses",
    shortLabel: "Inventory",
    description: "Multi-Location Stock, Batches & FIFO Valuation",
    icon: Boxes,
    defaultRoute: "/inventory",
    color: "text-amber-600 dark:text-amber-400",
    bgLight: "bg-amber-500/10 dark:bg-amber-500/20",
  },
  purchasing: {
    key: "purchasing",
    label: "Purchasing & Vendors",
    shortLabel: "Purchasing",
    description: "Vendor RFQs, Purchase Orders & 3-Way Match",
    icon: ShoppingCart,
    defaultRoute: "/purchasing",
    color: "text-purple-600 dark:text-purple-400",
    bgLight: "bg-purple-500/10 dark:bg-purple-500/20",
  },
  sales: {
    key: "sales",
    label: "Sales, CRM & Invoicing",
    shortLabel: "Sales",
    description: "Leads, Quotations, Sales Orders & Deliveries",
    icon: TrendingUp,
    defaultRoute: "/sales",
    color: "text-teal-600 dark:text-teal-400",
    bgLight: "bg-teal-500/10 dark:bg-teal-500/20",
  },
  crm: {
    key: "crm",
    label: "CRM",
    shortLabel: "CRM",
    description: "Leads, Pipeline Board, Activities & Forecast",
    icon: Target,
    defaultRoute: "/crm/opportunities",
    color: "text-orange-600 dark:text-orange-400",
    bgLight: "bg-orange-500/10 dark:bg-orange-500/20",
  },
  pos: {
    key: "pos",
    label: "Point of Sale (POS)",
    shortLabel: "POS",
    description: "Rapid QR/Barcode Checkout, Shifts & Z-Reports",
    icon: CreditCard,
    defaultRoute: "/pos",
    color: "text-rose-600 dark:text-rose-400",
    bgLight: "bg-rose-500/10 dark:bg-rose-500/20",
  },
  accounting: {
    key: "accounting",
    label: "Financials & Accounting",
    shortLabel: "Accounting",
    description: "Double-Entry General Ledger, AR/AP & Reports",
    icon: Calculator,
    defaultRoute: "/accounting",
    color: "text-cyan-600 dark:text-cyan-400",
    bgLight: "bg-cyan-500/10 dark:bg-cyan-500/20",
  },
  fleet: {
    key: "fleet",
    label: "Fleet Management",
    shortLabel: "Fleet",
    description: "Vehicles, Drivers, GPS Tracking & Maintenance",
    icon: Truck,
    defaultRoute: "/fleet",
    color: "text-lime-600 dark:text-lime-400",
    bgLight: "bg-lime-500/10 dark:bg-lime-500/20",
  },
  voip: {
    key: "voip",
    label: "VoIP & Contact Center",
    shortLabel: "VoIP",
    description: "SIP Trunks, WebRTC Softphone, Phone Companion, Queues & Analytics",
    icon: PhoneCall,
    defaultRoute: "/voip/calls",
    color: "text-indigo-600 dark:text-indigo-400",
    bgLight: "bg-indigo-500/10 dark:bg-indigo-500/20",
  },
  manufacturing: {
    key: "manufacturing",
    label: "Manufacturing (MRP)",
    shortLabel: "Manufacturing",
    description: "BoMs, Production Orders, Shop Floor & Quality",
    icon: Factory,
    defaultRoute: "/manufacturing",
    color: "text-orange-600 dark:text-orange-400",
    bgLight: "bg-orange-500/10 dark:bg-orange-500/20",
  },
  ai: {
    key: "ai",
    label: "AI Intelligence Suite",
    shortLabel: "AI Suite",
    description: "AI Document Engine, Help & Automated Actions",
    icon: Bot,
    defaultRoute: "/ai",
    color: "text-violet-600 dark:text-violet-400",
    bgLight: "bg-violet-500/10 dark:bg-violet-500/20",
    badge: "AI Powered",
  },
  system: {
    key: "system",
    label: "System Health & Logs",
    shortLabel: "System",
    description: "Microservice Status, Failed Queues & Diagnostics",
    icon: Activity,
    defaultRoute: "/system-logs",
    color: "text-slate-600 dark:text-slate-400",
    bgLight: "bg-slate-500/10 dark:bg-slate-500/20",
    isCommon: true,
  },
};

export interface ModuleContextType {
  activeModule: ERPModuleKey;
  setActiveModule: (moduleKey: ERPModuleKey) => void;
  isAppLauncherOpen: boolean;
  setIsAppLauncherOpen: (open: boolean) => void;
  isCommandPaletteOpen: boolean;
  setIsCommandPaletteOpen: (open: boolean) => void;
  isMobileSidebarOpen: boolean;
  setIsMobileSidebarOpen: (open: boolean) => void;
  subscribedModules: ERPModuleKey[];
  enabledModules: Record<ERPModuleKey, boolean>;
  isModuleEnabled: (moduleKey: ERPModuleKey | string) => boolean;
  isModuleSubscribed: (moduleKey: ERPModuleKey | string) => boolean;
  isAiFeatureEnabled: (feature: 'help' | 'actions' | 'documents' | 'full') => boolean;
  switchModule: (moduleKey: ERPModuleKey) => void;
}

const ModuleContext = createContext<ModuleContextType | undefined>(undefined);

/** Where the active module is kept for this browser tab, so a refresh stays in it. */
const ACTIVE_MODULE_KEY = "erp.activeModule";

/**
 * Pages that belong to several modules: invoices and customers to Accounting, Sales and POS; vendors
 * to Purchasing and Accounting. Such a page stays in the module the user came from, else opens in
 * the first of them the company has. Null for any other page (the caller keeps or falls back).
 */
export function sharedPageModule(path: string, current: ERPModuleKey, has: (m: ERPModuleKey) => boolean): ERPModuleKey | null {
  const p = path.toLowerCase();
  const owners: ERPModuleKey[] | null =
    p.startsWith("/invoicing") || p.startsWith("/customers") ? ["accounting", "sales", "pos"]
      : p.startsWith("/vendors") ? ["purchasing", "accounting"]
        // Products opened from Inventory, Manufacturing or Accounting stay in that module's menu.
        : p.startsWith("/products") ? ["products", "inventory", "manufacturing", "accounting"]
          : null;
  if (!owners) return null;
  if (owners.includes(current) && has(current)) return current;
  return owners.find(has) ?? null;
}

export const ModuleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  let authContext: any = null;
  try {
    authContext = useAuth();
  } catch {
    // Outside AuthProvider
  }
  const tenant = authContext?.tenant;

  // Active module state
  const [activeModule, setActiveModule] = useState<ERPModuleKey>(() => {
    try {
      return (sessionStorage.getItem(ACTIVE_MODULE_KEY) as ERPModuleKey | null) || "hrms";
    } catch {
      return "hrms";
    }
  });
  useEffect(() => {
    try { sessionStorage.setItem(ACTIVE_MODULE_KEY, activeModule); } catch { /* private mode */ }
  }, [activeModule]);
  const [isAppLauncherOpen, setIsAppLauncherOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const isAiFeatureEnabled = (feature: 'help' | 'actions' | 'documents' | 'full'): boolean => {
    const feats = tenant?.enabled_features?.map((f: string) => f.toLowerCase().trim()) || [];
    if (feats.includes('*') || feats.includes('ai') || feats.includes('ai.full')) {
      return true;
    }
    if (feature === 'help') {
      return feats.includes('ai.help') || feats.includes('ai.actions') || feats.includes('ai.documents');
    }
    if (feature === 'actions') {
      return feats.includes('ai.actions');
    }
    if (feature === 'documents') {
      return feats.includes('ai.documents');
    }
    if (feature === 'full') {
      return feats.includes('ai.full') || feats.includes('ai');
    }
    return false;
  };

  const isModuleSubscribed = (key: ERPModuleKey | string): boolean => {
    const k = String(key || "").toLowerCase().trim();
    if (!k) return false;

    // Core identity & infrastructure modules are always enabled
    const CORE_PLATFORM_MODULES = [
      "users",
      "accounts",
      "organization",
      "system",
      "notifications",
      "approvals",
      "auth",
      "settings",
      "presence",
      "announcements",
      "events",
      "calendar",
      "messaging",
      "chat",
      "esign",
      "signature",
      "developer_api",
      "import_export",
      "accesscontrol",
    ];
    if (CORE_PLATFORM_MODULES.includes(k)) {
      return true;
    }

    // A base module is on when any module built on it is (the module map, rule 30).
    if (MODULE_FAMILIES[k]?.some((m) => isModuleSubscribed(m))) return true;

    const feats = tenant?.enabled_features?.map((f: string) => f.toLowerCase().trim()) || [];

    // Master wildcard allows all features
    if (feats.includes("*")) {
      return true;
    }

    // AI sub-feature capability check
    if (k.startsWith("ai")) {
      if (k === "ai" || k === "ai.help") {
        return isAiFeatureEnabled("help");
      }
      if (k === "ai.actions") {
        return isAiFeatureEnabled("actions");
      }
      if (k === "ai.documents") {
        return isAiFeatureEnabled("documents");
      }
      if (k === "ai.full") {
        return isAiFeatureEnabled("full");
      }
    }

    // Direct match against tenant package subscription
    if (feats.includes(k)) {
      return true;
    }

    // HRMS parent bundle access
    if (k === "hrms" && feats.some((f: string) => ["hrms", "hr", "attendance", "leave", "payroll"].includes(f))) {
      return true;
    }
    if (k === "hr" && feats.some((f: string) => ["hrms", "hr"].includes(f))) {
      return true;
    }

    // Full HRMS or HR bundle unlocks standard HR workflows
    if (feats.some((f: string) => ["hrms", "hr"].includes(f)) && ["attendance", "leave", "scheduling", "recruitment", "messaging"].includes(k)) {
      return true;
    }

    // Attendance module inherently unlocks shifts, roster, and scheduling
    if (["scheduling", "roster", "shifts"].includes(k) && feats.some((f: string) => ["attendance", "hrms", "hr"].includes(f))) {
      return true;
    }

    return false;
  };

  const isModuleEnabled = isModuleSubscribed;

  // Subscribed modules for current tenant dynamically derived from tenant settings/package
  const subscribedModules = useMemo<ERPModuleKey[]>(() => {
    // If no features configured yet, enable all modules for dev/admin onboarding
    if (!tenant || !tenant.enabled_features || tenant.enabled_features.length === 0) {
      return [
        "hrms",
        "pms",
        "products",
        "inventory",
        "purchasing",
        "sales",
        "crm",
        "pos",
        "accounting",
        "fleet",
        "voip",
        "ai",
        "system",
      ];
    }

    const feats = tenant.enabled_features.map((f: string) => f.toLowerCase().trim());
    const result: ERPModuleKey[] = [];

    if (feats.some((f: string) => f === "hr" || f === "hrms" || f === "*")) result.push("hrms");
    if (feats.some((f: string) => f === "pms" || f === "*")) result.push("pms");
    if (feats.includes("*") || isModuleSubscribed("products")) result.push("products");
    if (feats.some((f: string) => f === "inventory" || f === "*")) result.push("inventory");
    if (feats.some((f: string) => f === "purchasing" || f === "*")) result.push("purchasing");
    if (feats.some((f: string) => f === "sales" || f === "*")) result.push("sales");
    if (feats.some((f: string) => f === "crm" || f === "*")) result.push("crm");
    if (feats.some((f: string) => f === "pos" || f === "*")) result.push("pos");
    if (feats.some((f: string) => f === "accounting" || f === "*")) result.push("accounting");
    if (feats.some((f: string) => f === "manufacturing" || f === "*")) result.push("manufacturing");
    if (feats.some((f: string) => f === "fleet" || f === "*")) result.push("fleet");
    if (feats.some((f: string) => f === "voip" || f === "*")) result.push("voip");
    if (feats.some((f: string) => f.startsWith("ai") || f === "*")) result.push("ai");
    result.push("system"); // System logs always accessible

    return result.length > 0
      ? result
      : ["hrms", "system"];
  }, [tenant]);

  const enabledModules = useMemo(
    () => ({
      hrms: isModuleSubscribed("hrms"),
      pms: isModuleSubscribed("pms"),
      products: isModuleSubscribed("products"),
      inventory: isModuleSubscribed("inventory"),
      purchasing: isModuleSubscribed("purchasing"),
      sales: isModuleSubscribed("sales"),
      crm: isModuleSubscribed("crm"),
      pos: isModuleSubscribed("pos"),
      accounting: isModuleSubscribed("accounting"),
      manufacturing: isModuleSubscribed("manufacturing"),
      fleet: isModuleSubscribed("fleet"),
      voip: isModuleSubscribed("voip"),
      ai: isModuleSubscribed("ai"),
      system: true,
    } as Record<ERPModuleKey, boolean>),
    [tenant?.enabled_features],
  );

  // Synchronize active module based on current URL path
  useEffect(() => {
    const path = location.pathname.toLowerCase();
    const shared = sharedPageModule(path, activeModule, isModuleSubscribed);

    if (shared) {
      if (shared !== activeModule) setActiveModule(shared);
    } else if (path.startsWith("/pms")) {
      setActiveModule("pms");
    } else if (path.startsWith("/products")) {
      setActiveModule("products");
    } else if (path.startsWith("/inventory")) {
      setActiveModule("inventory");
    } else if (path.startsWith("/purchasing")) {
      setActiveModule("purchasing");
    } else if (path.startsWith("/sales")) {
      setActiveModule("sales");
    } else if (path.startsWith("/crm")) {
      setActiveModule("crm");
    } else if (path.startsWith("/pos")) {
      setActiveModule("pos");
    } else if (path.startsWith("/accounting")) {
      setActiveModule("accounting");
    } else if (path.startsWith("/manufacturing")) {
      setActiveModule("manufacturing");
    } else if (path.startsWith("/fleet")) {
      setActiveModule("fleet");
    } else if (path.startsWith("/voip")) {
      setActiveModule("voip");
    } else if (path.startsWith("/ai")) {
      setActiveModule("ai");
    } else if (path.startsWith("/hr") || path.startsWith("/attendance") || path.startsWith("/leave") || path.startsWith("/payroll") || path.startsWith("/devices") || path.startsWith("/recruitment")) {
      setActiveModule("hrms");
    } else if (path.startsWith("/system") || path.startsWith("/system-logs") || path.startsWith("/audit-logs")) {
      setActiveModule("system");
    } else {
      // Common platform pages: retain active module if subscribed; otherwise fallback to first subscribed operational module
      if (!isModuleSubscribed(activeModule)) {
        const fallback = subscribedModules.find((m) => m !== "system") || subscribedModules[0] || "hrms";
        setActiveModule(fallback);
      }
    }
  }, [location.pathname, subscribedModules, activeModule]);

  // Ensure active module is always a subscribed module on mount/tenant update
  useEffect(() => {
    if (subscribedModules.length > 0 && !isModuleSubscribed(activeModule)) {
      const fallback = subscribedModules.find((m) => m !== "system") || subscribedModules[0];
      if (fallback) {
        setActiveModule(fallback);
      }
    }
  }, [subscribedModules, activeModule]);

  // Keyboard shortcut Ctrl/Cmd + K for Global Command Palette
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const switchModule = (key: ERPModuleKey) => {
    setActiveModule(key);
    setIsAppLauncherOpen(false);
    const targetModule = ALL_ERP_MODULES[key];
    if (targetModule) {
      navigate(targetModule.defaultRoute);
    }
  };

  return (
    <ModuleContext.Provider
      value={{
        activeModule,
        setActiveModule,
        isAppLauncherOpen,
        setIsAppLauncherOpen,
        isCommandPaletteOpen,
        setIsCommandPaletteOpen,
        isMobileSidebarOpen,
        setIsMobileSidebarOpen,
        subscribedModules,
        enabledModules,
        isModuleEnabled,
        isModuleSubscribed,
        isAiFeatureEnabled,
        switchModule,
      }}
    >
      {children}
    </ModuleContext.Provider>
  );
};

export const useERPModules = (): ModuleContextType => {
  const context = useContext(ModuleContext);
  if (!context) {
    throw new Error("useERPModules must be used within a ModuleProvider");
  }
  return context;
};

export const useModules = useERPModules;
