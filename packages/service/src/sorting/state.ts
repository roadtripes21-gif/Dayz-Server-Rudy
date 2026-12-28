// What the owner decided on the Sorting screen, worked out from the batches in effect (batch/ledger.ts, SortingNote). Nothing is stored on its own, so a restore brings the older state back too.
import { itemKey, sameTiers, type ListChange, type SortList } from '@studio/core';
import { economyHistory } from '../batch/economy';
import { listChanges } from '../batch/sorting-rows';

/** One approval of an item: what the owner chose, and what its entry in the file said until then. */
export interface Pick { category: string | null; group: string | null; tiers: string[] | null; was: { category: string | null; tiers: string[] }; /** The change went into the file. */ wrote: boolean }
export interface PastChange { change: ListChange; /** The same in words, as they were then. */ said: string; at: string; batch: string }
export interface SortingState {
  changes: PastChange[];
  /** By item (core itemKey: two spellings of one item are one), the oldest first. */
  picks: Map<string, Pick[]>;
  /** The highest number a subcategory of the owner ever had, also one that a restore took away: what was asked of that one must never reach a newer one (F-571). */ lastOwn: number;
}
/** Approved for an item, as it counts now. `before`: everything its entry said before one of the approvals. `given`: the tiers its mod gave it last, so what the entry said before an approval and no approval had put there. */
export interface Decision { category: string | null; group: string | null; tiers: string[] | null; before: Pick['was'][]; given: string[]; wrote: boolean }

export async function sortingState(repoRoot: string): Promise<SortingState> {
  const { batches, undone } = await economyHistory(repoRoot, 'work out what you approved on the Sorting screen'); const changes: PastChange[] = []; const picks: SortingState['picks'] = new Map();
  for (const b of batches) {
    for (const c of listChanges(b)) changes.push({ ...c, at: b.createdAt, batch: b.batch });
    for (const note of b.sorting ?? []) {
      for (const { names, wrote, category, group, tiers, was } of note.items ?? []) for (const name of names) {
        const key = itemKey(note.path, name); const list = picks.get(key) ?? []; list.push({ category, group, tiers, was, wrote: wrote === true }); picks.set(key, list);
      }
    }
  }
  const given = [...batches, ...undone].flatMap(listChanges).flatMap(({ change: c }) => (c.do === 'add' ? [Number(/^own-(\d+)$/.exec(c.group)?.[1] ?? 0)] : []));
  return { changes, picks, lastOwn: given.reduce((a, b) => Math.max(a, b), 0) };
}

/** The approvals of each item put together. A later one says nothing about what it leaves out (`tiers` null: left as they were; `category` null: that and the subcategory too), so that keeps what an earlier one said. */
export function decisions(state: Omit<SortingState, 'lastOwn'>, list: SortList): Map<string, Decision> {
  const out = new Map<string, Decision>();
  for (const [key, all] of state.picks) {
    const late = [...all].reverse(); const tiers = late.find((p) => p.tiers !== null); const placed = late.filter((p) => p.category !== null); const category = placed[0]?.category ?? null;
    // a subcategory whose "add" was undone never was: then the one before it counts again, as long as it is of the category the item is in now. The rest of what he chose stays
    const sorted = placed.find((p) => p.group === null || list.knows(p.group)); const group = sorted?.category === category ? sorted.group : null;
    out.set(key, { category, group, tiers: tiers?.tiers ?? null, before: all.map((p) => p.was), given: givenOf(all), wrote: all.some((p) => p.wrote) });
  }
  return out;
}

function givenOf(all: readonly Pick[]): string[] {
  let given = all[0]!.was.tiers; let his: string[] | null = null;
  for (const { was, tiers } of all) { if (!his || !sameTiers(was.tiers, his)) given = was.tiers; his = tiers ?? his; }
  return given;
}
