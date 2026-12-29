// What the Sorting and Categories screens show. Read only: every change is a proposal (kinds.ts).
import { posix } from 'node:path';
import { changeFor, itemKey, markOf, pieces, sameTiers, wordsFor, type FamilySort, type ItemNow, type Named } from '@studio/core';
import type { FeatureTools } from '../api/features';
import { sortingAi } from '../ai/sorting';
import { bad, notFound } from '../api/errors';
import { withoutMarket, withoutSources } from '../api/subcategories';
import { lootPlaces } from './places';
import { sharedReader, type SortingNow } from './read';

/** Items of a family whose entries in the file say the same: what the screen needs to know of them, once. */
interface NowRow { category: string | null; tiers: string[]; aside: ItemNow['aside']; /** It has stock, so it is in the game. */ spawns: boolean; entries: number; names: string[] }
const together = (items: readonly ItemNow[]): NowRow[] => {
  const out = new Map<string, NowRow>();
  for (const i of items) { const spawns = (i.stock ?? 0) > 0; const key = JSON.stringify([i.category, i.tiers, i.aside, spawns]); const r = out.get(key); if (r) { r.names.push(i.name); r.entries += i.copies; } else out.set(key, { category: i.category, tiers: i.tiers, aside: i.aside, spawns, entries: i.copies, names: [i.name] }); }
  return [...out.values()];
};
const rowOf = ({ items, ...f }: FamilySort) => ({ ...f, now: together(items) });

/** Approved choices a file does not have (any more): after a mod update, or because the item had no stock when they were approved. What he approved, he chose himself. */
function lost(now: SortingNow) {
  type Row = { names: string[]; category: string | null; group: string | null; tiers: string[] | null; now: { category: string | null; tiers: string[] }; was: { category: string | null; tiers: string[] } };
  const files = new Map<string, { path: string; mod: string | null; back: Row[]; ready: Row[]; both: Row[] }>();
  for (const f of now.sorting.families) for (const i of f.items) {
    const d = now.decided.get(itemKey(i.path, i.name)); if (!d || !changeFor(i, { ...d, own: true })) continue;
    const same = (w: { category: string | null; tiers: string[] }) => w.category === i.category && sameTiers(w.tiers, i.tiers);
    const was = d.before[d.before.length - 1]!; const kind = !d.before.some(same) ? 'both' : d.wrote ? 'back' : 'ready';
    const file = files.get(i.path) ?? { path: i.path, mod: i.mod, back: [], ready: [], both: [] }; files.set(i.path, file);
    const row: Row = { names: [i.name], category: d.category, group: now.list.now(d.group), tiers: d.tiers, now: { category: i.category, tiers: i.tiers }, was };
    const twin = file[kind].find((r) => JSON.stringify({ ...r, names: [] }) === JSON.stringify({ ...row, names: [] })); if (twin) twin.names.push(i.name); else file[kind].push(row);
  }
  return [...files.values()];
}

export function routes({ route, ws, files, exclusive }: FeatureTools): void {
  const reader = sharedReader(ws, files); const read = () => exclusive(() => reader.now()); const ai = sortingAi(ws, files); // takes its turn, so nothing half saved is seen
  route('GET', '/api/sorting', async () => {
    const now = await read(); const { sorting, list } = now; const mods = sorting.families; const zone = new Set(sorting.zones);
    const entries = now.files.filter((f) => f.mod !== null).flatMap((f) => f.entries); const spawning = entries.filter((e) => (e.nominal?.value ?? 0) > 0);
    const right = new Set(sorting.zones.map((t) => t.toLowerCase())); const without = spawning.filter((e) => !e.tiers.some((t) => zone.has(t)));
    const claude = ai.over(now); const changed = now.fromFacts?.filter((c) => !now.decided.has(itemKey(c.path, c.name))) ?? null;
    return { body: {
      counts: { items: entries.length, files: now.files.filter((f) => f.mod !== null).length, spawning: spawning.length, noTier: without.length, misspelt: without.filter((e) => e.tiers.some((t) => right.has(t.toLowerCase()))).length, own: now.files.filter((f) => f.mod === null).reduce((n, f) => n + f.entries.length, 0) },
      mission: posix.dirname(now.names.path), zones: sorting.zones, tiers: [...now.names.tiers], categories: [...now.names.categories],
      families: mods.map(rowOf), claude: claude ?? {}, ...(claude ? {} : { claudeUnread: true }), own: sorting.ownFamilies, groups: list.groups, ammo: sorting.ammo(), lost: lost(now), unread: now.unread, unreadMods: now.unreadMods, elsewhere: withoutMarket(now), without: withoutSources(now), sources: now.sources, fromFacts: changed,
      changes: now.changes.map((c) => ({ id: c.change.id, at: c.at, batch: c.batch, said: c.said, counts: list.counts.has(c.change.id), undo: c.change.do === 'undo' })),
    } };
  });
  route('GET', '/api/sorting/why', async ({ q }) => {
    const id = q.get('family'); if (!id) throw bad('Say which family.');
    const now = await read(); const { sorting, published } = now; const why = sorting.why(id); if (!why) throw notFound('That family is not there any more. Load the screen again.');
    // ammunition as players see it, where the list names it
    const seen = (rounds: readonly string[]) => rounds.map((r) => published?.find(r)?.name ?? r); return { body: { ...why, ai: ai.why(now, id), match: why.match && { ...why.match, mine: seen(why.match.mine), theirs: seen(why.match.theirs) } } };
  });
  /** Words that a rule for these items could use: they have them in their names, and no other item has. A rule goes before everything Studio works out, so a word that others have too would take those along. */
  route('POST', '/api/sorting/words', async ({ body }) => {
    const names = body?.names; if (!Array.isArray(names) || !names.length || !names.every((n) => typeof n === 'string')) throw bad('Say which items.');
    const now = await read(); const mine = new Set(names as string[]);
    const all: Named[] = now.files.flatMap((f) => { const own = [...new Set(f.entries.flatMap((e) => e.name ?? []))]; const mark = f.mod === null ? '' : markOf(own); return own.map((name) => ({ name, mark })); });
    // the words as they stand between underscores, and without the number at their end: "SSMK4" and "SSMK5" are both "SSMK"
    const parts = (n: string) => [...new Set(n.split('_').flatMap((p) => [p.replace(/\d+$/, ''), p]))].filter((p) => p.length > 2 && !pieces(p).flat().every((t) => /^\d+$/.test(t)));
    return { body: { words: wordsFor(all.filter((x) => mine.has(x.name)), all.filter((x) => !mine.has(x.name)), parts) } };
  });
  route('GET', '/api/sorting/places', async () => ({ body: await lootPlaces(ws) }));
}
