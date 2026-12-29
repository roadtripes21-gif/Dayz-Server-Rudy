// Pure logic for the Sorting screens: which rows are shown, what a tick stands for, and what is sent. Every name of a mod, item, category or tier comes from the service.
import type { Choice, Family, Group, LostFile, LostRow, NowRow, SortingData, Sure } from './api';
import { leastItems } from '../shell/notKnown';

export const count = (n: number): string => n.toLocaleString('en-GB');
export const items = (n: number): string => `${count(n)} item${n === 1 ? '' : 's'}`;
const sum = (rows: readonly NowRow[]): number => rows.reduce((n, r) => n + r.entries, 0);
export const sizeOf = (f: Family): number => sum(f.now);
export const namesOf = (f: Family): string[] => f.now.flatMap((r) => r.names);
export const sameTiers = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((t) => b.includes(t));
const sameChoice = (a: Choice, b: Choice): boolean => a.category === b.category && a.group === b.group && (a.tiers === null ? b.tiers === null : b.tiers !== null && sameTiers(a.tiers, b.tiers));

/** The rows of the first tab: what Claude suggests stands in place of what Studio was unsure of. */
export const withClaude = (data: SortingData): SortingData => ({ ...data, families: data.families.map((f) => { const c = data.claude?.[f.id]; if (!c) return f; const { id, claude, like, ...says } = c; return { ...f, ...says, how: 'ai', based: like, note: null, ai: { id, claude } }; }) });

/** What the owner did on the screen and has not sent yet. */
export interface Draft { ticked: ReadonlySet<string>; /** By family: what he chose himself, whether it would be ticked without that choice, and whether he chose it over a suggestion of Claude's. */ picks: Readonly<Record<string, Choice & { was: boolean; ai?: boolean }>> }
export const EMPTY: Draft = { ticked: new Set(), picks: {} };
export function choiceOf(f: Family, d: Draft): Choice { const { category, group, tiers } = d.picks[f.id] ?? f; return { category, group, tiers }; }
/** The owner chooses for a family: that ticks it, so that it is never forgotten. The same as Studio said is no choice of his own, and the tick is then as he left it himself. */
export function choose(d: Draft, f: Family, c: Choice): Draft {
  const picks = { ...d.picks }; const was = picks[f.id]?.was ?? d.ticked.has(f.id); const back = sameChoice(c, f); if (back) delete picks[f.id]; else picks[f.id] = { ...c, was, ...(f.how === 'ai' ? { ai: true } : {}) };
  const ticked = new Set(d.ticked); if (canTick(f, { ticked, picks }) && (!back || was)) ticked.add(f.id); else ticked.delete(f.id);
  return { ticked, picks };
}
/** There is something to send, and it is not already approved just so. */
export function canTick(f: Family, d: Draft): boolean {
  const c = choiceOf(f, d); return (c.category !== null || !!c.tiers?.length) && c.tiers?.length !== 0 && !(f.approved === 'all' && !d.picks[f.id]);
}
export function tick(d: Draft, families: readonly Family[], on: boolean): Draft {
  const ticked = new Set(d.ticked); const picks = { ...d.picks };
  for (const f of families) { const yes = on && canTick(f, d); if (yes) ticked.add(f.id); else ticked.delete(f.id); const own = picks[f.id]; if (own) picks[f.id] = { ...own, was: yes }; }
  return { ticked, picks };
}
const waitsForTiers = (r: NowRow): boolean => r.aside === 'not a place' && r.spawns;
/** Only the owner says where it goes, and he has not yet: it has stock and a tier that is no place on the map. */
export const asksForTiers = (f: Family): boolean => f.tiers === null && f.now.some(waitsForTiers);
/** How many entries change in their file, and how many are only sorted in Studio. The same rule as the service's (core, changeFor). `own`: he chose it himself; an item with a tier that is no place on the map goes into its file only then, once it has stock. */
export function effect(f: Family, c: Choice, own = false): { inFile: number; inStudio: number } {
  const open = (r: NowRow) => r.aside === null || (waitsForTiers(r) && own && !!c.tiers?.length);
  const inFile = sum(f.now.filter((r) => open(r) && ((c.category !== null && c.category !== r.category) || (c.tiers !== null && !sameTiers(c.tiers, r.tiers))))); return { inFile, inStudio: sizeOf(f) - inFile };
}
export function tickedTotals(data: SortingData, d: Draft): { families: number; items: number; inFile: number; inStudio: number } {
  const out = { families: 0, items: 0, inFile: 0, inStudio: 0 };
  for (const f of data.families) if (d.ticked.has(f.id)) { const e = effect(f, choiceOf(f, d), !!d.picks[f.id]); out.families++; out.items += sizeOf(f); out.inFile += e.inFile; out.inStudio += e.inStudio; }
  return out;
}
/** What Studio would say now about something the owner approved before, when it has a good reason. A guess is no reason to go back on his choice. */
export const secondThought = (f: Family) => (f.instead && (f.instead.sure === 'high' || f.instead.sure === 'medium') ? f.instead : null);
/** One proposal for each loot file with ticked families. `ids`: the families it is about. */
export function requestsOf(data: SortingData, d: Draft): { ids: string[]; request: Record<string, unknown> }[] {
  const by = new Map<string, Family[]>(); for (const f of data.families) if (d.ticked.has(f.id)) by.set(f.path, [...(by.get(f.path) ?? []), f]);
  return [...by].map(([file, families]) => ({ ids: families.map((f) => f.id), request: { kind: 'sorting-items', file, rows: families.map((f) => ({ names: namesOf(f), ...choiceOf(f, d), own: !!d.picks[f.id], ...((d.picks[f.id] ? d.picks[f.id]!.ai : f.how === 'ai') ? { ai: true } : {}) })) } }));
}
/** Ticks that stand for what was suggested, where that is something else now that the table was read again: he never saw what they would send. */
export const staleTicks = (d: Draft, before: ReadonlyMap<string, Family> | null, now: ReadonlyMap<string, Family>): string[] => [...d.ticked].filter((id) => { const a = before?.get(id), b = now.get(id); return !d.picks[id] && !!a && !!b && !sameChoice(a, b); });
/** After sending, or when the screen is read again: what was sent, and what is not there any more, goes. */
export function drop(d: Draft, gone: (id: string) => boolean): Draft { return { ticked: new Set([...d.ticked].filter((id) => !gone(id))), picks: Object.fromEntries(Object.entries(d.picks).filter(([id]) => !gone(id))) }; }

export type SureFilter = 'any' | Sure | 'approved' | 'facts' | 'ai';
export interface Filter { mod: string | null; sure: SureFilter; search: string }
export interface ModRows { mod: string; families: Family[]; entries: number; spawning: number; /** The families that pass the filter, the ones to look at first on top. */ shown: Family[] }
const ORDER: Record<Sure, number> = { high: 0, medium: 1, low: 2, unknown: 3 };
/** The mods, the ones with the most to do first: those whose items appear in the game, then the largest. */
export function modsOf(data: SortingData, filter: Filter): ModRows[] {
  const by = new Map<string, ModRows>(); const facts = new Set((filter.sure === 'facts' ? data.fromFacts ?? [] : []).map((x) => `${x.path}\0${x.name}`)); const wanted = filter.search.trim().toLowerCase();
  for (const f of data.families) {
    const mod = f.mod ?? ''; const m = by.get(mod) ?? { mod, families: [], entries: 0, spawning: 0, shown: [] }; by.set(mod, m);
    m.families.push(f); m.entries += sizeOf(f); m.spawning += sum(f.now.filter((r) => r.spawns));
    const sure = filter.sure === 'any' || (filter.sure === 'approved' ? f.approved === 'all' : filter.sure === 'ai' ? f.how === 'ai' : filter.sure === 'facts' ? namesOf(f).some((n) => facts.has(`${f.path}\0${n}`)) : f.approved !== 'all' && f.sure === filter.sure);
    if (sure && (!wanted || f.name.toLowerCase().includes(wanted) || namesOf(f).some((n) => n.toLowerCase().includes(wanted)))) m.shown.push(f);
  }
  const rank = (f: Family) => (f.approved === 'all' ? 4 : ORDER[f.sure]) + (effect(f, f).inFile ? 0 : 10);
  const at = new Map(data.groups.map((g, k) => [g.id, k])); const place = (f: Family) => at.get(f.group ?? '') ?? at.size; // things of one kind together, in the order of the subcategories
  for (const m of by.values()) m.shown.sort((a, b) => rank(a) - rank(b) || place(a) - place(b) || (a.name < b.name ? -1 : 1));
  return [...by.values()].sort((a, b) => b.spawning - a.spawning || b.entries - a.entries);
}
/** The mods that get a button of their own: the four largest, or fewer when their names are too long to stand in one row. */
export const CHIPS = 4; const LETTERS = 62;
export function chipsOf(mods: readonly ModRows[]): { first: ModRows[]; rest: ModRows[] } {
  const large = new Set([...mods].sort((a, b) => b.entries - a.entries).slice(0, mods.length === CHIPS + 1 ? CHIPS + 1 : CHIPS)); const letters = () => [...large].reduce((n, m) => n + m.mod.length, 0);
  while (large.size > 1 && letters() > LETTERS) large.delete([...large].at(-1)!);
  return { first: mods.filter((m) => large.has(m)), rest: mods.filter((m) => !large.has(m)) };
}
/** The line under a mod's name. */
export function aboutMod(m: ModRows, all = true): string { // `all`: every loot file of it could be read. If not, only what is certain is said
  if (!all) return leastItems(m.entries, false);
  const sets = new Set(m.families.flatMap((f) => f.now.map((r) => [...r.tiers].sort().join(' ')))); const one = sets.size === 1 ? [...sets][0]! : '';
  return `${items(m.entries)}${m.families.length > 1 ? ` in ${count(m.families.length)} families` : ''}${one && !one.includes(' ') ? `, every one in ${one} today` : ''}${m.spawning ? '' : '. Stock is 0, so they are sorted in Studio only and their file does not change'}`;
}

/** "3 colours", "21 designs", "all 319", or nothing for one item. */
export const membersText = (f: Family): string => { const n = sizeOf(f); return f.differ === null ? '' : f.differ === 'all' ? `all ${count(n)}` : `${count(n)} ${f.differ}`; };
/** What the family's entries say now, the most common first: each value with how many have it, but only when they differ. */
function spread(rows: readonly NowRow[], of: (r: NowRow) => string): { row: NowRow; n: number | null }[] {
  const by = new Map<string, { row: NowRow; n: number }>(); for (const r of rows) { const k = of(r); const x = by.get(k); if (x) x.n += r.entries; else by.set(k, { row: r, n: r.entries }); }
  const all = [...by.values()].sort((a, b) => b.n - a.n); return all.length === 1 ? [{ row: all[0]!.row, n: null }] : all;
}
/** Tiers as they are now. Where only some of them have any, those are named and the others are the rest. */
export const tiersNow = (f: Family) => { const all = spread(f.now, (r) => [...r.tiers].sort().join(' ')); const some = all.filter((x) => x.row.tiers.length); return some.length ? some : all; };
/** The tiers a family has as things stand: the chosen ones; where they are left as they are, those its file gives that the map has. So the first click on a tier starts from these. */
export function tiersOf(f: Family, c: Choice, zones: readonly string[]): string[] { const now = tiersNow(f); return c.tiers ?? (now.length === 1 ? zones.filter((z) => now[0]!.row.tiers.includes(z)) : []); }
/** The categories that would go, with how many items are in each when not all are. */
export const oldCategories = (f: Family, c: Choice) => (c.category === null ? [] : spread(f.now, (r) => r.category ?? '').filter((x) => x.row.category !== null && x.row.category !== c.category).map((x) => ({ category: x.row.category!, n: x.n })));
export const groupName = (groups: readonly Group[], id: string | null): string | null => groups.find((g) => g.id === id)?.name ?? null;
/** The category a family is in as things stand: the chosen one, else the one its file gives. */
export const categoryOf = (f: Family, c: Choice): string | null => c.category ?? spread(f.now, (r) => r.category ?? '')[0]!.row.category;

// ---- Categories
/** Items that go together on the Categories screen: a family of a mod, or of the map's own items. `counted`: how many entries. */
export interface Bunch { key: string; path: string; name: string; mod: string | null; category: string | null; group: string | null; names: string[]; counted: number; differ: Family['differ']; /** What the file says of a mod's items; the map's own are in the category their file gives. */ now?: readonly NowRow[] }
/** The first item of the map's own families is in their key: a plain item and the family of its colours can have one name. The service does the same for those of the mods. */
export function bunches(data: SortingData): Bunch[] {
  return [
    ...data.families.map((f): Bunch => ({ key: f.id, path: f.path, name: f.name, mod: f.mod, category: f.category ?? categoryOf(f, f), group: f.group, names: namesOf(f), counted: sizeOf(f), differ: f.differ, now: f.now })),
    ...data.own.map((o): Bunch => ({ key: `${o.path}|${o.name}|${o.category}|${o.group}|${o.items[0]}`, path: o.path, name: o.name, mod: null, category: o.category, group: o.group, names: o.items, counted: o.items.length, differ: o.differ })),
  ];
}
export interface CategoryCard { category: string; total: number; groups: { group: Group; total: number }[] }
export interface Overview { cards: CategoryCard[]; /** In a category that has subcategories, and in none of them. */ unsorted: Bunch[]; /** In a category the owner's list has no subcategories for. */ small: number; none: number }
export function overview(data: SortingData, all: readonly Bunch[]): Overview {
  const by = new Map<string, number>(), of = new Map<string, number>(); const big = [...new Set(data.groups.map((g) => g.category))]; let small = 0, none = 0; const unsorted: Bunch[] = [];
  for (const b of all) {
    if (b.group !== null) by.set(b.group, (by.get(b.group) ?? 0) + b.counted);
    if (b.category === null) none += b.counted; else if (!big.includes(b.category)) small += b.counted; else { of.set(b.category, (of.get(b.category) ?? 0) + b.counted); if (b.group === null) unsorted.push(b); }
  }
  return { cards: big.map((category) => ({ category, total: of.get(category) ?? 0, groups: data.groups.filter((g) => g.category === category).map((group) => ({ group, total: by.get(group.id) ?? 0 })) })), unsorted, small, none };
}
/** The cards in three columns of about the same height: the tallest first, each in the shortest column. The last column keeps room for the card with what is in no subcategory. */
export function columns(cards: readonly CategoryCard[]): CategoryCard[][] {
  const tall = (c: CategoryCard) => c.groups.length + 2; const out: CategoryCard[][] = [[], [], []]; const height = [0, 0, 0]; const sorted = [...cards].sort((a, b) => tall(b) - tall(a));
  sorted.forEach((c, i) => { const at = i < 3 ? i : height.indexOf(Math.min(...height)); out[at]!.push(c); height[at]! += tall(c); if (i === 2 || (sorted.length < 3 && i === sorted.length - 1)) height[2]! += 4; });
  return out;
}
/** How many of these entries would get another category in their loot file, when they go to one of `category` (null: to none, and then they keep the category Studio says they are in). */
export const changedInFile = (picked: readonly Bunch[], category: string | null): number => picked.reduce((n, b) => { const to = category ?? b.category; return n + (to === null ? 0 : b.now ? sum(b.now.filter((r) => r.aside === null && r.category !== to)) : b.category === to ? 0 : b.counted); }, 0);
/** Items to move, as the service wants them: by loot file. */
export function moved(picked: readonly Bunch[]): { file: string; names: string[]; category?: string }[] {
  const by = new Map<string, { file: string; names: string[]; category?: string }>();
  for (const b of picked) { const k = `${b.path} ${b.category}`; const m = by.get(k) ?? { file: b.path, names: [], ...(b.category === null ? {} : { category: b.category }) }; m.names.push(...b.names); by.set(k, m); }
  return [...by.values()];
}
const typed = (text: string): string[] => text.split(/[,\n]| or /).map((w) => w.trim()).filter(Boolean);
/** The words of a rule. One letter stands in far too many names, so the service leaves it out (core, ruleWords); `tooShort` names those. */
export const wordsIn = (text: string): string[] => typed(text).filter((w) => w.length > 1);
export const tooShort = (text: string): string[] => typed(text).filter((w) => w.length < 2);

// ---- Approved choices a file does not have (any more)
export const LOST_PARTS = ['back', 'ready', 'both'] as const;
/** A row, known by its part and its first item, so that it is the same one when the screen is read again. An item stands in one row only. */
export const lostRows = (file: LostFile): { key: string; part: (typeof LOST_PARTS)[number]; row: LostRow }[] => LOST_PARTS.flatMap((part) => file[part].map((row) => ({ key: `${part}\0${row.names[0]}`, part, row })));
export const either = (words: readonly string[]): string => (words.length > 1 ? `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]}` : words[0] ?? '');
