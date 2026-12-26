// Before files are copied to the server: a line in cfgeconomycore.xml must not get there without the file it names, and a file must not go while a line still names it. Then no export folder is made.
// The mods' files lie with their mods in the working copy, and Export does not put them in the folder mod_loot yet (docs/records/milestone-2/loot-files.md).
import { posix } from 'node:path';
import { lineKey, LOOT_FOLDER, OWN_PLACE, parseEconomyCore } from '@studio/core';
import type { WorkingCopyChange } from '../api/checks';
import type { Workspace } from '../api/workspace';

/** Mixed line endings stop Studio from changing a file, not from reading it: they are made the same in a copy, in memory. */
const evenEndings = (buf: Uint8Array): Uint8Array => Buffer.from(Buffer.from(buf).toString('latin1').replace(/\r\n?/g, '\n'), 'latin1');

export async function linesWithoutFile(ws: Workspace, listed: readonly string[], changes: readonly WorkingCopyChange[]): Promise<{ path: string; detail: string }[]> {
  const out: { path: string; detail: string }[] = []; const there = new Set(listed.map((p) => p.toLowerCase())); const gone = changes.filter((f) => f.change === 'delete').map((f) => f.path.toLowerCase());
  for (const path of listed.filter((p) => posix.basename(p).toLowerCase() === 'cfgeconomycore.xml')) {
    const buf = await ws.read(path); const doc = parseEconomyCore(evenEndings(buf)); const mission = `${posix.dirname(path)}/`.toLowerCase();
    if (!doc.ok) {
      // "could not check" is never "OK" (review R-4), but a file that says nothing about any of this is no reason to stop
      const text = Buffer.from(buf).toString('latin1').toLowerCase(); const about = text.includes(LOOT_FOLDER) || gone.some((p) => p.startsWith(mission) && text.includes(posix.basename(p)));
      if (about) out.push({ path, detail: `Studio cannot read it safely (${doc.issues[0]?.message ?? 'it is damaged'}), so it is not known whether the files it names are there.` }); continue;
    }
    for (const l of doc.lines) {
      const key = lineKey(l.folder, l.file); if (key === null || there.has(mission + key)) continue;
      if (key === lineKey(OWN_PLACE.folder, OWN_PLACE.file) || gone.includes(mission + key)) out.push({ path, detail: `It makes the game read ${l.folder}/${l.file}, and that file is gone from your working copy.` });
      else if (key.startsWith(`${LOOT_FOLDER}/`)) out.push({ path, detail: `It makes the game read ${l.folder}/${l.file}, and Export cannot put that file there yet.` });
    }
  }
  return out;
}
