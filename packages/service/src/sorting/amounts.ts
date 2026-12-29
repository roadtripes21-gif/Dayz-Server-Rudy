// Merging or removing a subcategory can give its items another percentage of their stock: that of the subcategory they go to. Their amounts then change with it, in the same proposal,
// so that a percentage never says one thing and the file another. Undoing it goes the same way back. Read only: it says what would change.
import { planCategoryPercent, planTypesChanges, sha256Hex, sortItems, type ListChange, type PercentChange, type SortList, type Sorting } from '@studio/core';
import { COUNT_MAX, toStored, type FileChangeData, type PreviewField, type ProposalList, type TypesReads } from '../api/proposals';
import { asMade, groupsIn, mayBeElsewhere } from '../api/subcategories';
import { classify, type Workspace } from '../api/workspace';
import { economyHistory, percentOf, withPercents } from '../batch/economy';
import { sharedReader, type SortingNow } from './read';
import { decisions, sortingState } from './state';

export interface Move { from: number; to: number; items: number }
export interface Amounts { files: FileChangeData[]; fields: PreviewField[]; rows: ProposalList['rows']; /** The percentages, before and after. */ moves: Move[]; /** What stays as it is, and why. */ stays: string[]; /** Files that could not be read, by which an item can be in another subcategory. */ unsure: string[] }

/** Sorting everything again takes a second or more, and every open proposal is made again for each look at the list. */
const sorted = new WeakMap<SortingNow, Map<string, Sorting>>();
async function sortedWith(ws: Workspace, now: SortingNow, change: ListChange, list: SortList): Promise<Sorting> {
  const mine = sorted.get(now) ?? new Map<string, Sorting>(); sorted.set(now, mine); const key = JSON.stringify(change);
  let r = mine.get(key); if (!r) mine.set(key, (r = sortItems({ ...now.input, list, chosen: decisions(await sortingState(ws.repoRoot), list) }))); return r;
}
const names = (all: readonly string[]) => `${all.slice(0, 5).join(', ')}${all.length > 5 ? ` and ${(all.length - 5).toLocaleString('en-GB')} more` : ''}`;
const counts = (nominal: number, min: number) => `${nominal.toLocaleString('en-GB')}, min ${min.toLocaleString('en-GB')}`;

/** What a change to the list does to the amounts, and what makes that unsure; without files when it changes none, and null when no percentage counts for it. `list`: the list with the change. */
export async function amountsFor(ws: Workspace, from: TypesReads, change: ListChange, list: SortList): Promise<Amounts | null> {
  // only where a subcategory has a percentage of its own can another subcategory mean another amount
  const paths = withPercents(await economyHistory(ws.repoRoot), (await ws.list()).filter((p) => classify(p) === 'types'), (n) => n.group !== undefined); if (!paths.length) return null;
  const now = await sharedReader(ws).now(); const after = await sortedWith(ws, now, change, list); const moves = new Map<string, Move>(); const own: string[] = [], over: string[] = [], unread: string[] = []; const out: Amounts = { files: [], fields: [], rows: [], moves: [], stays: [], unsure: [] };
  for (const path of paths) {
    const { buf, doc } = await from.types(path); if (!doc.ok) { unread.push(path); continue; }
    const known = await from.remembered(path, doc); if (!known.parts.size) continue;
    const was = groupsIn(path, now.sorting, now.list), is = groupsIn(path, after, list); const bunches = new Map<string, { category: string; move: Move; entries: typeof doc.entries }>();
    for (const e of doc.entries) {
      if (e.category === null || !known.parts.has(e.category)) continue;
      const a = percentOf(known, e.category, was.get(e.name) ?? null), b = percentOf(known, e.category, is.get(e.name) ?? null); if (a === b) continue;
      const key = `${a} ${b}`; const move = moves.get(key) ?? { from: a, to: b, items: 0 }; moves.set(key, move); const at = `${key} ${e.category}`; const bunch = bunches.get(at) ?? { category: e.category, move, entries: [] }; bunch.entries.push(e); bunches.set(at, bunch);
    }
    const changed: PercentChange[] = [];
    for (const { category, move, entries } of bunches.values()) {
      const plan = planCategoryPercent({ ok: true, entries: entries.map(({ name, locked, nominal, min }) => { const k = known.items.get(name); return { name, category, locked, nominal, min, ...(k ? { stock: k.stock, first: k.first, own: !!k.own } : {}) }; }) }, { category, percent: move.to, limit: COUNT_MAX });
      if (plan.errors.length) throw new Error(plan.errors.join(' '));
      own.push(...plan.own); over.push(...plan.overLimit.map((o) => o.name)); move.items += plan.changed.length + plan.unchanged.length + plan.zeros.length; changed.push(...plan.changed);
    }
    if (!changed.length) continue;
    const plan = planTypesChanges(doc, changed.map((c) => ({ name: c.name, nominal: c.newNominal, min: c.newMin }))); if (plan.errors.length || plan.items.some((i) => i.status !== 'planned' && i.status !== 'unchanged')) throw new Error('A percentage must only change items Studio can edit.');
    const planned = plan.items.filter((i) => i.status === 'planned');
    out.files.push({ path, baseSha256: sha256Hex(buf), edits: toStored(plan.edits), entries: planned.map((i) => ({ item: i.name, field: i.field, oldValue: String(i.before), newValue: String(i.after), proposal: '', source: 'arithmetic' })) });
    out.fields.push(...planned.map((i) => ({ path, item: i.name, field: i.field, before: i.before, after: i.after! })));
    out.rows.push(...changed.map((c) => ({ item: c.name, ...(paths.length > 1 ? { note: path } : {}), before: counts(c.oldNominal, c.oldMin), after: counts(c.newNominal, c.newMin) })));
  }
  out.unsure = asMade([...new Set(paths.flatMap((p) => mayBeElsewhere(now, p)))]); // also when nothing changes: the items that would can be the ones it does not see
  if (!out.files.length) return out;
  out.moves = [...moves.values()].filter((m) => m.items);
  out.stays = [...(own.length ? [`Set by you, or changed outside Studio, so left alone: ${names(own)}.`] : []), ...(over.length ? [`Left alone because they would go above ${COUNT_MAX}: ${names(over)}.`] : []), ...unread.map((path) => `${path} cannot be read, so its items keep their amounts.`)];
  return out;
}
