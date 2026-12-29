// Where the mods' loot files go on the server. In the working copy each lies with its mod; the game reads it from the place in the mission folder that a line in cfgeconomycore.xml names, and
// Export puts it there. That is worked out from the files of one commit, because Export copies what Git holds, never what lies on the disk beside it. Read only.
import { lstatSync } from 'node:fs';
import { join, posix } from 'node:path';
import { byHand, lineKey, LOOT_FOLDER, OWN_PLACE, parseEconomyCore, placeOfMod, type LootLineNow } from '@studio/core';
import { inModLoot, missionCores } from '../api/missions';
import type { Elsewhere } from '../batch/changes';
import { gitCatBlobs } from '../batch/git';
import { approvedFor, READ_FIELD, recordedLine } from './record';
import { evenEndings, lootAmong, whereLootLies, type View } from './where';

const low = (s: string) => s.toLowerCase();
/** A path below a folder, with the spelling of the folders that are there already: Windows does not see capitals, and Git must not get one folder under two names. */
export function spelled(all: readonly string[], base: string, rel: string): string {
  let at = base; for (const part of rel.split('/')) { const next = `${at}/${part}`; const seen = all.find((f) => low(f) === low(next) || low(f).startsWith(`${low(next)}/`)); at = seen ? seen.slice(0, next.length) : next; } return at;
}

export interface PlacedLoot {
  /** Its path on the server -> the mod's file in the working copy whose bytes go there. Only what is certain. */ from: ReadonlyMap<string, string>;
  /** A place that a line names and more than one mod's file would get, in small letters -> those files. Nobody knows which one is meant, so none goes there. */ torn: ReadonlyMap<string, string[]>;
  /** A place that a line names as something else than loot, in small letters -> the loot file that would be there. The game would take the one for the other. */ other: ReadonlyMap<string, string>;
  /** A place whose line has no note that he approved the file that would go there, in small letters -> that file. */ unapproved: ReadonlyMap<string, string>;
  /** Files in Studio's folder of the working copy that somebody put there, by their path. `mod`: the mod's file that goes to that very place, when there is one. */ strays: ReadonlyMap<string, { mod: string | null }>;
  /** A place for which the files on the disk give another answer than those in Git, in small letters -> what Git's answer was. The screens go by the disk and the bytes come from Git, so nothing goes there. */ split: ReadonlyMap<string, string | null>;
}
export const NOTHING_PLACED: PlacedLoot = { from: new Map(), torn: new Map(), other: new Map(), unapproved: new Map(), strays: new Map(), split: new Map() };
/** Surely not on the disk any more. Anything else that goes wrong while looking is no answer, and then it counts as there. */
const isGone = (path: string): boolean => { try { lstatSync(path); return false; } catch (e) { return ['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? ''); } };

/** The files on the disk, for the same question. */
export interface OnDisk extends View { read(path: string): Promise<Uint8Array> }

/**
 * For the files of one commit: which of the mods' loot files a line names by the place Studio gives them, and that place. `had`: paths the server may have already. `disk`: the working copy as the screens see it; what is not
 * the same there is not certain, and goes nowhere. A cfgeconomycore.xml that cannot be read names none: Export stops for it (unplaced.ts).
 */
export async function placedLoot(repoRoot: string, workDir: string, files: ReadonlyMap<string, { oid: string }>, had: Iterable<string> = [], disk?: OnDisk): Promise<PlacedLoot> {
  const root = `${workDir}/`; const listed = [...files.keys()].filter((p) => p.startsWith(root)).sort(); const cores = missionCores(listed, workDir); const seen = [...had, ...listed]; const text: Buffer[] = [];
  const from = new Map<string, string>(), torn = new Map<string, string[]>(), other = new Map<string, string>(), unapproved = new Map<string, string>(), strays = new Map<string, { mod: string | null }>(), split = new Map<string, string | null>();
  await gitCatBlobs(repoRoot, cores.map((p) => files.get(p)!.oid), async (_oid, i, data) => { text[i] = Buffer.from(data); });
  const docs = text.map((t) => parseEconomyCore(evenEndings(t))); const beside = await Promise.all(cores.map(async (core) => { const at = disk?.listed.find((p) => low(p) === low(core)); return at === undefined ? null : { at, doc: parseEconomyCore(evenEndings(await disk!.read(at))) }; }));
  const approved = await approvedFor(repoRoot, [...docs, ...beside.map((b) => b?.doc ?? null)]);
  // Whatever lies in Studio's folder would go to the server beside the mods' files, or in the place of one. A true copy of the mod's file is no better: the next change in Studio makes them two different files. It is
  // looked for by the path alone, not through the map's cfgeconomycore.xml: without that file it would be overlooked (Codex X-5 of 29 December)
  const shown = new Set(disk?.listed.map(low)); // Git can know a file under other capitals than the disk: it is one file, named once, as the disk has it
  const goes = new Map<string, Map<string, string>>(); const goesTo = (dir: string) => goes.get(low(dir)) ?? goes.set(low(dir), new Map(lootAmong(listed, dir, workDir).flatMap((f) => { if (f.inMission !== null) return []; const p = placeOfMod(f); return [[lineKey(p.folder, p.file)!, f.path] as const]; }))).get(low(dir))!;
  for (const path of [...(disk?.listed ?? []), ...listed.filter((p) => !shown.has(low(p)))]) {
    const dir = inModLoot(path, workDir); if (dir === null) continue; const rel = path.slice(dir.length + 1); if (!byHand(rel)) continue;
    if (disk && !shown.has(low(path)) && isGone(join(repoRoot, path))) continue; // he deleted it, as he was told, and has not saved that in Git: Export stops for that, and says so of the file
    strays.set(path, { mod: goesTo(dir).get(low(rel)) ?? null });
  }
  for (const [i, core] of cores.entries()) {
    const mission = posix.dirname(core); const mods = lootAmong(listed, mission, workDir);
    const doc = docs[i]!, seenAs = beside[i]; if (!doc.ok || !(doc.lines.length || (seenAs?.doc.ok && seenAs.doc.lines.length))) continue; // the first line of all can be one he has just written by hand
    /** What stands in the way at a place, whichever of the two answers says so. */
    const doubts = (lines: readonly LootLineNow[]) => {
      for (const l of lines) {
        const key = lineKey(l.folder, l.file); if (key === null) continue; const place = low(`${mission}/${key}`);
        if (l.how === 'unclear' && key.startsWith(`${LOOT_FOLDER}/`)) torn.set(place, l.could);
        if (l.how === 'unapproved') unapproved.set(place, l.could[0]!); if (l.how === 'other kind' && l.could.length) other.set(place, l.could[0]!);
      }
    };
    const { lines } = whereLootLies(workDir, core, doc, { listed }, approved, mods); doubts(lines);
    if (seenAs?.doc.ok) {
      const { lines: seenThere } = whereLootLies(workDir, seenAs.at, seenAs.doc, disk!, approved); doubts(seenThere);
      const there = new Map(seenThere.map((l) => [lineKey(l.folder, l.file), l]));
      // a line that is not in both was changed outside Studio, and Export stops for that
      for (const l of lines) { const key = lineKey(l.folder, l.file); const d = key === null ? undefined : there.get(key); if (d && (d.how !== l.how || low(d.path ?? '') !== low(l.path ?? '')) && (key!.startsWith(`${LOOT_FOLDER}/`) || d.how === 'here' || l.how === 'here')) split.set(low(`${mission}/${key}`), l.path); }
    }
    const of = new Map(mods.map((f) => [f.path, f]));
    for (const l of lines) {
      if (l.how !== 'planned' || split.has(low(`${mission}/${lineKey(l.folder, l.file)}`))) continue;
      // the name Studio gives it, not the way the line is written, in the capitals the server has already: other capitals must not look like another file, to delete and to copy
      const p = placeOfMod(of.get(l.path!)!); from.set(spelled([...seen, ...from.keys()], mission, `${p.folder}/${p.file}`), l.path!);
    }
  }
  return { from, torn, other, unapproved, strays, split };
}

/** A loot file in the folder of a map is used where it lies, also when a line of another map names it. One that lies with its mod is not. */
export const usedWhereItLies = (path: string, workDir: string): boolean => low(path).startsWith(low(`${workDir}/mpmissions/`));

/** Beside a line stand its folder, and each item that is in another file the game reads too: two proposals that touch the same one cannot be saved together. */
export const FOLDER_FIELD = 'folder', SHARED_FIELD = 'file that counts';
export const onlyMarks: Elsewhere['marks'] = (e) => e.field === FOLDER_FIELD || e.field === SHARED_FIELD;
/** A line that was added or taken out sent a mod's file to its place, or took it away. Not so for Studio's own file, which lies there in the working copy too. */
export const sentThere: Elsewhere['by'] = (e, path) => {
  if (e.field !== READ_FIELD) return false; const key = recordedLine(e.item);
  return !!key?.startsWith(`${LOOT_FOLDER}/`) && key !== lineKey(OWN_PLACE.folder, OWN_PLACE.file) && low(`${posix.dirname(e.path)}/${key}`) === low(path);
};
