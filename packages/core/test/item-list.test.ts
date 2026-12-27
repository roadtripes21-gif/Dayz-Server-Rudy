// Another server's published list of items (brazzblood's data.json): made-up lists first, then the real one (private test files, never in this repository).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseItemList } from '../src/index';

const base = (prices: Record<string, unknown> = { demo_rifle: [900, 1000, -1, 1], ammo_demo9: [10, 10, 0.5, 1], not_on_the_list: [1, 2, -1, 0] }) => ({
  meta: { madeBy: 'Made-up list 1.0', date: '2026-12-18' },
  mods: ['Game', 'DemoMod'], cats: ['Ammo', 'Weapons'],
  fields: ['Group', 'Sold At', 'Trader Category', 'Buy Price', 'Min Stock', 'Max Stock', 'Sell Price Percent', 'Weight (g)', 'Rounds'],
  items: [
    { c: 1, k: 'Demo_Rifle', n: 'Demo Rifle', m: 1, s: { 1: 'Somewhere', 2: 'Shelf', 3: '900', 4: '1', 5: '9', 6: '55', 7: '3500', 8: '9mm Rounds, Big, Red Rounds, TODO' }, d: 'Words.' },
    { c: 0, k: 'Ammo_Demo9', n: '9mm Rounds', m: 0, s: {} },
    { c: 0, k: 'Ammo_Demo9_Old', n: '9mm rounds', m: 0, s: {} },
    { c: 0, k: 'Ammo_DemoRed', n: 'Big, Red Rounds', m: 0, s: {} },
  ],
  prices,
});
const read = (list: unknown) => parseItemList(new TextEncoder().encode(typeof list === 'string' ? list : JSON.stringify(list)));

describe('parseItemList', () => {
  it('reads what an item is, its facts by name, and its two prices', () => {
    const l = read(base());
    expect(l.issues).toEqual([]); expect(l.ok).toBe(true); expect(l.madeBy).toBe('Made-up list 1.0'); expect(l.date).toBe('2026-12-18');
    expect(l.items).toHaveLength(4);
    expect(l.items[0]).toEqual({ className: 'Demo_Rifle', name: 'Demo Rifle', category: 'Weapons', mod: 'DemoMod', facts: { 'Weight (g)': '3500', Rounds: '9mm Rounds, Big, Red Rounds, TODO' }, price: { low: 900, high: 1000 } });
  });
  it("leaves out how the other server trades: where it is sold, its shelf, its stock and its sell percentage", () => {
    expect(JSON.stringify(read(base()).items)).not.toMatch(/Somewhere|Shelf|Sold At|Trader Category|Buy Price|Stock|Sell Price Percent|"55"/);
  });
  it('knows the price of an item however its name is written in the table of prices', () => expect(read(base({ Demo_RIFLE: [900, 1000, -1, 1] })).items[0]!.price).toEqual({ low: 900, high: 1000 }));
  it('gives no price where the list has none', () => expect(read(base()).items[2]!.price).toBeNull());
  it('finds an item by its class name, however it is written, and nothing for a name that is not there', () => {
    const l = read(base());
    expect(l.find('DEMO_rifle')?.className).toBe('Demo_Rifle');
    expect(l.find('nothing')).toBeUndefined(); expect(l.find('__proto__')).toBeUndefined();
  });
  it('turns a line of shown names into the items they mean, a name with a comma in it included', () => {
    const l = read(base());
    expect(l.named(l.items[0]!.facts['Rounds']!)).toEqual([
      { name: '9mm Rounds', classNames: ['Ammo_Demo9', 'Ammo_Demo9_Old'] },
      { name: 'Big, Red Rounds', classNames: ['Ammo_DemoRed'] },
      { name: 'TODO', classNames: [] },
    ]);
    expect(l.named('')).toEqual([]);
  });
  it('reads a file that starts with a byte order mark', () => expect(read('\ufeff' + JSON.stringify(base())).ok).toBe(true));

  const broken = (change: (l: any) => void) => { const l = base(); change(l); return l; };
  it.each([
    ['something that is not JSON', '<html>Sorry</html>', /not JSON/],
    ['a list of something else', [], /not a list of items/],
    ['no items', broken((l) => { l.items = []; }), /no items/],
    ['a missing part', broken((l) => { delete l.prices; }), /not a list of items/],
    ['a category that is not in its own list', broken((l) => { l.items[1].c = 7; }), /item 2/i],
    ['a mod that is not in its own list', broken((l) => { l.items[1].m = -1; }), /item 2/i],
    ['a category that is a word instead of a number', broken((l) => { l.items[1].c = 'length'; }), /item 2/i],
    ['a mod that is not a whole number', broken((l) => { l.items[1].m = '0'; }), /item 2/i],
    ['a fact under a word instead of a number', broken((l) => { l.items[0].s[''] = 'x'; }), /item 1/i],
    ['a fact that is not in its own list', broken((l) => { l.items[0].s[99] = 'x'; }), /item 1/i],
    ['a fact that is not text', broken((l) => { l.items[0].s[7] = 3500; }), /item 1/i],
    ['an item without a class name', broken((l) => { l.items[3].k = ''; }), /item 4/i],
    ['the same item twice', broken((l) => { l.items[1].k = 'demo_RIFLE'; }), /twice/],
    ['a price that is not a number', broken((l) => { l.prices.demo_rifle = ['900', 1000, -1, 1]; }), /price of Demo_Rifle/],
    ['no prices at all', broken((l) => { l.prices = {}; }), /no prices/],
    ['prices that are not named after the items any more', broken((l) => { l.prices = { 0: [900, 1000, -1, 1], 1: [10, 10, 0.5, 1] }; }), /most of the prices/i],
    ['two prices for one item', broken((l) => { l.prices.DEMO_Rifle = [1, 2, -1, 1]; }), /two prices for demo_rifle/i],
    ['a price below 0', broken((l) => { l.prices.demo_rifle = [-1, 1000, -1, 1]; }), /price of Demo_Rifle/],
    ['a low price above the high one', broken((l) => { l.prices.demo_rifle = [1001, 1000, -1, 1]; }), /price of Demo_Rifle/],
  ])('refuses %s as a whole, in plain words: half a list is never used', (_what, list, message) => {
    const l = read(list);
    expect(l.ok).toBe(false); expect(l.items).toEqual([]); expect(l.find('Demo_Rifle')).toBeUndefined(); expect(l.issues[0]!.message).toMatch(message);
  });
});

describe("brazzblood's own list (private test files)", () => {
  const folder = join(fileURLToPath(new URL('../../../', import.meta.url)), 'reference/brazz-items/2026-12-18');
  const l = parseItemList(gunzipSync(readFileSync(join(folder, 'data.json.gz'))));
  it('reads all of it', () => { expect(l.issues).toEqual([]); expect(l.items.length).toBeGreaterThan(1000); });
  it('says that the AKM takes 7.62x39 ammunition', () => {
    const akm = l.find('AKM')!;
    expect(l.named(akm.facts['Rounds']!).flatMap((n) => n.classNames)).toContain('Ammo_762x39');
    expect(akm.price).not.toBeNull();
  });
  it('knows nearly every round that it names for a weapon', () => {
    const names = l.items.flatMap((i) => (i.facts['Rounds'] ? l.named(i.facts['Rounds']) : []));
    expect(names.filter((n) => n.classNames.length).length / names.length).toBeGreaterThan(0.95);
  });
});
