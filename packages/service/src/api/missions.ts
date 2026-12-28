// What counts as a map of the server, and which files only the running server uses: one answer for every part of Studio (docs/records/milestone-2/loot-files.md, R-11 and R-12). It goes by the paths alone.
import { posix } from 'node:path';

const low = (s: string) => s.toLowerCase(); const CORE_FILE = 'cfgeconomycore.xml', LIMITS_FILE = 'cfglimitsdefinition.xml';
const below = (path: string, workDir: string): string | null => { const root = `${workDir.replace(/\/+$/, '')}/`; return path.startsWith(root) ? path.slice(root.length) : null; };

/** The folder of a map of its own right in mpmissions, or one somewhere else that does not lie with the mods: a mod can bring an example of any file of a map, also with the folders of a map around it. The game reads none of those. */
const mayBeMission = (dir: string): boolean => /^mpmissions\/[^/]+$/i.test(dir) || !low(dir).split('/').includes('mods');

/** The files of this name that belong to a map, and not to an example a mod brings. */
export const mapFiles = (listed: readonly string[], workDir: string, name: string): string[] => listed.filter((p) => { const rel = below(p, workDir); return rel !== null && low(posix.basename(p)) === name && mayBeMission(posix.dirname(rel)); });
/** The lists of categories and tiers that count: those of a map. */
export const missionLimits = (listed: readonly string[], workDir: string): string[] => mapFiles(listed, workDir, LIMITS_FILE);
/** The list of each mod's example, for words that say why it does not count. */
export const exampleLimits = (listed: readonly string[], workDir: string): string[] => { const real = new Set(missionLimits(listed, workDir)); return listed.filter((p) => low(posix.basename(p)) === LIMITS_FILE && !real.has(p)); };
/** Each cfgeconomycore.xml the game reads: in a folder of its own in mpmissions, or beside the list of categories and tiers of a map. */
export function missionCores(listed: readonly string[], workDir: string): string[] {
  const maps = new Set(missionLimits(listed, workDir).map((p) => low(posix.dirname(p))));
  return listed.filter((p) => { const rel = below(p, workDir); return rel !== null && low(posix.basename(p)) === CORE_FILE && (/^mpmissions\/[^/]+$/i.test(posix.dirname(rel)) || maps.has(low(posix.dirname(p)))); });
}

/** The name of the other map in whose folder this file lies, beside the one with this mission folder. Null: it lies with none. */
export function otherMap(path: string, mission: string): string | null {
  const all = posix.dirname(mission); if (!/(^|\/)mpmissions$/i.test(all) || !low(path).startsWith(`${low(all)}/`)) return null;
  const [name, ...rest] = path.slice(all.length + 1).split('/'); return rest.length && low(name!) !== low(posix.basename(mission)) ? name! : null;
}

/** The whole loot file of a map, in the example of a map that a mod brought: `inside` are the folders between the mod's own and the file. A file such an example has beside it, of the mod's own items, is one like any other of that mod. */
export const exampleOfMap = (inside: readonly string[], file: string): boolean => low(file) === 'types.xml' && low(inside.at(-1) ?? '') === 'db' && inside.length > 1 && (low(inside.at(-3) ?? '') === 'mpmissions' || /.\../.test(inside.at(-2)!)); // a map's folder is called name.map

/**
 * What the running server keeps for itself: storage_1 and the like straight in the folder of a map, and the folder battleye of the server or its profile. Studio reads nothing there, and so says nothing about it.
 * A folder of one of these names anywhere else, with a mod or deeper in a map, is one like any other: Studio reads it, so Export has to name what Git passes over there.
 */
export function serverKeeps(path: string, workDir: string): boolean {
  const rel = below(path, workDir); if (rel === null) return false;
  return /^mpmissions\/[^/]+\/storage_-?\d+\//i.test(rel) || (/(^|\/)battleye\//i.test(rel) && !/^mpmissions\//i.test(rel) && !low(rel).split('/').includes('mods'));
}
