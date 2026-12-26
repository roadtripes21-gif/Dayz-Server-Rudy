// What the owner decided on the Sorting screen, worked out from the batches in effect (batch/ledger.ts, SortingNote). Nothing is stored on its own, so a restore brings the older state back too.
import type { ListChange, SortList } from '@studio/core';
import { economyHistory } from '../batch/economy';

/** One approval of an item: what the owner chose, and what its entry in the file said until then. */
export interface Pick { category: string | null; group: string | null; tiers: string[] | null; was: { category: string | null; tiers: string[] }; /** The change went into the file. */ wrote: boolean }
export interface PastChange { change: ListChange; /** The same in words, as they were then. */ said: string; at: string; batch: string }
export interface SortingState {
  changes: PastChange[];
  /** By item (core itemKey), the oldest first. */
  picks: Map<string, Pick[]>;
}
/** Approved for an item, as it counts now. `before`: everything its entry said before one of the approvals. */
export interface Decision { category: string | null; group: string | null; tiers: string[] | null; before: Pick['was'][]; wrote: boolean }

export async function sortingState(repoRoot: string): Promise<SortingState> {
  const { batches } = await economyHistory(repoRoot); const changes: PastChange[] = []; const picks: SortingState['picks'] = new Map();
  for (const b of batches) {
    let n = 0;
    for (const note of b.sorting ?? []) {
      // a change is known by its batch and its place in it: that never changes, and no other change has it
      for (const { said, ...c } of note.list ?? []) changes.push({ change: { ...c, id: `${b.batch}/${n++}` } as ListChange, said, at: b.createdAt, batch: b.batch });
      for (const { names, wrote, category, group, tiers, was } of note.items ?? []) for (const name of names) {
        const key = `${note.path}\0${name}`; const list = picks.get(key) ?? []; list.push({ category, group, tiers, was, wrote: wrote === true }); picks.set(key, list);
      }
    }
  }
  return { changes, picks };
}

/** The approvals of each item put together. A later one says nothing about what it leaves out (`tiers` null: left as they were), so that keeps what an earlier one said. */
export function decisions(state: SortingState, list: SortList): Map<string, Decision> {
  const out = new Map<string, Decision>();
  for (const [key, all] of state.picks) {
    // a subcategory whose "add" was undone never was: then the choice before it counts again
    const real = all.filter((p) => p.group === null || list.knows(p.group)); if (!real.length) continue;
    const last = real[real.length - 1]!; const tiers = [...real].reverse().find((p) => p.tiers !== null);
    out.set(key, { category: last.category, group: last.group, tiers: tiers?.tiers ?? null, before: real.map((p) => p.was), wrote: real.some((p) => p.wrote) });
  }
  return out;
}
