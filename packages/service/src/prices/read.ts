// Works out the two prices for every item, from the sorting (what an item is) and the owner's Market files, and keeps the answer until one of them changes. Read only.
import { suggestPrices, type Prices } from '@studio/core';
import type { Workspace } from '../api/workspace';
import type { LookupFiles } from '../lookup/items';
import { sharedReader, type SortingNow } from '../sorting/read';
import { fileForNew, marketFile, onTraders, shelvesOf, type Offers, type Ways } from './shelves';

type Category = Prices['categories'][number];
export interface PricesNow extends Omit<Prices, 'categories'> {
  categories: (Omit<Category, 'rows'> & { rows: (Category['rows'][number] & { /** In no Market file, and these traders list it, or one of its colours, by itself already: its price counts there at once. */ onTrader?: string[]; /** What players can do there, by the name (F-600, F-660). Not given for an item without colours that they can buy at every one of them. */ offers?: Offers })[]; /** Where its new items go, and the traders that list that file already. Players can buy its items there, unless `ways` says otherwise. */ into: { name: string; there: boolean; offered: string[]; ways?: Ways } })[];
  /** Trader files that could not be read: they may offer anything. */ unreadTraders: string[]; /** Traders that no line of traders.map places, where that is known (F-603). */ nowhere?: string[]; /** Trader files that share a name (F-663). */ twins?: string[][];
  /** Market files that could not be read, with the reason. */ unread: { path: string; message: string }[]; /** Loot files that could not: their items are missing here. */ unreadLoot: SortingNow['unread'];
  sources: SortingNow['sources'];
}

export class PriceReader {
  private last: { of: SortingNow; prices: Prices } | null = null;
  constructor(private ws: Workspace, private files: LookupFiles) {}

  async now(): Promise<PricesNow> {
    const { ws } = this; const of = await sharedReader(ws, this.files).now(); const m = await ws.marketDocs(); const files = m.paths.map((path, i) => marketFile(path, m.bufs[i]!)); // the sorting is worked out again when a Market file changes, so its answer stands for them too
    if (this.last?.of !== of) this.last = { of, prices: suggestPrices({ sorting: of.sorting, from: of.input, shelves: shelvesOf(files) }) };
    const { prices } = this.last; const on = onTraders(await ws.traderDocs(), await ws.tradersMaps());
    return {
      ...prices, sources: of.sources, unreadTraders: on.unread, ...(on.nowhere?.length ? { nowhere: on.nowhere } : {}), ...(on.twins.length ? { twins: on.twins } : {}), unreadLoot: of.unread, unread: files.filter((f) => !f.doc.ok).map((f) => ({ path: f.path, message: f.doc.issues[0]?.message ?? 'It could not be read.' })),
      categories: prices.categories.map((c) => {
        const into = fileForNew(files, files.find((f) => f.path === c.path)!); const ways: Ways = Object.fromEntries(Object.entries(on.ways(into.name, []).whole).map(([w, all]) => [w, all.flatMap((x) => x.on)])); const other = (of: object) => Object.keys(of).some((w) => w !== 'buy');
        const rows = c.rows.map((r) => {
          const names = [r.name, ...r.colours]; const onTrader = r.now || r.locked ? [] : on.item(...names); if (!onTrader.length) return r;
          const offers = on.ways(into.name, [r]); return { ...r, onTrader, ...(r.colours.length || offers.clash.length || offers.alone.some((a) => other(a.ways)) ? { offers } : {}) };
        });
        return { ...c, rows, into: { name: into.name, there: into.there !== null, offered: on.file(into.name), ...(other(ways) ? { ways } : {}) } };
      }),
    };
  }
}
