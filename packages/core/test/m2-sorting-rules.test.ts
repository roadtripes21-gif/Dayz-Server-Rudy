// The rules of the sorting engine, on made-up items: reading names, families, the owner's list of subcategories, and what counts as evidence.
import { describe, it, expect } from 'vitest';
import { changeFor, listNow, nameProblem, parseItemList, parseTypes, pieces, ruleFor, ruleWords, sortItems, wordsFor, type Chosen, type ItemFact, type ListChange, type SortInput } from '../src/index';
import { familiesOf, stemOf } from '../src/sorting/families';
import { findWord } from '../src/sorting/words';
import { markOf } from '../src/sorting/match';

const categories = new Set(['weapons', 'clothes', 'containers', 'tools', 'food', 'explosives', 'plants']); const tiers = new Set(['Tier1', 'Tier2', 'Tier3', 'Tier4', 'Hidden']);
const type = (name: string, o: { n?: number; c?: string; v?: string[]; u?: string[] } = {}) => `<type name="${name}"><nominal>${o.n ?? 5}</nominal><min>1</min>${o.c ? `<category name="${o.c}"/>` : ''}${(o.u ?? []).map((u) => `<usage name="${u}"/>`).join('')}${(o.v ?? []).map((v) => `<value name="${v}"/>`).join('')}</type>`;
const entries = (...t: string[]) => parseTypes(new TextEncoder().encode(`<types>${t.join('')}</types>`)).entries;
const gun = (k: string, n: string, group: string, damage: number, rate: number, length: number, rounds = '7mm Rounds') => ({ c: 0, k, n, m: 0, s: { 0: group, 1: String(damage), 2: String(rate), 3: String(length), 4: rounds, 5: 'Semi, Auto' } });
const published = parseItemList(new TextEncoder().encode(JSON.stringify({
  meta: { madeBy: 'x', date: '2026-01-01' }, mods: ['Game'], cats: ['Guns', 'Ammo'], fields: ['Group', 'Damage (Health)', 'Fire Rate (rpm)', 'Length (m)', 'Rounds', 'Fire Modes'],
  items: [gun('OldGun', 'Old Assault Rifle', 'x', 100, 600, 0.9), gun('NewGun', 'New Assault Rifle', 'x', 101, 605, 0.91), gun('WildGun', 'Wild Assault Rifle', 'x', 900, 60, 2, '20mm Rounds'), { c: 1, k: 'Ammo_7', n: '7mm Rounds', m: 0, s: {} }, { c: 1, k: 'Ammo_20', n: '20mm Rounds', m: 0, s: {} }],
  prices: { oldgun: [1, 2, -1, 1] },
})));
const input = (mod: string[], own: string[] = [], more: Partial<SortInput> = {}): SortInput => ({
  files: [{ path: 'db/types.xml', mod: null, entries: entries(...own) }, { path: 'mods/m/types.xml', mod: 'Mod', entries: entries(...mod) }],
  categories, tiers, list: listNow([], categories), published: null, factsOf: () => [], market: new Map(), chosen: new Map(), ...more,
});
const places = type('Place', { v: ['Tier1', 'Tier2', 'Tier3', 'Tier4'] });
const fact = (classname: string, ...chain: string[]): ItemFact => ({ mod: 'm', sourceFile: 'f', section: 'CfgVehicles', classname, parent: chain[0] ?? null, parentChain: [classname, ...chain], chainStatus: 'resolved', baseMods: [], definedIn: [], conflicts: [], damage: {}, protection: {}, capacity: {}, inheritedFrom: {}, unreadable: [], entryHash: 'h' });

describe('names', () => {
  it('cuts a name at underscores, capitals and digits', () => expect(pieces('ABC_AK103Mag_Tan')).toEqual([['abc'], ['ak', '103', 'mag'], ['tan']]));
  it.each([['Woobie_Hoodie', 'hood', false], ['WoobieHoodie', 'hood', false], ['FlightSuit', 'light', true], ['Gloves_Red', 'glove', true], ['Fleececap', 'cap', true], ['Riflesling', 'rifles', false], ['Gun_Rack', 'gun rack', true], ['PlateCarrier', 'plate carrier', true], ['M4RISHndgrd', 'hndgrd', true]])('%s: does it say "%s"? %s', (name, word, yes) => expect(findWord(pieces(name), word) !== null).toBe(yes));
  it('leaves colours out of a name wherever they stand, and keeps a number in the middle', () => {
    expect(['X_Vest_Tan', 'X_Black_Vest', 'X_M200Green', 'X_Gun_12_Long', 'X_Patch_3', 'X_Vest'].map(stemOf)).toEqual(['X_Vest', 'X_Vest', 'X_M200', 'X_Gun_12_Long', 'X_Patch', 'X_Vest']);
  });
  it("finds a mod's own mark in front of its names", () => { expect(markOf(['XY_A', 'XYB', 'XY_C', 'XY_D', 'Other'])).toBe('xy'); expect(markOf(['A', 'B', 'C', 'D', 'E'])).toBe(''); });
});

describe('families', () => {
  const says = (t: string) => /vest|patch|holster/i.test(t); const f = (names: string[], alike = () => true) => familiesOf(names, says, alike).map((x) => `${x.name}:${x.members.length}:${x.differ}`);
  it('puts the colours of one thing together, and names it without a colour', () => expect(f(['X_Vest_Tan', 'X_Vest_Black', 'X_Holster_Tan'])).toEqual(['X_Vest:2:colours', 'X_Holster_Tan:1:null']));
  it('lets a lone design join the family its name starts with, but not another kind of thing', () => expect(f(['X_Vest_Tan', 'X_Vest_Black', 'X_Vest_Red', 'X_Vest_Pantera', 'X_Vest_Holster'])).toEqual(['X_Vest:4:colours', 'X_Vest_Holster:1:null']));
  it('makes one family of three designs or more, unless they were measured differently', () => {
    expect(f(['X_Patch_Cow', 'X_Patch_Dog', 'X_Patch_Fox'])).toEqual(['X_Patch:3:designs']); expect(f(['X_Patch_Cow', 'X_Patch_Dog'])).toHaveLength(2);
    expect(f(['X_Patch_Cow', 'X_Patch_Dog', 'X_Patch_Fox'], () => false)).toHaveLength(3);
  });
});

describe("the owner's list", () => {
  const add: ListChange = { id: '1', do: 'add', group: 'rigs', category: 'clothes', name: 'Chest rigs', rule: ['SSMK'] };
  it('starts with the agreed subcategories, only for categories the map defines', () => { expect(listNow([], new Set(['food'])).groups.map((g) => g.name)).toEqual(['Tinned', 'Fresh', 'Drinks']); expect(listNow([], new Set(['x'])).groups).toEqual([]); });
  it('adds, renames, merges and removes, and knows where a subcategory went', () => {
    const l = listNow([add, { id: '2', do: 'rename', group: 'carbines', name: 'Short rifles', was: 'Carbines' }, { id: '3', do: 'merge', group: 'carbines', into: 'smgs' }, { id: '4', do: 'merge', group: 'smgs', into: 'pistols' }, { id: '5', do: 'remove', group: 'melee' }], categories);
    expect(l.now('carbines')).toBe('pistols'); expect(l.now('melee')).toBeNull(); expect(l.now('rigs')).toBe('rigs'); expect(l.now('nothing')).toBeNull();
    expect(l.groups.some((g) => ['carbines', 'smgs', 'melee'].includes(g.id))).toBe(false);
  });
  it('undoes any change, an old one and an undo too', () => {
    const merge: ListChange = { id: '2', do: 'merge', group: 'rigs', into: 'vests' }; const undo: ListChange = { id: '3', do: 'undo', change: '2' };
    expect(listNow([add, merge], categories).now('rigs')).toBe('vests'); expect(listNow([add, merge, undo], categories).now('rigs')).toBe('rigs');
    expect(listNow([add, merge, undo, { id: '4', do: 'undo', change: '3' }], categories).now('rigs')).toBe('vests');
    expect(listNow([add, { id: '2', do: 'rename', group: 'rigs', name: 'Y', was: 'X' }, { id: '3', do: 'undo', change: '1' }], categories).groups.some((g) => g.id === 'rigs')).toBe(false);
  });
  it('refuses a name that is empty, too long or already there in that category', () => {
    const l = listNow([], categories); expect(nameProblem(l, 'clothes', ' ')).toMatch(/Give/); expect(nameProblem(l, 'clothes', 'x'.repeat(41))).toMatch(/at most 40/); expect(nameProblem(l, 'clothes', ' vests ')).toMatch(/already/);
    expect(nameProblem(l, 'weapons', 'Vests')).toBeNull(); expect(nameProblem(l, 'clothes', 'VESTS', 'vests')).toBeNull();
  });
  it('sends new items by the words of a rule, the longest first', () => {
    const l = listNow([add, { id: '2', do: 'rule', group: 'vests', rule: ['SSMK5'], was: [] }], categories);
    expect(ruleFor(l, 'x_ssmk4_tan')?.group.id).toBe('rigs'); expect(ruleFor(l, 'X_SSMK5')?.group.id).toBe('vests'); expect(ruleFor(l, 'other')).toBeNull(); expect(ruleWords([' ab', 'AB', 'x', ''])).toEqual(['ab']);
  });
  it('finds words only the chosen items have', () => {
    const parts = (n: string) => n.split('_'); expect(wordsFor(['X_Vest_SSMK4', 'X_Vest_SSMK4_Tan', 'X_Vest_D3'], ['X_Vest_Tan'], parts)).toEqual([]);
    expect(wordsFor(['X_Vest_SSMK4', 'X_Vest_SSMK4_Tan', 'X_Vest_D3CRX'], ['X_Vest_Tan'], parts)).toEqual(['SSMK4', 'D3CRX']);
  });
});

describe('sortItems', () => {
  const one = (i: SortInput, name?: string) => { const s = sortItems(i); const f = name ? s.families.find((x) => x.items.some((y) => y.name === name))! : s.families[0]!; return { ...f, why: s.why(f.id)! }; };
  const vests = [places, type('GameVest', { c: 'clothes', v: ['Tier3'] }), type('GameVest_Black', { c: 'clothes', v: ['Tier3'] })];

  it('copies the parent item first', () => {
    const f = one(input([type('X_Thing')], vests, { factsOf: (n) => (n === 'X_Thing' ? [{ ...fact(n, 'Middle', 'GameVest'), slot: ['Vest'] }] : []) }));
    expect(f).toMatchObject({ how: 'parent', based: 'GameVest', tiers: ['Tier3'], category: 'clothes', group: 'vests', tiersSure: 'high' }); expect(f.why.parent).toEqual({ name: 'GameVest', used: true, note: 'used this' });
  });
  it('does not copy a parent of another kind', () => expect(one(input([type('X_Boots')], vests, { factsOf: (n) => (n === 'X_Boots' ? [{ ...fact(n, 'GameVest'), slot: ['Feet'] }] : []) }), 'X_Boots').why.parent).toEqual({ name: 'GameVest', used: false, note: 'another kind of item' }));

  const guns = [places, type('OldGun', { c: 'weapons', v: ['Tier2', 'Tier3'], u: ['Base'] }), type('Ammo_7', { c: 'weapons', v: ['Tier1'] })];
  it('else takes the tiers of the closest item that measures the same', () => {
    const f = one(input([type('NewGun', { c: 'weapons', v: ['Tier4'], u: ['Base'] })], guns, { published })); expect(f).toMatchObject({ how: 'match', based: 'OldGun', tiers: ['Tier2', 'Tier3'], group: 'assault-rifles' });
    expect(f.why.match).toMatchObject({ to: 'OldGun', toShown: 'Old Assault Rifle', used: true }); expect(changeFor(f.items[0]!, f)).toEqual({ tiers: ['Tier2', 'Tier3'] });
  });
  it('leaves an item alone when nothing is close', () => { const f = one(input([type('WildGun', { c: 'weapons', v: ['Tier4'] })], guns, { published })); expect(f).toMatchObject({ tiers: null, sure: 'unknown', group: 'assault-rifles', note: 'nothing close enough' }); expect(changeFor(f.items[0]!, f)).toBeNull(); });
  it('never takes the category a mod gives away for a weak reason', () => expect(one(input([type('X_Odd', { c: 'tools', v: ['Tier1'] })], vests))).toMatchObject({ category: null, group: null, sure: 'unknown' }));
  it("follows the owner's rule for the subcategory", () => {
    const list = listNow([{ id: '1', do: 'add', group: 'rigs', category: 'clothes', name: 'Chest rigs', rule: ['SSMK'] }], categories);
    expect(one(input([type('X_Vest_SSMK4', { n: 0 })], vests, { list }))).toMatchObject({ category: 'clothes', group: 'rigs', kindSure: 'high' }); expect(one(input([type('X_SSMK4', { n: 0 })], vests, { list }))).toMatchObject({ category: 'clothes', group: 'rigs', how: 'rule' });
  });
  it('lets what the owner approved stand, and says when the evidence now says something else', () => {
    const chosen = new Map<string, Chosen>([['mods/m/types.xml\0NewGun', { category: 'weapons', group: 'carbines', tiers: ['Tier1'] }]]);
    const f = one(input([type('NewGun', { c: 'weapons', v: ['Tier1'], u: ['Base'] })], guns, { published, chosen })); expect(f).toMatchObject({ how: 'yours', approved: 'all', group: 'carbines', tiers: ['Tier1'], instead: { group: 'assault-rifles', tiers: ['Tier2', 'Tier3'] } });
  });
  it('corrects spelling only, one row for the mod, and leaves what is right', () => {
    const s = sortItems(input([type('X_Mask', { c: 'clothes', v: ['tier1'] }), type('X_Boots', { c: 'clothes', v: ['TIER1'] }), type('X_Cap', { c: 'clothes', v: ['Tier1'] })], vests)); const row = s.families.find((f) => f.how === 'spelling')!;
    expect(row.items.map((i) => i.name)).toEqual(['X_Mask', 'X_Boots']); expect([row.tiers, row.sure, row.differ]).toEqual([['Tier1'], 'high', 'all']);
  });
  it('drops a tier the map does not have, and asks the owner when none is left', () => {
    expect(one(input([type('X_Zap', { c: 'tools', v: ['Tier2', 'Tier13'] })], vests))).toMatchObject({ how: 'undefined', tiers: ['Tier2'], note: 'Tier13' }); expect(one(input([type('X_Zap', { c: 'tools', v: ['Tier13'] })], vests))).toMatchObject({ how: 'undefined', tiers: null, sure: 'unknown' });
  });
  it.each<[string, string[], string]>([['no stock', [type('X_Vest', { n: 0 })], 'no stock'], ['a tier that is no place on the map', [type('X_Vest', { v: ['Hidden'] })], 'not a place'], ['only some of its fields', ['<type name="X_Vest"><category name="tools"/></type>'], 'layout'], ['a group of tiers', [type('X_Vest').replace('</type>', '<value user="G"/></type>')], 'layout'], ['two entries that differ', [type('X_Vest', { v: ['Tier1'] }), type('X_Vest', { v: ['Tier2'] })], 'layout']])('sorts an item with %s inside Studio only', (_w, mod, aside) => {
    const f = one(input(mod, vests)); expect(f.items[0]!.aside).toBe(aside); expect([f.category, f.group]).toEqual(['clothes', 'vests']); expect(changeFor(f.items[0]!, { category: 'clothes', tiers: ['Tier1'] })).toBeNull();
  });
  it('changes two entries of one name when they say the same', () => expect(one(input([type('X_Vest', { v: ['Tier1'] }), type('X_Vest', { v: ['Tier1'] })], vests)).items[0]).toMatchObject({ copies: 2, aside: null }));
  it('takes the places of the map when they are known', () => expect(sortItems(input([], vests, { zones: new Set(['Tier3']) })).zones).toEqual(['Tier3']));
  it("keeps the map's own items in their category", () => expect(sortItems(input([], [type('Odd_Vest', { c: 'tools' }), type('Odd_Knife', { c: 'tools' })])).own.map((o) => [o.category, o.group])).toEqual([['tools', null], ['tools', 'hand-tools']]));
});
