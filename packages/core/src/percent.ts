// Economy percentages (D-009): one percentage for one category of one types file, or for one subcategory of it, 100% = the item's stock amount (an entry without one: what the file holds now).
// Only works out the new numbers; it never edits. Category names come from the file itself (D-016).
import { ceilPercent, isWholePercent, proposeMin, type MinRule } from './exact';

/** The highest percentage Studio offers, and so the highest one it can have remembered. */
export const PERCENT_MAX = 300;

/** What the sums need of a types file. A TypesDoc fits; so does what a screen holds of one, so that screen and service use the same sums. */
export interface PercentEntry {
  name: string;
  category: string | null;
  /** The subcategory it is in, from the owner's own list; null or absent: in none. Only asked for when a percentage is for one subcategory. */
  group?: string | null;
  locked?: string | null;
  nominal?: { value: number };
  min?: { value: number };
  /** The amount 100% stands for. */
  stock?: Counts;
  /** The amount it came in with, when the owner typed another stock amount since. Typed amounts are worked out from this one, so typing it back gives it back exactly. */
  first?: Counts;
  /** The owner set this item's numbers himself: a percentage leaves it alone until it is put back to stock. */
  own?: boolean;
}
export interface Counts { nominal: number; min: number }
export interface PercentDoc { ok: boolean; entries: readonly PercentEntry[] }

/** `category` null: the entry has no category, or an empty name. */
export interface TypesCategory {
  category: string | null;
  items: number;
  /** Entries Studio cannot edit; they are in `items` but not in `total`. */
  locked: number;
  /** Editable entries with nominal 0: a percentage leaves them at 0. */
  zeros: number;
  /** Nominal of every editable entry, added up. */
  total: number;
}

/** The categories a types file uses, in the order first met; "no category" last. Names that differ only by case stay apart, as they do for the game. */
export function typesCategories(doc: PercentDoc): TypesCategory[] {
  const rows = new Map<string | null, TypesCategory>();
  for (const e of doc.entries) {
    let r = rows.get(e.category);
    if (!r) rows.set(e.category, (r = { category: e.category, items: 0, locked: 0, zeros: 0, total: 0 }));
    r.items++;
    const nominal = editable(e)?.nominal;
    if (nominal === undefined) r.locked++;
    else { r.total += nominal; if (nominal === 0) r.zeros++; }
  }
  const none = rows.get(null);
  rows.delete(null);
  return [...rows.values(), ...(none ? [none] : [])];
}

export interface PercentChange {
  name: string;
  oldNominal: number;
  oldMin: number;
  newNominal: number;
  newMin: number;
  /** The amount the percentage was taken of. */
  stock: number;
  rule: MinRule;
  /** The exact answer was not a whole number, so it was rounded up. */
  roundedUp: boolean;
}
export interface PercentPlan {
  errors: string[];
  changed: PercentChange[];
  /** Editable, not a stock of 0, and the file already holds the answer. */
  unchanged: string[];
  /** Stock 0, and 0 in the file: any percentage of 0 is 0. */
  zeros: string[];
  locked: { name: string; reason: string }[];
  /** Left out because the caller named them. */
  excepted: string[];
  /** Left out because the owner set them himself. */
  own: string[];
  /** Put back to stock, so that the percentage decides from now on: the numbers each one gets (the file's own when they stay as they are). */
  follow: (Counts & { name: string })[];
  /** Stock amounts the owner typed that differ from the ones known. On its own such an amount never releases an item he set himself. */
  stock: (Counts & { name: string; was: Counts })[];
  /** Left out because the result would be above `limit`. Going back to the stock amount itself is always allowed. */
  overLimit: { name: string; wouldBe: number }[];
  /** Nominal of every editable entry of the category (or of the subcategory), now and after the change. */
  totals: { before: number; after: number };
}

/** The stock amount when the owner types a nominal for it: its min follows from the amount it came in with, by the same rules as any nominal change. */
export const typedStock = (was: Counts, nominal: number): Counts => (nominal === was.nominal ? was : { nominal, min: proposeMin(was.nominal, was.min, nominal).min });

/** Owner rules: nominal rounded up to a whole number, 0 stays 0; min as in proposeMin; an answer equal to the stock nominal takes the stock min, but never one above the nominal (R-035; Codex X-12 of 23 Dec). Entries that cannot or should not change are listed, never dropped silently. */
export function planCategoryPercent(
  doc: PercentDoc,
  o: { category: string | null; /** Only the items in this subcategory of it (null: those in none). Absent: the whole category. */ group?: string | null; percent: string | number; except?: readonly string[]; limit?: number; follow?: readonly string[]; /** new stock nominals, by name */ stock?: Readonly<Record<string, number>> },
): PercentPlan {
  const plan: PercentPlan = { errors: [], changed: [], unchanged: [], zeros: [], locked: [], excepted: [], own: [], follow: [], stock: [], overLimit: [], totals: { before: 0, after: 0 } };
  if (!doc.ok) { plan.errors.push('This file is read-only (unsafe or not a types file).'); return plan; }
  try { ceilPercent(0, o.percent); } catch { plan.errors.push('The percentage must be a plain number from 0 up.'); return plan; }
  const part = o.group !== undefined;
  const entries = doc.entries.filter((e) => e.category === o.category && (!part || (e.group ?? null) === o.group));
  if (!entries.length) {
    plan.errors.push(part && doc.entries.some((e) => e.category === o.category) ? `No item in this file is in that part of the category "${o.category}".` : o.category === null ? 'Every item in this file has a category.' : `No item in this file has the category "${o.category}".`);
    return plan;
  }
  const except = new Set(o.except ?? []); const follow = new Set(o.follow ?? []); const typed = new Map(Object.entries(o.stock ?? {}));
  for (const e of entries) {
    const now = editable(e);
    if (!now) { plan.locked.push({ name: e.name, reason: e.locked ?? 'partial-entry' }); continue; }
    const { nominal, min } = now;
    plan.totals.before += nominal;
    const was = e.stock ?? now;
    const wanted = typed.get(e.name);
    const base = wanted === undefined ? was : typedStock(e.first ?? was, wanted);
    let end = now;
    if (except.has(e.name)) { plan.excepted.push(e.name); plan.totals.after += nominal; continue; }
    if (base.nominal !== was.nominal) plan.stock.push({ name: e.name, ...base, was: { nominal: was.nominal, min: was.min } });
    if (e.own && !follow.has(e.name)) plan.own.push(e.name);
    else {
      const next = ceilPercent(base.nominal, o.percent);
      const atStock = next === base.nominal;
      const m = !atStock ? proposeMin(base.nominal, base.min, next) : base.min > next ? { min: next, rule: 'keep-ratio-clipped' as const } : { min: base.min, rule: 'keep-ratio' as const };
      // an item that came in with its min above its nominal, and still has both numbers, is left as it is: nothing is written for it
      if (next === nominal && (m.min === min || (atStock && min === base.min))) (base.nominal === 0 ? plan.zeros : plan.unchanged).push(e.name);
      else if (!atStock && next > (o.limit ?? Number.MAX_SAFE_INTEGER)) plan.overLimit.push({ name: e.name, wouldBe: next }); // the min is never above the nominal here
      else {
        end = { nominal: next, min: m.min };
        plan.changed.push({ name: e.name, oldNominal: nominal, oldMin: min, newNominal: next, newMin: m.min, stock: base.nominal, rule: m.rule, roundedUp: !isWholePercent(base.nominal, o.percent) });
      }
      if (follow.has(e.name)) plan.follow.push({ name: e.name, ...end });
    }
    plan.totals.after += end.nominal;
  }
  return plan;
}

const editable = (e: PercentEntry): { nominal: number; min: number } | null =>
  e.locked || !e.nominal || !e.min ? null : { nominal: e.nominal.value, min: e.min.value };
