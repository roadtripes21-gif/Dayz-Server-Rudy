// Pure logic for the Economy screen (S-04): rows, groups, Tier and Usage filters. Every name comes from the data the
// service read from the server's own files (D-016); nothing here knows any mod, item, category or map.
import { OWN_PLACE } from '@studio/core/src/loot/files';
import type { NameWarning, TypesData } from '../api';

export const NONE = 'none';
export const UNDEFINED = 'undef';
export const ALL = 'all';
export const NO_CATEGORY_LABEL = 'No category';
export const UNDEFINED_LABEL = 'Not defined in cfglimitsdefinition';

export interface NameRef {
  key: string;
  label: string;
  group: boolean;
  /** Warning only, never an error. `case` = differs from a defined name only by case. */
  warn?: { kind: 'undefined' | 'case'; caseOf?: string; message: string };
}
export interface EcoRow {
  /** Position in the file: the only unique key (the same name can appear twice, and then it is locked). */
  id: number;
  name: string;
  nominal: number | null;
  min: number | null;
  editable: boolean;
  locked: string | null;
  lockedReason: string | null;
  category: string | null;
  groupKey: string;
  /** Label of the section the row sits in (the real category name, or "No category"). */
  sectionLabel: string;
  rank: number;
  tiers: NameRef[];
  usages: NameRef[];
  notes: string[];
  stock: TypesData['entries'][number]['stock'];
  own: TypesData['entries'][number]['own'];
}

const GROUP_SUFFIX = ' (group)';

export function buildRows(data: TypesData): EcoRow[] {
  const defined = data.limits?.ok ? data.limits.categories ?? [] : null;
  const warnFor = new Map<string, NameWarning>();
  for (const w of data.nameWarnings) if (w.kind === 'tier' || w.kind === 'usage') warnFor.set(`${w.entry}\u0000${w.kind}\u0000${w.name}`, w);
  const seen: string[] = [];
  const ref = (entry: string, kind: 'tier' | 'usage', name: string, group: boolean): NameRef => {
    const w = warnFor.get(`${entry}\u0000${kind}\u0000${name}`);
    return {
      key: group ? `group:${name}` : name, label: group ? name + GROUP_SUFFIX : name, group,
      ...(w ? { warn: { kind: w.caseOf ? 'case' as const : 'undefined' as const, ...(w.caseOf ? { caseOf: w.caseOf } : {}), message: w.message } } : {}),
    };
  };
  return data.entries.map((e, id) => {
    let groupKey: string; let sectionLabel: string; let rank: number;
    if (e.category === null) { groupKey = NONE; sectionLabel = NO_CATEGORY_LABEL; rank = 3000; }
    else if (defined && !defined.includes(e.category)) { groupKey = UNDEFINED; sectionLabel = e.category; rank = 2000; }
    else {
      groupKey = `c:${e.category}`; sectionLabel = e.category;
      if (defined) rank = defined.indexOf(e.category);
      else { if (!seen.includes(e.category)) seen.push(e.category); rank = seen.indexOf(e.category); }
    }
    const notes: string[] = [];
    if (e.blankCategory) notes.push('The category name in the file is empty, so it counts as no category.');
    if (e.extraCategories.length) notes.push(`More than one category in the file; only the first is shown (also: ${e.extraCategories.join(', ')}).`);
    return {
      id, name: e.name, nominal: e.nominal, min: e.min, editable: !e.locked && e.nominal !== null && e.min !== null,
      locked: e.locked, lockedReason: e.lockedReason, category: e.category, groupKey, sectionLabel, rank,
      tiers: [...e.tiers.map((t) => ref(e.name, 'tier', t, false)), ...e.userTiers.map((t) => ref(e.name, 'tier', t, true))],
      usages: [...e.usages.map((t) => ref(e.name, 'usage', t, false)), ...e.userUsages.map((t) => ref(e.name, 'usage', t, true))],
      notes, stock: e.stock, own: e.own,
    };
  });
}

export interface Group { key: string; label: string; kind: 'defined' | 'none' | 'undefined'; count: number; warning?: string }

export function buildGroups(rows: EcoRow[]): Group[] {
  const count = (k: string) => rows.filter((r) => r.groupKey === k).length;
  const out: Group[] = [];
  const cats = [...new Map(rows.filter((r) => r.groupKey.startsWith('c:')).map((r) => [r.rank, r.category!])).entries()].sort((a, b) => a[0] - b[0]);
  for (const [, c] of cats) out.push({ key: `c:${c}`, label: c, kind: 'defined', count: count(`c:${c}`) });
  const none = count(NONE);
  if (none) out.push({ key: NONE, label: NO_CATEGORY_LABEL, kind: 'none', count: none, warning: 'These items have no category in the file (or an empty category name). The Sorting screen can give them one. For an item without stock, or with an unusual entry, it leaves the file as it is.' });
  const undef = count(UNDEFINED);
  if (undef) {
    const names = [...new Set(rows.filter((r) => r.groupKey === UNDEFINED).map((r) => r.category!))].sort();
    out.push({ key: UNDEFINED, label: UNDEFINED_LABEL, kind: 'undefined', count: undef, warning: `These categories are used in the types file but are not defined in cfglimitsdefinition.xml: ${names.join(', ')}.` });
  }
  return out;
}

export interface Chip { key: string; label: string; warn?: string }
export function buildFilters(rows: EcoRow[], data: TypesData): { tiers: Chip[]; usages: Chip[] } {
  const lim = data.limits?.ok ? data.limits : null;
  const mk = (kind: 'tiers' | 'usages', definedNames: string[], userNames: string[], noneLabel: string): Chip[] => {
    const chips: Chip[] = definedNames.map((n) => ({ key: n, label: n }));
    const have = new Set(chips.map((c) => c.key));
    const found = new Map<string, NameRef>();
    for (const r of rows) for (const t of r[kind]) if (!found.has(t.key)) found.set(t.key, t);
    for (const [k, t] of found) {
      if (!t.group || have.has(k)) continue;
      if (userNames.includes(t.label.slice(0, -GROUP_SUFFIX.length)) || !lim) { chips.push({ key: k, label: t.label }); have.add(k); }
    }
    for (const [k, t] of [...found].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      if (have.has(k)) continue;
      chips.push({ key: k, label: t.label, warn: t.warn?.message ?? (lim ? 'Not defined in cfglimitsdefinition.xml (warning only).' : undefined) });
      have.add(k);
    }
    chips.push({ key: NONE, label: noneLabel });
    return chips;
  };
  return {
    tiers: mk('tiers', lim?.tiers ?? [], lim?.userTiers ?? [], 'No tier'),
    usages: mk('usages', lim?.usages ?? [], lim?.userUsages ?? [], 'No usage'),
  };
}

export interface Selection { group: string; tier: string; usage: string; query?: string }
const has = (list: NameRef[], key: string) => (key === 'All' ? true : key === NONE ? list.length === 0 : list.some((t) => t.key === key));
/** Plain-text, case-insensitive "contains" on the item name. A blank query matches everything. Never a pattern. */
export const matchesQuery = (r: EcoRow, query: string | undefined): boolean => {
  const q = (query ?? '').trim().toLowerCase();
  return q === '' || r.name.toLowerCase().includes(q);
};
/** `pinned` = ids of rows with unsent edits: they stay on screen whatever the search or the Group, Tier and Usage chips say (step 7c). */
export const applyFilters = (rows: EcoRow[], s: Selection, pinned?: Set<number>): EcoRow[] =>
  rows.filter((r) => !!pinned?.has(r.id) || passes(r, s));
const passes = (r: EcoRow, s: Selection): boolean => (s.group === ALL || r.groupKey === s.group) && has(r.tiers, s.tier) && has(r.usages, s.usage) && matchesQuery(r, s.query);
/** How many rows are on screen only because they have unsent edits (they would be hidden by the search or a chip otherwise). */
export const keptOnlyByEdit = (rows: EcoRow[], s: Selection, pinned: Set<number>): number => rows.filter((r) => pinned.has(r.id) && !passes(r, s)).length;

/** It lies in a mod's folder: then it is only an example, also when it has the name of the map's own. */
export const ofMod = (path: string): boolean => /(^|\/)mods\//i.test(path);
/** The vanilla types file is the one in a db folder (the mission folder layout); every other types file belongs to a mod. */
export const isVanillaFile = (path: string): boolean => /(^|\/)db\/types\.xml$/.test(path);
/** The loot file Studio itself made in the mission folder, for items that had no entry anywhere. */
export const isStudioFile = (path: string): boolean => path.endsWith(`/${OWN_PLACE.folder}/${OWN_PLACE.file}`);

export interface Section { label: string; rows: EcoRow[] }
export function sectionsOf(rows: EcoRow[]): Section[] {
  const map = new Map<string, { rank: number; rows: EcoRow[] }>();
  for (const r of rows) {
    const s = map.get(r.sectionLabel) ?? map.set(r.sectionLabel, { rank: r.rank, rows: [] }).get(r.sectionLabel)!;
    s.rows.push(r);
  }
  return [...map].sort((a, b) => a[1].rank - b[1].rank || (a[0] < b[0] ? -1 : 1)).map(([label, v]) => ({ label, rows: v.rows }));
}

/** Interim limit from the owner (R-039, step 7c): nominal and min are whole numbers 0 to 999, up to 3 digits. */
export const COUNT_MAX = 999;
export const COUNT_TEXT = `Use a whole number from 0 to ${COUNT_MAX} in both boxes.`;
/** A whole number 0 to 999 (up to 3 digits), or null. */
export function parseWhole(text: string): number | null {
  const t = text.trim();
  return /^\d{1,3}$/.test(t) ? Number(t) : null;
}

export interface WarningLine { key: string; kind: 'category' | 'usage' | 'tier'; name: string; items: number; text: string }
/** One line per undefined name (not one per item): how many items use it, and whether it only differs by case. */
export function warningSummary(data: TypesData): WarningLine[] {
  const by = new Map<string, { w: NameWarning; entries: Set<string> }>();
  for (const w of data.nameWarnings) {
    if (w.kind !== 'category' && w.kind !== 'usage' && w.kind !== 'tier') continue;
    if (w.kind === 'category' && w.name === '') continue; // an empty name is shown on the item itself
    const k = `${w.kind}\u0000${w.name}`;
    (by.get(k) ?? by.set(k, { w, entries: new Set() }).get(k)!).entries.add(w.entry);
  }
  return [...by].map(([key, { w, entries }]) => {
    const n = entries.size;
    const what = w.kind === 'category' ? 'category' : w.kind;
    const why = w.caseOf ? `differs from "${w.caseOf}" only by case` : 'not defined in cfglimitsdefinition.xml';
    return { key, kind: w.kind as WarningLine['kind'], name: w.name, items: n, text: `${what} "${w.name}": used by ${n} item${n === 1 ? '' : 's'}, ${why}.` };
  }).sort((a, b) => (a.kind === b.kind ? (a.name < b.name ? -1 : 1) : a.kind < b.kind ? -1 : 1));
}
