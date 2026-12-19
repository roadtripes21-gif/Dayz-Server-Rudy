import { describe, it, expect } from 'vitest';
import { parseConfigCpp, parseConfigBin } from '../src/config';
import { buildFacts, type ModConfig } from '../src/facts';
import { rapify, SAMPLE_CPP, SAMPLE_TREE } from './mod-fixtures';

const mod = (name: string, cpp: string, file = `${name}/addons/a.pbo!config.cpp`): ModConfig => ({ mod: name, sourceFile: file, root: parseConfigCpp(cpp).root });
const facts = (...c: ModConfig[]) => buildFacts(c);
const item = (r: ReturnType<typeof buildFacts>, name: string, m?: string) => {
  const hit = r.items.find((i) => i.classname === name && (!m || i.mod === m));
  if (!hit) throw new Error('no item ' + name);
  return hit;
};

describe('item facts extractor', () => {
  const r = facts(mod('@TestMod', SAMPLE_CPP));
  it('records one row per item class in the item sections, with mod, source file and section', () => {
    expect(r.items.map((i) => i.classname).sort()).toEqual(['TestAmmo_A', 'TestBase', 'TestMag_10', 'TestRifle', 'TestVest']);
    const rifle = item(r, 'TestRifle');
    expect(rifle).toMatchObject({ mod: '@TestMod', section: 'CfgWeapons', sourceFile: '@TestMod/addons/a.pbo!config.cpp', parent: 'TestBase' });
  });
  it('does not make rows for CfgPatches, external (forward) declarations or non-item sections', () => {
    expect(r.items.find((i) => i.classname === 'TestMod_Data' || i.classname === 'Rifle_Base')).toBeUndefined();
  });
  it('walks the parent chain and stops at an unresolvable base, recording it as unresolved (never guessed)', () => {
    const rifle = item(r, 'TestRifle');
    expect(rifle.parentChain).toEqual(['TestRifle', 'TestBase', 'Rifle_Base']);
    expect(rifle.chainStatus).toBe('unresolved'); expect(rifle.unresolvedBase).toBe('Rifle_Base');
    expect(item(r, 'TestBase').parentChain).toEqual(['TestBase', 'Rifle_Base']);
  });
  it('inherits properties down the chain and says where each came from', () => {
    const rifle = item(r, 'TestRifle');
    expect(rifle.weight).toBe(3200);                 // its own
    expect(rifle.scope).toBe(2);
    expect(rifle.itemSize).toEqual([9, 3]);          // from TestBase
    expect(rifle.slot).toEqual(['Shoulder', 'Melee']);
    expect(rifle.magazines).toEqual(['TestMag_10']); expect(rifle.chamberableFrom).toEqual(['TestAmmo_A']);
    expect(rifle.inheritedFrom).toMatchObject({ weight: 'TestRifle', itemSize: 'TestBase', slot: 'TestBase' });
    expect(rifle.damage['DamageSystem.GlobalHealth.Health.hitpoints']).toBe(100);
  });
  it('+= on an array adds to the inherited array', () => {
    expect(item(r, 'TestRifle').attachments).toEqual(['TestOptic', 'TestSuppressor', 'TestBipod']);
    expect(item(r, 'TestBase').attachments).toEqual(['TestOptic', 'TestSuppressor']);
  });
  it('reads ammo, damage and protection values; missing values stay empty', () => {
    const mag = item(r, 'TestMag_10'); const ammo = item(r, 'TestAmmo_A'); const vest = item(r, 'TestVest');
    expect(mag.ammo).toBe('TestAmmo_A'); expect(mag.capacity).toMatchObject({ count: 10 });
    expect(ammo.damage).toMatchObject({ hit: 12.5, indirectHit: 0, 'DamageApplied.Health.damage': 12.5, 'DamageApplied.Shock.damage': 25 });
    expect(vest.protection).toEqual({ melee: 0.5, bullet: 0.25 });
    expect(vest.capacity).toMatchObject({ itemsCargoSize: [5, 5] });
    expect(vest.slot).toEqual(['Vest']);
    expect(vest.damage['DamageSystem.GlobalHealth.Health.hitpoints']).toBe(200);
    expect(mag.protection).toEqual({}); expect(mag.slot).toBeUndefined(); expect(mag.attachments).toBeUndefined();
    expect(ammo.weight).toBeUndefined(); expect(ammo.itemSize).toBeUndefined();
    expect(vest.ammo).toBeUndefined(); expect(vest.magazines).toBeUndefined();
  });
  it('gives the same facts from config.bin as from config.cpp', () => {
    const bin = facts({ mod: '@TestMod', sourceFile: 'x', root: parseConfigBin(rapify(SAMPLE_TREE)).root });
    const strip = (i: any) => ({ ...i, sourceFile: '', definedIn: [] });
    expect(strip(item(bin, 'TestRifle'))).toEqual(strip(item(r, 'TestRifle')));
    expect(item(bin, 'TestRifle').entryHash).toBe(item(r, 'TestRifle').entryHash);
  });
  it('a nested class replaces the parent\'s nested class unless it extends it (Arma rule)', () => {
    const rr = facts(mod('@M', `class CfgVehicles { class B { class Protection { melee = 1; bullet = 2; }; };
      class Replace: B { class Protection { melee = 9; }; };
      class Extend: B { class Protection: Protection { melee = 9; }; };
      class Plain: B { }; };`));
    expect(item(rr, 'Replace').protection).toEqual({ melee: 9 });
    expect(item(rr, 'Extend').protection).toEqual({ melee: 9, bullet: 2 });
    expect(item(rr, 'Plain').protection).toEqual({ melee: 1, bullet: 2 });
  });
  it('resolves a base class that lives in another mod, and reports which', () => {
    const rr = facts(mod('@Base', 'class CfgWeapons { class Rifle_Base { scope = 0; weight = 4000; slot_x = 1; inventorySlot[] = {"Shoulder"}; }; };'),
      mod('@Child', 'class CfgWeapons { class Rifle_Base; class Kid: Rifle_Base { scope = 2; }; };'));
    const kid = item(rr, 'Kid');
    expect(kid.chainStatus).toBe('resolved'); expect(kid.parentChain).toEqual(['Kid', 'Rifle_Base']);
    expect(kid.weight).toBe(4000); expect(kid.slot).toEqual(['Shoulder']);
    expect(kid.baseMods).toEqual(['@Base']);
  });
  it('6e: the same base class defined in several mods is merged into one; a property they set differently (no order between them) is a conflict on that fact only', () => {
    const same = facts(mod('@A', 'class CfgWeapons { class Base { weight = 1; scope = 2; }; class K: Base {}; };'), mod('@B', 'class CfgWeapons { class Base { weight = 2; }; };'));
    const k1 = item(same, 'K'); expect(k1.chainStatus).toBe('resolved'); expect(k1.weight).toBeUndefined(); expect(k1.scope).toBe(2);
    expect(k1.conflicts).toMatchObject([{ fact: 'weight', mods: ['@A', '@B'] }]);
    const amb = facts(mod('@A', 'class CfgWeapons { class Base; class K: Base {}; };'), mod('@B', 'class CfgWeapons { class Base { weight = 2; }; };'), mod('@C', 'class CfgWeapons { class Base { weight = 3; }; };'));
    const k = item(amb, 'K');
    expect(k.chainStatus).toBe('resolved'); expect(k.weight).toBeUndefined(); expect(k.conflicts).toMatchObject([{ fact: 'weight', mods: ['@B', '@C'] }]);
  });
  it('a base found only in another section is not used', () => {
    const rr = facts(mod('@A', 'class CfgMagazines { class Base { weight = 5; }; }; class CfgWeapons { class K: Base {}; };'));
    expect(item(rr, 'K').chainStatus).toBe('unresolved'); expect(item(rr, 'K').weight).toBeUndefined();
  });
  it('detects a loop in the parent chain instead of hanging', () => {
    const rr = facts(mod('@A', 'class CfgWeapons { class A1: B1 { weight = 1; }; class B1: A1 { }; };'));
    expect(item(rr, 'A1').chainStatus).toBe('cycle'); expect(item(rr, 'B1').chainStatus).toBe('cycle');
  });
  it('a class that names itself as its parent (a patch) is merged with the base from another mod: one class, both definitions listed', () => {
    const rr = facts(mod('@Base', 'class CfgWeapons { class X { weight = 7; }; };'), mod('@Patch', 'class CfgWeapons { class X: X { scope = 2; }; };'));
    const xs = rr.items.filter((i) => i.classname === 'X'); expect(xs).toHaveLength(1);
    const p = xs[0]!; expect(p.chainStatus).toBe('resolved'); expect(p.weight).toBe(7); expect(p.scope).toBe(2); expect(p.definedIn.map((d) => d.mod)).toEqual(['@Base', '@Patch']);
  });
  it('the entry hash changes when the entry changes and not when something else does', () => {
    const base = 'class CfgWeapons { class W { weight = 1; class Sub { a = 1; }; }; class Other { weight = 5; }; };';
    const h = (t: string, n: string) => item(facts(mod('@A', t)), n).entryHash;
    expect(h(base, 'W')).toMatch(/^[0-9a-f]{64}$/);
    expect(h(base.replace('weight = 5', 'weight = 6'), 'W')).toBe(h(base, 'W'));
    expect(h(base.replace('weight = 1', 'weight = 2'), 'W')).not.toBe(h(base, 'W'));
    expect(h(base.replace('a = 1', 'a = 2'), 'W')).not.toBe(h(base, 'W'));
    expect(h(base.replace('class Sub', 'class Sub2'), 'W')).not.toBe(h(base, 'W'));
  });
  it('counts every class read, nested ones included, and lists distinct unresolved bases', () => {
    expect(r.classesRead).toBeGreaterThan(15);
    expect(r.unresolvedBases).toEqual([{ base: 'Bullet_Base', items: 1 }, { base: 'Clothing_Base', items: 1 }, { base: 'Magazine_Base', items: 1 }, { base: 'Rifle_Base', items: 2 }]);
  });
  it('knows nothing about any mod: an unknown section name and unknown class names are just data', () => {
    const rr = facts(mod('@Z', 'class CfgSomethingNew { class Foo { weight = 1; }; }; class CfgVehicles { class Zzz_Unheard_Of { weight = 3; }; };'));
    expect(rr.items.map((i) => i.classname)).toEqual(['Zzz_Unheard_Of']);
  });
});
