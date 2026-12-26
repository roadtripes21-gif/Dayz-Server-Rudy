// The entries of a loot file with what Studio remembers of them for Economy.
import type { StockItem, TypesDoc } from '@studio/core';
import { NOT_SORTED, type Subcategories } from '../api/subcategories';
import { percentOf, type Remembered } from '../batch/economy';

/** By name, in file order. A name that is there twice is locked, and counts once. `subs`: which item is in which subcategory; needed only where `known.parts` has any. */
export function stockItems(doc: TypesDoc, known: Remembered, subs: Pick<Subcategories, 'list' | 'of'> | null): Map<string, StockItem> {
  const out = new Map<string, StockItem>(); const said = new Map(subs?.list.groups.map((g) => [g.id, g.name]));
  const partOf = (name: string, category: string | null): StockItem['part'] => { if (!subs || category === null || !known.parts.has(category)) return undefined; const id = subs.of.get(name) ?? null; return { id, said: id === null ? NOT_SORTED : said.get(id)!, percent: percentOf(known, category, id) }; };
  for (const e of doc.entries) {
    if (out.has(e.name)) continue; const k = e.locked ? undefined : known.items.get(e.name); const part = partOf(e.name, e.category);
    out.set(e.name, { name: e.name, category: e.category, locked: e.locked ?? (k ? null : 'partial-entry'), nominal: e.nominal?.value ?? null, min: e.min?.value ?? null, stock: k?.stock ?? null, first: k?.first ?? null, own: k?.own ?? null, ...(part ? { part } : {}) });
  }
  return out;
}
export const percentIn = (known: Remembered) => (category: string | null): number => known.percents.get(category) ?? 100;
