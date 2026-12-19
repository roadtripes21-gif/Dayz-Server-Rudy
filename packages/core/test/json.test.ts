import { describe, it, expect } from 'vitest';
import { parseJson, jsonNodeToValue, tokenizeLines } from '../src/index';
import { enc, withBom, expectTiles, dec } from './helpers';

const sample =
  '{\n    "m_Version": 12,\n    "Name": "caf\\u00e9 \\"q\\"",\n    "Pct": -1.0,\n    "Init": 75.0,\n' +
  '    "Pos": [\n        10511.400390625,\n        1.9471060037612916,\n        1e3\n    ],\n    "Empty": {},\n    "Items": [\n        { "ClassName": "fal", "Max": 10030, "Tags": [], "Ok": true, "N": null }\n    ]\n}';

describe('parseJson (synthetic fixtures)', () => {
  it('tiles the buffer exactly and agrees with JSON.parse (oracle)', () => {
    const buf = enc(sample);
    const r = parseJson(buf);
    expect(r.ok).toBe(true);
    expect(expectTiles(buf, r.tokens)).toBeNull();
    expect(jsonNodeToValue(buf, r.root!)).toEqual(JSON.parse(sample));
  });
  it('keeps number lexemes exactly as written (no -1.0 -> -1, no float rewriting)', () => {
    const buf = enc(sample);
    const r = parseJson(buf);
    const get = (key: string) => r.root!.members!.find((m) => m.key === key)!.value;
    expect(dec(buf.subarray(get('Pct').start, get('Pct').end))).toBe('-1.0');
    expect(dec(buf.subarray(get('Init').start, get('Init').end))).toBe('75.0');
    const pos = get('Pos');
    expect(pos.items!.map((n) => dec(buf.subarray(n.start, n.end)))).toEqual(['10511.400390625', '1.9471060037612916', '1e3']);
  });
  it('handles a BOM, CRLF and a missing final newline', () => {
    const text = '{\r\n    "a": 1\r\n}';
    const buf = withBom(text);
    const r = parseJson(buf);
    expect(r.ok).toBe(true);
    expect(expectTiles(buf, r.tokens)).toBeNull();
    expect(jsonNodeToValue(buf, r.root!)).toEqual({ a: 1 });
  });
  it('flags duplicate keys (the file would be unsafe)', () => {
    const r = parseJson(enc('{ "a": 1, "a": 2 }'));
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => i.code)).toContain('duplicate-key');
  });
  it('flags comments, trailing commas and other non-JSON syntax', () => {
    expect(parseJson(enc('{ "a": 1 // c\n}')).ok).toBe(false);
    expect(parseJson(enc('{ "a": 1, }')).ok).toBe(false);
    expect(parseJson(enc('[1,]')).ok).toBe(false);
    expect(parseJson(enc("{ 'a': 1 }")).ok).toBe(false);
    expect(parseJson(enc('{ "a": 01 }')).ok).toBe(false);
    expect(parseJson(enc('{ "a": 1 } extra')).ok).toBe(false);
    expect(parseJson(enc('')).ok).toBe(false);
  });
  it('flags mixed line endings and invalid UTF-8', () => {
    expect(parseJson(enc('{\r\n"a":1\n}')).ok).toBe(false);
    expect(parseJson(new Uint8Array([0x7b, 0x22, 0x61, 0x22, 0x3a, 0xff, 0x7d])).ok).toBe(false);
  });
  it('records member key spans and value spans for patching', () => {
    const buf = enc('{"MinPriceThreshold": 6020, "x": [1, 2]}');
    const r = parseJson(buf);
    const m = r.root!.members![0]!;
    expect(dec(buf.subarray(m.keyStart, m.keyEnd))).toBe('"MinPriceThreshold"');
    expect(dec(buf.subarray(m.value.start, m.value.end))).toBe('6020');
  });
});

describe('tokenizeLines (pipe-delimited map files, synthetic fixtures)', () => {
  it('tiles, preserving each line ending', () => {
    const buf = enc('A.b|1 2 3|4 5 6|x,y\r\nA.c|7 8 9|1 2 3|z');
    const r = tokenizeLines(buf);
    expect(r.ok).toBe(true);
    expect(expectTiles(buf, r.tokens)).toBeNull();
    expect(r.lines).toHaveLength(2);
    expect(dec(buf.subarray(r.lines[0]!.start, r.lines[0]!.end))).toBe('A.b|1 2 3|4 5 6|x,y');
  });
  it('rejects mixed line endings', () => {
    expect(tokenizeLines(enc('a|1\r\nb|2\nc|3')).ok).toBe(false);
  });
});
