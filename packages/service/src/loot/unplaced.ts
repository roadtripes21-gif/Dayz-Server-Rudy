// Before files are copied to the server: a line in cfgeconomycore.xml must not get there without the file it names, and a file must not go while a line still names it. Then no export folder is made.
// The mods' files lie with their mods in the working copy, and Export does not put them in the folder mod_loot yet (docs/records/milestone-2/loot-files.md).
import { posix } from 'node:path';
import { lineKey, LOOT_FOLDER, OWN_PLACE, parseEconomyCore, type LootLine } from '@studio/core';
import type { WorkingCopyChange } from '../api/checks';
import type { Workspace } from '../api/workspace';
import { gitText } from '../batch/git';
import { readLedger } from '../batch/ledger';

/** The field under which a line stands in Studio's records: "no" before and "yes" after for one that was added. */
export const READ_FIELD = 'read by the game';
/** Did Studio write this line, now or in a change that was undone since? The item of the record is the line itself. */
export function writtenByStudio(repoRoot: string, path: string): (l: Pick<LootLine, 'folder' | 'file'>) => boolean {
  let made: Set<string> | null = null;
  return (l) => { made ??= new Set(readLedger(repoRoot).batches.flatMap((b) => b.entries.filter((e) => e.path === path && e.field === READ_FIELD && e.newValue === 'yes').map((e) => e.item.toLowerCase()))); return made.has(`${l.folder}/${l.file}`.toLowerCase()); };
}

/** Mixed line endings stop Studio from changing a file, not from reading it: they are made the same in a copy, in memory. */
const evenEndings = (buf: Uint8Array): Uint8Array => Buffer.from(Buffer.from(buf).toString('latin1').replace(/\r\n?/g, '\n'), 'latin1');

/** Only the file in a mission folder is one the game reads: a mod can bring an example of its own. */
const inMission = (path: string, there: ReadonlySet<string>) => /(^|\/)mpmissions\/[^/]+\/[^/]+$/i.test(path) || there.has(`${posix.dirname(path)}/cfglimitsdefinition.xml`.toLowerCase());

export async function linesWithoutFile(ws: Workspace, repoRoot: string, listed: readonly string[], changes: readonly WorkingCopyChange[]): Promise<{ path: string; detail: string }[]> {
  const out: { path: string; detail: string }[] = []; const onDisk = new Set(listed.map((p) => p.toLowerCase())); const gone = changes.filter((f) => f.change === 'delete').map((f) => f.path.toLowerCase());
  for (const path of listed.filter((p) => posix.basename(p).toLowerCase() === 'cfgeconomycore.xml' && inMission(p, onDisk))) {
    const copied = changes.some((f) => f.path === path && f.change !== 'delete'); const mission = `${posix.dirname(path)}/`.toLowerCase(); if (!copied && !gone.some((p) => p.startsWith(mission))) continue; // the server's lines and their files stay as they are
    const buf = await ws.read(path); const doc = parseEconomyCore(evenEndings(buf));
    if (!doc.ok) {
      // "could not check" is never "OK" (review R-4), but a file that says nothing about any of this is no reason to stop. Old Windows programs save two bytes for each letter
      const text = Buffer.from(buf).toString('latin1').replaceAll('\0', '').toLowerCase(); const about = (copied && text.includes(LOOT_FOLDER)) || gone.some((p) => p.startsWith(mission) && text.includes(posix.basename(p)));
      if (about) out.push({ path, detail: `Studio cannot read it safely (${doc.issues[0]?.message ?? 'it is damaged'}), so it is not known whether the files it names are there.` });
      continue;
    }
    // the way out is to take the line out, and Studio does that only in a file with one kind of line ending
    const mixed = parseEconomyCore(buf).ok ? '' : ' Studio cannot take the line out either while the file mixes two kinds of line ending: save it with one kind first, or go back in History.';
    const own = writtenByStudio(repoRoot, path); let kept: Set<string> | null = null; // what Git holds is what Export copies: a file it was told to pass over is on the disk alone
    for (const l of doc.lines) {
      const key = lineKey(l.folder, l.file); const say = (why: string) => { out.push({ path, detail: `It makes the game read ${l.folder}/${l.file}, and ${why}.${mixed}` }); };
      if (key === null) { if (copied && l.folder.toLowerCase().includes(LOOT_FOLDER)) say('that is not a place inside the mission folder'); continue; }
      kept ??= new Set((await gitText(repoRoot, ['ls-tree', '-r', '-z', '--name-only', '--full-tree', 'HEAD'])).toLowerCase().split('\0')); if (kept.has(mission + key)) continue;
      if (gone.includes(mission + key)) say('that file is gone from your working copy');
      else if (!copied) continue; // the line is on the server already, and nothing about it changes
      else if (key.startsWith(`${LOOT_FOLDER}/`) && key !== lineKey(OWN_PLACE.folder, OWN_PLACE.file)) say('Export cannot put that file there yet');
      else if (key.startsWith(`${LOOT_FOLDER}/`) || own(l)) say(onDisk.has(mission + key) ? 'Git was told to pass over that file, so it would not be copied' : 'that file is gone from your working copy');
    }
  }
  return out;
}
