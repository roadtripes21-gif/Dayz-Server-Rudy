// Before files are copied to the server: a line of Studio's in cfgeconomycore.xml names a file in the folder mod_loot of the mission folder. The mods' files lie with their mods in the working copy,
// and Export does not put them in that folder yet. A line must never get to the server without its file, so then no export folder is made (docs/records/milestone-2/loot-files.md).
import { posix } from 'node:path';
import { lineKey, LOOT_FOLDER, parseEconomyCore } from '@studio/core';
import type { Workspace } from '../api/workspace';

export async function linesWithoutFile(ws: Workspace, listed: readonly string[], toCopy: ReadonlySet<string>): Promise<{ path: string; detail: string }[]> {
  const out: { path: string; detail: string }[] = []; const there = new Set(listed.map((p) => p.toLowerCase()));
  for (const path of listed.filter((p) => posix.basename(p).toLowerCase() === 'cfgeconomycore.xml' && toCopy.has(p))) {
    for (const l of parseEconomyCore(await ws.read(path)).lines) {
      const key = lineKey(l.folder, l.file); if (!key?.startsWith(`${LOOT_FOLDER}/`) || there.has(`${posix.dirname(path)}/${key}`.toLowerCase())) continue;
      out.push({ path, detail: `It makes the game read ${l.folder}/${l.file}, and Export cannot put that file there yet.` });
    }
  }
  return out;
}
