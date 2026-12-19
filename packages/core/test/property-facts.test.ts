// Stage 1 property tests (fast-check) for buildFacts (the item facts extractor). Tests only; fixed seed, bounded cases (see property-helpers.ts).
//  - the same configs in any order give identical items and hashes
//  - a fact in conflict never carries a value
//  - requiredAddons loops (self, two-way, longer rings, unknown names) never crash it
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { buildFacts, newClass, type ConfigClass, type ModConfig, type CfgValue, type ItemFact } from '../src';
import { attempt, params } from './property-helpers';

// ---- a small, collision-heavy world: few mods, class names, patch names and values, so definitions overlap, conflict and loop often
interface ClsSpec { section: 'CfgVehicles' | 'CfgWeapons'; name: string; parent?: string; external: boolean; scope?: number; weight?: number; slot?: string; size?: number[]; append?: string; melee?: number; bullet?: number; }
interface CfgSpec { mod: string; patches: { name: string; requires: string[] }[]; classes: ClsSpec[]; }
const MODS = ['M1', 'M2', 'M3'], CLASSES = ['A', 'B', 'C', 'D', 'a'], PATCHES = ['P1', 'P2', 'P3', 'DZ_Data'];
const opt = <T>(a: fc.Arbitrary<T>) => fc.option(a, { nil: undefined });
const clsGen: fc.Arbitrary<ClsSpec> = fc.record({
  section: fc.constantFrom('CfgVehicles', 'CfgWeapons') as fc.Arbitrary<ClsSpec['section']>, name: fc.constantFrom(...CLASSES), parent: opt(fc.constantFrom(...CLASSES, 'Missing')), external: fc.boolean(),
  scope: opt(fc.integer({ min: 0, max: 2 })), weight: opt(fc.integer({ min: 0, max: 2 })), slot: opt(fc.constantFrom('S1', 'S2')), size: opt(fc.array(fc.integer({ min: 1, max: 2 }), { minLength: 2, maxLength: 2 })),
  append: opt(fc.constantFrom('X', 'Y')), melee: opt(fc.integer({ min: 0, max: 2 })), bullet: opt(fc.integer({ min: 0, max: 2 })),
}, { requiredKeys: ['section', 'name', 'external'] }) as fc.Arbitrary<ClsSpec>;
const cfgGen: fc.Arbitrary<CfgSpec> = fc.record({
  mod: fc.constantFrom(...MODS),
  patches: fc.array(fc.record({ name: fc.constantFrom(...PATCHES), requires: fc.subarray(PATCHES) }), { maxLength: 2 }),
  classes: fc.array(clsGen, { maxLength: 5 }),
});
const cfgsGen = fc.array(cfgGen, { minLength: 1, maxLength: 5 });
/** Every config requires the next one's patch, round and round (and itself): the longest loop there can be. */
const ringGen = fc.array(fc.record({ mod: fc.constantFrom(...MODS), classes: fc.array(clsGen, { maxLength: 4 }) }), { minLength: 1, maxLength: 5 })
  .map((cs): CfgSpec[] => cs.map((c, i) => ({ ...c, patches: [{ name: `R${i}`, requires: [`R${i}`, `R${(i + 1) % cs.length}`, 'Unknown'] }] })));

/** Builds a fresh ConfigClass tree for each call, so no test case can influence another through shared objects. */
function build(spec: CfgSpec[]): ModConfig[] {
  return spec.map((c, i) => {
    const root = newClass('');
    if (c.patches.length) {
      const sec = newClass('CfgPatches'); root.children.set('cfgpatches', sec);
      for (const p of c.patches) { const k = newClass(p.name); k.props.set('requiredaddons', { name: 'requiredAddons', value: p.requires }); sec.children.set(p.name.toLowerCase(), k); }
    }
    for (const k of c.classes) {
      let sec = root.children.get(k.section.toLowerCase()); if (!sec) { sec = newClass(k.section); root.children.set(k.section.toLowerCase(), sec); }
      const cls = newClass(k.name, k.parent ?? null, k.external);
      if (!k.external) {
        const set = (n: string, v: CfgValue, append = false) => cls.props.set(n.toLowerCase(), append ? { name: n, value: v, append: true } : { name: n, value: v });
        if (k.scope !== undefined) set('scope', k.scope); if (k.weight !== undefined) set('weight', k.weight); if (k.slot !== undefined) set('inventorySlot', [k.slot]);
        if (k.size) set('itemSize', k.size); if (k.append) set('attachments', [k.append], true);
        if (k.melee !== undefined || k.bullet !== undefined) { const p = newClass('Protection'); if (k.melee !== undefined) p.props.set('melee', { name: 'Melee', value: k.melee }); if (k.bullet !== undefined) p.props.set('bullet', { name: 'Bullet', value: k.bullet }); cls.children.set('protection', p); }
      }
      const key = k.name.toLowerCase(); const old = sec.children.get(key);
      if (!old || old.external) sec.children.set(key, cls); // one class of a name per file, as the parsers give
    }
    return { mod: c.mod, sourceFile: `pack${i}.pbo/config.bin`, root };
  });
}
// the spec index decides sourceFile, so a reordered spec must keep each config's own name: carry it with the spec
const withIds = (s: CfgSpec[]) => s.map((c, i) => ({ ...c, id: i }));
type Ided = CfgSpec & { id: number };
function buildIded(spec: Ided[]): ModConfig[] { const base = build(spec); return base.map((m, i) => ({ ...m, sourceFile: `pack${spec[i]!.id}.pbo/config.bin` })); }
const orderPair = cfgsGen.chain((s) => { const ided = withIds(s); return fc.tuple(fc.constant(ided), fc.shuffledSubarray(ided, { minLength: ided.length, maxLength: ided.length })); });

const json = (x: unknown) => JSON.stringify(x);
const factsOf = (spec: Ided[]) => buildFacts(buildIded(spec));

describe('property c: buildFacts', () => {
  it('any ordering of the same configs gives identical items and hashes (and the same whole result)', () => {
    let items = 0, merged = 0, reordered = 0;
    fc.assert(fc.property(orderPair, ([a, b]) => {
      const x = factsOf(a), y = factsOf(b);
      expect(json(y.items)).toBe(json(x.items));
      expect(y.items.map((i) => i.entryHash)).toEqual(x.items.map((i) => i.entryHash));
      expect(json(y)).toBe(json(x));
      items += x.items.length; merged += x.mergedClasses; if (a.some((c, i) => c.id !== b[i]!.id)) reordered++;
    }), params());
    expect(reordered).toBeGreaterThan(30); expect(items).toBeGreaterThan(100); expect(merged).toBeGreaterThan(10); // the cases really contained items and classes defined twice
  });

  const absent = (f: ItemFact, fact: string): boolean => {
    if (f.inheritedFrom[fact] !== undefined) return false;
    if (fact === 'scope') return f.scope === undefined;
    if (fact === 'weight') return f.weight === undefined;
    if (fact === 'slot') return f.slot === undefined;
    if (fact === 'itemSize') return f.itemSize === undefined;
    if (fact === 'attachments') return f.attachments === undefined;
    if (fact.startsWith('protection.')) { const n = fact.slice('protection.'.length).toLowerCase(); return !Object.keys(f.protection).some((k) => k.toLowerCase() === n); }
    return true; // a fact name this test does not know is only checked through inheritedFrom
  };
  it('a fact in conflict never carries a value', () => {
    let conflicts = 0;
    fc.assert(fc.property(cfgsGen, (spec) => {
      const r = buildFacts(buildIded(withIds(spec)));
      for (const f of r.items) for (const c of f.conflicts) { conflicts++; expect(absent(f, c.fact), `${f.classname}: ${c.fact}`).toBe(true); expect(c.mods.length).toBeGreaterThan(0); }
      expect(r.itemsWithConflicts).toBe(r.items.filter((i) => i.conflicts.length > 0).length);
    }), params(400));
    expect(conflicts).toBeGreaterThan(10); // conflicts really occurred, so the check was not empty
  });

  it('requiredAddons loops (a patch requiring itself, two-way, rings of any length, unknown names) never crash it, and order still does not matter', () => {
    let items = 0;
    fc.assert(fc.property(ringGen.chain((s) => { const ided = withIds(s); return fc.tuple(fc.constant(ided), fc.shuffledSubarray(ided, { minLength: ided.length, maxLength: ided.length })); }), ([a, b]) => {
      const x = buildFacts(buildIded(a)), y = buildFacts(buildIded(b));
      expect(json(y)).toBe(json(x)); items += x.items.length;
      for (const f of x.items) for (const c of f.conflicts) expect(absent(f, c.fact)).toBe(true);
    }), params());
    expect(items).toBeGreaterThan(50);
  });

  it('parent loops and names that differ only by case never crash it', () => {
    fc.assert(fc.property(cfgsGen, (spec) => {
      const r = attempt(() => buildFacts(build(spec)), []);
      expect(r.ok).toBe(true);
      if (r.ok) for (const f of r.value.items) { expect(['resolved', 'unresolved', 'ambiguous', 'cycle']).toContain(f.chainStatus); expect(f.parentChain[0]).toBe(f.classname); }
    }), params());
  });
});
