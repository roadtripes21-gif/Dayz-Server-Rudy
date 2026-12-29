// What the prices part of the service answers (packages/service/src/prices/read.ts).
import { call, type Proposal } from '../api';

export type Measure = 'damage' | 'rate' | 'capacity' | 'bullet' | 'cargo' | 'zoom' | 'energy' | 'water';
export interface OwnPrice { price: number; /** The item it starts from and the owner's top price for that; null: it is his own top price. */ from: { name: string; top: number } | null; by: { measure: Measure; mine: number; theirs: number }[]; guess: boolean }
/** By what players can do there, the traders: buy it, only sell it, get it only as an attachment, or a number Studio does not know. */
export type Ways = Partial<Record<'buy' | 'sell' | 'part' | 'unsure', string[]>>;
/** What a new item and its colours are to the traders, by the name. `not`: the names for which what is said of the whole file is not certain. `clash`: on that trader's own list in another way than the whole file. `follow`: a colour of such an item, itself not on that list. */
export interface Offers { whole: Partial<Record<keyof Ways, { on: string[]; not: string[] }[]>>; alone: { name: string; ways: Ways }[]; clash: { name: string; on: string[] }[]; follow: { name: string; on: string[] }[] }
export interface PriceRow {
  name: string; colours: string[]; differ: 'colours' | 'designs' | null; mod: string | null; /** A loot file has it. */ listed: boolean; /** Null: it is in no Market file. */ now: { low: number; top: number; follow: number } | null; locked: boolean;
  own: OwnPrice | null; theirs: number | null; far: boolean; low: { name: string; top: number } | null; spawns: boolean;
  /** It is in no Market file, and these traders list it, or one of its colours, by itself already. */ onTrader?: string[]; /** What players can do there. Not given for an item without colours that they can buy at every one of them. */ offers?: Offers;
}
export interface PriceCategory { name: string; path: string; rows: PriceRow[]; items: number; onTheirs: number; now: number | null; own: number | null; theirs: number | null; gap: number | null; far: boolean; /** Where new items of it go, and the traders that list that file already. Players can buy its items there, unless `ways` says otherwise. */ into: { name: string; there: boolean; offered: string[]; ways?: Ways } }
export interface PricesData {
  categories: PriceCategory[]; items: number; both: number; far: number; level: number | null; guns: number | null; left: { noKind: number; noPrice: number };
  /** Trader files that could not be read: they may offer anything. */ unreadTraders?: string[]; /** Traders that no line of traders.map places. */ nowhere?: string[]; /** Trader files that share a name: which of them the server reads is not known. */ twins?: string[][];
  /** Market files, and loot files, that could not be read. */ unread: { path: string; message: string }[]; unreadLoot: { path: string; message: string }[]; sources: { facts: { ok: boolean; message?: string }; list: { ok: boolean; message?: string; /** It is there and could not be read. */ unread?: true } };
}
export interface PricesApi { get(): Promise<PricesData> }
export const httpPrices: PricesApi = { get: async () => { const d = await call<PricesData | { /** Why there are none: the map is not known yet. */ cannot: string }>('GET', '/api/prices'); if ('cannot' in d) throw new Error(d.cannot); return d; } };

const OPEN: readonly Proposal['status'][] = ['pending', 'approved', 'stale', 'unconfirmed'];
/** By an item's name in small letters: the open proposal that prices it, made here or on the Traders screen. */
export function waitingPrices(proposals: readonly Proposal[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of proposals) {
    if (!OPEN.includes(p.status)) continue; const r = p.request as { className?: unknown; rows?: unknown };
    if (p.kind === 'market-price' && typeof r.className === 'string') out.set(r.className.toLowerCase(), p.id);
    if (p.kind === 'prices-chosen' && Array.isArray(r.rows)) for (const x of r.rows as { name?: unknown; colours?: unknown }[]) for (const n of [x?.name, ...(Array.isArray(x?.colours) ? x.colours : [])]) out.set(String(n).toLowerCase(), p.id);
  }
  return out;
}
