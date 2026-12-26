// The loot files of the working copy and what cfgeconomycore.xml in the mission folder says about them. Read only.
import { posix } from 'node:path';
import { checkTypesNames, lootFiles, OWN_PLACE, parseEconomyCore, sharedItems, type EconomyCore, type LimitsDoc, type LootFileIn, type LootNow, type SharedItem, type TypesDoc, type TypesEntry } from '@studio/core';
import { unprocessable } from '../api/errors';
import type { TypesReads } from '../api/proposals';
import { classify, type Workspace } from '../api/workspace';
import { modOfFile, namesOf, type Names } from '../sorting/read';

export interface LootRead {
  mission: string; names: Names; limits: LimitsDoc;
  /** cfgeconomycore.xml. `problem`: why no line can be added to it; then there is nothing to say about what the game reads. */ core: { path: string | null; buf: Uint8Array | null; doc: EconomyCore | null; problem: string | null };
  files: LootFileIn[]; docs: Map<string, { buf: Uint8Array; doc: TypesDoc }>; now: LootNow;
  /** The map's own loot file; null when there is none. */ base: string | null; /** Studio's own loot file, where it is or would be. */ own: { path: string; there: boolean };
}
const low = (s: string) => s.toLowerCase();

/** A path below a folder, with the spelling of the folders that are there already: Windows does not see capitals, and Git must not get one folder under two names. */
function spelled(all: readonly string[], base: string, rel: string): string {
  let at = base; for (const part of rel.split('/')) { const next = `${at}/${part}`; const seen = all.find((f) => low(f) === low(next) || low(f).startsWith(`${low(next)}/`)); at = seen ? seen.slice(0, next.length) : next; } return at;
}

export async function readLoot(ws: Workspace, from: Pick<TypesReads, 'types'> = { types: (p) => ws.types(p) }): Promise<LootRead> {
  const names = await namesOf(ws); const mission = posix.dirname(names.path); const all = await ws.list(); const limits = (await ws.limitsFor(names.path))!.doc;
  const inside = (p: string) => (p.startsWith(`${mission}/`) ? p.slice(mission.length + 1) : null);
  const docs: LootRead['docs'] = new Map(); const files: LootFileIn[] = [];
  for (const path of all.filter((p) => classify(p) === 'types')) {
    const mod = modOfFile(path, mission); const inMission = inside(path); const parts = path.split('/'); const at = parts.findIndex((p) => low(p) === 'mods');
    let read: { buf: Uint8Array; doc: TypesDoc } | null = null; let message: string | undefined;
    try { read = await from.types(path); docs.set(path, read); if (!read.doc.ok) message = read.doc.issues[0]?.message; } catch (e) { message = (e as Error).message; }
    const strange = new Map<string, number>(); if (read?.doc.ok) for (const w of checkTypesNames(read.doc, limits)) if (w.kind !== 'extra-category' && w.name) strange.set(w.name, (strange.get(w.name) ?? 0) + 1);
    files.push({
      path, mod, inMission, inside: inMission === null && at >= 0 && parts.length > at + 2 ? parts.slice(at + 2, -1) : [], base: inMission !== null && low(inMission) === 'db/types.xml',
      entries: read?.doc.ok ? read.doc.entries : null, ...(message === undefined ? {} : { message }), strange: [...strange].map(([name, items]) => ({ name, items })),
    });
  }
  const cores = all.filter((p) => low(p) === low(`${mission}/cfgeconomycore.xml`)); const path = cores[0] ?? null; let buf: Uint8Array | null = null; let doc: EconomyCore | null = null;
  let problem = path ? null : `The mission folder ${mission} has no cfgeconomycore.xml. That file names the extra loot files the game reads, so copy it from your server first.`;
  if (path) { buf = await ws.read(path); doc = parseEconomyCore(buf); if (!doc.ok) problem = `${path} is read-only: ${doc.issues.map((i) => i.message).join(' ')}`; }
  const own = spelled(all, mission, `${OWN_PLACE.folder}/${OWN_PLACE.file}`);
  return {
    mission, names, limits, core: { path, buf, doc, problem }, files, docs, base: files.find((f) => f.base)?.path ?? null, own: { path: own, there: all.includes(own) },
    now: lootFiles(doc?.ok ? doc : null, files, all.map((p) => ({ path: p, inMission: inside(p) }))),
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

/** Every item name that has an entry in any loot file, read by the game or not, and the file. In small letters. */
export function entriesBy(r: LootRead): Map<string, string> { const out = new Map<string, string>(); for (const f of r.files) for (const e of f.entries ?? []) if (!out.has(low(e.name))) out.set(low(e.name), f.path); return out; }

