// Does the working copy hold one complete map, the one it started with? (docs/records/what-studio-supports.md, "Normal use", point 2; docs/records/milestone-2/loot-files.md, R-11.)
// Export and the first start both ask here. It goes by the paths alone. The last check works the same out by itself (last-check.ts, R-13).
//
// THE ADVICE IS AS DANGEROUS AS THE LIST: what the owner moves out of the working copy, Export then calls "Delete" on the server. So (fresh review of pull request 111):
// - while the map is not whole, it says only how to put the map back, as it was. What lies elsewhere waits (`later`);
// - a whole folder is one to move out only when the server can have nothing of it, from the start or from an export, and only if the owner knows it for a copy; otherwise a file is named by itself;
// - nothing is ever to be moved INTO the map but what was there, or what the server has.
// map-advice.test.ts obeys every sentence in many setups and looks at the server afterwards.
import { posix } from 'node:path';
import type { CheckItem, WorkingCopyChange } from './checks';
import { serverKeeps } from './missions';

const low = (s: string) => s.toLowerCase();
/** The files that every map has, from its own folder. */
export const MAP_NEEDS = ['cfgeconomycore.xml', 'cfglimitsdefinition.xml', 'db/types.xml'] as const;

export interface MapFault {
  /** `gone`: the map of the start is not there. `moved`: files of it are gone, and lie at the same place in another folder. `extra`: a further folder in mpmissions. `several`: more than one was there at the start. `copy`: a folder somewhere else is a map. `loose`: a file that only a map has lies somewhere else. `missing`: the map lacks one of its files. */
  kind: 'none' | 'gone' | 'moved' | 'extra' | 'several' | 'copy' | 'loose' | 'missing';
  /** The folder it is about, or for `loose` and `missing` the file, from the working copy on. */ path: string;
  /** `gone`: the only folder that is there now instead, when it is a map. `moved`: that folder, and the files by the places where they belong. `extra`: the map, or without one the other folders. `several`: all of them. `copy`: the files that show it. */ about: string[];
  /** `moved`, `missing`: what else the server has in the map and is gone here. What has a line of its own is not among it. */ more?: string[];
  /** `missing`: it was there at the start. `extra`, `loose`: the server can have it, or something of it. */ before: boolean;
  /** Something else has to be put right first, so nothing is said of this one yet. */ later?: true;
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

/** `start`: the files of the first saved copy. Null: there is none yet, or Studio has not changed anything. `onServer`: what the server can have now, in small letters; without it, what was there at the start. */
export function mapFaults(now: readonly string[], start: readonly string[] | null, workDir: string, onServer?: ReadonlySet<string>): MapFault[] {
  const root = `${low(workDir)}/`; const mine = (l: readonly string[]) => l.filter((p) => !serverKeeps(p, workDir)); const here = mine(now), first = start === null ? null : mine(start);
  const maps = folders(here, root), before = first === null ? null : folders(first, root); const full = (name: string) => `${workDir}/mpmissions/${name}`;
  const has = new Set(here.map(low)), had = new Set((first ?? []).map(low)); const server = onServer ? new Set(mine([...onServer])) : had; const serverHas = (dir: string) => [...server].some((p) => p.startsWith(`${low(dir)}/`));
  /** What the server has in this map and is gone here, as the owner knows its name. */
  const goneFrom = (map: string) => [...(first ?? []), ...[...server].filter((p) => !had.has(p))].filter((p) => low(p).startsWith(`${low(map)}/`) && server.has(low(p)) && !has.has(low(p)));
  const isMap = (dir: string) => MAP_NEEDS.some((f) => has.has(`${low(dir)}/${f}`));
  const one: MapFault[] = [], rest: MapFault[] = [];
  if (before !== null && before.size > 1) one.push({ kind: 'several', path: `${workDir}/mpmissions`, about: [...before.values()].map(full), before: true });
  else {
    const lost = [...(before ?? [])].filter(([k]) => !maps.has(k)); const mineNow = [...maps].find(([k]) => before?.has(k));
    for (const [, name] of lost) one.push({ kind: 'gone', path: full(name), about: maps.size === 1 ? [...maps.values()].map(full).filter(isMap) : [], before: true });
    if (!maps.size && !lost.length) one.push({ kind: 'none', path: `${workDir}/mpmissions`, about: [], before: false });
    const others = [...[...maps].filter(([k]) => k !== mineNow?.[0]).map(([, n]) => full(n)), ...[...copies(here, root).values()].map((c) => c.dir)];
    const elsewhere = mineNow && moved(full(mineNow[1]), others, here, goneFrom(full(mineNow[1])));
    if (elsewhere) one.push({ kind: 'moved', path: full(mineNow![1]), about: [elsewhere.dir, ...elsewhere.files], more: elsewhere.more, before: true });
    if (maps.size > 1) for (const [k, name] of maps) if (k !== mineNow?.[0]) rest.push({ kind: 'extra', path: full(name), about: mineNow ? [full(mineNow[1])] : [...maps].filter(([o]) => o !== k).map(([, n]) => full(n)), before: serverHas(full(name)) });
    if (!elsewhere) for (const [k, name] of maps) if (!before?.size || before.has(k)) {
      const needs = MAP_NEEDS.map((f) => `${full(name)}/${f}`), lacks = needs.filter((p) => !has.has(low(p))); if (!lacks.length) continue; const more = goneFrom(full(name)).filter((p) => !needs.some((n) => low(n) === low(p)));
      for (const p of lacks) one.push({ kind: 'missing', path: p, about: [], more, before: had.has(low(p)) });
    }
  }
  // a copy of a map in a folder that is one too many is named with that folder
  const told = [...one, ...rest].filter((f) => f.kind === 'extra' || f.kind === 'several').flatMap((f) => (f.kind === 'several' ? f.about : [f.path])).map(low);
  for (const [key, { dir, files }] of copies(here, root)) {
    if (told.some((t) => key.startsWith(`${t}/`))) continue; const whole = ![low(workDir), `${root}mpmissions`].includes(key) && MAP_NEEDS.filter((f) => has.has(`${key}/${f}`)).length > 1 && !serverHas(dir);
    rest.push(...(whole ? [{ kind: 'copy' as const, path: dir, about: here.filter((p) => MAP_NEEDS.some((f) => low(p) === `${key}/${f}`)), before: false }] : files.map((path) => ({ kind: 'loose' as const, path, about: [], before: server.has(low(path)) }))));
  }
  return [...one, ...rest.map((f) => (one.length ? { ...f, later: true as const } : f))];
}

/**
 * Files that the server has in the map's folder and that are gone from it here (`gone`), while they lie at the same place below another folder: the map, or a part of it, was moved. Looked for in the folders that are one too many or hold
 * a file that only a map has, there also for a part of the map with the name of that folder (`expansion`, one level too high), and in every folder with the map's own name. Not in others: a loot file that he moves to another folder of
 * the map is his to move.
 */
function moved(map: string, others: readonly string[], here: readonly string[], gone: readonly string[]): { dir: string; files: string[]; /** What is gone too, and is not there. */ more: string[] } | undefined {
  const at = low(map), name = `/${posix.basename(at)}/`; const places = new Map<string, [string, string[]]>(); // the folder, and what its files are called from the map on
  for (const d of others) { const part = `/${posix.basename(low(d))}`; places.set(low(d), [d, ['', ...new Set(gone.flatMap((g) => { const dir = posix.dirname(low(g)).slice(at.length); const i = `${dir}/`.indexOf(`${part}/`); return i < 0 ? [] : [dir.slice(0, i) + part]; }))]]); }
  for (const p of here) for (let i = low(p).indexOf(name); i >= 0; i = low(p).indexOf(name, i + 1)) { const d = p.slice(0, i + name.length - 1); if (low(d) !== at && !low(d).split('/').includes('mods') && !places.has(low(d))) places.set(low(d), [d, ['']]); }
  let best: { dir: string; files: string[]; more: string[] } | undefined;
  for (const [key, [dir, parts]] of places) for (const part of parts) {
    const there = new Set(here.filter((p) => low(p).startsWith(`${key}/`)).map((p) => at + part + low(p).slice(key.length))); const files = gone.filter((g) => there.has(low(g)));
    if (files.length > (best?.files.length ?? 0)) best = { dir, files, more: gone.filter((g) => !there.has(low(g))) };
  }
  return best;
}

const last = (path: string) => posix.basename(path);
const and = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
const ANOTHER = 'For another map, set up a Studio data folder of its own.';

/** What stands on Export, and what to do. `files`: the list, so that nothing on it about such a folder is called "Delete" or "New file". */
export function mapItems(faults: readonly MapFault[], files: readonly WorkingCopyChange[]): CheckItem[] {
  const wait = faults.filter((f) => f.later); let first = true;
  return faults.filter((f) => !f.later).map(({ kind, path, about, before, more = [] }): CheckItem => {
    const dirs = [path, ...(kind === 'gone' || kind === 'several' ? about : kind === 'moved' ? about.slice(0, 1) : []), ...(first ? wait.map((f) => f.path) : [])].map(low); first = false;
    const also = files.filter((f) => dirs.some((d) => low(f.path) === d || low(f.path).startsWith(`${d}/`))).map((f) => f.path); const rows = also.length ? { also } : {};
    const rest = more.length ? ` ${more.length === 1 ? 'Another file' : `${more.length} other files`} of the map ${more.length === 1 ? 'is' : 'are'} gone too, such as ${last(more[0]!)}: put back everything that you did not take out yourself.` : '';
    switch (kind) {
      case 'none': return { path, detail: 'There is no map in this folder of your working copy. Copy the whole folder of the map that your server runs into it, and save it in Git.', ...rows };
      case 'gone': return { path, detail: `Your map ${last(path)} is not in its place in your working copy any more. Put its folder back straight into mpmissions, with everything that was in it, or go back in History to before it went. Do not delete anything of the map on your server.${about.length ? ` If ${last(about[0]!)} is the same map with another name, only give it its old name again. ${ANOTHER}` : ''}`, ...rows };
      case 'moved': { const one = about.length === 2; return { path, detail: `${one ? 'A file' : `${about.length - 1} files`} of your map ${one ? 'is' : 'are'} gone from this folder, such as ${about[1]!.slice(path.length + 1)}, and ${one ? 'one' : 'files'} with the same ${one ? 'name lies' : 'names lie'} in ${about[0]}. If you moved ${one ? 'it there, move it' : 'them there, move them'} back. If not, copy ${one ? 'it' : 'them'} from your server into this folder, or go back in History to before ${one ? 'it' : 'they'} went.${rest} Do not delete anything of the map on your server.`, ...rows }; }
      case 'extra': return { path, detail: `Studio works with one map, and beside this folder there is ${and(about.map(last))}. Move the one that your server does not run out of server-copy. A backup belongs outside it too.${before ? ' Your server can have files of this folder: they are then on the list to delete there.' : ''} ${ANOTHER}`, ...rows };
      case 'several': return { path, detail: `When Studio was set up, this folder held ${and(about.map(last))}. Studio works with one map. Do not take one out now: its files would then be on the list to delete on your server. Set up a new Studio data folder that has only the map your server runs.`, ...rows };
      case 'copy': return { path, detail: `This folder holds ${and(about.map((p) => p.slice(path.length + 1)))}, as only a map does, and it is not your map in mpmissions. If all of it is a backup or another map, move the folder out of server-copy. If your server needs anything else in it, move only those files out.`, ...rows };
      case 'loose': return { path, detail: `Only a map has such a file, and this one does not lie in the folder of your map. Move only this file out of server-copy, not the folder it lies in.${before ? ' Your server can have it too: it is then on the list to delete there.' : ''}`, also: [path] };
      case 'missing':
        return { path, detail: before ? `The map needs this file, and it is gone from your working copy.${rest} Put it back as it was, or go back in History to before it went.` : `The map needs this file, and your working copy does not have it, so Studio cannot tell what your server goes by.${rest} Copy it from the same place on your server, and save it in Git.`, ...rows };
    }
  });
}

/** What stops the first save: more than one map, or a copy of one. Saved now, they could never be taken out again without files to delete on the server. A file that the map lacks is only a warning here. */
export function mapsAtSetup(paths: readonly string[], workDir: string): { problems: string[]; warnings: string[] } {
  const faults = mapFaults(paths, null, workDir); // all at once here: nothing is on a list yet
  const shown = (p: string) => p.replaceAll('/', '\\'); const loose = faults.filter((f) => f.kind === 'loose'); const inMaps = `${low(workDir)}/mpmissions`; const whole = paths.some((p) => low(p).startsWith(`${inMaps}/`) && MAP_NEEDS.some((f) => /^[^/]+$/.test(low(p).slice(inMaps.length + 1, -f.length - 1)) && low(p).endsWith(`/${f}`)));
  const spilt = !whole && loose.some((f) => low(posix.dirname(f.path)) === inMaps);
  const extra = spilt ? [] : faults.filter((f) => f.kind === 'extra').map((f) => last(f.path)); // the folders of a map that was copied without its own folder are not maps
  return {
    problems: [...(extra.length ? [`There are ${extra.length} folders in ${shown(`${workDir}/mpmissions`)}: ${and(extra)}. Studio works with one map. Leave only the one that your server runs, and move the others out of the Studio data folder. ${ANOTHER}`] : []),
      ...loose.map((f) => `${shown(f.path)} belongs in the folder of a map. ${spilt ? `Your server has a folder with the name of the map in mpmissions, such as empty.deerisle: copy that whole folder, not what is in it, and take away what lies straight in mpmissions now.` : 'Move only this file out of the Studio data folder, not the folder it lies in.'}`),
      ...faults.filter((f) => f.kind === 'copy').map((f) => `${shown(f.path)} holds ${and(f.about.map((p) => p.slice(f.path.length + 1)))}, as only a map does, and it is not the map in mpmissions. If all of it is a backup or another map, move the folder out of the Studio data folder. If your server needs anything else in it, move only those files out.`)],
    warnings: faults.filter((f) => f.kind === 'missing').map((f) => `${shown(f.path)} is missing. Copy it from your server now: Export makes no folder without it.`),
  };
}
