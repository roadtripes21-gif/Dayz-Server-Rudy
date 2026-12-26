// Pure logic for the Economy percentages (E1, mock-up 10; milestone 2, picture 5): one for a category or for a subcategory (units.ts), 100% = the items' stock amounts.
// The sums are the service's own (core), so what the screen shows is what the proposal will hold.
import { PERCENT_MAX, planCategoryPercent, type PercentChange, type PercentPlan } from '@studio/core/src/percent';
import { COUNT_MAX, NO_CATEGORY_LABEL, type EcoRow } from './model';

export { PERCENT_MAX };
export const PERCENT_TEXT = `Use a whole number from 0 to ${PERCENT_MAX}.`;

/** A whole percentage from 0 to 300, or null. */
export function parsePercent(text: string): number | null {
  const t = text.trim();
  return /^\d{1,3}$/.test(t) && Number(t) <= PERCENT_MAX ? Number(t) : null;
}

export const catKey = (category: string | null): string => (category === null ? 'none' : `c:${category}`);

export interface Category { key: string; category: string | null; label: string; rows: EcoRow[]; locked: number; total: number;
  /** It is one subcategory: its number in the owner's list (null: the items in none), and the key of the category it is of (units.ts). */ part?: { id: string | null; of: string } }
/** Every category the file really uses, one row each (also the ones cfglimitsdefinition.xml does not define), in the order of the item list. */
export function buildCategories(rows: EcoRow[]): Category[] {
  const by = new Map<string, Category & { rank: number }>();
  for (const r of rows) {
    const key = catKey(r.category);
    let c = by.get(key);
    if (!c) by.set(key, (c = { key, category: r.category, label: r.category ?? NO_CATEGORY_LABEL, rows: [], locked: 0, total: 0, rank: r.rank }));
    c.rows.push(r);
    if (r.editable) c.total += r.nominal!; else c.locked++;
  }
  return [...by.values()].sort((a, b) => a.rank - b.rank || (a.label < b.label ? -1 : 1)).map(({ rank: _rank, ...c }) => c);
}

/** Not sent yet: the stock amount typed for an item (null: the one it has), and whether it was put back to stock. */
export interface Release { stock: string | null; back: boolean }

/** An item a percentage changes, as the item lists show it. */
export interface PlannedItem extends PercentChange { percent: number }
export interface CategoryPlan {
  key: string; percent: number; plan: PercentPlan;
  items: Map<string, PlannedItem>;
  tooHigh: Map<string, number>;
  /** How much of the new total is rounding up, in hundredths of an item. */
  roundedHundredths: number;
}

export interface PlanOptions { except: string[]; follow?: string[]; stock?: Record<string, number> }
export function planCategory(c: Category, percent: number, o: PlanOptions): CategoryPlan {
  const plan = planCategoryPercent(
    { ok: true, entries: c.rows.map((r) => ({ name: r.name, category: r.category, locked: r.editable ? null : r.locked ?? 'locked', nominal: { value: r.nominal ?? 0 }, min: { value: r.min ?? 0 }, ...(r.stock ? { stock: r.stock, first: { nominal: r.stock.first, min: r.stock.firstMin } } : {}), own: !!r.own })) },
    { category: c.category, percent, limit: COUNT_MAX, ...o },
  );
  const stays = new Set(plan.unchanged); const typed = new Map(plan.stock.map((s) => [s.name, s.nominal]));
  const roundedHundredths = plan.changed.reduce((n, i) => n + i.newNominal * 100 - i.stock * percent, 0)
    + c.rows.reduce((n, r) => n + (stays.has(r.name) ? r.nominal! * 100 - (typed.get(r.name) ?? r.stock?.nominal ?? r.nominal!) * percent : 0), 0);
  return { key: c.key, percent, plan, items: new Map(plan.changed.map((i) => [i.name, { ...i, percent }])), tooHigh: new Map(plan.overLimit.map((o) => [o.name, o.wouldBe])), roundedHundredths };
}

/** Items with a stock of 1 that get 2 below 200%: rounding up doubles them (owner's answer 3, 22 Dec 2026: keep the rule and point them out). */
export const doubledItems = (p: Pick<CategoryPlan, 'items'>): number => [...p.items.values()].filter((i) => i.percent < 200 && i.stock === 1 && i.newNominal === 2).length;

/** "43.75 rounded up", or "" when the exact answer was whole. */
export function roundingNote(i: PlannedItem): string {
  if (!i.roundedUp) return '';
  return `${(i.stock * i.percent) / 100} rounded up${i.percent < 200 && i.stock === 1 && i.newNominal === 2 ? ': doubles' : ''}`;
}

const many = (n: number, one: string, more: string) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : more}`;
export interface LeftAlone { /** items the owner set himself, now or before */ own: number; /** changed outside Studio */ outside: number; /** already in an open proposal */ waiting: number; /** not at the remembered percentage */ behind: number; /** the percentage would take them above the limit */ tooHigh: number }
/** What a category's percentage does, in words. */
export function categoryLine(c: Category, p: CategoryPlan | null, { own, outside, waiting, behind, tooHigh }: LeftAlone): string {
  const out: string[] = [];
  if (p) {
    out.push(`${many(p.plan.changed.length, 'item changes', 'items change')}`);
    if (p.plan.unchanged.length) out.push(`${many(p.plan.unchanged.length, 'stays', 'stay')} the same`);
    if (p.plan.zeros.length) out.push(`${p.plan.zeros.length} at 0 stay 0`);
    if (c.locked) out.push(`${c.locked} locked`);
  }
  if (tooHigh) out.push(`${tooHigh} left alone (above ${COUNT_MAX})`);
  if (behind) out.push(`${many(behind, 'item is', 'items are')} not at this percentage yet`);
  if (own) out.push(`${own} set by you`);
  if (outside) out.push(`${outside} changed outside Studio`);
  if (waiting) out.push(`${waiting} already in Proposals`);
  return out.join(', ') || 'unchanged';
}

/** "Assault rifles 150%, SMGs 120%, the other 12 100%": each subcategory that differs from what most of them have. */
export function mixedText(parts: readonly { name: string; text: string }[], most = 6): string {
  const by = new Map<string, number>(); for (const p of parts) by.set(p.text, (by.get(p.text) ?? 0) + 1);
  const [common, n] = [...by].sort((a, b) => b[1] - a[1])[0] ?? ['', 0]; const rest = n > 1 ? parts.filter((p) => p.text !== common) : [...parts];
  const said = (t: string) => (parsePercent(t) === null ? 'not a percentage yet' : `${parsePercent(t)}%`);
  return [...rest.slice(0, most).map((p) => `${p.name} ${said(p.text)}`), ...(rest.length > most ? [`${rest.length - most} more with others`] : []), ...(n > 1 ? [`the other ${n} at ${said(common)}`] : [])].join(', ');
}

/** Codex X-3 of 24 Dec: said beside something he typed or chose while the category or the item is in Proposals already. It stays on the screen and is not sent. */
export function waitText(where: 'category' | 'subcategory' | 'item', what: string, way: string, proposals: number, percents: number[] = []): string {
  const more = proposals > 1;
  return `There ${more ? 'are already proposals' : 'is already a proposal'} for this ${where}${percents.length ? ` (${percents.map((p) => `${p}%`).join(', ')})` : ''}, so ${what} cannot be sent. Reject ${more ? 'them' : 'that proposal'} first, or ${way}.`;
}
/** The same for one item's row, or null when nothing of his waits there. A nominal or min can be sent as before: Proposals then lets him approve one of the two. */
export function itemWaitText(his: 'number' | 'kept' | Release | null, shut: boolean, proposals: string[] | undefined, where: 'category' | 'subcategory' = 'category'): string | null {
  if (!his || (!proposals && (!shut || his === 'number'))) return null;
  if (his === 'number') return `There ${proposals!.length > 1 ? 'are already proposals' : 'is already a proposal'} for this item. You can send your number too, but only one of them can be approved.`;
  return waitText(shut ? where : 'item', his === 'kept' ? '"Kept as it is"' : his.stock === null ? '"Back to stock"' : 'this stock amount', 'press Undo', shut ? 1 : proposals!.length);
}

export type EconomyMode = 'simple' | 'intermediate' | 'advanced';
const MODES: readonly string[] = ['simple', 'intermediate', 'advanced'] satisfies EconomyMode[];
export const MODE_MEMORY_KEY = 'studio.economy.mode.v1';
/** The view last used on this PC (browser storage only); Simple when nothing usable is stored. */
export function loadMode(): EconomyMode { try { const m = localStorage.getItem(MODE_MEMORY_KEY); return m && MODES.includes(m) ? (m as EconomyMode) : 'simple'; } catch { return 'simple'; } }
export function saveMode(m: EconomyMode): void { try { localStorage.setItem(MODE_MEMORY_KEY, m); } catch { /* storage refused: the screen just forgets */ } }
