import { beforeEach, describe, expect, it } from "vitest";
import { EMPTY_PREFS, isColumnVisible, loadTablePrefs, saveTablePrefs, setColumnWidth, tablePrefsCss, tablePrefsKey, toggleColumn } from "./tablePrefs";

const cols = [
  { label: "Name", defaultHidden: false },
  { label: "Email", defaultHidden: true },
  { label: "Status", defaultHidden: false },
];

describe("table preferences", () => {
  beforeEach(() => window.localStorage.clear());

  it("hides and shows columns, extra ones only when added", () => {
    expect(cols.map((c) => isColumnVisible(c, EMPTY_PREFS))).toEqual([true, false, true]);
    let p = toggleColumn(cols[1], EMPTY_PREFS, true);
    p = toggleColumn(cols[2], p, false);
    expect(cols.map((c) => isColumnVisible(c, p))).toEqual([true, true, false]);
    p = toggleColumn(cols[2], p, true);
    expect(p.hidden).toEqual([]);
  });

  it("keeps widths (never below the minimum) and clears them", () => {
    let p = setColumnWidth(EMPTY_PREFS, "Name", 10);
    expect(p.widths.Name).toBe(48);
    p = setColumnWidth(p, "Name", 220.4);
    expect(p.widths.Name).toBe(220);
    expect(setColumnWidth(p, "Name", null).widths).toEqual({});
  });

  it("writes CSS for hidden columns and fixed widths, leaving full-width cells alone", () => {
    const css = tablePrefsCss("t1", cols, { widths: { Status: 120 }, hidden: [], shown: [] });
    expect(css).toContain('[data-table-id="t1"] > table > * > tr > :nth-child(2):not([colspan]){display:none}');
    expect(css).toContain(":nth-child(3):not([colspan]){width:120px;min-width:120px;max-width:120px");
  });

  it("is saved per page and columns, and survives a reload", () => {
    const key = tablePrefsKey("/attendance/view", cols);
    expect(key).toBe("table-prefs:v1:/attendance/view|Name|Email|Status");
    expect(tablePrefsKey("/x", cols, "summary")).toBe("table-prefs:v1:summary");
    saveTablePrefs(key, { widths: { Name: 200 }, hidden: ["Status"], shown: [] });
    expect(loadTablePrefs(key)).toEqual({ widths: { Name: 200 }, hidden: ["Status"], shown: [] });
    saveTablePrefs(key, EMPTY_PREFS);
    expect(window.localStorage.getItem(key)).toBeNull();
    window.localStorage.setItem(key, "{broken");
    expect(loadTablePrefs(key)).toEqual(EMPTY_PREFS);
  });
});
