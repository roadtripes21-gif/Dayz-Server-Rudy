// Economy percentages (D-009): one percentage for one category of one types file, 100% = what the file holds now.
// Only works out the new numbers; it never edits. Category names come from the file itself (D-016).
import { ceilPercent, isWholePercent, proposeMin, type MinRule } from './exact';

/** What the sums need of a types file. A TypesDoc fits; so does what a screen holds of one, so that screen and service use the same sums. */
export interface PercentEntry {
  name: string;
  category: string | null;
  locked?: string | null;
  nominal?: { value: number };
  min?: { value: number };
}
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
  rule: MinRule;
  /** The exact answer was not a whole number, so it was rounded up. */
  roundedUp: boolean;
}
export interface PercentPlan {
  errors: string[];
  changed: PercentChange[];
  /** Editable, above 0, and the rounded-up nominal is what the file already holds: min is left alone too. */
  unchanged: string[];
  /** Nominal 0 now: any percentage of 0 is 0. */
  zeros: string[];
  locked: { name: string; reason: string }[];
  /** Left out because the caller named them. */
  excepted: string[];
  /** Left out because the result would be above `limit`. */
  overLimit: { name: string; wouldBe: number }[];
  /** Nominal of every editable entry of the category, now and after the change. */
  totals: { before: number; after: number };
}

/** Owner rules: nominal rounded up to a whole number, 0 stays 0; min as in proposeMin. Entries that cannot or should not change are listed, never dropped silently. */
export function planCategoryPercent(
  doc: PercentDoc,
  o: { category: string | null; percent: string | number; except?: readonly string[]; limit?: number },
): PercentPlan {
  const plan: PercentPlan = { errors: [], changed: [], unchanged: [], zeros: [], locked: [], excepted: [], overLimit: [], totals: { before: 0, after: 0 } };
  if (!doc.ok) { plan.errors.push('This file is read-only (unsafe or not a types file).'); return plan; }
  try { ceilPercent(0, o.percent); } catch { plan.errors.push('The percentage must be a plain number from 0 up.'); return plan; }
  const entries = doc.entries.filter((e) => e.category === o.category);
  if (!entries.length) {
    plan.errors.push(o.category === null ? 'Every item in this file has a category.' : `No item in this file has the category "${o.category}".`);
    return plan;
  }
  const except = new Set(o.except ?? []);
  for (const e of entries) {
    const now = editable(e);
    if (!now) { plan.locked.push({ name: e.name, reason: e.locked ?? 'partial-entry' }); continue; }
    const { nominal, min } = now;
    plan.totals.before += nominal;
    const next = ceilPercent(nominal, o.percent);
    if (except.has(e.name)) plan.excepted.push(e.name);
    else if (nominal === 0) plan.zeros.push(e.name);
    else if (next === nominal) plan.unchanged.push(e.name);
    else if (next > (o.limit ?? Number.MAX_SAFE_INTEGER)) plan.overLimit.push({ name: e.name, wouldBe: next });
    else {
      const m = proposeMin(nominal, min, next);
      const roundedUp = !isWholePercent(nominal, o.percent);
      plan.changed.push({ name: e.name, oldNominal: nominal, oldMin: min, newNominal: next, newMin: m.min, rule: m.rule, roundedUp });
      plan.totals.after += next;
      continue;
    }
    plan.totals.after += nominal;
  }
  return plan;
}

const editable = (e: PercentEntry): { nominal: number; min: number } | null =>
  e.locked || !e.nominal || !e.min ? null : { nominal: e.nominal.value, min: e.min.value };
