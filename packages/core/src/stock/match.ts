// Which vanilla item's amount counts for an item of a mod. The sorting finds the closest items; here is what their amounts say.
import type { Sureness } from '../sorting';

export interface Near { name: string; stock: number }
export interface StockMatch {
  /** The item whose amount is used, and that amount: its 100%, whatever percentage its category is at. */ to: string; stock: number;
  /** `middle`: none of them is really close, or the closest has no amount, so the middle one of their amounts was taken. */ by: 'closest' | 'middle';
  /** The closest items that have an amount, closest first. `to` is one of them. */ near: Near[];
  /** How sure Studio is of the amount, not of the tiers. */ sure: Exclude<Sureness, 'unknown'>;
}

/** Twice as many, or half as many, still counts as about the same. */
const same = (a: number, b: number): boolean => a <= 2 * b && b <= 2 * a;

/**
 * Null when nothing is close, or nothing close has an amount: then nothing is suggested.
 * Measured on vanilla items with their own amount hidden (docs/records/milestone-2/goal-4.md): a really close item has about the same amount 85 times in 100. When it is only the
 * least far one, the middle of the closest few is nearer than its own. And when all of them have about the same amount, it hardly matters which of them is the closest.
 */
export function stockMatch(match: { to: string; sure: Sureness; next: { names: readonly string[] } } | null, stockOf: (name: string) => number | null | undefined): StockMatch | null {
  if (!match || match.sure === 'unknown') return null;
  const near = [match.to, ...match.next.names].flatMap((name): Near[] => { const stock = stockOf(name); return stock ? [{ name, stock }] : []; });
  if (!near.length) return null;
  const close = match.sure !== 'low' && near[0]!.name === match.to;
  const middle = [...near].sort((a, b) => a.stock - b.stock)[Math.floor(near.length / 2)]!.stock; // of an even number the higher one of the two
  const used = close ? near[0]! : near.find((n) => n.stock === middle)!;
  const agree = near.filter((n) => same(n.stock, used.stock)).length; const all = near.length > 2 && agree === near.length; const most = near.length < 3 || agree * 4 >= near.length * 3;
  return { to: used.name, stock: used.stock, by: close || (near.length === 1 && used.name === match.to) ? 'closest' : 'middle', near, sure: close ? (all ? 'high' : most ? 'medium' : 'low') : all ? 'medium' : 'low' };
}
