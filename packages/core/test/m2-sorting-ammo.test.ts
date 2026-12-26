// The owner's table of tiers by ammunition (approved 26 December 2026): which items are for which ammunition, the draft, and what a saved line does. Everything is made up.
import { describe, it, expect } from 'vitest';
import { isListChange, listNow, parseItemList, parseTypes, sortItems, type Chosen, type ItemFact, type ListChange, type SortInput } from '../src/index';

const categories = new Set(['weapons', 'clothes', 'tools']); const tiers = new Set(['T1', 'T2', 'T3', 'T4', 'T5', 'Hidden']);
const type = (name: string, v: string[] = [], n = 5, c = 'weapons') => `<type name="${name}"><nominal>${n}</nominal><min>1</min><category name="${c}"/>${v.map((t) => `<value name="${t}"/>`).join('')}</type>`;
const entries = (...t: string[]) => parseTypes(new TextEncoder().encode(`<types>${t.join('')}</types>`)).entries;
const fact = (classname: string, o: Partial<ItemFact> & { chain?: string[] } = {}): ItemFact => ({ mod: 'm', sourceFile: 'f', section: 'CfgWeapons', classname, parent: null, parentChain: [classname, ...(o.chain ?? [])], chainStatus: 'resolved', baseMods: [], definedIn: [], conflicts: [], damage: {}, protection: {}, capacity: {}, inheritedFrom: {}, unreadable: [], entryHash: '', ...o });
const gun = (name: string, ...rounds: string[]) => fact(name, { chamberableFrom: rounds }); const round = (name: string, bullet: string) => fact(name, { section: 'CfgMagazines', chain: ['Ammunition_Base', 'Magazine_Base'], ammo: bullet }); const mag = (name: string, bullet: string) => fact(name, { section: 'CfgMagazines', chain: ['Magazine_Base'], ammo: bullet });
const bullet = (name: string, damage: number, speed: number) => fact(name, { section: 'CfgAmmo', damage: { 'DamageApplied.Health.damage': damage, typicalSpeed: speed } });
const LIST = parseItemList(new TextEncoder().encode(JSON.stringify({ meta: { madeBy: 'x', date: '2026-01-01' }, mods: ['Game'], cats: ['Ammo'], fields: ['Group'], prices: { ammo_7: [1, 2, -1, 1] }, items: [['Ammo_7', '7mm Rounds'], ['Ammo_7Tracer', '7mm Tracer Rounds'], ['Ammo_9', '9mm Rounds'], ['X_Ammo_20', '20mm Rounds']].map(([k, n]) => ({ c: 0, k, n, m: 0, s: {} })) })));
if (!LIST.ok) throw new Error(LIST.issues[0]!.message);

const FACTS = [
  bullet('B7', 100, 800), bullet('B7T', 100, 800), bullet('B9', 40, 350), bullet('B20', 90, 780), bullet('B45', 45, 300), round('Ammo_7', 'B7'), round('Ammo_7Tracer', 'B7T'), round('Ammo_9', 'B9'), round('X_Ammo_20', 'B20'), round('X_Ammo_45', 'B45'), round('X_Ammo_Lone', 'BLone'),
  gun('Game_Rifle', 'Ammo_7', 'Ammo_7Tracer', 'Loader_7', 'todo'), gun('Game_Rifle2', 'Ammo_7'), gun('Game_Pistol', 'Ammo_9'), mag('Loader_7', 'B7'), mag('Mag_Game_Rifle', 'B7T'), mag('Mag_Game_Pistol', 'B9'),
  gun('X_Rifle', 'Ammo_7Tracer'), mag('Mag_X_Rifle', 'B7'), gun('X_Cannon', 'X_Ammo_20'), mag('Mag_X_Cannon', 'B20'), gun('X_Revolver', 'X_Ammo_45'), gun('X_Odd', 'Unheard_Of'),
];
const factsOf = (name: string) => FACTS.filter((f) => f.classname.toLowerCase() === name.toLowerCase());
const OWN = [type('Place', ['T1', 'T2', 'T3', 'T4', 'T5'], 5, 'tools'), type('Game_Rifle', ['T3', 'T4']), type('Game_Rifle2', ['T3', 'T4', 'T5']), type('Game_Pistol', ['T1']), type('Mag_Game_Rifle', ['T2', 'T3']), type('Mag_Game_Pistol', ['T1', 'T2'])];
const MOD = [type('X_Rifle', ['T5']), type('Mag_X_Rifle', ['T5']), type('X_Cannon', ['T5']), type('Mag_X_Cannon', ['T5']), type('X_Revolver', ['T1']), type('X_Ammo_Lone', ['T5']), type('X_Odd', ['T5'])];
const sort = (o: { mod?: string[]; own?: string[]; lines?: ReturnType<typeof LINE>[]; changes?: ListChange[] } & Partial<SortInput> = {}) => { const { mod = MOD, own = OWN, lines, changes, ...more } = o; return sortItems({ files: [{ path: 'own', mod: null, entries: entries(...own) }, { path: 'mod', mod: 'Demo', entries: entries(...mod) }], categories, tiers, list: listNow(changes ?? (lines ? [{ id: '1', do: 'ammo', lines }] : []), categories), published: LIST, factsOf, market: new Map(), chosen: new Map(), ...more }); };
const family = (s: ReturnType<typeof sort>, name: string) => s.families.find((f) => f.items.some((i) => i.name === name))!; const said = (s: ReturnType<typeof sort>, name: string) => { const f = family(s, name); return [f.how, f.tiers, f.tiersSure, f.note]; };
const LINE = (ammo: string, guns: string[], rest: string[] = []) => ({ ammo, name: `line ${ammo}`, guns, rest, was: null });

describe('the ammunition of the mods', () => {
  it('is a line for each: how many guns, magazines and rounds, the tiers they have today, and a draft from the map\'s own', () => {
    const { rows, unused } = sort().ammo(); expect(unused).toEqual([]); expect(rows).toEqual([
      { ammo: 'x_ammo_20', name: '20mm', mods: [{ mod: 'Demo', guns: 1, rest: 1 }], today: ['T5'], own: { guns: 0, rest: 0 }, near: '7mm', draft: { guns: ['T3', 'T4', 'T5'], rest: ['T2', 'T3'] }, saved: null },
      { ammo: 'ammo_7', name: '7mm', mods: [{ mod: 'Demo', guns: 1, rest: 1 }], today: ['T5'], own: { guns: 2, rest: 1 }, near: null, draft: { guns: ['T3', 'T4', 'T5'], rest: ['T2', 'T3'] }, saved: null },
      { ammo: 'x_ammo_45', name: 'x_ammo_45', mods: [{ mod: 'Demo', guns: 1, rest: 0 }], today: ['T1'], own: { guns: 0, rest: 0 }, near: '9mm', draft: { guns: ['T1', 'T2'], rest: ['T1', 'T2'] }, saved: null },
    ]);
  });
  it('takes only what spawns, whose entry Studio changes, and whose mod does not say itself where it goes', () => {
    const count = (mod: string[], more: Partial<SortInput> = {}) => sort({ mod, ...more }).ammo().rows.map((r) => [r.ammo, r.mods[0]!.guns, r.mods[0]!.rest, r.today]);
    expect(count([type('X_Rifle', ['T5']), type('Mag_X_Rifle', ['T1'])])).toEqual([['ammo_7', 1, 1, null]]); expect(count([type('X_Rifle', ['T5']), type('Mag_X_Rifle', ['T1'], 0)])).toEqual([['ammo_7', 1, 0, ['T5']]]); expect(count([type('X_Rifle', ['Hidden'])])).toEqual([]);
    expect(count([type('X_Rifle', ['T5']), type('Mag_X_Rifle', ['T5'])], { older: { map: 'Old', tiers: new Map([['T5', ['T1']]]), items: new Map([['x_rifle', ['T5']]]) } })).toEqual([['ammo_7', 0, 1, ['T5']]]);
  });
  it('the draft is the set that is most like the map\'s own, item by item, never fewer than two tiers, and the widest of two as good', () => {
    const draft = (...own: string[][]) => sort({ mod: [type('X_Rifle')], own: [OWN[0]!, ...own.map((v, k) => type(['Game_Rifle', 'Game_Rifle2'][k]!, v))] }).ammo().rows[0]!.draft.guns;
    expect(draft(['T1', 'T2'], ['T1', 'T2'])).toEqual(['T1', 'T2']); expect(draft(['T4'], ['T4'])).toHaveLength(2); expect(draft(['T4'], ['T4'])).toContain('T4'); expect(draft(['T1', 'T2', 'T3', 'T4'], ['T3', 'T4'])).toEqual(['T1', 'T2', 'T3', 'T4']);
  });
  it('a map with a great many tiers gets a draft too, and in time', () => {
    const many = Array.from({ length: 40 }, (_, k) => `Z${k}`); const s = sortItems({ files: [{ path: 'own', mod: null, entries: entries(type('Place', many, 5, 'tools'), type('Game_Rifle', ['Z7', 'Z9'])) }, { path: 'mod', mod: 'Demo', entries: entries(type('X_Rifle')) }], categories, tiers: new Set(many), list: listNow([], categories), published: null, factsOf, market: new Map(), chosen: new Map() });
    expect(s.ammo().rows[0]!.draft.guns).toEqual(['Z7', 'Z9']);
  });
  it('without a gun on the map and without anything measured there is no draft', () => expect(sort({ factsOf: (n) => factsOf(n).filter((f) => f.section !== 'CfgAmmo') }).ammo().rows.map((r) => [r.ammo, r.near, r.draft.guns.length])).toEqual([['x_ammo_20', null, 0], ['ammo_7', null, 3], ['x_ammo_45', null, 0]]));
});

describe('a line the owner saved', () => {
  const lines = [LINE('ammo_7tracer', ['T1', 'T5'], ['T2'])];
  it('gives his tiers to the guns, and the others to the magazines, wherever Studio only guesses, and is never surer than Medium', () => {
    const s = sort({ lines }); expect(said(s, 'X_Rifle')).toEqual(['ammo', ['T1', 'T5'], 'medium', '7mm']); expect(said(s, 'Mag_X_Rifle').slice(0, 2)).toEqual(['ammo', ['T2']]); expect(['medium', 'low']).toContain(family(s, 'Mag_X_Rifle').tiersSure);
    expect(s.why(family(s, 'X_Rifle').id)!.ammo).toEqual({ name: '7mm', part: 'guns' }); expect(s.why(family(s, 'Mag_X_Rifle').id)!.ammo).toEqual({ name: '7mm', part: 'rest' }); expect(s.ammo().rows.find((r) => r.name === '7mm')!.saved).toEqual({ guns: ['T1', 'T5'], rest: ['T2'] });
  });
  it('says nothing about other ammunition, about something that is no gun, magazine or round, or where no number is lit', () => {
    const plain = sort(), s = sort({ lines }); for (const n of ['X_Cannon', 'X_Revolver', 'X_Odd']) expect(said(s, n)).toEqual(said(plain, n)); expect(s.why(family(s, 'X_Cannon').id)!.ammo).toBeNull(); const empty = sort({ lines: [LINE('ammo_7', [], ['T2'])] }); expect(said(empty, 'X_Rifle')).toEqual(said(plain, 'X_Rifle')); expect(said(empty, 'Mag_X_Rifle')[1]).toEqual(['T2']);
  });
  it('gives way to proof in the mods\' own files, to older tier numbers and to what he approved, and never touches an item only he sorts', () => {
    const size = { weight: 900, itemSize: [3, 2], damage: { hit: 9, initSpeed: 300, 'DamageSystem.GlobalHealth.Health.hitpoints': 80 } }; const proof = (o: Partial<Parameters<typeof sort>[0]> = {}) => sort({ mod: [type('X_Pistol', ['T5'])], own: [...OWN.filter((t) => !t.includes('"Game_Pistol"')), ...['Game_Pistol', 'Game_Revolver'].map((n) => type(n, ['T1', 'T2']))], factsOf: (n) => (n === 'Game_Revolver' ? [{ ...gun(n, 'Ammo_9'), ...size }] : n === 'X_Pistol' ? [{ ...gun('X_Pistol', 'Ammo_9'), parentChain: ['X_Pistol', 'Game_Pistol'], ...size }] : factsOf(n).map((f) => (n === 'Game_Pistol' ? { ...f, ...size } : f))), ...o });
    const nine = [LINE('ammo_9', ['T4'])]; expect(said(proof(), 'X_Pistol').slice(0, 3)).toEqual(['parent', ['T1', 'T2'], 'high']); expect(said(proof({ lines: nine }), 'X_Pistol')).toEqual(said(proof(), 'X_Pistol')); expect(said(proof({ lines: nine, factsOf: (n) => (n === 'X_Pistol' ? [gun('X_Pistol', 'Ammo_9')] : factsOf(n)) }), 'X_Pistol').slice(0, 2)).toEqual(['ammo', ['T4']]);
    const older = { map: 'Old', tiers: new Map([['T5', ['T4']]]), items: new Map([['x_rifle', ['T5']]]) }; expect(said(sort({ lines, older }), 'X_Rifle').slice(0, 2)).toEqual(['older', ['T4']]);
    const chosen = new Map<string, Chosen>([['mod\0X_Rifle', { category: 'weapons', group: 'assault-rifles', tiers: ['T3'] }]]); expect(family(sort({ lines, chosen }), 'X_Rifle')).toMatchObject({ how: 'yours', tiers: ['T3'], instead: { tiers: ['T1', 'T5'] } }); expect(said(sort({ mod: [type('X_Rifle', ['Hidden'])], lines }), 'X_Rifle').slice(0, 2)).toEqual(['special', null]);
  });
  it('goes before his tiers for a subcategory, which are for what nothing else fits', () => {
    const group = family(sort(), 'X_Rifle').group!; const own: ListChange = { id: '0', do: 'tiers', group, tiers: ['T4'], was: [] }; expect(said(sort({ changes: [own, { id: '1', do: 'ammo', lines }] }), 'X_Rifle').slice(0, 2)).toEqual(['ammo', ['T1', 'T5']]);
  });
  it('a tier the map has no more is left out, and a line for ammunition nothing is for is named', () => {
    const { rows, unused } = sort({ lines: [LINE('gone_round', ['T1']), LINE('ammo_9', ['T1']), LINE('ammo_7', ['T1', 'Hidden', 'T9'])] }).ammo(); expect(unused).toEqual(['line gone_round', 'line ammo_9']); expect(rows.find((r) => r.ammo === 'ammo_7')!.saved).toEqual({ guns: ['T1'], rest: [] });
  });
  it('is known by the round it was saved with, also when its ammunition has a shorter name now', () => expect(sort({ lines }).ammo().rows.map((r) => [r.ammo, r.name, r.saved?.guns])).toEqual([['x_ammo_20', '20mm', undefined], ['ammo_7tracer', '7mm', ['T1', 'T5']], ['x_ammo_45', 'x_ammo_45', undefined]]));
  it('stays a line of its own when a new gun takes the rounds of two of them, so neither is gone without a word', () => {
    const both = [type('X_Both', ['T5']), ...MOD]; const facts = (n: string) => (n === 'X_Both' ? [gun(n, 'X_Ammo_20', 'X_Ammo_45')] : factsOf(n)); const names = (s: ReturnType<typeof sort>) => s.ammo().rows.map((r) => [r.ammo, r.mods[0]!.guns, r.saved?.guns]);
    expect(names(sort({ mod: both, factsOf: facts }))).toEqual([['x_ammo_20', 3, undefined], ['ammo_7', 1, undefined]]); // nothing saved: one ammunition
    const two = sort({ mod: both, factsOf: facts, lines: [LINE('x_ammo_20', ['T3'], ['T3']), LINE('x_ammo_45', ['T1'])] }); expect(names(two)).toEqual([['x_ammo_20', 2, ['T3']], ['ammo_7', 1, undefined], ['x_ammo_45', 1, ['T1']]]); expect(two.ammo().unused).toEqual([]);
    expect(['X_Cannon', 'X_Revolver', 'X_Both'].map((n) => said(two, n)[1])).toEqual([['T3'], ['T1'], ['T3']]);
  });
  it('also goes for two rounds whose names differ in a number only: they are for other ammunition, so they are no family', () => {
    const mod = [...MOD, type('X_Ammo_20', ['T5']), type('X_Ammo_45', ['T5'])]; expect(family(sort({ mod }), 'X_Ammo_20').items.map((i) => i.name)).toEqual(['X_Ammo_20']); expect(family(sort({ mod, factsOf: () => [], published: null }), 'X_Ammo_20').items).toHaveLength(2); // what they are for is not known then
    const s = sort({ mod, lines: [LINE('x_ammo_20', [], ['T3']), LINE('x_ammo_45', [], ['T1'])] }); expect(['X_Ammo_20', 'X_Ammo_45'].map((n) => said(s, n).slice(0, 2))).toEqual([['ammo', ['T3']], ['ammo', ['T1']]]);
  });
});

describe('the table in the owner\'s list of changes', () => {
  const A: ListChange = { id: '1', do: 'ammo', lines: [LINE('a', ['T1'])] }, B: ListChange = { id: '2', do: 'ammo', lines: [LINE('b', ['T2']), LINE('a', ['T3'])] };
  it('has of each line what he saved last, and an undo brings the one before back', () => {
    const now = (...c: ListChange[]) => listNow(c, categories).ammo.map((l) => l.ammo + l.guns.join('')); const undo = (change: string): ListChange => ({ id: '3', do: 'undo', change }); expect(now()).toEqual([]); expect(now(A, B)).toEqual(['aT3', 'bT2']); expect(now(A, B, undo('2'))).toEqual(['aT1']); expect(now(A, B, undo('1'))).toEqual(['bT2', 'aT3']); expect(now(A, undo('1'))).toEqual([]);
  });
  it('is only read when it is whole', () => { const l = LINE('a', ['T1']); for (const lines of [undefined, 'x', [null], [{ ...l, ammo: '' }], [{ ...l, name: undefined }], [{ ...l, rest: undefined }], [{ ...l, guns: [1] }], [{ ...l, was: undefined }], [{ ...l, was: { guns: [] } }]]) expect(isListChange({ do: 'ammo', lines })).toBe(false); expect(isListChange(A)).toBe(true); });
});
