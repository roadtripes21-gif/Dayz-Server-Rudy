// Milestone 2, Goal 5: Studio's own price from the closest thing the owner sells, and what a new item in a Market file looks like. Made-up items only.
import { describe, it, expect } from 'vitest';
import { applyEdits, farApart, listNow, newMarketFile, parseTypes, planNewItems, priceFrom, sortItems, suggestPrices, typical, worthOf, MAX_PRICE, type ItemFact, type ItemList, type ListItem, type Shelf, type SortInput } from '../src/index';
import { traitsOf } from '../src/sorting/traits';

const utf8 = (s: string) => new TextEncoder().encode(s); const text = (b: Uint8Array) => new TextDecoder().decode(b);
const type = (name: string, o: { n?: number; c?: string } = {}) => `<type name="${name}"><nominal>${o.n ?? 1}</nominal><min>1</min><category name="${o.c ?? 'weapons'}"/><value name="Tier1"/></type>`;
const entries = (types: string[]) => parseTypes(utf8(`<types>\n${types.join('\n')}\n</types>`)).entries;
const listed = (className: string, facts: Record<string, string>, low?: number): ListItem => ({ className, name: className, category: 'Weapons', mod: 'x', facts, price: low === undefined ? null : { low, high: low * 2 } });
const listOf = (items: ListItem[]): ItemList => ({ ok: true, issues: [], madeBy: 'x', date: '2026-01-01', items, find: (n) => items.find((i) => i.className.toLowerCase() === n.toLowerCase()), named: (line) => line.split(', ').map((name) => ({ name, classNames: [name] })) });
const gun = (damage: number, rate: number, rounds = 'Ammo_A') => ({ 'Damage (Health)': String(damage), 'Fire Rate (rpm)': String(rate), 'Fire Modes': 'Auto', 'Length (m)': '0.9', 'Muzzle Speed (m/s)': '700', 'Weight (g)': '3000', Rounds: rounds });
const shelf = (name: string, items: [string, number, number][]): Shelf => ({ name, path: `Market/${name}.json`, names: new Set(items.map((i) => i[0].toLowerCase())), items: items.map(([n, low, top]) => ({ name: n.toLowerCase(), low, top, follow: 0, locked: false })) });
const categories = new Set(['weapons', 'clothes', 'tools']);
function prices(own: string[], mod: string[], list: ListItem[], shelves: Shelf[], factsOf: SortInput['factsOf'] = () => []) {
  const from: SortInput = { files: [{ path: 'db/types.xml', mod: null, entries: entries(own) }, { path: 'mods/m/types.xml', mod: 'm', entries: entries(mod) }], categories, tiers: new Set(['Tier1']), list: listNow([], categories), published: listOf(list), factsOf, market: new Map(shelves.flatMap((s) => [...s.names].map((n) => [n, s.name] as const))), chosen: new Map() };
  const p = suggestPrices({ sorting: sortItems(from), from, shelves }); return { ...p, row: (n: string) => p.categories.flatMap((c) => c.rows.map((r) => ({ ...r, in: c.name }))).find((r) => r.name === n) };
}

describe('what a thing is worth', () => {
  const t = (facts: Record<string, string>) => { const i = listed('X', facts); return traitsOf([], i, listOf([i])); };
  it('for a gun is its damage and its rate of fire, for anything else the first number that both have', () => {
    expect(worthOf(t(gun(100, 600)), t(gun(50, 300)))).toEqual([{ measure: 'damage', mine: 100, theirs: 50 }, { measure: 'rate', mine: 600, theirs: 300 }]);
    expect(worthOf(t({ Capacity: '60', 'Weight (g)': '9' }), t({ Capacity: '30', 'Weight (g)': '3' }))).toEqual([{ measure: 'capacity', mine: 60, theirs: 30 }]);
    expect(worthOf(t({ 'Worn Slot': 'Vest', 'Bullet Protection %': '40', 'Cargo Slots': '10' }), t({ 'Worn Slot': 'Vest', 'Cargo Slots': '20' }))).toEqual([{ measure: 'cargo', mine: 10, theirs: 20 }]); // no protection at all says nothing about a price
    expect(worthOf(t(gun(100, 600)), t({ Capacity: '3' }))).toEqual([]);
  });
  it('is worked out exactly and rounded up', () => {
    const by = (mine: number, theirs: number) => [{ measure: 'rate' as const, mine, theirs }];
    expect(priceFrom(100, [])).toBe(100); expect(priceFrom(100, by(1, 3))).toBe(34); expect(priceFrom(2040, by(1.1, 1))).toBe(2244); expect(priceFrom(5, by(0.1, 0.1))).toBe(5); // floating point says 2244.0000000000005
    expect(priceFrom(MAX_PRICE, by(2, 1))).toBeNull(); expect(priceFrom(1, by(1, 1000))).toBe(1);
  });
  it('three times is not more than three times', () => { expect([farApart(100, 300), farApart(100, 301), farApart(301, 100), farApart(5, 5)]).toEqual([false, true, true, false]); });
  it('the typical one is the one in the middle', () => { expect([typical([]), typical([9]), typical([1, 100, 2]), typical([1, 2, 4, 100])]).toEqual([null, 9, 2, 3]); });
});

describe('the suggested prices', () => {
  const own = [type('Rifle_One'), type('Rifle_Two')]; const market = [shelf('Rifles', [['Rifle_One', 100, 1000], ['Rifle_Two', 50, 4000]])];
  it('start from the closest thing of the same kind, and a guess says that it is one', () => {
    const p = prices(own, [type('MX_Rifle_Fast'), type('MX_Rifle_Odd')], [listed('Rifle_One', gun(100, 600)), listed('Rifle_Two', gun(30, 600, 'Ammo_B')), listed('MX_Rifle_Fast', gun(100, 660), 7), listed('MX_Rifle_Odd', { ...gun(100, 600, 'Ammo_C'), 'Weight (g)': '3100' })], market);
    expect(p.row('MX_Rifle_Fast')).toMatchObject({ in: 'Rifles', now: null, own: { price: 1100, from: { name: 'Rifle_One', top: 1000 }, guess: false }, theirs: 7, far: true });
    expect(p.row('MX_Rifle_Odd')!.own).toMatchObject({ price: 1000, guess: true }); // other ammunition
    expect(p.row('Rifle_One')).toMatchObject({ now: { low: 100, top: 1000 }, own: { price: 1000, from: null }, theirs: null, far: false });
  });
  it('give the colours of one new thing one price, and separate rows where the other server asks different ones', () => {
    const colours = ['Black', 'Tan', 'Green']; const facts = gun(100, 600); const make = (prices3: (number | undefined)[]) => prices(own, colours.map((c) => type(`MX_Rifle_${c}`)), [listed('Rifle_One', facts), ...colours.map((c, i) => listed(`MX_Rifle_${c}`, facts, prices3[i]))], market).categories[0]!.rows.filter((r) => !r.now).map((r) => [r.name, r.colours, r.differ, r.theirs]);
    expect(make([5, 5, undefined])).toEqual([['MX_Rifle_Black', ['MX_Rifle_Tan', 'MX_Rifle_Green'], 'colours', 5]]);
    expect(make([5, 6, 5])).toEqual([['MX_Rifle_Black', ['MX_Rifle_Green'], 'colours', 5], ['MX_Rifle_Tan', [], null, 6]]);
  });
  it('leave out what a Market file has already, also as a colour of another, and count what cannot be placed', () => {
    const s = shelf('Rifles', [['Rifle_One', 100, 1000]]); const names = new Set([...s.names, 'mx_rifle_tan']);
    const p = prices(own, [type('MX_Rifle_Tan'), type('MX_Zorb', { c: 'nothing' })], [listed('Rifle_One', gun(1, 1))], [{ ...s, names }]);
    expect(p.row('MX_Rifle_Tan')).toBeUndefined(); expect(p.left.noKind).toBe(1); expect(p.items).toBe(1);
  });
  it('one thing that a mod lists in two spellings is one thing', () => {
    const facts = gun(100, 600); const p = prices(own, [type('MX_Rifle_GUN'), type('MX_Rifle_Gun')], [listed('Rifle_One', facts), listed('MX_Rifle_Gun', facts, 9)], market); const fresh = p.categories.flatMap((c) => c.rows).filter((r) => !r.now);
    expect(fresh.flatMap((r) => [r.name, ...r.colours]).map((n) => n.toLowerCase())).toEqual(['mx_rifle_gun']);
  });
  it('put new items with the file they belong with, not with the one made for new items', () => {
    const list = [listed('Rifle_One', gun(100, 600)), listed('MX_Rifle_Had', gun(100, 610)), listed('MX_Rifle_New', gun(100, 610))]; const mods = shelf('Rifles_Mods', [['MX_Rifle_Had', 10, 10]]);
    expect(prices(own, [type('MX_Rifle_Had'), type('MX_Rifle_New')], list, [shelf('Rifles', [['Rifle_One', 100, 1000]]), mods]).row('MX_Rifle_New')).toMatchObject({ in: 'Rifles', own: { price: 10 } });
    expect(prices(own, [type('MX_Rifle_Had'), type('MX_Rifle_New')], list, [shelf('Rifles', [['Rifle_One', 100, 1000]]), shelf('rifles_mods', [['MX_Rifle_Had', 10, 10]])]).row('MX_Rifle_New')!.in).toBe('Rifles'); // Windows file names ignore case
    expect(prices(own, [type('MX_Rifle_Had'), type('MX_Rifle_New')], list, [shelf('Rifles_Mods', [['Rifle_One', 1, 9], ['MX_Rifle_Had', 10, 10]])]).row('MX_Rifle_New')!.in).toBe('Rifles_Mods');
  });
  it('point out a gun that is cheap beside its twin, from twice the price on', () => {
    const twin = (top: number, rate = 600) => prices(own, [], [listed('Rifle_One', gun(100, 600)), listed('Rifle_Two', gun(100, rate))], [shelf('Rifles', [['Rifle_One', 1, 1000], ['Rifle_Two', 1, top]])]).row('Rifle_One')!.low;
    expect([twin(2000), twin(1999), twin(2000, 700)]).toEqual([{ name: 'Rifle_Two', top: 2000 }, null, null]);
  });
  it('an entry that is locked or free of charge is nothing to start from, and an item without a price has no own price', () => {
    const s = shelf('Rifles', [['Rifle_One', 0, 0], ['Rifle_Two', 5, 5]]); const p = prices(own, [type('MX_Rifle')], [listed('Rifle_One', gun(100, 600)), listed('MX_Rifle', gun(100, 600), 3)], [{ ...s, items: [s.items[0]!, { ...s.items[1]!, locked: true }] }]);
    expect(p.row('Rifle_One')!.own).toBeNull(); expect(p.row('Rifle_Two')!.locked).toBe(true); expect(p.row('MX_Rifle')).toBeUndefined(); expect(p.left.noKind).toBe(1);
  });
  it('what it is made from goes first, when that is much the same', () => {
    const fact = (n: string, parent: string | null, weight: number): ItemFact => ({ mod: 'm', sourceFile: 'f', section: 'CfgVehicles', classname: n, parent, parentChain: [n, ...(parent ? [parent] : [])], chainStatus: 'resolved', baseMods: [], definedIn: [], conflicts: [], damage: {}, protection: {}, capacity: { count: 10 }, inheritedFrom: {}, unreadable: [], entryHash: 'h', slot: ['Magazine'], weight, itemSize: [1, 2] });
    const facts = [fact('Mag_One', null, 100), fact('Mag_Two', null, 105), fact('MX_Mag', 'Mag_Two', 100)]; const s = [shelf('Magazines', [['Mag_One', 1, 10], ['Mag_Two', 1, 20]])];
    expect(prices([type('Mag_One'), type('Mag_Two')], [type('MX_Mag')], [], s, (n) => facts.filter((f) => f.classname.toLowerCase() === n.toLowerCase())).row('MX_Mag')!.own!.from).toEqual({ name: 'Mag_Two', top: 20 });
  });
});

describe('a new item in a Market file', () => {
  const item = (name: string, stock = 100, eol = '\n', pad = '\t') => [`${pad}${pad}{`, ...[`"ClassName": "${name}"`, '"MaxPriceThreshold": 9', '"MinPriceThreshold": 4', '"SellPricePercent": -1.0', `"MaxStockThreshold": ${stock}`, '"MinStockThreshold": 1', '"QuantityPercent": -1', '"SpawnAttachments": ["Mag"]', '"Variants": []'].map((l, i, a) => `${pad.repeat(3)}${l}${i < a.length - 1 ? ',' : ''}`), `${pad}${pad}}`].join(eol);
  const file = (items: string[], eol = '\n') => utf8(['{', '\t"m_Version": 12,', '\t"DisplayName": "#STR_X",', '\t"IsExchange": 0,', '\t"Items": [', items.join(`,${eol}`), '\t]', '}'].join(eol)); const one = [{ name: 'New_A', variants: ['New_B'], price: 7 }];
  it("follows the file's own line ends, indents and spelling, and has the stock limits most of its items have", () => {
    const buf = file([item('Odd_One', 3, '\r\n'), item('Two', 50, '\r\n'), item('Three', 50, '\r\n')], '\r\n'); const plan = planNewItems(buf, one); if ('error' in plan) throw new Error(plan.error);
    const out = text(applyEdits(buf, plan.edits)); expect(out.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/); const added = out.slice(out.lastIndexOf('{'));
    expect(added).toContain('"ClassName": "New_A",\r\n\t\t\t"MaxPriceThreshold": 7,\r\n\t\t\t"MinPriceThreshold": 7,\r\n\t\t\t"SellPricePercent": -1.0,\r\n\t\t\t"MaxStockThreshold": 50,'); expect(added).toContain('"SpawnAttachments": [],\r\n\t\t\t"Variants": [\r\n\t\t\t\t"New_B"\r\n\t\t\t]\r\n\t\t}\r\n\t]\r\n}');
    expect(text(applyEdits(file([item('all_small')]), (planNewItems(file([item('all_small')]), one) as { edits: never[] }).edits))).toContain('"new_a"');
  });
  it('is refused where Studio does not know how the file writes one, or what a field means', () => {
    const no = (buf: Uint8Array, items = one) => { const p = planNewItems(buf, items), n = newMarketFile(buf, 'X', items); return 'error' in p && 'error' in n ? p.error : null; };
    expect(no(file([]))).toMatch(/has no item yet/); const s = text(file([item('A')]));
    expect(no(utf8(s.replace('"QuantityPercent": -1', '"QuantityPercent": -1, "Strange": 1')))).toMatch(/not written the way/); expect(no(utf8(s.replace(/\n\t*/g, ' ')))).toMatch(/not written the way/); expect(no(utf8(s.replace('"m_Version": 12', '"m_Version": 13')))).toMatch(/version/);
    const buf = file([item('A')]); expect(no(buf, [])).toMatch(/no item/); expect(no(buf, [{ name: 'a b', variants: [], price: 1 }])).toMatch(/not a name/); expect(no(buf, [{ name: 'B', variants: ['b'], price: 1 }])).toMatch(/twice/);
    for (const price of [-1, 1.5, MAX_PRICE + 1, NaN]) expect(no(buf, [{ name: 'B', variants: [], price }])).toMatch(/whole number/);
  });
});
