// Which loot file belongs at each place that cfgeconomycore.xml names, and whether that is certain. The Loot files screen, the proposals, Export and the list of files to delete all ask here, so that no two
// of them can answer it differently (docs/records/milestone-2/loot-files.md, R-7 to R-10). Read only.
import { posix } from 'node:path';
import { lootFiles, type EconomyCore, type LootFileIn, type LootNow } from '@studio/core';
import { classify } from '../api/workspace';
import { exampleOfMap, otherMap } from '../api/missions';
import { modOfFile } from '../sorting/read';
import type { Approved } from './record';

const low = (s: string) => s.toLowerCase();
/** Mixed line endings stop Studio from changing a file, not from reading it: they are made the same in a copy, in memory. */
export const evenEndings = (buf: Uint8Array): Uint8Array => Buffer.from(Buffer.from(buf).toString('latin1').replace(/\r\n?/g, '\n'), 'latin1');

/** What the path of a loot file says about it. */
export function whereItLies(path: string, mission: string, workDir: string): Pick<LootFileIn, 'path' | 'mod' | 'inMission' | 'inside' | 'base' | 'away' | 'otherMap'> {
  const inMission = path.startsWith(`${mission}/`) ? path.slice(mission.length + 1) : null; const parts = path.split('/'); const at = parts.findIndex((p) => low(p) === 'mods'); const inMod = at >= 0 && parts.length > at + 2;
  // the first folder "mods" on the way can be one of the server's profile, and a file can lie loose in mods/: neither lies in the folder of a mod
  const away = inMission === null && !(inMod && low(parts.slice(0, at).join('/')) === low(workDir));
  const inside = inMission === null && inMod ? parts.slice(at + 2, -1) : [];
  return { path, mod: modOfFile(path, mission), inMission, inside, ...(away ? { away: true as const } : {}), ...(otherMap(path, mission) !== null || (!away && exampleOfMap(inside, parts.at(-1)!)) ? { otherMap: true as const } : {}), base: inMission !== null && low(inMission) === 'db/types.xml' };
}
/** The loot files among these paths, as far as their paths tell. */
export const lootAmong = (listed: readonly string[], mission: string, workDir: string): LootFileIn[] => listed.filter((p) => classify(p) === 'types').map((p) => ({ ...whereItLies(p, mission, workDir), entries: null, strange: [] }));

/** One set of files that all lie together: those on the disk, or those of one commit. */
export interface View { listed: readonly string[]; /** On the disk, and Git was told to pass over them: Export copies what Git holds, so not these. */ passed?: ReadonlySet<string> }

/** The answer for one cfgeconomycore.xml: no two files get one place, so the line says itself which file it is for, and `approved` says whether the owner approved that file for it. `files`: the loot files, with what is in them where that is known. */
export function whereLootLies(workDir: string, core: string, doc: Pick<EconomyCore, 'lines'> | null, view: View, approved: Approved, files?: readonly LootFileIn[]): LootNow {
  const mission = posix.dirname(core); const loot = files ?? lootAmong(view.listed, mission, workDir);
  return lootFiles(doc, loot, view.listed.map((path) => ({ path, inMission: path.startsWith(`${mission}/`) ? path.slice(mission.length + 1) : null, passed: view.passed?.has(path) ?? false })), (key) => approved(core, key));
}
