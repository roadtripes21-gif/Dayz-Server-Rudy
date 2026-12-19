// Step 6d (reader fixes after the real run): F-087 (64-bit whole numbers), F-089 ("Cprs" LZSS entries), F-088 (protected PBOs), F-090 (every config in a PBO).
// Everything here is SYNTHETIC, built by the tests. No mod file is used or committed.
import { describe, it, expect } from 'vitest';
import { parseConfigBin, readPbo, bytesSource, PboError, ConfigError, lzssDecompress, MAX_ENTRY_BYTES } from '../src/index';
import { rapify, buildPbo, cat, i64, lzssCompress, lzssChecksum, type RapEntry } from './mod-fixtures';

const enc = new TextEncoder(); const dec = new TextDecoder();
const cls = (entries: RapEntry[]): RapEntry[] => [{ t: 'class', name: 'CfgMods', entries }];
const val = (b: Uint8Array, ...path: string[]) => { let c = parseConfigBin(b).root; for (const p of path.slice(0, -1)) c = c.children.get(p.toLowerCase())!; return c.props.get(path[path.length - 1]!.toLowerCase())?.value; };
const fail = (fn: () => unknown, cls: new (...a: never[]) => Error, text?: RegExp) => {
  let err: unknown; try { fn(); } catch (e) { err = e; }
  expect(err).toBeInstanceOf(cls); if (text) expect((err as Error).message).toMatch(text); return err as Error;
};

describe('F-087: 64-bit whole numbers in a binary config (value subtype 6)', () => {
  it('a single value is read as a number when it fits safely', () => {
    const b = rapify(cls([{ t: 'prop', name: 'authorID', value: { int64: 76561198012345678n % 9007199254740991n } }]));
    expect(val(b, 'CfgMods', 'authorID')).toBe(Number(76561198012345678n % 9007199254740991n));
    expect(val(rapify(cls([{ t: 'prop', name: 'n', value: { int64: -5n } }])), 'CfgMods', 'n')).toBe(-5);
    expect(val(rapify(cls([{ t: 'prop', name: 'n', value: { int64: 0n } }])), 'CfgMods', 'n')).toBe(0);
  });
  it('a value too large for a normal number is kept as its plain digits in the raw form, and the file still reads', () => {
    const big = 9007199254740993n; // 2^53 + 1: not exactly representable
    const b = rapify(cls([{ t: 'prop', name: 'authorID', value: { int64: big } }, { t: 'prop', name: 'other', value: { int: 3 } }]));
    expect(val(b, 'CfgMods', 'authorID')).toEqual({ raw: '9007199254740993' });
    expect(val(b, 'CfgMods', 'other')).toBe(3);
    expect(val(rapify(cls([{ t: 'prop', name: 'n', value: { int64: -9223372036854775808n } }])), 'CfgMods', 'n')).toEqual({ raw: '-9223372036854775808' });
    expect(val(rapify(cls([{ t: 'prop', name: 'n', value: { int64: 9223372036854775807n } }])), 'CfgMods', 'n')).toEqual({ raw: '9223372036854775807' });
  });
  it('the safe edges: 2^53-1 is a number, 2^53 is raw digits', () => {
    expect(val(rapify(cls([{ t: 'prop', name: 'n', value: { int64: 9007199254740991n } }])), 'CfgMods', 'n')).toBe(9007199254740991);
    expect(val(rapify(cls([{ t: 'prop', name: 'n', value: { int64: 9007199254740992n } }])), 'CfgMods', 'n')).toEqual({ raw: '9007199254740992' });
    expect(val(rapify(cls([{ t: 'prop', name: 'n', value: { int64: -9007199254740991n } }])), 'CfgMods', 'n')).toBe(-9007199254740991);
    expect(val(rapify(cls([{ t: 'prop', name: 'n', value: { int64: -9007199254740992n } }])), 'CfgMods', 'n')).toEqual({ raw: '-9007199254740992' });
  });
  it('an array item can be 64-bit, next to other items, and later items still read', () => {
    const b = rapify(cls([{ t: 'array', name: 'ids', values: [{ int: 1 }, { int64: 123456789012n }, 'x', { int64: 9007199254740993n }, { int: 2 }] }]));
    expect(val(b, 'CfgMods', 'ids')).toEqual([1, 123456789012, 'x', { raw: '9007199254740993' }, 2]);
  });
  it('is 8 bytes: the entry after a 64-bit value is not shifted', () => {
    const b = rapify(cls([{ t: 'prop', name: 'a', value: { int64: 77n } }, { t: 'prop', name: 'b', value: 'after' }, { t: 'prop', name: 'c', value: { int: 9 } }]));
    expect(val(b, 'CfgMods', 'b')).toBe('after'); expect(val(b, 'CfgMods', 'c')).toBe(9);
  });
  it('a file cut off inside the 8 bytes is a plain damaged-file error, not a crash', () => {
    const b = rapify(cls([{ t: 'prop', name: 'a', value: { int64: 77n } }]));
    for (let n = 16; n < b.length - 1; n++) { try { parseConfigBin(b.slice(0, n)); } catch (e) { expect(e).toBeInstanceOf(ConfigError); } }
  });
  it('a type that really is unknown is still an error, with wording that does not blame a new version for a listed type', () => {
    const raw = cat(new Uint8Array([0, 0x72, 0x61, 0x50]), new Uint8Array(4), new Uint8Array([8, 0, 0, 0]), new Uint8Array(4), new Uint8Array([0, 1]), new Uint8Array([1, 9]), enc.encode('a\0'), new Uint8Array(8));
    const e = fail(() => parseConfigBin(raw), ConfigError, /value of type 9/);
    expect(e.message).not.toMatch(/newer than Studio understands/);
    expect(e.message).toMatch(/do not list|public/i);
    // a nested array where a single value belongs is a listed type used wrongly: damaged, never "newer"
    const arr = cat(new Uint8Array([0, 0x72, 0x61, 0x50]), new Uint8Array(4), new Uint8Array([8, 0, 0, 0]), new Uint8Array(4), new Uint8Array([0, 1]), new Uint8Array([1, 3]), enc.encode('a\0'), new Uint8Array(8));
    expect(fail(() => parseConfigBin(arr), ConfigError, /array/i).message).not.toMatch(/newer than Studio understands/);
  });
});

describe('F-089: "Cprs" entries (Arma-style LZSS)', () => {
  const sample = enc.encode('class CfgWeapons { class Rifle_Base; class A: Rifle_Base { weight = 100; }; };\n'.repeat(40));
  const packed = (data: Uint8Array, extra: Partial<{ originalSize: number; bytes: Uint8Array }> = {}) =>
    buildPbo([{ name: 'config.cpp', data: extra.bytes ?? lzssCompress(data), method: 'Cprs', originalSize: extra.originalSize ?? data.length }]);
  const readCfg = (pbo: Uint8Array) => { const p = readPbo(bytesSource(pbo)); return p.read(p.findConfig()!); };

  it('hand-built vector: flag bits are read lowest first; a set bit is a literal', () => {
    // flags 0b00000111: three literals A B C, then five more items are never used because the size is reached
    const stream = cat(new Uint8Array([0x07, 0x41, 0x42, 0x43]), lzssChecksum(enc.encode('ABC')));
    expect(dec.decode(lzssDecompress(stream, 3, 'x'))).toBe('ABC');
  });
  it('hand-built vector: a clear bit is a two-byte back reference (offset low 8 bits, offset high 4 bits + length - 3)', () => {
    // literals "ab", then a reference: offset 2, length 6 -> "ababab" copied one byte at a time (overlapping) -> "abababab"
    const stream = cat(new Uint8Array([0b00000011, 0x61, 0x62, 0x02, 0x03]), lzssChecksum(enc.encode('abababab')));
    expect(dec.decode(lzssDecompress(stream, 8, 'x'))).toBe('abababab');
    // a reference with a long offset: offset 0x123 uses the high nibble
    const lit = new Uint8Array(0x123).map((_, i) => (i * 7 + 3) & 0xff); // 291 bytes = 36 groups of 8 literals + 3
    const want = cat(lit, lit.slice(0, 5));
    const parts: number[] = [];
    for (let k = 0; k < 288; k += 8) parts.push(0xff, ...lit.slice(k, k + 8));
    parts.push(0b00000111, ...lit.slice(288, 291), 0x23, (0x1 << 4) | 2); // offset 0x123 (low byte 0x23, high nibble 1), length 2 + 3 = 5
    expect(Array.from(lzssDecompress(cat(new Uint8Array(parts), lzssChecksum(want)), want.length, 'x'))).toEqual(Array.from(want));
  });
  it('round trip through a test-only compressor, including long runs and an entry inside a real PBO', () => {
    for (const data of [sample, new Uint8Array(5000).fill(0x20), new Uint8Array(3000).map((_, i) => (i * 31 + (i >> 5)) & 0xff), enc.encode('x')]) {
      expect(Array.from(lzssDecompress(lzssCompress(data), data.length, 'x'))).toEqual(Array.from(data));
    }
    expect(dec.decode(readCfg(packed(sample)))).toBe(dec.decode(sample));
  });
  it('a reference that points before the start of the output reads as spaces (0x20); it is not an error', () => {
    // no literal yet: offset 5, length 4 -> four spaces, then literal "Z"
    const want = enc.encode('    Z');
    const stream = cat(new Uint8Array([0b00000010, 0x05, 0x01, 0x5a]), lzssChecksum(want));
    expect(dec.decode(lzssDecompress(stream, 5, 'x'))).toBe('    Z');
    // partly before the start: literal "Q", then offset 3 length 5 -> two spaces (before the start), then Q, then the copy runs over what it just wrote
    const want2 = enc.encode('Q  Q  ');
    expect(dec.decode(lzssDecompress(cat(new Uint8Array([0b00000001, 0x51, 0x03, 0x02]), lzssChecksum(want2)), 6, 'x'))).toBe('Q  Q  ');
  });
  it('a declared size of zero reads as an empty file when only the checksum follows, and is an error with anything else', () => {
    expect(lzssDecompress(lzssChecksum(new Uint8Array(0)), 0, 'x').length).toBe(0);
    fail(() => lzssDecompress(new Uint8Array([0xff, 1, 2, 3, 4]), 0, 'x'), PboError);
    fail(() => lzssDecompress(new Uint8Array(0), 0, 'x'), PboError, /ends|short|cut/i);
  });
  it('a size one over the cap is refused before anything is allocated; exactly the cap is allowed past that check', () => {
    fail(() => lzssDecompress(new Uint8Array(100), MAX_ENTRY_BYTES + 1, 'x'), PboError, /larger|limit|far larger/i);
    // under the cap but impossible for this little input (8 items of 18 bytes need at least 17 bytes): refused, not allocated
    fail(() => lzssDecompress(new Uint8Array(10), MAX_ENTRY_BYTES, 'x'), PboError, /impossible/i);
  });
  it('truncated input is a plain error at every cut; it never reads past the end or throws anything else', () => {
    const good = lzssCompress(sample);
    for (let n = 0; n < good.length; n++) fail(() => lzssDecompress(good.slice(0, n), sample.length, 'x'), PboError);
  });
  it('output that does not reach the declared size is an error (the stream ends early)', () => {
    const stream = lzssCompress(enc.encode('hello'));
    fail(() => lzssDecompress(stream, 50, 'x'), PboError);
  });
  it('output never goes past the declared size: a longer stream with a smaller declared size is refused (the checksum does not match what was read)', () => {
    const data = enc.encode('abcdefgh'.repeat(10));
    const e = fail(() => lzssDecompress(lzssCompress(data), 20, 'x'), PboError);
    expect(e.message).toMatch(/damaged|extra|checksum/i);
  });
  it('a wrong checksum is reported as damaged', () => {
    const s = lzssCompress(sample); s[s.length - 1]! ^= 0x55;
    fail(() => lzssDecompress(s, sample.length, 'x'), PboError, /checksum|damaged/i);
    const s2 = lzssCompress(sample); s2[2]! ^= 0x01; // a flipped data byte
    fail(() => lzssDecompress(s2, sample.length, 'x'), PboError);
  });
  it('the checksum is the plain (unsigned) sum of the bytes, as in real PBOs: bytes of 0x80 and above count as 128 to 255, not negative', () => {
    const data = new Uint8Array([0x80, 0xff, 0x41, 0x90]); // unsigned sum 128 + 255 + 65 + 144 = 592 = 0x250; the signed sum would be -176
    const lit = new Uint8Array([0b00001111, ...data]);
    expect(Array.from(lzssDecompress(cat(lit, new Uint8Array([0x50, 0x02, 0, 0])), 4, 'x'))).toEqual(Array.from(data));
    fail(() => lzssDecompress(cat(lit, new Uint8Array([0x50, 0xff, 0xff, 0xff])), 4, 'x'), PboError, /checksum/i);
  });
  it('a back reference with offset 0 is damaged, not guessed', () => {
    fail(() => lzssDecompress(cat(new Uint8Array([0x00, 0x00, 0x00]), new Uint8Array(4)), 3, 'x'), PboError);
  });
  it('a damaged stream inside a PBO is a plain damaged error that mentions compression; nothing else in the PBO is affected', () => {
    const bad = packed(sample, { bytes: new Uint8Array([1, 2, 3]) });
    const p = readPbo(bytesSource(bad)); const err = fail(() => p.read(p.findConfig()!), PboError, /compress/i);
    expect((err as PboError).code).toBe('damaged');
    // a Cprs entry that is not read does not matter
    const ok = readPbo(bytesSource(buildPbo([{ name: 'a.paa', data: 'x', method: 'Cprs', originalSize: 9 }, { name: 'config.cpp', data: 'class X {};' }])));
    expect(dec.decode(ok.read(ok.findConfig()!))).toBe('class X {};');
  });
  it('encrypted entries are still not read', () => {
    const p = readPbo(bytesSource(buildPbo([{ name: 'config.bin', data: 'x', method: 'Enco' }])));
    expect((fail(() => p.read(p.findConfig()!), PboError, /encrypt/i) as PboError).code).toBe('unsupported');
  });
});

describe('F-088: a deliberately protected (obfuscated) PBO is reported plainly', () => {
  const MSG = /deliberately protected \(obfuscated\) by its author\. Studio does not read protected PBOs, so any items in it are missing from the facts\./;
  const banner = '\n\n' + '═'.repeat(900) + '\n\n  ██████╗ ██████╗ ' + '█'.repeat(300) + '\n';
  const asBytes = (s: string) => enc.encode(s);
  it('a header property with the value "obfuscated" (any case) is refused with the plain message', () => {
    for (const v of ['obfuscated', 'Obfuscated', 'OBFUSCATED']) {
      const e = fail(() => readPbo(bytesSource(buildPbo([{ name: 'config.bin', data: 'x' }], { props: [['name', v]] }))), PboError, MSG);
      expect((e as PboError).code).toBe('protected');
    }
  });
  it('the real layout: a name with non-ASCII letters, the value "obfuscated", then a banner text longer than 1,024 bytes', () => {
    const pbo = buildPbo([{ name: 'config.bin', data: 'x' }], { props: [['Ж.rtm', 'obfuscated'], [banner, 'x']] });
    fail(() => readPbo(bytesSource(pbo)), PboError, MSG);
  });
  it('a header text longer than the 1,024-byte limit is also reported as protected, even without the word "obfuscated"', () => {
    const e = fail(() => readPbo(bytesSource(buildPbo([{ name: 'config.bin', data: 'x' }], { props: [['note', 'y'.repeat(1100)]] }))), PboError, MSG);
    expect((e as PboError).code).toBe('protected');
    fail(() => readPbo(bytesSource(buildPbo([{ name: 'config.bin', data: 'x' }], { props: [['k'.repeat(1100), 'v']] }))), PboError, MSG);
    // a much longer text (a banner of several thousand bytes) is caught before it is read to its end
    const long = fail(() => readPbo(bytesSource(buildPbo([{ name: 'config.bin', data: 'x' }], { props: [['banner', banner + banner + banner]] }))), PboError, MSG);
    expect((long as PboError).code).toBe('protected');
  });
  it('a long ordinary header (many normal properties, each short) still reads, and the limit stays', () => {
    const props: [string, string][] = Array.from({ length: 80 }, (_, i) => [`prop${i}`, 'value'.repeat(10)]);
    const p = readPbo(bytesSource(buildPbo([{ name: 'config.cpp', data: 'class X {};' }], { prefix: 'My\\Mod', props })));
    expect(p.properties.size).toBe(81); expect(p.prefix).toBe('My\\Mod');
    const edge = readPbo(bytesSource(buildPbo([{ name: 'config.cpp', data: 'class X {};' }], { props: [['n', 'y'.repeat(1000)]] })));
    expect(edge.properties.get('n')!.length).toBe(1000);
  });
  it('a genuinely damaged file keeps its existing message (not the protected one)', () => {
    const e = fail(() => readPbo(bytesSource(new Uint8Array(200).fill(0x41))), PboError, /never ends|damaged/i);
    expect((e as PboError).code).toBe('damaged'); expect(e.message).not.toMatch(/protected/);
    void asBytes;
  });
});

describe('F-090: every config in a PBO', () => {
  const cfg = (s: string) => ({ data: s });
  const names = (entries: { name: string }[]) => entries.map((e) => e.name);
  it('lists the root config and every nested config, at any depth; config.bin wins over config.cpp in the same folder; names match ignoring case', () => {
    const p = readPbo(bytesSource(buildPbo([
      { name: 'config.cpp', ...cfg('x') }, { name: 'AK74\\config.bin', ...cfg('x') }, { name: 'AK74\\config.cpp', ...cfg('x') },
      { name: 'a\\b\\c\\d\\e\\Config.CPP', ...cfg('x') }, { name: 'M4\\data\\texture.paa', ...cfg('x') }, { name: 'notconfig.bin', ...cfg('x') }, { name: 'M4\\myconfig.cpp', ...cfg('x') },
    ])));
    const { entries } = p.findConfigs(5000);
    expect(names(entries).sort()).toEqual(['AK74\\config.bin', 'a\\b\\c\\d\\e\\Config.CPP', 'config.cpp'].sort());
  });
  it('findConfigs stops at the cap and says so', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ name: `w${String(i).padStart(2, '0')}\\config.cpp`, data: 'x' }));
    const p = readPbo(bytesSource(buildPbo(many)));
    const r = p.findConfigs(5); expect(r.entries.length).toBe(5); expect(r.total).toBe(12);
    expect(p.findConfigs(5000).entries.length).toBe(12);
  });
  it('a PBO with no config at all has none', () => {
    expect(readPbo(bytesSource(buildPbo([{ name: 'a.paa', data: 'x' }]))).findConfigs(10)).toEqual({ entries: [], total: 0 });
  });
});
