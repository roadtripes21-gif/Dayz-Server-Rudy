// The two prices for each item, side by side: Studio's own, which starts from what the owner asks today, and the one another server asks. Pure rules; nothing here writes.
// Studio's own never uses the other server's prices. What that server measured of an item (its damage, its rate of fire) may be used. Every name comes from the files (D-016).
import type { ItemList } from '../item-list';
import { closest, likeness, markOf, type Candidate, type Likeness } from '../sorting/match';
import type { SortInput, Sorting } from '../sorting/sort';
import { traitsOf } from '../sorting/traits';
import type { KindInput } from '../sorting/kind';
import { farApart, priceFrom, typical, worthOf, type Compared } from './worth';

/** An item as a Market file has it. */
export interface ShelfItem { name: string; low: number | null; top: number | null; /** Colours without an entry of their own: they follow this price. */ follow: number; locked: boolean }
/** A Market file, without the ones that hold money. */
export interface Shelf { name: string; path: string; items: readonly ShelfItem[]; /** All names in it, colours too, in small letters. */ names: ReadonlySet<string> }

export interface OwnPrice {
  price: number;
  /** The item it starts from and what the owner asks for that at most; null: it is his own top price. */ from: { name: string; top: number } | null;
  /** What it was adjusted for. Nothing: the same price. */ by: Compared[];
  /** The two are not much alike: a guess. */ guess: boolean;
}
export interface PriceRow {
  /** The class the price is written for. */ name: string; /** Its other colours that go with it when it is new. */ colours: string[]; /** What those differ in. */ differ: 'colours' | 'designs' | null; mod: string | null; /** A loot file has it. If not, nothing says whose it is. */ listed: boolean;
  /** What the Market file says now; null: it is in none. */ now: { low: number; top: number; follow: number } | null; /** Its entry is not written safely enough to change. */ locked: boolean;
  own: OwnPrice | null; theirs: number | null;
  /** One of the two is more than three times the other. */ far: boolean;
  /** A gun he sells with the same ammunition, damage and rate of fire costs at least twice as much. */ low: { name: string; top: number } | null;
  /** Some of it spawns on the map now. */ spawns: boolean;
}
export interface PriceCategory { name: string; path: string; rows: PriceRow[]; items: number; onTheirs: number; now: number | null; own: number | null; theirs: number | null; /** Theirs against his own, for a typical item. */ gap: number | null; far: boolean }
export interface Prices {
  categories: PriceCategory[]; items: number; both: number; far: number; level: number | null; guns: number | null;
  /** Mod items without a row: Studio does not know where they belong, or neither price is known. */ left: { noKind: number; noPrice: number };
}
export interface PriceInput { sorting: Sorting; from: SortInput; shelves: readonly Shelf[] }

/** The ending of the Market files Studio makes for new items, beside the file they belong with. */
export const NEW_ENDING = '_Mods';
/** Windows file names ignore case. */
export const isForNew = (name: string): boolean => name.toLowerCase().endsWith(NEW_ENDING.toLowerCase());
/** The Market file a new item stands with on the screen: never the one that was made for new items, when the other is there. */
const homeOf = (name: string, all: ReadonlySet<string>): string => { if (!isForNew(name)) return name; const base = name.slice(0, -NEW_ENDING.length).toLowerCase(); return [...all].find((n) => n.toLowerCase() === base) ?? name; };

interface Sold extends Candidate { top: number; shelf: string }

const ELSEWHERE = 0.35;
/** Alike enough to start from? And is it more than a guess: at least three numbers of the same things agree well. */
function fits(like: Likeness | null, names: number): 'yes' | 'guess' | 'no' {
  if (!like) return names >= 0.45 ? 'guess' : 'no';
  if (like.distance > ELSEWHERE || (like.compared.length < 2 && names < 0.2)) return 'no';
  return like.distance <= 0.16 && like.sameRounds !== false && like.samePlace !== false && like.compared.filter((c) => c.mine !== 0).length >= 3 ? 'yes' : 'guess';
}

export function suggestPrices({ sorting, from, shelves }: PriceInput): Prices {
  const { published } = from; const names = new Set(shelves.map((s) => s.name));
  const entries = new Map(from.files.flatMap((f) => f.entries.map((e) => [e.name.toLowerCase(), e] as const)).reverse());
  const about = new Map<string, { name: string; mod: string | null; group: string | null; stock: number }>();
  for (const o of sorting.own) if (!about.has(o.name.toLowerCase())) about.set(o.name.toLowerCase(), { name: o.name, mod: null, group: o.group, stock: o.stock ?? 0 });
  for (const f of sorting.families) for (const i of f.items) if (!about.has(i.name.toLowerCase())) about.set(i.name.toLowerCase(), { name: i.name, mod: f.mod, group: f.group, stock: i.stock ?? 0 });
  const input = (name: string): KindInput => ({ name, traits: traitsOf(from.factsOf(name), published?.find(name), published), market: [], category: null, mod: null, usages: entries.get(name.toLowerCase())?.usages ?? [] });

  // what the owner sells, as something to start from: one entry with a price, of a known kind
  const sold: Sold[] = []; const inputs = new Map<string, KindInput>();
  for (const s of shelves) for (const i of s.items) {
    const a = about.get(i.name.toLowerCase()); const k = input(a?.name ?? i.name); inputs.set(i.name.toLowerCase(), k);
    if (!i.locked && i.top) sold.push({ ...k, group: a?.group ?? null, tiers: [], stock: a?.stock ?? 0, top: i.top, shelf: s.name });
  }
  const byGroup = new Map<string, Sold[]>(); for (const c of sold) if (c.group !== null) byGroup.set(c.group, [...(byGroup.get(c.group) ?? []), c]);

  /** The same bullet, damage and rate of fire, and yet it costs at least twice as much. The dearest of them. */
  const dearer = (i: KindInput, top: number): PriceRow['low'] => {
    if (!i.traits.gun) return null; const n = i.traits.numbers.list; if (n.damage === undefined || n.rate === undefined) return null;
    const twins = sold.filter((c) => c.traits.gun && c.name !== i.name && c.top >= 2 * top && c.traits.numbers.list.damage === n.damage && near(c.traits.numbers.list.rate, n.rate!) && likeness(i, c)?.sameRounds === true);
    const best = twins.sort((a, b) => likeness(i, a)!.distance - likeness(i, b)!.distance)[0]; return best ? { name: best.name, top: best.top } : null;
  };

  const rows = new Map<string, PriceRow[]>(shelves.map((s) => [s.name, []]));
  for (const s of shelves) for (const i of s.items) {
    const a = about.get(i.name.toLowerCase()); const known = i.low !== null && i.top !== null; const theirs = theirsOf(published, [i.name]);
    const own: OwnPrice | null = known && i.top! > 0 ? { price: i.top!, from: null, by: [], guess: false } : null;
    rows.get(s.name)!.push({ name: a?.name ?? published?.find(i.name)?.className ?? i.name, colours: [], differ: null, mod: a?.mod ?? null, listed: a !== undefined, now: known ? { low: i.low!, top: i.top!, follow: i.follow } : null, locked: i.locked, own, theirs, far: own !== null && theirs !== null && farApart(own.price, theirs), low: own ? dearer(inputs.get(i.name.toLowerCase())!, own.price) : null, spawns: (a?.stock ?? 0) > 0 });
  }

  const inMarket = new Set(shelves.flatMap((s) => [...s.names])); for (const n of from.market.keys()) inMarket.add(n); // also those in a file that holds money, or that cannot be read
  const marks = new Map(from.files.map((f) => [f.path, markOf([...new Set(f.entries.map((e) => e.name))])])); const left = { noKind: 0, noPrice: 0 }; const done = new Set<string>();
  for (const f of sorting.families) {
    const fresh = f.items.filter((i) => { const n = i.name.toLowerCase(); if (inMarket.has(n) || done.has(n)) return false; done.add(n); return true; }); if (!fresh.length) continue; // a mod can list one thing in two spellings, and the Market knows no capitals
    const pool = f.group === null ? undefined : byGroup.get(f.group); const start = pool && startOf(input(fresh[0]!.name), marks.get(f.path) ?? '', pool);
    if (!start) { left.noKind += fresh.length; continue; }
    // the colours of one thing have one price, so where the other server asks different prices they are separate rows
    const parts = new Map<number | null, typeof fresh>(); for (const i of fresh) { const p = theirsOf(published, [i.name]); parts.set(p, [...(parts.get(p) ?? []), i]); }
    const priced = [...parts].filter(([p]) => p !== null); const blank = parts.get(null); if (priced.length && blank) { priced[0]![1] = [...priced[0]![1], ...blank]; }
    for (const [theirs, items] of priced.length ? priced : [[null, fresh] as const]) {
      const own = start.own; if (!own && theirs === null) { left.noPrice += items.length; continue; }
      const inOrder = fresh.filter((i) => items.includes(i)); const [first, ...others] = inOrder;
      rows.get(homeOf(start.shelf, names))!.push({ name: first!.name, colours: others.map((i) => i.name), differ: others.length ? (f.differ === 'colours' ? 'colours' : 'designs') : null, mod: f.mod, listed: true, now: null, locked: false, own, theirs, far: own !== null && theirs !== null && farApart(own.price, theirs), low: null, spawns: items.some((i) => (i.stock ?? 0) > 0) });
    }
  }

  const market = [...rows.values()].flat().filter((r) => r.now); const ratio = (r: PriceRow) => (r.own && r.theirs !== null ? [r.theirs / r.own.price] : []); const gunRow = (r: PriceRow) => inputs.get(r.name.toLowerCase())?.traits.gun === true;
  return {
    categories: shelves.filter((s) => rows.get(s.name)!.length).map((s) => {
      const all = rows.get(s.name)!; const here = all.filter((r) => r.now); const both = here.filter((r) => r.own && r.theirs !== null); const gap = typical(here.flatMap(ratio)); const whole = (all: number[]) => { const t = typical(all); return t === null ? null : Math.ceil(t); };
      return { name: s.name, path: s.path, rows: all, items: s.items.length, onTheirs: here.filter((r) => r.theirs !== null).length, now: whole(here.map((r) => r.now!.top)), own: whole(here.flatMap((r) => (r.own ? [r.own.price] : []))), theirs: whole(here.flatMap((r) => (r.theirs === null ? [] : [r.theirs]))), gap, far: both.length > 0 && gap !== null && (gap > 3 || gap < 1 / 3) };
    }),
    items: shelves.reduce((n, s) => n + s.items.length, 0), both: market.filter((r) => r.own && r.theirs !== null).length, far: [...rows.values()].flat().filter((r) => r.far).length, level: typical(market.flatMap(ratio)), guns: typical(market.filter(gunRow).flatMap(ratio)), left,
  };
}
const near = (a: number | undefined, b: number): boolean => a !== undefined && Math.abs(a - b) <= b * 0.02;

/** What the other server asks, as it is: the lower one where it has two. Whole prices only, so a part is rounded up. */
function theirsOf(list: ItemList | null, names: readonly string[]): number | null {
  for (const n of names) { const p = list?.find(n)?.price; if (p && p.low > 0) return Math.ceil(p.low); }
  return null;
}

/** What a new item starts from, and the Market file it belongs with: the one most of the closest things are in. */
function startOf(i: KindInput, mark: string, pool: readonly Sold[]): { own: OwnPrice | null; shelf: string } | null {
  const m = closest(i, mark, pool); if (!m) return null;
  // what it is made from goes first, when that measures about the same
  const parent = i.traits.parents.map((p) => pool.find((c) => c.name.toLowerCase() === p.name.toLowerCase())).find((c) => c !== undefined); const like = parent ? likeness(i, parent) : null;
  const made = parent && like && like.distance <= 0.16 && like.sameRounds !== false && like.samePlace !== false ? parent : null; const to = made ?? (m.to as Sold);
  const fit = made ? fits(like, 1) : fits(m.likeness, m.names); const near = m.next.names.flatMap((n) => pool.find((c) => c.name === n) ?? []);
  const votes = new Map<string, number>([[to.shelf, 1.5]]); for (const c of near) votes.set(c.shelf, (votes.get(c.shelf) ?? 0) + 1);
  const shelf = fit === 'yes' ? to.shelf : [...votes].sort((a, b) => b[1] - a[1])[0]![0];
  const by = worthOf(i.traits, to.traits); const price = fit === 'no' ? null : priceFrom(to.top, by); return { shelf, own: price === null ? null : { price, from: { name: to.name, top: to.top }, by, guess: fit === 'guess' } };
}
