// Step 6c-fix2: F-035 (shared config.bin bodies leak edits), F-036 (merge cost), F-039 (partial arrays), F-044 (tests no test caught).
// Every file here is SYNTHETIC, built by the test.
import { describe, it, expect } from 'vitest';
import { parseConfigBin, shortestFloat32, ConfigError, type ConfigClass } from '../src/config';
import { buildFacts } from '../src/facts';
import { workMs } from './work-ms';
import { sharedLeakBin, sharedChildBin, mergeBombBin, doublingChainBin } from './mod-fixtures';
import { parseConfigCpp } from '../src/config';

const kid = (c: ConfigClass, n: string) => c.children.get(n.toLowerCase())!;
const keys = (c: ConfigClass) => [...c.props.values()].map((p) => p.name);

describe('F-035: merging never changes an object that anything else can see', () => {
  for (const order of [['AX', 'AY', 'BX'], ['AX', 'BX', 'AY'], ['BX', 'AX', 'AY'], ['AY', 'BX', 'AX']]) {
    it(`(a) entries ${order.join(', ')}: B has only v, A has v and w`, () => {
      const r = parseConfigBin(sharedLeakBin(order)).root;
      expect(keys(kid(r, 'B'))).toEqual(['v']);
      expect(keys(kid(r, 'A')).sort()).toEqual(['v', 'w']);
    });
  }
  for (const order of [['AX', 'BX', 'AY'], ['AX', 'AY', 'BX'], ['BX', 'AY', 'AX']]) {
    it(`(b) entries ${order.join(', ')}: shared child C stays v-only under B`, () => {
      const r = parseConfigBin(sharedChildBin(order)).root;
      expect(keys(kid(kid(r, 'B'), 'C'))).toEqual(['v']);
      expect(keys(kid(kid(r, 'A'), 'C')).sort()).toEqual(['v', 'w']);
    });
  }
  it('the entry hash of B does not change when A is merged later', () => {
    const a = parseConfigBin(sharedChildBin(['BX', 'AX', 'AY'])).root, b = parseConfigBin(sharedChildBin(['BX'])).root;
    expect(JSON.stringify(kid(a, 'B'), (_k, v) => (v instanceof Map ? [...v] : v))).toBe(JSON.stringify(kid(b, 'B'), (_k, v) => (v instanceof Map ? [...v] : v)));
  });
  it('the F-017 speed result is kept: 4000 x 4000 shared body under 1 s', async () => {
    const { sharedBodyBin } = await import('./mod-fixtures'); expect(workMs(() => { parseConfigBin(sharedBodyBin(4000, 4000)); })).toBeLessThan(1000);
  });
});

describe('F-036: merging many same-named entries has a cost cap', () => {
  it('2,000 / 4,000 / 8,000 entries by as many properties: each finishes under 1 s or is refused with the plain error', () => {
    for (const n of [2000, 4000, 8000]) {
      let msg = '';
      const ms = workMs(() => { try { parseConfigBin(mergeBombBin(n)); } catch (e) { expect(e).toBeInstanceOf(ConfigError); msg = (e as Error).message; } });
      expect(ms).toBeLessThan(1000);
      if (msg) expect(msg).toMatch(/far larger or more tangled than a real config/);
    }
  });
  it('8,000 entries is refused (not read slowly)', () => { expect(() => parseConfigBin(mergeBombBin(8000))).toThrow(/far larger or more tangled/); });
  it('a few same-named entries still merge normally', () => {
    const r = parseConfigBin(mergeBombBin(30)).root; expect(kid(kid(r, 'A'), 'b').props.size).toBe(30);
  });
});

describe('F-039: an array with an unreadable element does not shift positions', () => {
  const one = (body: string) => { const r = parseConfigCpp(`class CfgWeapons { class K { ${body} }; };`);
    return buildFacts([{ mod: 'm', sourceFile: 'f', root: r.root }]).items[0]!; };
  it('itemSize {WIDE, 3} is dropped whole and listed; no inheritedFrom for it', () => {
    const k = one('itemSize[] = {WIDE, 3};'); expect(k.itemSize).toBeUndefined(); expect(k.unreadable).toContain('itemSize'); expect(k.inheritedFrom).not.toHaveProperty('itemSize');
  });
  it('a fully readable itemSize is kept', () => { const k = one('itemSize[] = {2, 3};'); expect(k.itemSize).toEqual([2, 3]); expect(k.unreadable).toEqual([]); });
  it('string lists keep the readable entries but are listed as partly read', () => {
    const k = one('magazines[] = {"A", MACRO, "B"}; attachments[] = {"X", {"nested"}};');
    expect(k.magazines).toEqual(['A', 'B']); expect(k.attachments).toEqual(['X']); expect(k.unreadable.sort()).toEqual(['attachments', 'magazines']);
  });
});

describe('F-044: breaks that no test caught', () => {
  it('(b) float32 values that need 7, 8 and 9 digits read as exactly that many digits', () => {
    const cases: [number, number][] = [[835.1132202148438, 7], [626.9415893554688, 7], [265.813720703125, 8], [453.9434509277344, 8], [116.56090545654297, 9], [103.46763610839844, 9]];
    for (const [x, d] of cases) {
      const got = shortestFloat32(x); expect(Math.fround(got)).toBe(x);
      expect(got).toBe(Number(x.toPrecision(d))); expect(String(got).replace('.', '').replace(/^0+/, '').length).toBe(d);
    }
    expect(shortestFloat32(116.56090545654297)).toBe(116.560905);
  });
  it('(c) a config.bin that expands past the class cap through shared bodies is refused (24 levels = 16 million classes)', () => {
    expect(() => parseConfigBin(doublingChainBin(24))).toThrow(/far larger or more tangled/);
  });
});
