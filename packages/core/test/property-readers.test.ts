// Stage 1 property tests (fast-check) for the mod readers: PBO reader, config.bin and config.cpp parsers, the Cprs (LZSS) decompressor and int64 values.
// Tests only. Fixed seed and bounded cases (see property-helpers.ts). If a property finds a real fault it is NOT fixed here: it is left out and reported.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { readPbo, bytesSource, lzssDecompress, PboError, parseConfigBin, parseConfigCpp, ConfigError, countClasses, type CfgValue } from '../src';
import { buildPbo, rapify, SAMPLE_CPP, SAMPLE_TREE, cat, type RapEntry } from './mod-fixtures';
import { attempt, params } from './property-helpers';

/** Counts how often a property saw a result and how often an allowed error, so a property that only ever hit one side is noticed. */
const tally = () => { const t = { ok: 0, err: 0 }; return { t, see: (ok: boolean) => { if (ok) t.ok++; else t.err++; } }; };
const bytes = (max: number) => fc.uint8Array({ maxLength: max });
/** Overwrites a few bytes and optionally cuts the end: turns a valid file into a nearly valid one, which reaches deeper than pure noise. */
const damaged = (valid: Uint8Array) => fc.tuple(fc.array(fc.tuple(fc.nat(Math.max(0, valid.length - 1)), fc.nat(255)), { maxLength: 3 }), fc.option(fc.nat(valid.length), { nil: undefined }))
  .map(([edits, cut]) => { const b = valid.slice(); for (const [i, v] of edits) b[i] = v; return cut === undefined ? b : b.slice(0, cut); });
/** The valid file itself about half of the time, a damaged copy otherwise, so both the working and the failing side are reached. */
const damage = (valid: Uint8Array) => fc.oneof({ weight: 1, arbitrary: fc.constant(valid) }, { weight: 1, arbitrary: damaged(valid) });

// ---------------------------------------------------------------- a. the readers never throw a foreign error and never run away
const entryGen = fc.record({
  name: fc.string({ maxLength: 12 }).map((s) => s.replace(/\0/g, '_')),
  data: bytes(80),
  method: fc.constantFrom('raw', 'Cprs', 'Enco') as fc.Arbitrary<'raw' | 'Cprs' | 'Enco'>,
  originalSize: fc.option(fc.oneof(fc.nat(300), fc.constantFrom(0xffffffff, 0x7fffffff, 70 * 1024 * 1024)), { nil: undefined }),
});
const validPbo = fc.record({ entries: fc.array(entryGen, { maxLength: 4 }), prefix: fc.option(fc.string({ maxLength: 8 }).map((s) => s.replace(/\0/g, '_')), { nil: undefined }), checksum: fc.boolean(), vers: fc.boolean() })
  .map((r) => buildPbo(r.entries.map((e) => ({ name: e.name, data: e.data, method: e.method, ...(e.originalSize === undefined ? {} : { originalSize: e.originalSize }) })), { ...(r.prefix === undefined ? {} : { prefix: r.prefix }), checksum: r.checksum, versHeader: r.vers }));
const anyPbo = fc.oneof({ weight: 1, arbitrary: bytes(400) }, { weight: 3, arbitrary: validPbo }, { weight: 3, arbitrary: validPbo.chain(damage) });

function readEverything(b: Uint8Array): void {
  const pbo = readPbo(bytesSource(b));
  pbo.findConfig(); pbo.findConfigs(5);
  for (const e of pbo.entries) { const r = attempt(() => pbo.read(e, 4096), [PboError]); if (r.ok) expect(r.value.length).toBeLessThanOrEqual(Math.max(4096, e.size)); }
}

describe('property a: the PBO reader and the config parsers only ever throw the project\'s own errors', () => {
  it('readPbo and every entry read: arbitrary or damaged bytes give a result or a PboError, quickly', () => {
    const c = tally();
    fc.assert(fc.property(anyPbo, (b) => { c.see(attempt(() => readEverything(b), [PboError]).ok); }), params());
    expect(c.t.ok).toBeGreaterThan(20); expect(c.t.err).toBeGreaterThan(20);
  });

  const rapGood = rapify(SAMPLE_TREE);
  const rapHeader = fc.tuple(fc.nat(0xffffffff), bytes(300)).map(([off, rest]) => cat(new Uint8Array([0, 0x72, 0x61, 0x50, 0, 0, 0, 0, 8, 0, 0, 0, off & 0xff, (off >> 8) & 0xff, (off >> 16) & 0xff, (off >>> 24) & 0xff]), rest));
  it('parseConfigBin: arbitrary bytes, a valid header with random body, and damaged real-shaped files give a tree or a ConfigError', () => {
    const c = tally();
    fc.assert(fc.property(fc.oneof(bytes(300), rapHeader, damage(rapGood), damage(rapGood), damage(rapify(rapEntriesWithArrays()))), (b) => {
      const r = attempt(() => parseConfigBin(b), [ConfigError]); c.see(r.ok);
      if (r.ok) { expect(Array.isArray(r.value.warnings)).toBe(true); expect(countClasses(r.value.root)).toBeGreaterThanOrEqual(0); }
    }), params());
    expect(c.t.ok).toBeGreaterThan(20); expect(c.t.err).toBeGreaterThan(20);
  });

  const tokens = ['class', 'A', 'B', 'x', ':', '{', '}', ';', '=', '[', ']', '[]', '+=', '-=', '"s"', '"', '1', '2.5', '0x1F', '(', ')', '+', '-', '*', '/', ',', '//', '/*', '*/', '#define', '#include', '\n', '\\\n', 'delete', 'enum', 'M(1)'];
  const soup = fc.array(fc.constantFrom(...tokens), { maxLength: 60 }).map((t) => t.join(' '));
  const mutated = fc.tuple(fc.array(fc.tuple(fc.nat(SAMPLE_CPP.length), fc.string({ maxLength: 3 })), { maxLength: 4 }), fc.option(fc.nat(SAMPLE_CPP.length), { nil: undefined }))
    .map(([edits, cut]) => { let s = SAMPLE_CPP; for (const [i, t] of edits) s = s.slice(0, i) + t + s.slice(i + 1); return cut === undefined ? s : s.slice(0, cut); });
  const nesting = fc.tuple(fc.integer({ min: 1, max: 4000 }), fc.constantFrom('class A{', 'x[]={', 'x=((', '-', 'class A:A{')).map(([n, unit]) => unit.repeat(n));
  it('parseConfigCpp: arbitrary text, token soup, damaged real-shaped text and very deep nesting give a tree or a ConfigError', () => {
    const c = tally();
    fc.assert(fc.property(fc.oneof(fc.string({ maxLength: 200, unit: 'binary' }), soup, mutated, nesting), (t) => {
      const r = attempt(() => parseConfigCpp(t), [ConfigError]); c.see(r.ok);
      if (r.ok) expect(countClasses(r.value.root)).toBeGreaterThanOrEqual(0);
    }), params());
    expect(c.t.ok).toBeGreaterThan(20); expect(c.t.err).toBeGreaterThan(20);
  });
  it('the checking helper itself: a foreign error type or a slow case fails the property', () => {
    expect(() => attempt(() => { throw new TypeError('x'); }, [PboError])).toThrow(/unexpected error type: TypeError/);
    expect(attempt(() => { throw new PboError('damaged', 'x'); }, [PboError]).ok).toBe(false);
  });
});

function rapEntriesWithArrays(): RapEntry[] {
  return [{ t: 'class', name: 'C', entries: [{ t: 'array', name: 'a', values: ['s', 1.5, { int: -3 }, { int64: 2n ** 60n }, [1, ['x']]] }, { t: 'class', name: 'D', parent: 'C', entries: [{ t: 'prop', name: 'p', value: 'v' }] }] }];
}

// ---------------------------------------------------------------- b. the Cprs (LZSS) decompressor
/** A small LZSS encoder, written for this test only (the format is described in packages/core/src/pbo.ts). Greedy matching over a 4,095-byte window
 *  that starts as spaces (so a reference reaching before the start is exercised too), then the 4-byte sum of the output bytes. */
function encodeLzss(data: Uint8Array): Uint8Array {
  const W = 4095; const buf = new Uint8Array(W + data.length).fill(0x20); buf.set(data, W);
  const out: number[] = []; let i = 0;
  while (i < data.length) {
    const flagAt = out.length; out.push(0); let flags = 0;
    for (let bit = 0; bit < 8 && i < data.length; bit++) {
      let bestLen = 0, bestOff = 0;
      for (let off = 1; off <= W; off++) {
        let l = 0; while (l < 18 && i + l < data.length && buf[W + i + l - off] === data[i + l]) l++;
        if (l > bestLen) { bestLen = l; bestOff = off; }
      }
      if (bestLen >= 3) { out.push(bestOff & 0xff, ((bestOff >> 8) << 4) | (bestLen - 3)); i += bestLen; }
      else { flags |= 1 << bit; out.push(data[i]!); i++; }
    }
    out[flagAt] = flags;
  }
  let sum = 0; for (const b of data) sum = (sum + b) >>> 0;
  return Uint8Array.from([...out, sum & 0xff, (sum >>> 8) & 0xff, (sum >>> 16) & 0xff, (sum >>> 24) & 0xff]);
}
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
const plain = fc.oneof(bytes(300), fc.array(fc.constantFrom(0x20, 0x41, 0x42), { maxLength: 400 }).map((a) => Uint8Array.from(a)), fc.tuple(bytes(12), fc.integer({ min: 1, max: 40 })).map(([u, n]) => cat(...Array.from({ length: n }, () => u))));
const declared = fc.oneof(fc.nat(2000), fc.integer({ min: -5, max: -1 }), fc.constantFrom(Number.NaN, Infinity, 1.5, 2 ** 53, Number.MAX_SAFE_INTEGER + 1, 2 ** 32 - 1, 64 * 1024 * 1024, 64 * 1024 * 1024 + 1));

describe('property b: the Cprs decompressor', () => {
  it('arbitrary bytes and a declared size: exactly the declared size comes back, or a PboError; never more than the cap', () => {
    fc.assert(fc.property(bytes(300), declared, fc.constantFrom(0, 1, 64, 1000, undefined), (data, size, cap) => {
      const r = attempt(() => (cap === undefined ? lzssDecompress(data, size, 'x') : lzssDecompress(data, size, 'x', cap)), [PboError]);
      if (r.ok) { expect(r.value.length).toBe(size); expect(r.value.length).toBeLessThanOrEqual(cap ?? 64 * 1024 * 1024); }
    }), params());
  });
  it('a wrong or damaged declared size or stream, starting from a valid one: same rule', () => {
    const c = tally();
    fc.assert(fc.property(plain.chain((p) => fc.tuple(fc.constant(p), damage(encodeLzss(p)), fc.constantFrom(0, 0, 0, 0, 0, -1, 1, 2))), ([p, stream, delta]) => {
      const size = Math.max(0, p.length + delta);
      const r = attempt(() => lzssDecompress(stream, size, 'x', 500), [PboError]); c.see(r.ok);
      if (r.ok) { expect(r.value.length).toBe(size); expect(size).toBeLessThanOrEqual(500); }
    }), params());
    expect(c.t.ok).toBeGreaterThan(10); expect(c.t.err).toBeGreaterThan(10);
  });
  it('round trip: random data compressed by the encoder in this file comes back identical', () => {
    fc.assert(fc.property(plain, (p) => { expect(same(lzssDecompress(encodeLzss(p), p.length, 'x'), p)).toBe(true); }), params(120));
  });
  it('round trip through a whole PBO entry (Cprs) with a size cap that fits', () => {
    fc.assert(fc.property(plain, (p) => {
      const pbo = readPbo(bytesSource(buildPbo([{ name: 'config.bin', data: encodeLzss(p), method: 'Cprs', originalSize: p.length }])));
      expect(same(pbo.read(pbo.entries[0]!, Math.max(1, p.length)), p)).toBe(true);
      if (p.length > 0) expect(() => pbo.read(pbo.entries[0]!, p.length - 1)).toThrow(PboError);
    }), params(60));
  });
});

// ---------------------------------------------------------------- d. int64 values in config.bin
const MAX = BigInt(Number.MAX_SAFE_INTEGER);
const int64 = fc.oneof(fc.bigInt({ min: -(2n ** 63n), max: 2n ** 63n - 1n }), fc.bigInt({ min: -MAX - 3n, max: MAX + 3n }), fc.constantFrom(0n, 1n, -1n, MAX, -MAX, MAX + 1n, -MAX - 1n, 2n ** 63n - 1n, -(2n ** 63n)));
const check = (v: CfgValue | undefined, n: bigint) => {
  if (n >= -MAX && n <= MAX) { expect(typeof v).toBe('number'); expect(BigInt(v as number)).toBe(n); expect(Number.isSafeInteger(v)).toBe(true); }
  else expect(v).toEqual({ raw: n.toString() });
};
describe('property d: int64 values in config.bin', () => {
  it('a safe whole number comes back as a number, any other as its exact digits (single value and inside an array)', () => {
    fc.assert(fc.property(int64, int64, (a, b) => {
      const tree = parseConfigBin(rapify([{ t: 'class', name: 'C', entries: [{ t: 'prop', name: 'p', value: { int64: a } }, { t: 'array', name: 'arr', values: [{ int64: a }, { int64: b }, [{ int64: b }]] }] }])).root;
      const c = tree.children.get('c')!;
      check(c.props.get('p')!.value, a);
      const arr = c.props.get('arr')!.value as CfgValue[];
      check(arr[0], a); check(arr[1], b); check((arr[2] as CfgValue[])[0], b);
    }), params());
  });
});
