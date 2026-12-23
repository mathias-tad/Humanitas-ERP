/**
 * A Select option meaning "no filter". Radix Select refuses an item whose value is "" (it crashes the page:
 * "A <Select.Item /> must have a value prop that is not an empty string"), so the "All …" option uses this
 * value and the page keeps "" in its own state.
 */
export const ALL_OPTION = '__all__';

/** The Select's value for a filter kept as "" when nothing is chosen. */
export const toAllOption = (v: string | null | undefined): string => (v ? v : ALL_OPTION);

/** The filter value for what was picked: "" for the "All …" option. */
export const fromAllOption = (v: string): string => (v === ALL_OPTION ? '' : v);
