// The sorting engine: for every item in every loot file, what it is and in which tiers it belongs, with the reason. It only suggests; nothing here writes.
// The order is the owner's (docs/records/milestone-2.md, section 5, Goal 2): copy the parent item, else match the closest item of the map's own loot file, else the owner's rules; what is left is for the AI.
// What has no good evidence stays "unknown" and is left alone. Everything about items, mods, categories and tiers comes from the files given (D-016).
import type { ItemFact } from '../facts';
import type { ItemList } from '../item-list';
import type { TypesEntry } from '../types-doc';
import { ammunitionOf, type AmmoItem, type AmmoPart, type AmmoTable } from './ammo';
import { familiesOf } from './families';
import { gunReader, type KnownGun } from './guns';
import { fromWords, kindOf, vocabularyOf, type Clue, type Kind, type KindInput, type Sureness } from './kind';
import { ruleFor, type SortList } from './list';
import { closest, likeness, markOf, mostlySame, type Candidate, type Match } from './match';
import { todayOf, type OlderTiers } from './older';
import { START_LIST } from './start-list';
import { traitsOf } from './traits';

export interface SortFile { path: string; /** The mod's name; null for the map's own loot file. */ mod: string | null; entries: readonly TypesEntry[] }
/** What the owner approved for an item. `tiers` null: he left them as they were. */
export interface Chosen { category: string | null; group: string | null; tiers: readonly string[] | null; /** The tiers its mod gave it last, before the owner's own went into the file. */ given?: readonly string[] }
export interface SortInput {
  files: readonly SortFile[];
  /** The names the map's limits file defines, exactly as it spells them. */ categories: ReadonlySet<string>; tiers: ReadonlySet<string>;
  /** The tiers that are places on the map. Without it: those the map's own loot file uses for items that spawn. */ zones?: ReadonlySet<string>;
  list: SortList;
  published: ItemList | null;
  factsOf: (name: string) => readonly ItemFact[];
  /** For an item's name in small letters, the name of the owner's Market file it is in. */ market: ReadonlyMap<string, string>;
  /** By file and item, in any capitals (itemKey): one item has one answer, however often and in which capitals it stands in the file (F-553). */ chosen: ReadonlyMap<string, Chosen>;
  /** What an older version of the map called its tiers, for the items whose mod still uses those. */ older?: OlderTiers | null;
}
/** One item of one loot file. Capitals make no difference: it is not known whether they do to the game, so SomeGun and SOMEGUN are one item to every part of Studio (F-520, F-553). */
export const itemKey = (path: string, name: string): string => entryKey(path, name).toLowerCase();
/** One spelling of it. */
const entryKey = (path: string, name: string): string => `${path}\0${name}`;

/** Why an item is sorted inside Studio only, and its entry in the file left alone. */
export type Aside = 'no stock' | 'not a place' | 'layout';
export interface ItemNow {
  name: string; path: string; mod: string | null; category: string | null; tiers: string[]; usages: string[]; stock: number | null; copies: number; aside: Aside | null;
  /** Tiers it has that the map does not define, and the right spelling of those that differ by capitals only. */ undefinedTiers: string[]; respelt: Record<string, string>;
}
export type How = 'parent' | 'match' | 'spelling' | 'undefined' | 'rule' | /** The owner's own tiers for its subcategory. */ 'group' | /** The owner's table of tiers by ammunition. */ 'ammo' | /** Its mod uses the tier numbers of an older version of the map. */ 'older' | /** It has stock and a tier that is no place on the map: only the owner says where it goes. */ 'special' | 'yours' | 'none';
export interface FamilySort {
  id: string; path: string; mod: string | null; name: string; differ: 'colours' | 'designs' | 'all' | null; items: ItemNow[];
  /** Only when its family is two rows, because the owner alone says where some of them go: the family as one. */ whole?: { id: string; name: string; differ: FamilySort['differ'] };
  category: string | null; group: string | null; kindSure: Sureness;
  /** Null: left as they are. */ tiers: string[] | null; tiersSure: Sureness;
  /** The one to show: how sure Studio is of what would change. */ sure: Sureness;
  how: How; /** The item it was copied from or matched with. */ based: string | null; /** One short sentence for the screen, or null. */ note: string | null;
  /** The owner's approval: of every item, of some, or of none. */ approved: 'all' | 'some' | 'none';
  /** What the engine would say without the owner's approval, when that is something else. */ instead: { category: string | null; group: string | null; tiers: string[] | null; /** How sure it is of what differs. */ sure: Sureness } | null;
}
/** What an item is compared with. `known`: they are of a kind, so a parent of another kind is no parent. `his`: the owner's word chose them. `most`: tiers are never surer than this. */
interface Alikes { among: readonly Candidate[]; known: boolean; his: boolean; most: Sureness }
/** The rest of "Why?", worked out for one family when it is asked for. */
export interface Why {
  item: string; shown: string | null; clues: Clue[];
  parent: { name: string | null; used: boolean; note: string };
  match: (Omit<Match, 'to'> & { to: string; toShown: string | null; tiers: readonly string[]; mine: readonly string[]; theirs: readonly string[]; used: boolean }) | null;
  rule: { word: string; group: string } | null;
  /** The line of the owner's table that is used, and what of it. */ ammo: { name: string; part: AmmoPart } | null;
  /** Each old number of its mod, and what that place is called today. */ older: { map: string; tiers: { was: string; now: readonly string[] }[] } | null;
}
export interface OwnFamily { path: string; name: string; differ: 'colours' | 'designs' | null; category: string | null; group: string | null; items: string[] }
export interface Sorting {
  families: FamilySort[];
  /** The map's own items: the subcategory of each, and null for those without one. */ own: { name: string; path: string; category: string | null; group: string | null; tiers: string[]; stock: number | null }[];
  /** The same in families, for the screen where the owner puts them in subcategories. The items of one are in one category and one subcategory. */ ownFamilies: OwnFamily[];
  zones: string[]; /** For the owner's table of tiers by ammunition: each ammunition the mods have items for, with a draft and his own line. */ ammo(): AmmoTable; why(id: string): Why | null;
}

/** What the closest item or the parent is said to be when it goes in another sort of place. */
const ELSEWHERE = 'goes somewhere else';
const RANK: Record<Sureness, number> = { unknown: 0, low: 1, medium: 2, high: 3 };
const weaker = (a: Sureness, b: Sureness): Sureness => (RANK[a] <= RANK[b] ? a : b);
export const sameTiers = (a: readonly string[], b: readonly string[]): boolean => { const A = new Set(a), B = new Set(b); return A.size === B.size && [...A].every((t) => B.has(t)); };

/** An item with a tier that is no place on the map, which the owner gave stock. It is switched on once he picks its tiers himself as well. */
const waitsForTiers = (i: ItemNow): boolean => i.aside === 'not a place' && (i.stock ?? 0) > 0;
/** What a family would change in the file for one item; null when nothing, also for an item that is sorted inside Studio only. `own`: the owner chose it himself. */
export function changeFor(i: ItemNow, want: { category: string | null; tiers: readonly string[] | null; own?: boolean }): { category?: string; tiers?: string[] } | null {
  if (i.aside && !(want.own && want.tiers?.length && waitsForTiers(i))) return null;
  const category = want.category !== null && want.category !== i.category ? want.category : undefined;
  const tiers = want.tiers !== null && want.tiers.length && !sameTiers(want.tiers, i.tiers) ? [...want.tiers] : undefined;
  return category === undefined && tiers === undefined ? null : { ...(category === undefined ? {} : { category }), ...(tiers === undefined ? {} : { tiers }) };
}

/** The right spelling of a name that differs by capitals only. */
const spellingOf = (names: Iterable<string>) => new Map([...names].map((t) => [t.toLowerCase(), t]));
/** The tiers that are places on the map: those the map's own loot files use for items that spawn. */
export const zonesOf = (own: readonly TypesEntry[], defined: ReadonlySet<string>): Set<string> => new Set(own.flatMap((e) => ((e.nominal?.value ?? 0) > 0 ? e.tiers.filter((t) => defined.has(t)) : [])));
/** What a loot file says about each of its items now, by name. */
export function itemsNow(entries: readonly TypesEntry[], file: Pick<SortFile, 'path' | 'mod'>, defined: ReadonlySet<string>, zones: ReadonlySet<string>): Map<string, ItemNow> {
  const spelling = spellingOf(defined); const alike = byNameOf(entries, (n) => n.toLowerCase());
  return new Map([...byNameOf(entries)].map(([n, copies]) => [n, nowOf(copies, alike.get(n.toLowerCase())!, file, defined, zones, spelling)]));
}
const byNameOf = (entries: readonly TypesEntry[], as = (name: string) => name) => { const by = new Map<string, TypesEntry[]>(); for (const e of entries) if (e.name) { const l = by.get(as(e.name)); if (l) l.push(e); else by.set(as(e.name), [e]); } return by; };
/** `copies`: the entries with this name. `alike`: those, and the ones where it is written with other capitals. */
function nowOf(copies: readonly TypesEntry[], alike: readonly TypesEntry[], f: Pick<SortFile, 'path' | 'mod'>, defined: ReadonlySet<string>, zones: ReadonlySet<string>, spelling: ReadonlyMap<string, string>): ItemNow {
  const e = copies[0]!; const stocks = copies.map((c) => c.nominal?.value); const stock = stocks.some((s) => s === undefined) ? null : Math.max(...(stocks as number[]));
  const undefinedTiers = e.tiers.filter((t) => !defined.has(t)); const respelt: Record<string, string> = {}; for (const t of undefinedTiers) { const s = spelling.get(t.toLowerCase()); if (s) respelt[t] = s; }
  // entries for one item can be changed when they say the same: then it does not matter which the game uses. With other capitals too (F-520)
  const twins = alike.length > 1 && alike.every((c) => c.category === e.category && sameTiers(c.tiers, e.tiers) && ((c.nominal?.value ?? 0) > 0) === ((e.nominal?.value ?? 0) > 0));
  const odd = (e.locked !== undefined && !(e.locked === 'duplicate-name' && twins)) || alike.some((c) => c.oddNames);
  const aside: Aside | null = odd || stock === null ? 'layout' : e.tiers.map((t) => respelt[t] ?? t).some((t) => defined.has(t) && !zones.has(t)) ? 'not a place' : stock === 0 ? 'no stock' : null;
  return { name: e.name, path: f.path, mod: f.mod, category: e.category, tiers: e.tiers, usages: e.usages, stock, copies: copies.length, aside, undefinedTiers, respelt };
}

export function sortItems(input: SortInput): Sorting {
  const { categories, tiers: defined, list, published, market, older } = input;
  const start = START_LIST.filter((g) => categories.has(g.category)); const vocabulary = vocabularyOf(start);
  const big = new Set(list.groups.map((g) => g.category)); const catOf = new Map([...start, ...list.groups].map((g) => [g.id, g.category]));
  const order = [...defined]; const inOrder = (t: Iterable<string>) => { const s = new Set(t); return order.filter((x) => s.has(x)); };
  const categorySpelling = spellingOf(categories);
  const own = input.files.filter((f) => f.mod === null); const mods = input.files.filter((f) => f.mod !== null);
  const zones = input.zones ?? zonesOf(own.flatMap((f) => f.entries), defined);

  const chosen = new Map([...input.chosen].map(([k, c]) => [k.toLowerCase(), c]));
  const inputs = new Map<string, KindInput>();
  const asInput = (e: Pick<TypesEntry, 'name' | 'category' | 'usages'>, mod: string | null, within?: string | null): KindInput => {
    const m = market.get(e.name.toLowerCase());
    return { name: e.name, traits: traitsOf(input.factsOf(e.name), published?.find(e.name), published), market: m ? [m] : [], category: e.category !== null && categories.has(e.category) ? e.category : null, mod, usages: e.usages, ...(within === undefined ? {} : { within }) };
  };

  // the map's own items first: they are the examples for all the others, and stay in the category their file gives them
  const base = new Map<string, { e: TypesEntry; path: string; i: KindInput }>();
  for (const f of own) for (const e of f.entries) if (!base.has(e.name.toLowerCase())) base.set(e.name.toLowerCase(), { e, path: f.path, i: asInput(e, null, e.category !== null && big.has(e.category) ? e.category : null) });
  const known: KnownGun[] = [];
  for (const { i } of base.values()) if (i.traits.gun) { const k = kindOf(i, vocabulary); if (k.group && k.sure !== 'low') known.push({ input: i, group: k.group }); }
  const guns = gunReader(known);
  const ownKind = new Map<string, string | null>(); const examples: (Candidate & { /** The owner's subcategory it is in now. */ place: string | null })[] = [];
  /** The subcategory of one of the map's own items now: the owner's choice, else the owner's words, else what it is. It stays in the category of its file. */
  const placeOf = (e: TypesEntry, path: string): string | null => {
    const pick = chosen.get(itemKey(path, e.name)); const rule = pick ? null : ruleFor(list, e.name);
    const at = pick ? list.now(pick.group) : rule && rule.group.category === e.category ? rule.group.id : list.now(ownKind.get(e.name.toLowerCase()) ?? null);
    return at !== null && list.groups.find((g) => g.id === at)!.category === e.category ? at : null;
  };
  for (const [low, { e, path, i }] of base) {
    const group = i.within ? kindOf(i, vocabulary, guns).group : null; ownKind.set(low, group);
    const t = e.tiers.filter((x) => zones.has(x)); const place = placeOf(e, path); if ((group || place) && t.length) examples.push({ ...i, group, place, tiers: inOrder(t), stock: e.nominal?.value ?? 0 });
  }

  const kindFor = (i: KindInput): Kind => {
    const k = kindOf(i, vocabulary, guns);
    // no good reason to leave the category the mod gives it: then only a subcategory within that one
    if (k.sure === 'low' && i.category !== null && big.has(i.category) && (k.group === null || catOf.get(k.group) !== i.category)) { const within = kindOf({ ...i, within: i.category }, vocabulary, guns); return within.group ? { ...within, sure: weaker(within.sure, 'medium') } : { group: null, sure: 'unknown', clues: k.clues }; }
    return k;
  };
  /**
   * The map's own items an item can be compared with: those of its kind. A rule of the owner's puts things together, and one word can take a gun and its magazine along, so where a rule puts an
   * item says nothing about what it is like, and nothing changes: not its tiers, and not how sure of them Studio is. That goes for a guess in a subcategory of his own too. The owner's word counts
   * where the rule names the kind Studio thought of, or names a kind where Studio was only guessing, and where Studio does not know the kind or thought of another category. Then the item is
   * compared with the kind the rule names, or, in a subcategory of his own, with the map's items he has in there. Kinds that were merged into a subcategory are all named by it.
   */
  const alikes = (group: string | null, sure: Sureness, rule: { group: { id: string; category: string } } | null): Alikes | null => {
    const own: Alikes | null = group === null ? null : { among: examples.filter((x) => x.group === group), known: true, his: false, most: sure === 'low' ? 'low' : 'high' }; if (!rule) return own;
    const to = rule.group.id; const inIts = own !== null && catOf.get(group!) === rule.group.category; if (inIts && group === to) return { ...own, his: true, most: 'high' };
    if (inIts && (RANK[sure] >= RANK.medium || list.now(group) === to)) return own;
    const there = examples.filter((x) => x.place === to); const named = there.filter((x) => x.group !== null && list.now(x.group) === to); if (inIts && !named.length) return own;
    // two that say something else, and one of them the owner: what it is like is a guess then
    const clash = own !== null && !inIts && RANK[sure] >= RANK.medium; return { among: named.length ? named : there, known: own !== null || named.length > 0, his: true, most: clash ? 'low' : named.length ? 'high' : 'medium' };
  };
  /** The nearest class it is made from that has an entry with tiers of its own. `among`: the items of the same kind; null when the kind is not known: a subcategory of the owner's own is none. */
  const parentOf = (i: KindInput, among: readonly Candidate[] | null): { name: string | null; candidate: Candidate | null; note: string; from?: 'mods' | 'list' } => {
    for (const { name: p, from } of i.traits.parents) {
      const b = base.get(p.toLowerCase()); if (!b || p.toLowerCase() === i.name.toLowerCase()) continue;
      const c = examples.find((x) => x.name === b.e.name); if (!c) return { name: b.e.name, candidate: null, note: b.e.tiers.some((t) => zones.has(t)) ? 'its kind is not known' : 'has no tiers' };
      if (among !== null && !among.some((x) => x.name === c.name)) return { name: c.name, candidate: null, note: 'another kind of item' };
      const l = likeness(i, c); if (l?.sameRounds === false) return { name: c.name, candidate: null, note: 'other ammunition' };
      const elsewhere = l?.samePlace === false; if (l && l.distance > (elsewhere ? 0.5 : 0.3)) return { name: c.name, candidate: null, note: 'measures differently' }; // another place alone already counts for 0.2
      if (elsewhere) return { name: c.name, candidate: c, note: ELSEWHERE, from };
      return { name: c.name, candidate: c, note: 'used this', from };
    }
    return { name: null, candidate: null, note: 'no entry' };
  };

  /**
   * How sure the tiers of its parent are its own (docs/research/tiers-and-classification.md, section 11): high when the mods' own files name it and what was measured agrees, low when the
   * closest item is in other tiers. A mod often makes its thing from one that only looks like it, so the parent alone proves nothing.
   */
  const sureOfParent = (parent: Candidate, from: 'mods' | 'list', m: Match | null): Sureness => {
    if (!m || m.sure === 'unknown') return from === 'mods' ? 'medium' : 'low';
    if (!mostlySame(parent.tiers, m.to.tiers)) return 'low';
    if (m.to.name === parent.name) return m.sure;
    return from === 'mods' && m.sure === 'high' && sameTiers(parent.tiers, m.to.tiers) ? 'high' : from === 'mods' ? 'medium' : weaker(m.sure, 'medium');
  };

  /** The owner's own words go before everything Studio works out, also before another category. They say something about a family when they fit each of its members. */
  const ruleOf = (names: readonly string[], mark: string) => { const first = ruleFor(list, names[0]!, mark); return first && names.every((n) => ruleFor(list, n, mark)?.group === first.group) ? first : null; };

  /** While the file says what the owner approved, the mod's own word is what it said before; anything else in the file is the mod's word of today, also after an update. */
  const givenBy = (i: ItemNow): readonly string[] => { const his = chosen.get(itemKey(i.path, i.name)); return his?.tiers && his.given && sameTiers(his.tiers, i.tiers) ? his.given : i.tiers; };
  const todayFor = (i: ItemNow) => (older ? todayOf(older, i.name, givenBy(i), defined, zones) : null);
  const spelling = spellingOf(defined); const noPlaces = (i: ItemNow) => givenBy(i).map((t) => (defined.has(t) ? t : spelling.get(t.toLowerCase()) ?? t)).filter((t) => defined.has(t) && !zones.has(t));

  const families: FamilySort[] = []; const about = new Map<string, { lead: string; kind: Kind; mark: string; among: readonly Candidate[] | null; kin: readonly Candidate[] | null; /** Its tiers, or the second thought about them, are older numbers in today's. */ translated: boolean; /** What of the owner's table it uses. */ line: AmmoPart | null }>();
  const read = mods.map((f) => {
    const byName = byNameOf(f.entries); const items = itemsNow(f.entries, f, defined, zones);
    const names = [...byName.keys()]; const mark = markOf(names); const label = `${f.mod} ${f.path.split('/').pop()!.replace(/\.xml$/i, '')}`;
    const mine = new Map(names.map((n) => { const i = asInput(byName.get(n)![0]!, label); inputs.set(entryKey(f.path, n), i); return [n, i]; }));
    const first = new Map<string, number>(); let had = 0; for (const n of names) { const k = kindOf(mine.get(n)!, vocabulary, guns); if (k.group) { had++; first.set(k.group, (first.get(k.group) ?? 0) + 1); } }
    const mostly = [...first].find(([, n]) => had >= 5 && n * 5 >= had * 3)?.[0]; if (mostly) for (const [n, i] of mine) { const j = { ...i, mostly }; mine.set(n, j); inputs.set(entryKey(f.path, n), j); }
    return { f, items, names, mark, mine, kind: new Map(names.map((n) => [n, kindFor(mine.get(n)!)])) };
  });
  const ammunition = ammunitionOf([
    ...[...base].map(([low, { e, i }]): AmmoItem => ({ name: e.name, mod: null, kind: ownKind.get(low) ?? null, traits: i.traits, tiers: e.tiers.filter((t) => zones.has(t)), spawns: (e.nominal?.value ?? 0) > 0, told: false })),
    ...read.flatMap(({ f, items, names, mine, kind }) => names.map((n): AmmoItem => { const i = items.get(n)!; return { name: n, mod: f.mod, kind: kind.get(n)!.group, traits: mine.get(n)!.traits, tiers: i.tiers, spawns: i.aside === null, told: todayFor(i) !== null }; })),
  ], list.ammo, inOrder(zones), input.factsOf, published);

  for (const { f, items, names, mark, mine, kind } of read) {
    const found = familiesOf(names, (t) => !!fromWords(t, vocabulary), (a, b) => { const l = likeness(mine.get(a)!, mine.get(b)!); return !l || (l.distance < 0.02 && l.sameRounds !== false); }).flatMap((x) => {
      // what is for other ammunition is another thing, however alike the names are: "Ammo_338" and "Ammo_44"
      const by = new Map<string | null, string[]>(); for (const n of x.members) { const at = ammunition.of({ name: n, kind: kind.get(n)!.group, traits: mine.get(n)!.traits }); by.set(at, [...(by.get(at) ?? []), n]); }
      return [...by.keys()].filter((at) => at !== null).length < 2 ? [x] : [...by.values()].map((members) => (members.length === 1 ? { name: members[0]!, members, differ: null } : { ...x, members }));
    });

    // entries that only spell their tiers wrong are one row for the whole mod: there is nothing to look at one by one
    const misspelt = (n: string) => { const i = items.get(n)!; const wrong = Object.keys(i.respelt); return wrong.length > 0 && wrong.length === i.undefinedTiers.length; };
    const repaired = (i: ItemNow) => inOrder(i.tiers.map((t) => i.respelt[t] ?? t).filter((t) => defined.has(t)));
    // one whose mod gave it a tier that is no place on the map is a row of its own from the moment it has stock, and stays one when the owner's tiers are in the file: only he says where it goes,
    // and neither it nor the rest of its family is offered what was decided about the other
    const special = (n: string) => { const i = items.get(n)!; return i.aside === 'not a place' ? waitsForTiers(i) : i.aside !== 'layout' && noPlaces(i).length > 0; };
    const rows: { name: string; members: string[]; differ: FamilySort['differ']; spelling?: string[]; special?: true; whole?: FamilySort['whole'] }[] = []; const bySpelling = new Map<string, (typeof rows)[number]>();
    const twins = new Map<string, number>(); for (const x of found) twins.set(x.name, (twins.get(x.name) ?? 0) + 1);
    for (const x of found) {
      const apart = x.members.filter(special); const others = x.members.filter((n) => !special(n)); const wrong = others.filter(misspelt); const rest = others.filter((n) => !misspelt(n)); const whole = rest.length && apart.length ? { id: `${f.path}|${x.name}${twins.get(x.name)! > 1 ? `|${x.members[0]}` : ''}`, name: x.name, differ: x.differ } : undefined; // the id it has as one row
      const add = (members: string[], of: { special?: true } = {}) => { if (members.length) rows.push({ ...x, ...of, whole, name: members.length === 1 ? members[0]! : x.name, members, differ: members.length === 1 ? null : x.differ }); }; add(rest); add(apart, { special: true });
      for (const n of wrong) {
        const to = repaired(items.get(n)!); const key = to.join(' '); let row = bySpelling.get(key);
        if (!row) { row = { name: n, members: [], differ: 'all', spelling: to }; bySpelling.set(key, row); rows.push(row); }
        row.members.push(n);
      }
    }
    for (const row of bySpelling.values()) if (row.members.length === 1) row.differ = null;

    // a plain item and the family of its colours can have one name ("Crate_02"): then its first item tells which of them it is
    const called = new Map<string, number>(); for (const row of rows) called.set(row.name, (called.get(row.name) ?? 0) + 1);

    for (const row of rows) {
      const rule = row.spelling ? null : ruleOf(row.members, mark);
      const members = row.members.map((n) => items.get(n)!); const id = `${f.path}|${row.name}${row.spelling ? '|spelling' : called.get(row.name)! > 1 ? `|${row.members[0]}` : ''}`;
      // the kind most of them are, the surest first; one that could not be read goes with the others
      const kinds = row.members.map((n) => ({ n, k: kind.get(n)! })); const votes = new Map<string, number>();
      for (const { k } of kinds) if (k.group) votes.set(k.group, (votes.get(k.group) ?? 0) + RANK[k.sure]);
      const group = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      let agreeing = kinds.filter((x) => x.k.group === group).sort((a, b) => RANK[b.k.sure] - RANK[a.k.sure]); const against = kinds.filter((x) => x.k.group !== null && x.k.group !== group).length;
      const inCategory = group ? undefined : kinds.find((x) => x.k.category)?.k; let kindSure: Sureness = group ? agreeing[0]!.k.sure : inCategory?.sure ?? 'unknown'; if (against * 3 > kinds.length) kindSure = weaker(kindSure, 'low');
      const pool = alikes(group, kindSure, rule); const among = pool?.among ?? null; const kin = pool?.known ? pool.among : null; const cap: Sureness = pool?.most ?? 'high';
      if (rule) kindSure = 'high'; if (pool?.his) agreeing = kinds; // his word is about each of them, also those Studio did not know

      // one of them speaks for all: the one with the surest answer. Members that measure the same need asking once
      let best: { n: string; tiers: string[]; sure: Sureness; how: How; based: string | null; note: string | null } | null = null; const asked = new Set<string>();
      for (const { n } of [...agreeing].sort((a, b) => a.n.length - b.n.length)) {
        const i = mine.get(n)!; const print = JSON.stringify([i.traits.numbers, i.traits.rounds, i.traits.bullets, i.traits.parents, i.traits.slots]); if (asked.has(print) || asked.size >= 6) continue; asked.add(print);
        const parent = parentOf(i, kin); const m = among ? closest(i, mark, among) : null;
        // a parent that goes somewhere else: its files say two things, so it is a guess, and the closest item goes first when that does fit
        const far = parent.note === ELSEWHERE; const fits = m !== null && m.sure !== 'unknown' && m.likeness?.sameRounds !== false && m.likeness?.samePlace !== false;
        const answer = parent.candidate && !(far && fits) ? { n, tiers: [...parent.candidate.tiers], sure: far ? 'low' as const : weaker(sureOfParent(parent.candidate, parent.from!, m), pool?.his ? cap : 'high'), how: 'parent' as How, based: parent.name, note: far ? ELSEWHERE : null }
          : m ? { n, tiers: m.sure === 'unknown' ? [] : [...m.to.tiers], sure: weaker(m.sure, cap), how: 'match' as How, based: m.to.name, note: m.likeness?.sameRounds === false ? 'other ammunition' : m.likeness?.samePlace === false ? ELSEWHERE : null } : null;
        // where two are as sure, one that fits goes before one Studio itself says does not
        if (answer && (!best || RANK[answer.sure] > RANK[best.sure] || (answer.sure === best.sure && answer.sure !== 'unknown' && best.note !== null && answer.note === null))) best = answer;
      }
      let tiers: string[] | null = best && best.sure !== 'unknown' && best.tiers.length ? best.tiers : null;
      let how: How = tiers ? best!.how : 'none'; let tiersSure: Sureness = tiers ? best!.sure : 'unknown'; let based = tiers ? best!.based : null; let note = tiers ? best!.note : among === null ? 'no evidence yet' : 'nothing close enough';
      const undefinedOnes = [...new Set(members.flatMap((m) => m.undefinedTiers.filter((t) => m.respelt[t] === undefined)))];
      if (row.spelling) { tiers = row.spelling; how = 'spelling'; tiersSure = 'high'; based = null; note = null; }
      else if (undefinedOnes.length && RANK[tiersSure] < RANK.medium) {
        // drop what the map does not have; when nothing is left the owner picks. The rest is a guess: a mod that names such a tier was made for another map, or another version of this one, and its other numbers may be too
        const left = members.map(repaired); const same = left[0]!.length > 0 && left.every((l) => sameTiers(l, left[0]!));
        how = 'undefined'; tiers = same ? left[0]! : null; tiersSure = same ? 'low' : 'unknown'; based = null; note = undefinedOnes.join(', ');
      }
      // its own file says where it belongs, only in older numbers: that goes before what Studio finds alike. Those that stay out of the file have a say only when all of them do
      const inGame = members.filter((m) => m.aside === null); const today = row.spelling ? [] : (inGame.length ? inGame : members).map(todayFor);
      if (today[0] && today.every((t) => t !== null && sameTiers(t, today[0]!))) { tiers = inOrder(today[0]); how = 'older'; tiersSure = 'medium'; based = null; note = older!.map; }
      // no proof: then his own table goes before every guess, as far as it says the same about all of them it knows
      const lines = row.spelling || row.special || how === 'older' || tiersSure === 'high' ? [] : row.members.flatMap((n) => ammunition.lineFor({ name: n, kind: kind.get(n)!.group, traits: mine.get(n)!.traits }) ?? []); const line = lines[0] && lines.every((l) => l.ammo === lines[0]!.ammo && l.part === lines[0]!.part) ? lines[0] : null;
      if (line) { tiers = line.tiers; how = 'ammo'; tiersSure = line.sure ? 'medium' : weaker(kindSure, 'medium'); based = null; note = line.name; }

      const fileCategories = new Set(members.map((m) => m.category)); const one = fileCategories.size === 1 ? [...fileCategories][0]! : null;
      const spelt = one !== null && !categories.has(one) ? categorySpelling.get(one.toLowerCase()) ?? null : null;
      let category: string | null = group ? catOf.get(group)! : spelt ?? inCategory?.category ?? null; let place = list.now(group);
      // a weak reason moves nothing out of the category its mod gave it
      if (category !== spelt && RANK[kindSure] < RANK.medium && members.some((m) => m.category !== null && categories.has(m.category) && m.category !== category)) { category = null; place = null; }
      // a row that corrects spelling does only that: its items need not be the same kind of thing
      if (row.spelling && category !== one) { category = null; place = null; }
      if (rule) { category = rule.group.category; place = rule.group.id; if (how === 'none') how = 'rule'; }
      if (place !== null && list.groups.find((g) => g.id === place)!.category !== category) place = null;
      // nothing else gave tiers, or only something Studio itself says does not fit: the owner's own for this subcategory, as far as they are places on the map. One line for many different things
      // is never surer than Medium
      const poor = (how === 'match' || how === 'parent') && note !== null; const his = (tiers !== null && !poor) || place === null ? [] : inOrder(list.groups.find((g) => g.id === place)!.tiers.filter((t) => zones.has(t)));
      if (his.length) { tiers = his; how = 'group'; tiersSure = weaker(kindSure, 'medium'); based = null; note = null; }

      if (row.special) { tiers = null; tiersSure = 'unknown'; how = 'special'; based = null; note = [...new Set(members.flatMap(noPlaces))].join(', '); }

      const said = { category, group: place, tiers }; let translated = how === 'older'; const picks = members.map((m) => { const p = chosen.get(itemKey(f.path, m.name)); return p && (p.category === null || categories.has(p.category)) ? p : undefined; }); // a category the map no longer has counts for nothing
      const given = picks.filter((p) => p !== undefined); const same = given.length > 0 && given.every((p) => p.category === given[0]!.category && list.now(p.group) === list.now(given[0]!.group) && (p.tiers === null ? given[0]!.tiers === null : given[0]!.tiers !== null && sameTiers(p.tiers, given[0]!.tiers)));
      let instead: FamilySort['instead'] = null;
      if (same) {
        category = given[0]!.category; place = list.now(given[0]!.group); tiers = given[0]!.tiers ? inOrder(given[0]!.tiers) : null; how = 'yours';
        const other = said.tiers !== null && (tiers === null || !sameTiers(said.tiers, tiers)); translated &&= other; if (said.category !== category || said.group !== place || other) instead = { ...said, sure: other ? tiersSure : kindSure };
      }
      const inFile = members.map((m) => changeFor(m, { category, tiers })); const touches = (k: 'category' | 'tiers') => inFile.some((c) => c?.[k] !== undefined);
      const writable = members.some((m) => m.aside === null || waitsForTiers(m));
      const sure: Sureness = !writable ? (tiers === null ? kindSure : weaker(kindSure, tiersSure)) : touches('category') && !touches('tiers') ? kindSure : tiers === null ? 'unknown' : touches('category') ? weaker(kindSure, tiersSure) : tiersSure;
      families.push({ id, path: f.path, mod: f.mod, name: row.name, differ: row.differ, ...(row.whole ? { whole: row.whole } : {}), items: members, category, group: place, kindSure, tiers, tiersSure, sure, how, based, note, approved: !given.length ? 'none' : given.length === members.length && same ? 'all' : 'some', instead });
      const lead = best?.n ?? agreeing[0]?.n ?? row.members[0]!; about.set(id, { lead, kind: kinds.find((x) => x.n === lead)!.k, mark, among, kin, translated, line: line?.part ?? null }); // the reasons are those of the item it names
    }
  }

  /** The old numbers of a family, each once, in the order the file has them. */
  const olderOf = (f: FamilySort) => [...new Set(f.items.flatMap((i) => (sameTiers(todayFor(i) ?? [], (f.instead ?? f).tiers!) ? older!.items.get(i.name.toLowerCase())! : [])))].map((was) => ({ was, now: older!.tiers.get(was)! }));

  function why(id: string): Why | null {
    const a = about.get(id); const f = families.find((x) => x.id === id); if (!a || !f) return null;
    const i = inputs.get(entryKey(f.path, a.lead))!; const parent = parentOf(i, a.kin); const m = a.among ? closest(i, a.mark, a.among) : null; const rule = f.how === 'spelling' ? null : ruleOf(f.items.map((x) => x.name), a.mark);
    return {
      item: a.lead, shown: i.traits.shown, clues: a.kind.clues, parent: { name: parent.name, used: f.how === 'parent', note: parent.note },
      match: m ? { to: m.to.name, toShown: m.to.traits.shown, tiers: m.to.tiers, mine: i.traits.rounds, theirs: m.to.traits.rounds, likeness: m.likeness, names: m.names, sure: m.sure, next: m.next, used: f.how === 'match' } : null,
      rule: rule ? { word: rule.word, group: rule.group.id } : null,
      ammo: f.how === 'ammo' ? { name: f.note!, part: a.line! } : null,
      older: a.translated ? { map: older!.map, tiers: olderOf(f) } : null,
    };
  }
  const ownItems = [...base.values()].map(({ e, path }) => ({ name: e.name, path, category: e.category, group: placeOf(e, path), tiers: e.tiers, stock: e.nominal?.value ?? null }));
  const ownFamilies = own.flatMap((f): OwnFamily[] => {
    const mine = new Map(ownItems.filter((o) => o.path === f.path).map((o) => [o.name, o])); const out: OwnFamily[] = [];
    for (const x of familiesOf([...mine.keys()], (t) => !!fromWords(t, vocabulary), (a, b) => { const l = likeness(base.get(a.toLowerCase())!.i, base.get(b.toLowerCase())!.i); return !l || (l.distance < 0.02 && l.sameRounds !== false); })) {
      const places = new Map<string, string[]>(); for (const n of x.members) { const o = mine.get(n)!; const k = `${o.category}\0${o.group}`; places.set(k, [...(places.get(k) ?? []), n]); }
      for (const items of places.values()) { const { category, group } = mine.get(items[0]!)!; out.push({ path: f.path, name: items.length === 1 ? items[0]! : x.name, differ: items.length === 1 ? null : x.differ, category, group, items }); }
    }
    return out;
  });
  return { families, own: ownItems, ownFamilies, zones: inOrder(zones), ammo: ammunition.table, why };
}

/** What another run says about the same items, when its evidence is different (the item facts arrived): only the ones whose answer changed. */
export function compareSorting(before: Sorting, after: Sorting): { name: string; path: string; from: Pick<FamilySort, 'category' | 'group' | 'tiers' | 'sure' | 'based'>; to: Pick<FamilySort, 'category' | 'group' | 'tiers' | 'sure' | 'based'> }[] {
  const pick = ({ category, group, tiers, sure, based }: FamilySort) => ({ category, group, tiers, sure, based });
  const was = new Map(before.families.flatMap((f) => f.items.map((i) => [entryKey(i.path, i.name), f] as const)));
  return after.families.flatMap((f) => f.items.flatMap((i) => {
    const b = was.get(entryKey(i.path, i.name)); if (!b) return [];
    const same = b.category === f.category && b.group === f.group && b.sure === f.sure && (b.tiers === null ? f.tiers === null : f.tiers !== null && sameTiers(b.tiers, f.tiers));
    return same ? [] : [{ name: i.name, path: i.path, from: pick(b), to: pick(f) }];
  }));
}
