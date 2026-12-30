// Pure logic for the Export and Validate screen (X1): the words for each check and each changed file.
import { LOOT_FOLDER } from '@studio/core/src/loot/files';
import type { ExportCheck, ExportFile, ExportMap } from '../api';
import type { Tone } from '../history/model';

const n = (v: number) => v.toLocaleString('en-GB');
const count = (v: number, one: string, more = `${one}s`) => `${n(v)} ${v === 1 ? one : more}`;
/** The same without the number. */
const some: typeof count = (_, one, more = `${one}s`) => `Some ${more}`;
const s = count;

export const LEVEL: Record<ExportCheck['level'], { label: string; tone: Tone }> = { ok: { label: 'OK', tone: 'ok' }, look: { label: 'Look', tone: 'warn' }, fix: { label: 'Fix', tone: 'bad' } };

/** Not changed by anybody: Git was told to ignore it (`PASSED` in the service). */
const ignored = (i: ExportCheck['items'][number]): boolean => i.detail.startsWith('Git was told to ignore');

/**
 * The bold start and the rest of a check's line. `toCopy` = how many files there are to copy (not to delete).
 * `more`: a file was changed outside Studio (`notListed`). Three lines look at the files on the list only, so then they say that.
 * `counted`: false while Studio looks again. What is wrong is still said then, but not of how many: that can be old (F-482).
 */
export function checkText(c: ExportCheck, toCopy: number, more = false, counted = true): [string, string] {
  const k = counted ? c.items.length : 2; const s = counted ? count : some; const ok = c.level === 'ok'; const these = more ? 'files on the list' : 'changed files';
  switch (c.id) {
    case 'outside': if (!ok && c.items.length && c.items.every(ignored)) return [`${s(k, 'file is', 'files are')} not in Git.`, 'What to do stands below. Then check again.'];
      return ok ? ['Files match History.', 'Nothing was changed outside Studio.'] : [`${s(k, 'file was', 'files were')} changed outside Studio${c.items.some(ignored) ? ', or not in Git' : ''}.`, k === 1 ? 'Put it back, delete it if it is a leftover copy, or save it in Git yourself. Then check again.' : 'Put them back, delete any leftover copies, or save them in Git yourself. Then check again.'];
    case 'not-gone': return [`${s(k, 'file')} to delete may still be there.`, 'Studio does not ask you to delete a file on the server while it may still be in your working copy. Close any program that has it open and check again. If this line stays, ask for help.'];
    case 'other-bytes': return c.items.every((i) => i.detail.startsWith('Not compared')) ? [`${s(k, 'changed file')} could not be compared with Git.`, 'Another program may have it open. Wait a moment, then check again.'] : [`${s(k, 'changed file is', 'changed files are')} not the same in Git.`, 'The export folder is made from Git, so its copy would not be identical to your working copy. Ask for help to put this right.'];
    case 'changed-readable': return ok ? [`${more ? 'Files on the list' : 'Changed files'} can be read.`, toCopy === 0 ? `There are none to copy${more ? ' yet' : ''}.` : toCopy === 1 ? 'It opens cleanly.' : `All ${n(toCopy)} open cleanly.`] : c.level === 'look' ? changedToLookAt(c.items.length, c.unchecked ?? 0, counted) : [`${s(k, 'changed file')} cannot be read.`, 'Do not copy these: put them right, or restore an earlier state in History.'];
    case 'min-above-nominal': return ok ? ['Nominal and min.', `No min above its nominal in the ${these}.`] : [`${s(k, 'item')} to look at`, `in the ${these}: the min is above the nominal, or it could not be checked.`];
    case 'names': return ok ? [`Names in the ${these}.`, 'Every category, usage and tier is one the server defines.'] : [`${s(k, 'name')} to look at`, `in the ${these}: the server does not define them, or they could not be checked.`];
    case 'limits-untouched': return ok ? ['Tier and category list.', 'cfglimitsdefinition.xml is untouched.'] : ['The tier and category list was changed.', 'Studio never changes it. Its order matters to the game.'];
    case 'duplicates': return ok ? ['Item names.', 'None appears twice in a types file.'] : c.items.some((i) => /not checked/.test(i.detail)) ? [`Item names: ${counted ? n(k) : 'some'} to look at,`, 'listed twice in a types file, or in a file that could not be checked.'] : [`${s(k, 'item name appears', 'item names appear')} twice`, 'in a types file. Studio leaves them alone.'];
    case 'market-no-types': return ok ? ['Market items.', 'Every one is in a types file.'] : [`${s(k, 'Market item')} to look at:`, 'not in any types file, so never spawned (or it could not be checked).'];
    case 'other-unreadable': return ok ? ['Other files.', 'No fault found in the kinds of file Studio checks.'] : [`${s(k, 'file')} Studio cannot read or edit, or with a fault.`, 'This does not stop you: the server may still read them.'];
    case 'loot-lines': return ['Loot files that cfgeconomycore.xml names.', `${!counted ? 'Some' : k === 1 ? 'One' : n(k)} would be missing on your server, or Studio cannot tell. Unless it says something else below, take ${k === 1 ? 'its line' : 'their lines'} out on the Loot files screen, or go back in History to before ${k === 1 ? 'it was' : 'they were'} added.`];
    case 'loot-folder': return [`${s(k, 'file lies', 'files lie')} in the folder mod_loot of your working copy.`, `Export puts the files of your mods there by itself, so it cannot tell whether ${k === 1 ? 'this one is' : 'these are'} to go to your server. What to do stands below. Then check again.`];
    case 'server-own': return [`${s(k, 'file belongs', 'files belong')} to the running server itself.`, `Studio never copies, replaces or deletes such files on your server: they hold what your players own (the storage folders), or belong to BattlEye. ${unsaved(c) || 'You do not have to do anything.'}`];
    case 'server-like': return [`${s(k, 'folder is', 'folders are')} left out here.`, `By the name, Studio takes ${k === 1 ? 'it' : 'them'} for what the running server keeps for itself, so it reads and copies nothing there. If a mod of yours needs what is in ${k === 1 ? 'it' : 'them'}, copy that to your server by hand.${unsaved(c) && ` ${unsaved(c)}`}`];
    case 'one-map': return ['Your map is not right, so Export has stopped.', 'Nothing has been changed on your server. First put your working copy right.'];
    case 'map-files': { const low = (p: string) => p.toLowerCase(); const all = counted ? k + new Set(c.items.flatMap((i) => (i.also ?? []).map(low).filter((p) => p === low(`${i.path.slice(0, i.path.lastIndexOf('/'))}/db/types.xml`)))).size : k; /* a line can be about the map's own loot file as well (L-N37) */ return [`${s(all, 'file')} of a map ${all === 1 ? 'is' : 'are'} missing.`, 'The map needs it, so Studio does not ask you to delete such a file on your server. What to do stands below. Then check again.']; }
    case 'map-loot': return [`${s(k, 'map loses its', 'maps lose their')} own loot file.`, `${k === 1 ? 'It is' : 'They are'} gone from your working copy, so ${k === 1 ? 'it is' : 'they are'} on the list to delete, and without it a map has hardly any loot. This does not stop you, because Studio has no cfgeconomycore.xml of ${k === 1 ? 'that map' : 'those maps'} to go by. What to do stands below.`];
    case 'last-check': return [`The last check found ${counted ? s(k, 'file that does', 'files that do') : 'some files that do'} not fit.`, `Before it makes a folder, Studio works out what your server would hold if you did what the list says, and compares that with your working copy. What it found stands below. Then check again.`];
    default: return [String(c.id), ''];
  }
}

/** What Studio knows of a missing file, when it is more than that the server has it. */
export const MISSING: Record<ExportMap['missing'][number]['known'], string> = { server: '', perhaps: 'perhaps not on your server: you have not said that you copied it', newer: 'your server may have an older version than your working copy had', saved: 'only in your working copy, never copied to your server' };
/** The heading of that list. */
export const missingTitle = (m: ExportMap): string => (m.missing.length === 1 ? '1 file is missing from its usual place. Your server may still have it.' : `${n(m.missing.length)} files are missing from their usual places. Your server may still have them. Here are all ${n(m.missing.length)}.`);
/**
 * What to do while the map is not right: one set of steps, whatever is wrong. He does word for word what stands here, and what he takes out of the working copy is on the next list as "Delete": so no step says that a certain folder or
 * file can go, none names History (it also undoes what he approved), and each says when to stop and ask (four reviews of pull request 111, and Codex's check of the plan).
 */
export function mapSteps(m: ExportMap): string[] {
  const HELP = 'If you are not sure where something belongs, or which version is the newest, leave everything as it is and ask for help. Do not go back in History for this: that also undoes changes you approved.';
  if (m.atStart) return ['This was already so when Studio was set up, or your server can have these files. Leave this folder as it is: your saved changes and earlier exports are in it.', 'Ask for help before you go on.'];
  return [
    'If you moved or renamed something by mistake, put it back in its old place, with its old name.',
    ...(m.missing.length ? [`Check every missing file in the list. Put back ${m.missing.length === 1 ? 'the file, unless you removed it on purpose' : 'each one that you did not remove on purpose'}. Use the newest version: an older copy would undo changes you approved.`, 'If Windows asks whether to replace a file, say no, and keep both until you know which one is right.'] : []),
    ...(m.never.length ? [`${m.never.map((p) => p.split('/').slice(2).join('/')).join(' and ')} ${m.never.length === 1 ? 'was' : 'were'} never in your working copy. Copy ${m.never.length === 1 ? 'it' : 'them'} from the same place on your server. If your server does not have ${m.never.length === 1 ? 'it' : 'them'} either, ask for help.`] : []),
    ...(m.further ? [`If you put a backup or another map here yourself, keep it outside server-copy.${m.missing.length ? ' First make sure that no missing file is in it.' : ''}`] : []),
    HELP,
    'When it is right, it has to be saved in Git: ask for help with that. Then press "Check again".',
  ];
}

/** A change that is on no list here, and that still stops the other screens. */
const unsaved = (c: ExportCheck): string => (c.items.some((i) => /not saved in Git/.test(i.detail)) ? 'But Studio cannot save, or go back in History, while a change to such a file is not saved in Git: put the file back, delete it if it is a leftover, or save it in Git yourself.' : '');

/** `k` changed files to look at, of which `unchecked` are only of a kind Studio does not check. */
function changedToLookAt(k: number, unchecked: number, counted: boolean): [string, string] {
  const s = counted ? count : some; const kinds = counted && unchecked === 1 ? 'that kind' : 'those kinds'; const faults = k - unchecked;
  if (!faults) return [`${s(k, 'changed file was', 'changed files were')} not checked.`, `Studio does not check ${counted && k === 1 ? 'this kind' : 'these kinds'} of file. This does not stop you.`];
  return [`${s(faults, 'changed file has', 'changed files have')} a fault.`, `This does not stop you, but the server may refuse a file with a fault. Put it right if you can.${unchecked ? ` ${counted ? `${n(unchecked)} more ${unchecked === 1 ? 'was' : 'were'}` : 'Some more were'} not checked: Studio does not check ${kinds} of file.` : ''}`];
}

/**
 * How far the last answer can be trusted at this moment. Every sentence on this screen that says that something is right, or how many files there are, asks this first (F-335, F-338, F-350: each
 * of those was one more sentence that did not).
 * `now`: nothing runs and the owner is in this window. `checking`: a request runs, so the answer on the screen can be older than the files; what it called right is not said, nor how many things were wrong. What a folder that was made held is still said: that does not change. `away`: he is in
 * another program, where the files can change without this window knowing; it is said with the time at which it was true.
 */
export type Trust = 'now' | 'checking' | 'away';
/** While a request runs the list does not say what to do on the server either (F-338). */
export const WAITING = { label: 'Checking…', tone: 'mute' as Tone };
/** A file that a "Fix" line names is not called "Replace", "New file" or "Delete" anywhere: first that line has to be put right (fresh review R-3 of 24 Dec, F-339). */
export const LOOK_FIRST = { label: 'Look first', tone: 'warn' as Tone };
/** A deleted file that a "Fix" line is about only because another file still names it is really gone. */
export const lookFirst = (f: ExportFile, checks: ExportCheck[]): string => (f.change === 'delete' && checks.some((c) => c.level === 'fix' && c.id !== 'last-check' && c.id !== 'map-files' && c.items.some((i) => i.path.toLowerCase() === f.path.toLowerCase())) ? 'may still be in your working copy: see the "Fix" line above' : 'see the "Fix" line above');
/** Windows sees two names that differ only in capitals as one file. */
export const toPutRight = (checks: ExportCheck[]): ((f: ExportFile) => boolean) => { const paths = new Set(checks.filter((c) => c.level === 'fix').flatMap((c) => c.items.flatMap((i) => [i.path, ...(i.also ?? [])]).map((p) => p.toLowerCase()))); return (f) => paths.has(f.path.toLowerCase()); };
export const CHANGE: Record<ExportFile['change'], { label: string; tone: Tone }> = { replace: { label: 'Replace', tone: 'info' }, new: { label: 'New file', tone: 'ok' }, delete: { label: 'Delete', tone: 'bad' } };
const ids = (list: string[]) => (list.length <= 3 ? list.join(', ') : `${list[0]} to ${list[list.length - 1]}, ${list.length} changes`);
/** Only while the answer is certainly the last word (`now`) is it said that there is no change. */
export function whatChanged(f: ExportFile, trust: Trust = 'now'): string {
  if (f.again === 'same') return `${trust === 'now' ? 'no change now: ' : ''}listed because an earlier export folder held it`;
  if (f.again === 'unsure') return `${trust === 'now' ? 'no change Studio knows of: ' : ''}listed because you have not said that all of its export folder was copied`;
  if (!f.batches || !f.undone) return 'Studio cannot tell which change this came from';
  // a mod's loot file that a line sent along: Studio did not make it, and it does not delete it where it lies with its mod
  if (f.batches.length && f.items === null) return `${f.change === 'delete' ? 'its line was taken out' : 'the whole file'} (${ids(f.batches)})`;
  if (f.batches.length) return f.change === 'new' ? `made in ${ids(f.batches)}` : f.change === 'delete' ? `deleted in ${ids(f.batches)}` : `${s(f.items ?? 0, 'item')} (${ids(f.batches)})`;
  if (f.undone.length) return `put back by a restore (${ids(f.undone)} undone)`;
  return 'not changed by Studio (saved in Git by hand)';
}

/**
 * "The same place you took it from" is wrong for the loot files in the folder mod_loot: he took them from their mods, or Studio made them, and the game reads them in the mission folder. The step
 * then names that folder: with the files somewhere else the server would have the lines and not the loot. Only read while the list is what the export folder holds.
 */
export function lootPlaces(files: ExportFile[]): string[] {
  return [...new Set(files.flatMap((f) => { const parts = f.name.split('/'); const at = parts.findIndex((p) => p.toLowerCase() === LOOT_FOLDER); return f.change === 'delete' || at < 1 || parts[0]!.toLowerCase() === 'mods' ? [] : [parts.slice(0, at + 1).join('/')]; }))];
}

export const SINCE: Record<string, string> = { copied: 'since you last copied', start: 'since Studio was set up', first: "since Studio's first change", none: '' };

/** Files changed outside Studio are in no list until they are saved in Git, so neither the heading nor an empty list may say that nothing else changed. */
export const notListed = (checks: ExportCheck[]): boolean => checks.some((c) => c.id === 'outside' && c.level === 'fix');
/**
 * The heading of the list. A file that a restore put back, or that is here only because an earlier folder held it, or a mod's loot file that a line sent along, did not change since then: then it says what there is to do, and files to
 * delete are not called files to copy (F-351). `first`: a file that has to be put right before anything is done with it.
 */
export function listTitle(files: ExportFile[], since: string, all: boolean, first: (f: ExportFile) => boolean = () => false, more = false): string {
  if (!files.length) return more ? 'Nothing to copy yet' : 'Nothing to copy';
  if (more) return `${s(files.length, 'file')} on the list`;
  if (all) return `${s(files.length, 'file')}: everything since the start`;
  if (!files.some((f) => f.again || (f.undone?.length && !f.batches?.length) || (f.batches?.length && f.items === null))) return `${s(files.length, 'file')} changed ${SINCE[since]}`;
  if (files.some(first)) return `${s(files.length, 'file')} on the list`;
  const gone = files.filter((f) => f.change === 'delete').length; const copy = files.length - gone;
  if (!copy) return `${s(gone, 'file')} to delete`;
  return `${s(copy, 'file')} to copy${gone ? `, ${n(gone)} to delete` : ''}`;
}
/** That heading, or any other line that sums up the last answer, as far as it can be said now. */
export const asFarAsKnown = (text: string, trust: Trust, seen: Date, checking = 'Checking…'): string => (trust === 'checking' ? checking : trust === 'away' ? `${text} (checked at ${clock(seen)})` : text);
/** Why an empty list does not mean that nothing has to go to the server: a file that was changed outside Studio, or anything else that stops Export (which can be about a file on no list). */
export const whyEmpty = (checks: ExportCheck[]): false | 'changed' | 'first' | 'map' => (checks.some((c) => c.id === 'one-map') ? 'map' : checks.some((c) => c.id === 'outside' && c.level === 'fix' && !c.items.every(ignored)) ? 'changed' : checks.some((c) => c.level === 'fix') ? 'first' : false);
/** What stands in the place of an empty list. */
export function emptyText(since: string, trust: Trust, why: ReturnType<typeof whyEmpty> = false): string {
  if (trust === 'checking') return 'Checking again whether a server file has changed…';
  if (why === 'map') return 'Something in your working copy has to be put right first: see the "Fix" line above. Until your map is right, Studio lists nothing for your server.';
  if (why === 'first') return 'Something in your working copy has to be put right first: see the "Fix" line above. Until then Studio cannot say whether anything has to go to your server.';
  if (why) return 'A file in the "Fix" line above was changed outside Studio, so it is not on this list yet. Put that line right first.';
  const copied = since === 'copied' ? ' since you last copied' : '';
  if (trust === 'away') return `No server file had changed${copied}. ${AGAIN}`;
  return `No server file has changed${copied}.${copied ? '' : ' Approved changes show here.'}`;
}
/** What a check looks at, without what came out of it. */
const CHECKED: Record<string, string> = {
  outside: 'Files and History.', 'not-gone': 'Files to delete.', 'other-bytes': 'Changed files and Git.', 'changed-readable': 'Changed files.', 'min-above-nominal': 'Nominal and min.', names: 'Names in the changed files.',
  'limits-untouched': 'Tier and category list.', duplicates: 'Item names.', 'market-no-types': 'Market items.', 'other-unreadable': 'Other files.',
};
/** The three that look at the files on the list only, while a file was changed outside Studio (`notListed`). */
const CHECKED_LIST: Record<string, string> = { 'changed-readable': 'Files on the list.', 'min-above-nominal': 'Nominal and min in the files on the list.', names: 'Names in the files on the list.' };
/** The line of a check, as far as it can be said now. One that was not right stays, without how many: he may be reading it, and it calls nothing right. */
export function checkSaid(c: ExportCheck, toCopy: number, trust: Trust, seen: Date, more = false): [string, string] {
  if (c.level !== 'ok' || trust === 'now') return checkText(c, toCopy, more, trust !== 'checking');
  return [(more ? CHECKED_LIST[c.id] : undefined) ?? CHECKED[c.id] ?? c.id, trust === 'away' ? `OK when Studio checked, at ${clock(seen)}.` : ''];
}

/** "0 to fix, 3 to look at". */
export function checkSummary(checks: ExportCheck[]): { text: string; tone: Tone } {
  const fix = checks.filter((c) => c.level === 'fix').length; const look = checks.filter((c) => c.level === 'look').length;
  return { text: `${fix} to fix, ${look} to look at`, tone: fix ? 'bad' : look ? 'warn' : 'ok' };
}

const two = (v: number) => String(v).padStart(2, '0');
const clock = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;
const AGAIN = 'Studio checks again when you come back to this window.';
/**
 * What is said of a folder that is the same as the working copy. Only while the owner is in this window is it said as it is now. When he is in another program the files can
 * change without this window knowing, so it says when it was true (Codex X-1 of 24 Dec).
 */
export function madeText(files: number, front: boolean, seen: Date): string {
  if (front) return files ? `Made and checked: ${s(files, 'file')}, ${files === 1 ? '' : 'each '}identical to your working copy.` : 'Nothing to copy this time, only files to delete (listed below).';
  const at = `Checked at ${clock(seen)}:`;
  return files ? `${at} ${s(files, 'file')}, ${files === 1 ? '' : 'each '}identical to your working copy at that moment. ${AGAIN}` : `${at} nothing to copy this time, only files to delete (listed below). ${AGAIN}`;
}
