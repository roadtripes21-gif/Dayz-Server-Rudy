// Step 6c-fix: F-025 (values Studio cannot read are marked, not hidden) and F-027 (the two breaks no test caught).
import { describe, it, expect } from 'vitest';
import { parseConfigCpp } from '../src/config';
import { buildFacts, type ModConfig } from '../src/facts';

const mod = (name: string, cpp: string, file = `${name}/a.pbo!config.cpp`): ModConfig => ({ mod: name, sourceFile: file, root: parseConfigCpp(cpp).root });
const one = (cpp: string, name: string, extra: ModConfig[] = []) => buildFacts([mod('@A', cpp), ...extra]).items.find((i) => i.classname === name)!;

describe('F-025: a value that exists but cannot be read is listed, never passed off as absent or clean', () => {
  it('a macro or a word where a number is expected', () => {
    const k = one('class CfgWeapons { class K { scope = public; weight = SOME_MACRO; itemSize[] = {1, WIDE}; hit = 5; }; };', 'K');
    expect(k.unreadable).toEqual(['scope', 'weight', 'itemSize']);
    expect(k.scope).toBeUndefined(); expect(k.weight).toBeUndefined(); expect(k.itemSize).toBeUndefined(); // changed in step 6c-fix2 (F-039): was toEqual([1]), which shifted positions
    expect(k.inheritedFrom).not.toHaveProperty('scope'); expect(k.inheritedFrom).not.toHaveProperty('weight');
    expect(k.inheritedFrom).not.toHaveProperty('itemSize'); // changed in step 6c-fix2 (F-039): an unread array is not recorded as read
  });
  it('a raw or non-text element dropped from a text array, and a raw text array', () => {
    const k = one('class CfgWeapons { class K { magazines[] = {MACRO, "x"}; attachments[] = {"a", 5}; inventorySlot = SLOTMACRO; chamberableFrom[] = {"ok"}; }; };', 'K');
    expect(k.magazines).toEqual(['x']); expect(k.attachments).toEqual(['a']); expect(k.slot).toBeUndefined(); expect(k.chamberableFrom).toEqual(['ok']);
    expect(k.unreadable).toEqual(['slot', 'magazines', 'attachments']);
    expect(k.inheritedFrom).not.toHaveProperty('slot'); expect(k.inheritedFrom).toHaveProperty('chamberableFrom');
  });
  it('damage, protection, capacity and ammo values are checked too', () => {
    const k = one('class CfgAmmo { class K { hit = HITMACRO; indirectHit = 2; ammo = AMMOMACRO; count = N;\n class DamageApplied { class Health { damage = DMG; }; };\n class Protection { melee = PROT; bullet = 0.5; };\n class DamageSystem { class GlobalHealth { class Health { hitpoints = HP; }; }; }; }; };', 'K');
    expect(k.damage).toEqual({ indirectHit: 2 }); expect(k.protection).toEqual({ bullet: 0.5 }); expect(k.capacity).toEqual({}); expect(k.ammo).toBeUndefined();
    expect([...k.unreadable].sort()).toEqual(['DamageApplied.Health.damage', 'DamageSystem.GlobalHealth.Health.hitpoints', 'ammo', 'capacity.count', 'damage.hit', 'protection.melee']);
  });
  it('an unreadable value that is inherited counts for the child; a readable override clears it', () => {
    const r = buildFacts([mod('@A', 'class CfgWeapons { class Base { weight = MACRO; }; class Child: Base { }; class Fixed: Base { weight = 3; }; };')]);
    const get = (n: string) => r.items.find((i) => i.classname === n)!;
    expect(get('Child').unreadable).toEqual(['weight']); expect(get('Child').weight).toBeUndefined();
    expect(get('Fixed').unreadable).toEqual([]); expect(get('Fixed').weight).toBe(3);
  });
  it('clean items have an empty list, and a missing value is not "unreadable"', () => {
    const k = one('class CfgWeapons { class K { weight = 5; }; };', 'K');
    expect(k.unreadable).toEqual([]); expect(k.scope).toBeUndefined();
  });
});

describe('F-027: breaks no test caught before', () => {
  it('6e: the same class in two files of one mod is one class: unordered values that differ are a conflict, not a guess (it used to prefer the same file)', () => {
    const r = buildFacts([
      mod('@A', 'class CfgWeapons { class Base { weight = 1; }; class K: Base {}; };', '@A/one.pbo!config.bin'),
      mod('@A', 'class CfgWeapons { class Base { weight = 2; }; };', '@A/two.pbo!config.bin'),
    ]);
    const k = r.items.find((i) => i.classname === 'K')!;
    expect(k.chainStatus).toBe('resolved'); expect(k.weight).toBeUndefined(); expect(k.conflicts.map((c) => c.fact)).toEqual(['weight']);
  });
  it('+= additions across layers come in order: base first, then each child', () => {
    const r = buildFacts([mod('@A', 'class CfgWeapons { class Base { attachments[] = {"a"}; }; class Mid: Base { attachments[] += {"b"}; }; class Leaf: Mid { attachments[] += {"c"}; }; };')]);
    expect(r.items.find((i) => i.classname === 'Leaf')!.attachments).toEqual(['a', 'b', 'c']);
    expect(r.items.find((i) => i.classname === 'Mid')!.attachments).toEqual(['a', 'b']);
  });
});
