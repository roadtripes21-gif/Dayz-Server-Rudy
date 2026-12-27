// Studio's own price for something the owner does not sell yet: his top price for the closest thing he does sell, times what is different in the one or two numbers that say what such a thing is worth.
// Exact arithmetic, always rounded up. It never sees what another server asks for anything.
import { ceilDiv, parseDecimalRational } from '../exact';
import { MAX_PRICE } from '../market';
import type { Measure, Traits } from '../sorting/traits';

/** One number both have, from one and the same source. */
export interface Compared { measure: Measure; mine: number; theirs: number }

/** For a gun both count: together they are the damage in a minute. For anything else only the first one that both have. */
const GUN: readonly Measure[] = ['damage', 'rate'];
const OTHER: readonly Measure[] = ['damage', 'capacity', 'bullet', 'cargo', 'zoom', 'energy', 'water'];

/** The numbers that count for this kind of thing. Nought says nothing about a price, and neither does a number that only one of them has. */
export function worthOf(mine: Traits, theirs: Traits): Compared[] {
  const both = (measure: Measure): Compared[] => {
    for (const from of ['list', 'mods'] as const) { const a = mine.numbers[from][measure], b = theirs.numbers[from][measure]; if (a !== undefined && b !== undefined && plain(a) && plain(b)) return [{ measure, mine: a, theirs: b }]; }
    return [];
  };
  return mine.gun && theirs.gun ? GUN.flatMap(both) : mine.gun || theirs.gun ? [] : OTHER.flatMap(both).slice(0, 1);
}
const plain = (n: number): boolean => n > 0 && /^\d+(\.\d+)?$/.test(String(n));

/** `top` times each of my numbers over theirs, rounded up. Null: more than a price can be. */
export function priceFrom(top: number, compared: readonly Compared[]): number | null {
  let num = BigInt(top), den = 1n;
  for (const c of compared) { const a = parseDecimalRational(String(c.mine)), b = parseDecimalRational(String(c.theirs)); num *= a.num * b.den; den *= a.den * b.num; }
  const price = ceilDiv(num, den); return price > BigInt(MAX_PRICE) ? null : Number(price);
}

/** Is one of the two more than three times the other? */
export const farApart = (a: number, b: number): boolean => Math.max(a, b) > 3 * Math.min(a, b);
/** The middle one of the numbers, or halfway between the two in the middle. Null for none. */
export function typical(all: readonly number[]): number | null { if (!all.length) return null; const s = [...all].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; }
