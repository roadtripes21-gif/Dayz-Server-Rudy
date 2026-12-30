// Does the working copy hold one complete map, the one it started with? (docs/records/what-studio-supports.md, "Normal use", point 2; docs/records/milestone-2/loot-files.md, R-11.)
// Export and the first start both ask here. It goes by the paths alone. The last check works the same out by itself (last-check.ts, R-13).
import { posix } from 'node:path';
import type { CheckItem, WorkingCopyChange } from './checks';
import { serverKeeps } from './missions';

const low = (s: string) => s.toLowerCase();
/** The files that every map has, from its own folder. */
export const MAP_NEEDS = ['cfgeconomycore.xml', 'cfglimitsdefinition.xml', 'db/types.xml'] as const;

export interface MapFault {
  /** `gone`: the map of the start is not there. `extra`: a further folder in mpmissions. `several`: more than one was there at the start. `copy`: a folder somewhere else is a map. `loose`: a file that only a map has lies somewhere else. `missing`: the map lacks one of its files. */
  kind: 'none' | 'gone' | 'extra' | 'several' | 'copy' | 'loose' | 'missing';
  /** The folder it is about, or for `loose` and `missing` the file, from the working copy on. */ path: string;
  /** `gone`: the only folder that is there now instead. `extra`: the map. `several`: all of them. `copy`: the file that shows it. */ about: string[];
  /** `loose`, `missing`: it was there at the start. */ before: boolean;
}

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

/** `start`: the files of the first saved copy. Null: there is none yet, or Studio has not changed anything. */
export function mapFaults(now: readonly string[], start: readonly string[] | null, workDir: string): MapFault[] {
  const root = `${low(workDir)}/`; const mine = (l: readonly string[]) => l.filter((p) => !serverKeeps(p, workDir)); const here = mine(now), first = start === null ? null : mine(start);
  const maps = folders(here, root), before = first === null ? null : folders(first, root); const full = (name: string) => `${workDir}/mpmissions/${name}`; const out: MapFault[] = [];
  const has = new Set(here.map(low)), had = new Set((first ?? []).map(low));
  if (before !== null && before.size > 1) out.push({ kind: 'several', path: `${workDir}/mpmissions`, about: [...before.values()].map(full), before: true });
  else {
    const lost = [...(before ?? [])].filter(([k]) => !maps.has(k)); const fresh = before?.size ? [...maps].filter(([k]) => !before.has(k)) : [];
    for (const [, name] of lost) out.push({ kind: 'gone', path: full(name), about: maps.size === 1 ? [...maps.values()].map(full) : [], before: true });
    if (!maps.size && !lost.length) out.push({ kind: 'none', path: `${workDir}/mpmissions`, about: [], before: false });
    // while the map itself is gone, the one folder that is there has been named already
    const map = [...maps].find(([k]) => before?.has(k)); if (maps.size > 1 || (map && fresh.length)) { const extra = map ? fresh : [...maps]; for (const [, name] of extra) out.push({ kind: 'extra', path: full(name), about: map ? [full(map[1])] : extra.map(([, n]) => full(n)).filter((p) => p !== full(name)), before: false }); }
  }
  if (out[0]?.kind !== 'several') for (const [k, name] of maps) if (!before?.size || before.has(k)) for (const f of MAP_NEEDS) { const p = `${full(name)}/${f}`; if (!has.has(low(p))) out.push({ kind: 'missing', path: p, about: [], before: had.has(low(p)) }); }
  // a copy of a map in a folder that is one too many is named with that folder
  const told = out.filter((f) => f.kind === 'extra' || f.kind === 'several').flatMap((f) => (f.kind === 'several' ? f.about : [f.path])).map(low);
  // The whole folder is named only when it is clearly a map and none of it was there at the start: moving out a folder that holds anything else would put the owner's own files on the list to delete. Otherwise each file by itself.
  // While mpmissions holds no map at all, only that is said: nobody can say yet what else is a copy.
  if (maps.size) for (const [key, { dir, files }] of copies(here, root)) {
    if (told.some((t) => key.startsWith(`${t}/`))) continue; const isMap = ![low(workDir), `${root}mpmissions`].includes(key) && MAP_NEEDS.filter((f) => has.has(`${key}/${f}`)).length > 1 && ![...had].some((p) => p.startsWith(`${key}/`));
    out.push(...(isMap ? [{ kind: 'copy' as const, path: dir, about: [files[0]!], before: false }] : files.map((path) => ({ kind: 'loose' as const, path, about: [], before: had.has(low(path)) }))));
  }
  return out;
}

const last = (path: string) => posix.basename(path);
const and = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
const ANOTHER = 'For another map, set up a Studio data folder of its own.';

/** What stands on Export, and what to do. The way out is never to delete the rest of a map. `files`: the list, so that nothing on it about such a folder is called "Delete" or "New file". */
export function mapItems(faults: readonly MapFault[], files: readonly WorkingCopyChange[]): CheckItem[] {
  const below = (...dirs: string[]) => { const also = files.filter((f) => dirs.some((d) => low(f.path).startsWith(`${low(d)}/`))).map((f) => f.path); return also.length ? { also } : {}; };
  return faults.map(({ kind, path, about, before }): CheckItem => {
    switch (kind) {
      case 'none': return { path, detail: 'There is no map in this folder of your working copy. Copy the whole folder of the map that your server runs into it, and save it in Git.' };
      case 'gone': return about.length
        ? { path, detail: `Your map ${last(path)} is not in your working copy any more, and ${last(about[0]!)} is there in its place. If it is the same map, give the folder its old name again. If it is not, move it out of server-copy and put ${last(path)} back, or go back in History to before it went. Do not delete anything of the map on your server. ${ANOTHER}`, ...below(path, ...about) }
        : { path, detail: `Your map ${last(path)} is not in your working copy any more. Put its folder back, or go back in History to before it went. Do not delete anything of the map on your server.`, ...below(path) };
      case 'extra': return { path, detail: `Studio works with one map, and beside this folder there is ${and(about.map(last))}. Move the one that your server does not run out of server-copy. A backup belongs outside it too. ${ANOTHER}`, ...below(path) };
      case 'several': return { path, detail: `When Studio was set up, this folder held ${and(about.map(last))}. Studio works with one map. Do not take one out now: its files would then be on the list to delete on your server. Set up a new Studio data folder that has only the map your server runs.`, ...below(...about) };
      case 'copy': return { path, detail: `This folder holds ${last(about[0]!)}, as only a map does, and it is not your map in mpmissions. Move it out of server-copy: a backup, or another map, belongs outside it.`, ...below(path) };
      case 'loose': return { path, detail: `Only a map has such a file, and this one does not lie in the folder of your map. If your map lacks it, move it there. If not, move only this file out of server-copy, not its folder.${before ? ' It was there when Studio was set up, so it is then on the list to delete on your server.' : ''}`, also: [path] };
      case 'missing': return { path, detail: before ? 'The map needs this file, and it is gone from your working copy. Put it back, or go back in History to before it went.' : 'The map needs this file, and your working copy does not have it, so Studio cannot tell what your server goes by. Copy it from your server into this place, and save it in Git.' };
    }
  });
}

/** What stops the first save: more than one map, or a copy of one. Saved now, they could never be taken out again without files to delete on the server. A file that the map lacks is only a warning here. */
export function mapsAtSetup(paths: readonly string[], workDir: string): { problems: string[]; warnings: string[] } {
  const faults = mapFaults(paths, null, workDir); const shown = (p: string) => p.replaceAll('/', '\\'); const loose = faults.filter((f) => f.kind === 'loose'); const inMaps = `${low(workDir)}/mpmissions`; const whole = paths.some((p) => low(p).startsWith(`${inMaps}/`) && MAP_NEEDS.some((f) => /^[^/]+$/.test(low(p).slice(inMaps.length + 1, -f.length - 1)) && low(p).endsWith(`/${f}`)));
  const spilt = !whole && loose.some((f) => low(posix.dirname(f.path)) === inMaps);
  const extra = spilt ? [] : faults.filter((f) => f.kind === 'extra').map((f) => last(f.path)); // the folders of a map that was copied without its own folder are not maps
  return {
    problems: [...(extra.length ? [`There are ${extra.length} folders in ${shown(`${workDir}/mpmissions`)}: ${and(extra)}. Studio works with one map. Leave only the one that your server runs, and move the others out of the Studio data folder. ${ANOTHER}`] : []),
      ...loose.map((f) => `${shown(f.path)} belongs in the folder of a map. ${spilt ? `Your server has a folder with the name of the map in mpmissions, such as empty.deerisle: copy that whole folder, not what is in it, and take away what lies straight in mpmissions now.` : 'If your map lacks it, move it there. If not, move only this file out of the Studio data folder, not its folder.'}`),
      ...faults.filter((f) => f.kind === 'copy').map((f) => `${shown(f.path)} holds ${last(f.about[0]!)}, as only a map does, and it is not the map in mpmissions. Move it out of the Studio data folder: a backup, or another map, belongs outside it.`)],
    warnings: faults.filter((f) => f.kind === 'missing').map((f) => `${shown(f.path)} is missing. Copy it from your server now: Export makes no folder without it.`),
  };
}
