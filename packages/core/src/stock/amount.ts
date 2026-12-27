// From the amount of a vanilla item to the amount for each item of a family: the owner's percentage for the mod, and the colours that share one amount.
import { ceilDiv } from '../exact';

/** No amount goes above this (R-039). */
export const AMOUNT_MAX = 999;
export interface Each { /** The percentage of the vanilla amount, before it is shared and rounded: 7.5 */ of: number; /** By how many it is shared: 1 when it is not. */ among: number; /** For each of them, rounded up. */ each: number }

/** Always rounded up, so an amount never becomes 0 by sharing or by a small percentage. Worked out in whole numbers: 15 shared by 3 is 5 and never 6. */
export function amountFor(stock: number, percent: number, among: number): Each {
  const each = ceilDiv(BigInt(stock) * BigInt(percent), 100n * BigInt(among));
  return { of: (stock * percent) / 100, among, each: Math.min(AMOUNT_MAX, Number(each)) };
}

/** What a mod would add to one category of the map when it got all of the vanilla amounts. */
export interface Adds { category: string; adds: number; /** What the map's own items of that category are together. */ own: number }
export interface Start { percent: number; /** The category that is why, when it is not 100. */ because: Adds | null }
/** Where the box starts for a mod that would make a category grow by more than half. */
export const START_SHARE = 25;
/**
 * The percentage a mod starts at. No mod is named here (D-016): what counts is how much it would add to what the map has by itself. The owner changes it as he likes.
 * A category the map itself has nothing in cannot grow by half of anything, so it does not count.
 */
export function startPercent(adds: readonly Adds[]): Start {
  const most = adds.filter((a) => a.own > 0 && a.adds * 2 > a.own).sort((a, b) => b.adds / b.own - a.adds / a.own)[0];
  return most ? { percent: START_SHARE, because: most } : { percent: 100, because: null };
}
