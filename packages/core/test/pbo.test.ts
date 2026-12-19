import { describe, it, expect } from 'vitest';
import { readPbo, bytesSource, PboError } from '../src/pbo';
import { buildPbo, cat } from './mod-fixtures';

const CFG = 'class CfgPatches {};';
describe('PBO reader (read-only)', () => {
  it('lists the entries, reads the prefix header and extracts config.cpp', () => {
    const pbo = readPbo(bytesSource(buildPbo([{ name: 'config.cpp', data: CFG }, { name: 'data\\a.paa', data: 'xx' }], { prefix: 'Test\\Mod' })));
    expect(pbo.prefix).toBe('Test\\Mod');
    expect(pbo.entries.map((e) => e.name)).toEqual(['config.cpp', 'data\\a.paa']);
    expect(pbo.entries.map((e) => e.size)).toEqual([CFG.length, 2]);
    expect(pbo.findConfig()?.name).toBe('config.cpp');
    expect(new TextDecoder().decode(pbo.read(pbo.findConfig()!))).toBe(CFG);
  });
  it('finds config.bin whatever its case, and prefers it over config.cpp', () => {
    const pbo = readPbo(bytesSource(buildPbo([{ name: 'Config.CPP', data: 'a' }, { name: 'CONFIG.BIN', data: 'b' }])));
    expect(pbo.findConfig()?.name).toBe('CONFIG.BIN');
  });
  it('reads a PBO that has no header entry (no prefix) and one with a trailing checksum', () => {
    const plain = readPbo(bytesSource(buildPbo([{ name: 'config.cpp', data: CFG }], { versHeader: false })));
    expect(plain.prefix).toBeUndefined();
    expect(new TextDecoder().decode(plain.read(plain.findConfig()!))).toBe(CFG);
    const signed = readPbo(bytesSource(buildPbo([{ name: 'config.cpp', data: CFG }], { prefix: 'X', checksum: true })));
    expect(new TextDecoder().decode(signed.read(signed.findConfig()!))).toBe(CFG);
  });
  it('reads a header with several properties (prefix, version, product) and keeps them all', () => {
    const pbo = readPbo(bytesSource(buildPbo([{ name: 'config.cpp', data: CFG }], { prefix: 'A\\B', props: [['version', '12'], ['product', 'x y'], ['obj', '1']] })));
    expect(pbo.prefix).toBe('A\\B');
    expect([...pbo.properties]).toEqual([['prefix', 'A\\B'], ['version', '12'], ['product', 'x y'], ['obj', '1']]);
    expect(pbo.entries.map((e) => e.name)).toEqual(['config.cpp']);
    expect(new TextDecoder().decode(pbo.read(pbo.findConfig()!))).toBe(CFG);
  });
  it('an empty PBO (header and terminator, no entries) has no entries and no config', () => {
    const pbo = readPbo(bytesSource(buildPbo([], { prefix: 'Empty' })));
    expect(pbo.entries).toEqual([]);
    expect(pbo.findConfig()).toBeUndefined();
  });
  it('a PBO with files but no config has no config', () => {
    const pbo = readPbo(bytesSource(buildPbo([{ name: 'data\\a.paa', data: 'x' }, { name: 'sub\\config.cpp', data: 'x' }])));
    expect(pbo.entries).toHaveLength(2);
    expect(pbo.findConfig()).toBeUndefined(); // only a config at the root counts
  });
  it('never modifies the bytes it is given', () => {
    const bytes = buildPbo([{ name: 'config.cpp', data: CFG }], { prefix: 'P' });
    const before = bytes.slice();
    const pbo = readPbo(bytesSource(bytes)); pbo.read(pbo.findConfig()!); pbo.entries.map((e) => e.name);
    expect(bytes).toEqual(before);
    expect(Object.keys(pbo)).not.toContain('write');
  });
  const fails = (bytes: Uint8Array, code: string, text?: RegExp) => {
    let err: unknown;
    try { const p = readPbo(bytesSource(bytes)); const c = p.findConfig(); if (c) p.read(c); } catch (e) { err = e; }
    expect(err).toBeInstanceOf(PboError);
    expect((err as PboError).code).toBe(code);
    if (text) expect((err as PboError).message).toMatch(text);
  };
  it('fails cleanly on a damaged file: empty file, random bytes, cut-off header, cut-off data, bad offsets', () => {
    fails(new Uint8Array(0), 'damaged', /empty/i);
    fails(new Uint8Array([1, 2, 3]), 'damaged');
    fails(new Uint8Array(200).fill(0x41), 'damaged'); // a name that never ends
    const good = buildPbo([{ name: 'config.cpp', data: CFG }], { prefix: 'P' });
    fails(good.slice(0, 30), 'damaged'); // cut inside the entry table
    fails(good.slice(0, good.length - 5), 'damaged', /ends before|past the end/i); // data cut off
    const noTerm = buildPbo([{ name: 'config.cpp', data: CFG }], { versHeader: false }).slice(0, 25);
    fails(noTerm, 'damaged');
  });
  it('fails cleanly on every truncation of a good file (never throws anything else, never hangs)', () => {
    const good = buildPbo([{ name: 'config.cpp', data: CFG }, { name: 'b', data: 'yy' }], { prefix: 'P', checksum: true });
    for (let n = 0; n < good.length - 21; n++) {
      let err: unknown;
      try { const p = readPbo(bytesSource(good.slice(0, n))); for (const e of p.entries) p.read(e); } catch (e) { err = e; }
      expect(err, `cut at ${n}`).toBeInstanceOf(PboError);
    }
  });
  it('says plainly that a damaged compressed entry cannot be unpacked, and that encrypted entries are not supported', () => {
    const bad = readPbo(bytesSource(buildPbo([{ name: 'config.bin', data: 'x', method: 'Cprs' }])));
    expect(() => bad.read(bad.findConfig()!)).toThrow(/compress/i);
    const enc = readPbo(bytesSource(buildPbo([{ name: 'config.bin', data: 'x', method: 'Enco' }])));
    expect(() => enc.read(enc.findConfig()!)).toThrow(/encrypt/i);
    // an unsupported entry that is not the config does not matter
    const ok = readPbo(bytesSource(buildPbo([{ name: 'a.paa', data: 'x', method: 'Cprs' }, { name: 'config.cpp', data: CFG }])));
    expect(new TextDecoder().decode(ok.read(ok.findConfig()!))).toBe(CFG);
  });
  it('lists entries even when the file is longer than its table says (padding is ignored)', () => {
    const pbo = readPbo(bytesSource(cat(buildPbo([{ name: 'config.cpp', data: CFG }]), new Uint8Array(40))));
    expect(pbo.entries).toHaveLength(1);
  });
});
