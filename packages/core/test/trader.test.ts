// Trader JSON reader (step 8, S-05). Read only: nothing here edits a trader file. Synthetic files are labelled (GR-033);
// the real 17 files in server-copy/ are read in place.
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseTrader, parseJson, applyEdits, zoneDisplayName, isExchangeCategory } from '../src/index';
import { enc, dec, withBom, expectTiles } from './helpers';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const DIRS = ['server-copy/mods/DayZ-Expansion-Bundle/traders', 'reference/expansion-deerisle/config/ExpansionMod/Traders'];

/** SYNTHETIC trader file. */
const trader = (over: { version?: string; name?: string; cats?: string; items?: string } = {}) =>
  `{\n    "m_Version": ${over.version ?? '13'},\n    "DisplayName": ${over.name ?? '"#STR_DEMO"'},\n    "Categories": ${over.cats ?? '[\n        "Demo_Rifles",\n        "Demo_Parts:3"\n    ]'},\n    "Items": ${over.items ?? '{\n        "demo_key": 0,\n        "demo_oil": 2\n    }'}\n}`;

describe('parseTrader (synthetic files)', () => {
  it('reads the display name, categories with and without a :N suffix, and the offered items', () => {
    const d = parseTrader(enc(trader()));
    expect(d.ok).toBe(true);
    expect(d.displayName).toBe('#STR_DEMO');
    expect(d.categories.map((c) => [c.name, c.mode, c.locked ?? null])).toEqual([['Demo_Rifles', null, null], ['Demo_Parts', 3, null]]);
    expect(d.items.map((c) => [c.name, c.mode])).toEqual([['demo_key', 0], ['demo_oil', 2]]);
  });
  it('keeps the byte span of every entry, so the file is read without loss', () => {
    const buf = withBom(trader().replace(/\n/g, '\r\n'));
    const d = parseTrader(buf);
    expect(d.ok).toBe(true);
    expect(dec(buf.subarray(d.categories[1]!.span.start, d.categories[1]!.span.end))).toBe('"Demo_Parts:3"');
    expect(dec(buf.subarray(d.items[1]!.span.start, d.items[1]!.span.end))).toBe('2');
    expect(d.profile.hasBom).toBe(true);
    expect(d.profile.eol).toBe('crlf');
    expect(applyEdits(buf, [])).toEqual(buf);
    expect(expectTiles(buf, parseJson(buf).tokens)).toBeNull();
  });
  it('accepts an empty Categories list and an empty Items map', () => {
    const d = parseTrader(enc(trader({ cats: '[]', items: '{}' })));
    expect(d.ok).toBe(true);
    expect(d.categories).toEqual([]);
    expect(d.items).toEqual([]);
  });
  it.each(['12', '14', '13.0'])('is read-only for m_Version %s', (version) => {
    const d = parseTrader(enc(trader({ version })));
    expect(d.ok).toBe(false);
    expect(d.issues.map((i) => i.message).join(' ')).toMatch(/verified version 13/);
    expect(d.categories).toEqual([]);
  });
  it('is read-only when a key appears twice, and when the file is not JSON', () => {
    expect(parseTrader(enc(trader().replace('"DisplayName"', '"m_Version": 13,\n    "DisplayName"'))).issues.map((i) => i.code)).toContain('duplicate-key');
    expect(parseTrader(enc(trader({ items: '{"a": 1, "a": 2}' }))).ok).toBe(false);
    expect(parseTrader(enc('{"m_Version": 13,')).ok).toBe(false);
  });
  it.each([
    ['"A:4"'], ['"A:x"'], ['"A:"'], ['":3"'], ['"A:1:2"'], ['"A:01"'], ['""'], ['7'],
  ])('locks only the odd category entry %s, with a reason, and keeps the rest', (bad) => {
    const d = parseTrader(enc(trader({ cats: `["Good", ${bad}]` })));
    expect(d.ok).toBe(true);
    expect(d.categories[0]!.locked).toBeUndefined();
    expect(d.categories[1]!.locked).toBeTruthy();
    expect(d.categories[1]!.mode).toBeNull();
  });
  it.each(['4', '-1', '1.5', '"1"', 'true'])('locks only the item whose value is %s', (v) => {
    const d = parseTrader(enc(trader({ items: `{"good": 1, "bad": ${v}}` })));
    expect(d.ok).toBe(true);
    expect(d.items.map((i) => !!i.locked)).toEqual([false, true]);
  });
  it.each([
    ['no DisplayName', trader().replace('"DisplayName": "#STR_DEMO",\n    ', '')],
    ['DisplayName not text', trader({ name: '5' })],
    ['Categories not a list', trader({ cats: '{}' })],
    ['Items not a map', trader({ items: '[]' })],
    ['not an object', '[1]'],
  ])('is read-only for an odd structure: %s', (_n, text) => {
    const d = parseTrader(enc(text));
    expect(d.ok).toBe(false);
    expect(d.issues.length).toBeGreaterThan(0);
  });
});

describe('zoneDisplayName', () => {
  it('reads m_DisplayName, or null when there is none', () => {
    expect(zoneDisplayName(enc('{"m_DisplayName": "Demo Zone"}'))).toBe('Demo Zone');
    expect(zoneDisplayName(enc('{"x": 1}'))).toBeNull();
    expect(zoneDisplayName(enc('nonsense'))).toBeNull();
  });
});

describe('isExchangeCategory', () => {
  it('is true only when the market file says "IsExchange": 1 (the documented currency mark)', () => {
    expect(isExchangeCategory(enc('{"IsExchange": 1, "Items": []}'))).toBe(true);
    for (const t of ['{"IsExchange": 0}', '{"Items": []}', '{"IsExchange": "1"}', 'nonsense']) expect(isExchangeCategory(enc(t)), t).toBe(false);
  });
});

describe.skipIf(!DIRS.every((d) => existsSync(root + d)))('parseTrader on the real files', () => {
  it.each(DIRS)('reads all 17 files in %s, every entry understood and byte-identical', (dir) => {
    const files = readdirSync(root + dir).filter((f) => f.endsWith('.json'));
    expect(files).toHaveLength(17);
    for (const f of files) {
      const buf = new Uint8Array(readFileSync(`${root}${dir}/${f}`));
      const d = parseTrader(buf);
      expect(d.issues, f).toEqual([]);
      expect([...d.categories, ...d.items].filter((e) => e.locked), f).toEqual([]);
      const truth = JSON.parse(dec(buf).replace(/^﻿/, '')) as { DisplayName: string; Categories: string[]; Items: Record<string, number> };
      expect(d.displayName).toBe(truth.DisplayName);
      expect(d.categories.map((c) => c.raw)).toEqual(truth.Categories);
      expect(d.items.map((i) => [i.name, i.mode])).toEqual(Object.entries(truth.Items));
      expect(applyEdits(buf, [])).toEqual(buf);
      expect(expectTiles(buf, parseJson(buf).tokens)).toBeNull();
    }
  });
});
