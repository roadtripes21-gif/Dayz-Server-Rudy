import { describe, it, expect } from 'vitest';
import { parseConfigCpp, parseConfigBin, ConfigError, canonicalClass, type ConfigClass } from '../src/config';
import { rapify, SAMPLE_CPP, SAMPLE_TREE, cat } from './mod-fixtures';

const cls = (root: ConfigClass, ...path: string[]): ConfigClass => path.reduce((c, n) => { const k = c.children.get(n.toLowerCase()); if (!k) throw new Error('missing ' + n); return k; }, root);
const val = (c: ConfigClass, n: string) => c.props.get(n.toLowerCase())?.value;

describe('config.cpp parser', () => {
  const { root } = parseConfigCpp(SAMPLE_CPP);
  it('reads nested classes, parents (extends), extern classes and values', () => {
    const rifle = cls(root, 'CfgWeapons', 'TestRifle');
    expect(rifle.parent).toBe('TestBase');
    expect(val(rifle, 'scope')).toBe(2); expect(val(rifle, 'weight')).toBe(3200);
    expect(val(rifle, 'displayName')).toBe('Test "Rifle"');
    expect(cls(root, 'CfgWeapons', 'Rifle_Base').external).toBe(true);
    expect(cls(root, 'CfgWeapons', 'TestBase').external).toBe(false);
    expect(val(cls(root, 'CfgWeapons', 'TestBase', 'DamageSystem', 'GlobalHealth', 'Health'), 'hitpoints')).toBe(100);
  });
  it('reads arrays, nested arrays and += arrays', () => {
    expect(val(cls(root, 'CfgWeapons', 'TestBase'), 'itemSize')).toEqual([9, 3]);
    expect(val(cls(root, 'CfgWeapons', 'TestBase', 'DamageSystem', 'GlobalHealth', 'Health'), 'healthLevels')).toEqual([[1, []], [0.5, []]]);
    const p = cls(root, 'CfgWeapons', 'TestRifle').props.get('attachments');
    expect(p).toMatchObject({ value: ['TestBipod'], append: true });
  });
  it('class names and property names are case-insensitive but keep their spelling', () => {
    expect(cls(root, 'cfgweapons', 'TESTRIFLE').name).toBe('TestRifle');
    expect(root.children.get('cfgweapons')?.name).toBe('CfgWeapons');
  });
  it('numbers: hex, negative, float, exponent; simple arithmetic; unknown expressions are kept raw, never guessed', () => {
    const { root: r, warnings } = parseConfigCpp('class A { a = 0x10; b = -5; c = 1.5e2; d = 2*3+1; e = SOME_MACRO; f[] = {1, 2.5, "x", -3}; g = 1e-1; };');
    const a = cls(r, 'A');
    expect([val(a, 'a'), val(a, 'b'), val(a, 'c'), val(a, 'd'), val(a, 'g')]).toEqual([16, -5, 150, 7, 0.1]);
    expect(val(a, 'e')).toEqual({ raw: 'SOME_MACRO' });
    expect(val(a, 'f')).toEqual([1, 2.5, 'x', -3]);
    expect(warnings).toEqual([]);
  });
  it('ignores comments and notes that #include and #define lines were not expanded', () => {
    const { root: r, warnings } = parseConfigCpp('#include "x.hpp"\n#define FOO 1\n/* block\n comment */ class A { // line\n v = 1; };');
    expect(val(cls(r, 'A'), 'v')).toBe(1);
    expect(warnings.join(' ')).toMatch(/#include/); expect(warnings.join(' ')).toMatch(/#define/);
  });
  it('handles delete, enum blocks, forward declarations and empty classes', () => {
    const { root: r } = parseConfigCpp('enum { a = 1, b = 2 }; class X; class Y {}; class Z: Y {}; delete Q; class W { class In; };');
    expect(cls(r, 'Z').parent).toBe('Y'); expect(cls(r, 'X').external).toBe(true); expect(cls(r, 'W', 'In').external).toBe(true);
  });
  it('reports a syntax error with a line number instead of crashing', () => {
    for (const bad of ['class A { a = ; };', 'class A {', 'class { };', 'class A { a[] = {1,; };', 'class A { s = "open; };', 'x']) {
      let err: unknown; try { parseConfigCpp(bad); } catch (e) { err = e; }
      expect(err, bad).toBeInstanceOf(ConfigError);
      expect((err as ConfigError).message).toMatch(/line \d+/);
    }
  });
  it('survives deeply nested input without a stack overflow', () => {
    const deep = 'class A {'.repeat(5000) + '}; '.repeat(5000);
    let err: unknown; try { parseConfigCpp(deep); } catch (e) { err = e; }
    expect(err === undefined || err instanceof ConfigError).toBe(true);
  });
});

describe('config.bin (rapified) parser', () => {
  it('reads the same tree as the matching config.cpp', () => {
    const bin = parseConfigBin(rapify(SAMPLE_TREE)).root;
    const cpp = parseConfigCpp(SAMPLE_CPP).root;
    for (const path of [['CfgWeapons', 'TestBase'], ['CfgWeapons', 'TestRifle']]) {
      expect(canonicalClass(cls(bin, ...path))).toEqual(canonicalClass(cls(cpp, ...path)));
    }
    expect(cls(bin, 'CfgWeapons', 'Rifle_Base').external).toBe(true);
    expect(cls(bin, 'CfgWeapons', 'TestRifle').parent).toBe('TestBase');
    expect(val(cls(bin, 'CfgWeapons', 'TestBase'), 'itemSize')).toEqual([9, 3]);
    expect(val(cls(bin, 'CfgWeapons', 'TestBase', 'DamageSystem', 'GlobalHealth', 'Health'), 'hitpoints')).toBe(100);
    expect(cls(bin, 'CfgWeapons', 'TestRifle').props.get('attachments')).toMatchObject({ value: ['TestBipod'], append: true });
  });
  it('reads floats, strings, nested arrays and ignores delete entries', () => {
    const r = parseConfigBin(rapify([{ t: 'class', name: 'A', entries: [{ t: 'prop', name: 'f', value: 1.5 }, { t: 'prop', name: 's', value: 'hello' },
      { t: 'array', name: 'n', values: [[1, 2], ['a']] }, { t: 'delete', name: 'Gone' }] }])).root;
    const a = cls(r, 'A');
    expect([val(a, 'f'), val(a, 's'), val(a, 'n')]).toEqual([1.5, 'hello', [[1, 2], ['a']]]);
  });
  it('fails cleanly on a wrong header, truncation, a body offset out of range and a body that loops', () => {
    const good = rapify(SAMPLE_TREE);
    const bad = (b: Uint8Array) => { let e: unknown; try { parseConfigBin(b); } catch (x) { e = x; } expect(e).toBeInstanceOf(ConfigError); };
    bad(new Uint8Array(0)); bad(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]));
    for (let n = 0; n < good.length - 4; n += 7) bad(good.slice(0, n));
    const looped = good.slice(); // make the first class entry point back at the root body (offset 16)
    const o = 16 + 1 + 1 + 1 + 'CfgPatches'.length + 1; // parent(1) count(1) type(1) name asciiz
    new DataView(looped.buffer).setUint32(o, 16, true);
    expect(() => parseConfigBin(looped)).toThrow(/contains itself/);
    const far = good.slice(); new DataView(far.buffer).setUint32(o, 999999, true); bad(far);
    bad(cat(good.slice(0, 4), new Uint8Array(12).fill(0xff)));
  });
  it('fuzz: random single-byte damage never crashes with anything but a ConfigError', () => {
    const good = rapify(SAMPLE_TREE); let seed = 12345;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
    for (let i = 0; i < 400; i++) {
      const b = good.slice(); b[rnd() % b.length] = rnd() & 0xff;
      try { parseConfigBin(b); } catch (e) { expect(e).toBeInstanceOf(ConfigError); }
    }
  });
});
