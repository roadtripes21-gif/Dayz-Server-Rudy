// What the two loot screens show. Read only: every change is a proposal (kinds.ts).
import { isLootLine, lineKey, LOOT_FOLDER, OWN_PLACE, sharedItems, sortItems, type Place, type TypesEntry } from '@studio/core';
import type { FeatureTools } from '../api/features';
import { OWN_MOD, sharedReader } from '../sorting/read';
import { carriedItems, keepPlaces } from './items';
import { onServer } from './kinds';
import { managedChanges } from '../batch/git';
import { clashesOf, entriesBy, inOrder, isMarked, readLoot, type LootRead } from './read';
import { recordOfLines } from './record';

/** The least sure first. */
const ORDER = ['unknown', 'low', 'medium', 'high'] as const;
const bare = (name: string): TypesEntry => ({ name, start: 0, end: 0, category: null, blankCategory: false, extraCategories: [], tiers: [], usages: [], userTiers: [], userUsages: [] });
/** How long the game keeps an item, in seconds, from the text of its entry: nothing else in Studio needs it. */
const lifetime = (buf: Uint8Array, e: TypesEntry): number | null => { const m = /<lifetime>\s*(\d+)\s*<\/lifetime>/.exec(new TextDecoder().decode(buf.subarray(e.start, e.end))); return m ? Number(m[1]) : null; };

/** `canStop`: the lines Studio takes out when he asks: its own, and those for its folder. Not the line of its own loot file while that is there, nor one for a file that is named as something else than loot. With damaged records only its folder is certain, and a line of which he may have approved the file is left alone. */
async function known(r: LootRead, repoRoot: string, workDir: string): Promise<{ canStop: boolean[]; /** The way out that Export names for a line whose file is gone (unplaced.ts): he approved it, Studio can take it out, and nothing is waiting to be saved in Git, because the save would be refused then. */ stands: boolean[]; tookOut: (l: Place) => boolean; unread: string | null }> {
  let unread: string | null = null; const { wrote, tookOut, stands } = await recordOfLines(repoRoot).catch((e: Error) => { unread = e.message; return { wrote: () => false, tookOut: () => false, stands: () => false }; }); const own = lineKey(OWN_PLACE.folder, OWN_PLACE.file);
  const canStop = r.now.lines.map((l) => { const key = lineKey(l.folder, l.file); return key !== null && l.how !== 'no records' && !r.now.lines.some((x) => !isLootLine(x) && lineKey(x.folder, x.file) === key) && !(key === own && r.own.there) && (key.startsWith(`${LOOT_FOLDER}/`) || wrote(l)); });
  const may = r.now.lines.map((l, i) => canStop[i]! && l.how === 'missing' && r.core.path !== null && !r.core.problem && lineKey(l.folder, l.file) !== own && stands(r.core.path, l)); const saved = !may.includes(true) || !(await managedChanges(repoRoot, [workDir])).length;
  return { tookOut, unread, canStop, stands: may.map((m) => m && saved) };
}

export function routes({ route, ws, files, exclusive }: FeatureTools): void {
  keepPlaces(ws, files);
  route('GET', '/api/loot', async () => {
    const { r, k } = await exclusive(async () => { const r = await readLoot(ws); return { r, k: await known(r, ws.repoRoot, ws.workDir) }; }); const clashes = clashesOf(r);
    const map = new Set((r.docs.get(r.base ?? '')?.doc.entries ?? []).map((e) => e.name.toLowerCase())); const entries = new Map(r.files.map((f) => [f.path, f.base ? [] : [...new Map((f.entries ?? []).map((e) => [e.name.toLowerCase(), e.name])).values()]]));
    return { body: {
      mission: r.mission, core: { path: r.core.path, problem: r.core.problem, known: r.core.doc !== null, odd: r.core.doc?.odd ?? [] }, /** Why Studio's own records cannot be read now: then it does not know which lines are its own, which files he approved, or which he had it stop. */ unread: k.unread, lines: r.now.lines.map((l, i) => ({ ...l, canStop: k.canStop[i]!, stands: k.stands[i]! })), own: r.own,
      files: r.now.files.map((f) => ({ ...f, server: f.place ? onServer(r.mission, f.place) : null, /** Its items that the map's own file has too. */ inMap: entries.get(f.path)!.filter((n) => map.has(n.toLowerCase())),
        /** Other files, not the map's, with some of the same items: Studio adds no line for both. */ clashes: clashes.get(f.path) ?? [], /** He had Studio take its line out before. */ stopped: f.line === null && f.place !== null && k.tookOut(f.place) })),
      shared: sharedItems(inOrder(r)),
    } };
  });
  const reader = sharedReader(ws, files);
  /**
   * The items a player can carry that have no entry in any loot file, by the mod or game folder they come from, in families that get the same entry; and the items of the map such an entry can be written
   * like. What each is like is worked out as if it stood in a loot file with nothing filled in.
   */
  route('GET', '/api/loot/items', async () => {
    const { r, now } = await exclusive(async () => ({ r: await readLoot(ws), now: await reader.now() })); const carried = carriedItems(ws); const has = entriesBy(r); const by = new Map<string, string[]>(); const mods = new Map<string, Map<string, number>>();
    const modOf = new Map(r.files.map((f) => [f.path, f.mod]));
    for (const [key, i] of carried.items) {
      const at = has.get(key); if (at === undefined) { const l = by.get(i.from); if (l) l.push(i.name); else by.set(i.from, [i.name]); continue; }
      const mod = modOf.get(at) ?? ''; const c = mods.get(i.from) ?? mods.set(i.from, new Map()).get(i.from)!; c.set(mod, (c.get(mod) ?? 0) + 1);
    }
    // a workshop mod is a number in the facts file, and a mod in the server's own folder begins with @. What is neither is a folder of the game, and so is the one most items of the map's file come from
    const home = [...mods].map(([from, c]) => ({ from, n: c.get('') ?? 0 })).sort((a, b) => b.n - a.n)[0]; const isGame = (from: string) => !/^(@|\d+$)/.test(from) || (!!home?.n && home.from === from);
    // its folder in the working copy is the one whose loot file has most of its items
    const named = (from: string) => [...(mods.get(from) ?? [])].filter(([mod]) => mod !== '' && mod !== OWN_MOD).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const base = r.docs.get(r.base ?? ''); const map = new Map((base?.doc.entries ?? []).filter((e) => !e.locked).map((e) => [e.name, e]));
    const s = sortItems({ ...now.input, files: [...now.input.files.filter((f) => f.mod === null), ...[...by].map(([from, names]) => ({ path: `${r.own.path}/${from}`, mod: OWN_MOD, entries: names.map(bare) }))] });
    const families = (from: string) => s.families.filter((f) => f.path === `${r.own.path}/${from}`).map((f) => {
      // its parent item, or the closest one when that is close at all: how sure is what is said of that item, never of the category alone
      const m = s.why(f.id)?.match; const parent = f.how === 'parent' && f.based !== null && map.has(f.based) ? f.based : null; const like = parent ?? (m && m.sure !== 'unknown' && map.has(m.to) ? m.to : null); const e = like === null ? undefined : map.get(like)!;
      const sure = like === null ? 'unknown' : ORDER.find((x) => x === f.kindSure || x === (parent === null ? m!.sure : f.tiersSure))!;
      return { name: f.name, names: f.items.map((i) => i.name), like, sure: sure === 'unknown' && like !== null ? 'low' : sure, category: f.category ?? e?.category ?? null, tiers: f.tiers ?? (e?.tiers.length ? e.tiers : null) };
    });
    return { body: {
      facts: carried.state, unread: r.files.filter((f) => !f.entries).map((f) => ({ path: f.path, message: f.message ?? 'It could not be read.', ...(f.path === r.base ? { own: true as const } : {}) })), problem: r.core.problem ?? (!r.base ? `The mission folder ${r.mission} has no db/types.xml, so there is no entry to write a new one like.` : base?.doc.ok ? null : `${r.base} cannot be read, so there is no entry to write a new one like.`),
      own: r.own.path.slice(r.mission.length + 1), ownRead: r.now.files.some((f) => f.path === r.own.path && f.line !== null), categories: [...r.names.categories], tiers: [...r.names.tiers], zones: s.zones,
      map: [...map.values()].map((e) => ({ name: e.name, category: e.category, tiers: e.tiers, usages: e.usages, lifetime: lifetime(base!.buf, e), nominal: e.nominal?.value ?? null, marked: isMarked(base!.buf, e) })).sort((a, b) => a.name.localeCompare(b.name, 'en')),
      from: [...by].map(([from, names]) => ({ from, game: isGame(from), mod: isGame(from) ? null : named(from), items: names.length, families: families(from) })).sort((a, b) => b.items - a.items || a.from.localeCompare(b.from)),
    } };
  });
}
