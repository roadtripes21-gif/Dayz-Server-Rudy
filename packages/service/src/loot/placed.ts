// Where the mods' loot files go on the server. In the working copy each lies with its mod; the game reads it from the place in the mission folder that a line in cfgeconomycore.xml names, and
// Export puts it there. That is worked out from the files of one commit, because Export copies what Git holds, never what lies on the disk beside it. Read only.
import { posix } from 'node:path';
import { lineKey, LOOT_FOLDER, OWN_PLACE, parseEconomyCore, placeOfMod, wantsOwnPlace, type LootFileIn, type LootLineNow } from '@studio/core';
import type { Elsewhere } from '../batch/changes';
import { gitCatBlobs } from '../batch/git';
import { evenEndings, lootAmong, whereLootLies, type View } from './where';

const low = (s: string) => s.toLowerCase(); const OWN_KEY = lineKey(OWN_PLACE.folder, OWN_PLACE.file);
/** A path below a folder, with the spelling of the folders that are there already: Windows does not see capitals, and Git must not get one folder under two names. */
export function spelled(all: readonly string[], base: string, rel: string): string {
  let at = base; for (const part of rel.split('/')) { const next = `${at}/${part}`; const seen = all.find((f) => low(f) === low(next) || low(f).startsWith(`${low(next)}/`)); at = seen ? seen.slice(0, next.length) : next; } return at;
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
  /** Its path on the server -> the mod's file in the working copy whose bytes go there. Only what is certain. */ from: ReadonlyMap<string, string>;
  /** A place that a line names and more than one mod's file would get, in small letters -> those files. Nobody knows which one is meant, so none goes there. The place of Studio's own loot file is one as soon as one mod's file would get it. */ torn: ReadonlyMap<string, string[]>;
  /** A place that a line names as something else than loot, in small letters -> the loot file that would be there. The game would take the one for the other. */ other: ReadonlyMap<string, string>;
  /** A place whose line was for another file (`was`) than the one that would get it now (`now`), in small letters. Nothing goes there until he has said which one is meant. */ slipped: ReadonlyMap<string, { was: string; now: string }>;
  /** A place for which the files on the disk give another answer than those in Git, in small letters -> what Git's answer was. The screens go by the disk and the bytes come from Git, so nothing goes there. */ split: ReadonlyMap<string, string | null>;
}
export const NOTHING_PLACED: PlacedLoot = { from: new Map(), torn: new Map(), other: new Map(), slipped: new Map(), split: new Map() };
/** The files on the disk, for the same question. */
export interface OnDisk extends View { read(path: string): Promise<Uint8Array> }

/**
 * For the files of one commit: which of the mods' loot files a line names by the place Studio gives them, and that place. `had`: paths the server may have already. `disk`: the working copy as the screens see it; what is not
 * the same there is not certain, and goes nowhere. A cfgeconomycore.xml that cannot be read names none: Export stops for it (unplaced.ts).
 */
export async function placedLoot(repoRoot: string, workDir: string, files: ReadonlyMap<string, { oid: string }>, had: Iterable<string> = [], disk?: OnDisk): Promise<PlacedLoot> {
  const root = `${workDir}/`; const listed = [...files.keys()].filter((p) => p.startsWith(root)).sort(); const cores = missionCores(listed, workDir); const seen = [...had, ...listed]; const text: Buffer[] = [];
  const from = new Map<string, string>(), torn = new Map<string, string[]>(), other = new Map<string, string>(), slipped = new Map<string, { was: string; now: string }>(), split = new Map<string, string | null>();
  await gitCatBlobs(repoRoot, cores.map((p) => files.get(p)!.oid), async (_oid, i, data) => { text[i] = Buffer.from(data); });
  for (const [i, core] of cores.entries()) {
    const doc = parseEconomyCore(evenEndings(text[i]!)); if (!doc.ok || !doc.lines.length) continue; const mission = posix.dirname(core); const mods = lootAmong(listed, mission);
    /** What stands in the way at a place, whichever of the two answers says so. */
    const doubts = (lines: readonly LootLineNow[], loot: readonly LootFileIn[]) => {
      for (const l of lines) {
        const key = lineKey(l.folder, l.file); if (key === null) continue; const place = low(`${mission}/${key}`);
        if (l.was !== undefined) slipped.set(place, { was: l.was, now: l.could[0]! }); else if (l.how === 'unclear' && key.startsWith(`${LOOT_FOLDER}/`)) torn.set(place, l.could);
        if (l.how === 'other kind' && l.could.length) other.set(place, l.could[0]!);
        // Studio's own file is there, and a mod's would get its place too: which of the two the server has there, nobody can tell
        const claims = l.how === 'here' && key === OWN_KEY ? loot.filter(wantsOwnPlace).map((f) => f.path) : []; if (claims.length) torn.set(place, claims);
      }
    };
    const { lines } = await whereLootLies(repoRoot, workDir, core, doc, { listed }, mods); doubts(lines, mods);
    const beside = disk?.listed.find((p) => low(p) === low(core)); const same = beside === undefined ? null : parseEconomyCore(evenEndings(await disk!.read(beside)));
    if (same?.ok) {
      const { lines: seenThere } = await whereLootLies(repoRoot, workDir, beside!, same, disk!); doubts(seenThere, lootAmong(disk!.listed, posix.dirname(beside!)));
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
  return { from, torn, other, slipped, split };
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
