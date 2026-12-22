// SYNTHETIC trader, zone and market data in the exact shape of the service (GR-033: labelled, not real server data).
import type { MarketData, MarketItemRow, Proposal, TraderFile, TradersMapData, TraderToday, TraderZoneRow } from '../src/api';
import { fakeApi, type FakeApi } from './fixtures';

const BASE = 'server-copy/mods/Demo';
export const MAP = `${BASE}/traders/traders.map`;

export const marketItem = (className: string, minPrice: number | null, maxPrice: number | null, o: Partial<MarketItemRow> = {}): MarketItemRow => ({
  className, file: `${BASE}/Market/Demo_Rifles.json`, minPrice, maxPrice, itemSellPercent: -1, locked: null, typesMatch: true, exchange: false,
  variants: { following: 0, own: 0 }, typesFile: 'server-copy/mods/Demo Guns/types.xml', ...o,
});
export const zoneRow = (o: Partial<TraderZoneRow> = {}): TraderZoneRow => ({
  path: `${BASE}/traderzones/Harbour.json`, name: 'Demo Harbour', ok: true, issues: [], position: [100, 2, 300], radius: 150, buyPercent: 100, sellPercent: -1, ...o,
});

export const market = (): MarketData => ({
  globalSellPercent: 75, settingsOk: true, warnings: [], typesDuplicates: ['Demo_Twice'],
  categoryFiles: [`${BASE}/Market/Demo_Medical.json`, `${BASE}/Market/Demo_Rifles.json`],
  items: [
    marketItem('demo_fixed', 500, 500, { variants: { following: 2, own: 1 } }),
    marketItem('demo_range', 600, 900),
    marketItem('demo_dup', 1, 1, { locked: 'duplicate-classname' }),
    marketItem('demo_orphan', 40, 40, { typesMatch: false, typesFile: null, file: `${BASE}/Market/Demo_Medical.json` }),
  ],
});
export const TODAY: TraderToday = { currencies: ['expansionbanknotehryvnia'], minReputation: 0, maxReputation: 2147483647, faction: '', questId: -1 };
const entry = (raw: string, name: string, mode: number | null) => ({ raw, name, mode, locked: false, reason: null });
export const traders = (): TraderFile[] => [
  { path: `${BASE}/traders/Armourer.json`, file: 'Armourer', ok: true, issues: [], displayName: '#STR_DEMO_ARMOURER',
    categories: [entry('Demo_Rifles', 'Demo_Rifles', null), entry('Demo_Medical:3', 'Demo_Medical', 3), entry('Demo_Missing', 'Demo_Missing', null)],
    items: [entry('demo_key', 'demo_key', 0)], today: TODAY },
  { path: `${BASE}/traders/Medic.json`, file: 'Medic', ok: true, issues: [], displayName: 'Demo Medic', categories: [entry('Demo_Medical', 'Demo_Medical', 2)], items: [], today: { currencies: null, minReputation: null, maxReputation: null, faction: null, questId: null } },
];
export const zones = (): TraderZoneRow[] => [
  zoneRow(),
  zoneRow({ path: `${BASE}/traderzones/World.json`, name: 'World Trader Zone', position: [7500, 0, 7500], radius: 15000 }),
];
export const tradersMap = (): TradersMapData => ({
  path: MAP, ok: true, issues: [], entries: [
    { index: 0, name: 'ExpansionTraderDemo.Armourer', position: [110.5, 2, 310], locked: null, clothes: ['GorkaEJacket_Flat', 'HikingBoots_Black'] },
    { index: 1, name: 'ExpansionTraderDemo.Medic', position: [9000, 2, 9000], locked: null, clothes: [] },
  ],
});

export interface TradersApi extends FakeApi { sent: Record<string, unknown>[] }
/** A fake service: proposals are numbered P-0101 on and show up in listProposals, like the real one. */
export function fakeTradersApi(over: Partial<FakeApi> = {}, opts: { empty?: boolean } = {}): TradersApi {
  const sent: Record<string, unknown>[] = [];
  const made: Proposal[] = [];
  const api = fakeApi({
    getMarket: async () => market(),
    getTraders: async () => traders(),
    getZones: async () => (opts.empty ? zones().slice(1) : zones()),
    listTradersMaps: async () => (opts.empty ? [] : [MAP]),
    getTradersMap: async () => tradersMap(),
    getNewPlaces: async () => (opts.empty ? { zoneFolder: `${BASE}/traderzones`, zoneProblem: null, tradersMap: null, tradersMapNew: 'server-copy/mpmissions/demo.map/expansion/traders/traders.map', tradersMapProblem: null }
      : { zoneFolder: `${BASE}/traderzones`, zoneProblem: null, tradersMap: MAP, tradersMapNew: null, tradersMapProblem: null }),
    checkTraderOffer: async (file) => ({ file, ok: true, issues: [], lines: [] }),
    listProposals: async () => made,
    createProposal: async (request) => {
      sent.push(request);
      const id = `P-0${100 + sent.length}`;
      const p: Proposal = { id, kind: String(request.kind), status: 'pending', summary: '', request, preview: { fields: [], bytes: [], notes: [], warnings: [] },
        revision: 'r1', requiresConfirmation: false, confirmed: false, batch: null, conflictsWith: [], createdAt: '', updatedAt: '' };
      made.push(p);
      return p;
    },
    ...over,
  });
  return Object.assign(api, { sent });
}
