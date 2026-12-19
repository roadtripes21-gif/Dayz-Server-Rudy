import { describe, it, expect } from 'vitest';
import { profileBytes, detectFormat, sha256Hex } from '../src/index';
import { enc, withBom } from './helpers';

describe('profileBytes (synthetic fixtures)', () => {
  it('detects BOM, CRLF and missing final newline', () => {
    const p = profileBytes(withBom('<a>\r\n  <b/>\r\n</a>'));
    expect(p.hasBom).toBe(true);
    expect(p.eol).toBe('crlf');
    expect(p.finalNewline).toBe(false);
    expect(p.encodingOk).toBe(true);
  });
  it('detects LF and a final newline', () => {
    const p = profileBytes(enc('{\n    "a": 1\n}\n'));
    expect(p.hasBom).toBe(false);
    expect(p.eol).toBe('lf');
    expect(p.finalNewline).toBe(true);
    expect(p.indent).toEqual({ style: 'spaces', unit: 4 });
  });
  it('flags mixed line endings as unsafe', () => {
    const p = profileBytes(enc('a\r\nb\nc\r\n'));
    expect(p.eol).toBe('mixed');
    expect(p.issues.map((i) => i.code)).toContain('mixed-eol');
  });
  it('flags a bare CR as mixed/unsafe', () => {
    const p = profileBytes(enc('a\rb\r'));
    expect(p.issues.map((i) => i.code)).toContain('mixed-eol');
  });
  it('reports no line endings for a single line', () => {
    expect(profileBytes(enc('x')).eol).toBe('none');
  });
  it('detects tabs and mixed indentation', () => {
    expect(profileBytes(enc('<a>\n\t<b/>\n</a>')).indent.style).toBe('tabs');
    expect(profileBytes(enc('<a>\n\t<b/>\n    <c/>\n</a>')).indent.style).toBe('mixed');
    expect(profileBytes(enc('a\nb')).indent.style).toBe('none');
  });
  it('detects 2-space indentation unit when both 2 and 4 occur', () => {
    expect(profileBytes(enc('<a>\n  <b>\n    <c/>\n  </b>\n</a>')).indent).toEqual({ style: 'spaces', unit: 2 });
  });
  it('flags invalid UTF-8 and UTF-16 as unsupported encodings', () => {
    const bad = profileBytes(new Uint8Array([0x3c, 0x61, 0x3e, 0xff, 0xfe, 0x00]));
    expect(bad.encodingOk).toBe(false);
    const utf16 = profileBytes(new Uint8Array([0xff, 0xfe, 0x3c, 0x00, 0x61, 0x00]));
    expect(utf16.encodingOk).toBe(false);
    expect(utf16.issues.map((i) => i.code)).toContain('unsupported-encoding');
  });
  it('sha256 matches a known vector', () => {
    expect(sha256Hex(enc('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('profile bytes count and hash are of the full original buffer including the BOM', () => {
    const buf = withBom('<a/>');
    const p = profileBytes(buf);
    expect(p.byteLength).toBe(buf.length);
    expect(p.sha256).toBe(sha256Hex(buf));
  });
});

describe('detectFormat is by content, not extension (GR-099)', () => {
  it('xml', () => expect(detectFormat(enc('<?xml version="1.0"?>\n<types/>'))).toBe('xml'));
  it('xml after a BOM and blank lines', () => expect(detectFormat(withBom('\r\n  <types/>'))).toBe('xml'));
  it('json object and array', () => {
    expect(detectFormat(enc('{ "a": 1 }'))).toBe('json');
    expect(detectFormat(enc('[1,2]'))).toBe('json');
  });
  it('pipe-delimited lines', () => {
    expect(detectFormat(enc('A.b|1 2 3|4 5 6|x,y\nA.c|1 2 3|4 5 6|x'))).toBe('pipe-lines');
  });
  it('binary content (NUL bytes) is hash-only', () => {
    expect(detectFormat(new Uint8Array([1, 0, 2, 0, 3]))).toBe('binary');
  });
  it('anything else is unknown', () => {
    expect(detectFormat(enc('class CfgPatches {};'))).toBe('unknown');
    expect(detectFormat(enc(''))).toBe('unknown');
  });
});
