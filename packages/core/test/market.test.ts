import { describe, it, expect } from 'vitest';
import {
  parseMarketCategory, planFixedPrice, parseMarketSettings, planGlobalSellPercent, planItemSellPercent,
  parseTraderZone, planZoneEdits, applyEdits, verifyEdits, parseJson, jsonNodeToValue,
} from '../src/index';
import { enc, dec } from './helpers';

// SYNTHETIC fixtures modelled on the Expansion layout (LF, 4-space indent, no final newline, float-style numbers).
const item = (cls: string, max: number, min: number, variants: string[] = [], sell = '-1.0') =>
  `        {\n            "ClassName": "${cls}",\n            "MaxPriceThreshold": ${max},\n            "MinPriceThreshold": ${min},\n` +
  `            "SellPricePercent": ${sell},\n            "MaxStockThreshold": 100,\n            "MinStockThreshold": 1,\n` +
  `            "QuantityPercent": -1,\n            "SpawnAttachments": [],\n            "Variants": [${variants.map((v) => `"${v}"`).join(', ')}]\n        }`;
const category = (...items: string[]) =>
  enc(`{\n    "m_Version": 12,\n    "DisplayName": "#STR_X",\n    "Icon": "Deliver",\n    "Color": "FBFCFEFF",\n    "IsExchange": 0,\n    "InitStockPercent": 75.0,\n    "Items": [\n${items.join(',\n')}\n    ]\n}`);
const valueOf = (buf: Uint8Array) => jsonNodeToValue(buf, parseJson(buf).root!);

describe('parseMarketCategory (synthetic)', () => {
  it('reads items case-insensitively keyed and exposes number spans', () => {
    const buf = category(item('fal', 10030, 6020), item('akm', 11190, 6715));
    const d = parseMarketCategory(buf);
    expect(d.ok).toBe(true);
    expect(d.items.map((i) => i.className)).toEqual(['fal', 'akm']);
    expect(dec(buf.subarray(d.items[0]!.max!.start, d.items[0]!.max!.end))).toBe('10030');
  });
  it('is read-only for an unverified m_Version or other shapes', () => {
    const v13 = enc(dec(category(item('fal', 2, 1))).replace('"m_Version": 12', '"m_Version": 13'));
    expect(parseMarketCategory(v13).ok).toBe(false);
    expect(parseMarketCategory(enc('{"m_Version": 12}')).ok).toBe(false);
    expect(parseMarketCategory(enc('[1,2]')).ok).toBe(false);
    expect(parseMarketCategory(enc('{"m_Version": 12, "Items": [1]}')).ok).toBe(false);
  });
  it('locks duplicate class names (per item) and items missing a price field', () => {
    const noMin = item('x', 5, 5).replace('            "MinPriceThreshold": 5,\n', '');
    const d = parseMarketCategory(category(item('dup', 1, 1), item('dup', 2, 2), noMin, item('fine', 9, 9)));
    expect(d.ok).toBe(true);
    expect(d.items.filter((i) => i.className === 'dup').every((i) => i.locked === 'duplicate-classname')).toBe(true);
    expect(d.items.find((i) => i.className === 'x')!.locked).toBe('missing-price-field');
    expect(d.items.find((i) => i.className === 'fine')!.locked).toBeUndefined();
  });
});

describe('planFixedPrice (synthetic)', () => {
  it('sets Min and Max to the same number and touches nothing else (bytes and float styles intact)', () => {
    const buf = category(item('fal', 10030, 6020), item('akm', 11190, 6715));
    const docs = [parseMarketCategory(buf)];
    const plan = planFixedPrice(docs, 'fal', 20000);
    expect(plan.errors).toEqual([]);
    expect(plan.edits).toHaveLength(1);
    const out = applyEdits(buf, plan.edits[0]!.edits);
    expect(verifyEdits(buf, out, plan.edits[0]!.edits)).toBeNull();
    const before = valueOf(buf) as any;
    const after = valueOf(out) as any;
    expect(after.Items[0].MaxPriceThreshold).toBe(20000);
    expect(after.Items[0].MinPriceThreshold).toBe(20000);
    after.Items[0].MaxPriceThreshold = before.Items[0].MaxPriceThreshold;
    after.Items[0].MinPriceThreshold = before.Items[0].MinPriceThreshold;
    expect(after).toEqual(before); // nothing else changed
    expect(dec(out)).toContain('"SellPricePercent": -1.0'); // float style kept
    expect(dec(out)).toContain('"InitStockPercent": 75.0');
    expect(dec(out).endsWith('}')).toBe(true); // still no final newline
  });
  it('finds the class name case-insensitively', () => {
    const docs = [parseMarketCategory(category(item('fal', 2, 1)))];
    expect(planFixedPrice(docs, 'FAL', 5).edits).toHaveLength(1);
  });
  it('reports the before and after, and nothing to do if already that price', () => {
    const docs = [parseMarketCategory(category(item('fal', 20000, 20000)))];
    const plan = planFixedPrice(docs, 'fal', 20000);
    expect(plan.edits).toEqual([]);
    expect(plan.item).toMatchObject({ before: { min: 20000, max: 20000 }, after: { min: 20000, max: 20000 }, status: 'unchanged' });
  });
  it('errors for unknown, ambiguous (two files) and locked items, and bad prices', () => {
    const a = parseMarketCategory(category(item('fal', 2, 1), item('dup', 1, 1), item('dup', 2, 2)));
    const b = parseMarketCategory(category(item('fal', 3, 2)));
    expect(planFixedPrice([a], 'zzz', 5).errors.length).toBeGreaterThan(0);
    expect(planFixedPrice([a, b], 'fal', 5).errors.join(' ')).toMatch(/more than one/i);
    expect(planFixedPrice([a], 'dup', 5).errors.join(' ')).toMatch(/locked/i);
    for (const bad of [-1, 1.5, NaN, 2 ** 40]) expect(planFixedPrice([a], 'fal', bad).errors.length).toBeGreaterThan(0);
  });
  it('counts variants that follow the base item and variants with their own entry', () => {
    const base = item('childbag_red', 40, 20, ['childbag_blue', 'childbag_green', 'childbag_pink']);
    const own = item('childbag_green', 50, 25);
    const docs = [parseMarketCategory(category(base, own))];
    const plan = planFixedPrice(docs, 'childbag_red', 30);
    expect(plan.variants).toEqual({
      following: 2, own: 1, followingNames: ['childbag_blue', 'childbag_pink'], ownNames: ['childbag_green'],
    });
    // only the base entry is written
    expect(plan.edits[0]!.edits).toHaveLength(2);
  });
  it('looks for a variant own entry in the other loaded category files too', () => {
    const a = parseMarketCategory(category(item('base', 10, 5, ['v1', 'v2'])));
    const b = parseMarketCategory(category(item('V1', 10, 5)));
    expect(planFixedPrice([a, b], 'base', 7).variants).toMatchObject({ following: 1, own: 1 });
  });
});

describe('MarketSettings global sell percentage (synthetic)', () => {
  const settings = enc('{\n    "m_Version": 17,\n    "MarketSystemEnabled": 1,\n    "SellPricePercent": 75.0,\n    "NetworkBatchSize": 100\n}');
  it('keeps the float style when changing 75.0 to 65', () => {
    const d = parseMarketSettings(settings);
    expect(d.ok).toBe(true);
    const plan = planGlobalSellPercent(d, 65);
    const out = applyEdits(settings, plan.edits);
    expect(verifyEdits(settings, out, plan.edits)).toBeNull();
    expect(dec(out)).toContain('"SellPricePercent": 65.0,');
    expect(dec(out)).toContain('"NetworkBatchSize": 100\n');
  });
  it('writes fractional values naturally and rejects bad values', () => {
    const d = parseMarketSettings(settings);
    expect(dec(applyEdits(settings, planGlobalSellPercent(d, 62.5).edits))).toContain('"SellPricePercent": 62.5,');
    for (const bad of [NaN, -5, Infinity]) expect(planGlobalSellPercent(d, bad).errors.length).toBeGreaterThan(0);
  });
  it('is read-only for another m_Version', () => {
    expect(parseMarketSettings(enc('{"m_Version": 18, "SellPricePercent": 75.0}')).ok).toBe(false);
  });
});

describe('item SellPricePercent precision validation (R-037)', () => {
  const buf = category(item('fal', 10, 5, [], '-1.0'));
  it('needs confirmation, and shows the game value, when the value is not exactly representable', () => {
    const docs = [parseMarketCategory(buf)];
    const plan = planItemSellPercent(docs, 'fal', 0.65);
    expect(plan.requiresConfirmation).toBe(true);
    expect(plan.gameValue).toBe(0.6484375);
    const ok = planItemSellPercent(docs, 'fal', 65);
    expect(ok.requiresConfirmation).toBe(false);
    expect(dec(applyEdits(buf, ok.edits[0]!.edits))).toContain('"SellPricePercent": 65.0,');
  });
});

describe('trader zones (synthetic)', () => {
  const zone = enc('{\n    "m_Version": 6,\n    "m_DisplayName": "Boat trader",\n    "Position": [\n        10511.400390625,\n        1.9471060037612916,\n        5723.33984375\n    ],\n    "Radius": 150.0,\n    "BuyPricePercent": 100.0,\n    "SellPricePercent": -1.0,\n    "Stock": {\n        "a": 0\n    }\n}');
  it('edits only the position, radius, and buy percentage numbers asked for', () => {
    const d = parseTraderZone(zone);
    expect(d.ok).toBe(true);
    const plan = planZoneEdits(d, { position: [1, 2, 3.5], radius: 200 });
    const out = applyEdits(zone, plan.edits);
    expect(verifyEdits(zone, out, plan.edits)).toBeNull();
    const v = valueOf(out) as any;
    expect(v.Position).toEqual([1, 2, 3.5]);
    expect(v.Radius).toBe(200);
    expect(v.BuyPricePercent).toBe(100);
    expect(dec(out)).toContain('"Radius": 200.0,');
    expect(dec(out)).toContain('"SellPricePercent": -1.0,');
    expect(v.Stock).toEqual({ a: 0 });
  });
  it('is read-only for an unverified m_Version', () => {
    expect(parseTraderZone(enc(dec(zone).replace('"m_Version": 6', '"m_Version": 7'))).ok).toBe(false);
  });
});
