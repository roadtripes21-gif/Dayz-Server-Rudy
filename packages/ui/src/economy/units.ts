// Economy: which items share one percentage. That is a whole category, until the owner gives its subcategories different ones; then it is each subcategory. No state, no requests and nothing drawn in here.
// One unit is one proposal, so a category whose subcategories have one percentage stays one (docs/records/milestone-2/goal-3.md, G3-1).
import type { Subcategories, TypesData } from '../api';
import type { InProposals } from './states';
import { catKey, parsePercent, type Category } from './percent';

export const NOT_SORTED = 'Not sorted yet';
/** `group` null: the items that are in no subcategory. */
export const partKey = (category: string, group: string | null): string => `p:${category}\u0000${group ?? ''}`;
export const isPartKey = (key: string): boolean => key.startsWith('p:');

/** The subcategories of a category that have items in this file, in the order of the owner's list; what is in none of them comes last. Empty: it has no subcategories, so it has one percentage. */
export function partsOf(c: Category, subs: Subcategories | null): Category[] {
  if (c.category === null || !subs?.groups.some((g) => g.category === c.category)) return [];
  const category = c.category; const by = new Map<string | null, Category>();
  const list: { id: string | null; name: string }[] = [...subs.groups.filter((g) => g.category === category), { id: null, name: NOT_SORTED }];
  for (const g of list) by.set(g.id, { key: partKey(category, g.id), category, label: g.name, rows: [], locked: 0, total: 0, part: { id: g.id, of: c.key } });
  for (const r of c.rows) {
    const p = by.get(subs.of[r.name] ?? null) ?? by.get(null)!;
    p.rows.push(r); if (r.editable) p.total += r.nominal!; else p.locked++;
  }
  return [...by.values()].filter((p) => p.rows.length);
}

/** The percentages Studio remembers, by the key of the category or subcategory. */
export const rememberedPercents = (data: TypesData | null): Map<string, number> =>
  new Map([...(data?.remembered.percents ?? []).map((p) => [catKey(p.category), p.percent] as const), ...(data?.remembered.parts ?? []).map((p) => [partKey(p.category, p.group), p.percent] as const)]);

export interface Units {
  /** Every item of the file is in exactly one of these. Each has its own percentage, and makes its own proposal. */
  units: Category[];
  /** The percentage each has now, by key, also of every subcategory. Null: its subcategories have different ones. */
  was: Map<string, number | null>;
  /** The open percentage proposals that stand in the way of each: a category waits for those of its subcategories, and the other way round. */
  openGroups: InProposals['openGroups'];
}

/** `parts`: the subcategories by the key of their category. A category with percentages of its subcategories that Studio cannot put items to (they were not read) has none there: it is then one unit, with no percentage to show. */
export function unitsOf(categories: readonly Category[], parts: ReadonlyMap<string, Category[]>, percents: Record<string, string>, open: InProposals['openGroups'], data: TypesData | null): Units {
  const remembered = rememberedPercents(data); const own = new Set((data?.remembered.parts ?? []).map((p) => catKey(p.category)));
  const units: Category[] = []; const was: Units['was'] = new Map(); const openGroups: Units['openGroups'] = {};
  for (const c of categories) {
    const mine = parts.get(c.key) ?? []; const whole = remembered.get(c.key) ?? 100; const all = open[c.key] ?? [];
    for (const p of mine) { was.set(p.key, remembered.get(p.key) ?? whole); const ids = [...all, ...(open[p.key] ?? [])]; if (ids.length) openGroups[p.key] = ids; }
    const now = new Set(mine.map((p) => was.get(p.key)!));
    was.set(c.key, mine.length ? (now.size === 1 ? [...now][0]! : null) : own.has(c.key) ? null : whole);
    const ids = [...all, ...mine.flatMap((p) => open[p.key] ?? [])]; if (ids.length) openGroups[c.key] = ids;
    units.push(...(percents[c.key] === undefined && (now.size > 1 || mine.some((p) => percents[p.key] !== undefined || open[p.key]?.length)) ? mine : [c]));
  }
  return { units, was, openGroups };
}

/** A percentage typed for a category or a subcategory. One for the category takes the place of those of its subcategories; one for a subcategory leaves the others at what was typed for all of them. */
export function typePercent(cur: Record<string, string>, unit: Category, text: string, parts: ReadonlyMap<string, Category[]>): Record<string, string> {
  const whole = unit.part?.of ?? unit.key; const mine = parts.get(whole) ?? []; const next = { ...cur };
  if (!unit.part) { for (const p of mine) delete next[p.key]; }
  else if (whole in next) { const all = next[whole]!; delete next[whole]; if (parsePercent(all) !== null) for (const p of mine) next[p.key] = all; }
  next[unit.key] = text;
  return next;
}
