// What the game reads: the map's own loot file, and each file a line in cfgeconomycore.xml names. Nothing about a mod or a map is written down here (D-016).
import type { TypesEntry } from '../types-doc';
import { isLootLine, type EconomyCore, type LootLine } from './lines';
import { lineKey } from './places';

/** The folder in the mission folder where Studio lets the mods' loot files lie on the server, each mod in a folder of its own. */
export const LOOT_FOLDER = 'mod_loot';
export interface Place { /** Inside the mission folder. */ folder: string; file: string }
/** Studio's own loot file, for items that have no entry in any other. It lies in the mission folder of the working copy too. */
export const OWN_PLACE: Place = { folder: `${LOOT_FOLDER}/Added_by_Studio`, file: 'added_types.xml' };

const keyOf = (p: Place): string => lineKey(p.folder, p.file)!;
/** Nothing of a mod may go there, whether Studio's own file is there yet or not. */
const OWN_FOLDER = `${OWN_PLACE.folder}/`.toLowerCase();
/** Every place in Studio's folder: there a file is never meant for two kinds, whoever put it there. */
const STUDIO = `${LOOT_FOLDER}/`;

/** Where that comes from, and what to do. */
export const WHY_IGNORED = 'Usually a folder it lies in has a name that begins with storage_: give that folder another name. Or a mod brought a file named .gitignore: delete that one.';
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

/** It lies with its mod, and would get the very place of Studio's own loot file. */
export const wantsOwnPlace = (f: Pick<LootFileIn, 'path' | 'mod' | 'inside' | 'inMission'>): boolean => f.inMission === null && keyOf(placeOfMod(f)) === keyOf(OWN_PLACE);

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
  /** It lies in that place in the working copy as well. */ inPlace: boolean; /** Which line names it, from 0. */ line: number | null; /** That line is for a folder the working copy does not have, and this is only the one file with that name: nothing proves that it is the one. Export copies nothing to that folder. */ guess: boolean; why: string | null; strange: LootFileIn['strange']; /** Items that stand in it more than once. */ twice: string[]; /** Git was told to pass over it, so Export cannot copy it. */ passed?: true;
}
export interface LootLineNow extends LootLine {
  /** The file of the working copy it means. */ path: string | null; /** `unclear`: the files it can mean. Those of its name, or for a line in Studio's folder those that would get that place. */ could: string[];
  /** `here`: the file lies there. `planned`: it lies with its mod, and that is the place Studio gives it on the server. `by name`: a line somebody wrote for a folder the working copy does not have, and one mod has a file of that name. */
  how: 'here' | 'planned' | 'by name' | 'unclear' | /** The place of a mod's loot file (`could`), and this line or another one for it names it as something else than loot. */ 'other kind' | 'outside' | 'missing';
  /** A line before it already names that file. */ again: boolean; /** With `unclear`: the file that was at this place while the line was there. The one in `could` is another, that would slip into its place. */ was?: string;
}
export interface LootNow { lines: LootLineNow[]; files: LootFileNow[] }

/**
 * Which file belongs at each place, and whether that is certain: the one answer for the screen, the proposals and Export (`whereLootLies` in the service asks it, and nothing else does).
 * `core`: null when cfgeconomycore.xml cannot be read. `all`: every file of the working copy, for lines that name something else than a loot file; `passed`: Git was told to pass over it.
 * `was`: by the key of a line, another file that had its place while the line was there. A line is for the file it was approved for, so the one that would get that place now does not get it.
 */
export function lootFiles(core: Pick<EconomyCore, 'lines'> | null, files: readonly LootFileIn[], all: readonly { path: string; inMission: string | null; passed?: boolean }[], was: ReadonlyMap<string, string> = new Map()): LootNow {
  const passed = new Set(all.flatMap((f) => (f.passed ? [f.path] : [])));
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
  for (const [key, paths] of taken) if (key.startsWith(OWN_FOLDER)) for (const p of paths) places.set(p, 'On the server it would lie in the folder that Studio keeps for its own loot file. Give the folder of the mod in your working copy another name.');
    else if (paths.length > 1 || here.has(key)) for (const p of paths) places.set(p, `On the server it would get the same place as ${[...paths.filter((q) => q !== p), ...(here.has(key) ? [here.get(key)!] : [])].join(' and ')}. Rename one of them${cut(key) ? `. Only the first ${MOST.folder} signs of a mod's folder and the first ${MOST.file} of a file's name count` : ''}.`);
  const kinds = new Map<string, string[]>(); for (const l of core?.lines ?? []) { const k = lineKey(l.folder, l.file); if (k !== null) kinds.set(k, [...(kinds.get(k) ?? []), l.type]); }
  /** What a line takes the file at this place for, when that is not loot. In the mission folder a file can be meant for both, and it goes nowhere. Not so in Studio's folder. */
  const otherKind = (key: string, lies: boolean) => { const all = kinds.get(key) ?? []; return lies && !key.startsWith(STUDIO) && all.some((type) => isLootLine({ type })) ? undefined : all.find((type) => !isLootLine({ type })); };
  const mixed = new Set([...kinds].flatMap(([key, all]) => (key.startsWith(STUDIO) && all.some((type) => isLootLine({ type })) && all.some((type) => !isLootLine({ type })) ? [key] : [])));
  for (const f of files) { const p = places.get(f.path); if (typeof p !== 'object') continue; const type = otherKind(keyOf(p), f.inMission !== null); if (type === undefined) continue;
    if (f.inMission === null || keyOf(p).startsWith(STUDIO)) mixed.add(keyOf(p)); places.set(f.path, `cfgeconomycore.xml names its place, ${p.folder}/${p.file}, as "${type}" and not as a loot file. Put type="types" in that line by hand if it is meant for this file, or take the line out by hand.`); }
  const planned = new Map(files.flatMap((f) => { const p = places.get(f.path); return p && typeof p !== 'string' && f.inMission === null ? [[keyOf(p), f.path] as const] : []; }));
  const slipped = new Map<string, string>(); for (const [key, before] of was) { const path = planned.get(key); if (path === undefined) continue; planned.delete(key); slipped.set(key, path); const p = places.get(path) as Place;
    places.set(path, `cfgeconomycore.xml names its place, ${p.folder}/${p.file}, already, but that line was for another file: ${before}. If this one is to be read instead, press "Stop reading it" at that line and save that. Then tick this file.`); }

  for (const f of files) if (passed.has(f.path) && typeof places.get(f.path) === 'object') places.set(f.path, `Git was told to ignore this file, so Studio cannot save it or copy it to your server. ${WHY_IGNORED}`);

  const seen = new Set<string>();
  const lines = (core?.lines ?? []).map((l): LootLineNow => {
    const key = lineKey(l.folder, l.file); const found = ((): Pick<LootLineNow, 'path' | 'how' | 'could' | 'was'> => {
      if (key === null) return { path: null, how: 'outside', could: [] };
      const lies = here.get(key), wanting = taken.get(key) ?? [];
      if (lies !== undefined && passed.has(lies) && wanting.length) return { path: null, how: 'unclear', could: [lies, ...wanting] }; // Export can only copy the other one, so nobody can say which of them the server gets
      if (lies !== undefined && !mixed.has(key)) return { path: lies, how: 'here', could: [] }; if (planned.has(key)) return { path: planned.get(key)!, how: 'planned', could: [] };
      if (slipped.has(key)) return { path: null, how: 'unclear', could: [slipped.get(key)!], was: was.get(key)! };
      if (lies === undefined && (wanting.length > 1 || (wanting.length && key.startsWith(OWN_FOLDER)))) return { path: null, how: 'unclear', could: wanting }; if (mixed.has(key)) return { path: null, how: 'other kind', could: lies === undefined ? wanting : [lies] }; const named = key.startsWith(`${LOOT_FOLDER}/`) ? [] : outside.filter((f) => nameOf(f.path).toLowerCase() === nameOf(key)); // a line of Studio's own says which mod it is about, so another mod's file of that name is not it
      return named.length === 1 ? { path: named[0]!.path, how: 'by name', could: [] } : { path: null, how: named.length ? 'unclear' : 'missing', could: named.map((f) => f.path) };
    })();
    const again = [key, found.path].some((k) => k !== null && seen.has(k)); for (const k of [key, found.path]) if (k !== null) seen.add(k);
    return { ...l, ...found, again };
  });
  return {
    lines,
    files: files.map((f): LootFileNow => {
      const namesIt = (l: LootLineNow) => l.path === f.path && isLootLine(l); const sure = lines.findIndex((l) => namesIt(l) && l.how !== 'by name'); const line = f.base ? -1 : sure >= 0 ? sure : lines.findIndex(namesIt);
      const maybe = line >= 0 ? [] : lines.filter((l) => isLootLine(l) && l.how !== 'other kind' && l.could.includes(f.path)).map((l) => ({ folder: l.folder, file: l.file })); const place = places.get(f.path); const names = new Set<string>(); const twice = new Set<string>();
      for (const e of f.entries ?? []) { const n = e.name.toLowerCase(); if (names.has(n)) twice.add(e.name); names.add(n); }
      const status: LootStatus = f.base ? 'base' : !core ? 'unknown' : line >= 0 ? 'loaded' : !f.entries ? 'unreadable' : typeof place !== 'object' ? 'no place' : f.strange.length || maybe.length ? 'look' : 'ready';
      return {
        path: f.path, mod: f.mod, status, items: names.size, place: line >= 0 ? { folder: lines[line]!.folder, file: lines[line]!.file } : typeof place === 'object' ? place : null, maybe, inPlace: f.inMission !== null,
        line: line < 0 ? null : line, guess: line >= 0 && lines[line]!.how === 'by name', why: !f.entries ? f.message ?? 'It could not be read.' : status === 'no place' ? place as string : null, strange: f.strange, twice: [...twice], ...(passed.has(f.path) ? { passed: true as const } : {}),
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
