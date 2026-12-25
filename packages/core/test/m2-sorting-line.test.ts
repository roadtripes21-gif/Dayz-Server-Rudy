// Milestone 2, Goal 2: the owner's own line for a subcategory, "When nothing else fits, use these tiers", which saved changes to his list are taken for real ones, and what the service and the screens ask for.
import { describe, it, expect } from 'vitest';
import { changeFor, isListChange, itemsNow, listNow, parseTypes, sortItems, zonesOf, type ItemFact, type ListChange, type SortInput } from '../src/index';

const type = (name: string, o: { n?: number; c?: string; v?: string[] } = {}) => `<type name="${name}"><nominal>${o.n ?? 1}</nominal><min>1</min>${o.c ? `<category name="${o.c}"/>` : ''}${(o.v ?? []).map((v) => `<value name="${v}"/>`).join('')}</type>`;
const entries = (types: string[]) => parseTypes(new TextEncoder().encode(`<types>\n${types.join('\n')}\n</types>`)).entries;
const categories = new Set(['weapons', 'clothes', 'tools']); const OWN = [type('Place', { c: 'tools', v: ['Tier1', 'Tier2', 'Tier3'] }), type('GameVest', { c: 'clothes', v: ['Tier3'] }), type('Rare', { n: 0, c: 'tools', v: ['Hidden'] })];
const line = (group: string, tiers: string[], id = '1'): ListChange => ({ id, do: 'tiers', group, tiers, was: [] });
const input = (mod: string[], changes: ListChange[]): SortInput => ({ files: [{ path: 'db/types.xml', mod: null, entries: entries(OWN) }, { path: 'mods/m/types.xml', mod: 'm', entries: entries(mod) }], categories, tiers: new Set(['Tier1', 'Tier2', 'Tier3', 'Hidden']), list: listNow(changes, categories), published: null, factsOf: () => [], market: new Map(), chosen: new Map() });
const one = (mod: string, ...changes: ListChange[]) => sortItems(input([mod], changes)).families[0]!;

describe("the owner's own tiers for a subcategory", () => {
  it('are suggested for an item there that Studio finds no other tiers for, also in place of those its mod gave it, and are never surer than Medium or than the kind', () => {
    const boots = type('X_Boots', { c: 'clothes', v: ['Tier1'] }); expect(one(boots)).toMatchObject({ group: 'footwear', tiers: null, how: 'none' });
    const f = one(boots, line('footwear', ['Tier3', 'Tier2'])); expect(f).toMatchObject({ group: 'footwear', tiers: ['Tier2', 'Tier3'], how: 'group', tiersSure: 'medium', sure: 'medium', based: null, note: null }); expect(changeFor(f.items[0]!, f)).toEqual({ tiers: ['Tier2', 'Tier3'] });
    expect(one(type('X_BootsThing'), line('footwear', ['Tier2']))).toMatchObject({ kindSure: 'low', tiersSure: 'low', tiers: ['Tier2'] });
  });
  it('never go before the closest item, before a corrected spelling, or into another subcategory', () => {
    expect(one(type('X_GameVest', { c: 'clothes' }), line('vests', ['Tier1']))).toMatchObject({ how: 'match', based: 'GameVest', tiers: ['Tier3'] }); expect(one(type('X_Boots', { c: 'clothes', v: ['tier1'] }), line('footwear', ['Tier2']))).toMatchObject({ how: 'spelling', tiers: ['Tier1'] });
    expect(one(type('X_Boots', { c: 'clothes' }), line('hats', ['Tier2']))).toMatchObject({ tiers: null, how: 'none' }); expect(one(type('X_Zorb', { c: 'clothes' }), line('hats', ['Tier2']))).toMatchObject({ group: null, tiers: null });
  });
  it('go before a guess that Studio itself says does not fit, and not before another guess', () => {
    const fact = (n: string, slot: string, ammo: string, weight: number): ItemFact => ({ mod: 'm', sourceFile: 'f', section: 'CfgVehicles', classname: n, parent: null, parentChain: [n], chainStatus: 'resolved', baseMods: [], definedIn: [], conflicts: [], damage: {}, protection: {}, capacity: { count: 10 }, inheritedFrom: {}, unreadable: [], entryHash: 'h', slot: [slot], ammo, weight, itemSize: [1, 3] });
    const made = (from: string | null, slot: string, ammo: string, weight: number, ...changes: ListChange[]) => { const f = [{ ...fact('X_Vest', slot, ammo, weight), parentChain: ['X_Vest', ...(from ? [from] : [])] }, fact('GameVest', 'Vest', 'Bullet_A', 500)]; return sortItems({ ...input([type('X_Vest', { c: 'clothes' })], changes), factsOf: (n) => f.filter((x) => x.classname === n) }).families[0]!; };
    const vest = (...a: [string, string, number, ...ListChange[]]) => made(null, ...a); const his = line('vests', ['Tier1']); expect([vest('Vest', 'Bullet_B', 500), vest('Pouch', 'Bullet_A', 500), vest('Vest', 'Bullet_A', 1600)].map((f) => [f.how, f.tiersSure, f.note])).toEqual([['match', 'low', 'other ammunition'], ['match', 'low', 'goes somewhere else'], ['match', 'low', null]]);
    expect([vest('Vest', 'Bullet_B', 500, his), vest('Pouch', 'Bullet_A', 500, his), vest('Vest', 'Bullet_A', 1600, his)].map((f) => [f.how, f.tiers])).toEqual([['group', ['Tier1']], ['group', ['Tier1']], ['match', ['Tier3']]]);
    expect(made('GameVest', 'Pouch', 'Bullet_A', 500)).toMatchObject({ how: 'parent', tiersSure: 'low', note: 'goes somewhere else' }); expect(made('GameVest', 'Pouch', 'Bullet_A', 500, his)).toMatchObject({ how: 'group', tiers: ['Tier1'] }); expect(made('GameVest', 'Vest', 'Bullet_A', 500, his).how).toBe('parent');
  });
  it('stand in where a mod has only tiers the map does not know; the ones it does know stay', () => {
    expect(one(type('X_Boots', { c: 'clothes', v: ['Tier13'] }), line('footwear', ['Tier2']))).toMatchObject({ how: 'group', tiers: ['Tier2'] }); expect(one(type('X_Boots', { c: 'clothes', v: ['Tier1', 'Tier13'] }), line('footwear', ['Tier2']))).toMatchObject({ how: 'undefined', tiers: ['Tier1'] });
  });
  it('count only as far as they are places on the map', () => { expect(one(type('X_Boots'), line('footwear', ['Hidden', 'Tier9']))).toMatchObject({ tiers: null }); expect(one(type('X_Boots'), line('footwear', ['Hidden', 'Tier2']))).toMatchObject({ tiers: ['Tier2'] }); });
  it("hold for what a rule of his puts there, and a merge keeps the line of the one that stays", () => {
    const rig: ListChange = { id: '2', do: 'add', group: 'own-1', category: 'clothes', name: 'Rigs', rule: ['BADGER'] }; expect(one(type('X_BADGER'), rig, line('own-1', ['Tier2'], '3'))).toMatchObject({ group: 'own-1', how: 'group', tiers: ['Tier2'], tiersSure: 'medium' });
    const both = listNow([line('hats', ['Tier1']), line('vests', ['Tier2'], '2'), { id: '3', do: 'merge', group: 'hats', into: 'vests' }], categories); expect(both.groups.find((g) => g.id === 'vests')!.tiers).toEqual(['Tier2']);
    const none = listNow([line('hats', ['Tier1']), { id: '3', do: 'merge', group: 'hats', into: 'vests' }], categories); expect(none.groups.find((g) => g.id === 'vests')!.tiers).toEqual([]);
  });
  it('can be undone', () => expect(one(type('X_Boots'), line('footwear', ['Tier2']), { id: '2', do: 'undo', change: '1' })).toMatchObject({ tiers: null, how: 'none' }));
});

describe('a saved change to the list', () => {
  const good: Omit<ListChange, 'id'>[] = [{ do: 'add', group: 'own-1', category: 'clothes', name: 'Rigs' }, { do: 'add', group: 'own-1', category: 'clothes', name: 'Rigs', rule: ['A'] }, { do: 'rename', group: 'a', name: 'b', was: 'c' }, { do: 'rule', group: 'a', rule: [], was: ['b'] }, { do: 'tiers', group: 'a', tiers: ['Tier1'], was: [] }, { do: 'merge', group: 'a', into: 'b' }, { do: 'remove', group: 'a' }, { do: 'undo', change: '1' }] as never;
  it('is known in each of its forms', () => { for (const c of good) expect([c, isListChange(c)]).toEqual([c, true]); });
  it('is damage when a part is missing or is something else', () => {
    for (const c of good) for (const k of Object.keys(c)) if (!(k === 'rule' && (c as { do: string }).do === 'add')) { const part = { ...c } as Record<string, unknown>; delete part[k]; expect([k, part, isListChange(part)]).toEqual([k, part, false]); expect(isListChange({ ...c, [k]: 7 })).toBe(false); }
    for (const x of [null, undefined, 'add', 7, [], { do: 'burn', group: 'a' }, { do: 'rule', group: 'a', rule: [1], was: [] }, { do: 'add', group: 'own-1', category: 'clothes', name: 'Rigs', rule: 'A' }]) expect(isListChange(x)).toBe(false);
  });
});

describe('what the service and the screens ask the engine for', () => {
  const tiers = new Set(['Tier1', 'Tier2', 'Tier3', 'Hidden']); const names = (types: string[]) => entries(types);
  it('the places of the map are the tiers its own items with stock have, as far as they are defined', () => {
    expect([...zonesOf(names([...OWN, type('Odd', { v: ['Tier9'] })]), tiers)].sort()).toEqual(['Tier1', 'Tier2', 'Tier3']); expect([...zonesOf(names([type('Rare', { n: 0, v: ['Tier1'] })]), tiers)]).toEqual([]);
  });
  it('what a file says about an item now is the same as in the families', () => {
    const mod = [type('X_Vest', { c: 'clothes', v: ['tier1'] }), type('X_Vest', { c: 'clothes', v: ['tier1'] }), type('X_Gone', { n: 0, c: 'tools' }), type('X_Rare', { v: ['Hidden'] })]; const now = itemsNow(names(mod), { path: 'mods/m/types.xml', mod: 'm' }, tiers, new Set(['Tier1', 'Tier2', 'Tier3']));
    expect([...now.values()].map((i) => [i.name, i.copies, i.aside, i.respelt])).toEqual([['X_Vest', 2, null, { tier1: 'Tier1' }], ['X_Gone', 1, 'no stock', {}], ['X_Rare', 1, 'not a place', {}]]);
    const all = sortItems(input(mod, [])).families.flatMap((f) => f.items); expect(all).toHaveLength(3); for (const i of all) expect(now.get(i.name)).toEqual(i);
  });
  it("the map's own items come in families too: one category and one subcategory each", () => {
    const own = [type('GameVest_Black', { c: 'clothes', v: ['Tier1'] }), type('GameVest_Green', { c: 'clothes', v: ['Tier2'] }), type('GameVest_Red', { c: 'tools' }), type('Lamp', { c: 'tools' })]; const s = sortItems({ ...input([], []), files: [{ path: 'db/types.xml', mod: null, entries: names(own) }] });
    expect(s.ownFamilies.map((f) => ({ ...f, items: [...f.items].sort() }))).toEqual([
      { path: 'db/types.xml', name: 'GameVest', differ: 'colours', category: 'clothes', group: 'vests', items: ['GameVest_Black', 'GameVest_Green'] },
      { path: 'db/types.xml', name: 'GameVest_Red', differ: null, category: 'tools', group: null, items: ['GameVest_Red'] }, { path: 'db/types.xml', name: 'Lamp', differ: null, category: 'tools', group: 'electrics', items: ['Lamp'] }]);
  });
  it('the list knows every subcategory there is or was, and none whose adding was undone', () => {
    const add = (id: string, group: string): ListChange => ({ id, do: 'add', group, category: 'clothes', name: group }); const list = listNow([add('1', 'own-1'), add('2', 'own-2'), { id: '3', do: 'remove', group: 'hats' }, { id: '4', do: 'merge', group: 'own-1', into: 'vests' }, { id: '5', do: 'undo', change: '2' }], categories);
    expect(['vests', 'hats', 'own-1', 'own-2', 'own-3'].map((g) => [g, list.knows(g), list.now(g)])).toEqual([['vests', true, 'vests'], ['hats', true, null], ['own-1', true, 'vests'], ['own-2', false, null], ['own-3', false, null]]);
  });
});
