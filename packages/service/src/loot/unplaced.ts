// Before files are copied to the server: a line in cfgeconomycore.xml must not get there without the file it names, and a file must not go while a line still names it. Then no export folder is made.
// The mods' files lie with their mods in the working copy; Export puts each in its place in the folder mod_loot (placed.ts), so a line for one of those has its file.
import { posix } from 'node:path';
import { isLootLine, lineKey, LOOT_FOLDER, mayName, meaning, OWN_PLACE, parseEconomyCore, placeOfMod, type LootLine } from '@studio/core';
import type { CheckItem, WorkingCopyChange } from '../api/checks';
import { classify, type Workspace } from '../api/workspace';
import { gitText } from '../batch/git';
import { wholeRecords } from '../batch/changes';
import { BatchError } from '../batch/errors';
import { missionCores, NOTHING_PLACED, READ_FIELD, recordedLine, type PlacedLoot } from './placed';
import { evenEndings, whereItLies } from './where';

type Line = Pick<LootLine, 'folder' | 'file'>;
const OWN_KEY = lineKey(OWN_PLACE.folder, OWN_PLACE.file), OWN_FOLDER = `${OWN_PLACE.folder}/`.toLowerCase();
/** Did Studio write this line, now or in a change that was undone since? `tookOut`: was taking it out the last thing Studio did with it? The item of the record is the line itself. Stops when the records are damaged or held: then nobody knows. */
export async function recordOfLines(repoRoot: string): Promise<{ wrote: (l: Line) => boolean; tookOut: (l: Line) => boolean }> {
  const { ledger } = await wholeRecords(repoRoot, (await gitText(repoRoot, ['rev-parse', 'HEAD'])).trim(), 'tell which lines of cfgeconomycore.xml are its own'); if (ledger.unavailable) throw new BatchError('history-unavailable', ledger.unavailable);
  const all = ledger.batches.flatMap((b) => b.entries.filter((e) => e.field === READ_FIELD).map((e) => [recordedLine(e.item), e.newValue] as const)); const made = new Set(all.filter(([, v]) => v === 'yes').map(([k]) => k)); const last = new Map(all);
  return { wrote: (l) => made.has(lineKey(l.folder, l.file)), tookOut: (l) => last.get(lineKey(l.folder, l.file)) === 'no' };
}
export const writtenByStudio = async (repoRoot: string): Promise<(l: Line) => boolean> => (await recordOfLines(repoRoot)).wrote;

/** A file that explains names of its own can call a folder or a file anything: then no text in it says that it does not name one. */
const OWN_NAMES = /<!doctype|<!entity|<!\[cdata\[/i;

/** `loot`: where Export puts the mods' files of the commit it copies from. */
export async function linesWithoutFile(ws: Workspace, repoRoot: string, listed: readonly string[], changes: readonly WorkingCopyChange[], loot: PlacedLoot = NOTHING_PLACED): Promise<CheckItem[]> {
  const out: CheckItem[] = []; const onDisk = new Map(listed.map((p) => [p.toLowerCase(), p])); const gone = new Map(changes.filter((f) => f.change === 'delete').map((f) => [f.path.toLowerCase(), f.path]));
  const placed = new Set([...loot.from.keys()].map((p) => p.toLowerCase()));
  for (const path of missionCores(listed, ws.workDir)) {
    const copied = changes.some((f) => f.path.toLowerCase() === path.toLowerCase() && f.change !== 'delete'); const mission = `${posix.dirname(path)}/`.toLowerCase(); const lost = [...gone].filter(([low]) => low.startsWith(mission)); const beyond = [...gone].filter(([low]) => low.startsWith(`${ws.workDir}/mpmissions/`.toLowerCase()) && !low.startsWith(mission)); const sent = new Set(changes.filter((f) => f.source && f.change !== 'delete').map((f) => f.path.toLowerCase()));
    // a place of which it is not certain which file belongs there matters always: also when nothing on the list is about it, "nothing has changed" would not be true (owner, 28 December, 01:12 UTC)
    const unsure = [loot.torn, loot.other, loot.slipped, loot.split].some((places) => [...places.keys()].some((place) => place.startsWith(mission)));
    if (!copied && !lost.length && !beyond.length && !unsure && ![...sent].some((p) => p.startsWith(mission))) continue; // the server's lines and their files stay as they are
    const buf = await ws.read(path); const doc = parseEconomyCore(evenEndings(buf));
    if (!doc.ok) {
      // "could not check" is never "OK" (review R-4), but a file that says nothing about any of this is no reason to stop. Old Windows programs save two bytes for each letter
      const text = (['latin1', 'utf8'] as const).map((as) => meaning(Buffer.from(buf).toString(as).replaceAll('\0', '')).text.toLowerCase()).join('\n'); const blind = OWN_NAMES.test(text); const named = lost.filter(([low]) => blind || text.includes(posix.basename(low))).map(([, was]) => was);
      if ((copied && (blind || text.includes(LOOT_FOLDER))) || named.length) out.push({ path, detail: `Studio cannot read it safely (${doc.issues[0]?.message ?? 'it is damaged'}), so it is not known whether the files it names are there. Put cfgeconomycore.xml right by hand, or go back in History to before it was damaged.`, ...(named.length ? { also: named } : {}) });
      continue;
    }
    // The way out for a line of Studio's own stands above the list: take it out. Each other line says its own way out here
    const mixed = parseEconomyCore(buf).ok ? '' : ' Studio cannot take the line out while the file mixes two kinds of line ending: save it with one kind first, or go back in History.';
    let own: Awaited<ReturnType<typeof writtenByStudio>> | null = null; let kept: Set<string> | null = null; // what Git holds is what Export copies: a file it was told to pass over is on the disk alone
    /** A mod's file that would go to this place, and is on the disk only. */
    const unsaved = (key: string) => listed.find((p) => { if (!key.startsWith(`${LOOT_FOLDER}/`) || classify(p) !== 'types' || kept!.has(p.toLowerCase())) return false; const f = whereItLies(p, posix.dirname(path)); const at = placeOfMod(f); return f.inMission === null && lineKey(at.folder, at.file) === key; });
    for (const l of doc.lines) {
      const key = lineKey(l.folder, l.file); const tell = (detail: string, ...about: (string | undefined)[]) => { const also = [...new Set(about.filter((p) => p !== undefined))]; out.push({ path, detail, ...(also.length ? { also } : {}) }); }; const say = (why: string, ...about: (string | undefined)[]) => tell(`It makes the game read ${l.folder}/${l.file}, and ${why}`, ...about);
      if (key === null) { if (copied && `${l.folder}/${l.file}`.toLowerCase().includes(LOOT_FOLDER)) say('that is not a place inside the mission folder. Take that line out by hand.'); continue; }
      const slip = loot.slipped.get(mission + key); if (slip) { if (!out.some((i) => i.path === path && i.also?.includes(slip.now))) say(`that line was for ${slip.was}. Another file would take its place now: ${slip.now}. If that is what you want, press "Stop reading it" at that line on the Loot files screen, approve and save that, and then tick the file you want. If not, put the first file back.`, gone.get(mission + key), slip.now); continue; }
      const wants = loot.torn.get(mission + key), other = loot.other.get(mission + key);
      if (other) { if (!out.some((i) => i.path === path && i.also?.includes(other))) { const as = doc.lines.find((x) => lineKey(x.folder, x.file) === key && !isLootLine(x))!; tell(`It has a line for ${l.folder}/${l.file} that says "${as.type}". But the file that goes there, ${other}, is a loot file, so nothing is copied there. If that line is meant for this loot file, put type="types" in it by hand. If not, take it out by hand.`, gone.get(mission + key), other); } continue; }
      if (wants && key === OWN_KEY) { say(`that is the place Studio keeps for its own loot file. ${wants.join(' and ')} would get it too, so Studio cannot tell whose file your server has there. Give the folder of that mod in your working copy another name.${onDisk.has(mission + key) ? '' : ' And take the line out on the Loot files screen.'}`, onDisk.get(mission + key) ?? gone.get(mission + key), ...wants); continue; }
      kept ??= new Set((await gitText(repoRoot, ['ls-tree', '-r', '-z', '--name-only', '--full-tree', 'HEAD'])).toLowerCase().split('\0')); if (kept.has(mission + key)) continue;
      const loose = onDisk.get(mission + key); if (placed.has(mission + key) && !loose) continue; // Export puts the mod's file there
      own ??= await writtenByStudio(repoRoot); const differs = loot.split.has(mission + key), mine = own(l), inFolder = key.startsWith(`${LOOT_FOLDER}/`), deleted = gone.get(mission + key), torn = wants, byHand = isLootLine(l) ? '' : ` That line says "${l.type}", not "types", so Studio does not take it out: do that by hand.`;
      if (!differs && !deleted && !(copied && (mine || inFolder)) && !(loose && sent.has(mission + key)) && !torn) continue; // the line is on the server already and nothing about it changes, or it is the owner's own
      if (loose) say(`that file is not saved in Git, so it would not be copied. ${placed.has(mission + key) || loot.split.get(mission + key) || torn ? "Delete it from your working copy if you do not need it, and Export puts the mod's own file there. Or save it in Git, and it goes to the server instead of the mod's file." : 'Save it in Git, or take the line out.'}`, loose, deleted);
      else if (!torn && unsaved(key)) say(`the file that goes there, ${unsaved(key)}, is not saved in Git, so it would not be copied. Git was probably told not to look at it. Save it in Git all the same, or take the line out.`, deleted);
      else if (torn && key.startsWith(OWN_FOLDER)) say(`that is in the folder Studio keeps for its own loot file, so ${torn.join(' and ')} does not go there. Give the folder of that mod in your working copy another name. And take the line out on the Loot files screen.`, deleted, ...torn);
      else if (torn) say(`that is the place of more than one file: ${torn.join(' and ')}. Give one of them another name, as the Loot files screen says.`, deleted, ...torn);
      else if (differs) say('your working copy and the copy in Git do not give the same file for that place. Save in Git what you changed there, or put it back.', deleted);
      else if (mine) say(`that file is gone from your working copy.${byHand || mixed}`, deleted);
      else if (inFolder) say(`that file is not in your working copy. Studio has no record of writing that line. If your server has the file, put a copy of it in the same place in your working copy and save it in Git. If not, take the line out.${byHand || mixed}`, deleted);
      else say('that file is gone from your working copy. Studio did not write that line. Put the file back and save it in Git, or take the line out by hand.', deleted);
    }
    // what Studio cannot make out may still name a file: then that file is not one to delete, and a new line of that kind for Studio's folder does not go to the server
    const doubt = (text: string, what: string, also: string[]) => { out.push({ path, detail: `It has a line that Studio cannot make out: ${text}. ${what} Put that line right by hand, or take it out.`, ...(also.length ? { also } : {}) }); };
    for (const d of doc.doubts) {
      const may = lost.filter(([low]) => mayName(d, low.slice(mission.length))).map(([, was]) => was); const inFolder = meaning(`${d.block} ${d.text}`).text.toLowerCase().includes(LOOT_FOLDER);
      if (/\.\.[\\/]/.test(meaning(`${d.block} ${d.text}`).text)) may.push(...beyond.filter(([low]) => mayName(d, low)).map(([, was]) => was));
      if (may.length) doubt(`${d.block}${d.text}`, `It may name ${may.length === 1 ? 'a file' : 'files'} on the list to delete.`, may); else if (copied && inFolder) doubt(`${d.block}${d.text}`, 'So it is not known whether the file it names goes to your server.', []);
    }
    const said = new Set(out.flatMap((i) => i.also ?? []).map((p) => p.toLowerCase()));
    // a line that leaves this mission folder can lead to a file of another one
    for (const l of doc.lines) { const may = [...lost.filter(([low]) => mayName(l, low.slice(mission.length))), ...(lineKey(l.folder, l.file) === null ? beyond.filter(([low]) => mayName(l, low)) : [])].filter(([low]) => !said.has(low)).map(([, was]) => was); if (may.length) doubt(`${l.folder}/${l.file}`, `It may name ${may.length === 1 ? 'a file' : 'files'} on the list to delete.`, may); }
  }
  return out;
}
