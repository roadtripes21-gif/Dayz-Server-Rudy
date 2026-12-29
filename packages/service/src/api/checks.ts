// X1: looks over the working copy before the owner copies files to the server. Read only, and only the files themselves are asked (D-016).
// 'fix' = these files should not be copied as they are; 'look' = worth knowing, never a stop.
import { posix } from 'node:path';
import { checkTypesNames, parseJson, parseTrader, parseTradersMap, parseTypes, tokenizeXml, type Issue, type TypesDoc } from '@studio/core';
import { Workspace, classify } from './workspace';
import { strictXmlFaults } from './xml-strict';
import type { PlacedLoot } from '../loot/placed';
import { linesWithoutFile, strayFiles } from '../loot/unplaced';
import { gameMaps, type GameMap, inModLoot, isOwnFile, ofMap } from './missions';

export type CheckId = 'outside' | 'not-gone' | 'other-bytes' | 'changed-readable' | 'min-above-nominal' | 'names' | 'limits-untouched' | 'duplicates' | 'market-no-types' | 'other-unreadable' | 'loot-lines' | 'loot-folder' | 'last-check' | 'server-own' | 'server-like' | 'map-files' | 'map-loot';
export interface CheckItem { path: string; detail: string; /** Other files this is about: the list does not say what to do with them either. */ also?: string[] }
export interface Check { id: CheckId; level: 'ok' | 'look' | 'fix'; items: CheckItem[]; /** How many of `items`, the last ones, are only of a kind Studio does not check. */ unchecked?: number }
export interface WorkingCopyChange { path: string; /** The file in the working copy, when it goes to another path on the server. */ source?: string; change: 'replace' | 'new' | 'delete'; again?: 'same' | 'unsure'; asAtStart?: true }

export async function checkWorkingCopy(o: { repoRoot: string; workDir: string; files: WorkingCopyChange[]; outside: string[]; /** Where Export puts the mods' loot files. */ loot?: PlacedLoot; /** Files that the server surely does not have any more, in small letters: with "everything since the start" they are on the list all the same. */ offServer?: ReadonlySet<string>; /** Gets the name of every file that was looked at, in small letters. */ looked?: Set<string> }): Promise<Check[]> {
  const ws = new Workspace(o.repoRoot, o.workDir);
  const toCopy = new Set(o.files.filter((f) => f.change !== 'delete').map((f) => f.source ?? f.path));
  const listed = await ws.list(); const there = new Set(await ws.everything()); // Git can hold a file that Studio does not read
  // Git on Windows keeps the old capitals of a folder that got others: the file is there then, under a name that is the same to Windows
  const missing: CheckItem[] = []; const left = new Map<string, string[]>(); for (const p of listed) if (!toCopy.has(p)) left.set(p.toLowerCase(), [...(left.get(p.toLowerCase()) ?? []), p]);
  for (const path of [...toCopy].filter((p) => !there.has(p))) { const same = left.get(path.toLowerCase()) ?? []; if (same.length === 1) toCopy.add(same[0]!); else missing.push({ path, detail: 'The file is not in the working copy.' }); }

  const broken: CheckItem[] = []; // a file to copy that cannot be read
  const faulty: CheckItem[] = []; // a file to copy that Studio reads, but with a fault a strict reader refuses
  const unchecked: CheckItem[] = []; // a file to copy of a kind Studio does not check: never called fine (review S6-2)
  const notes: CheckItem[] = []; // cannot be read or edited by Studio, but no reason to stop
  const types: { path: string; doc: TypesDoc }[] = [];
  for (const path of listed) {
    const r = await readable(ws, path); o.looked?.add(path.toLowerCase());
    if (r.types) types.push({ path, doc: r.types });
    if (toCopy.has(path) && !isChecked(path)) unchecked.push({ path, detail: 'Studio does not check this kind of file.' });
    const said = r.issues.map((i) => i.message).join(' ');
    // mixed line endings only stop Studio from editing; any real fault is an issue of its own
    if (!r.ok && !onlyMixedEndings(r)) { (toCopy.has(path) ? broken : notes).push({ path, detail: said || 'Studio cannot read this file.' }); continue; }
    // Studio reads it, but other programs may not: said, never a stop (block 6 review R-1), also when the line endings are mixed too (S6-1)
    const fault = (await strictFaults(ws, path))[0]?.message;
    if (fault && toCopy.has(path)) faulty.push({ path, detail: fault });
    if (fault || !r.ok) notes.push({ path, detail: [fault, r.ok ? '' : said].filter(Boolean).join(' ') });
  }

  const copyTypes = types.filter((t) => t.doc.ok && toCopy.has(t.path));
  // "could not check" is never "OK" (review R-4)
  const notRead = (what: string, only?: Set<string>): CheckItem[] => types.filter((t) => !t.doc.ok && (!only || only.has(t.path))).map(({ path }) => ({ path, detail: `Studio cannot read this file safely, so ${what} not checked.` }));
  const minAbove = copyTypes.flatMap(({ path, doc }) => doc.entries.filter((e) => e.nominal && e.min && e.min.value > e.nominal.value)
    .map((e) => ({ path, detail: `${e.name}: min ${e.min!.value}, nominal ${e.nominal!.value}` })));
  const names: CheckItem[] = []; const goes = new Map<string, string[]>(); for (const f of o.files) if (f.change !== 'delete') { const from = (f.source ?? f.path).toLowerCase(); goes.set(from, [...(goes.get(from) ?? []), f.path]); }
  for (const { path, doc } of copyTypes) {
    const said = new Set<string>(); // the names of each map it goes to: a mod can bring a list of its own, and with two maps a name one of them lacks is worth knowing
    for (const at of goes.get(path.toLowerCase()) ?? [path]) {
      const lim = await ws.limitsFor(at);
      if (lim.missing !== undefined) said.add(`${lim.missing}, so category, usage and tier names are not checked.`);
      else if (!lim.doc.ok) said.add(`${lim.path} cannot be read, so category, usage and tier names are not checked.`);
      else for (const w of checkTypesNames(doc, lim.doc)) said.add(w.message);
    }
    names.push(...[...said].map((detail) => ({ path, detail })));
  }

  const duplicates = types.flatMap(({ path, doc }) => [...new Map(doc.entries.filter((e) => e.locked === 'duplicate-name').map((e) => [e.name.toLowerCase(), e.name])).values()].map((detail) => ({ path, detail })));
  const limitsFiles = o.files.filter((f) => f.again !== 'same' && !f.asAtStart && /^cfglimitsdefinition(user)?\.xml$/i.test(posix.basename(f.path)))
    .map((f): CheckItem => ({ path: f.path, detail: f.change === 'delete' ? 'This file was deleted.' : 'This file was changed. Studio never changes it.' }));
  // one that was changed outside Studio is not on the list, and it is not untouched either
  for (const path of o.outside) if (/^cfglimitsdefinition(user)?\.xml$/i.test(posix.basename(path)) && !limitsFiles.some((f) => f.path === path)) limitsFiles.push({ path, detail: there.has(path) ? 'This file was changed. Studio never changes it.' : 'This file was deleted.' });

  const { lost, noted } = lostMapFiles(listed, o.files, o.workDir, o.offServer ?? new Set());
  const unplaced = await linesWithoutFile(ws, o.repoRoot, listed, o.files, o.loot); const strays = strayFiles(o.loot);
  return [
    check('outside', 'fix', o.outside.map((path) => ({ path, detail: 'Changed outside Studio and not saved in History.' }))),
    // a fault that is only a note must not leave this line saying that every file opens cleanly (Codex X-8)
    missing.length || broken.length ? check('changed-readable', 'fix', [...missing, ...broken]) : { ...check('changed-readable', 'look', [...faulty, ...unchecked]), ...(unchecked.length ? { unchecked: unchecked.length } : {}) },
    check('min-above-nominal', 'look', [...minAbove, ...notRead('its nominal and min numbers are', toCopy)]),
    check('names', 'look', [...names, ...notRead('its category, usage and tier names are', toCopy)]),
    check('limits-untouched', 'look', limitsFiles),
    check('duplicates', 'look', [...duplicates, ...notRead('names listed twice are')]),
    check('market-no-types', 'look', await marketWithoutTypes(ws, types)),
    check('other-unreadable', 'look', notes),
    ...(lost.length ? [check('map-files', 'fix', lost)] : []),
    ...(noted.length ? [check('map-loot', 'look', noted)] : []),
    ...(unplaced.length ? [check('loot-lines', 'fix', unplaced)] : []),
    ...(strays.length ? [check('loot-folder', 'fix', strays)] : []),
  ];
}

/**
 * A map that is still there without its cfgeconomycore.xml, its list of categories and tiers, or its own loot file db/types.xml, and the server has that file. Deleting it there would take away the loot lines, the names that
 * every loot file uses, or most of the loot (L-N37); and while the first is gone nobody can say which loot files the game still needs, so none of those is one to delete either (Codex X-3 of 29 December, F-681). A map that
 * goes as a whole takes everything with it. `noted`: the loot file of a map that never had a cfgeconomycore.xml here. Then the working copy does not hold that whole map, and Studio cannot say what its server
 * goes by: as with its list, that is said and stops nothing.
 */
function lostMapFiles(listed: readonly string[], files: readonly WorkingCopyChange[], workDir: string, offServer: ReadonlySet<string>): { lost: CheckItem[]; noted: CheckItem[] } {
  const low = (s: string) => s.toLowerCase(); const stay = new Set(files.filter((f) => f.change !== 'delete').map((f) => low(f.path))); const maps = new Map(gameMaps(listed, workDir).map((m) => [low(m.dir), m])); const has = (dir: string, file: string) => (p: string) => low(p) === `${low(dir)}/${file}`;
  const goes = [...new Map(files.filter((f) => f.change === 'delete' && !stay.has(low(f.path))).map((f) => [low(f.path), f.path])).values()]; // two old names of one file are one file
  const lootOf = (dir: string) => goes.filter((p) => low(inModLoot(p, workDir) ?? '') === low(dir)); const about = (loot: string[]) => (loot.length ? { also: loot } : {});
  const isLoot = (p: string) => /\/db\/types\.xml$/i.test(p); const mapDir = (p: string) => posix.dirname(isLoot(p) ? posix.dirname(p) : p); const own = goes.filter((p) => ofMap(p, workDir)); const said = new Set<string>();
  const hasCore = (dir: string) => [...goes, ...listed].some(has(dir, 'cfgeconomycore.xml'));
  const lines = (path: string): CheckItem[] => {
    const dir = mapDir(path), at = low(dir); const map = maps.get(at); const isCore = low(posix.basename(path)) === 'cfgeconomycore.xml', loot = isLoot(path);
    if (!map && !listed.some((p) => low(posix.dirname(p)) === at && isOwnFile(p))) {
      // a map that only got another name takes these files with it. One that lacks this one, and has another of its files new on the list, is most likely that map, without the lines for its loot files, or without its own
      const isNext = (m: GameMap) => (loot ? !listed.some(has(m.dir, 'db/types.xml')) : m.core === undefined) && files.some((f) => f.change === 'new' && (has(m.dir, 'db/types.xml')(f.path) || (isOwnFile(f.path) && low(posix.dirname(f.path)) === low(m.dir))));
      const next = (isCore || loot) && !offServer.has(low(path)) && [...maps.values()].find(isNext); const what = loot ? 'db/types.xml' : 'cfgeconomycore.xml';
      return next ? [{ path, detail: `The map in ${dir} is gone from your working copy, and the one in ${next.dir} is new and has no ${what}. If it is the same map with another name, put that file into its new folder. If the new map really has none yet, copy one into it from your server first. If that folder is only a copy, delete it.`, ...about(isCore ? lootOf(dir) : []) }] : [];
    }
    if (loot) return said.has(at) ? [] : [{ path, detail: still(dir) }]; // what else went from this map has a line already, and that names this file too
    // a map that never had a cfgeconomycore.xml here has no loot lines to lose: that its list went is said in the line about that list, and stops nothing
    if (map?.core === undefined && !hasCore(dir)) return [];
    said.add(at); const types = own.filter(has(dir, 'db/types.xml'));
    return [{ path, detail: `${still(dir)}${types.length ? ' Its db/types.xml is gone too: put that back as well.' : ''}`, ...about([...(map?.core === undefined ? lootOf(dir) : []), ...types]) }];
  };
  const loot = own.filter(isLoot); const lost = [...own.filter((p) => LAST_OF_MAP.has(low(posix.basename(p)))), ...loot.filter((p) => hasCore(mapDir(p)))].flatMap(lines); return { lost, noted: loot.filter((p) => !hasCore(mapDir(p))).flatMap(lines) };
}
const still = (dir: string) => `This file is gone from your working copy, but the map in ${dir} is still there and needs it. Put it back, or go back in History to before it went. If the whole map is to go, delete the rest of its folder too.`;
const LAST_OF_MAP = new Set(['cfgeconomycore.xml', 'cfglimitsdefinition.xml']);

const check = (id: CheckId, bad: 'look' | 'fix', items: CheckItem[]): Check => ({ id, level: items.length ? bad : 'ok', items });

/** Is this a kind of file `readable` judges at all? */
export const isChecked = (path: string): boolean => classify(path) !== 'other' || /\.(xml|json)$/i.test(path);

/** Files of a kind Studio knows go through that kind's own reader; other XML and JSON must at least be well formed; anything else is not judged. */
export async function readable(ws: Workspace, path: string): Promise<Reading> {
  const r = await readAs(ws, path, (buf) => buf);
  if (!onlyMixedEndings(r)) return r;
  // some readers stop at mixed line endings, so what else is wrong is looked for in a copy, in memory, with the endings made the same (T6-1)
  return { ...r, issues: [...(await readAs(ws, path, evenEndings)).issues, ...r.issues] };
}
interface Reading { ok: boolean; issues: Issue[]; types?: TypesDoc }
const onlyMixedEndings = (r: { ok: boolean; issues: Issue[] }): boolean => !r.ok && r.issues.length > 0 && r.issues.every((i) => i.code === 'mixed-eol');
const evenEndings = (buf: Uint8Array): Uint8Array => Buffer.from(Buffer.from(buf).toString('latin1').replace(/\r\n?/g, '\n'), 'latin1');

async function readAs(ws: Workspace, path: string, as: (buf: Uint8Array) => Uint8Array): Promise<Reading> {
  const kind = classify(path);
  if (kind === 'types') { const doc = parseTypes(as(await ws.read(path))); return { ok: doc.ok, issues: doc.issues, types: doc }; }
  if (kind === 'trader') return parseTrader(as(await ws.read(path)));
  if (kind !== 'other') return ws.parse(kind, as(await ws.read(path)));
  if (/\.xml$/i.test(path)) return tokenizeXml(as(await ws.read(path)));
  if (/\.json$/i.test(path)) return parseJson(as(await ws.read(path)));
  return { ok: true, issues: [] };
}

/**
 * Faults that Studio's own readers let pass, because editing around them is safe, but that a strict XML reader refuses; also trader lines Studio does not use.
 * What counts as a fault in XML is in xml-strict.ts. In the order they stand in the file.
 */
export async function strictFaults(ws: Workspace, path: string): Promise<Issue[]> {
  const out: Issue[] = [];
  if (classify(path) === 'traders-map') {
    const buf = await ws.read(path); const first = parseTradersMap(buf);
    const doc = onlyMixedEndings(first) ? parseTradersMap(evenEndings(buf)) : first;
    for (const e of doc.entries) if (e.locked) out.push({ code: 'unsupported-schema', message: `Line ${e.index + 1} is not laid out like a trader line, so Studio does not use it.`, offset: e.positionSpans[0].start });
    return out;
  }
  return /\.xml$/i.test(path) ? strictXmlFaults(await ws.read(path)) : out;
}

/** A Market item in no types file never spawns. With a types file Studio cannot read, that is not known, so no item is named. */
async function marketWithoutTypes(ws: Workspace, types: { path: string; doc: TypesDoc }[]): Promise<CheckItem[]> {
  const unread = types.filter((t) => !t.doc.ok);
  if (unread.length) return unread.map(({ path }) => ({ path, detail: 'This types file cannot be read, so Market items are not checked against it.' }));
  const known = new Set(types.flatMap((t) => t.doc.entries.map((e) => e.name.toLowerCase())));
  const { paths, docs } = await ws.marketDocs();
  return docs.flatMap((d, i) => (d.ok ? d.items.filter((it) => !known.has(it.className.toLowerCase())).map((it) => ({ path: paths[i]!, detail: it.className })) : [{ path: paths[i]!, detail: 'Studio cannot read this Market file, so its items are not checked.' }]));
}
