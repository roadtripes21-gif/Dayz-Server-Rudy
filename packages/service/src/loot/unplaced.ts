// Before files are copied to the server: a line in cfgeconomycore.xml must not get there without the file it names, and a file must not go while a line still names it. Then no export folder is made.
// The mods' files lie with their mods in the working copy; Export puts each in its place in the folder mod_loot (placed.ts), so a line for one of those has its file.
import { posix } from 'node:path';
import { isLootLine, lineKey, loose, LOOT_FOLDER, mayName, meaning, OWN_PLACE, parseEconomyCore, placeOfMod } from '@studio/core';
import type { CheckItem, WorkingCopyChange } from '../api/checks';
import { missionCores } from '../api/missions';
import { classify, type Workspace } from '../api/workspace';
import { gitText } from '../batch/git';
import { NOTHING_PLACED, type PlacedLoot } from './placed';
import { writtenByStudio } from './record';
import { evenEndings, whereItLies } from './where';

const OWN_KEY = lineKey(OWN_PLACE.folder, OWN_PLACE.file);
/** A file that explains names of its own can call a folder or a file anything: then no text in it says that it does not name one. */
const OWN_NAMES = /<!doctype|<!entity|<!\[cdata\[/i;

/** `loot`: where Export puts the mods' files of the commit it copies from. */
export async function linesWithoutFile(ws: Workspace, repoRoot: string, listed: readonly string[], changes: readonly WorkingCopyChange[], loot: PlacedLoot = NOTHING_PLACED): Promise<CheckItem[]> {
  const out: CheckItem[] = []; const onDisk = new Map(listed.map((p) => [p.toLowerCase(), p])); const comes = new Set(changes.filter((f) => f.change !== 'delete').map((f) => f.path.toLowerCase()));
  const gone = new Map(changes.filter((f) => f.change === 'delete' && !comes.has(f.path.toLowerCase())).map((f) => [f.path.toLowerCase(), f.path])); // one that only got other capitals is on the list to copy too, so it is not gone, and a line that names it is right (F-684)
  const placed = new Set([...loot.from.keys()].map((p) => p.toLowerCase()));
  for (const path of missionCores(listed, ws.workDir)) {
    const copied = changes.some((f) => f.path.toLowerCase() === path.toLowerCase() && f.change !== 'delete'); const mission = `${posix.dirname(path)}/`.toLowerCase(); const lost = [...gone].filter(([low]) => low.startsWith(mission)); const beyond = [...gone].filter(([low]) => low.startsWith(`${ws.workDir}/mpmissions/`.toLowerCase()) && !low.startsWith(mission)); const sent = new Set(changes.filter((f) => f.source && f.change !== 'delete').map((f) => f.path.toLowerCase()));
    // a place of which it is not certain which file belongs there matters always: also when nothing on the list is about it, "nothing has changed" would not be true (owner, 28 December, 01:12 UTC)
    const unsure = [loot.torn, loot.other, loot.unapproved, loot.split].some((places) => [...places.keys()].some((place) => place.startsWith(mission)));
    const quiet = !copied && !lost.length && !beyond.length && !unsure && ![...sent].some((p) => p.startsWith(mission)); // the server's lines and their files stay as they are
    const buf = await ws.read(path); const doc = parseEconomyCore(evenEndings(buf)); const forStudio = (key: string | null) => !!key?.startsWith(`${LOOT_FOLDER}/`); if (quiet && (!doc.ok || !doc.lines.some((l) => forStudio(lineKey(l.folder, l.file))))) continue;
    if (!doc.ok) {
      // "could not check" is never "OK" (review R-4), but a file that says nothing about any of this is no reason to stop. Old Windows programs save two bytes for each letter
      const text = (['latin1', 'utf8'] as const).map((as) => meaning(Buffer.from(buf).toString(as).replaceAll('\0', '')).text.toLowerCase()).join('\n'); const blind = OWN_NAMES.test(text); const leaves = /\.\.[\\/]/.test(text); // it can name a file of another map then
      const named = [...lost, ...(blind || leaves ? beyond : [])].filter(([low]) => blind || text.includes(posix.basename(low))).map(([, was]) => was);
      if ((copied && (blind || text.includes(LOOT_FOLDER))) || named.length) out.push({ path, detail: `Studio cannot read it safely (${doc.issues[0]?.message ?? 'it is damaged'}), so it is not known whether the files it names are there. Put cfgeconomycore.xml right by hand, or go back in History to before it was damaged.`, ...(named.length ? { also: named } : {}) });
      continue;
    }
    // The way out for a line of Studio's own stands above the list: take it out. Each other line says its own way out here
    const mixed = parseEconomyCore(buf).ok ? '' : ' Studio cannot take the line out while the file mixes two kinds of line ending: save it with one kind first, or go back in History.';
    let own: Awaited<ReturnType<typeof writtenByStudio>> | null = null; let kept: Set<string> | null = null; // what Git holds is what Export copies: a file it was told to pass over is on the disk alone
    /** A mod's file that would go to this place, and is on the disk only. */
    const unsaved = (key: string) => listed.find((p) => { if (!forStudio(key) || classify(p) !== 'types' || kept!.has(p.toLowerCase())) return false; const f = whereItLies(p, posix.dirname(path), ws.workDir); const at = placeOfMod(f); return f.inMission === null && lineKey(at.folder, at.file) === key; });
    for (const l of doc.lines) {
      const key = lineKey(l.folder, l.file); if (quiet && !forStudio(key)) continue; const tell = (detail: string, ...about: (string | undefined)[]) => { const also = [...new Set(about.filter((p) => p !== undefined))]; out.push({ path, detail, ...(also.length ? { also } : {}) }); }; const say = (why: string, ...about: (string | undefined)[]) => tell(`It makes the game read ${l.folder}/${l.file}, and ${why}`, ...about);
      if (key === null) continue; // it leads out of the folder of the map: unclearLines says so
      const wants = loot.torn.get(mission + key), other = loot.other.get(mission + key);
      if (other) { if (!out.some((i) => i.path === path && i.also?.includes(other))) { const as = doc.lines.find((x) => lineKey(x.folder, x.file) === key && !isLootLine(x))!; tell(`It has a line for ${l.folder}/${l.file} that says "${as.type}". But the file that goes there, ${other}, is a loot file, so nothing is copied there. If that line is meant for this loot file, put type="types" in it by hand. If not, take it out by hand.`, gone.get(mission + key), other); } continue; }
      kept ??= new Set((await gitText(repoRoot, ['ls-tree', '-r', '-z', '--name-only', '--full-tree', 'HEAD'])).toLowerCase().split('\0')); if (kept.has(mission + key)) continue;
      const waits = loot.unapproved.get(mission + key); if (waits && kept.has(waits.toLowerCase()) && !loot.strays.has(onDisk.get(mission + key) ?? '')) { say(`Studio has no note that you approved a file for that line. The file that would go there is ${waits}. If the game is to read it, press "Stop reading it" at that line on the Loot files screen, approve and save that, and then tick the file. If not, only take the line out.${mixed}`, gone.get(mission + key), waits); continue; }
      const loose = onDisk.get(mission + key); if (loose !== undefined && loot.strays.has(loose)) continue; // said of the file itself (strayFiles)
      if (placed.has(mission + key) && !loose) continue; // Export puts the mod's file there
      own ??= await writtenByStudio(repoRoot); const differs = loot.split.has(mission + key), mine = own(l), inFolder = forStudio(key), ofMod = inFolder && key !== OWN_KEY, deleted = gone.get(mission + key), torn = wants, byHand = isLootLine(l) ? '' : ` That line says "${l.type}", not "types", so Studio does not take it out: do that by hand.`;
      if (!inFolder && !differs && !deleted && !(copied && mine) && !loose) continue; // the owner's own line, which is on the server already. One for Studio's folder always needs its file
      if (loose) say(`that file is not saved in Git, so it would not be copied. Save it in Git, or take the line out.`, loose, deleted);
      else if (!torn && unsaved(key)) say(`the file that goes there, ${unsaved(key)}, is not saved in Git, so it would not be copied. Git was probably told not to look at it. Save it in Git all the same, or take the line out.`, deleted);
      else if (torn) say(`that is the place of more than one file: ${torn.join(' and ')}. Give one of them another name, as the Loot files screen says.`, deleted, ...torn);
      else if (differs) say('your working copy and the copy in Git do not give the same file for that place. Save in Git what you changed there, or put it back.', deleted);
      else if (mine) say(`that file is gone from your working copy.${byHand || mixed}`, deleted);
      else if (ofMod) say(`none of your mods has a file for that place. Take the line out on the Loot files screen. If the game is to read the file of a mod, tick it there.${byHand || mixed}`, deleted);
      else if (inFolder) say(`that file is not in your working copy. Studio has no record of writing that line. If your server has the file, put a copy of it in the same place in your working copy and save it in Git. If not, take the line out.${byHand || mixed}`, deleted);
      else say('that file is gone from your working copy. Studio did not write that line. Put the file back and save it in Git, or take the line out by hand. A copy from your server can be older than what you approved.', deleted);
    }
    // what Studio cannot make out may still name a file: then that file is not one to delete, and a new line of that kind for Studio's folder does not go to the server
    const doubt = (text: string, what: string[], also: string[]) => { out.push({ path, detail: `It has a line that Studio cannot make out: ${[`${text}.`, ...what.filter(Boolean), ASK].join(' ')}`, ...(also.length ? { also } : {}) }); };
    const mayGo = (may: string[]) => `It may name ${may.length === 1 ? 'a file' : 'files'} on the list to delete.`;
    for (const d of doc.doubts) {
      const may = lost.filter(([low]) => mayName(d, low.slice(mission.length))).map(([, was]) => was); const inFolder = meaning(`${d.block} ${d.text}`).text.toLowerCase().includes(LOOT_FOLDER);
      if (/\.\.[\\/]/.test(meaning(`${d.block} ${d.text}`).text)) may.push(...beyond.filter(([low]) => mayName(d, low)).map(([, was]) => was));
      if (may.length) doubt(`${d.block}${d.text}`, [whyDoubt(d), mayGo(may)], may); else if (copied && inFolder) doubt(`${d.block}${d.text}`, [whyDoubt(d), 'So it is not known whether the file it names goes to your server.'], []);
    }
    const said = new Set([...out.flatMap((i) => i.also ?? []), ...loot.strays.keys()].map((p) => p.toLowerCase()));
    // a line that leaves this mission folder can lead to a file of another one
    for (const l of doc.lines) { const may = [...lost.filter(([low]) => mayName(l, low.slice(mission.length))), ...(lineKey(l.folder, l.file) === null ? beyond.filter(([low]) => mayName(l, low)) : [])].filter(([low]) => !said.has(low)).map(([, was]) => was); if (may.length) doubt(`${l.folder}/${l.file}`, [whyLine(l.folder, l.file), mayGo(may)], may); }
  }
  return out;
}

/**
 * What the owner does about a line that cannot be made out: nothing by himself. He does word for word what stands here, and a line put right by hand has to be saved in Git with help anyway. "Copy its file into your map first" replaced a
 * file he had approved, or made a second copy that no later change reaches (the review of pull request 112). Whoever helps goes by docs/records/milestone-2/export-stops.md.
 */
const ASK = 'Leave that line and your files as they are: do not copy or delete anything for it, and do not go back in History. Ask Claude, or someone who can help with your saved files.';
/** What is wrong with a line that has two readings, or none. */
const whyDoubt = (d: { missing: boolean }): string => (d.missing ? 'Each line needs one folder, one file name and one type.' : 'It can be read as two things. Each file stands straight inside its ce, with one folder, one name and one type; the words ce, file, folder, name and type are in small letters, and a & is written as &amp;.');
/** What is wrong with a line that has one of each, or nothing. */
const whyLine = (folder: string, file: string): string => { const key = lineKey(folder, file); return key === null || key.includes(':') ? 'It starts with a slash or a drive, or leads out of the folder of the map.' : loose(key).join('/') !== key || /[ .]$/.test(file) ? 'A name in it starts or ends with a space, or ends with a dot, and not every program reads that the same way.' : ''; };

/**
 * Every line of which nobody can say which one file in the map's folder the game reads: without a folder, a name or a type, with one of them twice, one that leaves the folder of the map, or a folder's name that some programs read as
 * another. Whatever is on the list: while such a line stands, Studio cannot tell what the server goes by (docs/records/what-studio-supports.md, "Normal use", point 4). `said`: what has a line already.
 */
export async function unclearLines(ws: Workspace, listed: readonly string[], said: readonly CheckItem[]): Promise<CheckItem[]> {
  const out: CheckItem[] = [];
  for (const path of missionCores(listed, ws.workDir)) {
    const doc = parseEconomyCore(evenEndings(await ws.read(path))); if (!doc.ok) continue; const told = (text: string) => said.some((i) => i.path === path && i.detail.includes(text));
    const say = (text: string, why: string) => { if (why && !told(text) && !out.some((i) => i.path === path && i.detail.includes(text))) out.push({ path, detail: `It has a line that Studio cannot make out: ${text}. ${why} ${ASK}` }); };
    for (const d of doc.doubts) say(`${d.block}${d.text}`, whyDoubt(d));
    for (const l of doc.lines) say(`${l.folder}/${l.file}`, whyLine(l.folder, l.file));
  }
  return out;
}

/** Files that somebody put in Studio's folder of the working copy. They would go to the server beside the mods' files, or in the place of one, and nobody could say any more which file a line is for. */
export const strayFiles = (loot: PlacedLoot = NOTHING_PLACED): CheckItem[] => [...loot.strays].map(([path, { mod }]) => ({ path, detail: mod === null
  ? 'No file of your mods goes to this place. If it is a file of your own, move it to another folder in the mission folder, and name that folder in its line. If you do not need it, delete it from your working copy.'
  : `This is the place of ${mod}, and Export puts that file there by itself. Delete this one from your working copy. If you changed something in it, make that change in the mod's file first.` }));
