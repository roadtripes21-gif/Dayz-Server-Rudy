// Works out the two prices for every item, from the sorting (what an item is) and the owner's Market files, and keeps the answer until one of them changes. Read only.
import { suggestPrices, type Prices, type Way } from '@studio/core';
import type { Workspace } from '../api/workspace';
import type { LookupFiles } from '../lookup/items';
import { sharedReader, type SortingNow } from '../sorting/read';
import { fileForNew, marketFile, onTraders, shelvesOf, type Ways } from './shelves';

type Category = Prices['categories'][number];
export interface PricesNow extends Omit<Prices, 'categories'> {
  categories: (Omit<Category, 'rows'> & { rows: (Category['rows'][number] & { /** In no Market file, and these traders list it, or one of its colours, by itself already: its price counts there at once. */ onTrader?: string[]; /** What players can do there, unless they can buy it at every one of them (F-600). */ ways?: Ways; /** Traders that list one of them by itself in another way than the whole file: which of the two counts is not known. `every`: those where that goes for each of them, so that nothing can be said about the file. */ clash?: { on: string[]; every: string[] } })[]; /** Where its new items go, and the traders that list that file already. Players can buy its items there, unless `ways` says otherwise. */ into: { name: string; there: boolean; offered: string[]; ways?: Ways } })[];
  /** Trader files that could not be read: they may offer anything. */ unreadTraders: string[]; /** Traders that no line of traders.map places, where that is known (F-603). */ nowhere?: string[];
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
      ...prices, sources: of.sources, unreadTraders: on.unread, ...(on.nowhere?.length ? { nowhere: on.nowhere } : {}), unreadLoot: of.unread, unread: files.filter((f) => !f.doc.ok).map((f) => ({ path: f.path, message: f.doc.issues[0]?.message ?? 'It could not be read.' })),
      categories: prices.categories.map((c) => {
        const into = fileForNew(files, files.find((f) => f.path === c.path)!); const { whole } = on.ways(into.name, []); const unlessBuy = (ways: Ways) => (Object.keys(ways).some((w) => w !== 'buy') ? { ways } : {});
        const rows = c.rows.map((r) => {
          const names = [r.name, ...r.colours]; const onTrader = r.now || r.locked ? [] : on.item(...names); if (!onTrader.length) return r;
          const { alone, clash } = on.ways(into.name, names); const ways: Ways = {}; for (const a of alone) for (const [w, by] of Object.entries(a.ways) as [Way, string[]][]) ways[w] = [...new Set([...(ways[w] ?? []), ...by])].sort();
          if (!clash.length) return { ...r, onTrader, ...unlessBuy(ways) };
          const at = [...new Set(clash.flatMap((x) => x.on))].sort(); return { ...r, onTrader, ways, clash: { on: at, every: at.filter((t) => names.every((n) => clash.some((x) => x.name === n && x.on.includes(t)))) } };
        });
        return { ...c, rows, into: { name: into.name, there: into.there !== null, offered: on.file(into.name), ...unlessBuy(whole) } };
      }),
    };
  }
}
