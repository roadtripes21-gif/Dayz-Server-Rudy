// Step 6e (F-091): one effective class from every definition of a class, ordered by CfgPatches requiredAddons. SYNTHETIC configs.
import { describe, it, expect } from 'vitest';
import { parseConfigCpp } from '../src/config';
import { buildFacts, extractPatches, MAX_DEFINITIONS_PER_CLASS, type ModConfig } from '../src/facts';

const P = (name: string, req: string[] = []) => `class CfgPatches { class ${name} { requiredAddons[] = {${req.map((r) => `"${r}"`).join(',')}}; }; };`;
const cfg = (mod: string, file: string, cpp: string): ModConfig => ({ mod, sourceFile: `${mod}/addons/${file}.pbo!config.bin`, root: parseConfigCpp(cpp).root });
const item = (r: ReturnType<typeof buildFacts>, name: string, mod?: string) => { const h = r.items.find((i) => i.classname === name && (!mod || i.mod === mod)); if (!h) throw new Error('no item ' + name); return h; };
const rows = (r: ReturnType<typeof buildFacts>, name: string) => r.items.filter((i) => i.classname.toLowerCase() === name.toLowerCase());

describe('6e: the three real patterns (a full definition, a sound patch, an append), as in Rifle_Base', () => {
  const dz = cfg('DayZServer', 'dz', `${P('DZ_Data')} class CfgWeapons { class RifleCore; class Rifle_Base: RifleCore { weight = 3000; inventorySlot[] = {"Shoulder"}; itemSize[] = {9,3};
    class DamageSystem { class GlobalHealth { class Health { hitpoints = 500; }; }; }; }; class RifleCore { scope = 0; }; };`);
  const sounds = cfg('DayZServer', 'sounds_hpp', `${P('DZ_Sounds_Hpp', ['DZ_Data'])} class CfgWeapons { class Rifle_Base { class AnimEvents { class Sound1 { soundSet = "x"; }; }; }; };`);
  const grave = cfg('2572331007', 'objects_gear_gravecross', `${P('Expansion_Gear', ['DZ_Data'])} class CfgWeapons { class Rifle_Base { inventorySlot[] += {"ExpansionHands"}; }; };`);
  const weapons = cfg('DayZServer', 'weapons_firearms', `${P('DZ_Weapons_Firearms', ['DZ_Data'])} class CfgWeapons { class Rifle_Base; class AK74_Base: Rifle_Base { scope = 0; }; class AK74: AK74_Base { scope = 2; }; };`);
  const skin = cfg('2572331007', 'vanilla_skins', `${P('Expansion_Skins', ['DZ_Weapons_Firearms'])} class CfgWeapons { class AK74_Base; class AK74: AK74_Base { itemSize[] = {10,3}; }; };`);
  const r = buildFacts([dz, sounds, grave, weapons, skin]);
  it('Rifle_Base is one class with all three definitions; AK74 (vanilla plus skin) is one row', () => {
    expect(rows(r, 'Rifle_Base')).toHaveLength(1); expect(item(r, 'Rifle_Base').definedIn).toHaveLength(3);
    expect(rows(r, 'AK74')).toHaveLength(1); expect(item(r, 'AK74').definedIn.map((d) => d.mod).sort()).toEqual(['2572331007', 'DayZServer']);
    expect(r.mergedClasses).toBe(2);
  });
  it('nothing is ambiguous; the chain runs through to RifleCore; the append is added to the full definition\'s list', () => {
    expect(r.chainCounts.ambiguous).toBe(0);
    const ak = item(r, 'AK74'); expect(ak.parentChain).toEqual(['AK74', 'AK74_Base', 'Rifle_Base', 'RifleCore']); expect(ak.chainStatus).toBe('resolved');
    expect(ak.slot).toEqual(['Shoulder', 'ExpansionHands']); expect(ak.weight).toBe(3000); expect(ak.conflicts).toEqual([]);
    expect(ak.damage['DamageSystem.GlobalHealth.Health.hitpoints']).toBe(500);
  });
  it('the skin pack requires the vanilla weapons patch, so its itemSize wins; the row\'s first definition is the earlier config', () => {
    const ak = item(r, 'AK74'); expect(ak.itemSize).toEqual([10, 3]); expect(ak.mod).toBe('DayZServer'); expect(ak.definedIn[0]!.mod).toBe('DayZServer');
  });
});

describe('6e: conflicts and order', () => {
  it('a real conflict between two unordered mods flags only that fact; the other facts of the class stay readable', () => {
    const r = buildFacts([cfg('@A', 'a', `${P('A')} class CfgWeapons { class Base { weight = 1; scope = 2; itemSize[] = {1,1}; }; class K: Base {}; };`), cfg('@B', 'b', `${P('B')} class CfgWeapons { class Base { weight = 2; scope = 2; }; };`)]);
    const k = item(r, 'K'); expect(k.weight).toBeUndefined(); expect(k.scope).toBe(2); expect(k.itemSize).toEqual([1, 1]);
    expect(k.conflicts).toEqual([{ fact: 'weight', mods: ['@A', '@B'], definitions: expect.any(Array) }]);
    expect(k.conflicts[0]!.definitions).toHaveLength(2); expect(item(r, 'Base').conflicts.map((c) => c.fact)).toEqual(['weight']); expect(r.itemsWithConflicts).toBe(2);
  });
  it('equal values are no conflict', () => {
    const r = buildFacts([cfg('@A', 'a', 'class CfgWeapons { class Base { weight = 1; }; };'), cfg('@B', 'b', 'class CfgWeapons { class Base { weight = 1; }; };')]);
    expect(item(r, 'Base').weight).toBe(1); expect(item(r, 'Base').conflicts).toEqual([]);
  });
  it.each([['mod requires vanilla', true], ['vanilla requires mod', false]])('an ordered override: %s, the one that requires the other wins (in both directions)', (_n, modRequires) => {
    const van = cfg('Van', 'v', `${P('Van_Patch', modRequires ? [] : ['Mod_Patch'])} class CfgWeapons { class Base { weight = 1; }; };`);
    const mod = cfg('Mod', 'm', `${P('Mod_Patch', modRequires ? ['Van_Patch'] : [])} class CfgWeapons { class Base { weight = 9; }; };`);
    for (const order of [[van, mod], [mod, van]]) { const b = item(buildFacts(order), 'Base'); expect(b.weight).toBe(modRequires ? 9 : 1); expect(b.conflicts).toEqual([]); }
  });
  it('a transitive requirement orders two configs that do not name each other', () => {
    const a = cfg('A', 'a', `${P('PA')} class CfgWeapons { class Base { weight = 1; }; };`);
    const b = cfg('B', 'b', `${P('PB', ['pa'])} class CfgWeapons { class Other { scope = 1; }; };`);
    const c = cfg('C', 'c', `${P('PC', ['PB'])} class CfgWeapons { class Base { weight = 3; }; };`);
    expect(item(buildFacts([a, b, c]), 'Base').weight).toBe(3); expect(item(buildFacts([c, b, a]), 'Base').weight).toBe(3);
  });
  it('a requiredAddons loop is tolerated: inside it there is no order, so different values conflict; a config requiring the loop is later than both', () => {
    const x = cfg('X', 'x', `${P('PX', ['PY'])} class CfgWeapons { class Base { weight = 1; }; };`);
    const y = cfg('Y', 'y', `${P('PY', ['PX'])} class CfgWeapons { class Base { weight = 2; }; };`);
    expect(item(buildFacts([x, y]), 'Base').conflicts.map((c) => c.fact)).toEqual(['weight']);
    const z = cfg('Z', 'z', `${P('PZ', ['PX'])} class CfgWeapons { class Base { weight = 7; }; };`);
    const r = buildFacts([x, y, z]); expect(item(r, 'Base').weight).toBe(7); expect(item(r, 'Base').conflicts).toEqual([]);
  });
  it('a config with no CfgPatches has no order', () => {
    const a = cfg('A', 'a', `${P('PA')} class CfgWeapons { class Base { weight = 1; }; };`);
    const b = cfg('B', 'b', 'class CfgWeapons { class Base { weight = 2; }; };');
    expect(item(buildFacts([a, b]), 'Base').conflicts.map((c) => c.fact)).toEqual(['weight']);
  });
  it('an append that a later definition replaces outright is lost; appends that nothing overrides are all added', () => {
    const a = cfg('A', 'a', `${P('PA')} class CfgWeapons { class Base { slot_x = 1; attachments[] = {"a"}; }; };`);
    const early = cfg('E', 'e', `${P('PE', ['PA'])} class CfgWeapons { class Base { attachments[] += {"early"}; }; };`);
    const late = cfg('L', 'l', `${P('PL', ['PE'])} class CfgWeapons { class Base { attachments[] = {"late"}; }; };`);
    const free = cfg('F', 'f', 'class CfgWeapons { class Base { attachments[] += {"free"}; }; };');
    expect(item(buildFacts([a, early]), 'Base').attachments).toEqual(['a', 'early']);
    expect(item(buildFacts([a, early, late]), 'Base').attachments).toEqual(['late']);
    expect(item(buildFacts([a, early, free]), 'Base').attachments).toEqual(['a', 'free', 'early']); // a fixed order: configs that require fewer patches first, then by mod name
  });
});

describe('6e: names, parents, nesting, empty declarations', () => {
  it('class and section names that differ only in case are one class; requiredAddons names are matched ignoring case', () => {
    const a = cfg('A', 'a', `${P('DZ_Data')} class cfgweapons { class rifle_base { weight = 5; }; };`);
    const b = cfg('B', 'b', `${P('B', ['dz_DATA'])} class CfgWeapons { class Rifle_Base { weight = 6; }; class Kid: RIFLE_BASE {}; };`);
    const r = buildFacts([a, b]); expect(rows(r, 'rifle_base')).toHaveLength(1); expect(item(r, 'Kid').weight).toBe(6); expect(item(r, 'Kid').parentChain).toEqual(['Kid', 'rifle_base']);
  });
  it('definitions that name different parents with no order: the chain stops there as a parent conflict, never guessed', () => {
    const r = buildFacts([cfg('@A', 'a', 'class CfgWeapons { class P1 { weight = 1; }; class P2 { weight = 2; }; class X: P1 { scope = 2; }; };'), cfg('@B', 'b', 'class CfgWeapons { class X: P2 { scope = 2; }; class Y: X {}; };')]);
    const x = item(r, 'X'); expect(x.chainStatus).toBe('ambiguous'); expect(x.ambiguousMods).toEqual(['@A', '@B']); expect(x.parentChain).toEqual(['X']); expect(x.weight).toBeUndefined(); expect(x.scope).toBe(2);
    const y = item(r, 'Y'); expect(y.chainStatus).toBe('ambiguous'); expect(y.parentChain).toEqual(['Y', 'X']); expect(r.chainCounts.ambiguous).toBe(2);
  });
  it('definitions that name different parents but are ordered: the later one\'s parent wins', () => {
    const a = cfg('@A', 'a', `${P('PA')} class CfgWeapons { class P1 { weight = 1; }; class P2 { weight = 2; }; class X: P1 {}; };`);
    const b = cfg('@B', 'b', `${P('PB', ['PA'])} class CfgWeapons { class X: P2 {}; };`);
    for (const o of [[a, b], [b, a]]) { const x = item(buildFacts(o), 'X'); expect(x.chainStatus).toBe('resolved'); expect(x.parentChain).toEqual(['X', 'P2']); expect(x.weight).toBe(2); }
  });
  it('a definition that names no parent does not disagree with one that does', () => {
    const r = buildFacts([cfg('@A', 'a', 'class CfgWeapons { class P1 { weight = 1; }; class X: P1 {}; };'), cfg('@B', 'b', 'class CfgWeapons { class X { scope = 2; }; };')]);
    expect(item(r, 'X').chainStatus).toBe('resolved'); expect(item(r, 'X').weight).toBe(1); expect(item(r, 'X').scope).toBe(2);
  });
  it('nested classes are merged the same way (DamageSystem, Protection, DamageApplied); a nested conflict flags only that fact', () => {
    const a = cfg('@A', 'a', 'class CfgVehicles { class V { class DamageSystem { class GlobalHealth { class Health { hitpoints = 100; }; }; }; class Protection { melee = 1; }; }; };');
    const b = cfg('@B', 'b', 'class CfgVehicles { class V { class DamageSystem { class GlobalHealth { class Health { hitpoints = 200; }; }; }; class Protection { bullet = 2; melee = 1; }; }; };');
    const c = cfg('@C', 'c', 'class CfgVehicles { class V { class Protection { fire = 3; }; }; };');
    const v = item(buildFacts([a, b, c]), 'V');
    expect(v.protection).toEqual({ melee: 1, bullet: 2, fire: 3 });
    expect(v.damage['DamageSystem.GlobalHealth.Health.hitpoints']).toBeUndefined(); expect(v.conflicts.map((x) => x.fact)).toEqual(['DamageSystem.GlobalHealth.Health.hitpoints']);
  });
  it('a conflicting protection value is flagged under its own name and the others stay', () => {
    const v = item(buildFacts([cfg('@A', 'a', 'class CfgVehicles { class V { class Protection { melee = 1; bullet = 4; }; }; };'), cfg('@B', 'b', 'class CfgVehicles { class V { class Protection { melee = 2; }; }; };')]), 'V');
    expect(v.protection).toEqual({ bullet: 4 }); expect(v.conflicts.map((x) => x.fact)).toEqual(['protection.melee']);
  });
  it('a class with only an empty declaration has no row, and a child of it is unresolved', () => {
    const r = buildFacts([cfg('@A', 'a', 'class CfgWeapons { class Ghost; class K: Ghost { scope = 2; }; };')]);
    expect(rows(r, 'Ghost')).toHaveLength(0); expect(item(r, 'K').chainStatus).toBe('unresolved'); expect(item(r, 'K').unresolvedBase).toBe('Ghost'); expect(r.mergedClasses).toBe(0);
  });
  it('a conflict inherited from a base shows on the child, and a child that sets the value itself is clear of it', () => {
    const r = buildFacts([cfg('@A', 'a', 'class CfgWeapons { class Base { weight = 1; }; class Own: Base { weight = 5; }; class Inh: Base {}; };'), cfg('@B', 'b', 'class CfgWeapons { class Base { weight = 2; }; };')]);
    expect(item(r, 'Own').weight).toBe(5); expect(item(r, 'Own').conflicts).toEqual([]); expect(item(r, 'Inh').conflicts.map((c) => c.fact)).toEqual(['weight']);
  });
});

describe('6e: the result never depends on the order the configs are read in', () => {
  const set = [
    cfg('@A', 'a', `${P('PA')} class CfgWeapons { class Base: Root { weight = 1; attachments[] = {"a"}; class Protection { melee = 1; }; }; class Root { scope = 0; }; };`),
    cfg('@B', 'b', `${P('PB', ['PA'])} class CfgWeapons { class Base { weight = 2; attachments[] += {"b"}; }; };`),
    cfg('@C', 'c', 'class CfgWeapons { class Base { itemSize[] = {1,2}; attachments[] += {"c"}; class Protection { melee = 5; }; }; class Kid: Base { scope = 2; }; };'),
    cfg('@D', 'd', `${P('PD', ['PB'])} class CfgWeapons { class Base { attachments[] += {"d"}; }; class Kid { itemSize[] = {3,3}; }; };`),
  ];
  const permutations = <T>(xs: T[]): T[][] => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));
  it('all 24 read orders give identical items (rows, order, hashes, conflicts, definitions)', () => {
    const base = JSON.stringify(buildFacts(set));
    for (const p of permutations(set)) expect(JSON.stringify(buildFacts(p))).toBe(base);
    const r = JSON.parse(base) as ReturnType<typeof buildFacts>; const k = r.items.find((i) => i.classname === 'Base')!; expect(k.weight).toBe(2); expect(k.conflicts.map((c) => c.fact)).toEqual(['protection.melee']);
  });
});

describe('6e: guards', () => {
  it('at most 500 definitions of one class are merged; the extras are reported and none of them is used', () => {
    const many = Array.from({ length: MAX_DEFINITIONS_PER_CLASS + 100 }, (_, i) => cfg(`m${String(i).padStart(4, '0')}`, 'c', `class CfgWeapons { class Big { p${i} = ${i}; weight = 1; }; };`));
    const r = buildFacts(many); const big = item(r, 'Big');
    expect(MAX_DEFINITIONS_PER_CLASS).toBe(500); expect(big.definedIn).toHaveLength(500);
    expect(big.definedIn.map((d) => d.mod)).toEqual(Array.from({ length: 500 }, (_, i) => `m${String(i).padStart(4, '0')}`));
    expect(r.cappedClasses).toEqual([{ section: 'CfgWeapons', classname: 'Big', definitions: 600, used: 500, reason: 'definitions' }]);
    expect(buildFacts([...many].reverse()).cappedClasses).toEqual(r.cappedClasses);
  });
  it('exactly 500 definitions is not capped', () => {
    const r = buildFacts(Array.from({ length: 500 }, (_, i) => cfg(`m${i}`, 'c', 'class CfgWeapons { class Big { weight = 1; }; };')));
    expect(r.cappedClasses).toEqual([]); expect(item(r, 'Big').definedIn).toHaveLength(500);
  });
});

describe('6e: CfgPatches', () => {
  it('extractPatches keeps each patch name and its requiredAddons names (strings only)', () => {
    expect(extractPatches(parseConfigCpp('class CfgPatches { class A { requiredAddons[] = {"X","y",3}; units[] = {}; }; class B { requiredAddons[] = {}; }; class C { }; };').root))
      .toEqual([{ name: 'A', requires: ['X', 'y'] }, { name: 'B', requires: [] }, { name: 'C', requires: [] }]);
    expect(extractPatches(parseConfigCpp('class CfgWeapons { };').root)).toEqual([]);
  });
  it('patches given with the config are used when the tree has been cut down to the item sections', () => {
    const cut = (mod: string, cpp: string, patches: { name: string; requires: string[] }[]): ModConfig => { const root = parseConfigCpp(cpp).root; root.children.delete('cfgpatches'); return { mod, sourceFile: `${mod}/x.pbo!config.bin`, root, patches }; };
    const a = cut('A', 'class CfgWeapons { class Base { weight = 1; }; };', [{ name: 'PA', requires: [] }]);
    const b = cut('B', 'class CfgWeapons { class Base { weight = 2; }; };', [{ name: 'PB', requires: ['pa'] }]);
    expect(item(buildFacts([a, b]), 'Base').weight).toBe(2);
  });
});
