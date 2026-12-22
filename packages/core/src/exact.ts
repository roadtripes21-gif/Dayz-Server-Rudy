/** Exact (non floating point) arithmetic for economy values, plus the bfloat16 precision check. */

/** Ceiling division for non-negative a and positive b. */
export function ceilDiv(a: bigint, b: bigint): bigint {
  if (b <= 0n || a < 0n) throw new RangeError('ceilDiv needs a >= 0 and b > 0');
  return (a + b - 1n) / b;
}

/** Parse a plain non-negative decimal such as "120" or "33.4" into an exact fraction (no exponents). */
export function parseDecimalRational(s: string): { num: bigint; den: bigint } {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s.trim());
  if (!m) throw new RangeError(`Not a plain non-negative decimal: "${s}"`);
  const frac = m[2] ?? '';
  return { num: BigInt(m[1]! + frac), den: 10n ** BigInt(frac.length) };
}

/** ceil(nominal x percent / 100) computed exactly. Nominal 0 stays 0. */
export function ceilPercent(nominal: number, percent: string | number): number {
  if (!Number.isSafeInteger(nominal) || nominal < 0) throw new RangeError('nominal must be a whole number >= 0');
  const { num, den } = parseDecimalRational(String(percent));
  return Number(ceilDiv(BigInt(nominal) * num, 100n * den));
}

/** Is nominal x percent / 100 a whole number, so that ceilPercent rounded nothing? */
export function isWholePercent(nominal: number, percent: string | number): boolean {
  const { num, den } = parseDecimalRational(String(percent));
  return (BigInt(nominal) * num) % (100n * den) === 0n;
}

export type MinRule = 'zero' | 'raise-from-zero-60pct' | 'keep-ratio' | 'keep-ratio-clipped';

/**
 * Owner rules (8 Dec 2026) for the new min when nominal changes:
 * - new nominal 0 -> min 0;
 * - raising nominal from 0 -> 60% of the new nominal, rounded up;
 * - otherwise keep the existing min-to-nominal ratio, rounded up, never above the new nominal.
 */
export function proposeMin(oldNominal: number, oldMin: number, newNominal: number): { min: number; rule: MinRule } {
  for (const v of [oldNominal, oldMin, newNominal]) {
    if (!Number.isSafeInteger(v) || v < 0) throw new RangeError('values must be whole numbers >= 0');
  }
  if (newNominal === 0) return { min: 0, rule: 'zero' };
  if (oldNominal === 0) return { min: Number(ceilDiv(6n * BigInt(newNominal), 10n)), rule: 'raise-from-zero-60pct' };
  const m = ceilDiv(BigInt(oldMin) * BigInt(newNominal), BigInt(oldNominal));
  if (m > BigInt(newNominal)) return { min: newNominal, rule: 'keep-ratio-clipped' };
  return { min: Number(m), rule: 'keep-ratio' };
}

const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);

/** Round to the nearest bfloat16 value (8 significant bits), ties to even. */
export function toBfloat16(x: number): number {
  f32[0] = x;
  const b = u32[0]!;
  if (((b >>> 23) & 0xff) === 0xff) return f32[0]!; // NaN or Infinity
  u32[0] = ((b + 0x7fff + ((b >>> 16) & 1)) >>> 0) & 0xffff0000;
  return f32[0]!;
}

/**
 * An item's own SellPricePercent is encoded as bfloat16 by Expansion (per its documentation), so only about
 * two to three decimal digits survive. `exact` says whether the value is kept as written; `gameValue` is what the game will use.
 */
export function itemSellPercentCheck(value: number): { exact: boolean; gameValue: number } {
  if (!Number.isFinite(value)) throw new RangeError('value must be a finite number');
  const gameValue = toBfloat16(value);
  return { exact: gameValue === value, gameValue };
}
