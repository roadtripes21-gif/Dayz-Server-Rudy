// Made-up trader prices, as GET /api/prices answers them. No price or item here is anyone's.
import type { PriceCategory, PriceRow, PricesApi, PricesData } from '../src/prices/api';

export const priceRow = (name: string, o: Partial<PriceRow> = {}): PriceRow => ({ name, colours: [], differ: null, mod: null, listed: true, now: { low: 100, top: 200, follow: 0 }, locked: false, own: { price: 200, from: null, by: [], guess: false }, theirs: 300, far: false, low: null, spawns: true, ...o });
export const newRow = (name: string, own: number | null, o: Partial<PriceRow> = {}): PriceRow => priceRow(name, { mod: 'Demo Guns', now: null, own: own === null ? null : { price: own, from: { name: 'Demo_Rifle', top: 200 }, by: [{ measure: 'damage', mine: 90, theirs: 60 }, { measure: 'rate', mine: 600, theirs: 600 }], guess: false }, ...o });
export const category = (name: string, rows: PriceRow[], o: Partial<PriceCategory> = {}): PriceCategory => ({ name, path: `mods/Demo/Market/${name}.json`, rows, items: rows.filter((r) => r.now).length, onTheirs: rows.filter((r) => r.now && r.theirs !== null).length, now: 200, own: 200, theirs: 300, gap: 1.5, far: false, into: { name: `${name}_Mods`, there: false, offered: [] }, ...o });
export const pricesData = (categories: PriceCategory[], o: Partial<PricesData> = {}): PricesData => ({ categories, items: categories.reduce((n, c) => n + c.items, 0), both: categories.reduce((n, c) => n + c.onTheirs, 0), far: 1, level: 1.5, guns: 6.2, left: { noKind: 0, noPrice: 0 }, unread: [], unreadLoot: [], sources: { facts: { ok: true }, list: { ok: true } }, ...o });
export const demoPrices = (): PricesData => pricesData([
  category('Demo_Guns', [
    priceRow('Demo_Rifle', { theirs: 900, far: true, low: { name: 'Demo_Carbine', top: 500 } }), priceRow('Demo_Carbine', { now: { low: 500, top: 500, follow: 2 }, own: { price: 500, from: null, by: [], guess: false }, theirs: 600 }), priceRow('Demo_Musket', { theirs: null }),
    newRow('DG_Rifle', 300, { colours: ['DG_Rifle_Tan'], differ: 'colours', theirs: 800 }), newRow('DG_Odd', 250, { own: { price: 250, from: { name: 'Demo_Rifle', top: 200 }, by: [], guess: true }, theirs: null }), newRow('DG_Unseen', 260, { spawns: false, theirs: 700 }), newRow('DG_Bare', null, { theirs: 650 }),
  ]),
  category('Demo_Food', [priceRow('Demo_Bean'), priceRow('Demo_Odd', { locked: true, own: null })]),
  category('Demo_Bands', [priceRow('Demo_Band', { theirs: null })], { theirs: null, gap: null }),
]);
export const fakePrices = (data: PricesData = pricesData([])): PricesApi => ({ get: async () => data });
