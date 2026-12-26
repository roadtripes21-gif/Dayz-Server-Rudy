// Before files are copied to the server: a line in cfgeconomycore.xml must not get there without the file it names, and a file must not go while a line still names it. Then no export folder is made.
// The mods' files lie with their mods in the working copy, and Export does not put them in the folder mod_loot yet (docs/records/milestone-2/loot-files.md).
import { posix } from 'node:path';
import { lineKey, LOOT_FOLDER, OWN_PLACE, parseEconomyCore, type LootLine } from '@studio/core';
import type { CheckItem, WorkingCopyChange } from '../api/checks';
import type { Workspace } from '../api/workspace';
import { gitText } from '../batch/git';
import { wholeRecords } from '../batch/changes';
import { BatchError } from '../batch/errors';

/** The field under which a line stands in Studio's records: "no" before and "yes" after for one that was added. */
export const READ_FIELD = 'read by the game';
type Line = Pick<LootLine, 'folder' | 'file'>;
/** Did Studio write this line, now or in a change that was undone since? `tookOut`: was taking it out the last thing Studio did with it? The item of the record is the line itself. Stops when the records are damaged or held: then nobody knows. */
export async function recordOfLines(repoRoot: string): Promise<{ wrote: (l: Line) => boolean; tookOut: (l: Line) => boolean }> {
  const { ledger } = await wholeRecords(repoRoot, (await gitText(repoRoot, ['rev-parse', 'HEAD'])).trim(), 'tell which lines of cfgeconomycore.xml are its own'); if (ledger.unavailable) throw new BatchError('history-unavailable', ledger.unavailable);
  const key = (item: string) => { const at = item.lastIndexOf('/'); return lineKey(item.slice(0, at), item.slice(at + 1)); };
  const all = ledger.batches.flatMap((b) => b.entries.filter((e) => e.field === READ_FIELD).map((e) => [key(e.item), e.newValue] as const)); const made = new Set(all.filter(([, v]) => v === 'yes').map(([k]) => k)); const last = new Map(all);
  return { wrote: (l) => made.has(lineKey(l.folder, l.file)), tookOut: (l) => last.get(lineKey(l.folder, l.file)) === 'no' };
}
export const writtenByStudio = async (repoRoot: string): Promise<(l: Line) => boolean> => (await recordOfLines(repoRoot)).wrote;

/** Mixed line endings stop Studio from changing a file, not from reading it: they are made the same in a copy, in memory. */
const evenEndings = (buf: Uint8Array): Uint8Array => Buffer.from(Buffer.from(buf).toString('latin1').replace(/\r\n?/g, '\n'), 'latin1');

/** Only the file in a mission folder is one the game reads: a mod can bring an example of its own, also with the folders of a mission around it. `rel`: from the working folder. */
const inMission = (rel: string, besideTheNames: boolean) => /^mpmissions\/[^/]+\/[^/]+$/i.test(rel) || (besideTheNames && !/^mods\//i.test(rel));

export async function linesWithoutFile(ws: Workspace, repoRoot: string, listed: readonly string[], changes: readonly WorkingCopyChange[]): Promise<CheckItem[]> {
  const out: CheckItem[] = []; const onDisk = new Set(listed.map((p) => p.toLowerCase())); const gone = new Map(changes.filter((f) => f.change === 'delete').map((f) => [f.path.toLowerCase(), f.path]));
  const root = `${ws.workDir.replace(/\/+$/, '')}/`;
  for (const path of listed.filter((p) => posix.basename(p).toLowerCase() === 'cfgeconomycore.xml' && inMission(p.slice(root.length), onDisk.has(`${posix.dirname(p)}/cfglimitsdefinition.xml`.toLowerCase())))) {
    const copied = changes.some((f) => f.path.toLowerCase() === path.toLowerCase() && f.change !== 'delete'); const mission = `${posix.dirname(path)}/`.toLowerCase(); const lost = [...gone].filter(([low]) => low.startsWith(mission)); if (!copied && !lost.length) continue; // the server's lines and their files stay as they are
    const buf = await ws.read(path); const doc = parseEconomyCore(evenEndings(buf));
    if (!doc.ok) {
      // "could not check" is never "OK" (review R-4), but a file that says nothing about any of this is no reason to stop. Old Windows programs save two bytes for each letter
      const text = Buffer.from(buf).toString('latin1').replaceAll('\0', '').toLowerCase(); const named = lost.filter(([low]) => text.includes(posix.basename(low))).map(([, was]) => was);
      if ((copied && text.includes(LOOT_FOLDER)) || named.length) out.push({ path, detail: `Studio cannot read it safely (${doc.issues[0]?.message ?? 'it is damaged'}), so it is not known whether the files it names are there. Put cfgeconomycore.xml right by hand, or go back in History to before it was damaged.`, ...(named.length ? { also: named } : {}) });
      continue;
    }
    // The way out for a line of Studio's own stands above the list: take it out. Each other line says its own way out here
    const mixed = parseEconomyCore(buf).ok ? '' : ' Studio cannot take the line out while the file mixes two kinds of line ending: save it with one kind first, or go back in History.';
    let own: Awaited<ReturnType<typeof writtenByStudio>> | null = null; let kept: Set<string> | null = null; // what Git holds is what Export copies: a file it was told to pass over is on the disk alone
    for (const l of doc.lines) {
      const key = lineKey(l.folder, l.file); const say = (why: string, also?: string) => { out.push({ path, detail: `It makes the game read ${l.folder}/${l.file}, and ${why}`, ...(also ? { also: [also] } : {}) }); };
      if (key === null) { if (copied && l.folder.toLowerCase().includes(LOOT_FOLDER)) say('that is not a place inside the mission folder. Take that line out by hand.'); continue; }
      kept ??= new Set((await gitText(repoRoot, ['ls-tree', '-r', '-z', '--name-only', '--full-tree', 'HEAD'])).toLowerCase().split('\0')); if (kept.has(mission + key)) continue;
      own ??= await writtenByStudio(repoRoot); const mine = own(l), inFolder = key.startsWith(`${LOOT_FOLDER}/`), deleted = gone.get(mission + key);
      if (!deleted && !(copied && (mine || inFolder))) continue; // the line is on the server already and nothing about it changes, or it is the owner's own
      if (onDisk.has(mission + key)) say('that file is not saved in Git, so it would not be copied. Save it in Git, or take the line out.', deleted);
      else if (mine) say(deleted || !inFolder || key === lineKey(OWN_PLACE.folder, OWN_PLACE.file) ? `that file is gone from your working copy.${mixed}` : `Export cannot put that file there yet.${mixed}`, deleted);
      else if (inFolder) say(`that file is not in your working copy. Studio has no record of writing that line. If your server has the file, put a copy of it in the same place in your working copy and save it in Git. If not, take the line out.${mixed}`, deleted);
      else say('that file is gone from your working copy. Studio did not write that line. Put the file back and save it in Git, or take the line out by hand.', deleted);
    }
  }
  return out;
}
