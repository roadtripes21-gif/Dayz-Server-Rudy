// Step 6c-fix: F-017 (slow config.bin), F-018 (CRLF and #define continuation), F-019 (-= and macro calls, deep arrays),
// F-020 (float32 rounding), F-027 (+= after = in one class). Every file here is SYNTHETIC, built by the test.
import { describe, it, expect } from 'vitest';
import { parseConfigCpp, parseConfigBin, ConfigError, canonicalClass, type ConfigClass } from '../src/config';
import { buildFacts } from '../src/facts';
import { sha256Hex } from '../src/profile';
import { rapify, sharedBodyBin, doublingChainBin, SAMPLE_CPP, SAMPLE_TREE } from './mod-fixtures';

const hash = (x: unknown) => sha256Hex(new TextEncoder().encode(JSON.stringify(x)));
const cls = (root: ConfigClass, ...path: string[]): ConfigClass => path.reduce((c, n) => { const k = c.children.get(n.toLowerCase()); if (!k) throw new Error('missing ' + n); return k; }, root);
const val = (c: ConfigClass, n: string) => c.props.get(n.toLowerCase())?.value;
const crlf = (s: string) => s.replace(/\r?\n/g, '\r\n');

describe('F-017: a config.bin body that many entries point at is parsed once', () => {
  it('the review\'s shared-body file (N = M = 4000) parses in under a second', () => {
    const b = sharedBodyBin(4000, 4000); const t = Date.now();
    const { root } = parseConfigBin(b); const ms = Date.now() - t;
    expect(ms).toBeLessThan(1000);
    const a = cls(root, 'A'); expect(a.children.size).toBe(1); // 4000 entries, all named "b": one class
    expect(val(cls(a, 'b'), 'a')).toBe('');
  });
  it('entries that point at one body each keep their own name and see the same contents', () => {
    // two different names pointing at one body, built with the writer-independent builder above
    const { root } = parseConfigBin(doublingChainBin(3));
    const a = cls(root, 'A'); expect([...a.children.values()].map((c) => c.name).sort()).toEqual(['b', 'c']);
    expect(cls(a, 'b').children.size).toBe(cls(a, 'c').children.size);
  });
  it('a tiny file that would be billions of classes if read as a tree is refused with a plain error, quickly', () => {
    const t = Date.now();
    expect(() => parseConfigBin(doublingChainBin(40))).toThrow(/far larger or more tangled than a real config/);
    expect(Date.now() - t).toBeLessThan(1000);
  });
  it('a real-looking file gives exactly the tree it gave before the change (golden hashes taken before the fix)', () => {
    expect(hash(canonicalClass(parseConfigBin(rapify(SAMPLE_TREE)).root))).toBe('dbdd67eb50f1d8880d5a67edab0e45effd4aac12e86395c485b5006aded18845');
    expect(hash(canonicalClass(parseConfigCpp(SAMPLE_CPP).root))).toBe('380efc16e183f90c51e7869df4bc7bd70a8bcc066a4727735703c5f9e69fd3e1');
  });
  it('shared bodies do not leak edits: merging into one entry does not change another that shares its body', () => {
    const r = parseConfigBin(sharedBodyBin(3, 3)).root; // three entries named b, one body
    expect(cls(cls(r, 'A'), 'b').props.size).toBe(1);
  });
});

describe('F-018: line continuations, LF and CRLF', () => {
  const LF = '#define X \\\n  class Junk { a = 1; };\nclass CfgWeapons { class A { weight = 1; }; };\n';
  it('a #define continued onto the next line swallows that line (no fake class), with LF or CRLF', () => {
    for (const src of [LF, crlf(LF)]) {
      const r = parseConfigCpp(src);
      expect([...r.root.children.keys()]).toEqual(['cfgweapons']);
      expect(r.warnings.join(' ')).toMatch(/#define/);
    }
  });
  it('the same file with LF and with CRLF gives the identical tree and warnings', () => {
    const a = parseConfigCpp(SAMPLE_CPP + '\n#define M(x) \\\n  x x \\\n  x\n'); const b = parseConfigCpp(crlf(SAMPLE_CPP + '\n#define M(x) \\\n  x x \\\n  x\n'));
    expect(canonicalClass(b.root)).toEqual(canonicalClass(a.root)); expect(b.warnings).toEqual(a.warnings);
  });
  it('a whole realistic config.cpp saved with CRLF parses to the same tree as the LF copy', () => {
    const real = `#define _ARMA_\n#define MACRO(x) \\\n  class Hidden { a = 1; }; \\\n  x\n#include "basicdefines.hpp"\nclass CfgPatches {\n  class Mod_Data {\n    units[] = {};\n    requiredAddons[] = {"DZ_Data"};\n  };\n};\n` + SAMPLE_CPP.replace('// a SYNTHETIC config', '/* header\n  over two lines */') + `\nclass CfgVehicles {\n  class Hmm; // comment with a backslash \\ at the end\n  class K: Hmm { displayName = "a ""quoted"" name"; hit = 0.25; };\n};\n`;
    const a = parseConfigCpp(real), b = parseConfigCpp(crlf(real));
    expect(canonicalClass(b.root)).toEqual(canonicalClass(a.root)); expect(b.warnings).toEqual(a.warnings);
    expect(buildFacts([{ mod: 'm', sourceFile: 'f', root: b.root }]).items.length).toBe(buildFacts([{ mod: 'm', sourceFile: 'f', root: a.root }]).items.length);
  });
  it('line numbers in errors are the same for LF and CRLF', () => {
    const bad = 'class A {\n  x = 1;\n  y = ;\n};\n';
    const msg = (s: string) => { try { parseConfigCpp(s); } catch (e) { return (e as Error).message; } return ''; };
    expect(msg(bad)).toMatch(/line 3/); expect(msg(crlf(bad))).toBe(msg(bad));
  });
});

describe('F-018/F-019 (mutation survivors): continuation outside # lines, and -= in config.bin', () => {
  const body = 'class CfgWeapons { class A { weight = \\\n 5; name = "x"; }; };\n';
  it('a backslash-newline between tokens is a continuation, in LF and CRLF, with the same tree', () => {
    const a = parseConfigCpp(body), b = parseConfigCpp(crlf(body));
    expect(val(cls(a.root, 'CfgWeapons', 'A'), 'weight')).toBe(5);
    expect(hash(canonicalClass(a.root))).toBe(hash(canonicalClass(b.root))); expect(b.warnings).toEqual(a.warnings);
  });
  it('line numbers after a continuation are still right', () => {
    expect(() => parseConfigCpp('class A { x = \\\n 1;\n};\nclass B { y = ; };')).toThrow(/line 4/);
  });
  it('a config.bin array entry that removes values (-=) is ignored with a warning, and the rest is read', () => {
    const p = parseConfigBin(rapify([{ t: 'class', name: 'CfgWeapons', entries: [{ t: 'class', name: 'A', entries: [
      { t: 'prop', name: 'weight', value: 3 }, { t: 'array', name: 'list', values: ['a'] }, { t: 'array', name: 'list', values: ['a'], remove: true }] }] }]));
    expect(val(cls(p.root, 'CfgWeapons', 'A'), 'weight')).toBe(3); expect(val(cls(p.root, 'CfgWeapons', 'A'), 'list')).toEqual(['a']);
    expect(p.warnings).toContain('1 array entry that remove values (-=) were ignored');
  });
});

describe('F-019: -= and macro calls no longer reject the file; deep arrays are refused plainly', () => {
  it('name[] -= {...}; is read like the binary reader does: ignored, with the same kind of warning', () => {
    const r = parseConfigCpp('class CfgWeapons { class A { attachments[] = {"x","y"}; attachments[] -= {"x"}; weight = 1; }; class B { q[] -= {1}; }; };');
    expect(val(cls(r.root, 'CfgWeapons', 'A'), 'weight')).toBe(1);
    expect(val(cls(r.root, 'CfgWeapons', 'A'), 'attachments')).toEqual(['x', 'y']);
    expect(r.warnings).toContain('2 array entries that remove values (-=) were ignored');
  });
  it('a macro call at class-body level is skipped with a warning naming the line, and the rest of the file is still read', () => {
    const src = 'class CfgWeapons {\n  M(Foo)\n  class A { weight = 1; };\n  N(Bar, 2);\n  class B { weight = 2; };\n  P(Baz) { x = 1; };\n  class C { weight = 3; };\n};\nQ(Top);\nclass CfgMagazines { class D { count = 5; }; };';
    const r = parseConfigCpp(src);
    expect([...cls(r.root, 'CfgWeapons').children.keys()]).toEqual(['a', 'b', 'c']);
    expect(val(cls(r.root, 'CfgMagazines', 'D'), 'count')).toBe(5);
    expect(r.warnings.filter((w) => /macro call/i.test(w)).map((w) => w.match(/line (\d+)/)![1])).toEqual(['2', '4', '6', '9']);
  });
  it('real syntax errors are still refused with a line number', () => {
    for (const bad of ['class A { s = "open; };', 'class A {', 'class A { a = 1; }; };', 'class A { a[] = {1; };', 'M(Foo']) {
      let err: unknown; try { parseConfigCpp(bad); } catch (e) { err = e; }
      expect(err, bad).toBeInstanceOf(ConfigError); expect((err as Error).message).toMatch(/line \d+/);
    }
  });
  it('arrays nested deeper than 128 levels give a plain ConfigError, never a stack overflow', () => {
    for (const depth of [129, 200000]) {
      let err: unknown; try { parseConfigCpp('class A { a[] = ' + '{'.repeat(depth) + '1' + '}'.repeat(depth) + '; };'); } catch (e) { err = e; }
      expect(err).toBeInstanceOf(ConfigError); expect((err as Error).message).toMatch(/nested too deeply/);
    }
    expect(() => parseConfigCpp('class A { a[] = ' + '{'.repeat(100) + '1' + '}'.repeat(100) + '; };')).not.toThrow();
  });
});

describe('F-020: float32 values from config.bin read as the shortest decimal for the same float', () => {
  const nums = [0.3, 0.8, 0.1, 12.5, 1e-7, 16777216];
  const tree = rapify([{ t: 'class', name: 'A', entries: [
    ...nums.map((n, i) => ({ t: 'prop' as const, name: 'p' + i, value: n })), { t: 'array', name: 'q', values: nums }] }]);
  const text = 'class A {' + nums.map((n, i) => `p${i} = ${n === 1e-7 ? '0.0000001' : n};`).join(' ') + ' q[] = {' + nums.map((n) => (n === 1e-7 ? '0.0000001' : n)).join(',') + '}; };';
  it('equal the numbers the config.cpp reader gives for the same text', () => {
    const bin = cls(parseConfigBin(tree).root, 'A'), cpp = cls(parseConfigCpp(text).root, 'A');
    for (let i = 0; i < nums.length; i++) expect(val(bin, 'p' + i)).toBe(val(cpp, 'p' + i));
    expect(val(bin, 'q')).toEqual(val(cpp, 'q'));
    expect(val(bin, 'p0')).toBe(0.3); expect(val(bin, 'p4')).toBe(1e-7);
  });
  it('the entry hash of the same item is identical from the .bin and the .cpp version', () => {
    const mk = (c: ConfigClass) => ({ mod: 'm', sourceFile: 'f', root: (() => { const r = { ...c }; return r; })() });
    const item = 'class CfgWeapons { class W { weight = 0.3; hit = 0.8; class Protection { melee = 0.1; }; magazines[] = {"x"}; }; };';
    const bin = rapify([{ t: 'class', name: 'CfgWeapons', entries: [{ t: 'class', name: 'W', entries: [{ t: 'prop', name: 'weight', value: 0.3 }, { t: 'prop', name: 'hit', value: 0.8 },
      { t: 'class', name: 'Protection', entries: [{ t: 'prop', name: 'melee', value: 0.1 }] }, { t: 'array', name: 'magazines', values: ['x'] }] }] }]);
    const a = buildFacts([mk(parseConfigBin(bin).root)]).items[0]!, b = buildFacts([mk(parseConfigCpp(item).root)]).items[0]!;
    expect(a.entryHash).toBe(b.entryHash); expect(a.protection).toEqual({ melee: 0.1 }); expect(a.damage.hit).toBe(0.8);
  });
});

describe('F-027: += after = in one class keeps both, in order', () => {
  it('a[] = {1}; a[] += {2}; gives {1,2}', () => {
    const r = parseConfigCpp('class A { a[] = {1}; a[] += {2}; b[] = {1}; b[] += {2}; b[] += {3}; };');
    expect(val(cls(r.root, 'A'), 'a')).toEqual([1, 2]); expect(val(cls(r.root, 'A'), 'b')).toEqual([1, 2, 3]);
  });
  it('the same in a config.bin (an array entry, then a += entry)', () => {
    const r = parseConfigBin(rapify([{ t: 'class', name: 'A', entries: [{ t: 'array', name: 'a', values: [{ int: 1 }] }, { t: 'array', name: 'a', values: [{ int: 2 }], append: true }] }]));
    expect(val(cls(r.root, 'A'), 'a')).toEqual([1, 2]);
  });
  it('a later plain = still replaces', () => { expect(val(cls(parseConfigCpp('class A { a[] = {1}; a[] = {2}; };').root, 'A'), 'a')).toEqual([2]); });
});
