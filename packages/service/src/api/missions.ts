// What counts as a map of the server, and which files only the running server uses: one answer for every part of Studio (docs/records/milestone-2/loot-files.md, R-11 and R-12). It goes by the paths alone.
import { posix } from 'node:path';

const low = (s: string) => s.toLowerCase(); const CORE_FILE = 'cfgeconomycore.xml', LIMITS_FILE = 'cfglimitsdefinition.xml';
const below = (path: string, workDir: string): string | null => { const root = `${workDir.replace(/\/+$/, '')}/`; return path.startsWith(root) ? path.slice(root.length) : null; };

/** The folder of a map of its own right in mpmissions, or one somewhere else that does not lie with the mods: a mod can bring an example of any file of a map, also with the folders of a map around it. The game reads none of those. */
const mayBeMission = (dir: string): boolean => /^mpmissions\/[^/]+$/i.test(dir) || !low(dir).split('/').includes('mods');

/** The files of this name that belong to a map, and not to an example a mod brings. */
export const mapFiles = (listed: readonly string[], workDir: string, name: string): string[] => listed.filter((p) => low(posix.basename(p)) === name && ofMap(p, workDir));
/** The file lies where that of a map can lie, and not with an example a mod brings. */
export const ofMap = (path: string, workDir: string): boolean => { const rel = below(path, workDir); return rel !== null && mayBeMission(posix.dirname(rel)); };
/** The lists of categories and tiers that count: those of a map. */
export const missionLimits = (listed: readonly string[], workDir: string): string[] => mapFiles(listed, workDir, LIMITS_FILE);
/** The list of each mod's example, for words that say why it does not count. */
export const exampleLimits = (listed: readonly string[], workDir: string): string[] => { const real = new Set(missionLimits(listed, workDir)); return listed.filter((p) => low(posix.basename(p)) === LIMITS_FILE && !real.has(p)); };
/** One map: its folder, and its own files, each as it is spelled there. A file that is not here is missing: that of another map never stands in for it. */
export interface GameMap { dir: string; core?: string; limits?: string; userLimits?: string; zones?: string; places?: string }
const OWN_FILES: Record<string, Exclude<keyof GameMap, 'dir'>> = { [CORE_FILE]: 'core', [LIMITS_FILE]: 'limits', 'cfglimitsdefinitionuser.xml': 'userLimits', 'areaflags.map': 'zones', 'mapgrouppos.xml': 'places' };
/** One of the files that a map has beside its db folder. */
export const isOwnFile = (path: string): boolean => Object.hasOwn(OWN_FILES, low(posix.basename(path)));
/**
 * Every map among these files: each folder right in mpmissions, and one somewhere else, not with the mods, that has the list of categories and tiers, or a db/types.xml. So a map that loses one of
 * its files is still a map, a file in it never goes by the list of another, and what the game reads there is not forgotten (Codex X-3 of 29 December, F-681).
 */
export function gameMaps(listed: readonly string[], workDir: string): GameMap[] {
  const found = new Map<string, GameMap & { base?: true }>(); const at = (dir: string) => found.get(low(dir)) ?? found.set(low(dir), { dir }).get(low(dir))!;
  for (const p of listed) {
    const rel = below(p, workDir); if (rel === null) continue; const direct = /^mpmissions\/[^/]+(?=\/)/i.exec(rel); if (direct) at(p.slice(0, p.length - rel.length + direct[0].length));
    const dir = posix.dirname(p), name = low(posix.basename(p)); if (!mayBeMission(posix.dirname(rel))) continue;
    if (Object.hasOwn(OWN_FILES, name)) at(dir)[OWN_FILES[name]!] ??= p; if (name === 'types.xml' && low(posix.basename(dir)) === 'db') at(posix.dirname(dir)).base = true;
  }
  return [...found].filter(([key, m]) => /^mpmissions\/[^/]+$/.test(below(key, low(workDir)) ?? '') || m.limits !== undefined || m.base).map(([, { base: _, ...m }]) => m).sort((a, b) => (a.dir < b.dir ? -1 : 1));
}
/** The map in whose folder this file lies, whatever the folders inside that map are called. Only when the map is the whole working copy, the mods lie in it without being part of it. */
export const mapOf = (path: string, maps: readonly GameMap[], workDir: string): GameMap | null => maps.filter((m) => low(path).startsWith(`${low(m.dir)}/`) && !(low(m.dir) === low(workDir) && low(path).slice(m.dir.length).includes('/mods/'))).sort((a, b) => b.dir.length - a.dir.length)[0] ?? null;
/** Each cfgeconomycore.xml the game reads: that of a map. */
export const missionCores = (listed: readonly string[], workDir: string): string[] => gameMaps(listed, workDir).flatMap((m) => m.core ?? []);
/** Where a loot file of a mod lies in the folder that Export fills: the folder in front of mod_loot. It needs no map there, so that nothing in it is overlooked while a map has lost a file. Null: it lies in none, or with a mod. */
export function inModLoot(path: string, workDir: string): string | null { const rel = below(path, workDir); const at = rel === null ? null : /^(?:(.+?)\/)?mod_loot\//i.exec(rel); if (!at || low(at[1] ?? '').split('/').includes('mods')) return null; return at[1] === undefined ? workDir : path.slice(0, path.length - rel!.length + at[1].length); }

/** The name of the other map in whose folder this file lies, beside the one with this mission folder. Null: it lies with none. */
export function otherMap(path: string, mission: string): string | null {
  const all = posix.dirname(mission); if (!/(^|\/)mpmissions$/i.test(all) || !low(path).startsWith(`${low(all)}/`)) return null;
  const [name, ...rest] = path.slice(all.length + 1).split('/'); return rest.length && low(name!) !== low(posix.basename(mission)) ? name! : null;
}

/** The whole loot file of a map, in the example of a map that a mod brought: `inside` are the folders between the mod's own and the file. A file such an example has beside it, of the mod's own items, is one like any other of that mod. */
export const exampleOfMap = (inside: readonly string[], file: string): boolean => low(file) === 'types.xml' && low(inside.at(-1) ?? '') === 'db' && inside.length > 1 && (low(inside.at(-3) ?? '') === 'mpmissions' || /.\../.test(inside.at(-2)!)); // a map's folder is called name.map

/**
 * What the running server keeps for itself: storage_1 and the like straight in the folder of a map (outside mpmissions in any folder, because a map can lie anywhere there), and the folder battleye of the server or its
 * profile. Studio reads and changes nothing there, and Export never copies, replaces or deletes any of it, whatever Git or an older export folder says: it holds what the players own. It goes by the path alone, so it is
 * still true when the map is gone or moved (Codex X-2 of 29 December, F-680, F-682, F-683).
 * A folder of one of these names with a mod, in mod_loot, or deeper in a map, is one like any other: Studio reads it, so Export has to name what Git passes over there.
 */
export function serverKeeps(path: string, workDir: string): boolean {
  const rel = below(path, workDir); const at = rel === null ? null : /^(?:(.+?)\/)?(?:(storage_-?\d+)|battleye)\//i.exec(rel); if (!at) return false;
  const above = low(at[1] ?? '').split('/'); if (above.includes('mods') || above.includes('mod_loot')) return false;
  if (above[0] !== 'mpmissions') return true;
  return at[2] !== undefined && above.length > 1 && (above.length === 2 || above.at(-1)!.includes('.')); // a map's folder is called name.map, also when it lies deeper, as a copy of a map can
}
/**
 * The folders among those of `serverKeeps` that only have such a name, as far as Studio can see: a storage folder with no map around it, unless it lies straight in a folder of mpmissions, and a battleye folder deeper than the server's own or
 * that of its profile, which can be any folder of the working copy. They are left alone too, but not in silence: a mod can have made one, and then the owner has to know that nothing in it is copied (fresh review of pull request 101).
 */
export function perhapsKept(everything: readonly string[], workDir: string): string[] {
  const all = new Set(everything.map(low)); const found = new Map<string, string>();
  for (const p of everything) {
    if (!serverKeeps(p, workDir)) continue; const rel = below(p, workDir)!; const at = /^(?:(.+?)\/)?(storage_-?\d+|battleye)(?=\/)/i.exec(rel)!; const above = at[1] ?? ''; if (/^mpmissions\/[^/]+$/i.test(above)) continue;
    const map = low(above === '' ? workDir : `${workDir}/${above}`); const sure = low(at[2]!) === 'battleye' ? !above.includes('/') : [CORE_FILE, LIMITS_FILE, 'db/types.xml'].some((f) => all.has(`${map}/${f}`));
    const folder = p.slice(0, p.length - rel.length + at[0].length); if (!sure && !found.has(low(folder))) found.set(low(folder), folder);
  }
  return [...found.values()];
}
