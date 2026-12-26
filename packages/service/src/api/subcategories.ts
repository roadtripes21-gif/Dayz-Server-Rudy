// Which item of a types file is in which of the owner's subcategories, for the percentages of Economy. They come from the sorting part (../sorting), and are never in a server file. Read only.
import type { Sorting, SortList } from '@studio/core';
import { economyHistory, percentOf, withPercents } from '../batch/economy';
import { sharedReader } from '../sorting/read';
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

export interface Subcategories { list: SortList; zones: string[]; of: InGroups }
/** Read once for each request, like the files: every open proposal is made again for the list. */
const asked = new WeakMap<TypesReads, Map<string, Promise<Subcategories>>>();
export function subcategories(ws: Workspace, path: string, from?: TypesReads): Promise<Subcategories> {
  const read = async (): Promise<Subcategories> => { const { sorting, list } = await sharedReader(ws).now(); return { list, zones: sorting.zones, of: groupsIn(path, sorting, list) }; };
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
