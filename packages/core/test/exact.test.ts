import { describe, it, expect } from 'vitest';
import { ceilDiv, ceilPercent, proposeMin, toBfloat16, itemSellPercentCheck, parseDecimalRational } from '../src/index';

describe('exact arithmetic (no floating point)', () => {
  it('ceilDiv rounds up for positive operands', () => {
    expect(ceilDiv(7n, 2n)).toBe(4n);
    expect(ceilDiv(6n, 2n)).toBe(3n);
    expect(ceilDiv(0n, 5n)).toBe(0n);
  });
  it('parses decimals exactly', () => {
    expect(parseDecimalRational('1.2')).toEqual({ num: 12n, den: 10n });
    expect(parseDecimalRational('120')).toEqual({ num: 120n, den: 1n });
    expect(() => parseDecimalRational('1e2')).toThrow();
    expect(() => parseDecimalRational('-3')).toThrow();
    expect(() => parseDecimalRational('abc')).toThrow();
  });
  it('ceilPercent: 1.2 x 5 is 6 (a float implementation gives 7)', () => {
    expect(ceilPercent(5, '120')).toBe(6);
    expect(ceilPercent(5, '100')).toBe(5);
    expect(ceilPercent(36, '115')).toBe(42); // 41.4 rounds up
    expect(ceilPercent(3, '33.4')).toBe(2); // 1.002 rounds up
    expect(ceilPercent(10, '110')).toBe(11);
    expect(ceilPercent(7, '120')).toBe(9); // 8.4 -> 9
  });
  it('ceilPercent keeps nominal 0 at 0 (it is never skipped, only kept at 0)', () => {
    expect(ceilPercent(0, '150')).toBe(0);
  });
});

describe('proposeMin (owner rules, 8 Dec 2026)', () => {
  it('raising nominal from 0 proposes 60% of the new nominal, rounded up', () => {
    expect(proposeMin(0, 0, 10)).toEqual({ min: 6, rule: 'raise-from-zero-60pct' });
    expect(proposeMin(0, 0, 3)).toEqual({ min: 2, rule: 'raise-from-zero-60pct' }); // 1.8 -> 2
    expect(proposeMin(0, 0, 1)).toEqual({ min: 1, rule: 'raise-from-zero-60pct' }); // 0.6 -> 1
  });
  it('otherwise keeps the existing min-to-nominal ratio, rounded up', () => {
    expect(proposeMin(15, 10, 30)).toEqual({ min: 20, rule: 'keep-ratio' });
    expect(proposeMin(15, 10, 20)).toEqual({ min: 14, rule: 'keep-ratio' }); // 13.33 -> 14
    expect(proposeMin(10, 6, 7)).toEqual({ min: 5, rule: 'keep-ratio' }); // 4.2 -> 5
    expect(proposeMin(10, 0, 50)).toEqual({ min: 0, rule: 'keep-ratio' });
  });
  it('never goes above the new nominal (min greater than nominal in the source is clipped)', () => {
    expect(proposeMin(5, 9, 10)).toEqual({ min: 10, rule: 'keep-ratio-clipped' }); // 18 -> 10
    expect(proposeMin(10, 10, 4)).toEqual({ min: 4, rule: 'keep-ratio' });
  });
  it('new nominal 0 gives min 0', () => {
    expect(proposeMin(15, 10, 0)).toEqual({ min: 0, rule: 'zero' });
    expect(proposeMin(0, 0, 0)).toEqual({ min: 0, rule: 'zero' });
  });
  it('is stable for the same-nominal case', () => {
    expect(proposeMin(15, 10, 15).min).toBe(10);
  });
});

describe('bfloat16 (item SellPricePercent precision rule R-037)', () => {
  it('represents small integers and -1.0 and 75.0 exactly', () => {
    for (const v of [-1, 75, 65, 100, 0, 50, 25.5]) expect(itemSellPercentCheck(v).exact).toBe(true);
  });
  it('flags values that lose precision and reports what the game will use', () => {
    const c = itemSellPercentCheck(0.65);
    expect(c.exact).toBe(false);
    expect(c.gameValue).toBe(0.6484375);
    expect(itemSellPercentCheck(66.6).exact).toBe(false);
    expect(itemSellPercentCheck(257).exact).toBe(false); // 9 significant bits; bfloat16 keeps 8
    expect(itemSellPercentCheck(101).exact).toBe(true); // 7 significant bits
  });
  it('rounds to nearest even on ties', () => {
    // 257 = 0b100000001 needs 9 bits; the tie between 256 and 258 resolves to even mantissa: 256
    expect(toBfloat16(257)).toBe(256);
    expect(toBfloat16(259)).toBe(260);
  });
  it('rejects non-finite values', () => {
    expect(() => itemSellPercentCheck(NaN)).toThrow();
    expect(() => itemSellPercentCheck(Infinity)).toThrow();
  });
});
