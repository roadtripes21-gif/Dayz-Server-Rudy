// Goal 5 of milestone 2, "Done means" lines 2 to 7 (docs/records/milestone-2.md, section 5), on the owner's own files (private test files, never in this repository).
// What another server asks is read from its list while the test runs, and stands nowhere here.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyEdits, isExchangeCategory, listNow, newMarketFile, parseItemList, parseLimits, parseMarketCategory, parseTypes, planNewItems, sha256Hex, sortItems, suggestPrices, verifyEdits, type ItemList, type Shelf, type SortFile, type SortInput } from '../src/index';

const root = fileURLToPath(new URL('../../..', import.meta.url)); const copy = join(root, 'server-copy');
const bytes = (p: string) => new Uint8Array(readFileSync(join(copy, p)));
const OWN = 'mpmissions/empty.deerisle/db/types.xml'; const shelf = 'mods/DayZ-Expansion-Bundle/Market';
const MODS = readdirSync(join(copy, 'mods')).flatMap((mod) => readdirSync(join(copy, 'mods', mod)).filter((f) => /types.*\.xml$/i.test(f) && !/spawnable/i.test(f)).map((f) => `mods/${mod}/${f}`));
const limits = parseLimits(bytes('mpmissions/empty.deerisle/cfglimitsdefinition.xml'));
const published = parseItemList(new Uint8Array(gunzipSync(readFileSync(join(root, 'reference/brazz-items/2026-12-18/data.json.gz')))));
const market = new Map<string, string>(); const shelves: Shelf[] = []; const files = readdirSync(join(copy, shelf)).sort();
for (const f of files) {
  const buf = bytes(`${shelf}/${f}`); const { items } = parseMarketCategory(buf); const name = f.replace(/\.json$/i, ''); const names = new Set(items.flatMap((i) => [i.className, ...i.variants]).map((n) => n.toLowerCase()));
  for (const n of names) if (!market.has(n)) market.set(n, name);
  if (!isExchangeCategory(buf)) shelves.push({ name, path: `${shelf}/${f}`, names, items: items.map((i) => ({ name: i.className, low: i.min!.value, top: i.max!.value, follow: i.variants.length, locked: !!i.locked })) });
}
const sortFile = (path: string): SortFile => ({ path, mod: path === OWN ? null : path.split('/')[1]!, entries: parseTypes(bytes(path)).entries });
const from: SortInput = { files: [OWN, ...MODS].map(sortFile), categories: limits.categories, tiers: limits.values, list: listNow([], limits.categories), published, factsOf: () => [], market, chosen: new Map() };
const sorting = sortItems(from);
const run = (list: ItemList | null = published) => suggestPrices({ sorting, from: { ...from, published: list }, shelves });
const all = run(); const row = (name: string, of = all) => of.categories.flatMap((c) => c.rows.map((r) => ({ ...r, in: c.name }))).find((r) => r.name === name)!;
const theirs = (name: string) => published.find(name)!.price!.low;
/** The same list, with everything that server asks multiplied by five. */
const dear: ItemList = (() => { const items = published.items.map((i) => ({ ...i, price: i.price && { low: i.price.low * 5, high: i.price.high * 5 } })); const by = new Map(items.map((i) => [i.className.toLowerCase(), i])); return { ...published, items, find: (n) => by.get(n.toLowerCase()) }; })();

describe('the two prices, on the owner\'s files', () => {
  it("2: the M4A1 has the owner's top price of today, beside the other server's", () => {
    const r = row('M4A1'); const file = parseMarketCategory(bytes(`${shelf}/${r.in}.json`)).items.find((i) => i.className.toLowerCase() === 'm4a1')!;
    expect(file.max!.value).toBeGreaterThan(file.min!.value);
    expect(r.now).toEqual({ low: file.min!.value, top: file.max!.value, follow: 0 });
    expect(r.own).toEqual({ price: file.max!.value, from: null, by: [], guess: false });
    expect(r.theirs).toBe(theirs('M4A1'));
  });

  it("3: the SNAFU AK-103 is in no Market file: it starts from the AKM's price of today and goes by its damage and rate of fire", () => {
    const r = row('SNAFU_AK103A'); const akm = row('AKM'); expect(r.now).toBeNull();
    expect(r.own!.from).toEqual({ name: 'AKM', top: akm.now!.top }); expect(r.own!.guess).toBe(false);
    const by = Object.fromEntries(r.own!.by.map((b) => [b.measure, b])); expect(Object.keys(by)).toEqual(['damage', 'rate']);
    expect(by.damage!.mine).toBe(by.damage!.theirs); expect(by.rate!.mine).toBeLessThan(by.rate!.theirs);
    expect(r.own!.price).toBe(Math.ceil((akm.now!.top * by.rate!.mine) / by.rate!.theirs));
    expect(r.theirs).toBe(theirs('SNAFU_AK103A')); expect(r.in).toBe(akm.in);
  });

  it("Studio's own price never depends on what the other server asks", () => {
    const five = run(dear); const own = (p: typeof all) => p.categories.flatMap((c) => c.rows.flatMap((r) => (r.own ? [[r.name, r.own]] : [])));
    expect(new Set(own(five).map((x) => JSON.stringify(x)))).toEqual(new Set(own(all).map((x) => JSON.stringify(x))));
    expect(row('M4A1', five).theirs).toBe(theirs('M4A1') * 5);
  });

  it('6: where one of the two has no price only the other is shown, and without the list none of theirs', () => {
    const rows = all.categories.flatMap((c) => c.rows); const one = rows.find((r) => r.now && r.theirs === null)!; expect(one.own).not.toBeNull(); expect(one.far).toBe(false);
    const only = rows.find((r) => !r.now && r.own === null)!; expect(only.theirs).not.toBeNull(); expect(only.far).toBe(false);
    expect(rows.some((r) => r.own === null && r.theirs === null && !r.now)).toBe(false);
    const alone = run(null); expect(alone.categories.flatMap((c) => c.rows).every((r) => r.theirs === null && !r.far)).toBe(true); expect([alone.both, alone.level, alone.guns]).toEqual([0, null, null]);
    expect(row('M4A1', alone).own).toEqual(row('M4A1').own);
  });

  it('7: marked when one is more than three times the other, whichever way round', () => {
    for (const r of all.categories.flatMap((c) => c.rows)) expect(r.far).toBe(r.own !== null && r.theirs !== null && (r.theirs > 3 * r.own.price || r.own.price > 3 * r.theirs));
    expect(row('M4A1').far).toBe(true); expect(row('AKM').far).toBe(false);
  });

  it('every item of the Market has one row, in its own file, and money has none', () => {
    const rows = all.categories.flatMap((c) => c.rows.filter((r) => r.now).map((r) => `${c.name} ${r.name.toLowerCase()}`)); const wanted = shelves.flatMap((s) => s.items.map((i) => `${s.name} ${i.name.toLowerCase()}`));
    expect(rows.sort()).toEqual(wanted.sort()); expect(all.items).toBe(wanted.length); expect(all.categories.some((c) => c.name === 'Exchange')).toBe(false);
  });

  it('no mod item is offered twice, or when a Market file has it already as a colour of another', () => {
    const fresh = all.categories.flatMap((c) => c.rows.filter((r) => !r.now).flatMap((r) => [r.name, ...r.colours])).map((n) => n.toLowerCase());
    expect(new Set(fresh).size).toBe(fresh.length); expect(fresh.filter((n) => market.has(n))).toEqual([]); expect(fresh.length).toBeGreaterThan(400);
    expect(all.left.noKind).toBeGreaterThan(0);
  });

  it("points out the M4A1: the owner's FAMAS fires the same as fast and costs twice as much", () => {
    expect(row('M4A1').low).toEqual({ name: 'FAMAS', top: row('FAMAS').now!.top }); expect(row('FAMAS').low).toBeNull();
  });

  it('5: a new item is written like the others in the file, with the price as lowest and highest, and nothing else changes', () => {
    for (const s of shelves.filter((x) => x.items.length)) {
      const buf = bytes(s.path); const items = [{ name: 'New_Thing_Black', variants: ['New_Thing_Tan', 'New_Thing_Green'], price: 1234 }, { name: 'Another_Thing', variants: [], price: 5 }];
      const plan = planNewItems(buf, items); if ('error' in plan) throw new Error(`${s.name}: ${plan.error}`);
      const after = applyEdits(buf, plan.edits); expect(verifyEdits(buf, after, plan.edits)).toBeNull();
      const text = new TextDecoder().decode(after); expect(text).toBe(JSON.stringify(JSON.parse(text), null, 4).replace(/"(SellPricePercent|InitStockPercent)": (-?\d+)(?=,)/g, '"$1": $2.0')); // the file's own way of writing
      const doc = parseMarketCategory(after); expect(doc.ok).toBe(true); expect(doc.items.slice(0, -2)).toEqual(parseMarketCategory(buf).items);
      const [a, b] = doc.items.slice(-2); expect([a!.className, a!.min!.value, a!.max!.value, a!.variants]).toEqual(['new_thing_black', 1234, 1234, ['new_thing_tan', 'new_thing_green']]); expect([b!.className, b!.max!.value, b!.variants]).toEqual(['another_thing', 5, []]);
      const made = newMarketFile(buf, 'New things', items); if ('error' in made) throw new Error(made.error);
      const { Items, ...head } = JSON.parse(made.text); const { Items: had, ...was } = JSON.parse(new TextDecoder().decode(buf)); expect(head).toEqual({ ...was, DisplayName: 'New things' }); expect(Items).toEqual(JSON.parse(text).Items.slice(had.length));
      expect(made.text.endsWith('}')).toBe(true);
    }
  });

  it('the same files give the same answer', () => { expect(sha256Hex(Buffer.from(JSON.stringify(run())))).toBe(sha256Hex(Buffer.from(JSON.stringify(all)))); });
});
