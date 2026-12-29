// What the stock part of the service answers (packages/service/src/stock) and how the Suggestions screen for loot asks for it.
import type { Start, StockItem, StockMatch } from '@studio/core/src/stock';
import { call } from '../api';
import type { UnreadFile } from '../shell/notKnown';

export type { Start, StockItem, StockMatch };
export interface StockFamily {
  id: string; path: string; /** Null: one of the map's own. */ mod: string | null; name: string; differ: 'colours' | 'designs' | 'all' | null;
  /** Where the Sorting screen puts it. The category in the file is with each item. */ category: string | null; group: string | null; items: StockItem[]; match: StockMatch | null;
  /** How many of its items have only tiers that are no place on the map, and which tiers those are. */ nowhere?: { items: number; tiers: string[] };
}
export interface Total { category: string | null; /** On the map now, all loot files together. */ now: number; /** How much of that is the map's own. */ own: number }
export interface StockData {
  categories: string[]; totals: Total[]; mods: { mod: string; /** Entries in its loot files, as the Sorting screen counts them. */ items: number; start: Start }[]; families: StockFamily[];
  /** Only those that are not 100. */ percents: { path: string; category: string | null; percent: number }[];
  /** How many items the map has itself. */ own: number;
  unread: UnreadFile[]; /** The mods that have a loot file like that. */ unreadMods?: string[]; /** Market files that could not be read, and what that means here (F-696). */ elsewhere?: string[]; sources: Record<'facts' | 'list', { ok: boolean; message?: string }>; doubts: string[];
}
export interface StockApi { get(): Promise<StockData>; own(): Promise<StockFamily[]>; like(names: string[]): Promise<StockMatch | null> }
export const httpStockApi: StockApi = {
  get: () => call('GET', '/api/stock'),
  own: async () => (await call<{ families: StockFamily[] }>('GET', '/api/stock/own')).families,
  like: async (names) => (await call<{ match: StockMatch | null }>('POST', '/api/stock/like', { names })).match,
};
