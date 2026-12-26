// The owner's Market files as the price suggestions and their proposals see them, and the file new items go in. Read only.
import { posix } from 'node:path';
import { isExchangeCategory, NEW_ENDING, parseMarketCategory, type MarketCategoryDoc, type Shelf } from '@studio/core';
import type { Workspace } from '../api/workspace';

export interface MarketFile { path: string; name: string; buf: Uint8Array; doc: MarketCategoryDoc; /** It holds what players pay with. */ money: boolean }
export const nameOf = (path: string): string => posix.basename(path).replace(/\.json$/i, '');

export async function marketFiles(ws: Workspace): Promise<MarketFile[]> {
  const m = await ws.marketDocs(); return m.paths.map((path, i) => ({ path, name: nameOf(path), buf: m.bufs[i]!, doc: m.docs[i]!, money: isExchangeCategory(m.bufs[i]!) }));
}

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
  if (home.name.endsWith(NEW_ENDING)) return { path: home.path, name: home.name, there: home };
  const name = home.name + NEW_ENDING; const path = posix.join(posix.dirname(home.path), `${name}.json`); const there = files.find((f) => f.path.toLowerCase() === path.toLowerCase()) ?? null; // Windows file names ignore case
  return there ? { path: there.path, name: there.name, there } : { path, name, there: null };
}

/** The traders that offer a whole Market file, by the names of their files. */
export async function offering(ws: Workspace): Promise<(name: string) => string[]> {
  const docs = await ws.traderDocs(); return (name) => docs.filter((t) => t.doc.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())).map((t) => nameOf(t.path)).sort();
}
