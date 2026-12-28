// The owner's Market files as the price suggestions and their proposals see them, and the file new items go in. Read only.
import { posix } from 'node:path';
import { isExchangeCategory, isForNew, NEW_ENDING, parseMarketCategory, type MarketCategoryDoc, type Shelf, type TraderDoc } from '@studio/core';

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

/** Which traders have something already, by the names of their files. A trader sells whole Market files, and also items it lists one by one (F-551). */
export interface OnTraders {
  /** Those that offer a whole Market file. */ file(name: string): string[];
  /** Those that list one of these items by itself: once it has a price in the Market, that counts there at once. */ item(...names: string[]): string[];
  /** Trader files that cannot be read. While there is one, nobody can say that no trader has a thing. */ unread: string[];
}
export function onTraders(traders: readonly { path: string; doc: TraderDoc }[]): OnTraders {
  const files = new Map<string, Set<string>>(), items = new Map<string, Set<string>>(); const put = (m: Map<string, Set<string>>, name: string, path: string) => { const k = name.toLowerCase(); const at = m.get(k); if (at) at.add(nameOf(path)); else m.set(k, new Set([nameOf(path)])); };
  // an entry with an odd ending ("Rifles:9") still names the file, as it does on Traders
  for (const { path, doc } of traders) { for (const c of doc.categories) put(files, c.locked ? c.name.split(':')[0]! : c.name, path); for (const i of doc.items) put(items, i.name, path); }
  return { file: (name) => [...(files.get(name.toLowerCase()) ?? [])].sort(), item: (...names) => [...new Set(names.flatMap((n) => [...(items.get(n.toLowerCase()) ?? [])]))].sort(), unread: traders.filter((t) => !t.doc.ok).map((t) => t.path) };
}
