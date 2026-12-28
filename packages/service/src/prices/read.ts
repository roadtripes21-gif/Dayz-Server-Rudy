// Works out the two prices for every item, from the sorting (what an item is) and the owner's Market files, and keeps the answer until one of them changes. Read only.
import { suggestPrices, type Prices } from '@studio/core';
import type { Workspace } from '../api/workspace';
import type { LookupFiles } from '../lookup/items';
import { sharedReader, type SortingNow } from '../sorting/read';
import { fileForNew, marketFile, onTraders, shelvesOf } from './shelves';

type Category = Prices['categories'][number];
export interface PricesNow extends Omit<Prices, 'categories'> {
  categories: (Omit<Category, 'rows'> & { rows: (Category['rows'][number] & { /** In no Market file, and these traders list it, or one of its colours, by itself already: its price counts there at once. */ onTrader?: string[] })[]; /** Where its new items go, and the traders that offer that file already: there a new item is on sale at once. */ into: { name: string; there: boolean; offered: string[] } })[];
  /** Trader files that could not be read: they may offer anything. */ unreadTraders: string[];
  /** Market files that could not be read, with the reason. */ unread: { path: string; message: string }[]; /** Loot files that could not: their items are missing here. */ unreadLoot: SortingNow['unread'];
  sources: SortingNow['sources'];
}

export class PriceReader {
  private last: { of: SortingNow; prices: Prices } | null = null;
  constructor(private ws: Workspace, private files: LookupFiles) {}

  async now(): Promise<PricesNow> {
    const { ws } = this; const of = await sharedReader(ws, this.files).now(); const m = await ws.marketDocs(); const files = m.paths.map((path, i) => marketFile(path, m.bufs[i]!)); // the sorting is worked out again when a Market file changes, so its answer stands for them too
    if (this.last?.of !== of) this.last = { of, prices: suggestPrices({ sorting: of.sorting, from: of.input, shelves: shelvesOf(files) }) };
    const { prices } = this.last; const on = onTraders(await ws.traderDocs());
    return {
      ...prices, sources: of.sources, unreadTraders: on.unread, unreadLoot: of.unread, unread: files.filter((f) => !f.doc.ok).map((f) => ({ path: f.path, message: f.doc.issues[0]?.message ?? 'It could not be read.' })),
      categories: prices.categories.map((c) => { const into = fileForNew(files, files.find((f) => f.path === c.path)!); return { ...c, rows: c.rows.map((r) => { const onTrader = r.now || r.locked ? [] : on.item(r.name, ...r.colours); return onTrader.length ? { ...r, onTrader } : r; }), into: { name: into.name, there: into.there !== null, offered: on.file(into.name) } }; }),
    };
  }
}
