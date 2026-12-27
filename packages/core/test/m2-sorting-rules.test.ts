// The rules of the sorting engine, on made-up items: reading names, families, the owner's list of subcategories, and what counts as evidence.
import { describe, it, expect } from 'vitest';
import { changeFor, listNow, nameProblem, parseItemList, parseTypes, pieces, ruleFor, ruleWords, sortItems, wordsFor, type Chosen, type ItemFact, type ListChange, type SortInput } from '../src/index';
import { familiesOf, stemOf } from '../src/sorting/families';
import { findWord, standsIn } from '../src/sorting/words';
import { markOf } from '../src/sorting/match';
import { fromWords, vocabularyOf } from '../src/sorting/kind';
import { START_LIST } from '../src/sorting/start-list';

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
  it.each([['Woobie_Hoodie', 'hood', false], ['WoobieHoodie', 'hood', false], ['BigRipper', 'grip', false], ['FlightSuit', 'light', false], ['Gloves_Red', 'glove', true], ['Fleececap', 'cap', false], ['Riflesling', 'rifles', false], ['Gun_Rack', 'gun rack', true], ['Trashcan_Red', 'trash can', true], ['Modified', 'ied', false], ['Spraycan', 'can', false], ['PlateCarrier', 'plate carrier', true], ['M4RISHndgrd', 'hndgrd', true]])('%s: does it say "%s"? %s', (name, word, yes) => expect(findWord(pieces(name), word) !== null).toBe(yes));
  it('counts a word at the end of a longer one only where the list says so', () => { expect(findWord(pieces('Fleececap'), 'cap', true)).not.toBeNull(); expect(listNow([], categories).groups.every((g) => !g.name.includes('-'))).toBe(true); });
  it.each<[string, string, boolean]>([
    ['X_AK103A', 'AK', true], ['ETMedical_Pacemaker', 'AK', false], ['X_AK103A', 'AK10', false], ['X_AK103A', 'ak103', true], ['X_Elcan_Tan', 'Can', false], ['X_SodaCan', 'can', true], ['x_pacemaker', 'ak', false], ['X_D3CRX_Tan', 'D3CRX', true], ['X_Chest_Rig', 'ChestRig', true],
    ['X_Chest_Rig', 'chest_rig', true], ['X_BigVests', 'Vest', true], ['X_Boxes', 'Box', true], ['X_Vestige', 'Vest', false], ['X_AKS', 'AK', false], ['X_Test', 'X_Te', false], ['X_Vest', '_', false], ['X_CanCan', 'can', true], ['X_Elcan_Can', 'can', true], ['MODAR15', 'AR15', false],
  ])("the owner's word in %s: %s is %s", (name, word, there) => expect(standsIn(pieces(name), word)).toBe(there));
  it("where the mod's own mark ends a word begins, also when it is glued to the name", () => { expect(standsIn(pieces('MODAR15_Tan'), 'AR15', 'mod')).toBe(true); expect(standsIn(pieces('MODAR15'), 'R15', 'mod')).toBe(false); expect(standsIn(pieces('X_Mod'), 'Mo', 'mod')).toBe(false); });
  it('leaves colours out of a name wherever they stand, and keeps a number in the middle', () => {
    expect(['X_Vest_Tan', 'X_Black_Vest', 'X_M200Green', 'X_Gun_12_Long', 'X_Patch_3', 'X_Vest'].map(stemOf)).toEqual(['X_Vest', 'X_Vest', 'X_M200', 'X_Gun_12_Long', 'X_Patch', 'X_Vest']);
  });
  it("finds a mod's own mark in front of its names", () => { expect(markOf(['XY_A', 'XYB', 'XY_C', 'XY_D', 'Other'])).toBe('xy'); expect(markOf([...'ABCDEFGHIJKLMNOPQRST'].map((c) => `SNAP_${c}`).concat('SN_X', 'SN_Y'))).toBe('snap'); expect(markOf([...'ABCDEFGHIJ'].map((c) => `SNAP_${c}`).concat('SN_X', 'SN_Y'))).toBe('sn'); expect(markOf(['A', 'B', 'C', 'D', 'E'])).toBe(''); });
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
  it('finds words that would take the chosen items and no other, as the rule itself reads them', () => {
    const parts = (n: string) => n.split('_'); const words = (mine: string[], others: string[], mark = '') => { const named = (n: string) => ({ name: n, mark }); return wordsFor(mine.map(named), others.map(named), parts); };
    expect(words(['X_Vest_SSMK4', 'X_Vest_SSMK4_Tan', 'X_Vest_D3'], ['X_Vest_Tan'])).toEqual([]); // "D3" is too short to be told apart
    expect(words(['X_Vest_SSMK4', 'X_Vest_SSMK4_Tan', 'X_Vest_D3CRX'], ['X_Vest_Tan'])).toEqual(['SSMK4', 'D3CRX']);
    expect(words(['X_Rig'], ['X_ChestRigs'])).toEqual([]); // the rule would take its plural too
    expect(words(['X_Rig'], ['X_Rigid', 'X_Bridge'])).toEqual(['Rig']); expect(words(['MODRig'], ['MOD_Bag'], 'mod')).toEqual(['MODRig']); expect(words(['X_AR15'], ['MODAR15'], 'mod')).toEqual([]); expect(words(['X_AR15'], ['MODAR15'])).toEqual(['AR15']);
  });
});

describe('sortItems', () => {
  const one = (i: SortInput, name?: string) => { const s = sortItems(i); const f = name ? s.families.find((x) => x.items.some((y) => y.name === name))! : s.families[0]!; return { ...f, why: s.why(f.id)! }; };
  const vests = [places, type('GameVest', { c: 'clothes', v: ['Tier3'] }), type('GameVest_Black', { c: 'clothes', v: ['Tier3'] })];

  it('copies the parent item first', () => {
    const f = one(input([type('X_Thing')], vests, { factsOf: (n) => (n === 'X_Thing' ? [{ ...fact(n, 'Middle', 'GameVest'), slot: ['Vest'] }] : []) }));
    expect(f).toMatchObject({ how: 'parent', based: 'GameVest', tiers: ['Tier3'], category: 'clothes', group: 'vests', tiersSure: 'medium' }); expect(f.why.parent).toEqual({ name: 'GameVest', used: true, note: 'used this' });
  });
  it('does not copy a parent of another kind', () => expect(one(input([type('X_Boots')], vests, { factsOf: (n) => (n === 'X_Boots' ? [{ ...fact(n, 'GameVest'), slot: ['Feet'] }] : []) }), 'X_Boots').why.parent).toEqual({ name: 'GameVest', used: false, note: 'another kind of item' }));

  const guns = [places, type('OldGun', { c: 'weapons', v: ['Tier2', 'Tier3'], u: ['Base'] }), type('Ammo_7', { c: 'weapons', v: ['Tier1'] })];
  it('else takes the tiers of the closest item that measures the same', () => {
    const f = one(input([type('NewGun', { c: 'weapons', v: ['Tier4'], u: ['Base'] })], guns, { published })); expect(f).toMatchObject({ how: 'match', based: 'OldGun', tiers: ['Tier2', 'Tier3'], group: 'assault-rifles', kindSure: 'medium' }); // what the list calls it and what the list measured are one source
    expect(f.why.match).toMatchObject({ to: 'OldGun', toShown: 'Old Assault Rifle', used: true }); expect(changeFor(f.items[0]!, f)).toEqual({ tiers: ['Tier2', 'Tier3'] });
  });
  it('leaves an item alone when nothing is close', () => { const f = one(input([type('WildGun', { c: 'weapons', v: ['Tier4'] })], guns, { published })); expect(f).toMatchObject({ tiers: null, sure: 'unknown', group: 'assault-rifles', note: 'nothing close enough' }); expect(changeFor(f.items[0]!, f)).toBeNull(); });
  it('never takes the category a mod gives away for a weak reason', () => {
    expect(one(input([type('X_Odd', { c: 'tools', v: ['Tier1'] })], vests))).toMatchObject({ category: null, group: null, sure: 'unknown' }); // no reason at all
    expect(one(input([type('X_VestThing')], vests))).toMatchObject({ category: 'clothes', group: 'vests', kindSure: 'low' }); // a weak one: a word in front of another
    const weak = one(input([type('X_VestThing', { c: 'tools', v: ['Tier1'] })], vests)); expect(weak).toMatchObject({ category: null, group: null }); expect(changeFor(weak.items[0]!, weak)?.category).toBeUndefined();
    const mixed = one(input([type('X_VestThing_Tan', { c: 'tools', v: ['Tier1'] }), type('X_VestThing_Black', { c: 'food', v: ['Tier1'] })], vests)); expect([mixed.items.length, mixed.category]).toEqual([2, null]);
    const half = one(input([type('X_VestThing_Tan', { c: 'tools', v: ['Tier1'] }), type('X_VestThing_Black', { v: ['Tier1'] })], vests)); expect([half.items.length, half.category]).toEqual([2, null]); // one of them has no category, the other is in another one
  });
  it("follows the owner's rule for the subcategory", () => {
    const list = listNow([{ id: '1', do: 'add', group: 'rigs', category: 'clothes', name: 'Chest rigs', rule: ['SSMK'] }], categories);
    expect(one(input([type('X_Vest_SSMK4', { n: 0 })], vests, { list }))).toMatchObject({ category: 'clothes', group: 'rigs', kindSure: 'high' }); expect(one(input([type('X_SSMK4', { n: 0 })], vests, { list }))).toMatchObject({ category: 'clothes', group: 'rigs', how: 'rule' });
  });
  it("puts the owner's own words before another category that Studio would guess, and only when they fit the whole family", () => {
    const list = listNow([{ id: '1', do: 'rule', group: 'magazines', rule: ['BADGER', 'Tan'], was: [] }], categories);
    const f = one(input([type('X_Vest_BADGER', { c: 'clothes', v: ['Tier1'] })], vests, { list })); expect(f).toMatchObject({ category: 'weapons', group: 'magazines', kindSure: 'high' }); expect(f.why.rule).toEqual({ word: 'BADGER', group: 'magazines' });
    const colours = one(input([type('X_Vest_Tan'), type('X_Vest_Black')], vests, { list })); expect(colours).toMatchObject({ category: 'clothes', group: 'vests' }); expect(colours.why.rule).toBeNull();
  });
  it("a word of the owner's rule counts only as a word of its own, so a short one moves nothing it was not meant for", () => {
    const list = listNow([{ id: '1', do: 'rule', group: 'magazines', rule: ['AK'], was: [] }], categories); const f = one(input([type('X_Pacemaker', { c: 'tools', v: ['Tier1'] })], vests, { list })); expect(f).toMatchObject({ category: null, group: null }); expect(f.why.rule).toBeNull();
  });
  it("the owner's word is found in names a mod glues its mark to", () => {
    const list = listNow([{ id: '1', do: 'rule', group: 'carbines', rule: ['AR15'], was: [] }], categories); const mod = ['MODAR15', 'MOD_Alpha', 'MOD_Bravo', 'MOD_Delta', 'MOD_Echo'].map((n) => type(n));
    const f = one(input(mod, vests, { list }), 'MODAR15'); expect(f).toMatchObject({ category: 'weapons', group: 'carbines' }); expect(f.why.rule).toEqual({ word: 'AR15', group: 'carbines' });
  });
  describe("what an item is compared with when a rule of the owner's puts it somewhere", () => {
    const alike = { weight: 900, itemSize: [3, 4] as [number, number], capacity: { count: 12 } }; const slots: Record<string, string> = { GameVest: 'Vest', GameBoots: 'Feet', GameMag: 'Magazine', AK_Stock: 'weaponButtstock', Zorb: 'Vest' };
    const own = [places, type('GameVest', { c: 'clothes', v: ['Tier3'] }), type('GameBoots', { c: 'clothes', v: ['Tier1'] }), type('GameMag', { c: 'weapons', v: ['Tier2'] }), type('AK_Stock', { c: 'weapons', v: ['Tier4'] }), type('GameBox', { c: 'containers', v: ['Tier4'] }), type('Zorb', { n: 1, c: 'clothes', v: ['Tier2'] })];
    /** Everything measures the same, so only the kind decides. `made`: what it is built from. */
    const by = (name: string, more: Partial<ItemFact>, changes: ListChange[], ...made: string[]) => one(input([type(name)], own, { list: listNow(changes, categories), factsOf: (n) => (n === 'Place' ? [] : [{ ...fact(n, ...(n === name ? made : [])), ...alike, ...(slots[n] ? { slot: [slots[n]!] } : {}), ...(n === name ? more : {}) }]) }));
    const rule = (group: string, ...words: string[]): ListChange => ({ id: '9', do: 'rule', group, rule: words, was: [] }); const add = (category: string): ListChange => ({ id: '1', do: 'add', group: 'own-1', category, name: 'New' });

    it('a rule puts things together and does not say what they are like: a known kind keeps its own tiers', () => {
      const vest = (...c: ListChange[]) => by('X_BADGER', { slot: ['Vest'] }, c); expect(vest()).toMatchObject({ group: 'vests', based: 'GameVest', tiers: ['Tier3'] });
      for (const [c, group] of [[[rule('footwear', 'BADGER')], 'footwear'], [[add('clothes'), rule('own-1', 'BADGER')], 'own-1'], [[{ id: '1', do: 'merge', group: 'vests', into: 'footwear' }, rule('footwear', 'BADGER')], 'footwear']] as [ListChange[], string][]) expect(vest(...c)).toMatchObject({ group, based: 'GameVest', tiers: ['Tier3'] });
    });
    it('also when the word takes other things along: a magazine is not compared with a stock, and not made from one', () => {
      for (const c of [[rule('attachments', 'AK')], [add('weapons'), rule('own-1', 'AK')]]) {
        const f = by('X_AK_Clip', { slot: ['Magazine'] }, c); expect(f.group).toBe(c.at(-1)!.do === 'rule' && c.length === 1 ? 'attachments' : 'own-1'); expect(f).toMatchObject({ based: 'GameMag', tiers: ['Tier2'] });
        expect(by('X_AK_Clip', { slot: ['Magazine'] }, c, 'AK_Stock').why.parent).toEqual({ name: 'AK_Stock', used: false, note: 'another kind of item' });
      }
    });
    it("where Studio was only guessing, the kind the owner's rule names goes before the guess", () => {
      const guess = (...c: ListChange[]) => by('X_BADGER', {}, c, 'Boots_Base'); expect(guess()).toMatchObject({ group: 'footwear', kindSure: 'low', based: 'GameBoots' });
      const vest = guess(rule('vests', 'BADGER')); expect(vest).toMatchObject({ group: 'vests', based: 'GameVest', tiers: ['Tier3'] }); expect(vest.why.match!.to).toBe('GameVest'); expect(guess(add('clothes'), rule('own-1', 'BADGER'))).toMatchObject({ group: 'own-1', based: 'GameBoots' }); // a subcategory of his own is no kind
    });
    it('in another category the kind Studio thought of counts for nothing', () => {
      const vest = (...c: ListChange[]) => by('X_BADGER', { slot: ['Vest'] }, c); expect(vest(rule('storage', 'BADGER'))).toMatchObject({ category: 'containers', group: 'storage', based: 'GameBox', tiers: ['Tier4'], tiersSure: 'low' }); // Studio saw a vest: two that disagree
      expect(by('X_BADGER', { slot: ['Vest'] }, [rule('storage', 'BADGER')], 'GameBox')).toMatchObject({ how: 'parent', based: 'GameBox', tiersSure: 'low' }); expect(by('X_BADGER', {}, [rule('storage', 'BADGER')], 'Vest_Base')).toMatchObject({ based: 'GameBox', tiersSure: 'medium' }); // a guess is no other source
      expect(vest(add('tools'), rule('own-1', 'BADGER'))).toMatchObject({ category: 'tools', group: 'own-1', how: 'rule', tiers: null }); // nothing of that kind to compare with
    });
    it('a rule makes Studio no surer of the tiers of something whose kind it only guessed, except where the rule names that very kind', () => {
      const guess = (...c: ListChange[]) => { const f = by('X_BADGER', {}, c, 'Boots_Base'); return [f.group, f.based, f.tiersSure]; }; const own = [add('clothes'), rule('own-1', 'BADGER')]; const merge = (group: string, into: string): ListChange => ({ id: '2', do: 'merge', group, into });
      expect(guess()).toEqual(['footwear', 'GameBoots', 'low']); expect(guess(...own)).toEqual(['own-1', 'GameBoots', 'low']); expect(guess(rule('footwear', 'BADGER'))[2]).not.toBe('low');
      expect(guess(rule('footwear', 'BADGER'), merge('footwear', 'vests'))).toEqual(['vests', 'GameBoots', 'low']); expect(guess(merge('footwear', 'vests'), rule('vests', 'BADGER'))).toEqual(['vests', 'GameBoots', 'low']);
      const vest = by('X_BADGER', {}, [merge('vests', 'footwear'), rule('footwear', 'BADGER')], 'Vest_Base'); expect(vest).toMatchObject({ group: 'footwear', based: 'GameVest', tiersSure: 'low' });
      // a tier the map does not have is dropped, as without the rule, and the guess does not replace the others
      const odd = (c: ListChange[]) => one(input([type('X_BADGER', { v: ['Tier4', 'Tier13'] })], [places, type('GameBoots', { c: 'clothes', v: ['Tier1'] })], { list: listNow(c, categories), factsOf: (n) => (n === 'Place' ? [] : [{ ...fact(n, ...(n === 'GameBoots' ? [] : ['Boots_Base'])), ...alike, ...(n === 'GameBoots' ? { slot: ['Feet'] } : {}) }]) }));
      expect(odd([])).toMatchObject({ how: 'undefined', tiers: ['Tier4'] }); expect(odd(own)).toMatchObject({ how: 'undefined', tiers: ['Tier4'], group: 'own-1' });
    });
    it("a word that also takes one of the map's own things along does not make that thing the example", () => {
      const f = (...c: ListChange[]) => one(input([type('X_BADGER')], [places, type('GameBoots', { c: 'clothes', v: ['Tier1'] }), type('BADGER_Vest', { c: 'clothes', v: ['Tier3'] })], { list: listNow(c, categories), factsOf: (n) => (n === 'Place' ? [] : [{ ...fact(n), ...alike, ...(n === 'GameBoots' ? { slot: ['Feet'] } : n === 'BADGER_Vest' ? { slot: ['Vest'] } : {}) }]) }));
      expect(f(rule('footwear', 'BADGER'))).toMatchObject({ group: 'footwear', based: 'GameBoots', tiers: ['Tier1'] });
      // what was merged into it is named by it too
      const all = (...c: ListChange[]) => one(input([type('X_BADGER')], [places, type('GameHat', { c: 'clothes', v: ['Tier1'] }), type('GameVest', { c: 'clothes', v: ['Tier3'] })], { list: listNow(c, categories), factsOf: (n) => (n === 'Place' ? [] : [{ ...fact(n), ...alike, ...(n === 'GameHat' ? { slot: ['Headgear'], weight: 1100 } : n === 'GameVest' ? { slot: ['Vest'] } : {}) }]) }));
      expect(all(rule('hats', 'BADGER'))).toMatchObject({ group: 'hats', based: 'GameHat' }); expect(all(rule('hats', 'BADGER'), { id: '3', do: 'merge', group: 'vests', into: 'hats' })).toMatchObject({ group: 'hats', based: 'GameVest', tiers: ['Tier3'] });
    });
    it("where the colours of one thing look like different kinds, the owner's word decides", () => {
      const f = (...c: ListChange[]) => one(input(['Tan', 'Black', 'Red', 'Blue', 'Green'].map((x) => type(`X_BADGER_${x}`)), own, { list: listNow(c, categories), factsOf: (n) => (n === 'Place' ? [] : [{ ...fact(n), ...alike, ...(n.startsWith('X_') ? { slot: [/Tan|Black/.test(n) ? 'Feet' : 'Vest'] } : slots[n] ? { slot: [slots[n]!] } : {}) }]) }));
      expect(f()).toMatchObject({ group: 'vests', kindSure: 'low', items: { length: 5 } }); const boots = f(rule('footwear', 'BADGER')); expect(boots).toMatchObject({ group: 'footwear', based: 'GameBoots', tiers: ['Tier1'] });
      // and "Why?" gives the reasons of the very item it names
      expect(boots.why.item).toBe('X_BADGER_Tan'); expect(boots.why.clues.map((x) => x.group)).toEqual(['footwear']);
    });
    it("a thing of the map's own that the owner put somewhere else is no example of the kind any more", () => {
      const f = (chosen = new Map<string, Chosen>()) => one(input([type('X_BADGER')], [places, type('GameBoots', { c: 'clothes', v: ['Tier1'] })], { chosen, list: listNow([rule('footwear', 'BADGER')], categories), factsOf: (n) => (n === 'Place' ? [] : [{ ...fact(n), ...alike, ...(n === 'GameBoots' ? { slot: ['Feet'] } : {}) }]) }));
      expect(f()).toMatchObject({ group: 'footwear', based: 'GameBoots' }); expect(f(new Map([['db/types.xml\0GameBoots', { category: 'clothes', group: 'hats', tiers: null }]]))).toMatchObject({ group: 'footwear', how: 'rule', tiers: null });
    });
    it('in a subcategory of his own only those of the kind most of them are speak for the family', () => {
      const all = [places, type('GameVest', { c: 'clothes', v: ['Tier3'] }), type('BigVest', { c: 'clothes', v: ['Tier1'] }), type('HugeVest', { c: 'clothes', v: ['Tier1'] })]; const odd = (n: string) => n === 'X_BADGER_Green';
      const f = one(input(['Tan', 'Black', 'Red', 'Blue', 'Green'].map((x) => type(`X_BADGER_${x}`)), all, { list: listNow([add('clothes'), rule('own-1', 'BADGER')], categories), factsOf: (n) => (n === 'Place' ? [] : [{ ...fact(n, ...(odd(n) ? ['BigVest'] : [])), ...alike, weight: odd(n) || /^(Big|Huge)/.test(n) ? 5000 : 900, slot: [odd(n) ? 'Feet' : 'Vest'] }]) }));
      expect(f).toMatchObject({ group: 'own-1', based: 'GameVest', tiers: ['Tier3'], items: { length: 5 } });
    });
    it('a parent counts in another category only when it is in there too', () => {
      expect(by('X_BADGER', { slot: ['Vest'] }, [add('tools'), rule('own-1', 'BADGER')], 'GameVest')).toMatchObject({ category: 'tools', group: 'own-1', how: 'rule', tiers: null });
    });
    it('an item of an unknown kind keeps the tiers of what it is made from, unless the rule names another kind than that', () => {
      const made = (...c: ListChange[]) => { const x = by('X_BADGER', {}, c, 'Zorb'); return [x.how, x.based, x.why.parent.used, x.why.parent.note]; }; const kept = made(); expect(kept.slice(0, 3)).toEqual(['parent', 'Zorb', true]); expect(kept[3]).not.toBe('another kind of item');
      expect(made(add('clothes'), rule('own-1', 'BADGER'))).toEqual(kept); expect(made(rule('footwear', 'BADGER'))).toEqual(['match', 'GameBoots', false, 'another kind of item']);
    });
  });
  it("where Studio does not know the kind, the map's items the owner put in the subcategory are the ones to compare with, whatever put them there", () => {
    const own = [places, type('GameVest', { c: 'clothes', v: ['Tier3'] }), type('Odd_Zorb', { c: 'clothes', v: ['Tier1'] })]; const facts = (n: string) => (n === 'Place' ? [] : [{ ...fact(n), weight: 900, itemSize: [3, 4], capacity: { count: 12 } }]);
    const add = (...rule: string[]): ListChange => ({ id: '1', do: 'add', group: 'own-1', category: 'clothes', name: 'New', rule }); const by = (c: ListChange, chosen = new Map<string, Chosen>()) => one(input([type('X_BADGER')], own, { factsOf: facts, list: listNow([c], categories), chosen }));
    expect(by(add('BADGER'))).toMatchObject({ group: 'own-1', tiers: null, how: 'rule' }); expect(by(add('BADGER', 'Zorb'))).toMatchObject({ based: 'Odd_Zorb', tiers: ['Tier1'] }); // by the owner's words
    expect(by(add('BADGER'), new Map([['db/types.xml\0Odd_Zorb', { category: 'clothes', group: 'own-1', tiers: null }]]))).toMatchObject({ based: 'Odd_Zorb', tiers: ['Tier1'] }); // and by hand, which goes before the words
    expect(by(add('BADGER', 'Zorb'), new Map([['db/types.xml\0Odd_Zorb', { category: 'clothes', group: 'hats', tiers: null }]])).tiers).toBeNull();
    // they are of no kind, so however well they measure it is never High
    const two = one(input([type('X_BADGER')], [...own, type('Odd_Quux', { c: 'clothes', v: ['Tier1'] })], { factsOf: facts, list: listNow([add('BADGER', 'Zorb', 'Quux')], categories) })); expect(two).toMatchObject({ tiers: ['Tier1'], tiersSure: 'medium' }); expect(two.why.match!.sure).toBe('high');
    const made = one(input([type('X_BADGER')], [...own, type('Odd_Quux', { c: 'clothes', v: ['Tier1'] }), type('Odd_Fizz', { c: 'clothes', v: ['Tier1'] })], { factsOf: (n) => (n === 'Place' ? [] : [{ ...fact(n, ...(n === 'X_BADGER' ? ['Odd_Zorb'] : [])), weight: 900, itemSize: [3, 4], capacity: { count: 12 } }]), list: listNow([add('BADGER', 'Zorb', 'Quux', 'Fizz')], categories) })); expect(made).toMatchObject({ how: 'parent', based: 'Odd_Zorb', tiersSure: 'medium' });
  });
  it('a row that corrects spelling is not moved by a rule either', () => {
    const list = listNow([{ id: '1', do: 'rule', group: 'magazines', rule: ['BADGER'], was: [] }], categories); const f = one(input([type('X_BADGER', { c: 'clothes', v: ['tier1'] })], vests, { list }));
    expect([f.how, f.category, f.group]).toEqual(['spelling', null, null]); expect(f.why.rule).toBeNull(); expect(changeFor(f.items[0]!, f)).toEqual({ tiers: ['Tier1'] });
  });
  it('an approved category the map no longer has counts for nothing', () => expect(one(input([type('X_Vest')], vests, { chosen: new Map([['mods/m/types.xml\0X_Vest', { category: 'gone', group: null, tiers: null }]]) }))).toMatchObject({ approved: 'none', category: 'clothes' }));
  it('lets what the owner approved stand, and says when the evidence now says something else', () => {
    const chosen = new Map<string, Chosen>([['mods/m/types.xml\0NewGun', { category: 'weapons', group: 'carbines', tiers: ['Tier1'] }]]);
    const f = one(input([type('NewGun', { c: 'weapons', v: ['Tier1'], u: ['Base'] })], guns, { published, chosen })); expect(f).toMatchObject({ how: 'yours', approved: 'all', group: 'carbines', tiers: ['Tier1'], instead: { group: 'assault-rifles', tiers: ['Tier2', 'Tier3'], sure: 'medium' } });
  });
  it('says how sure it is of what it would say instead: of the tiers when those differ, and otherwise of the kind', () => {
    const facts = (n: string) => (n === 'Place' ? [] : [{ ...fact(n), slot: ['Vest'], weight: 900, itemSize: [3, 4] as [number, number], capacity: { count: 12 } }]);
    const f = (tiers: string[]) => one(input([type('X_Zorb')], [places, vests[1]!], { factsOf: facts, chosen: new Map([['mods/m/types.xml\0X_Zorb', { category: 'clothes', group: 'hats', tiers }]]) })).instead; expect(f(['Tier1'])).toMatchObject({ group: 'vests', sure: 'medium' }); expect(f(['Tier3'])).toMatchObject({ group: 'vests', sure: 'high' });
  });
  it('corrects spelling only, one row for the mod, and leaves what is right', () => {
    const s = sortItems(input([type('X_Mask', { c: 'clothes', v: ['tier1'] }), type('X_Boots', { c: 'clothes', v: ['TIER1'] }), type('X_Cap', { c: 'clothes', v: ['Tier1'] })], vests)); const row = s.families.find((f) => f.how === 'spelling')!;
    expect(row.items.map((i) => i.name)).toEqual(['X_Mask', 'X_Boots']); expect([row.tiers, row.sure, row.differ]).toEqual([['Tier1'], 'high', 'all']);
  });
  it('a spelling correction changes the spelling and nothing else, also when the items of the mod are different kinds of thing', () => {
    const f = sortItems(input([...['Fine', 'Good', 'New'].map((n) => type(`X_${n}Vest`, { c: 'clothes', v: ['tier1'] })), type('X_Rifles', { c: 'weapons', v: ['tier1'] })], vests)).families.find((x) => x.how === 'spelling')!;
    expect(f.items.map((i) => changeFor(i, f))).toEqual(Array(4).fill({ tiers: ['Tier1'] })); expect([f.category, f.group]).toEqual([null, null]);
  });
  it('drops a tier the map does not have, and asks the owner when none is left', () => {
    expect(one(input([type('X_Zap', { c: 'tools', v: ['Tier2', 'Tier13'] })], vests))).toMatchObject({ how: 'undefined', tiers: ['Tier2'], note: 'Tier13' }); expect(one(input([type('X_Zap', { c: 'tools', v: ['Tier13'] })], vests))).toMatchObject({ how: 'undefined', tiers: null, sure: 'unknown' });
  });
  it('what is left of them is a guess: a file that names one tier the map does not have was made for another map, or another version of it, and its other numbers may be too', () => {
    const f = one(input([type('X_Zap', { c: 'tools', v: ['Tier2', 'Tier13'] })], vests)); expect(f).toMatchObject({ how: 'undefined', tiers: ['Tier2'], tiersSure: 'low', sure: 'low' });
  });
  it.each<[string, string[], string]>([['no stock', [type('X_Vest', { n: 0 })], 'no stock'], ['a tier that is no place on the map', [type('X_Vest', { v: ['Hidden'] })], 'not a place'], ['only some of its fields', ['<type name="X_Vest"><category name="tools"/></type>'], 'layout'], ['a group of tiers', [type('X_Vest').replace('</type>', '<value user="G"/></type>')], 'layout'], ['two entries that differ', [type('X_Vest', { v: ['Tier1'] }), type('X_Vest', { v: ['Tier2'] })], 'layout']])('sorts an item with %s inside Studio only', (_w, mod, aside) => {
    const f = one(input(mod, vests)); expect(f.items[0]!.aside).toBe(aside); expect([f.category, f.group]).toEqual(['clothes', 'vests']); expect(changeFor(f.items[0]!, { category: 'clothes', tiers: ['Tier1'] })).toBeNull();
  });
  it('a plain item and the family of its colours can have one name: they are two rows, each with an id and reasons of its own', () => {
    const s = sortItems(input([type('X_Crate_02'), type('X_Crate_02_Black'), type('X_Crate_02_Blue')])); expect(s.families.map((f) => [f.name, f.items.length])).toEqual([['X_Crate_02', 1], ['X_Crate_02', 2]]);
    expect(new Set(s.families.map((f) => f.id)).size).toBe(2); expect(s.families.map((f) => s.why(f.id)!.item)).toEqual(['X_Crate_02', 'X_Crate_02_Black']);
  });
  it('changes two entries of one name when they say the same', () => expect(one(input([type('X_Vest', { v: ['Tier1'] }), type('X_Vest', { v: ['Tier1'] })], vests)).items[0]).toMatchObject({ copies: 2, aside: null }));
  it('takes the places of the map when they are known', () => expect(sortItems(input([], vests, { zones: new Set(['Tier3']) })).zones).toEqual(['Tier3']));
  it('leaves two entries of one name alone when only one of them has stock: nobody knows which of the two the game uses', () => {
    const two = (a: number, b: number) => one(input([type('X_Vest', { n: a, c: 'tools', v: ['Tier1'] }), type('X_Vest', { n: b, c: 'tools', v: ['Tier1'] })], vests)).items[0]!;
    expect([two(0, 2).aside, two(2, 0).aside, two(0, 0).aside, two(3, 5).aside]).toEqual(['layout', 'layout', 'no stock', null]);
  });
  it('a tier that is no place on the map stays what it is when it is spelt wrong too', () => expect(one(input([type('X_Vest', { v: ['hidden'] })], vests))).toMatchObject({ items: [{ aside: 'not a place' }] }));
  it("keeps the map's own items in their category", () => expect(sortItems(input([], [type('Odd_Vest', { c: 'tools' }), type('Odd_Knife', { c: 'tools' })])).own.map((o) => [o.category, o.group])).toEqual([['tools', null], ['tools', 'hand-tools']]));
});

describe('what a name says', () => {
  it('is worked out once for a list of kinds, and never mixed with another list, or with the same name asked within one category', () => {
    const all = vocabularyOf(START_LIST); const clothes = (g: { category: string }) => g.category === 'clothes'; const group = (...a: Parameters<typeof fromWords>) => fromWords(...a)?.group ?? null; const name = 'Case_Vest';
    for (let n = 0; n < 2; n++) expect([group(name, all), group(name, all, clothes), group(name, vocabularyOf(START_LIST.filter(clothes)))]).toEqual(['cases', 'vests', 'vests']);
    const again = vocabularyOf(START_LIST); expect([group(name, again, clothes), group(name, again)]).toEqual(['vests', 'cases']);
  });
  const groupOf = (name: string) => sortItems(input([type(name)])).families[0]!.group;
  it.each<[string, string | null]>([
    ['X_HoneyBadger_30rdMag_Tan', 'magazines'], ['Modified_AB58_30RND_BK', 'magazines'], ['x_trashcan_red', 'storage'], ['x_grenade_case_green', 'cases'], ['x_locker_green_kit', 'base-building'], ['HuntingBag', 'backpacks'], ['X_Pouch_Mag_AVS', 'belts'], ['X_SafeLarge', 'storage'], ['X_SodaCan', 'drinks'],
    ['Orange', 'fresh'], ['X_BoatOrange', null], ['X_Boat_Orange', null], ['Flag_North', 'base-building'], ['X_Car_Hood', null], ['X_Spraycan', null], ['OvenIndoor', null], ['X_GhillieBushrag_Grass', 'ghillie'],
  ])('%s: %s', (name, group) => expect(groupOf(name)).toBe(group));
});

describe('how sure', () => {
  const one = (i: SortInput) => { const s = sortItems(i); const f = s.families[0]!; return { ...f, why: s.why(f.id)! }; };
  const listed = (k: string, n: string, c: number, s: object) => ({ c, k, n, m: 0, s });
  const listOf = (...items: { k: string }[]) => { const l = parseItemList(new TextEncoder().encode(JSON.stringify({ meta: { madeBy: 'x', date: '2026-01-01' }, mods: ['Game'], cats: ['Clothing', 'Food And Drink', 'Vehicle Parts'], fields: ['Worn Slot', 'Built On', 'Bullet Protection %', 'Melee Protection %', 'Cargo Slots', 'Weight (g)'], items, prices: { [items[0]!.k.toLowerCase()]: [1, 2, -1, 1] } }))); expect(l.issues).toEqual([]); return l; };
  const own = [places, type('GameVest', { c: 'clothes', v: ['Tier3'] }), type('OtherVest', { c: 'clothes', v: ['Tier3'] })];
  const vest = { 0: 'Vest', 2: '20', 3: '10', 4: '12', 5: '900' };
  const measured = (n: string, weight = 900, slot = 'Vest', more: Partial<ItemFact> = {}): ItemFact => ({ ...fact(n), slot: [slot], weight, itemSize: [3, 4], capacity: { count: 12, itemsCargoSize: [4, 3] }, ...more });
  const facts = (...f: ItemFact[]) => ({ factsOf: (n: string) => f.filter((x) => x.classname === n) });

  it('one list is one source, however many things it says; it is named for what it is, and never makes anything High', () => {
    const f = one(input([type('X_Thing')], own, { published: listOf(listed('X_Thing', 'Fine Vest', 0, vest), listed('GameVest', 'Vest', 0, vest), listed('OtherVest', 'Vest', 0, vest)) }));
    expect(f).toMatchObject({ group: 'vests', kindSure: 'medium', how: 'match', tiers: ['Tier3'], tiersSure: 'medium' }); expect(new Set(f.why.clues.map((c) => c.from))).toEqual(new Set(['list'])); expect(f.why.match!.likeness!.distance).toBe(0);
  });
  it('the list and the name together are two', () => expect(one(input([type('X_Vest')], own, { published: listOf(listed('X_Vest', 'Thing', 0, vest)) }))).toMatchObject({ group: 'vests', kindSure: 'high' }));
  it("the mods' own files are enough alone, and High for tiers needs the next closest things to agree", () => {
    const all = facts(measured('X_Thing'), measured('GameVest'), measured('OtherVest', 950)); expect(one(input([type('X_Thing')], own, all))).toMatchObject({ kindSure: 'high', tiers: ['Tier3'], tiersSure: 'high' });
    const other = [places, own[1]!, type('OtherVest', { c: 'clothes', v: ['Tier1'] })]; expect(one(input([type('X_Thing')], other, all)).tiersSure).not.toBe('high');
    // colours of one thing do not agree with each other
    const colours = [places, own[1]!, type('GameVest_Black', { c: 'clothes', v: ['Tier3'] })]; expect(one(input([type('X_Thing')], colours, facts(measured('X_Thing'), measured('GameVest'), measured('GameVest_Black'))))).toMatchObject({ tiersSure: 'medium' });
  });
  it('a parent proves its tiers only together with what was measured: a mod often starts from a thing that only looks like its own', () => {
    const made = (n: string, weight = 900) => ({ ...measured(n, weight), parentChain: [n, 'GameVest'] }); const from = (mine: string[], ...f: ItemFact[]) => one(input([type('X_Vest')], [places, ...mine], facts(...f)));
    const tier = (n: string, v: string) => type(n, { c: 'clothes', v: [v] });
    expect(from([tier('GameVest', 'Tier3'), tier('OtherVest', 'Tier3')], made('X_Vest'), measured('GameVest'), measured('OtherVest'))).toMatchObject({ how: 'parent', based: 'GameVest', tiersSure: 'high' });
    expect(from([tier('GameVest', 'Tier3'), tier('OtherVest', 'Tier1')], made('X_Vest'), measured('GameVest'), measured('OtherVest', 950))).toMatchObject({ how: 'parent', tiersSure: 'low' }); // the same as its parent, and as things in other tiers
    expect(from([tier('GameVest', 'Tier3')], made('X_Vest'), measured('GameVest'))).toMatchObject({ how: 'parent', tiersSure: 'medium' }); // nothing else to agree with it
    const near = (n: string, ...v: string[]) => type(n, { c: 'clothes', v }); expect(from([near('GameVest', 'Tier1', 'Tier2', 'Tier3'), near('OtherVest', 'Tier2', 'Tier3'), near('ThirdVest', 'Tier2', 'Tier3')], made('X_Vest'), measured('GameVest', 1100), measured('OtherVest'), measured('ThirdVest', 910))).toMatchObject({ how: 'parent', tiersSure: 'medium' }); // they differ by one tier
    expect(from([tier('GameVest', 'Tier3'), tier('OtherVest', 'Tier3')], { ...fact('X_Vest', 'GameVest'), slot: ['Vest'] })).toMatchObject({ how: 'parent', tiersSure: 'medium' }); // nothing measured
    expect(from([tier('GameVest', 'Tier3'), tier('OtherVest', 'Tier1')], made('X_Vest'), measured('GameVest', 2000), measured('OtherVest'))).toMatchObject({ how: 'parent', tiers: ['Tier3'], tiersSure: 'low' }); // the closest is in other tiers
    expect(from([tier('GameVest', 'Tier3'), tier('OtherVest', 'Tier3'), tier('ThirdVest', 'Tier1'), tier('LastVest', 'Tier1')], made('X_Vest'), measured('GameVest', 2000), measured('OtherVest'), measured('ThirdVest', 950), measured('LastVest', 950))).toMatchObject({ how: 'parent', based: 'GameVest', tiersSure: 'medium' }); // the closest agrees with the parent, but the next ones do not
  });
  it('a parent only the list names is Low, and Medium at most when the list also measured the same', () => {
    expect(one(input([type('X_Vest')], own, { published: listOf(listed('X_Vest', 'Thing', 0, { 0: 'Vest', 1: 'GameVest' })) }))).toMatchObject({ how: 'parent', tiersSure: 'low' });
    expect(one(input([type('X_Vest')], own, { published: listOf(listed('X_Vest', 'Thing', 0, { ...vest, 1: 'GameVest' }), listed('GameVest', 'Vest', 0, vest), listed('OtherVest', 'Vest', 0, vest)) }))).toMatchObject({ how: 'parent', tiersSure: 'medium' });
  });
  it('a word in the name of what it is made from is not proof of what it is; the slot it goes in is', () => {
    expect(one(input([type('X_Thing')], own, facts(fact('X_Thing', 'Container_Base'))))).toMatchObject({ group: 'storage', kindSure: 'low' }); expect(one(input([type('X_Thing')], own, facts({ ...fact('X_Thing'), slot: ['Vest'] })))).toMatchObject({ group: 'vests', kindSure: 'high' });
    const kept = one(input([type('X_Thing', { c: 'weapons', v: ['Tier1'] })], own, facts(fact('X_Thing', 'Container_Base')))); expect(kept.category).toBeNull();
  });
  it('the first slot counts most: the others are only places where it fits too', () => expect(one(input([type('X_Thing')], own, facts({ ...fact('X_Thing'), slot: ['Vest', 'Feet'] })))).toMatchObject({ group: 'vests', kindSure: 'high' }));
  it('many slots for one kind of thing say it once: ammunition is no magazine because it has seven slots for one', () => {
    const slot = ['magazine', 'magazine2', 'magazine3', 'magazine4', 'magazine5']; const f = (name: string) => one(input([type(name)], own, facts({ ...fact(name, 'Ammunition_Base', 'Magazine_Base'), slot })));
    expect(f('Ammo_X')).toMatchObject({ group: 'ammunition', kindSure: 'high' }); expect(f('X_Thing').why.clues.filter((c) => c.group === 'magazines')).toEqual([{ from: 'mods', group: 'magazines', weight: 3, saw: 'magazine', basis: 'mods' }]);
    // another kind of place, and another source, still count
    const worn = one(input([type('X_Thing')], own, { published: listOf(listed('X_Thing', 'Thing', 0, { 0: 'Vest' })), ...facts({ ...fact('X_Thing'), slot: ['Vest', 'Feet', 'Vest'] }) })); expect(worn.why.clues.map((c) => [c.from, c.group, c.weight])).toEqual([['mods', 'vests', 3], ['mods', 'footwear', 1.5], ['list', 'vests', 3]]);
  });
  it('what fires is a gun: a word for a part of one, in its name or in the name of what it is made from, does not make it that part', () => {
    const fires = (n: string, ...chain: string[]): ItemFact => ({ ...fact(n, ...chain), section: 'CfgWeapons', chamberableFrom: ['Ammo_7'], weight: 4000, itemSize: [9, 3] }); const kind = (...f: ItemFact[]) => { const x = one(input([type(f[0]!.classname)], [places, type('Game_Sniper', { c: 'weapons', v: ['Tier3'] })], facts(...f))); return [x.group, x.why.clues.map((c) => c.saw)]; };
    expect(kind(fires('X_Thing', 'BoltAction_ExternalMagazine_Base'))).toEqual([null, []]); expect(kind(fires('X_Scope_Thing'))).toEqual([null, []]); expect(kind(fires('X_Thing', 'BoltAction_ExternalMagazine_Base'), fires('Game_Sniper', 'BoltAction_ExternalMagazine_Base'))).toEqual(['sniper-rifles', ['built like Game_Sniper']]);
    expect(kind({ ...fact('X_Thing', 'Magazine_Base'), section: 'CfgMagazines', chamberableFrom: ['Ammo_7'] })[0]).toBe('magazines'); expect(kind(fact('X_Thing', 'BoltAction_ExternalMagazine_Base'))[0]).toBe('magazines');
    // a rifle called after food or a tool, in its own name and in that of the class its mod made for it, is neither (F-522: the real SNAFUHoneyBadger was "food, Tinned", High)
    for (const n of ['X_HoneyBadger', 'X_Hammer', 'X_Katana']) expect(kind(fires(n, `${n}_Base`, 'Rifle_Base'))).toEqual([null, []]);
    // nor when its mod files it under that category, and each kind of gun is still found by its word
    const filed = one(input([type('X_Hammer', { c: 'tools' })], [places, type('Game_Hammer', { c: 'tools', v: ['Tier1'] }), type('Game_Sniper', { c: 'weapons', v: ['Tier3'] })], facts(fires('X_Hammer', 'X_Hammer_Base'), { ...fires('Game_Sniper', 'BoltAction_ExternalMagazine_Base'), weight: 4500, itemSize: [8, 3] }))); expect([filed.group, filed.sure]).toEqual([null, 'unknown']);
    for (const [word, group] of [['BattleRifle', 'assault-rifles'], ['Carbine', 'carbines'], ['Sniper', 'sniper-rifles'], ['Crossbow', 'hunting-rifles'], ['Pistol', 'pistols'], ['SMG', 'smgs'], ['Shotgun', 'shotguns'], ['Launcher', 'launchers']]) expect(kind(fires(`X_${word}`))[0]).toBe(group);
    // the map's own guns too: they are what the guns of the mods are compared with
    const own = sortItems(input([], [type('GameGun', { c: 'weapons', v: ['Tier3'] })], facts(fires('GameGun', 'Shotgun_ExternalMagazine_Base')))).own; expect(own.map((o) => o.group)).toEqual(['shotguns']);
  });
  it("a mod's own name, and what most of its items are, say no more than the names of its items do", () => {
    const f = sortItems(input(['A_Vest', 'B_Vest', 'C_Vest', 'D_Vest', 'E_Vest'].map((n) => type(n)), own)).families; expect(f.map((x) => [x.group, x.kindSure])).toEqual(Array(5).fill(['vests', 'medium']));
  });
  it('one thing measured the same, with nothing alike in the names, is no evidence', () => {
    const size = (n: string, more: Partial<ItemFact> = {}): ItemFact => ({ ...fact(n), slot: ['Vest'], itemSize: [2, 2], ...more }); const f = (...x: ItemFact[]) => one(input([type('X_Thing')], own, facts(...x)));
    expect(f(size('X_Thing'), size('GameVest'), size('OtherVest'))).toMatchObject({ group: 'vests', tiers: null, tiersSure: 'unknown' }); expect(f(size('X_Thing', { weight: 9 }), size('GameVest', { weight: 9 }), size('OtherVest', { weight: 9 })).tiers).toEqual(['Tier3']);
  });
  it('a broad heading of the list supports what something else says, and says nothing alone', () => {
    const f = (n: string) => one(input([type(n)], own, { published: listOf(listed('X_Thing', 'Thing', 2, {}), listed('X_Wheel', 'Thing', 2, {})) }));
    expect(f('X_Thing')).toMatchObject({ group: null, kindSure: 'unknown' }); expect(f('X_Wheel')).toMatchObject({ group: 'vehicle-parts', kindSure: 'high' });
  });
  it("the group a list calls an item goes before a word in front of its name, and not before the word it is named for", () => {
    const f = (n: string) => one(input([type(n)], [], { published: { ...published, find: (x) => (x === n ? { ...published.find('OldGun')!, name: 'Thing', facts: { Group: 'Shotguns' } } : undefined) } }));
    expect(f('X_PistolZorb').why.clues.map((c) => [c.group, c.from])).toEqual(expect.arrayContaining([['shotguns', 'list'], ['pistols', 'name']])); expect(f('X_PistolZorb').group).toBe('shotguns'); expect(f('X_ZorbPistol').group).toBe('pistols');
  });
  it('a word that most of the things of its kind have is no likeness, in the name and in what players see', () => {
    const ammo = (...n: string[]) => [places, ...n.map((x) => type(x, { c: 'weapons', v: ['Tier3'] }))]; const five = ammo('Ammo_Alpha', 'Ammo_Bravo', 'Ammo_Delta', 'Ammo_Echo', 'Ammo_Zulu');
    for (const n of ['X_Ammo_Quux', 'Ammo_338']) expect(one(input([type(n)], five))).toMatchObject({ group: 'ammunition', tiers: null, tiersSure: 'unknown' }); expect(one(input([type('X_Ammo_Zulu')], five))).toMatchObject({ based: 'Ammo_Zulu', tiers: ['Tier3'] });
    // two are not "most": and the colours of one thing are one thing
    expect(one(input([type('Ammo_338')], ammo('Ammo_Alpha', 'Ammo_Bravo'))).tiers).toEqual(['Tier3']); expect(one(input([type('X_Ammo_Zulu_Pink')], ammo('Ammo_Zulu_Red', 'Ammo_Zulu_Blue', 'Ammo_Zulu_Green', 'Ammo_Zulu_White'))).tiers).toEqual(['Tier3']);
    // "many" is a third of the things: with three of ten it still tells something, with four of ten no more, however many colours there are
    const ten = (many: number) => { const n = ['Alpha', 'Bravo', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Juliet', 'Kilo']; return ammo(...n.map((x, k) => (k === 0 ? 'Ammo_Zulu' : k < many ? `Ammo_Zulu_${x}` : `Ammo_${x}`)), 'Ammo_Kilo_Red', 'Ammo_Kilo_Blue', 'Ammo_Kilo_Green', 'Ammo_Kilo_White'); };
    expect([3, 4].map((k) => one(input([type('X_Ammo_Zulu')], ten(k))).tiers)).toEqual([['Tier3'], null]);
    const seen = (...all: string[]) => { const others = all.filter((n) => !n.includes(':')); const called = all.find((n) => n.includes(':'))?.split(': ')[1] ?? 'Vest'; return one(input([type('X_Quux')], [places, ...others.map((n) => type(n, { c: 'clothes', v: ['Tier3'] }))], { published: listOf(listed('X_Quux', called, 0, {}), ...others.map((n) => listed(n, n.replace('_', ' '), 0, {}))) })); };
    expect(seen('Vest_Alpha', 'Vest_Bravo', 'Vest_Delta')).toMatchObject({ group: 'vests', tiers: null }); expect(seen('Vest_Alpha', 'Vest_Bravo').tiers).toEqual(['Tier3']); expect(seen('Vest_Alpha', 'Vest_Bravo', 'Vest_Zulu', 'X_Quux: Vest Zulu')).toMatchObject({ based: 'Vest_Zulu' });
  });
  it("where the owner's rule applies every one of a family is asked, also those Studio did not know the kind of", () => {
    const size = { weight: 900, itemSize: [3, 4] as [number, number], capacity: { count: 12 } }; const list = listNow([{ id: '1', do: 'rule', group: 'vests', rule: ['BADGER'], was: [] }], categories);
    const f = one(input([type('X_BADGER_Tan'), type('X_BADGER_Black')], own, { list, ...facts({ ...fact('X_BADGER_Tan'), ...size }, { ...fact('X_BADGER_Black'), slot: ['Vest'] }, { ...fact('GameVest'), ...size, slot: ['Vest'] }, { ...fact('OtherVest'), ...size, slot: ['Vest'] }) }));
    expect(f.items).toHaveLength(2); expect(f).toMatchObject({ group: 'vests', based: 'GameVest', tiers: ['Tier3'] });
  });
  it('a parent that has tiers, but is of a kind Studio does not know, is not said to have none', () => {
    const f = (v: string[]) => one(input([type('X_Vest')], [...own, type('Odd_Zorb', { c: 'clothes', v })], facts(fact('X_Vest', 'Odd_Zorb')))).why.parent.note; expect(f(['Tier3'])).toBe('its kind is not known'); expect(f([])).toBe('has no tiers');
  });
  it('a tier that is no place on the map is never taken over from another item', () => {
    const f = one(input([type('X_Vest')], [places, type('GameVest', { n: 0, c: 'clothes', v: ['Tier3', 'Hidden'] })], facts(measured('X_Vest'), measured('GameVest')))); expect(f).toMatchObject({ based: 'GameVest', tiers: ['Tier3'] });
  });
  it('tiers the map does not have are only dropped where nothing better is known: at Medium the closest item goes first', () => {
    const f = (weight: number) => one(input([type('X_Vest', { c: 'clothes', v: ['Tier2', 'Tier13'] })], [places, own[1]!], facts(measured('X_Vest', weight), measured('GameVest'))));
    expect(f(900)).toMatchObject({ how: 'match', tiers: ['Tier3'], tiersSure: 'medium' }); expect(f(2500)).toMatchObject({ how: 'undefined', tiers: ['Tier2'], note: 'Tier13' });
  });
  it('a parent that measures differently, or that takes other ammunition, is not copied', () => {
    const f = one(input([type('X_Vest')], own, facts({ ...measured('X_Vest', 9000), itemSize: [9, 9], capacity: { count: 90, itemsCargoSize: [10, 10] }, parentChain: ['X_Vest', 'GameVest'] }, measured('GameVest')))); expect(f.why.parent).toEqual({ name: 'GameVest', used: false, note: 'measures differently' });
    const round = (n: string, r: string, ...chain: string[]) => ({ ...measured(n, 900, 'Magazine'), parentChain: [n, ...chain], chamberableFrom: [r] }); const mags = [places, type('GameMag', { c: 'weapons', v: ['Tier2'] })];
    expect(one(input([type('X_Mag')], mags, facts(round('X_Mag', 'Ammo_A', 'GameMag'), round('GameMag', 'Ammo_B')))).why.parent).toEqual({ name: 'GameMag', used: false, note: 'other ammunition' });
    expect(one(input([type('X_Mag')], mags, facts(round('X_Mag', 'Ammo_B', 'GameMag'), round('GameMag', 'Ammo_B')))).why.parent.used).toBe(true);
  });
  it('the closest item with other ammunition is Low at most, and the screen says why', () => {
    const round = (n: string, r: string) => ({ ...measured(n, 900, 'Magazine'), chamberableFrom: [r] }); const mags = [places, type('GameMag', { c: 'weapons', v: ['Tier2'] }), type('OtherMag', { c: 'weapons', v: ['Tier2'] })];
    const f = (r: string) => one(input([type('X_Mag')], mags, facts(round('X_Mag', r), round('GameMag', 'Ammo_B'), round('OtherMag', 'Ammo_B')))); expect(f('Ammo_A')).toMatchObject({ tiersSure: 'low', note: 'other ammunition' }); expect(f('Ammo_B')).toMatchObject({ tiersSure: 'high', note: null });
    const larger = (r: string) => one(input([type('X_Mag')], mags, facts({ ...round('X_Mag', r), capacity: { count: 18, itemsCargoSize: [4, 3] } }, round('GameMag', 'Ammo_B'), round('OtherMag', 'Ammo_B')))).tiersSure; expect([larger('Ammo_A'), larger('Ammo_B')]).toEqual(['low', 'low']);
  });
  describe('where something goes, by the files of the mods', () => {
    const part = (n: string, slot: string[], weight = 400, more: Partial<ItemFact> = {}): ItemFact => ({ ...measured(n, weight), slot, itemSize: [3, 1], capacity: { itemsCargoSize: [], varQuantityMax: 100 }, ...more });
    const parts = (...f: ItemFact[]) => one(input([type('X_Suppressor')], [places, type('Game_Bayonet', { c: 'weapons', v: ['Tier3'] }), type('Other_Bayonet', { c: 'weapons', v: ['Tier3'] }), type('Game_Compensator', { c: 'weapons', v: ['Tier2'] })], facts(...f)));
    const bayonets = [part('Game_Bayonet', ['weaponBayonet']), part('Other_Bayonet', ['weaponBayonetAK'], 401)];
    it('two parts that go somewhere else on the gun are Low at most, however alike they measure, and the screen says why', () => {
      expect(parts(part('X_Suppressor', ['X_Gun_Muzzle']), ...bayonets)).toMatchObject({ based: 'Game_Bayonet', tiersSure: 'low', note: 'goes somewhere else' });
      expect(parts(part('X_Suppressor', ['X_Gun_Bayonet']), ...bayonets)).toMatchObject({ based: 'Game_Bayonet', tiersSure: 'high', note: null }); // one word of the slot in common is the same sort of place
    });
    it('one that goes in the same sort of place is closer than one that measures the same', () => expect(parts(part('X_Suppressor', ['X_Gun_Muzzle']), ...bayonets, part('Game_Compensator', ['weaponMuzzleM4'], 520))).toMatchObject({ based: 'Game_Compensator', note: null }));
    it('that something goes on a weapon, or a number or a mark in the name of the slot, is no place', () => { for (const [a, b] of [['weaponMuzzle', 'weaponBayonet'], ['Muzzle_103', 'Bayonet_103'], ['weaponMuzzleAK', 'weaponBayonetAK']] as const) expect(parts(part('X_Suppressor', [a]), part('Game_Bayonet', [b]), part('Other_Bayonet', [b])).tiersSure).toBe('low'); });
    it('a slot that the files name for only one of the two, or for neither, is not held against it', () => {
      expect(parts(part('X_Suppressor', []), ...bayonets)).toMatchObject({ tiersSure: 'high', note: null }); expect(parts(part('X_Suppressor', ['X_Muzzle']), part('Game_Bayonet', []), part('Other_Bayonet', [])).tiersSure).toBe('high');
    });
    it('what only the list says about where it goes is not used: it has its own words for that', () => {
      const list = listOf(listed('X_Suppressor', 'Thing', 0, { 0: 'X_Muzzle', 5: '400', 2: '1', 3: '1' }), listed('Game_Bayonet', 'Thing', 0, { 5: '400', 2: '1', 3: '1' })); const f = one(input([type('X_Suppressor')], [places, type('Game_Bayonet', { c: 'weapons', v: ['Tier3'] })], { published: list, ...facts(part('Game_Bayonet', ['weaponBayonet'])) }));
      expect(f).toMatchObject({ based: 'Game_Bayonet', note: null }); expect(f.why.match!.likeness!.samePlace).toBeNull();
    });
    it('one word in another is the same sort of place, from four letters on: "stock" and "buttstock", "bayonet" and "bayonets"', () => {
      const sure = (a: string, b: string) => parts(part('X_Suppressor', [a]), part('Game_Bayonet', [b]), part('Other_Bayonet', [b])).tiersSure; expect([sure('X_Stock', 'weaponButtstockM4'), sure('X_Bayonets', 'weaponBayonet'), sure('X_Rail', 'weaponRails')]).toEqual(['high', 'high', 'high']); expect(sure('X_Rig', 'weaponRight')).toBe('low');
    });
    it('a parent that goes somewhere else is a guess: its own files name it, and say it goes in another place', () => {
      const from = (slot: string, mine: Partial<ItemFact> = {}, ...more: ItemFact[]) => { const f = parts({ ...part('X_Suppressor', [slot], 400, mine), parentChain: ['X_Suppressor', 'Game_Bayonet'] }, ...bayonets, ...more); return { how: f.how, based: f.based, sure: f.tiersSure, note: f.note, parent: f.why.parent }; };
      expect(from('X_Bayonet')).toEqual({ how: 'parent', based: 'Game_Bayonet', sure: 'high', note: null, parent: { name: 'Game_Bayonet', used: true, note: 'used this' } });
      expect(from('X_Muzzle')).toEqual({ how: 'parent', based: 'Game_Bayonet', sure: 'low', note: 'goes somewhere else', parent: { name: 'Game_Bayonet', used: true, note: 'goes somewhere else' } });
      // the closest item goes first when it does go in the same sort of place, and what measures differently is no example at all
      expect(from('X_Muzzle', {}, part('Game_Compensator', ['weaponMuzzleM4'], 520))).toMatchObject({ how: 'match', based: 'Game_Compensator', note: null, parent: { used: false } }); 
      expect(from('X_Muzzle', { weight: 4000 })).toMatchObject({ how: 'parent', sure: 'low' }); expect(from('X_Muzzle', { weight: 4000, itemSize: [9, 9] })).toMatchObject({ how: 'none', parent: { used: false, note: 'measures differently' } });
      expect(from('X_Bayonet', { weight: 4000, itemSize: [9, 9] }).parent).toMatchObject({ used: false, note: 'measures differently' });
      // the closest by its name goes in the same place, but is too different, or takes other ammunition: the parent is the better guess of the two
      const old = (theirs: Partial<ItemFact>, mine: Partial<ItemFact> = {}) => { const f = one(input([type('X_Suppressor')], [places, type('Game_Bayonet', { c: 'weapons', v: ['Tier3'] }), type('Suppressor', { c: 'weapons', v: ['Tier2'] })], facts({ ...part('X_Suppressor', ['X_Muzzle'], 400, mine), parentChain: ['X_Suppressor', 'Game_Bayonet'] }, part('Game_Bayonet', ['weaponBayonet']), part('Suppressor', ['weaponMuzzle'], 400, theirs)))); return [f.why.match!.to, f.based, f.tiersSure]; };
      expect(old({})).toEqual(['Suppressor', 'Suppressor', 'medium']); expect(old({ weight: 4000, itemSize: [9, 9] })).toEqual(['Suppressor', 'Game_Bayonet', 'low']); expect(old({ ammo: 'Bullet_A' }, { ammo: 'Bullet_B' })).toEqual(['Suppressor', 'Game_Bayonet', 'low']);
    });
    it('that neither has room for anything is no third measurement: weight and size alone are Medium at most', () => {
      const bare = (n: string, cargo: number[]) => part(n, ['X_Bayonet'], 400, { capacity: { itemsCargoSize: cargo } }); 
      for (const none of [[], [0, 0]]) { const f = parts(bare('X_Suppressor', []), bare('Game_Bayonet', none), bare('Other_Bayonet', none)); expect(f.tiersSure).toBe('medium'); expect(f.why.match!.likeness!.compared).toContainEqual({ measure: 'cargo', mine: 0, theirs: 0, from: 'mods' }); }
      expect(parts(bare('X_Suppressor', [2, 2]), bare('Game_Bayonet', [2, 2]), bare('Other_Bayonet', [2, 2])).tiersSure).toBe('high');
    });
    it('of an item that stays out of the file the kind and the tiers are both remembered, so the less sure of the two is said', () => {
      const f = (name: string, n: number, slot: string[], o: { c?: string } = {}) => { const r = one(input([type(name, { n, ...o })], [places, type('Game_Bayonet', { c: 'weapons', v: ['Tier3'] }), type('Other_Bayonet', { c: 'weapons', v: ['Tier3'] })], facts(part(name, slot), ...bayonets))); return [r.kindSure, r.tiersSure, r.sure]; };
      expect(f('X_Suppressor', 0, ['X_Bayonet'])).toEqual(['medium', 'high', 'medium']); expect(f('X_Suppressor', 0, ['X_Stock'])).toEqual(['medium', 'low', 'low']); expect(f('X_Suppressor', 5, ['X_Stock'], { c: 'weapons' })).toEqual(['medium', 'low', 'low']);
      const none = one(input([type('X_Suppressor', { n: 0 })], [places], facts(part('X_Suppressor', ['X_Stock'])))); expect([none.kindSure, none.tiers, none.sure]).toEqual(['medium', null, 'medium']); // no tiers are suggested, so only the kind is
      const guess = one(input([type('X_VestThing', { n: 0 })], [places, type('GameVest', { c: 'clothes', v: ['Tier3'] })])); expect([guess.kindSure, guess.sure]).toEqual(['low', 'low']);
    });
    it('of the colours of one thing, one that fits speaks for all before one that does not', () => {
      const own = [places, type('Game_Bayonet', { c: 'weapons', v: ['Tier3'] }), type('Game_Compensator', { c: 'weapons', v: ['Tier2'] })]; const theirs = [part('Game_Bayonet', ['weaponBayonet']), part('Game_Compensator', ['weaponMuzzleM4'], 4000)];
      const of = (...f: [string, string, number][]) => { const r = one(input(f.map(([n]) => type(n)), own, facts(...f.map(([n, slot, weight]) => part(n, [slot], weight)), ...theirs))); return [r.items.length, r.based, r.tiersSure, r.note]; };
      const poor = (n: string): [string, string, number] => [n, 'X_Stock', 400], fits = (n: string): [string, string, number] => [n, 'X_Muzzle', 1000];
      expect(of(poor('X_Grip_Red'))).toEqual([1, 'Game_Bayonet', 'low', 'goes somewhere else']); expect(of(fits('X_Grip_Red'))).toEqual([1, 'Game_Compensator', 'low', null]);
      expect(of(poor('X_Grip_Red'), fits('X_Grip_Green'))).toEqual([2, 'Game_Compensator', 'low', null]); expect(of(fits('X_Grip_Red'), poor('X_Grip_Green'))).toEqual([2, 'Game_Compensator', 'low', null]);
    });
    it('the parts of one thing that go in different places are each asked', () => {
      const s = sortItems(input([type('X_Grip_Black'), type('X_Grip_Green')], [places, type('Game_Bayonet', { c: 'weapons', v: ['Tier3'] }), type('Other_Bayonet', { c: 'weapons', v: ['Tier3'] })], facts(part('X_Grip_Black', ['X_Muzzle']), part('X_Grip_Green', ['X_Bayonet']), ...bayonets))); expect(s.families).toHaveLength(1); expect(s.families[0]).toMatchObject({ tiersSure: 'high' });
    });
  });
  it('a magazine is made for a bullet, and that counts as its ammunition; a mod may have a bullet of its own for the same round', () => {
    const mag = (n: string, ammo: string, ...rounds: string[]) => ({ ...measured(n, 900, 'Magazine'), ammo, ...(rounds.length ? { chamberableFrom: rounds } : {}) }); const mags = [places, type('GameMag', { c: 'weapons', v: ['Tier2'] }), type('OtherMag', { c: 'weapons', v: ['Tier2'] })];
    const f = (...x: ItemFact[]) => { const r = one(input([type('X_Mag')], mags, facts(...x))); return [r.tiersSure, r.note]; };
    expect(f(mag('X_Mag', 'Bullet_A'), mag('GameMag', 'bullet_a'), mag('OtherMag', 'Bullet_A'))).toEqual(['high', null]); expect(f(mag('X_Mag', 'Bullet_B'), mag('GameMag', 'Bullet_A'), mag('OtherMag', 'Bullet_A'))).toEqual(['low', 'other ammunition']);
    expect(f(mag('X_Mag', 'X_Bullet_A', 'Ammo_A'), mag('GameMag', 'Bullet_A', 'Ammo_A'), mag('OtherMag', 'Bullet_A', 'Ammo_A'))).toEqual(['high', null]); expect(f(mag('X_Mag', 'Bullet_A', 'X_Ammo_A'), mag('GameMag', 'Bullet_A', 'Ammo_A'), mag('OtherMag', 'Bullet_A', 'Ammo_A'))).toEqual(['high', null]);
    expect(f(mag('X_Mag', 'Bullet_B'), measured('GameMag', 900, 'Magazine'), measured('OtherMag', 900, 'Magazine'))[1]).toBeNull(); // not known of both
    const ammo = (n: string, bullet: string) => ({ ...measured(n, 20, 'Magazine'), parentChain: [n, 'Ammunition_Base'], ammo: bullet }); const rounds = one(input([type('Ammo_X')], [places, type('Ammo_A', { c: 'weapons', v: ['Tier2'] }), type('Ammo_B', { c: 'weapons', v: ['Tier2'] })], facts(ammo('Ammo_X', 'Bullet_X'), ammo('Ammo_A', 'Bullet_A'), ammo('Ammo_B', 'Bullet_B'))));
    expect(rounds).toMatchObject({ group: 'ammunition', note: null }); expect(rounds.why.match!.likeness!.sameRounds).toBeNull(); // ammunition takes no other ammunition: it is ammunition
  });
  it('members of a family that take other ammunition are each asked', () => {
    const mag = (n: string, ammo: string) => ({ ...measured(n, 900, 'Magazine'), ammo }); const s = sortItems(input([type('X_Mag_Black'), type('X_Mag_Green')], [places, type('GameMag', { c: 'weapons', v: ['Tier2'] }), type('OtherMag', { c: 'weapons', v: ['Tier2'] })], facts(mag('X_Mag_Black', 'Bullet_B'), mag('X_Mag_Green', 'Bullet_A'), mag('GameMag', 'Bullet_A'), mag('OtherMag', 'Bullet_A'))));
    expect(s.families.map((f) => [f.items.length, f.tiersSure])).toEqual([[2, 'high']]);
  });
  it('when more than one in three of a family are something else, the kind is Low, and then so are the tiers', () => {
    const names = ['X_Thing_Black', 'X_Thing_Tan', 'X_Thing_Red', 'X_Thing_Blue', 'X_Thing_Green']; const kinds = (feet: number) => facts(...names.map((n, k) => measured(n, 900, k < feet ? 'Feet' : 'Vest')), measured('GameVest'), measured('OtherVest'));
    expect(one(input(names.map((n) => type(n)), own, kinds(1)))).toMatchObject({ group: 'vests', kindSure: 'high', tiersSure: 'high' }); expect(one(input(names.map((n) => type(n)), own, kinds(2)))).toMatchObject({ group: 'vests', kindSure: 'low', tiersSure: 'low' });
  });
  it('a heading over several things names the category at most', () => {
    const f = one(input([type('X_Thing')], own, { published: listOf(listed('X_Thing', 'Thing', 1, {})) })); expect(f).toMatchObject({ category: 'food', group: null, kindSure: 'low', tiers: null });
    expect(one(input([type('X_Thing', { c: 'tools', v: ['Tier1'] })], own, { published: listOf(listed('X_Thing', 'Thing', 1, {})) })).category).toBeNull();
    expect(one(input([type('X_Soda')], own, { published: listOf(listed('X_Soda', 'Thing', 1, {})) }))).toMatchObject({ group: 'drinks', kindSure: 'medium' }); // nor does it make sure which of them
  });
});
