// Where the mods' loot files go on the server. In the working copy each lies with its mod; the game reads it from the place in the mission folder that a line in cfgeconomycore.xml names, and
// Export puts it there. That is worked out from the files of one commit, because Export copies what Git holds, never what lies on the disk beside it. Read only.
import { posix } from 'node:path';
import { lineKey, LOOT_FOLDER, lootFiles, OWN_PLACE, parseEconomyCore, placeOfMod, wantsOwnPlace, type LootFileIn } from '@studio/core';
import { classify } from '../api/workspace';
import type { Elsewhere } from '../batch/changes';
import { gitCatBlobs } from '../batch/git';
import { modOfFile } from '../sorting/read';

const low = (s: string) => s.toLowerCase(); const OWN_KEY = lineKey(OWN_PLACE.folder, OWN_PLACE.file);
/** A path below a folder, with the spelling of the folders that are there already: Windows does not see capitals, and Git must not get one folder under two names. */
export function spelled(all: readonly string[], base: string, rel: string): string {
  let at = base; for (const part of rel.split('/')) { const next = `${at}/${part}`; const seen = all.find((f) => low(f) === low(next) || low(f).startsWith(`${low(next)}/`)); at = seen ? seen.slice(0, next.length) : next; } return at;
}
/** Mixed line endings stop Studio from changing a file, not from reading it: they are made the same in a copy, in memory. */
export const evenEndings = (buf: Uint8Array): Uint8Array => Buffer.from(Buffer.from(buf).toString('latin1').replace(/\r\n?/g, '\n'), 'latin1');

/** What the path of a loot file says about it. */
export function whereItLies(path: string, mission: string): Pick<LootFileIn, 'path' | 'mod' | 'inMission' | 'inside' | 'base'> {
  const inMission = path.startsWith(`${mission}/`) ? path.slice(mission.length + 1) : null; const parts = path.split('/'); const at = parts.findIndex((p) => low(p) === 'mods');
  return { path, mod: modOfFile(path, mission), inMission, inside: inMission === null && at >= 0 && parts.length > at + 2 ? parts.slice(at + 2, -1) : [], base: inMission !== null && low(inMission) === 'db/types.xml' };
}

/** Each cfgeconomycore.xml the game reads. Only the one in a mission folder: a mod can bring an example of its own, also with the folders of a mission around it. */
export function missionCores(listed: readonly string[], workDir: string): string[] {
  const root = `${workDir.replace(/\/+$/, '')}/`; const there = new Set(listed.map(low));
  return listed.filter((p) => {
    if (low(posix.basename(p)) !== 'cfgeconomycore.xml' || !p.startsWith(root)) return false; const rel = p.slice(root.length);
    return /^mpmissions\/[^/]+\/[^/]+$/i.test(rel) || (there.has(low(`${posix.dirname(p)}/cfglimitsdefinition.xml`)) && !/^mods\//i.test(rel));
  });
}

export interface PlacedLoot {
  /** Its path on the server -> the mod's file in the working copy whose bytes go there. */ from: ReadonlyMap<string, string>;
  /** A place that a line names and more than one mod's file would get, in small letters -> those files. Nobody knows which one is meant, so none goes there. The place of Studio's own loot file is one as soon as one mod's file would get it. */ torn: ReadonlyMap<string, string[]>;
  /** A place that a line names as something else than loot, in small letters -> the mod's loot file that would go there. It stays away: the game would take the one for the other. */ other: ReadonlyMap<string, string>;
}
export const NOTHING_PLACED: PlacedLoot = { from: new Map(), torn: new Map(), other: new Map() };

/** For the files of one commit: which of the mods' loot files a line names by the place Studio gives them, and that place. `had`: paths the server may have already. A cfgeconomycore.xml that cannot be read names none: Export stops for it (unplaced.ts). */
export async function placedLoot(repoRoot: string, workDir: string, files: ReadonlyMap<string, { oid: string }>, had: Iterable<string> = []): Promise<PlacedLoot> {
  const root = `${workDir}/`; const listed = [...files.keys()].filter((p) => p.startsWith(root)).sort(); const cores = missionCores(listed, workDir);
  const from = new Map<string, string>(), torn = new Map<string, string[]>(), other = new Map<string, string>(); const text: Buffer[] = []; const seen = [...had, ...listed];
  await gitCatBlobs(repoRoot, cores.map((p) => files.get(p)!.oid), async (_oid, i, data) => { text[i] = Buffer.from(data); });
  for (const [i, core] of cores.entries()) {
    const doc = parseEconomyCore(evenEndings(text[i]!)); if (!doc.ok || !doc.lines.length) continue; const mission = posix.dirname(core);
    const loot = listed.filter((p) => classify(p) === 'types').map((p): LootFileIn => ({ ...whereItLies(p, mission), entries: null, strange: [] })); const of = new Map(loot.map((f) => [f.path, f]));
    for (const l of lootFiles(doc, loot, listed.map((p) => ({ path: p, inMission: of.get(p)?.inMission ?? (p.startsWith(`${mission}/`) ? p.slice(mission.length + 1) : null) }))).lines) {
      const key = lineKey(l.folder, l.file); if (l.how === 'unclear' && key?.startsWith(`${LOOT_FOLDER}/`)) torn.set(low(`${mission}/${key}`), l.could);
      if (l.how === 'other kind') other.set(low(`${mission}/${key}`), l.could[0]!);
      // Studio's own file is there, and a mod's would get its place too: which of the two the server has there, nobody can tell
      const claims = l.how === 'here' && key === OWN_KEY ? loot.filter(wantsOwnPlace).map((f) => f.path) : []; if (claims.length) torn.set(low(`${mission}/${key}`), claims);
      if (l.how !== 'planned') continue;
      // the name Studio gives it, not the way the line is written, in the capitals the server has already: other capitals must not look like another file, to delete and to copy
      const p = placeOfMod(of.get(l.path!)!); from.set(spelled([...seen, ...from.keys()], mission, `${p.folder}/${p.file}`), l.path!);
    }
  }
  return { from, torn, other };
}

/** A loot file in the folder of a map is used where it lies, also when a line of another map names it. One that lies with its mod is not. */
export const usedWhereItLies = (path: string, workDir: string): boolean => low(path).startsWith(low(`${workDir}/mpmissions/`));

/** The field under which a line stands in Studio's records: "no" before and "yes" after for one that was added. The item of the record is the line itself. */
export const READ_FIELD = 'read by the game';
/** Beside a line stand its folder, and each item that is in another file the game reads too: two proposals that touch the same one cannot be saved together. */
export const FOLDER_FIELD = 'folder', SHARED_FIELD = 'file that counts';
export const onlyMarks: Elsewhere['marks'] = (e) => e.field === FOLDER_FIELD || e.field === SHARED_FIELD;
/** The key of the line such a record is about. */
export const recordedLine = (item: string): string | null => { const at = item.lastIndexOf('/'); return lineKey(item.slice(0, at), item.slice(at + 1)); };
/** A line that was added or taken out sent a mod's file to its place, or took it away. Not so for Studio's own file, which lies there in the working copy too. */
export const sentThere: Elsewhere['by'] = (e, path) => {
  if (e.field !== READ_FIELD) return false; const key = recordedLine(e.item);
  return !!key?.startsWith(`${LOOT_FOLDER}/`) && key !== lineKey(OWN_PLACE.folder, OWN_PLACE.file) && low(`${posix.dirname(e.path)}/${key}`) === low(path);
};
