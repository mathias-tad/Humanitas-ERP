import { useSyncExternalStore, type ComponentType } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useERPModules, type ModuleContextType } from '@/context/ModuleContext';

/**
 * Module slots (AGENTS.md rule 30): places in a base module's screens where the modules built on
 * it add their part, so the base module never imports them. Inventory adds a Stock tab to the
 * product form; Sales could add a Sales tab the same way:
 *
 *   registerSlot('product.tabs', { id: 'stock', module: 'inventory', permission: 'view_stock', label: 'Stock', Component: ProductStockTab });
 *   const tabs = useSlot('product.tabs');   // only the tenant's modules, only what the person may see
 */
export interface SlotProps {
  'product.tabs': { productId: string; isActive: boolean; isParent: boolean; productType: string };
  /** Panels beside a sales order's lines (the Sales-Inventory bridge adds Delivery). */
  'sales.order.panels': { orderId: string; state: string };
  /** Stock availability popover on each sales order product line (Inventory plugs into Sales). */
  /** counted: the order is confirmed, so its delivery already takes this quantity out of the forecast. */
  'sales.order.line.stock': { productId: string | null; quantity: number; warehouseId?: string | null; productType?: string | null; counted?: boolean };
  /** Panels beside a purchase order's lines (the Purchasing-Inventory bridge adds Receipts). */
  'purchasing.order.panels': { orderId: string; state: string };
  /** Panels beside a vendor bill (the Purchasing-Invoicing bridge adds the 3-way match). */
  'invoicing.bill.panels': { billId: string; state: string; sourceModel: string | null };
  /** Buttons for the products selected on the Replenishment page (Purchasing adds "Create requests for quotation"). */
  'inventory.replenishment.actions': { needs: { product_id: string; quantity: number; warehouse_id?: string | null }[]; onDone?: () => void };
  /** Journal entry link on an invoice, credit note, vendor bill, or payment (Accounting plugs into Invoicing). */
  'invoicing.journal_entry': { sourceModel: string; sourceId: string; compact?: boolean };
  /** Click-to-call / telephony action button next to a phone number (VoIP plugs into Contacts/CRM/Sales/Invoicing). */
  'phone.actions': { phone: string; contactId?: string | null; sourceModel?: string; sourceId?: string; label?: string };
  /** Record-level call & meeting actions ("Start a call about this record", "Schedule meeting"). */
  'record.actions': { sourceModel: string; sourceId: string; label?: string; phone?: string | null; contactId?: string | null };
}

export interface SlotEntry<S extends keyof SlotProps> {
  id: string;
  /** The module that adds it; hidden when the tenant does not have that module. */
  module: string;
  /** A bridge between independent modules: every one of these must be on too (featureslist §28). */
  requires?: string[];
  /** Hidden without this permission. */
  permission?: string;
  label: string;
  /** Lower comes first. */
  order?: number;
  /** Shown only when this returns true for the slot's props (e.g. not on a product with variants). */
  when?: (props: SlotProps[S]) => boolean;
  Component: ComponentType<SlotProps[S]>;
}

const registry = new Map<keyof SlotProps, SlotEntry<any>[]>();
const listeners = new Set<() => void>();
let version = 0;

export function registerSlot<S extends keyof SlotProps>(slot: S, entry: SlotEntry<S>): void {
  const list = (registry.get(slot) ?? []).filter((e) => e.id !== entry.id);
  list.push(entry);
  list.sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
  registry.set(slot, list);
  version += 1;
  listeners.forEach((l) => l());
}

/** Every entry registered for a slot, before module and permission checks (tests, the module map). */
export function slotEntries<S extends keyof SlotProps>(slot: S): SlotEntry<S>[] {
  return (registry.get(slot) ?? []) as SlotEntry<S>[];
}

/** The entries of a slot this tenant and this person get. */
export function useSlot<S extends keyof SlotProps>(slot: S, props?: SlotProps[S]): SlotEntry<S>[] {
  useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => version);
  const { hasPermission } = useAuth();
  // Outside the module provider (isolated tests) nothing is added: a slot never breaks its screen.
  let modules: ModuleContextType | null = null;
  try {
    modules = useERPModules();
  } catch {
    modules = null;
  }
  return slotEntries(slot).filter((e) =>
    !!modules?.isModuleSubscribed(e.module) && (e.requires ?? []).every((m) => modules?.isModuleSubscribed(m)) && (!e.permission || hasPermission(e.permission)) && (!props || !e.when || e.when(props)));
}
