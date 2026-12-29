// Reads the working copy (server-copy/). Read-only: nothing here writes. Files are classified by folder and file
// name conventions of the Expansion layout, then parsed by the core parsers, which decide from the content whether
// a file is safe to edit (GR-099).
import { AsyncLocalStorage } from 'node:async_hooks';
import { readdir, readFile, stat, lstat } from 'node:fs/promises';
import { join, posix } from 'node:path';
import {
  parseTypes, parseLimits, checkTypesNames, parseMarketCategory, parseMarketSettings, parseTraderZone, parseTradersMap, parseTrader, profileBytes, sha256Hex, isExchangeCategory, marketIndexOf, type MarketIndex,
  type TypesDoc, type LimitsDoc, type MarketCategoryDoc, type MarketSettingsDoc, type TraderZoneDoc, type TradersMapDoc, type TraderDoc, type Issue,
} from '@studio/core';
import { checkManagedPath } from '../batch/paths';
import { bad, CouldNotLook, isHeld, notFound } from './errors';
import { gameMaps, mapFiles, mapOf, serverKeeps, type GameMap } from './missions';

/** A file modified less than this long before the index was built could still change without its size or time changing (file times are coarse: a few milliseconds on ext4, about 16 on NTFS, so this is a wide margin). */
const RACY_MS = 500;

export type FileKind = 'types' | 'market-category' | 'market-settings' | 'trader-zone' | 'traders-map' | 'trader' | 'other';
export interface FileInfo {
  path: string; kind: FileKind; ok: boolean | null; issues: string[];
  eol?: string; hasBom?: boolean; sha256?: string; bytes?: number;
}

export function classify(rel: string): FileKind {
  const lower = rel.toLowerCase();
  const parts = lower.split('/');
  const base = parts[parts.length - 1]!;
  const dirs = parts.slice(0, -1);
  if (base === 'traders.map') return 'traders-map';
  if (base.endsWith('.xml')) return /types[^/]*\.xml$/.test(base) && !/spawnabletypes/.test(base) ? 'types' : 'other';
  if (base.endsWith('.json')) {
    if (base === 'marketsettings.json') return 'market-settings';
    if (dirs.includes('market')) return 'market-category';
    if (dirs.includes('traderzones')) return 'trader-zone';
    if (dirs.includes('traders')) return 'trader';
  }
  return 'other';
}

/** By its documents, Expansion reads every .map file in its folder for traders, whatever the name; Studio reads only traders.map. While there is another, nobody can say that a trader stands nowhere (F-629). */
export const otherTraderMap = (rel: string): boolean => /(^|\/)traders\/[^/]+\.map$/i.test(rel) && classify(rel) !== 'traders-map';

/**
 * Every file whose content, or only its being there, can change what Studio says: the settings files, the zones of a map, and a .map file that can place traders. Export names each of these that Git passes over,
 * so a part of Studio that starts to go by another kind of file adds it here (Codex X-12 of 29 December).
 */
export const studioGoesBy = (listed: readonly string[], workDir: string): string[] => { const zones = new Set(mapFiles(listed, workDir, 'areaflags.map')); return listed.filter((p) => classify(p) !== 'other' || /\.(xml|json)$/i.test(p) || otherTraderMap(p) || zones.has(p)); };

const noted = new AsyncLocalStorage<Set<string>>();
/** Does something, and keeps in `held` which files could not be opened meanwhile. A part of Studio that goes on without such a file cannot give an answer that stands, also when it says nothing of it itself (F-685). */
export const noting = <T>(held: Set<string>, what: () => Promise<T>): Promise<T> => noted.run(held, what);
/** For a file that is not read by a Workspace: Studio's own, beside the working copy. */
export const noteUnread = (path: string): void => { noted.getStore()?.add(path); };

const msgs = (issues: Issue[]) => issues.map((i) => i.message);
async function walk(abs: string, rel: string, out: string[]): Promise<void> {
  for (const e of await readdir(abs, { withFileTypes: true })) {
    const r = posix.join(rel, e.name);
    if (e.isDirectory()) await walk(join(abs, e.name), r, out);
    else if (e.isFile()) out.push(r);
  }
}

export class Workspace {
  constructor(public repoRoot: string, public workDir: string) {}

  /** A client-supplied path: relative, inside the working copy, and of the expected kind. */
  path(rel: unknown, kind: FileKind): string {
    if (typeof rel !== 'string') throw bad('A file path is needed.');
    try { checkManagedPath(rel, [this.workDir]); } catch { throw bad(`"${rel}" is not a file inside the working copy.`); }
    if (serverKeeps(rel, this.workDir)) throw bad(`"${rel}" is a file that the running server keeps for itself, so Studio does not read or change it.`);
    if (classify(rel) !== kind) throw bad(`"${rel}" is not a ${kind.replace('-', ' ')} file.`);
    return rel;
  }
  async read(rel: string): Promise<Uint8Array> {
    try { return new Uint8Array(await readFile(join(this.repoRoot, rel))); } catch (e) {
      const code = (e as NodeJS.ErrnoException).code ?? 'unknown';
      if (code === 'ENOENT') throw notFound(`The file ${rel} was not found in the working copy.`);
      const text = `The file ${rel} could not be opened (${code}). Another program may be using it. Close it and try again.`; if (!isHeld(code)) throw notFound(text);
      noteUnread(rel); throw new CouldNotLook(rel, text);
    }
  }
  async sha(rel: string): Promise<string> { return sha256Hex(await this.read(rel)); }
  /** T5: is anything at this path? Only a proven absence (ENOENT) is "no": what cannot be looked at counts as there. */
  async exists(rel: string): Promise<boolean> {
    try { return await this.isThere(rel); } catch { return true; }
  }
  /** As `exists`, but what could not be looked at just now is said (F-685). */
  async isThere(rel: string): Promise<boolean> {
    try { await lstat(join(this.repoRoot, rel)); return true; } catch (e) {
      const { code } = e as NodeJS.ErrnoException; if (isHeld(code)) throw new CouldNotLook(rel, `Studio could not look at ${rel} (${code}).`); return code !== 'ENOENT';
    }
  }

  /** Every file there is, also what the running server keeps for itself. */
  async everything(): Promise<string[]> {
    const out: string[] = [];
    await walk(join(this.repoRoot, this.workDir), this.workDir, out);
    return out.sort();
  }
  /** The files Studio goes by. Nothing reads another one, so Export has to answer for these and no others (missions.ts). */
  async list(): Promise<string[]> { return (await this.everything()).filter((p) => !serverKeeps(p, this.workDir)); }
  async scan(): Promise<FileInfo[]> {
    const rows: FileInfo[] = [];
    for (const p of await this.list()) {
      const kind = classify(p);
      if (kind === 'other' || kind === 'trader') { rows.push({ path: p, kind, ok: null, issues: [] }); continue; }
      const buf = await this.read(p);
      const pr = profileBytes(buf);
      const parsed = this.parse(kind, buf);
      rows.push({ path: p, kind, ok: parsed.ok, issues: msgs(parsed.issues), eol: pr.eol, hasBom: pr.hasBom, sha256: pr.sha256, bytes: buf.length });
    }
    return rows;
  }
  parse(kind: FileKind, buf: Uint8Array): { ok: boolean; issues: Issue[] } {
    switch (kind) {
      case 'types': return parseTypes(buf);
      case 'market-category': return parseMarketCategory(buf);
      case 'market-settings': return parseMarketSettings(buf);
      case 'trader-zone': return parseTraderZone(buf);
      case 'traders-map': return parseTradersMap(buf);
      default: return { ok: true, issues: [] };
    }
  }

  async types(rel: string): Promise<{ buf: Uint8Array; doc: TypesDoc }> { const buf = await this.read(rel); return { buf, doc: parseTypes(buf) }; }
  /**
   * The category, usage and tier names the server defines, from the files themselves (D-016). A file in the folder of a map goes by the list of that map and no other: without one, `missing` says so and nobody knows
   * its names (Codex X-4 of 29 December). A file elsewhere, such as a mod's, goes by the only list there is. Never the example a mod brings.
   */
  async limitsFor(typesPath: string): Promise<{ path: string; userPath: string | null; doc: LimitsDoc; missing?: undefined } | { missing: string }> {
    const maps = gameMaps(await this.list(), this.workDir); const own = mapOf(typesPath, maps, this.workDir); const all = maps.filter((m) => m.limits !== undefined); const map: GameMap | undefined = own ?? (all.length === 1 ? all[0] : undefined);
    if (map?.limits === undefined) return { missing: own ? `The map in ${own.dir} has no cfglimitsdefinition.xml of its own` : all.length ? 'There is more than one map, and it is not known which of them this file is for' : 'No cfglimitsdefinition.xml was found in the working copy' };
    const user = map.userLimits; return { path: map.limits, userPath: user ?? null, doc: parseLimits(await this.read(map.limits), user === undefined ? undefined : await this.read(user)) };
  }
  /**
   * MarketSettings.json. A mod can bring an example of it, so it is only taken as the server's own when it is the only one and it lies where a server keeps its own: in the
   * `settings` folder beside the `traders` or `traderzones` folder (so on the reference server, and so in the working copy). Otherwise nobody knows which one the server reads:
   * `unsure` names what was found, and no number of the wrong one is shown or changed (F-623).
   */
  async settings(): Promise<{ path: string; buf: Uint8Array; doc: MarketSettingsDoc; unsure?: undefined } | { unsure: string[] } | null> {
    const listed = await this.list(); const all = listed.filter((f) => classify(f) === 'market-settings');
    const p = all[0];
    if (!p) return null;
    const folder = posix.dirname(p).toLowerCase(); const root = `${posix.dirname(folder)}/`; // Windows file names ignore case
    const beside = listed.some((f) => ['trader', 'trader-zone'].includes(classify(f)) && [`${root}traders`, `${root}traderzones`].includes(posix.dirname(f).toLowerCase()));
    if (all.length > 1 || posix.basename(folder) !== 'settings' || !beside) return { unsure: all };
    const buf = await this.read(p);
    return { path: p, buf, doc: parseMarketSettings(buf) };
  }
  async zone(rel: string): Promise<{ buf: Uint8Array; doc: TraderZoneDoc }> { const buf = await this.read(rel); return { buf, doc: parseTraderZone(buf) }; }
  async tradersMap(rel: string): Promise<{ buf: Uint8Array; doc: TradersMapDoc }> { const buf = await this.read(rel); return { buf, doc: parseTradersMap(buf) }; }
  /** All market category files, in a stable order (needed together to find items and variants). */
  async marketDocs(): Promise<{ paths: string[]; bufs: Uint8Array[]; docs: MarketCategoryDoc[] }> {
    const paths = (await this.list()).filter((f) => classify(f) === 'market-category');
    const bufs = await Promise.all(paths.map((p) => this.read(p)));
    return { paths, bufs, docs: bufs.map((b) => parseMarketCategory(b)) };
  }
  /** What the trader-offer planner needs to know about the Market: category file names, class names, prices and the currency flag. */
  async marketIndex(opts: { verify?: boolean } = {}): Promise<MarketIndex> {
    // Statuses are worked out on every list call and replan each open trader-offer proposal (F-141), so the parsed index is kept.
    // It is reused only while it can be shown to be the same: first by the files' size and modified time, but only when every file
    // was already older than RACY_MS when the index was built (a rewrite inside one timestamp tick could keep size and time);
    // otherwise by the path and SHA-256 of every Market file. The size/time shortcut is for the cheap list view only: with
    // `verify: true` (approve, apply; F-141 round 2) the files are always read and their hashes compared, never the shortcut.
    const builtAt = Date.now();
    const paths = (await this.list()).filter((f) => classify(f) === 'market-category');
    const stats = await Promise.all(paths.map((p) => stat(join(this.repoRoot, p)).catch(() => null)));
    const sig = JSON.stringify(paths.map((p, i) => [p, stats[i]?.size ?? -1, stats[i]?.mtimeMs ?? -1, stats[i]?.ino ?? -1]));
    const memo = this.indexMemo;
    if (!opts.verify && memo && memo.sig === sig && memo.settled) return memo.index;
    const bufs = await Promise.all(paths.map((p) => this.read(p)));
    const key = JSON.stringify(paths.map((p, i) => [p, sha256Hex(bufs[i]!)]));
    const settled = stats.every((st) => st !== null && builtAt - st.mtimeMs > RACY_MS);
    if (memo?.key === key) { this.indexMemo = { ...memo, sig, settled }; return memo.index; }
    const docs = bufs.map((b) => parseMarketCategory(b));
    const index = marketIndexOf(docs.flatMap((d, i) => (d.ok ? [{
      name: posix.basename(paths[i]!).replace(/\.json$/i, ''), path: paths[i]!, exchange: isExchangeCategory(bufs[i]!),
      items: d.items.map((it) => ({ className: it.className, min: it.min?.value ?? null, max: it.max?.value ?? null })),
    }] : [])), docs.flatMap((d, i) => (d.ok ? [] : [posix.basename(paths[i]!).replace(/\.json$/i, '')])));
    this.indexMemo = { sig, key, settled, index };
    return index;
  }
  private indexMemo: { sig: string; key: string; settled: boolean; index: MarketIndex } | null = null;
  /** Every traders.map in the working copy; null while another file can place traders too. */
  async tradersMaps(): Promise<TradersMapDoc[] | null> { const listed = await this.list(); return listed.some(otherTraderMap) ? null : Promise.all(listed.filter((f) => classify(f) === 'traders-map').map(async (f) => (await this.tradersMap(f)).doc)); }
  /** Every trader file, read only. */
  async traderDocs(): Promise<{ path: string; doc: TraderDoc }[]> {
    const paths = (await this.list()).filter((f) => classify(f) === 'trader');
    return Promise.all(paths.map(async (path) => ({ path, doc: parseTrader(await this.read(path)) })));
  }
  /** Names found in any types file (lower case), and the names that appear twice in one of them (never edited). */
  /** Every types entry name (lower case), the names listed twice, and (T3) the first types file, in listing order, that lists each name. */
  async allTypesNames(): Promise<{ names: Set<string>; duplicates: string[]; fileOf: Map<string, string>; /** Types files that cannot be read: a name that is missing here can be in one of them. */ unread: string[] }> {
    const names = new Set<string>(); const unread: string[] = [];
    const duplicates = new Map<string, string>(); // one that is written in two ways is named once
    const fileOf = new Map<string, string>();
    for (const p of (await this.list()).filter((f) => classify(f) === 'types')) {
      const d = parseTypes(await this.read(p));
      if (!d.ok) { unread.push(p); continue; }
      for (const e of d.entries) {
        names.add(e.name.toLowerCase());
        if (!fileOf.has(e.name.toLowerCase())) fileOf.set(e.name.toLowerCase(), p);
        if (e.locked === 'duplicate-name') duplicates.set(e.name.toLowerCase(), e.name);
      }
    }
    return { names, duplicates: [...duplicates.values()].sort(), fileOf, unread };
  }
}
