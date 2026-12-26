// What the Loot files screen shows. Read only: every change is a proposal (kinds.ts).
import { sharedItems, sortItems, type TypesEntry } from '@studio/core';
import { bad, notFound } from '../api/errors';
import type { FeatureTools } from '../api/features';
import { OWN_MOD, sharedReader } from '../sorting/read';
import { carriedItems, keepPlaces } from './items';
import { onServer } from './kinds';
import { entriesBy, inOrder, newlyShared, readLoot } from './read';

/** The least sure first. */
const ORDER = ['unknown', 'low', 'medium', 'high'] as const;
const bare = (name: string): TypesEntry => ({ name, start: 0, end: 0, category: null, blankCategory: false, extraCategories: [], tiers: [], usages: [], userTiers: [], userUsages: [] });

export function routes({ route, ws, files, exclusive }: FeatureTools): void {
  keepPlaces(ws, files);
  route('GET', '/api/loot', async () => {
    const r = await exclusive(() => readLoot(ws)); const waits = new Set(['ready', 'look']);
    return { body: {
      mission: r.mission, core: { path: r.core.path, problem: r.core.problem, odd: r.core.doc?.odd ?? [] }, lines: r.now.lines, own: r.own,
      files: r.now.files.map((f) => ({ ...f, server: f.place ? onServer(r.mission, f.place) : null, /** Items that stand in a file the game reads already. */ shares: waits.has(f.status) ? newlyShared(r, [f.path]) : [] })),
      shared: sharedItems(inOrder(r)),
    } };
  });
  /** The items a player can carry that have no entry in any loot file, by the mod or game folder they come from. */
  route('GET', '/api/loot/items', async () => {
    const r = await exclusive(() => readLoot(ws)); const known = carriedItems(ws); const has = entriesBy(r); const by = new Map<string, { name: string; addon: string }[]>(); const mods = new Map<string, Map<string, number>>();
    const modOf = new Map(r.files.map((f) => [f.path, f.mod]));
    for (const [k, i] of known.items) {
      const at = has.get(k);
      if (at === undefined) { const l = by.get(i.from); if (l) l.push({ name: i.name, addon: i.addon }); else by.set(i.from, [{ name: i.name, addon: i.addon }]); continue; }
      const mod = modOf.get(at) ?? ''; const c = mods.get(i.from) ?? mods.set(i.from, new Map()).get(i.from)!; c.set(mod, (c.get(mod) ?? 0) + 1);
    }
    // a workshop mod is a number in the facts file. Its folder in the working copy is the one whose loot file has most of its items; for the game's own items that is the map's file, so no mod
    const named = (from: string) => [...(mods.get(from) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    return { body: { facts: known.state, unread: r.files.filter((f) => !f.entries).map((f) => ({ path: f.path, message: f.message ?? 'It could not be read.' })), categories: [...r.names.categories], tiers: [...r.names.tiers],
      from: [...by].map(([from, list]) => ({ from, mod: named(from), items: list.sort((a, b) => a.name.localeCompare(b.name, 'en')) })).sort((a, b) => b.items.length - a.items.length || a.from.localeCompare(b.from)) } };
  });
  const reader = sharedReader(ws, files);
  /** What each of these items is like, as if they stood in a loot file with nothing filled in: the closest item of the map, and the category and tiers the sorting gives them. */
  route('POST', '/api/loot/like', async ({ body }) => {
    const names: unknown = body?.names; if (!Array.isArray(names) || !names.length || !names.every((x): x is string => typeof x === 'string' && x !== '')) throw bad('Say which items.');
    const known = carriedItems(ws); const strange = names.find((x) => known.items.get(x.toLowerCase())?.name !== x); if (strange !== undefined) throw notFound(`"${strange}" is not an item of the game or of your mods that a player can carry.`);
    const { r, now } = await exclusive(async () => ({ r: await readLoot(ws), now: await reader.now() })); const map = new Map((r.docs.get(r.base ?? '')?.doc.entries ?? []).filter((e) => !e.locked).map((e) => [e.name, e]));
    const s = sortItems({ ...now.input, files: [...now.input.files.filter((f) => f.mod === null), { path: r.own.path, mod: OWN_MOD, entries: [...new Set(names)].map(bare) }] });
    return { body: { rows: s.families.map((f) => {
      // its parent item, or the closest one when that is close at all: how sure is what is said of that item, never of the category alone
      const m = s.why(f.id)?.match; const parent = f.how === 'parent' && f.based !== null && map.has(f.based) ? f.based : null; const like = parent ?? (m && m.sure !== 'unknown' && map.has(m.to) ? m.to : null); const e = like === null ? undefined : map.get(like)!;
      const sure = like === null ? 'unknown' : ORDER.find((x) => x === f.kindSure || x === (parent === null ? m!.sure : f.tiersSure))!;
      return { name: f.name, names: f.items.map((i) => i.name), like, sure: sure === 'unknown' && like !== null ? 'low' : sure, category: f.category ?? e?.category ?? null, tiers: f.tiers ?? (e?.tiers.length ? e.tiers : null) };
    }) } };
  });
}
