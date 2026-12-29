// Reads everything the sorting engine needs from the working copy and from the two sources of facts, runs it, and keeps the answer until one of them changes. Read only.
import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { compareSorting, isForNew, listNow, OWN_PLACE, parseMarketCategory, parseOlderTiers, parseTypes, sha256Hex, sortItems, zonesOf, type ItemFact, type ItemList, type LimitsDoc, type OlderTiers, type SortFile, type SortInput, type SortList, type Sorting } from '@studio/core';
import { exampleLimits, missionLimits, otherMap } from '../api/missions';
import { classify, noteUnread, type Workspace } from '../api/workspace';
import { unprocessable } from '../api/errors';
import { gitText } from '../batch/git';
import { readFacts } from '../lookup/facts-file';
import { knownItem, noFacts, readItemList, type LookupFiles, type SourceState } from '../lookup/items';
import { contentStamp, fileStamp, isThere } from '../lookup/stamp';
import { decisions, sortingState, type Decision, type PastChange } from './state';

export interface Names { path: string; categories: ReadonlySet<string>; tiers: ReadonlySet<string>; limits: LimitsDoc }
export interface SortingNow {
  /** What the sorting was worked out from, for a part that asks something more of the same facts. Never changed. */ input: SortInput;
  sorting: Sorting; list: SortList; changes: PastChange[]; names: Names; files: SortFile[]; decided: Map<string, Decision>;
  /** Loot files that could not be read, with the reason. */ unread: { path: string; message: string; /** One of the map itself: which tiers are places, and what a mod's item is like, is not known then (F-688). */ own?: true }[]; /** The mods they belong to, whose numbers are too low then. */ unreadMods: string[];
  /** Market files that could not be read, with the reason. Their names say what an item is, so without one an item can be in another subcategory (F-696). */ unreadMarket: { path: string; message: string }[];
  /** What is wrong with the item facts file or brazzblood's list, when it is there and cannot be used, whatever the reason: without it an item can be in another subcategory too (F-693). */ unusable: string[];
  sources: { facts: SourceState; list: SourceState; /** The older tier numbers; missing while there is no such file and no mod seems to need one. */ older?: SourceState }; /** What another server publishes, when it is there. */ published: ItemList | null;
  /** What the item facts changed, against the same sorting without them; null while there are none. */ fromFacts: ReturnType<typeof compareSorting> | null;
}

/** What Studio's own loot file, for items that have no entry in any other, is called beside the mods. */
export const OWN_MOD = 'Added by Studio';
/** The mod a loot file belongs to: its folder under mods/, or the name of the file; for a file of another map the name of that map. Null for the files of the map itself, which lie in the folder of its limits file, as Studio's own one does. */
export function modOfFile(path: string, mission: string): string | null {
  if (path.startsWith(`${mission}/`)) return path.slice(mission.length + 1).toLowerCase() === `${OWN_PLACE.folder}/${OWN_PLACE.file}`.toLowerCase() ? OWN_MOD : null;
  const map = otherMap(path, mission); if (map !== null) return map;
  const parts = path.split('/'); const at = parts.findIndex((p) => p.toLowerCase() === 'mods');
  return at >= 0 && parts.length > at + 2 ? parts[at + 1]! : posix.basename(path).replace(/\.xml$/i, '');
}

/** The names the map defines. Without them nothing can be suggested: Studio never makes one up. */
export async function namesOf(ws: Workspace): Promise<Names> {
  const all = await ws.list(); const files = missionLimits(all, ws.workDir), examples = exampleLimits(all, ws.workDir);
  if (files.length !== 1) throw unprocessable('no-limits', files.length ? `The working copy has more than one cfglimitsdefinition.xml (${files.join(', ')}), so Studio does not know which map to sort for.` : `The working copy has no cfglimitsdefinition.xml${examples.length ? ' of a map' : ''}, so Studio does not know which categories and tiers the map has.${examples.length ? ` The one in ${posix.dirname(examples[0]!)} came with a mod, and the game does not read it. Copy the one from the folder of your map on the server.` : ''}`);
  const own = await ws.limitsFor(files[0]!); const found = own.missing === undefined ? own : null;
  if (!found?.doc.categories.size || !found.doc.values.size) throw unprocessable('no-limits', `${files[0]} could not be read, so Studio does not know which categories and tiers the map has: ${found?.doc.issues[0]?.message ?? 'it names none'}`);
  return { path: files[0]!, categories: found.doc.categories, tiers: found.doc.values, limits: found.doc };
}

const shared = new WeakMap<Workspace, SortingReader>();
/**
 * The one reader of a working copy. Working all of it out takes a second or more, so the parts that rest on the sorting (stock, prices) share its answer.
 * The routes give it the files with the facts when Studio starts; a proposal is made without those at hand, and asks with the working copy alone.
 */
export function sharedReader(ws: Workspace, files?: LookupFiles): SortingReader {
  const there = shared.get(ws); if (there) return there;
  if (!files) throw new Error('The sorting part of Studio has not started, so it is not known where the item facts are.');
  const reader = new SortingReader(ws, files); shared.set(ws, reader); return reader;
}

/** What an older version of the map called its tiers, for the items whose mod still uses those (core, older.ts). It lies in Studio's own folder, from the data folder, and is only read. */
export const OLDER_TIERS = 'studio/older-tiers.json';

export class SortingReader {
  private last: { key: string; now: SortingNow } | null = null;
  /** Being worked out just now: who asks the same meanwhile gets that answer. */ private busy: { key: string; now: Promise<SortingNow> } | null = null;
  private readonly olderPath: string;
  constructor(private ws: Workspace, private files: LookupFiles) { this.olderPath = join(ws.repoRoot, OLDER_TIERS); }

  async now(): Promise<SortingNow> {
    const now = await this.newest(); const { facts, list, older } = now.sources; const { factsPath, itemListPath } = this.files; // what is worked out without one of these can be different, and that is no change of anything (F-685)
    for (const [state, path] of [[facts, factsPath], [list, itemListPath], [older, this.olderPath]] as const) if (path && state?.ok === false && state.unread) noteUnread(path);
    for (const m of now.unreadMarket) noteUnread(m.path);
    return now;
  }
  private async newest(): Promise<SortingNow> {
    const { ws, files } = this; const all = await ws.list(); const names = await namesOf(ws);
    const wanted = all.filter((f) => ['types', 'market-category'].includes(classify(f))); const bufs = await Promise.all(wanted.map((f) => ws.read(f)));
    const head = (await gitText(ws.repoRoot, ['rev-parse', 'HEAD'])).trim(); // the owner's decisions are in Git
    const key = sha256Hex(Buffer.from(JSON.stringify([head, names.path, sha256Hex(await ws.read(names.path)), fileStamp(files.factsPath), contentStamp(files.itemListPath), contentStamp(this.olderPath), wanted.map((f, i) => [f, sha256Hex(bufs[i]!)])])));
    if (this.last?.key === key && !this.readableNow(this.last.now)) return this.last.now;
    if (this.busy?.key === key) return this.busy.now;
    const busy = { key, now: this.workOut(names, wanted, bufs) }; this.busy = busy;
    try { const now = await busy.now; this.last = { key, now }; return now; } finally { if (this.busy === busy) this.busy = null; }
  }

  private async workOut(names: Names, wanted: readonly string[], bufs: readonly Uint8Array[]): Promise<SortingNow> {
    const { ws, files } = this;
    const mission = posix.dirname(names.path); const loot: SortFile[] = []; const unread: SortingNow['unread'] = [], unreadMarket: SortingNow['unreadMarket'] = []; const market = new Map<string, string>();
    wanted.forEach((path, i) => {
      if (classify(path) === 'types') {
        const doc = parseTypes(bufs[i]!);
        if (doc.ok) loot.push({ path, mod: modOfFile(path, mission), entries: doc.entries }); else unread.push({ path, message: doc.issues[0]?.message ?? 'It could not be read.', ...(modOfFile(path, mission) === null ? { own: true as const } : {}) });
        return;
      }
      const name = posix.basename(path).replace(/\.json$/i, '');
      if (isForNew(name)) return; // Studio put its items there itself, by this very sorting: that is no second source for it (F-386)
      const doc = parseMarketCategory(bufs[i]!); if (!doc.ok) unreadMarket.push({ path, message: doc.issues[0]?.message ?? 'It could not be read.' });
      for (const it of doc.items) for (const n of [it.className, ...it.variants]) if (!market.has(n.toLowerCase())) market.set(n.toLowerCase(), name);
    });
    const state = await sortingState(ws.repoRoot); const list = listNow(state.changes.map((c) => c.change), names.categories); const decided = decisions(state, list);
    const published = readItemList(files.itemListPath); const facts = readAllFacts(files); const older = readOlder(this.olderPath, zonesOf(loot.flatMap((f) => (f.mod === null ? f.entries : [])), names.tiers));
    const input: SortInput = { files: loot, categories: names.categories, tiers: names.tiers, list, published: published.list, factsOf: (n) => facts.by.get(n.toLowerCase()) ?? [], market, chosen: decided, older: older.older };
    const sorting = sortItems(input); const olderState = older.state ?? missesOlder(sorting, this.olderPath);
    return {
      input, sorting, list, changes: state.changes, names, files: loot, decided, unread, unreadMarket, unusable: [[facts.state, files.factsPath] as const, [published.state, files.itemListPath] as const].flatMap(([s, path]) => (!s.ok && isThere(path) ? [s.message] : [])), unreadMods: [...new Set(unread.flatMap((u) => modOfFile(u.path, mission) ?? []))], sources: { facts: facts.state, list: published.state, ...(olderState ? { older: olderState } : {}) }, published: published.list,
      fromFacts: facts.by.size ? compareSorting(sortItems({ ...input, factsOf: () => [] }), sorting) : null,
    };
  }

  /** A source that is there but could not be read last time (on Windows a file cannot be read while it is copied or looked through by the virus scanner) can be read now, though nothing about the file changed. */
  private readableNow({ sources, sorting }: SortingNow): boolean {
    const { files, olderPath } = this; const { older } = sources; const waits = (ok: boolean, path: string | undefined) => !ok && isThere(path);
    return (waits(sources.facts.ok, files.factsPath) && readAllFacts(files).state.ok) || (waits(sources.list.ok, files.itemListPath) && readItemList(files.itemListPath).state.ok)
      || (older?.ok === false && waits(older.ok, olderPath) && !sameState(readOlder(olderPath, new Set(sorting.zones)).state, older)); // or there is another reason now why it cannot be used
  }
}

function readAllFacts(files: LookupFiles): { state: SourceState; by: Map<string, ItemFact[]> } {
  const by = new Map<string, ItemFact[]>(); if (!isThere(files.factsPath)) return { state: { ok: false, message: noFacts(files, "nothing is known from the mods' own files") }, by };
  try { for (const f of readFacts(files.factsPath!)) { const k = f.classname.toLowerCase(); const l = by.get(k); if (l) l.push(f); else by.set(k, [f]); } return { state: { ok: true }, by }; }
  catch {
    // what is wrong with it, and what to do, in the words the rest of Studio uses for it
    const said = knownItem(files, '').sources.mods; return { state: said.ok ? { ok: false, message: 'The item facts file could not be read.', unread: true } : said, by: new Map() };
  }
}

const sameState = (a: SourceState | null, b: SourceState): boolean => a !== null && a.ok === b.ok && (a.ok || b.ok || a.message === b.message);
/** `state` is null while there is no such file. */
/* While no place is known, the map's own loot file could not be read, and that is said already. */
function readOlder(path: string, zones: ReadonlySet<string>): { state: SourceState | null; older: OlderTiers | null } {
  if (!isThere(path)) return { state: null, older: null };
  const no = (why: string, unread?: true) => ({ state: { ok: false as const, ...(unread ? { unread } : {}), message: `The file with older tier numbers (${path}) could not be used: ${why} Until then Studio does not suggest today's tiers for the mods that need it.` }, older: null });
  try {
    const r = parseOlderTiers(readFileSync(path)); if (!r.ok) return no(r.message, true);
    for (const [old, now] of r.older.tiers) { const not = now.find((t) => zones.size > 0 && !zones.has(t)); if (not !== undefined) return no(`it says that ${old} is ${not} today, and the map has no place with that name.`); }
    return { state: { ok: true }, older: r.older };
  } catch { return no('it could not be read just now. Is it still being copied? Load this screen again in a moment.', true); }
}

/** A mod that names tiers the map does not have was made for another map, or another version of it: then its other numbers may mean other places too, and without the file nobody would know. */
function missesOlder(sorting: Sorting, path: string): SourceState | null {
  const by = new Map<string, Set<string>>(); for (const f of sorting.families) for (const i of f.items) for (const t of i.undefinedTiers) if (i.respelt[t] === undefined) by.set(f.mod ?? f.path, (by.get(f.mod ?? f.path) ?? new Set()).add(t));
  if (!by.size) return null; const who = [...by].map(([mod, tiers]) => `${mod} (${[...tiers].join(', ')})`).join(', ');
  return { ok: false, message: `Some loot files name tiers that the map does not have: ${who}. They may use the numbers of an older version of the map, so their other tiers may be wrong too. Studio can suggest today's numbers with a file that translates them. Best before you approve their tiers, put it here: ${path}` };
}
