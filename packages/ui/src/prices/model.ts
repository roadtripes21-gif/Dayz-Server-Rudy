// Which price is used for each item, from what the owner chose for its category and typed himself, and what is sent. No React.
import type { Measure, PriceCategory, PriceRow } from './api';

export type Pick = 'own' | 'theirs';
export interface Draft {
  /** By category (its file). Nothing here: left as it is. */ picks: Readonly<Record<string, Pick>>;
  /** By category and item: what the owner typed. Nothing typed: that item is left out. */ typed: Readonly<Record<string, string>>;
  /** Categories where he also wants the new items that are left out at first. */ extra: ReadonlySet<string>;
}
export const EMPTY: Draft = { picks: {}, typed: {}, extra: new Set() };
export const MAX_PRICE = 2_147_483_647;
export const keyOf = (c: PriceCategory, r: PriceRow): string => `${c.path}\0${r.name}`;
const pathOf = (key: string): string => key.split('\0')[0]!;

/** In no Market file yet. One that is there, but whose price cannot be read, is locked. */
export const isNew = (r: PriceRow): boolean => !r.now && !r.locked;

/** The price the owner typed: spaces and commas between the figures are fine. Null: no price. */
export function typedPrice(text: string): number | null { const t = text.replace(/(?<=\d)[ ,](?=\d{3}(\D|$))/g, '').trim(); const v = /^\d+$/.test(t) ? Number(t) : NaN; return v <= MAX_PRICE ? v : null; }

/** Why a new item does not go along with its category by itself: Studio's price for it is a guess, or it does not spawn on the map. */
export function leftOut(r: PriceRow, pick: Pick): 'guess' | 'stock' | null { return !isNew(r) || (pick === 'own' ? r.own?.price : r.theirs) == null ? null : !r.spawns ? 'stock' : pick === 'own' && r.own!.guess ? 'guess' : null; }

export interface Use { price: number; from: Pick | 'typed' }
/** The price that will be used for an item; null: it is left as it is. */
export function useOf(c: PriceCategory, r: PriceRow, d: Draft): Use | null {
  if (r.locked) return null; const typed = d.typed[keyOf(c, r)]; if (typed !== undefined) { const price = typedPrice(typed); return price === null ? null : { price, from: 'typed' }; }
  const pick = d.picks[c.path]; if (!pick || (leftOut(r, pick) && !d.extra.has(c.path))) return null;
  if (pick === 'theirs' && r.theirs !== null) return { price: r.theirs, from: 'theirs' };
  // where the other server has no price, the owner's own one is made fixed. A new item is only added at the price that was chosen
  return r.own && (pick === 'own' || r.now) ? { price: r.own.price, from: 'own' } : null;
}
/** It is that price already. */
export const unchanged = (r: PriceRow, u: Use): boolean => r.now !== null && r.now.low === u.price && r.now.top === u.price;
export const wrongText = (c: PriceCategory, r: PriceRow, d: Draft): boolean => { const t = d.typed[keyOf(c, r)]; return !r.locked && t !== undefined && t.trim() !== '' && typedPrice(t) === null; };

export type Waiting = ReadonlyMap<string, string>;
export const waitsIn = (w: Waiting | null, r: PriceRow): string | null => { if (w) for (const n of [r.name, ...r.colours]) { const id = w.get(n.toLowerCase()); if (id) return id; } return null; };

/** The proposal this item waits for: its own, or one that adds other new items of its category. Two of those would change the same file, so he could approve only one. */
export function heldBy(w: Waiting | null, c: PriceCategory, r: PriceRow): { id: string; own: boolean } | null {
  const id = waitsIn(w, r); if (id) return { id, own: true }; if (!w?.size || !isNew(r)) return null;
  for (const x of c.rows) { const other = isNew(x) ? waitsIn(w, x) : null; if (other) return { id: other, own: false }; } return null;
}

export interface Job { path: string; name: string; request: Record<string, unknown>; items: number; fresh: number; done: string[] }
/** The items a send of this category decides, sent or left out: what he typed for them is dropped then. Not those that wait for another proposal, not those that are locked, and not those that are not here now. */
export const decided = (c: PriceCategory, waiting: Waiting | null): string[] => c.rows.filter((r) => !r.locked && !heldBy(waiting, c, r)).map((r) => keyOf(c, r));
/** One proposal for each category in which something would change. */
export function jobsOf(all: readonly PriceCategory[], d: Draft, waiting: Waiting | null): Job[] {
  return all.flatMap((c) => {
    if (!isChosen(c, d)) return []; const rows = c.rows.flatMap((r) => { const u = heldBy(waiting, c, r) ? null : useOf(c, r, d); return u && !unchanged(r, u) ? [{ name: r.name, price: u.price, from: u.from, ...(u.from === 'own' && r.own!.guess ? { guess: true } : {}), ...(r.now ? {} : { colours: r.colours }) }] : []; });
    return rows.length ? [{ path: c.path, name: c.name, request: { kind: 'prices-chosen', file: c.path, rows }, items: rows.length, fresh: rows.filter((r) => 'colours' in r).length, done: decided(c, waiting) }] : [];
  });
}
export const typedIn = (c: PriceCategory, d: Draft): boolean => c.rows.some((r) => d.typed[keyOf(c, r)] !== undefined);
export const isChosen = (c: PriceCategory, d: Draft): boolean => d.picks[c.path] !== undefined || typedIn(c, d);
export const wrongTexts = (all: readonly PriceCategory[], d: Draft, waiting: Waiting | null): number => all.reduce((n, c) => n + c.rows.filter((r) => wrongText(c, r, d) && !heldBy(waiting, c, r)).length, 0);
/** How many categories he chose or typed in, also those that cannot be read at the moment. */
export const unsentIn = (d: Draft): number => new Set([...Object.keys(d.picks), ...Object.keys(d.typed).map(pathOf)]).size;

const without = <T,>(o: Readonly<Record<string, T>>, drop: (key: string) => boolean): Record<string, T> => Object.fromEntries(Object.entries(o).filter(([k]) => !drop(k)));
/** An emptied box says "leave this one out" of the price chosen for its category: without one it says nothing, so it is no choice. */
const tidy = (d: Draft): Draft => ({ ...d, typed: without(d.typed, (k) => !d.typed[k]!.trim() && !d.picks[pathOf(k)]) });
export const pick = (d: Draft, path: string, p: Pick | null): Draft => tidy({ ...d, picks: { ...without(d.picks, (k) => k === path), ...(p ? { [path]: p } : {}) }, extra: p ? d.extra : new Set([...d.extra].filter((x) => x !== path)) });
/** One price for every category that has it. What he typed himself always stays. */
export const pickAll = (d: Draft, all: readonly PriceCategory[], p: Pick | null): Draft => tidy({ ...d, picks: p ? Object.fromEntries(all.filter((c) => c.rows.some((r) => (p === 'own' ? r.own : r.theirs) !== null)).map((c) => [c.path, p])) : {}, extra: p ? d.extra : new Set() });
export const type = (d: Draft, key: string, text: string | null): Draft => tidy({ ...d, typed: { ...without(d.typed, (k) => k === key), ...(text === null ? {} : { [key]: text }) } });
/** Its proposal is made: of this category only what it does not decide is unsent still. */
export const sentOff = (d: Draft, path: string, done: readonly string[]): Draft => tidy({ picks: without(d.picks, (k) => k === path), typed: without(d.typed, (k) => done.includes(k)), extra: new Set([...d.extra].filter((x) => x !== path)) });
/** What he chose or typed for something that he cannot price here now: a file or the list cannot be read, the item is grouped another way, or it is locked. It is never dropped without a word:
    the page names it, and he forgets it himself. */
export function away(d: Draft, all: readonly PriceCategory[]): { picks: string[]; typed: string[] } {
  const paths = new Set(all.map((c) => c.path)), keys = new Set(all.flatMap((c) => c.rows.filter((r) => !r.locked).map((r) => keyOf(c, r)))); return { picks: Object.keys(d.picks).filter((k) => !paths.has(k)), typed: Object.keys(d.typed).filter((k) => !keys.has(k)) };
}
export function forget(d: Draft, what: { picks: string[]; typed: string[] }): Draft { return tidy({ extra: new Set([...d.extra].filter((x) => !what.picks.includes(x))), picks: without(d.picks, (k) => what.picks.includes(k)), typed: without(d.typed, (k) => what.typed.includes(k)) }); }
/** Those in words: a category by its file's name, an item by its own. */
export const awayText = (d: Draft, a: { picks: string[]; typed: string[] }): string => {
  const names = [...a.typed.filter((k) => d.typed[k]!.trim()).map((k) => `your price for ${k.split('\0')[1]}`), ...a.picks.map((p) => `your choice for ${p.split('/').pop()!.replace(/\.json$/i, '')}`)]; const more = names.length - 3;
  return names.length ? `${names.slice(0, 3).join(', ')}${more > 0 ? ` and ${money(more)} more` : ''}` : '';
};

export const FEW = 6;
/** What an open category shows first: a few items he sells, and one or two new ones when there are any. */
export function firstRows(c: PriceCategory): PriceRow[] { const old = c.rows.filter((r) => !isNew(r)), fresh = c.rows.filter(isNew); const n = Math.min(fresh.length, Math.max(2, FEW - old.length)); return [...old.slice(0, FEW - n), ...fresh.slice(0, n)]; }

export const money = (v: number): string => v.toLocaleString('en-GB');
export const times = (v: number): string => `${v >= 100 ? money(Math.round(v)) : v >= 0.095 ? v.toFixed(1) : v.toFixed(2)}×`;
export const gapOf = (r: PriceRow): number | null => (r.own && r.theirs !== null && r.own.price ? r.theirs / r.own.price : null);
export const nowText = (r: PriceRow): string => (r.locked && !r.now ? 'cannot be read' : !r.now ? 'not in your market' : r.now.low === r.now.top ? money(r.now.top) : `${money(r.now.low)} to ${money(r.now.top)}`);
export const coloursText = (r: PriceRow): string | null => (r.now ? (r.now.follow ? `${money(r.now.follow + 1)} colours, one price` : null) : r.colours.length ? `${money(r.colours.length + 1)} ${r.differ ?? 'colours'}, one price` : null);
export const ownText = (r: PriceRow): string => (!r.own ? '' : !r.own.from ? 'your top price' : `from the ${r.own.from.name}${r.own.by.length ? ' and its stats' : ''}`);
export const MEASURES: Record<Measure, string> = { damage: 'Damage', rate: 'Rounds a minute', capacity: 'Rounds it holds', bullet: 'Bullet protection', cargo: 'Room inside', zoom: 'Zoom', energy: 'Energy', water: 'Water' };
