// Does the working copy hold one complete map, the one it started with? (docs/records/what-studio-supports.md, "Normal use", point 2; docs/records/milestone-2/loot-files.md, R-11.)
// Export and the first start both ask here. It goes by the paths alone. The last check works the same out by itself (last-check.ts, R-13).
//
// THE ADVICE IS AS DANGEROUS AS THE LIST: what the owner moves out of the working copy, Export then calls "Delete" on the server. Four reviews of pull request 111 found that a rule for each case is not enough, so
// (Codex's check of the plan, 30 December 2026): Studio says what it sees and what is missing, all of it, and does not guess which folder can go. While the map is not right, Export shows no list for the server and no other
// advice. What to do stands in one place, on the screen (ui/src/export/model.ts, `mapSteps`).
import { posix } from 'node:path';
import { lineKey, OWN_PLACE } from '@studio/core';
import type { Check, CheckItem } from './checks';
import { inModLoot, serverKeeps } from './missions';

const low = (s: string) => s.toLowerCase();
/** The files that every map has, from its own folder. */
export const MAP_NEEDS = ['cfgeconomycore.xml', 'cfglimitsdefinition.xml', 'db/types.xml'] as const;

export interface MapFault {
  /** `gone`: the map of the start is not there. `extra`: a further folder in mpmissions. `several`: more than one was there at the start. `copy`: a folder somewhere else holds files as a map does. `loose`: a file that only a map has lies somewhere else. `missing`: the map lacks one of its files. */
  kind: 'none' | 'gone' | 'extra' | 'several' | 'copy' | 'loose' | 'missing';
  /** The folder it is about, or for `loose` and `missing` the file, from the working copy on. */ path: string;
  /** `gone`: the folders that are there now instead. `extra`: the map, or without one the other folders. `several`: all of them. `copy`: the files that show it. */ about: string[];
  /** `missing`: it was there at the start. `extra`, `copy`, `loose`: the server can have it, or something of it. */ before: boolean;
}
/** A file that is gone from the working copy. `server`: the server has it, as far as Studio knows. `perhaps`: an export folder held it, and he has not said that he copied it. `newer`: the server can have an older version than the working copy had last. `saved`: it was in the working copy, in Git, and never went to the server. */
export interface MissingFile { path: string; known: 'server' | 'perhaps' | 'newer' | 'saved' }
/** What the screen needs to say what to do. `atStart`: it was so when Studio was set up. `never`: map files that were never here. `unsaved`: changes that Git does not have yet. `waiting`: what else Export found. The screen shows none of it, only that there is more: its advice is for a map that is right. */
export interface MapState { missing: MissingFile[]; atStart: boolean; never: string[]; further: boolean; unsaved: string[]; waiting: Check[] }

/** The folders in mpmissions that hold a file, by their name in small letters. What the running server keeps for itself does not make a folder a map. */
function folders(paths: readonly string[], root: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of paths) { const m = low(p).startsWith(root) ? /^mpmissions\/([^/]+)\//i.exec(p.slice(root.length)) : null; if (m && !out.has(low(m[1]!))) out.set(low(m[1]!), m[1]!); }
  return out;
}

/**
 * Files of a map outside the folder of a map: a backup, or another map. By the two files that only a map has. A `db/types.xml` shows it outside mpmissions only: deeper in a map it is a loot file like any other.
 * An example that a mod brings lies in a folder `mods`, and counts nowhere.
 */
function copies(paths: readonly string[], root: string): Map<string, { dir: string; files: string[] }> {
  const out = new Map<string, { dir: string; files: string[] }>();
  for (const p of paths) {
    if (!low(p).startsWith(root)) continue; const rel = p.slice(root.length), key = low(rel);
    const loot = /^(?:.*\/)?db\/types\.xml$/.test(key); if (!loot && !/^(?:.*\/)?(?:cfgeconomycore|cfglimitsdefinition)\.xml$/.test(key)) continue;
    const dir = posix.dirname(loot ? posix.dirname(p) : p), at = low(dir).slice(root.length); const parts = at.split('/');
    if (parts.includes('mods') || /^mpmissions\/[^/]+$/.test(at) || (loot && parts[0] === 'mpmissions')) continue; const have = out.get(low(dir)); if (have) have.files.push(p); else out.set(low(dir), { dir, files: [p] });
  }
  return out;
}

/** `start`: the files of the first saved copy. Null: there is none yet, or Studio has not changed anything. `onServer`: what the server can have now, in small letters; without it, what was there at the start. */
export function mapFaults(now: readonly string[], start: readonly string[] | null, workDir: string, onServer?: ReadonlySet<string>): MapFault[] {
  const root = `${low(workDir)}/`; const mine = (l: readonly string[]) => l.filter((p) => !serverKeeps(p, workDir)); const here = mine(now), first = start === null ? null : mine(start);
  const maps = folders(here, root), before = first === null ? null : folders(first, root); const full = (name: string) => `${workDir}/mpmissions/${name}`;
  const has = new Set(here.map(low)), had = new Set((first ?? []).map(low)); const server = onServer ? new Set(mine([...onServer])) : had; const serverHas = (dir: string) => [...server].some((p) => p.startsWith(`${low(dir)}/`));
  const out: MapFault[] = [];
  if (before !== null && before.size > 1) out.push({ kind: 'several', path: `${workDir}/mpmissions`, about: [...before.values()].map(full), before: true });
  else {
    const lost = [...(before ?? [])].filter(([k]) => !maps.has(k)); const mineNow = [...maps].find(([k]) => before?.has(k));
    for (const [, name] of lost) out.push({ kind: 'gone', path: full(name), about: [...maps.values()].map(full), before: true });
    if (!maps.size && !lost.length) out.push({ kind: 'none', path: `${workDir}/mpmissions`, about: [], before: false });
    if (maps.size > 1) for (const [k, name] of maps) if (k !== mineNow?.[0]) out.push({ kind: 'extra', path: full(name), about: mineNow ? [full(mineNow[1])] : [...maps].filter(([o]) => o !== k).map(([, n]) => full(n)), before: serverHas(full(name)) });
    for (const [k, name] of maps) if (!before?.size || before.has(k)) for (const f of MAP_NEEDS) { const p = `${full(name)}/${f}`; if (!has.has(low(p))) out.push({ kind: 'missing', path: p, about: [], before: had.has(low(p)) }); }
  }
  // a copy of a map in a folder that is one too many is named with that folder
  const told = out.filter((f) => f.kind === 'extra' || f.kind === 'several').flatMap((f) => (f.kind === 'several' ? f.about : [f.path])).map(low);
  for (const [key, { dir, files }] of copies(here, root)) {
    if (told.some((t) => key.startsWith(`${t}/`))) continue; const whole = ![low(workDir), `${root}mpmissions`].includes(key) && MAP_NEEDS.filter((f) => has.has(`${key}/${f}`)).length > 1 && !serverHas(dir);
    out.push(...(whole ? [{ kind: 'copy' as const, path: dir, about: here.filter((p) => MAP_NEEDS.some((f) => low(p) === `${key}/${f}`)), before: false }] : files.map((path) => ({ kind: 'loose' as const, path, about: [], before: server.has(low(path)) }))));
  }
  return out;
}

const last = (path: string) => posix.basename(path);
const and = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
const ANOTHER = 'For another map, set up a Studio data folder of its own.';

/** One line for each fault: what Studio sees, never what can go. */
export function mapItems(faults: readonly MapFault[]): CheckItem[] {
  return faults.map(({ kind, path, about, before }): CheckItem => {
    switch (kind) {
      case 'none': return { path, detail: 'There is no map in this folder of your working copy.' };
      case 'gone': return { path, detail: `Your map belongs in this place, and it is missing from there.${about.length ? ` Beside that place there is now ${and(about.map(last))}.` : ''}` };
      case 'extra': return { path, detail: `Beside this folder there is ${and(about.map(last))}, and Studio works with one map. Studio cannot tell whether this folder is another map, a backup, or something that belongs in another place.` };
      case 'several': return { path, detail: `When Studio was set up, this folder held ${and(about.map(last))}. Studio works with one map.` };
      case 'copy': return { path, detail: `This folder holds ${and(about.map((p) => p.slice(path.length + 1)))}, as a map does, and it is not your map. Studio cannot tell why it is there.` };
      case 'loose': return { path, detail: 'This looks like a file of a map, and it does not lie in the folder of your map. Studio cannot tell why it is there.' };
      case 'missing': return { path, detail: before ? 'Your map needs this file, and it is missing from your working copy.' : 'Your map needs this file, and your working copy does not have it.' };
    }
  });
}

/**
 * Every file that is gone from its place, from anywhere in the working copy. `known`: what the server can have, by what Studio knows of it, and what the last save in Studio held. `now`: what Git has. `meant`: what he removed in Studio.
 * The mods' loot files at their places in mod_loot never lie in the working copy.
 */
export function missingFiles(known: ReadonlyMap<string, MissingFile['known']>, now: Iterable<string>, meant: Iterable<string>, workDir: string): MissingFile[] {
  const here = new Set([...now, ...meant].map(low)); const own = low(lineKey(OWN_PLACE.folder, OWN_PLACE.file)!); const out = new Map<string, MissingFile>();
  for (const [path, k] of known) {
    const map = inModLoot(path, workDir); if (here.has(low(path)) || out.has(low(path)) || serverKeeps(path, workDir) || (map !== null && low(path.slice(map.length + 1)) !== own)) continue; out.set(low(path), { path, known: k });
  }
  return [...out.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** The one line that Export shows while the map is not right. */
export function mapCheck(faults: readonly MapFault[], o: { missing: MissingFile[]; /** Was this file ever saved in Git? */ ever: ReadonlySet<string>; unsaved: string[]; waiting: Check[] }): Check {
  const atStart = faults.some((f) => f.kind === 'several' || (['extra', 'copy', 'loose'].includes(f.kind) && f.before));
  return { id: 'one-map', level: 'fix', items: mapItems(faults), map: { missing: o.missing, atStart, never: faults.filter((f) => f.kind === 'missing' && !f.before && !o.ever.has(low(f.path))).map((f) => f.path), further: faults.some((f) => ['extra', 'copy', 'loose'].includes(f.kind) && !f.before), unsaved: o.unsaved, waiting: o.waiting } };
}

/** What stops the first save: more than one map, or a copy of one. Saved now, they could never be taken out again without files to delete on the server. A file that the map lacks is only a warning here. */
export function mapsAtSetup(paths: readonly string[], workDir: string): { problems: string[]; warnings: string[] } {
  const faults = mapFaults(paths, null, workDir); // all at once here: nothing is on a list yet
  const shown = (p: string) => p.replaceAll('/', '\\'); const loose = faults.filter((f) => f.kind === 'loose'); const inMaps = `${low(workDir)}/mpmissions`; const whole = paths.some((p) => low(p).startsWith(`${inMaps}/`) && MAP_NEEDS.some((f) => /^[^/]+$/.test(low(p).slice(inMaps.length + 1, -f.length - 1)) && low(p).endsWith(`/${f}`)));
  const spilt = !whole && loose.some((f) => low(posix.dirname(f.path)) === inMaps);
  const extra = spilt ? [] : faults.filter((f) => f.kind === 'extra').map((f) => last(f.path)); // the folders of a map that was copied without its own folder are not maps
  return {
    problems: [...(extra.length ? [`There are ${extra.length} folders in ${shown(`${workDir}/mpmissions`)}: ${and(extra)}. Studio works with one map. If one of them belongs in another place, put it there, as on your server. Move another map or a backup out of the Studio data folder. Only the map that your server runs stays. ${ANOTHER}`] : []),
      ...loose.map((f) => `${shown(f.path)} belongs in the folder of a map. ${spilt ? `Your server has a folder with the name of the map in mpmissions, such as empty.deerisle: copy that whole folder, not what is in it, and take away what lies straight in mpmissions now.` : 'Move only this file out of the Studio data folder, not the folder it lies in.'}`),
      ...faults.filter((f) => f.kind === 'copy').map((f) => `${shown(f.path)} holds ${and(f.about.map((p) => p.slice(f.path.length + 1)))}, as only a map does, and it is not the map in mpmissions. If all of it is a backup or another map, move the folder out of the Studio data folder. If your server needs anything else in it, move only those files out.`)],
    warnings: faults.filter((f) => f.kind === 'missing').map((f) => `${shown(f.path)} is missing. Copy it from your server now: Export makes no folder without it.`),
  };
}
