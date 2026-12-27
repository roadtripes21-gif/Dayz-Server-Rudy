// What the game reads: the map's own loot file, and each file a line in cfgeconomycore.xml names. Nothing about a mod or a map is written down here (D-016).
import type { TypesEntry } from '../types-doc';
import type { EconomyCore, LootLine } from './lines';

/** The folder in the mission folder where Studio lets the mods' loot files lie on the server, each mod in a folder of its own. */
export const LOOT_FOLDER = 'mod_loot';
export interface Place { /** Inside the mission folder. */ folder: string; file: string }
/** Studio's own loot file, for items that have no entry in any other. It lies in the mission folder of the working copy too. */
export const OWN_PLACE: Place = { folder: `${LOOT_FOLDER}/Added_by_Studio`, file: 'added_types.xml' };

/** The same for two ways to write one file (Windows: capitals, the slash, and a dot or space at the end of the file's name make no difference). Null when it leaves the mission folder. */
export function lineKey(folder: string, file: string): string | null {
  const parts = `${folder}/${file}`.replaceAll('\\', '/').split('/').filter((p) => p !== '' && p !== '.');
  return parts.some((p) => /^\.\.[ .]*$/.test(p)) || /^([\\/]|[A-Za-z]:)/.test(folder) ? null : parts.join('/').replace(/[ .]+$/, '').toLowerCase();
}
const keyOf = (p: Place): string => lineKey(p.folder, p.file)!;

/** How much of a name counts: the whole path has to stay below the 259 signs Windows allows. */
const MOST = { folder: 60, file: 40 };
/** Every folder and file name seen in this file on a real server is of letters, figures and _ only, so that is what Studio gives them. */
function safe(name: string, none: string, most: number): string {
  const s = name.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, most) || none;
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s) ? `${s}_` : s; // names Windows keeps for itself
}
export function safePlace(mod: string, inside: readonly string[], file: string): Place {
  return { folder: `${LOOT_FOLDER}/${safe([mod, ...inside].join('_'), 'mod', MOST.folder)}`, file: `${safe(file.replace(/\.xml$/i, ''), 'types', MOST.file)}.xml` };
}

/** The place on the server for a loot file that lies with its mod. */
export const placeOfMod = (f: Pick<LootFileIn, 'path' | 'mod' | 'inside'>): Place => safePlace(f.mod ?? 'mod', f.inside, f.path.slice(f.path.lastIndexOf('/') + 1));

export interface LootFileIn {
  path: string; mod: string | null; /** Its path from the mission folder, when it lies in there. */ inMission: string | null; /** The folders between the mod's own folder and the file. */ inside: string[];
  /** The map's own loot file, which the game reads without a line. */ base: boolean;
  /** Null: it could not be read, and `message` says why. */ entries: readonly Pick<TypesEntry, 'name'>[] | null; message?: string;
  /** Categories and tiers in it that the map does not define. `idle`: how many of the items have no stock, so that sorting them changes nothing in the file. `stuck`: how many Studio cannot put right at all, because their entry has an unusual layout, or because it is the name of a usage. */ strange: { name: string; items: number; idle?: number; stuck?: number }[];
}
export type LootStatus = /** The map's own file. */ 'base' | 'loaded' | /** One line and the game reads it. */ 'ready' | /** The same, but there is something to look at first: `strange` or `maybe`. */ 'look' | 'unreadable' | /** There is no place Studio can name for it. */ 'no place' | /** cfgeconomycore.xml cannot be read, so nobody knows. */ 'unknown';
export interface LootFileNow {
  path: string; mod: string | null; status: LootStatus; items: number; /** Where a line says it lies on the server. Null: the game reads it without a line, or there is no such place. */ place: Place | null;
  /** Lines that can mean this file, where it is not clear which file is meant: the game may read this one already. */ maybe: Place[];
  /** It lies in that place in the working copy as well. */ inPlace: boolean; /** Which line names it, from 0. */ line: number | null; why: string | null; strange: LootFileIn['strange']; /** Items that stand in it more than once. */ twice: string[];
}
export interface LootLineNow extends LootLine {
  /** The file of the working copy it means. */ path: string | null; /** `unclear`: the files it can mean. Those of its name, or for a line in Studio's folder those that would get that place. */ could: string[];
  /** `here`: the file lies there. `planned`: it lies with its mod, and that is the place Studio gives it on the server. `by name`: a line somebody wrote for a folder the working copy does not have, and one mod has a file of that name. */
  how: 'here' | 'planned' | 'by name' | 'unclear' | 'outside' | 'missing';
  /** A line before it already names that file. */ again: boolean;
}
export interface LootNow { lines: LootLineNow[]; files: LootFileNow[] }

/** `core`: null when cfgeconomycore.xml cannot be read. `all`: every file of the working copy, for lines that name something else than a loot file. */
export function lootFiles(core: Pick<EconomyCore, 'lines'> | null, files: readonly LootFileIn[], all: readonly { path: string; inMission: string | null }[]): LootNow {
  const here = new Map(all.flatMap((f) => (f.inMission === null ? [] : [[f.inMission.toLowerCase(), f.path] as const])));
  const outside = all.filter((f) => f.inMission === null); const nameOf = (p: string) => p.slice(p.lastIndexOf('/') + 1);
  const cut = (key: string) => { const [, folder = '', file = ''] = key.split('/'); return folder.length >= MOST.folder || file.length >= MOST.file + '.xml'.length; };
  const places = new Map<string, Place | string>(); const taken = new Map<string, string[]>();
  for (const f of files) {
    if (f.base) continue;
    if (f.inMission === null) { const p = placeOfMod(f); places.set(f.path, p); taken.set(keyOf(p), [...(taken.get(keyOf(p)) ?? []), f.path]); continue; }
    const at = f.inMission.lastIndexOf('/'); const p = { folder: f.inMission.slice(0, Math.max(at, 0)), file: f.inMission.slice(at + 1) };
    places.set(f.path, at < 0 ? 'It lies loose in the mission folder. A line names a folder, so put it in a folder of its own there.' : /^[A-Za-z0-9_.\-/]+$/.test(f.inMission) ? p : 'Its name or folder has a space or another sign that is not a letter, a figure, _, - or a dot. Rename it.');
  }
  for (const [key, paths] of taken) if (paths.length > 1 || here.has(key)) for (const p of paths) places.set(p, `On the server it would get the same place as ${[...paths.filter((q) => q !== p), ...(here.has(key) ? [here.get(key)!] : [])].join(' and ')}. Rename one of them${cut(key) ? `. Only the first ${MOST.folder} signs of a mod's folder and the first ${MOST.file} of a file's name count` : ''}.`);
  const planned = new Map(files.flatMap((f) => { const p = places.get(f.path); return p && typeof p !== 'string' && f.inMission === null ? [[keyOf(p), f.path] as const] : []; }));

  const seen = new Set<string>();
  const lines = (core?.lines ?? []).map((l): LootLineNow => {
    const key = lineKey(l.folder, l.file); const found = ((): Pick<LootLineNow, 'path' | 'how' | 'could'> => {
      if (key === null) return { path: null, how: 'outside', could: [] };
      if (here.has(key)) return { path: here.get(key)!, how: 'here', could: [] }; if (planned.has(key)) return { path: planned.get(key)!, how: 'planned', could: [] };
      const wanting = taken.get(key) ?? []; if (wanting.length > 1) return { path: null, how: 'unclear', could: wanting }; const named = key.startsWith(`${LOOT_FOLDER}/`) ? [] : outside.filter((f) => nameOf(f.path).toLowerCase() === nameOf(key)); // a line of Studio's own says which mod it is about, so another mod's file of that name is not it
      return named.length === 1 ? { path: named[0]!.path, how: 'by name', could: [] } : { path: null, how: named.length ? 'unclear' : 'missing', could: named.map((f) => f.path) };
    })();
    const again = [key, found.path].some((k) => k !== null && seen.has(k)); for (const k of [key, found.path]) if (k !== null) seen.add(k);
    return { ...l, ...found, again };
  });
  return {
    lines,
    files: files.map((f): LootFileNow => {
      const isTypes = (l: LootLineNow) => l.type.toLowerCase() === 'types'; const line = f.base ? -1 : lines.findIndex((l) => l.path === f.path && isTypes(l));
      const maybe = line >= 0 ? [] : lines.filter((l) => isTypes(l) && l.could.includes(f.path)).map((l) => ({ folder: l.folder, file: l.file })); const place = places.get(f.path); const names = new Set<string>(); const twice = new Set<string>();
      for (const e of f.entries ?? []) { const n = e.name.toLowerCase(); if (names.has(n)) twice.add(e.name); names.add(n); }
      const status: LootStatus = f.base ? 'base' : !core ? 'unknown' : line >= 0 ? 'loaded' : !f.entries ? 'unreadable' : typeof place !== 'object' ? 'no place' : f.strange.length || maybe.length ? 'look' : 'ready';
      return {
        path: f.path, mod: f.mod, status, items: names.size, place: line >= 0 ? { folder: lines[line]!.folder, file: lines[line]!.file } : typeof place === 'object' ? place : null, maybe, inPlace: f.inMission !== null,
        line: line < 0 ? null : line, why: !f.entries ? f.message ?? 'It could not be read.' : status === 'no place' ? place as string : null, strange: f.strange, twice: [...twice],
      };
    }),
  };
}

export interface SharedItem { name: string; /** In the order the game reads them. */ paths: string[]; /** The file whose entry counts. */ counts: string; /** False: nobody who made the game says so. It is what server owners report. */ sure: boolean }
/**
 * Items that stand in more than one of these files, given in the order the game reads them. An extra file may give an item of the map's own file other values: that is what extra files are for.
 * What the game does with two extra files is not written down by its makers; server owners report that the last one counts.
 */
export function sharedItems(files: readonly Pick<LootFileIn, 'path' | 'base' | 'entries'>[]): SharedItem[] {
  const by = new Map<string, { name: string; paths: string[]; extra: number }>();
  for (const f of files) for (const n of new Map((f.entries ?? []).map((e) => [e.name.toLowerCase(), e.name] as const))) {
    const at = by.get(n[0]) ?? by.set(n[0], { name: n[1], paths: [], extra: 0 }).get(n[0])!; at.name = n[1]; at.paths.push(f.path); if (!f.base) at.extra++;
  }
  return [...by.values()].filter((s) => s.paths.length > 1).map((s) => ({ name: s.name, paths: s.paths, counts: s.paths.at(-1)!, sure: s.extra === 1 }));
}
