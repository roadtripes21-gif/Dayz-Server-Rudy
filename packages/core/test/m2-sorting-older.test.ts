// Milestone 2, Goal 2: a mod whose loot file uses the tier numbers of an older version of the map. Studio suggests what those places are called today (the owner's yes of 26 December 2026).
import { describe, it, expect } from 'vitest';
import { changeFor, listNow, parseOlderTiers, parseTypes, sortItems, type ItemFact, type ListChange, type SortInput } from '../src/index';

const type = (name: string, o: { n?: number; c?: string; v?: string[] } = {}) => `<type name="${name}"><nominal>${o.n ?? 1}</nominal><min>1</min>${o.c ? `<category name="${o.c}"/>` : ''}${(o.v ?? []).map((v) => `<value name="${v}"/>`).join('')}</type>`;
const entries = (types: string[]) => parseTypes(new TextEncoder().encode(`<types>\n${types.join('\n')}\n</types>`)).entries;
const categories = new Set(['weapons', 'clothes', 'tools']);
const OWN = [type('Place', { c: 'tools', v: ['Tier1', 'Tier2', 'Tier3', 'Tier4', 'Tier5'] }), type('GameVest', { c: 'clothes', v: ['Tier1'] }), type('Rare', { n: 0, c: 'tools', v: ['Hidden'] })];
const text = (x: unknown) => new TextEncoder().encode(typeof x === 'string' ? x : JSON.stringify(x));
const FILE = { about: 'made up', map: 'Demo Island of 2021', tiers: { Tier2: ['Tier2', 'Tier3'], Tier3: ['Tier1', 'Tier2'], Tier8: ['Tier4'], Tier9: ['Tier5'] }, items: { X_Vest: ['Tier8', 'Tier9'], X_Vest_Tan: ['Tier8', 'Tier9'], X_Vest_Red: ['Tier8'], X_Boots: ['Tier2', 'Tier3'] } };
const read = (x: unknown) => { const r = parseOlderTiers(text(x)); if (!r.ok) throw new Error(r.message); return r.older; };
const input = (mod: string[], more: Partial<SortInput> = {}, changes: ListChange[] = []): SortInput => ({ files: [{ path: 'db/types.xml', mod: null, entries: entries(OWN) }, { path: 'mods/m/types.xml', mod: 'm', entries: entries(mod) }], categories, tiers: new Set(['Tier1', 'Tier2', 'Tier3', 'Tier4', 'Tier5', 'Hidden']), list: listNow(changes, categories), published: null, factsOf: () => [], market: new Map(), chosen: new Map(), older: read(FILE), ...more });
const one = (mod: string[], more: Partial<SortInput> = {}, changes: ListChange[] = []) => { const s = sortItems(input(mod, more, changes)); expect(s.families).toHaveLength(1); const f = s.families[0]!; return { ...f, why: s.why(f.id)! }; };
const fact = (n: string): ItemFact => ({ mod: 'm', sourceFile: 'f', section: 'CfgVehicles', classname: n, parent: null, parentChain: [n], chainStatus: 'resolved', baseMods: [], definedIn: [], conflicts: [], damage: {}, protection: {}, capacity: { count: 10 }, inheritedFrom: {}, unreadable: [], entryHash: 'h', slot: ['Vest'], weight: 500, itemSize: [3, 3] });

describe('the file with the older tier numbers', () => {
  it('is read, and what it says about itself is kept', () => {
    const o = read(FILE); expect(o.map).toBe('Demo Island of 2021'); expect(o.tiers.get('Tier2')).toEqual(['Tier2', 'Tier3']); expect(o.items.get('x_vest')).toEqual(['Tier8', 'Tier9']); // the game does not tell capitals apart in the name of an item
    expect(read(`\uFEFF${JSON.stringify(FILE)}`).items.size).toBe(4);
  });
  it('is refused as a whole, with the reason, when a part is missing or says something else', () => {
    const said = (x: unknown) => { const r = parseOlderTiers(text(x)); return r.ok ? 'read' : r.message; };
    expect(said('{"map": ')).toMatch(/not complete|no JSON/); expect(said('')).toMatch(/not complete|no JSON/); for (const x of [null, [], 7, 'x']) expect(said(JSON.stringify(x))).toMatch(/map, tiers and items/);
    for (const k of ['map', 'tiers', 'items']) { expect(said({ ...FILE, [k]: undefined }), k).toMatch(/map, tiers and items/); expect(said({ ...FILE, [k]: 7 }), k).toMatch(/map, tiers and items/); } expect(said({ ...FILE, map: ' ' })).toMatch(/map, tiers and items/);
    expect(said({ ...FILE, tiers: { ...FILE.tiers, Tier8: 'Tier4' } })).toMatch(/Tier8/); expect(said({ ...FILE, tiers: { ...FILE.tiers, Tier8: [] } })).toMatch(/Tier8/); expect(said({ ...FILE, items: { X_Vest: [4] } })).toMatch(/X_Vest/); expect(said({ ...FILE, items: { X_Vest: [] } })).toMatch(/X_Vest/);
    expect(said({ ...FILE, items: { X_Vest: ['Tier8', 'Tier12'] } })).toMatch(/Tier12.*X_Vest|X_Vest.*Tier12/); // it does not say what that one is today
  });
});

describe('an item whose mod uses older tier numbers', () => {
  it('gets the tiers those places have today, at Medium, and "Why?" names each number', () => {
    const f = one([type('X_Vest', { c: 'clothes', v: ['Tier8', 'Tier9'] })]);
    expect(f).toMatchObject({ how: 'older', tiers: ['Tier4', 'Tier5'], tiersSure: 'medium', based: null, note: 'Demo Island of 2021', group: 'vests' }); expect(changeFor(f.items[0]!, f)).toEqual({ tiers: ['Tier4', 'Tier5'] });
    expect(f.why.older).toEqual({ map: 'Demo Island of 2021', tiers: [{ was: 'Tier8', now: ['Tier4'] }, { was: 'Tier9', now: ['Tier5'] }] });
  });
  it('that goes for numbers the map has today too: they mean other places now', () => expect(one([type('X_Boots', { c: 'clothes', v: ['Tier3', 'Tier2'] })])).toMatchObject({ how: 'older', tiers: ['Tier1', 'Tier2', 'Tier3'] }));
  it('is not translated a second time: once its file has the tiers of today, Studio says just those', () => {
    const file = [type('X_Boots', { c: 'clothes', v: ['Tier1', 'Tier2', 'Tier3'] })]; const f = one(file); expect(f).toMatchObject({ how: 'older', tiers: ['Tier1', 'Tier2', 'Tier3'] }); expect(changeFor(f.items[0]!, f)).toBeNull();
    const done = one(file, { chosen: new Map([['mods/m/types.xml\0X_Boots', { category: 'clothes', group: f.group, tiers: ['Tier1', 'Tier2', 'Tier3'] }]]) }); expect(done).toMatchObject({ how: 'yours', approved: 'all', instead: null }); expect(done.why.older).toBeNull();
  });
  it('nor is it lost when only the numbers the map does not have were dropped: the others are still old ones', () => {
    const older = read({ ...FILE, items: { X_Vest: ['Tier3', 'Tier8', 'Tier9'] } }); const has = (...v: string[]) => one([type('X_Vest', { c: 'clothes', v })], { older });
    expect(has('Tier3')).toMatchObject({ how: 'older', tiers: ['Tier1', 'Tier2', 'Tier4', 'Tier5'] }); for (const v of [['Tier3', 'Tier8'], ['Tier3', 'Tier4'], ['Tier8', 'Tier9'], []]) expect(has(...v).how, v.join()).not.toBe('older');
  });
  const OLD = ['Tier3', 'Tier8']; const after = (tiers: string[] | null, file: string[], given = OLD) => one([type('X_Vest', { c: 'clothes', v: file })], { older: read({ ...FILE, items: { X_Vest: OLD } }), chosen: new Map([['mods/m/types.xml\0X_Vest', { category: 'clothes', group: 'vests', tiers, given }]]) });
  it('that the owner approved something for before the file was there is a second thought afterwards, with the reason, whatever he approved', () => {
    for (const his of [['Tier3'], ['Tier5'], ['Tier1', 'Tier2']]) { const f = after(his, his); expect(f, his.join()).toMatchObject({ how: 'yours', approved: 'all', tiers: his, instead: { tiers: ['Tier1', 'Tier2', 'Tier4'], sure: 'medium' } }); expect(f.why.older).toEqual({ map: 'Demo Island of 2021', tiers: [{ was: 'Tier3', now: ['Tier1', 'Tier2'] }, { was: 'Tier8', now: ['Tier4'] }] }); }
    const same = after(['Tier1', 'Tier2', 'Tier4'], ['Tier1', 'Tier2', 'Tier4']); expect(same.instead).toBeNull(); expect(same.why.older).toBeNull(); // he has today's already
    expect(after(null, OLD)).toMatchObject({ how: 'yours', instead: { tiers: ['Tier1', 'Tier2', 'Tier4'] } }); // he only said what it is, so its file still has the old ones
    const other = after(['Tier5'], ['Tier5'], ['Tier4']); expect(other.instead?.tiers ?? null).toBeNull(); expect(other.why.older).toBeNull(); // its file never had the old ones
  });
  it('is left to the other rules when its mod says something new since the owner approved it, also when he only said what it is', () => {
    for (const his of [['Tier3'], ['Tier5'], null]) { const f = after(his, ['Tier2', 'Tier4']); expect(f.instead?.tiers ?? null, String(his)).toBeNull(); expect(f.why.older).toBeNull(); }
    const back = after(['Tier3'], ['Tier3'], ['Tier2', 'Tier4']); expect(back.instead?.tiers ?? null).toBeNull(); expect(back.why.older).toBeNull(); // he put his own back over the new ones: they are his word, not the mod's
    const chosen = new Map(['Tan', 'Red'].map((c, i) => [`mods/m/types.xml\0X_Vest_${c}`, { category: 'clothes', group: 'vests', tiers: [`Tier${i + 1}`], given: OLD }])); const two = (...v: string[][]) => one(['Tan', 'Red'].map((c, i) => type(`X_Vest_${c}`, { c: 'clothes', v: v[i]! })), { older: read({ ...FILE, items: { X_Vest_Tan: OLD, X_Vest_Red: OLD } }), chosen });
    expect(two(['Tier1'], ['Tier2'])).toMatchObject({ approved: 'some', how: 'older', tiers: ['Tier1', 'Tier2', 'Tier4'] }); expect(two(['Tier2', 'Tier4'], ['Tier2', 'Tier4']).how).not.toBe('older'); // he approved each colour apart
  });
  it('is left to the other rules when its file says anything else by now: somebody changed it', () => {
    for (const v of [['Tier8'], ['Tier8', 'Tier9', 'Tier1'], ['Tier1'], []]) expect(one([type('X_Vest', { c: 'clothes', v })]).how, v.join()).not.toBe('older');
  });
  it('is left to the other rules when the file does not name it, or when there is no such file', () => {
    expect(one([type('X_Rig_Vest', { c: 'clothes', v: ['Tier8', 'Tier9'] })]).how).not.toBe('older'); const f = one([type('X_Vest', { c: 'clothes', v: ['Tier8', 'Tier9'] })], { older: null }); expect(f.how).toBe('undefined'); expect(f.why.older).toBeNull();
  });
  it('is left to the other rules when the map has a place no longer that it would go to', () => {
    const zones = new Set(['Tier1', 'Tier2', 'Tier3', 'Tier4']); expect(one([type('X_Vest', { c: 'clothes', v: ['Tier8', 'Tier9'] })], { zones })).toMatchObject({ how: 'undefined', tiers: null }); expect(one([type('X_Boots', { c: 'clothes', v: ['Tier2', 'Tier3'] })], { zones }).how).toBe('older');
  });
  it("goes before a guess and before the owner's line for what nothing else fits, and stays behind what he approved", () => {
    const vest = [type('X_Vest', { c: 'clothes', v: ['Tier8', 'Tier9'] })]; const factsOf = (n: string) => (['X_Vest', 'GameVest'].includes(n) ? [fact(n)] : []);
    expect(one(vest, { factsOf, older: null })).toMatchObject({ how: 'match', based: 'GameVest', tiers: ['Tier1'] }); expect(one(vest, { factsOf })).toMatchObject({ how: 'older', tiers: ['Tier4', 'Tier5'], based: null });
    expect(one(vest, {}, [{ id: '1', do: 'tiers', group: 'vests', tiers: ['Tier2'], was: [] }])).toMatchObject({ how: 'older', tiers: ['Tier4', 'Tier5'] });
    expect(one(vest, { chosen: new Map([['mods/m/types.xml\0X_Vest', { category: 'clothes', group: 'vests', tiers: ['Tier3'] }]]) })).toMatchObject({ how: 'yours', tiers: ['Tier3'], instead: { tiers: ['Tier4', 'Tier5'], sure: 'medium' } });
  });
  it("a rule of the owner's still says in which subcategory it goes", () => expect(one([type('X_Vest', { c: 'clothes', v: ['Tier8', 'Tier9'] })], {}, [{ id: '1', do: 'rule', group: 'belts', rule: ['Vest'], was: [] }])).toMatchObject({ how: 'older', group: 'belts', tiers: ['Tier4', 'Tier5'], why: { rule: { word: 'Vest' } } }));
  it('a family does when all of it that is in the game would get the same; one without stock says nothing against that', () => {
    const two = (red: number, v: string[]) => one([type('X_Vest_Tan', { c: 'clothes', v: ['Tier8', 'Tier9'] }), type('X_Vest_Red', { c: 'clothes', n: red, v })]); expect(two(1, ['Tier8']).how).not.toBe('older'); expect(two(0, ['Tier8'])).toMatchObject({ how: 'older', tiers: ['Tier4', 'Tier5'] }); expect(two(1, ['Tier4', 'Tier5']).how).not.toBe('older');
    const none = one([type('X_Vest', { c: 'clothes', n: 0, v: ['Tier8', 'Tier9'] })]); expect(none).toMatchObject({ how: 'older', tiers: ['Tier4', 'Tier5'] }); expect(changeFor(none.items[0]!, none)).toBeNull(); // sorted in Studio only
  });
  it('"Why?" of a family names only the numbers its answer comes from', () => {
    const older = read({ ...FILE, items: { X_Vest_Tan: ['Tier8', 'Tier9'], X_Vest_Red: ['Tier2'] } }); expect(one([type('X_Vest_Tan', { c: 'clothes', v: ['Tier8', 'Tier9'] }), type('X_Vest_Red', { c: 'clothes', n: 0, v: ['Tier2'] })], { older }).why.older!.tiers.map((t) => t.was)).toEqual(['Tier8', 'Tier9']);
  });
  it('the row that corrects spelling does only that, also when the file names its items', () => { for (const older of [FILE, { ...FILE, tiers: { ...FILE.tiers, tier2: ['Tier4'] }, items: { X_Boots: ['tier2'] } }]) expect(one([type('X_Boots', { c: 'clothes', v: older === FILE ? ['tier2', 'tier3'] : ['tier2'] })], { older: read(older) })).toMatchObject({ how: 'spelling', tiers: older === FILE ? ['Tier2', 'Tier3'] : ['Tier2'] }); });
});
