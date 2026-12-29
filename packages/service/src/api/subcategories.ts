// Which item of a types file is in which of the owner's subcategories, for the percentages of Economy. They come from the sorting part (../sorting), and are never in a server file. Read only.
import { posix } from 'node:path';
import type { Sorting, SortList } from '@studio/core';
import { economyHistory, percentOf, withPercents } from '../batch/economy';
import { modOfFile, sharedReader, type SortingNow } from '../sorting/read';
import type { TypesReads } from './proposals';
import type { Workspace } from './workspace';

export const NOT_SORTED = 'Not sorted yet';
/** By item name. An item that is in none is not here. */
export type InGroups = ReadonlyMap<string, string>;

/** An item counts in a subcategory of the category its file gives it. Where Studio would put it in another category and the file does not say so (yet), it is in none here: its percentage goes by the file. */
export function groupsIn(path: string, sorting: Pick<Sorting, 'own' | 'families'>, list: SortList): InGroups {
  const category = new Map(list.groups.map((g) => [g.id, g.category])); const of = new Map<string, string>();
  const put = (name: string, group: string | null, inFile: string | null) => { if (group !== null && inFile !== null && category.get(group) === inFile) of.set(name, group); };
  for (const o of sorting.own) if (o.path === path) put(o.name, o.group, o.category);
  for (const f of sorting.families) if (f.path === path) for (const i of f.items) put(i.name, f.group, i.category);
  return of;
}

const ELSEWHERE = 'an item can be in another subcategory here than usual, or in none';
/** What the owner should know of a Market file that could not be read: its name and items say what an item is (F-696). */
export const withoutMarket = (now: Pick<SortingNow, 'unreadMarket'>): string[] => now.unreadMarket.map((m) => `${m.path} could not be read, so ${ELSEWHERE}: ${m.message}`);
/** The same for the item facts and brazzblood's list. One that is not there at all is no fault: Studio never had it to go by, or the owner took it away. */
export const withoutSources = (now: Pick<SortingNow, 'unusable'>): string[] => now.unusable.map((m) => `${m} Until then ${ELSEWHERE}.`);
/** Everything that makes unsure in which subcategory the items of this types file are (F-693, F-696). */
export function mayBeElsewhere(now: Pick<SortingNow, 'names' | 'unread' | 'unreadMarket' | 'unusable'>, path: string): string[] {
  const mission = posix.dirname(now.names.path), mod = modOfFile(path, mission);
  return [
    ...withoutMarket(now), ...withoutSources(now),
    // what the map's own items are is what the others are compared with, and an item nothing else is known of goes with most of its mod
    ...now.unread.filter((u) => u.path !== path && (u.own || modOfFile(u.path, mission) === mod)).map((u) => `${u.path} could not be read, so ${ELSEWHERE}: ${u.message}`),
  ];
}
/** The same in a proposal, which keeps what it says when the file can be read again. It is not part of what the proposal does. */
export const asMade = (said: readonly string[]): string[] => said.map((s) => `${WHEN_MADE}${s}`);
const WHEN_MADE = 'When this was made: '; export const isAsMade = (warning: string): boolean => warning.startsWith(WHEN_MADE);

export interface Subcategories { list: SortList; zones: string[]; of: InGroups; /** Why an item can be in another subcategory here than usual, when it can. */ unsure: string[] }
/** Read once for each request, like the files: every open proposal is made again for the list. */
const asked = new WeakMap<TypesReads, Map<string, Promise<Subcategories>>>();
export function subcategories(ws: Workspace, path: string, from?: TypesReads): Promise<Subcategories> {
  const read = async (): Promise<Subcategories> => { const now = await sharedReader(ws).now(); const { sorting, list } = now; return { list, zones: sorting.zones, of: groupsIn(path, sorting, list), unsure: mayBeElsewhere(now, path) }; };
  if (!from) return read();
  const mine = asked.get(from) ?? new Map<string, Promise<Subcategories>>(); asked.set(from, mine);
  let r = mine.get(path); if (!r) mine.set(path, (r = read())); return r;
}

/** By subcategory, the percentages its items are at: one, or more when files differ. */
export async function groupPercents(ws: Workspace, from: TypesReads): Promise<Record<string, number[]>> {
  const { sorting, list, files } = await sharedReader(ws).now(); const some = new Set(withPercents(await economyHistory(ws.repoRoot), files.map((f) => f.path))); const at = new Map<string, Set<number>>();
  for (const { path, entries } of files) {
    const of = groupsIn(path, sorting, list); if (!of.size) continue; const known = some.has(path) ? await from.remembered(path, (await from.types(path)).doc) : null;
    const seen = new Set<string>(); for (const e of entries) { const id = of.get(e.name); if (id === undefined || seen.has(id)) continue; seen.add(id); const all = at.get(id) ?? new Set<number>(); all.add(known ? percentOf(known, e.category, id) : 100); at.set(id, all); }
  }
  return Object.fromEntries([...at].map(([id, all]) => [id, [...all].sort((a, b) => a - b)]));
}
