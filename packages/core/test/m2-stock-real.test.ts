// Goal 4 of milestone 2, "Done means" (docs/records/milestone-2.md, section 5), on the owner's own files (private test files, never in this repository).
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { amountFor, listNow, parseItemList, parseLimits, parseMarketCategory, parseTypes, planStock, sortItems, startPercent, stockMatch, type ItemFact, type SortFile, type StockItem } from '../src/index';

const root = fileURLToPath(new URL('../../..', import.meta.url)); const copy = join(root, 'server-copy'); const bytes = (p: string) => new Uint8Array(readFileSync(join(copy, p)));
const OWN = 'mpmissions/empty.deerisle/db/types.xml'; const MODS = readdirSync(join(copy, 'mods')).flatMap((mod) => readdirSync(join(copy, 'mods', mod)).filter((f) => /types.*\.xml$/i.test(f) && !/spawnable/i.test(f)).map((f) => `mods/${mod}/${f}`)).sort();
const file = (path: string): SortFile => ({ path, mod: path === OWN ? null : path.split('/')[1]!, entries: parseTypes(bytes(path)).entries }); const files = [OWN, ...MODS].map(file); const own = files[0]!.entries;
const limits = parseLimits(bytes('mpmissions/empty.deerisle/cfglimitsdefinition.xml')); const published = parseItemList(new Uint8Array(gunzipSync(readFileSync(join(root, 'reference/brazz-items/2026-12-18/data.json.gz')))));
const shelf = 'mods/DayZ-Expansion-Bundle/Market'; const market = new Map<string, string>();
for (const f of readdirSync(join(copy, shelf))) for (const i of parseMarketCategory(bytes(`${shelf}/${f}`)).items) for (const n of [i.className, ...i.variants]) if (!market.has(n.toLowerCase())) market.set(n.toLowerCase(), f.replace(/\.json$/i, ''));
const sorted = (factsOf: (name: string) => ItemFact[] = () => []) => sortItems({ files, categories: limits.categories, tiers: limits.values, list: listNow([], limits.categories), published, factsOf, market, chosen: new Map() });
const amounts = new Map(own.map((e) => [e.name, e.nominal?.value ?? null])); const of = (all: ReturnType<typeof sorted>, name: string) => { const f = all.families.find((x) => x.name === name)!; const m = all.why(f.id)?.match; return { f, match: stockMatch(m ?? null, (n) => amounts.get(n)) }; };
const total = (entries: SortFile['entries'], category: string) => entries.filter((e) => e.category === category).reduce((n, e) => n + (e.nominal?.value ?? 0), 0);
const items = (names: string[], from: SortFile['entries']): StockItem[] => names.map((name) => { const e = from.find((x) => x.name === name)!; const stock = { nominal: e.nominal!.value, min: e.min!.value }; return { name, category: e.category, locked: null, ...stock, stock, first: stock, own: null }; });
const all = sorted();

describe("the owner's files", () => {
  it('6: the vanilla weapons together are 4,910 on the map, and the mods come on top', () => { expect(total(own, 'weapons')).toBe(4910); expect(files.reduce((n, f) => n + total(f.entries, 'weapons'), 0)).toBe(6379); });
  it('2: each suggestion names the vanilla item it was matched to, with its amount', () => {
    for (const [name, to, stock] of [['SNAFU_AK103A', 'AKM', 8], ['SNAFU_AK103_Mag', 'Mag_AKM_30Rnd', 10], ['SNAFU_Trenchgun', 'Mp133Shotgun', 30]] as const) { expect(of(all, name).match, name).toMatchObject({ to, stock }); expect(amounts.get(to)).toBe(stock); }
  });
  it('only a mod that would make a category grow by more than half starts at 25%, and that is found out, not written down', () => {
    const mods = new Map<string, number>(); const more = new Map<string, Map<string, number>>();
    for (const f of all.families) { const mod = f.path.split('/')[1]!; const m = of(all, f.name).match; if (f.path === OWN || !m || !f.category) continue; const each = amountFor(m.stock, 100, f.items.length).each * f.items.length; const by = more.get(mod) ?? more.set(mod, new Map()).get(mod)!; by.set(f.category, (by.get(f.category) ?? 0) + each); }
    for (const [mod, by] of more) mods.set(mod, startPercent([...by].map(([category, adds]) => ({ category, adds, own: total(own, category) }))).percent); expect(mods.get('SNAFU Weapons')).toBe(25); expect([...mods].filter(([mod, p]) => p !== 100 && mod !== 'SNAFU Weapons')).toEqual([]); expect(mods.size).toBeGreaterThan(2);
  });
  it('3: the 16 colours of the FCPC vest get 1 each when they share one stock and 15 each when they do not', () => {
    // SYNTHETIC facts (GR-033): the numbers are made up. The real ones come from the owner's PC and are never here; without any, nothing is close to this vest and nothing is suggested.
    expect(of(all, 'FOG_Vest_FCPC').match).toBeNull();
    const fact = (classname: string, weight: number, side: number): ItemFact => ({ mod: 'x', sourceFile: 'x', section: 'CfgVehicles', classname, parent: 'Vest_Base', parentChain: [classname, 'Vest_Base'], chainStatus: 'resolved', baseMods: [], definedIn: [], conflicts: [], slot: ['Vest'], damage: {}, protection: {}, capacity: { itemsCargoSize: [] }, weight, itemSize: [side, side], inheritedFrom: {}, unreadable: [], entryHash: 'x' });
    const { f, match } = of(sorted((n) => (/^FOG_Vest_FCPC/i.test(n) ? [fact(n, 3000, 3)] : /^(PlateCarrierVest|Chestplate)/i.test(n) ? [fact(n, 3600, 4)] : [])), 'FOG_Vest_FCPC');
    expect(f.items).toHaveLength(16); expect(match).toMatchObject({ to: 'PlateCarrierVest_Black', stock: 15 }); expect(amounts.get('PlateCarrierVest_Black')).toBe(15); expect([amountFor(15, 100, 16).each, amountFor(15, 100, 1).each]).toEqual([1, 15]);
    const entries = files.find((x) => x.path === f.path)!.entries; const plan = planStock(items(f.items.map((i) => i.name), entries), new Map(f.items.map((i) => [i.name, 1])), () => 100); expect(plan.ends).toHaveLength(16); expect(plan.ends.every((e) => e.next.nominal === 1 && e.next.min === 1)).toBe(true);
  });
  it('7: Forward Operator Gear and the vehicle mods have nothing on the map now', () => { for (const f of files) if (/Forward Operator|^(MBM|TP)_/.test(f.mod ?? '')) expect(f.entries.reduce((n, e) => n + (e.nominal?.value ?? 0), 0), f.mod!).toBe(0); });
});
