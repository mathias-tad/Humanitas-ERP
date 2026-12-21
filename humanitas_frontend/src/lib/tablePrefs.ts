/**
 * Per-user table preferences (column widths and which columns are shown), kept in the browser
 * so a list looks the same after a refresh. Columns are identified by their header label, so a
 * preference follows the column even when columns before it are hidden or added.
 */
export interface TablePrefs {
  /** Column widths in px set by dragging a header edge; a column without one sizes to its content. */
  widths: Record<string, number>;
  /** Columns the user hid. */
  hidden: string[];
  /** Columns hidden by default (addable) that the user chose to show. */
  shown: string[];
}

export interface TableColumn {
  label: string;
  /** Hidden until the user adds it from the column list. */
  defaultHidden: boolean;
}

export const EMPTY_PREFS: TablePrefs = { widths: {}, hidden: [], shown: [] };
export const MIN_COLUMN_WIDTH = 48;
const PREFIX = "table-prefs:v1:";

/** The storage key of a table: an explicit key, or the page path and its column labels. */
export function tablePrefsKey(path: string, columns: TableColumn[], explicit?: string): string {
  return PREFIX + (explicit ?? `${path}|${columns.map((c) => c.label).join("|")}`);
}

export function loadTablePrefs(key: string): TablePrefs {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return EMPTY_PREFS;
    const p = JSON.parse(raw);
    return {
      widths: p && typeof p.widths === "object" && p.widths ? p.widths : {},
      hidden: Array.isArray(p?.hidden) ? p.hidden : [],
      shown: Array.isArray(p?.shown) ? p.shown : [],
    };
  } catch {
    return EMPTY_PREFS;
  }
}

export function saveTablePrefs(key: string, prefs: TablePrefs): void {
  try {
    const empty = !Object.keys(prefs.widths).length && !prefs.hidden.length && !prefs.shown.length;
    if (empty) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(prefs));
  } catch {
    // Storage full or blocked: the preference lasts until the page is left.
  }
}

/** Whether a column is shown: its default, unless the user changed it. */
export function isColumnVisible(column: TableColumn, prefs: TablePrefs): boolean {
  if (prefs.hidden.includes(column.label)) return false;
  if (column.defaultHidden) return prefs.shown.includes(column.label);
  return true;
}

/** Shows or hides a column. */
export function toggleColumn(column: TableColumn, prefs: TablePrefs, visible: boolean): TablePrefs {
  const hidden = prefs.hidden.filter((l) => l !== column.label);
  const shown = prefs.shown.filter((l) => l !== column.label);
  if (column.defaultHidden) return { ...prefs, hidden, shown: visible ? [...shown, column.label] : shown };
  return { ...prefs, shown, hidden: visible ? hidden : [...hidden, column.label] };
}

/** Sets (or, with null, clears) a column's width. */
export function setColumnWidth(prefs: TablePrefs, label: string, width: number | null): TablePrefs {
  const widths = { ...prefs.widths };
  if (width == null) delete widths[label];
  else widths[label] = Math.max(MIN_COLUMN_WIDTH, Math.round(width));
  return { ...prefs, widths };
}

/**
 * The CSS that applies the preferences to one table (scoped by its data-table-id): hidden
 * columns, and fixed widths with the overflow cut off. Full-width cells (colspan) are left alone.
 */
export function tablePrefsCss(tableId: string, columns: TableColumn[], prefs: TablePrefs): string {
  const scope = `[data-table-id="${tableId}"] > table > * > tr > `;
  const rules: string[] = [];
  columns.forEach((column, i) => {
    const cell = `${scope}:nth-child(${i + 1}):not([colspan])`;
    if (!isColumnVisible(column, prefs)) {
      rules.push(`${cell}{display:none}`);
      return;
    }
    const w = prefs.widths[column.label];
    if (w) rules.push(`${cell}{width:${w}px;min-width:${w}px;max-width:${w}px;overflow:hidden;text-overflow:ellipsis}`);
  });
  return rules.join("\n");
}
