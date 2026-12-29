// The owner's Market files as the price suggestions and their proposals see them, and the file new items go in. Read only.
import { posix } from 'node:path';
import { isExchangeCategory, isForNew, NEW_ENDING, parseMarketCategory, type MarketCategoryDoc, type Shelf, type TraderDoc, traderFileOf, type TradersMapDoc, type Way, wayOf } from '@studio/core';

export interface MarketFile { path: string; name: string; buf: Uint8Array; doc: MarketCategoryDoc; /** It holds what players pay with. */ money: boolean }
export const nameOf = (path: string): string => posix.basename(path).replace(/\.json$/i, '');

export const marketFile = (path: string, buf: Uint8Array): MarketFile => ({ path, name: nameOf(path), buf, doc: parseMarketCategory(buf), money: isExchangeCategory(buf) });

/** The files that hold goods, and can be read. An item that is in two files is locked in both: which of them the game uses is not known. */
export function shelvesOf(files: readonly MarketFile[]): Shelf[] {
  const times = new Map<string, number>(); for (const f of files) for (const n of new Set(f.doc.items.map((i) => i.className.toLowerCase()))) times.set(n, (times.get(n) ?? 0) + 1);
  return files.filter((f) => f.doc.ok && !f.money).map((f) => ({
    name: f.name, path: f.path, names: new Set(f.doc.items.flatMap((i) => [i.className, ...i.variants]).map((n) => n.toLowerCase())),
    items: f.doc.items.map((i) => ({ name: i.className, low: i.min?.value ?? null, top: i.max?.value ?? null, follow: i.variants.filter((v) => !times.has(v.toLowerCase())).length, locked: !!i.locked || times.get(i.className.toLowerCase())! > 1 })),
  }));
}

/**
 * Where new items of a category go: a file of their own beside it. Traders offer whole Market files, so in the category's own file a new item would be on sale at once, and the owner agreed to
 * adding items on condition that nothing is sold until he puts it on a trader (25 Dec 2026, answer 5 on the screens). `there`: it is in the working copy already.
 */
export function fileForNew(files: readonly MarketFile[], home: MarketFile): { path: string; name: string; there: MarketFile | null } {
  if (isForNew(home.name)) return { path: home.path, name: home.name, there: home };
  const name = home.name + NEW_ENDING; const path = posix.join(posix.dirname(home.path), `${name}.json`); const there = files.find((f) => f.path.toLowerCase() === path.toLowerCase()) ?? null; // Windows file names ignore case
  return there ? { path: there.path, name: there.name, there } : { path, name, there: null };
}

/** By what players can do with it there, the traders that list a thing, by the names of their files. */
export type Ways = Partial<Record<Way, string[]>>;
/** What a new item and its colours are to the traders. One answer, that the proposal and "Why?" both speak from (F-660). */
export interface Offers {
  /** The traders that list the whole file. `not`: the names among those asked about for which that is not certain, because of `clash` or `follow`; a trader where that goes for every name is not here at all. */ whole: Partial<Record<Way, { on: string[]; not: string[] }[]>>;
  /** Those that list one of the names by itself, and nothing says otherwise. */ alone: { name: string; ways: Ways }[];
  /** Where a trader lists the file in one way and the name by itself in another, which of the two counts is not known (V-005). */ clash: { name: string; on: string[] }[];
  /** A colour that is not on that trader's own list, while its item is under `clash` there: whether a colour goes with its item is not known either. */ follow: { name: string; on: string[] }[];
}
/** Which traders have something already, by the names of their files; by the whole path where two traders' files have the same name. A trader lists whole Market files, and also items one by one (F-551); the number behind each says whether players can buy it at all (F-600). */
export interface OnTraders {
  /** Those that list a whole Market file. */ file(name: string): string[];
  /** Those that list one of these items by itself: once it has a price in the Market, that counts there at once. */ item(...names: string[]): string[];
  /** The same two, with what players can do there, for these items and their colours. */ ways(file: string, of: readonly { name: string; colours: readonly string[] }[]): Offers;
  /** Those no line of traders.map places, so players do not meet them: named as above. Null: that is not known, because there is no traders.map, not every line of it can be read, or another file can place traders too (F-603). */ nowhere: string[] | null;
  /** Trader files that share a name, together, by the whole path: a mod can bring an example, and nobody knows which of them the server reads (F-605, F-663). */ twins: string[][];
  /** Trader files that cannot be read. While there is one, nobody can say that no trader has a thing. */ unread: string[];
}
type Listed = Map<string, Map<string, Way>>;
export function onTraders(traders: readonly { path: string; doc: TraderDoc }[], maps: readonly TradersMapDoc[] | null): OnTraders {
  const files: Listed = new Map(), items: Listed = new Map(); const none: ReadonlyMap<string, Way> = new Map(); const times = new Map<string, number>(); const key = (path: string) => nameOf(path).toLowerCase(); for (const { path } of traders) times.set(key(path), (times.get(key(path)) ?? 0) + 1);
  const label = (path: string) => (times.get(key(path))! > 1 ? path : nameOf(path));
  const placed = maps?.length && maps.every((m) => m.ok && !m.entries.some((e) => e.locked)) ? new Set(maps.flatMap((m) => m.entries.map((e) => traderFileOf(e.name)?.toLowerCase()))) : null;
  const put = (m: Listed, name: string, path: string, way: Way) => { const k = name.toLowerCase(); const at = m.get(k) ?? new Map<string, Way>(); m.set(k, at); const by = label(path); const had = at.get(by); at.set(by, had && had !== way ? 'unsure' : way); };
  // an entry with an odd ending ("Rifles:9") still names the file, as it does on Traders
  for (const { path, doc } of traders) { for (const c of doc.categories) put(files, c.locked ? c.name.split(':')[0]! : c.name, path, wayOf(c)); for (const i of doc.items) put(items, i.name, path, wayOf(i)); }
  const at = (m: Listed, name: string) => m.get(name.toLowerCase()) ?? none;
  const grouped = (of: Iterable<[string, Way]>): Ways => { const out: Ways = {}; for (const [by, way] of [...of].sort((a, b) => (a[0] < b[0] ? -1 : 1))) (out[way] ??= []).push(by); return out; };
  return {
    file: (name) => [...at(files, name).keys()].sort(), item: (...names) => [...new Set(names.flatMap((n) => [...at(items, n).keys()]))].sort(), unread: traders.filter((t) => !t.doc.ok).map((t) => t.path),
    twins: [...times].filter(([, n]) => n > 1).map(([k]) => traders.filter((t) => key(t.path) === k).map((t) => t.path).sort()),
    nowhere: placed && traders.filter((t) => !placed.has(key(t.path))).map((t) => label(t.path)).sort(),
    ways(file, of) {
      const listed = at(files, file); const names = of.flatMap((i) => [i.name, ...i.colours]); const itemOf = new Map(of.flatMap((i) => i.colours.map((c) => [c, i.name])));
      const differs = (name: string, by: string) => { const own = at(items, name).get(by); return own !== undefined && listed.has(by) && listed.get(by) !== own; };
      const follows = (name: string, by: string) => itemOf.has(name) && !at(items, name).has(by) && differs(itemOf.get(name)!, by); const where = (is: typeof differs) => names.flatMap((name) => { const on = [...listed.keys()].filter((by) => is(name, by)).sort(); return on.length ? [{ name, on }] : []; });
      const whole: Offers['whole'] = {};
      for (const [by, way] of [...listed].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
        const not = names.filter((n) => differs(n, by) || follows(n, by)); if (names.length && not.length === names.length) continue;
        const groups = (whole[way] ??= []); const same = groups.find((g) => g.not.join() === not.join()); if (same) same.on.push(by); else groups.push({ on: [by], not });
      }
      return { whole, alone: names.flatMap((name) => { const own = [...at(items, name)].filter(([by]) => !differs(name, by)); return own.length ? [{ name, ways: grouped(own) }] : []; }), clash: where(differs), follow: where(follows) };
    },
  };
}
