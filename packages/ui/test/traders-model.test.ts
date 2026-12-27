// Pure logic of the Traders screen (S-05, step 8). SYNTHETIC data throughout (GR-033).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { params } from '../../core/test/property-helpers';
import {
  adjustPrice, bulkAdjust, parsePrice, parseCoordinate, parseSellPercent, parsePercentOfPrice, MAX_PRICE, categoryName, traderFileOf,
  isWorldZone, zoneOf, modeText, priceJob, zoneJob, positionJob, globalSellJob,
} from '../src/traders/model';
import { MAX_PRICE as CORE_MAX } from '../../core/src/market';
import { marketItem, zoneRow } from './traders-fixtures';

describe('adjustPrice: exact integer arithmetic, rounded up', () => {
  it('1.2 x 5 gives 6, not 7', () => {
    expect(adjustPrice(5, 120)).toBe(6);
    expect(Math.ceil(5 * 1.2000000000000002)).toBe(7); // what floating point drift would have given
  });
  it.each([[100, 110, 110], [10, 101, 11], [3, 50, 2], [1, 1, 1], [0, 500, 0], [500, 0, 0], [7, 100, 7], [1000000000, 200, 2000000000]])(
    '%i at %i%% is %i', (p, pct, out) => expect(adjustPrice(p, pct)).toBe(out));
  it('never goes below 0 and refuses a negative or fractional input', () => {
    for (let p = 0; p < 300; p++) for (const pct of [0, 1, 33, 99, 100, 101, 999]) {
      const r = adjustPrice(p, pct);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(BigInt(r) * 100n >= BigInt(p) * BigInt(pct)).toBe(true);
      expect(BigInt(r - 1) * 100n < BigInt(p) * BigInt(pct)).toBe(true);
    }
    expect(() => adjustPrice(-1, 100)).toThrow();
    expect(() => adjustPrice(1.5, 100)).toThrow();
  });
});

describe('bulkAdjust', () => {
  const items = [
    marketItem('demo_fixed', 5, 5), marketItem('demo_range', 10, 20), marketItem('demo_locked', 5, 5, { locked: 'duplicate-classname' }),
    marketItem('demo_zero', 0, 0), marketItem('demo_huge', MAX_PRICE, MAX_PRICE), marketItem('demo_open', 8, 8),
    marketItem('demo_nomin', null, 4, { locked: 'missing-price-field' }),
    marketItem('demo_note', 1, 1, { exchange: true }),
  ];
  const r = bulkAdjust(items, 120, new Set(['demo_open']));
  it('changes every changeable item from the middle of Min and Max, rounded up (owner decision, 12 Dec 2026)', () => {
    expect(r.changes).toEqual([
      { className: 'demo_fixed', min: 5, max: 5, base: 5, to: 6 },
      { className: 'demo_range', min: 10, max: 20, base: 15, to: 18 },
    ]);
  });
  it('lists every item it cannot change, each with a reason', () => {
    expect(Object.fromEntries(r.cannot.map((c) => [c.className, c.reason]))).toEqual({
      demo_locked: expect.stringMatching(/more than once/),
      demo_nomin: expect.stringMatching(/price field/),
      demo_huge: expect.stringMatching(/above/),
      demo_open: expect.stringMatching(/already has an open proposal/),
      demo_note: expect.stringMatching(/currency/),
    });
    expect(r.unchanged).toEqual(['demo_zero']);
  });
  it('at 100% nothing changes', () => expect(bulkAdjust(items, 100, new Set()).changes).toEqual([]));
  const one = (min: number, max: number, pct: number) => bulkAdjust([marketItem('demo_x', min, max)], pct, new Set()).changes[0];
  it('Min 100 and Max 200 at 110%: base 150, new price 165', () => expect(one(100, 200, 110)).toMatchObject({ base: 150, to: 165 }));
  it('30 to 50 (the ammo_22 numbers) at 110% gives 44', () => expect(one(30, 50, 110)).toMatchObject({ base: 40, to: 44 }));
  it('an odd sum rounds the base up: Min 1, Max 2 has base 2', () => expect(one(1, 2, 110)).toMatchObject({ base: 2, to: 3 }));
  it('one price of 5 at 120% is 6, not 7 (1.2 x 5)', () => expect(one(5, 5, 120)).toMatchObject({ base: 5, to: 6 }));
  it('a range whose new price equals one end is still a change (both become that price)', () =>
    expect(one(10, 20, 133)).toMatchObject({ base: 15, to: 20 }));
  it('the limit is on the result: a range with a huge middle is listed, not cut off', () => {
    const res = bulkAdjust([marketItem('demo_x', 2000000000, MAX_PRICE)], 110, new Set());
    expect(res.changes).toEqual([]);
    expect(res.cannot[0]!.reason).toMatch(/above 2,147,483,647/);
  });
  it('property: base and new price are never below the exact value, and are the smallest whole numbers that are not', () => {
    const price = fc.integer({ min: 0, max: MAX_PRICE });
    fc.assert(fc.property(price, price, fc.integer({ min: 0, max: 99999 }).filter((p) => p !== 100), (a, b, pct) => {
      const res = bulkAdjust([marketItem('demo_x', a, b)], pct, new Set());
      const base = (BigInt(a) + BigInt(b) + 1n) / 2n;
      const want = (base * BigInt(pct) + 99n) / 100n;
      expect(base * 2n >= BigInt(a) + BigInt(b) && (base - 1n) * 2n < BigInt(a) + BigInt(b)).toBe(true);
      expect(want * 100n >= base * BigInt(pct) && (want - 1n) * 100n < base * BigInt(pct)).toBe(true);
      expect(want * 200n >= (BigInt(a) + BigInt(b)) * BigInt(pct)).toBe(true); // never below the exact value
      if (want > BigInt(MAX_PRICE)) expect(res.cannot).toHaveLength(1);
      else if (want === BigInt(a) && want === BigInt(b)) expect(res.unchanged).toEqual(['demo_x']);
      else expect(res.changes).toEqual([{ className: 'demo_x', min: a, max: b, base: Number(base), to: Number(want) }]);
    }), params());
  });
});

describe('number boxes', () => {
  it('prices: whole numbers 0 to MAX_PRICE only, the same limit as the core patcher', () => {
    expect(MAX_PRICE).toBe(CORE_MAX);
    expect(parsePrice('0')).toBe(0);
    expect(parsePrice(' 2147483647 ')).toBe(2147483647);
    for (const bad of ['', '-1', '1.5', '1e3', '2147483648', '99999999999999999999', 'x', '0x10']) expect(parsePrice(bad), bad).toBeNull();
  });
  it('coordinates take decimals and a sign, never an exponent; percentages never go below 0', () => {
    expect(parseCoordinate('-12.5')).toBe(-12.5);
    expect(parseCoordinate('10511.400390625')).toBe(10511.400390625);
    for (const bad of ['', '1e3', '.5', '5.', '1,5', 'Infinity', '9'.repeat(400)]) expect(parseCoordinate(bad), bad).toBeNull();
    expect(parseSellPercent('65.5')).toBe(65.5);
    expect(parseSellPercent('-1')).toBeNull();
    expect(parsePercentOfPrice('120')).toBe(120);
    for (const bad of ['', '-5', '10.5', '100000']) expect(parsePercentOfPrice(bad), bad).toBeNull();
  });
});

describe('what each edit would send', () => {
  it('a price is sent when it differs from Min or from Max, and sets one number', () => {
    const it0 = marketItem('demo_range', 10, 20);
    expect(priceJob(it0, undefined)).toBeNull();
    expect(priceJob(it0, '')).toBeNull();
    expect(priceJob(it0, '20')).toEqual({ valid: true, request: { kind: 'market-price', className: 'demo_range', price: 20 } });
    expect(priceJob(marketItem('a', 7, 7), '7')).toBeNull();
    expect(priceJob(it0, 'abc')!.valid).toBe(false);
  });
  it('global sell: only a different value', () => {
    expect(globalSellJob(75, '75.0')).toBeNull();
    expect(globalSellJob(75, '65')).toEqual({ valid: true, request: { kind: 'market-global-sell', value: 65 } });
    expect(globalSellJob(75, '')!.valid).toBe(false);
  });
  it('a zone sends only what changed; a radius below 0 is refused', () => {
    const z = zoneRow();
    expect(zoneJob(z, ['100', '2', '300', '150'])).toBeNull();
    expect(zoneJob(z, ['100', '2', '300', '200'])).toEqual({ valid: true, request: { kind: 'zone', file: z.path, radius: 200 } });
    expect(zoneJob(z, ['101', '2', '300', '150'])).toEqual({ valid: true, request: { kind: 'zone', file: z.path, position: [101, 2, 300], was: { position: [100, 2, 300] } } });
    expect(zoneJob(z, ['100', '2', '300', '-1'])!.valid).toBe(false);
    expect(zoneJob(z, ['', '2', '300', '150'])!.valid).toBe(false);
  });
  it('a trader position sends all three numbers for its line', () => {
    expect(positionJob('m.map', { index: 3, name: 'X.Y', position: [1, 2, 3], locked: null }, ['1', '2', '3'])).toBeNull();
    expect(positionJob('m.map', { index: 3, name: 'X.Y', position: [1, 2, 3], locked: null }, ['1', '2', '4'])).toEqual({
      valid: true, request: { kind: 'trader-position', file: 'm.map', index: 3, position: [1, 2, 4], was: { name: 'X.Y', position: [1, 2, 3] } },
    });
  });
});

describe('names and places, all read from the files', () => {
  it('category and trader file names', () => {
    expect(categoryName('a/b/Market/Demo_Rifles.json')).toBe('Demo_Rifles');
    expect(traderFileOf('ExpansionTraderMirek.Weapons')).toBe('Weapons');
    expect(traderFileOf('NoDot')).toBeNull();
  });
  it('the World zone is the default-buy zone, not a trading place', () => {
    expect(isWorldZone('x/traderzones/World.json')).toBe(true);
    expect(isWorldZone('x/traderzones/Harbour.json')).toBe(false);
  });
  it('a position belongs to the smallest zone sphere that holds it (height counts), never to World', () => {
    const big = zoneRow({ path: 'z/Big.json', position: [0, 0, 0], radius: 100 });
    const small = zoneRow({ path: 'z/Small.json', position: [10, 0, 0], radius: 20 });
    const world = zoneRow({ path: 'z/World.json', position: [0, 0, 0], radius: 15000 });
    expect(zoneOf([10, 0, 0], [world, big, small])).toBe(small);
    expect(zoneOf([50, 0, 0], [world, big, small])).toBe(big);
    expect(zoneOf([10, 300, 0], [world, big, small])).toBeNull();
  });
  it('explains the :N number in plain words', () => {
    expect(modeText(0)).toMatch(/buy from the trader, not sell/i);
    expect(modeText(1)).toBe('Players can buy and sell');
    expect(modeText(2)).toMatch(/only sell to the trader/i);
    expect(modeText(3)).toMatch(/not shown/i);
    expect(modeText(null)).toMatch(/no number/i);
  });
});
