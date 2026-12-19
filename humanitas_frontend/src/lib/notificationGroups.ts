/**
 * Groups of Notification preferences: the fixed HR groups first, then the module groups the server
 * sends with each category (Fleet, Purchasing, Sales, Invoicing, Inventory, CRM...), in server order.
 */
export interface PreferenceLike {
  category: string;
  label?: string;
  description?: string;
  group?: string;
}

export interface PreferenceGroup {
  name: string;
  categories: string[];
}

export function buildPreferenceGroups(
  preferences: PreferenceLike[],
  fixedGroups: Record<string, string[]>,
  canSee: (category: string) => boolean,
): PreferenceGroup[] {
  const placed = new Set<string>();
  const out: PreferenceGroup[] = [];
  for (const [name, categories] of Object.entries(fixedGroups)) {
    for (const c of categories) placed.add(c);
    const visible = categories.filter(canSee);
    if (visible.length) out.push({ name, categories: visible });
  }
  const extra = new Map<string, string[]>();
  for (const p of preferences) {
    if (placed.has(p.category) || !canSee(p.category)) continue;
    const name = p.group?.trim() || 'Other';
    const list = extra.get(name) ?? [];
    if (!list.includes(p.category)) list.push(p.category);
    extra.set(name, list);
  }
  for (const [name, categories] of extra) {
    const existing = out.find((g) => g.name === name);
    if (existing) existing.categories.push(...categories);
    else out.push({ name, categories });
  }
  return out;
}

/** Server label first (module categories), then the app's own label, then the key made readable. */
export function preferenceLabel(category: string, pref: PreferenceLike | undefined, labels: Record<string, string>): string {
  if (pref?.label) return pref.label;
  if (labels[category]) return labels[category];
  const s = category.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function preferenceDescription(category: string, pref: PreferenceLike | undefined, descriptions: Record<string, string>): string {
  return pref?.description || descriptions[category] || '';
}
