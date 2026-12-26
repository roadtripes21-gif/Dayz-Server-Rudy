// The entries of a loot file with what Studio remembers of them for Economy.
import type { StockItem, TypesDoc } from '@studio/core';
import type { Remembered } from '../batch/economy';

/** By name, in file order. A name that is there twice is locked, and counts once. */
export function stockItems(doc: TypesDoc, known: Remembered): Map<string, StockItem> {
  const out = new Map<string, StockItem>();
  for (const e of doc.entries) {
    if (out.has(e.name)) continue; const k = e.locked ? undefined : known.items.get(e.name);
    out.set(e.name, { name: e.name, category: e.category, locked: e.locked ?? (k ? null : 'partial-entry'), nominal: e.nominal?.value ?? null, min: e.min?.value ?? null, stock: k?.stock ?? null, first: k?.first ?? null, own: k?.own ?? null });
  }
  return out;
}
export const percentIn = (known: Remembered) => (category: string | null): number => known.percents.get(category) ?? 100;
