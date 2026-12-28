// The loot files of the working copy and what cfgeconomycore.xml in the mission folder says about them. Read only.
import { posix } from 'node:path';
import { checkTypesNames, itemsNow, OWN_PLACE, parseEconomyCore, sharedItems, type EconomyCore, type LimitsDoc, type LootFileIn, type LootNow, type SharedItem, type TypesDoc, type TypesEntry } from '@studio/core';
import { unprocessable } from '../api/errors';
import type { TypesReads } from '../api/proposals';
import { classify, type Workspace } from '../api/workspace';
import { namesOf, type Names } from '../sorting/read';
import { passedOver } from '../batch/git';
import { spelled } from './placed';
import { approvedFor } from './record';
import { evenEndings, whereItLies, whereLootLies } from './where';

export interface LootRead {
  mission: string; names: Names; limits: LimitsDoc;
  /** cfgeconomycore.xml. `problem`: why no line can be added to it. `doc`: what is in it, also when Studio may read it and not change it; null when it cannot be read, and then there is nothing to say about what the game reads. */ core: { path: string | null; buf: Uint8Array | null; doc: EconomyCore | null; problem: string | null };
  files: LootFileIn[]; docs: Map<string, { buf: Uint8Array; doc: TypesDoc }>; now: LootNow;
  /** The map's own loot file; null when there is none. */ base: string | null; /** Studio's own loot file, where it is or would be. */ own: { path: string; there: boolean };
}
const low = (s: string) => s.toLowerCase();

/** `records`: what to do when Studio's own records cannot be read (approvedFor). A proposal stops then: it would not know what the game reads already. */
export async function readLoot(ws: Workspace, from: Pick<TypesReads, 'types'> = { types: (p) => ws.types(p) }, records: 'not known' | 'stop' = 'not known'): Promise<LootRead> {
  const names = await namesOf(ws); const mission = posix.dirname(names.path); const all = await ws.list(); const limits = (await ws.limitsFor(names.path))!.doc;
  const docs: LootRead['docs'] = new Map(); const files: LootFileIn[] = [];
  for (const path of all.filter((p) => classify(p) === 'types')) {
    let read: { buf: Uint8Array; doc: TypesDoc } | null = null; let message: string | undefined;
    try { read = await from.types(path); docs.set(path, read); if (!read.doc.ok) message = read.doc.issues[0]?.message; } catch (e) { message = (e as Error).message; }
    const strange = new Map<string, { items: number; idle: number; stuck: number }>();
    if (read?.doc.ok) {
      const odd = checkTypesNames(read.doc, limits).filter((w) => w.kind !== 'extra-category' && w.name);
      const now = odd.length ? itemsNow(read.doc.entries, { path, mod: null }, limits.values, new Set()) : null; // as Sorting sees each of them: `stuck` it cannot change, `idle` only once it has a stock
      for (const w of odd) {
        const s = strange.get(w.name) ?? { items: 0, idle: 0, stuck: 0 }; strange.set(w.name, s); const i = now!.get(w.entry);
        s.items++; if (w.kind === 'usage' || !i || i.aside === 'layout') s.stuck++; else if (!i.stock) s.idle++;
      }
    }
    files.push({
      ...whereItLies(path, mission, ws.workDir),
      entries: read?.doc.ok ? read.doc.entries : null, ...(message === undefined ? {} : { message }), strange: [...strange].map(([name, s]) => ({ name, ...s })),
    });
  }
  const cores = all.filter((p) => low(p) === low(`${mission}/cfgeconomycore.xml`)); const path = cores[0] ?? null; let buf: Uint8Array | null = null; let doc: EconomyCore | null = null;
  let problem = path ? null : `The mission folder ${mission} has no cfgeconomycore.xml. That file names the extra loot files the game reads, so copy it from your server first.`;
  if (path) { buf = await ws.read(path); const as = parseEconomyCore(buf); if (!as.ok) problem = `${path} is read-only: ${as.issues.map((i) => i.message).join(' ')}`; const even = as.ok ? as : parseEconomyCore(evenEndings(buf)); doc = even.ok ? even : null; } // read as Export reads it
  const own = spelled(all, mission, `${OWN_PLACE.folder}/${OWN_PLACE.file}`);
  return {
    mission, names, limits, core: { path, buf, doc, problem }, files, docs, base: files.find((f) => f.base)?.path ?? null, own: { path: own, there: all.includes(own) },
    now: whereLootLies(ws.workDir, path ?? `${mission}/cfgeconomycore.xml`, doc, { listed: all, passed: new Set(await passedOver(ws.repoRoot, ws.workDir)) }, await approvedFor(ws.repoRoot, [doc], records), files),
  };
}

/** The core file, when a line can be added to it. */
export function openCore(r: LootRead): { path: string; buf: Uint8Array; doc: EconomyCore } {
  if (r.core.problem || !r.core.path) throw unprocessable('no-economy-core', r.core.problem ?? 'The mission folder has no cfgeconomycore.xml.');
  return { path: r.core.path, buf: r.core.buf!, doc: r.core.doc! };
}

/** The loot files the game reads, in the order it reads them; `more` after them, as further lines would be. */
export function inOrder(r: LootRead, more: readonly string[] = []): LootFileIn[] {
  const of = new Map(r.files.map((f) => [f.path, f])); const line = new Map(r.now.files.map((f) => [f.path, f.line]));
  const listed = r.files.filter((f) => typeof line.get(f.path) === 'number').sort((a, b) => line.get(a.path)! - line.get(b.path)!);
  return [...r.files.filter((f) => f.base), ...listed, ...more.map((p) => of.get(p)!)];
}
/** What the game would find in two files if `more` were read too, and did not before. */
export function newlyShared(r: LootRead, more: readonly string[]): SharedItem[] { const added = new Set(more); return sharedItems(inOrder(r, more)).filter((s) => s.paths.some((p) => added.has(p))); }

/** Items that stand in the files of two mods, or in one and in Studio's own, read by the game or not: it never reads both with a line of Studio's. By file, the other files and the items. */
export function clashesOf(r: LootRead): Map<string, { path: string; items: string[] }[]> {
  const out = new Map<string, { path: string; items: string[] }[]>();
  for (const s of sharedItems(r.files.filter((f) => !f.base))) for (const p of s.paths) for (const q of s.paths) if (p !== q) { const l = out.get(p) ?? out.set(p, []).get(p)!; const c = l.find((x) => x.path === q); if (c) c.items.push(s.name); else l.push({ path: q, items: [s.name] }); }
  return out;
}
/** Marked in the map's file as crafted, or as loot of events only: an entry like it gets the same mark. */
export const isMarked = (buf: Uint8Array, e: Pick<TypesEntry, 'start' | 'end'>): boolean => /(crafted|deloot)="1"/.test(new TextDecoder().decode(buf.subarray(e.start, e.end)));

/** Every item name that has an entry in any loot file, read by the game or not, and the file. In small letters. What stands only in the file of another map has none on this one, unless a line names that file. */
export function entriesBy(r: LootRead): Map<string, string> { const out = new Map<string, string>(); const line = new Map(r.now.files.map((f) => [f.path, f.line])); for (const f of r.files) if (!f.otherMap || typeof line.get(f.path) === 'number') for (const e of f.entries ?? []) if (!out.has(low(e.name))) out.set(low(e.name), f.path); return out; }

