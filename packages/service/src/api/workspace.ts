// Reads the working copy (server-copy/). Read-only: nothing here writes. Files are classified by folder and file
// name conventions of the Expansion layout, then parsed by the core parsers, which decide from the content whether
// a file is safe to edit (GR-099).
import { readdir, readFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import {
  parseTypes, parseLimits, checkTypesNames, parseMarketCategory, parseMarketSettings, parseTraderZone, parseTradersMap, parseTrader, profileBytes, sha256Hex,
  type TypesDoc, type LimitsDoc, type MarketCategoryDoc, type MarketSettingsDoc, type TraderZoneDoc, type TradersMapDoc, type TraderDoc, type Issue,
} from '@studio/core';
import { checkManagedPath } from '../batch/paths';
import { bad, notFound } from './errors';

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
    if (classify(rel) !== kind) throw bad(`"${rel}" is not a ${kind.replace('-', ' ')} file.`);
    return rel;
  }
  async read(rel: string): Promise<Uint8Array> {
    try { return new Uint8Array(await readFile(join(this.repoRoot, rel))); } catch { throw notFound(`The file ${rel} was not found in the working copy.`); }
  }
  async sha(rel: string): Promise<string> { return sha256Hex(await this.read(rel)); }

  async list(): Promise<string[]> {
    const out: string[] = [];
    await walk(join(this.repoRoot, this.workDir), this.workDir, out);
    return out.sort();
  }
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
  private parse(kind: FileKind, buf: Uint8Array): { ok: boolean; issues: Issue[] } {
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
   * The category, usage and tier names the server defines. Looked up from the files themselves (D-016): the
   * cfglimitsdefinition.xml in the same mission folder as a types file, else the only one in the working copy.
   */
  async limitsFor(typesPath: string): Promise<{ path: string; userPath: string | null; doc: LimitsDoc } | null> {
    const files = (await this.list()).filter((f) => posix.basename(f).toLowerCase() === 'cfglimitsdefinition.xml');
    const near = files.filter((f) => typesPath.startsWith(posix.dirname(f) + '/'));
    const path = near.length === 1 ? near[0]! : files.length === 1 ? files[0]! : (near.length > 1 ? near.sort((a, b) => b.length - a.length)[0]! : null);
    if (!path) return null;
    const userPath = posix.join(posix.dirname(path), 'cfglimitsdefinitionuser.xml');
    const hasUser = (await this.list()).includes(userPath);
    const doc = parseLimits(await this.read(path), hasUser ? await this.read(userPath) : undefined);
    return { path, userPath: hasUser ? userPath : null, doc };
  }
  async settings(): Promise<{ path: string; buf: Uint8Array; doc: MarketSettingsDoc } | null> {
    const p = (await this.list()).find((f) => classify(f) === 'market-settings');
    if (!p) return null;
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
  /** Every trader file, read only. */
  async traderDocs(): Promise<{ path: string; doc: TraderDoc }[]> {
    const paths = (await this.list()).filter((f) => classify(f) === 'trader');
    return Promise.all(paths.map(async (path) => ({ path, doc: parseTrader(await this.read(path)) })));
  }
  /** Names found in any types file (lower case), and the names that appear twice in one of them (never edited). */
  async allTypesNames(): Promise<{ names: Set<string>; duplicates: string[] }> {
    const names = new Set<string>();
    const duplicates = new Set<string>();
    for (const p of (await this.list()).filter((f) => classify(f) === 'types')) {
      const d = parseTypes(await this.read(p));
      if (!d.ok) continue;
      for (const e of d.entries) {
        names.add(e.name.toLowerCase());
        if (e.locked === 'duplicate-name') duplicates.add(e.name);
      }
    }
    return { names, duplicates: [...duplicates].sort() };
  }
}
