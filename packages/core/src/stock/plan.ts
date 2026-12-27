// What an approved amount does to the items of one loot file. The amount becomes the item's 100%; what is written is the percentage its category, or its subcategory, is at. The sums are those of Economy
// (percent.ts), so the Suggestions screen, the proposal and Economy never disagree.
import { planCategoryPercent, type Counts, type PercentEntry } from '../percent';
import { AMOUNT_MAX } from './amount';

/** An entry of a loot file with what Studio remembers of it. */
export interface StockItem {
  name: string; category: string | null; /** Why its entry cannot be edited. */ locked: string | null;
  /** In the file. */ nominal: number | null; min: number | null;
  /** Its 100%, and the amount it came in with. Null when it cannot be edited. */ stock: Counts | null; first: Counts | null;
  /** The owner set it himself, or something outside Studio did. */ own: 'hand' | 'outside' | null;
  /** Its subcategory (`id` null: it is in none), where the subcategories of its category have different percentages: then this one counts. */ part?: { id: string | null; said: string; percent: number };
}
export interface StockEnd { name: string; category: string | null; percent: number; /** In the file, before and after. */ now: Counts; next: Counts; /** Its 100%, before and after. */ was: Counts; stock: Counts; own: StockItem['own'] }
export interface StockPlan {
  /** Items that change, in the file or in what 100% stands for. */ ends: StockEnd[];
  /** It has that amount already. */ same: string[]; /** "Set by you": it does not move. */ hand: string[]; locked: string[];
  /** Its amount is within bounds, but the percentage of its category would take it above 999. */ over: { name: string; wouldBe: number }[];
}

export function planStock(items: readonly StockItem[], amounts: ReadonlyMap<string, number>, percentOf: (category: string | null) => number): StockPlan {
  const plan: StockPlan = { ends: [], same: [], hand: [], locked: [], over: [] };
  for (const i of items) {
    const amount = amounts.get(i.name); if (amount === undefined) continue;
    if (i.own === 'hand') { plan.hand.push(i.name); continue; }
    if (i.locked || i.nominal === null || i.min === null || !i.stock || !i.first) { plan.locked.push(i.name); continue; }
    const now = { nominal: i.nominal, min: i.min }; const percent = i.part?.percent ?? percentOf(i.category);
    const entry: PercentEntry = { name: i.name, category: i.category, nominal: { value: now.nominal }, min: { value: now.min }, stock: i.stock, first: i.first, own: i.own !== null };
    const p = planCategoryPercent({ ok: true, entries: [entry] }, { category: i.category, percent, follow: [i.name], stock: Object.fromEntries([[i.name, amount]]), limit: AMOUNT_MAX });
    if (p.overLimit.length) { plan.over.push(p.overLimit[0]!); continue; }
    const end = p.changed[0]; const next = end ? { nominal: end.newNominal, min: end.newMin } : now; const typed = p.stock[0]; const stock = typed ? { nominal: typed.nominal, min: typed.min } : i.stock;
    if (!end && !typed && !i.own) plan.same.push(i.name); else plan.ends.push({ name: i.name, category: i.category, percent, now, next, was: i.stock, stock, own: i.own });
  }
  return plan;
}
