// Block 4 step D1 (owner-approved, 21 Dec 2026, mock-up 9): the Studio data folder. Studio keeps its working copy (server-copy/) and its history (Git) in a folder of
// the owner's choosing, D:\DayZ-Studio-Data by default, outside the project folder. The first start shows a one-time page: Studio makes the folder, starts its
// history with a "-text" rule (Git never changes line endings), and the owner copies the server files in BY HAND. "I've copied them" makes Studio look at what is
// there, list it, and save it as the starting point (the first commit). Studio never reads or writes the live server (D-026): it only ever looks inside this folder.
import { ASK, HELPER } from '@studio/core';
import { readFileSync, readdirSync, lstatSync, realpathSync } from 'node:fs';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, win32 } from 'node:path';
import { git as rawGit, NO_HOOKS, cleanGitEnv, STARTING_POINT } from '../batch/git';

import { chunks, lit } from '../batch/fixstate';
import { gitBlobOid } from '../batch/verify';
import { mapsAtSetup } from '../api/one-map';
import { couldNotRead, findDamage, lookAt, plainError, readWhole } from './look';

/** Git forces what it writes to the disk before going on, so a power cut does not leave half-written files in the history (re-check R-1, R-2). */
const DURABLE = ['-c', 'core.fsync=all', '-c', 'core.fsyncMethod=fsync', '-c', 'core.logAllRefUpdates=false']; // no reflog: a taken-back first commit leaves nothing pointing at it

/** Every Git call of the first start: no hooks, no fsmonitor, and none of the PC's own GIT_ variables (re-checks R-26, R-33, R-35). `index` names a private index. */
const git = (folder: string, args: string[], opts: { allowFail?: boolean; index?: string } = {}) =>
  rawGit(folder, [...NO_HOOKS, ...DURABLE, ...args], { allowFail: opts.allowFail, env: { ...cleanGitEnv(), ...(opts.index ? { GIT_INDEX_FILE: opts.index } : {}) } });

/** The file in the project folder that remembers the chosen data folder (machine-specific; git-ignored). */
export const SETTINGS_FILE = 'studio-data-folder.json';
/** Git keeps every byte of the server files as it is (no line-ending changes on Windows), for every file. */
export const GITATTRIBUTES = '* -text\n';
/** Mod and game binaries and server runtime data are never part of the working copy, even if a whole mod folder is copied in by mistake. */
export const GITIGNORE = [
  '# Written by DayZ Server Studio when it made this folder. Only text config files belong in the working copy.',
  '*.pbo', '*.ebo', '*.bikey', '*.bisign', '*.dll', '*.exe', '*.so', '*.rpt', '*.RPT', '*.mdmp', '*.ADM', '*.log',
  'storage_*/', '**/storage_*/', 'battleye/', '**/BattlEye/',
  '# Studio\'s own local database (rebuilt; history is in the Git commits)', '*.sqlite', '*.sqlite3', '*.sqlite-journal', '*.sqlite-wal', '*.sqlite-shm',
  '# Windows and editors', 'Thumbs.db', 'desktop.ini', '*.tmp', '*.bak',
  '# Studio\'s own note of what this folder is', '/studio-folder.json', '/studio-folder.json.studio-tmp',
  '# A history left damaged by an interrupted setup, kept aside', '/.git-unfinished-*/', '',
].join('\n');

export type FolderState =
  | { state: 'needs-folder'; suggested: string; problem?: string }
  | { state: 'needs-files'; dataFolder: string }
  | { state: 'ready'; dataFolder: string };

/**
 * Block 4 Codex re-check (X-1 to X-5, X-8): what says a folder is Studio's is this file at its top, never a guess from Git's state. Studio writes it first, into a
 * folder that was missing or empty. `startingPoint` stays "unverified" until the first commit has passed every check.
 */
export const MARKER_FILE = 'studio-folder.json';
const MARKER_APP = 'DayZ Server Studio data folder';
type StartingPoint = 'unverified' | 'verified';
/** 'none' only when there is no such file, 'blank' when a power cut left it empty, 'damaged' when it holds something else. A read that fails throws. */
type Marker = StartingPoint | 'none' | 'blank' | 'damaged';
function readMarker(folder: string): Marker {
  const file = join(folder, MARKER_FILE);
  const st = lookAt(file);
  if (!st) return 'none';
  if (!st.isFile()) return 'damaged';
  const bytes = readWhole(file);
  if (bytes.every((b) => b === 0)) return 'blank';
  try {
    const v = JSON.parse(bytes.toString('utf8')) as { app?: unknown; startingPoint?: unknown };
    return v.app === MARKER_APP && (v.startingPoint === 'verified' || v.startingPoint === 'unverified') ? v.startingPoint : 'damaged';
  } catch { return 'damaged'; }
}
const isStudios = (m: Marker): m is StartingPoint => m === 'verified' || m === 'unverified';
async function writeMarker(folder: string, startingPoint: StartingPoint): Promise<void> {
  await writeOver(join(folder, MARKER_FILE), `${JSON.stringify({ app: MARKER_APP, startingPoint }, null, 2)}\n`);
}
/** Files Windows Explorer makes by itself, and Studio's own temp name for the marker: a folder holding only these is still empty. */
const IGNORABLE = /^(desktop\.ini|thumbs\.db|studio-folder\.json\.studio-tmp)$/i;

/** D:\DayZ-Studio-Data on Windows (owner, 21 Dec 2026); in the home folder elsewhere (only tests and development run there). */
export function suggestedFolder(platform: NodeJS.Platform = process.platform): string {
  return platform === 'win32' ? 'D:\\DayZ-Studio-Data' : join(homedir(), 'DayZ-Studio-Data');
}

export function readSettings(projectRoot: string): string | null {
  const file = join(projectRoot, SETTINGS_FILE);
  if (!lookAt(file, true)) return null;
  const text = readWhole(file).toString('utf8');
  try {
    const v = (JSON.parse(text) as { dataFolder?: unknown }).dataFolder;
    return typeof v === 'string' && v ? v : null;
  } catch { return null; }
}
/** Writes one of Studio's own small files whole: to a temp name next to it, then renamed over it, so it is never found half written. */
async function writeOver(full: string, text: string): Promise<void> {
  const tmp = `${full}.studio-tmp`;
  await rm(tmp, { force: true }); // only Studio's own temp name next to its own file
  const fh = await open(tmp, 'wx');
  try { await fh.writeFile(text); await fh.sync(); } finally { await fh.close(); }
  // Windows: a virus scanner may hold the new file for a moment; try the rename a few times before giving up
  for (let i = 0; ; i++) {
    try { await rename(tmp, full); return; } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (i >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(code ?? '')) throw new Error(`Studio could not save its file ${full} (${code ?? 'no reason given'}). Close anything that has it open and try again.`);
      await new Promise((r) => setTimeout(r, 100 * (i + 1)));
    }
  }
}
const writeSettings = (projectRoot: string, dataFolder: string) => writeOver(join(projectRoot, SETTINGS_FILE), `${JSON.stringify({ dataFolder }, null, 2)}\n`);

const lower = (p: string, win: boolean) => (win ? p.toLowerCase() : p);
/** True when `inner` is `outer` or inside it (Windows paths ignore case). */
function within(outer: string, inner: string, win: boolean): boolean {
  const rel = (win ? win32.relative : relative)(lower(outer, win), lower(inner, win));
  return rel === '' || (!rel.startsWith('..') && !(win ? win32.isAbsolute : isAbsolute)(rel));
}
/** Yes or no only when Git says so (0 or 1). Anything else (Git stopped, could not start, a broken history) is not an answer: it throws (Codex re-check X-1). */
async function hasCommit(folder: string): Promise<boolean> {
  const r = await git(folder, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], { allowFail: true });
  if (r.code === 0) return true;
  if (r.code === 1) {
    // "no commit" is believed only while the branch HEAD names has no file of its own
    const ref = /^ref: (refs\/\S+)/.exec(readWhole(join(folder, '.git', 'HEAD')).toString('utf8'))?.[1];
    if (!ref || !lookAt(join(folder, '.git', ref))) return false;
  }
  throw new Error(`Git could not read the history in ${folder} (${r.stderr.trim() || 'it stopped before answering'}). Nothing was changed. Try again.`);
}
/** Before any word about another folder: that one starts without what he approved. */
const WORKED = `If you worked in this folder before, leave it as it is, and ask ${HELPER}. If not:`;
/** For a folder he works in: an older copy of it does not have what he approved since, and does not know what is on the server. */
const LEAVE_IT = `Leave that folder as it is, and do not put an older copy in its place: what you approved since would be gone. ${ASK}`;
/** Block 4 Codex X-3: server-copy and its two top folders must be real folders inside the data folder, never a link (shortcut or junction) to anywhere else. */
function checkInsideFolders(full: string): void {
  for (const rel of ['server-copy', join('server-copy', 'mpmissions'), join('server-copy', 'mods')]) {
    const st = lookAt(join(full, rel));
    if (!st) continue;
    if (st.isSymbolicLink()) throw new Error(`${join(full, rel)} is a link (shortcut or junction) to another folder. Studio only works in real folders inside its data folder. ${ASK}`);
    if (!st.isDirectory()) throw new Error(`${join(full, rel)} is a file, not a folder. ${ASK}`);
  }
}

/** re-check R-25: the history must live inside the folder. A .git file pointing elsewhere, or a .git link, would make Git write outside it. */
function checkDotGit(folder: string): void {
  const g = lookAt(join(folder, '.git'));
  if (!g) return;
  if (g.isSymbolicLink() || !g.isDirectory()) throw new Error(`${join(folder, '.git')} is not a normal Git folder (it is a link, or a file pointing somewhere else), so Git would write outside ${folder}. ${WORKED} choose an empty or new folder.`);
}
/** The folder is the top of its own Git repository (not a folder inside another one). */
async function isOwnRepo(folder: string): Promise<boolean> {
  if (!lookAt(join(folder, '.git'))) return false;
  checkDotGit(folder);
  const r = await git(folder, ['rev-parse', '--show-toplevel'], { allowFail: true });
  // Git for Windows refuses a repository on a drive it thinks belongs to someone else (often a USB drive formatted exFAT or FAT32)
  if (/dubious ownership/i.test(r.stderr)) throw new Error(`Git will not work in ${folder} because Windows does not record you as its owner (this happens on USB drives formatted exFAT or FAT32, and after Windows was installed again). ${WORKED} choose a folder on an NTFS drive, such as D:\\DayZ-Studio-Data.`);
  if (r.code !== 0) {
    if (findDamage(join(folder, '.git'))) return false;
    throw new Error(`Git could not check the history in ${folder} (${r.stderr.trim() || 'it stopped before answering'}). Nothing was changed. Try again.`);
  }
  const top = r.stdout.toString('utf8').trim();
  // compare real full names: a short 8.3 name, a subst drive or a junction must not make the same folder look like another one
  const real = (p: string) => { try { return realpathSync.native(p); } catch (e) { throw couldNotRead(p, e); } };
  return !!top && real(top).toLowerCase() === real(folder).toLowerCase();
}

/** Checks a folder the owner typed. Returns its full path, or throws an Error whose message is a plain sentence. */
export function checkFolderName(typed: unknown, projectRoot: string, platform: NodeJS.Platform = process.platform): string {
  const win = platform === 'win32';
  if (typeof typed !== 'string' || !typed.trim()) throw new Error('Type the folder Studio should use, for example D:\\DayZ-Studio-Data.');
  // Windows Explorer's "Copy as path" puts the path in double quotes
  const t = typed.trim().replace(/^"(.*)"$/s, '$1').trim();
  if (!(win ? win32.isAbsolute(t) : isAbsolute(t))) throw new Error(`"${t}" is not a full folder path. Start it with a drive letter, for example D:\\DayZ-Studio-Data.`);
  if (win && !/^[A-Za-z]:\\/.test(t.replace(/\//g, '\\'))) throw new Error('Use a folder on a drive of this PC, such as D:\\DayZ-Studio-Data (not a network path).');
  const full = win ? win32.resolve(t) : resolve(t);
  if (/[<>"|?*]/.test(win ? full.slice(2) : full)) throw new Error('A folder name cannot contain < > " | ? or *.');
  if (win) {
    // block 4 review R-13: a whole drive, and names Windows keeps for itself or cannot make, are refused here with a plain sentence
    if (/^[A-Za-z]:\\?$/.test(full)) throw new Error('Choose a folder on the drive, not the whole drive, such as D:\\DayZ-Studio-Data.');
    const bad = full.slice(3).split('\\').find((seg) => seg.includes(':') || /[. ]$/.test(seg) || /^(con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])\s*(\..*)?$/i.test(seg) || /[\x00-\x1f]/.test(seg));
    if (bad !== undefined) throw new Error(`Windows cannot use "${bad}" as a folder name. Choose another name, such as DayZ-Studio-Data.`);
  }
  // Studio never works in the game's own folders (D-026): no folder inside Steam's library is accepted
  if (full.split(/[\\/]/).some((s) => s.toLowerCase() === 'steamapps')) throw new Error('That folder is inside Steam\'s game folders. Choose a folder of your own: Studio never works in the live server\'s folders.');
  const root = win ? win32.resolve(projectRoot) : resolve(projectRoot);
  if (within(root, full, win)) throw new Error('That folder is inside the Studio program folder. Choose a folder outside it, such as D:\\DayZ-Studio-Data.');
  if (within(full, root, win)) throw new Error('The Studio program folder is inside that folder. Choose a folder of its own, such as D:\\DayZ-Studio-Data.');
  // block 4 re-check R-17: a folder on the way may be a link (junction) to somewhere else, such as Steam's folders: check where it really leads too
  if (platform === process.platform) {
    let at = full; const rest: string[] = [];
    while (!lookAt(at, true)) { const up = (win ? win32.dirname : dirname)(at); if (up === at) break; rest.unshift((win ? win32.basename : basename)(at)); at = up; }
    let real = at; try { real = realpathSync.native(at); } catch (e) { if (lookAt(at, true)) throw couldNotRead(at, e); }
    const realFull = (win ? win32.join : join)(real, ...rest);
    let realRoot = root; try { realRoot = realpathSync.native(root); } catch (e) { if (lookAt(root, true)) throw couldNotRead(root, e); }
    // also when only the program folder is reached through a link (block 4 re-check R-20)
    if (realFull.toLowerCase() !== full.toLowerCase() || realRoot.toLowerCase() !== root.toLowerCase()) {
      if (realFull.split(/[\\/]/).some((s) => s.toLowerCase() === 'steamapps')) throw new Error('That folder leads (through a link) into Steam\'s game folders. Choose a folder of your own: Studio never works in the live server\'s folders.');
      if (within(realRoot, realFull, win) || within(realFull, realRoot, win)) throw new Error('That folder leads (through a link) into or around the Studio program folder. Choose a folder of its own, such as D:\\DayZ-Studio-Data.');
    }
  }
  return full;
}

/** The data folder itself must be a real folder, never a link (shortcut or junction), also when it is opened again (Codex re-check X-7). */
function checkFolderItself(full: string): void {
  const st = lstatSync(resolve(full)); // resolve() drops a trailing slash, which would look through a link
  if (st.isSymbolicLink()) throw new Error(`${full} is a link (shortcut or junction) to another folder. ${WORKED} choose a normal folder, such as D:\\DayZ-Studio-Data.`);
  if (!st.isDirectory()) throw new Error(`${full} is a file, not a folder. ${WORKED} choose another name.`);
}

/** Where things stand for this project folder. `env` may name the data folder (STUDIO_DATA_FOLDER), which wins over the saved setting. */
export async function folderState(projectRoot: string, env: Record<string, string | undefined> = process.env): Promise<FolderState> {
  let saved: string | null;
  try { saved = env.STUDIO_DATA_FOLDER || readSettings(projectRoot); } catch (e) { return { state: 'needs-folder', suggested: suggestedFolder(), problem: plainError(e) }; }
  if (!saved) return { state: 'needs-folder', suggested: suggestedFolder() };
  const chosen = saved;
  const no = (problem: string): FolderState => ({ state: 'needs-folder', suggested: chosen, problem });
  try {
    if (!lookAt(chosen, true)) return no(`The data folder ${chosen} is not there any more (was the drive unplugged, or the folder moved?). Connect the drive, or choose the folder where it is now. A new folder starts without what you approved and did not copy yet: when you cannot find this one, ask ${HELPER}.`);
    checkFolderItself(chosen);
    const marker = readMarker(chosen);
    if (marker === 'blank' || marker === 'damaged') return no(`Studio's own note ${MARKER_FILE} in ${chosen} is damaged, so Studio cannot tell what the folder is. ${LEAVE_IT}`);
    if (marker === 'none') return no(`${chosen} is not set up as a Studio data folder (it has no ${MARKER_FILE} from Studio). If you worked in it before, leave it as it is, and ask ${HELPER}. If not, choose an empty or new folder.`);
    checkInsideFolders(chosen);
    checkDotGit(chosen);
    const dot = join(chosen, '.git');
    // only an unfinished history is read through for damage: a saved one is never judged by Studio's own reading of it, only by Git
    const broken = !lookAt(dot) || (marker === 'unverified' && findDamage(dot) !== null) || !(await isOwnRepo(chosen));
    if (broken) return no(marker === 'verified' ? cannotBeRead(chosen) : `Setting up ${chosen} did not finish. Choose the folder again so Studio can finish it.`);
    const has = await hasCommit(chosen);
    if (marker === 'unverified') {
      // a history someone else added cannot be saved over: say so here, where another folder can be chosen
      return has && !(await isStudioFirstCommit(chosen)) ? no(notOurs(chosen)) : { state: 'needs-files', dataFolder: chosen };
    }
    return has ? { state: 'ready', dataFolder: chosen } : no(`The history in ${chosen} is missing, although its starting point was saved before. ${LEAVE_IT}`);
  } catch (e) { return no(plainError(e)); }
}
const cannotBeRead = (folder: string) => `The history in ${folder} cannot be read, although its starting point was saved before. ${LEAVE_IT}`;

/**
 * "Make the folder": makes it (and server-copy\mpmissions, server-copy\mods), starts its history with the "-text" rule and the ignore list, and remembers it.
 * Studio sets up only a missing or empty folder, or carries on with one that holds its own marker file. Anything else is refused and left untouched.
 */
export async function makeDataFolder(projectRoot: string, typed: unknown, platform: NodeJS.Platform = process.platform): Promise<FolderState> {
  const full = checkFolderName(typed, projectRoot, platform);
  const make = async (...paths: string[]) => {
    try { for (const p of paths) await mkdir(p, { recursive: true }); } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') throw new Error(`Studio could not make ${full}: the drive ${platform === 'win32' ? full.slice(0, 2) : ''} is not there. Check the drive letter.`);
      if (code === 'EPERM' || code === 'EACCES') throw new Error(`Windows did not let Studio make ${full}. Choose a folder you can write to, such as D:\\DayZ-Studio-Data.`);
      throw new Error(`Studio could not make ${full} (${code}).`);
    }
  };
  if (!lookAt(full, true)) await make(full);
  checkFolderItself(full);
  // the marker is read once: a saved ("verified") folder is never written back to "unverified" (Codex X-1)
  const marker = readMarker(full);
  if (!isStudios(marker)) {
    const other = readdirSync(full).find((n) => !IGNORABLE.test(n) && !(marker === 'blank' && n === MARKER_FILE));
    if (other !== undefined) throw new Error(`${full} already has files in it (${join(full, other)}). ${WORKED} choose an empty or new folder, so Studio's history holds only your server files.`);
  } else { checkInsideFolders(full); checkDotGit(full); } // before anything is made
  if (!isStudios(marker)) await writeMarker(full, 'unverified'); // first of all, so a setup that stops at any later point can be carried on
  await make(join(full, 'server-copy', 'mpmissions'), join(full, 'server-copy', 'mods'));
  if (marker !== 'verified') await prepareHistory(full);
  else if (!lookAt(join(full, '.git')) || !(await isOwnRepo(full))) throw new Error(cannotBeRead(full));
  if (marker !== 'verified') await ensureGitFiles(full);
  const has = await hasCommit(full);
  if (marker === 'verified' && !has) throw new Error(`The history in ${full} is missing, although its starting point was saved before. ${LEAVE_IT}`);
  await writeSettings(projectRoot, full);
  return marker === 'verified' ? { state: 'ready', dataFolder: full } : { state: 'needs-files', dataFolder: full };
}
/** Git reads every stored file back and checks it against its name. "No" means do not call it saved; it is never by itself a reason to move anything. */
async function readBack(folder: string): Promise<{ sound: boolean; said: string }> {
  const r = await git(folder, ['fsck', '--full', '--no-reflogs', '--no-dangling', '--no-progress'], { allowFail: true });
  return { sound: r.code === 0, said: r.stderr.trim().split('\n')[0] ?? '' };
}
/**
 * For a folder Studio is still setting up: makes sure it has a history. One that was only half made, or damaged by a power cut, is moved aside (never deleted) and
 * started again; the copied server files are not touched. It is moved only when its own files show the damage (look.ts), never because a Git command failed.
 */
async function prepareHistory(folder: string): Promise<void> {
  checkDotGit(folder);
  await clearStaleLocks(folder);
  const dot = join(folder, '.git');
  if (lookAt(dot) && findDamage(dot) !== null) {
    let n = 1;
    while (lookAt(join(folder, `.git-unfinished-${n}`))) n++;
    try { await rename(dot, join(folder, `.git-unfinished-${n}`)); } catch (e) {
      throw new Error(`The history in ${folder} is damaged and Studio could not move it aside (${(e as NodeJS.ErrnoException).code ?? 'no reason given'}). Close anything that has the folder open and try again.`);
    }
  }
  if (!lookAt(dot)) {
    // the plain kind of history, whatever this PC's Git is set to prefer
    const r = await git(folder, ['-c', 'init.defaultObjectFormat=sha1', '-c', 'init.defaultRefFormat=files', 'init', '-q'], { allowFail: true });
    if (r.code !== 0) throw new Error(`Git could not start the history in ${folder}: ${r.stderr.trim() || 'no reason given'}. Is Git for Windows installed?`);
  }
  if (!(await isOwnRepo(folder))) throw new Error(`The history in ${folder} cannot be read. Try again. If it keeps happening, choose an empty or new folder.`);
}
async function isStudioFirstCommit(folder: string): Promise<boolean> {
  const oneLine = async (...a: string[]) => (await git(folder, a)).stdout.toString('utf8').trim();
  return (await oneLine('rev-list', '--count', 'HEAD')) === '1' && (await oneLine('log', '-1', '--format=%s', 'HEAD')).startsWith(STARTING_POINT);
}
const notOurs = (folder: string) => `${folder} holds a Git history that is not Studio's unfinished first save, so Studio will not change it. ${WORKED} choose an empty or new folder.`;

/**
 * Git's lock files left by a setup step that was stopped part way (a crash, the power, a virus scanner) would make every later try fail. In a folder Studio is
 * still setting up, nothing else is using its history (one setup step at a time), so they are removed. Never in a folder whose starting point is saved.
 */
async function clearStaleLocks(folder: string): Promise<void> {
  const dot = join(folder, '.git');
  if (!lookAt(dot)?.isDirectory()) return; // a link or a file is refused elsewhere: nothing is removed through it
  const branches: string[] = [];
  const locks = (dir: string) => {
    let entries; try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) { if (e.isDirectory()) locks(join(dir, e.name)); else if (e.name.endsWith('.lock')) branches.push(join(dir, e.name)); }
  };
  if (lookAt(join(dot, 'refs'))?.isDirectory()) locks(join(dot, 'refs', 'heads'));
  for (const f of [...['index.lock', 'HEAD.lock', 'config.lock', 'packed-refs.lock', 'studio-setup-index.lock'].map((n) => join(dot, n)), ...branches]) await rm(f, { force: true });
}
const GIT_FILES = [['.gitattributes', GITATTRIBUTES], ['.gitignore', GITIGNORE]] as const;
/** .gitattributes and .gitignore, only where there is none of that name: a file already there is never overwritten. */
async function ensureGitFiles(folder: string): Promise<void> {
  for (const [name, text] of GIT_FILES) {
    if (!lookAt(join(folder, name), true)) await writeOver(join(folder, name), text);
  }
}

export interface FoundFiles {
  missions: { name: string; files: number; hasTypes: boolean }[];
  mods: { name: string; files: number }[];
  other: string[];
  files: number;
  /** Files that are never part of the working copy (mod and game binaries, server runtime data): left out, not an error. */
  skipped: number;
  problems: string[];
  warnings: string[];
}
const BINARY = /\.(pbo|ebo|bikey|bisign|dll|exe|so|rpt|mdmp|adm|log|sqlite\d?(-journal|-wal|-shm)?|tmp|bak)$/i; // keep in step with GITIGNORE (a test checks it)
/** What may be at the top of the data folder. */
const AT_TOP = /^(\.git|\.git-unfinished-\d+|server-copy|desktop\.ini|thumbs\.db|(\.gitattributes|\.gitignore|studio-folder\.json)(\.studio-tmp)?)$/i;

/** "I've copied them" part 1: what is in server-copy\ now. Reads only the data folder. */
export function findFiles(dataFolder: string): FoundFiles { return scan(dataFolder).found; }
/** The list of files Studio will save (relative to server-copy, '/'-separated), and what the page shows. The two always come from this one walk (Codex X-5). */
function scan(dataFolder: string): { found: FoundFiles; paths: string[] } {
  const base = join(dataFolder, 'server-copy');
  const all: string[] = [];
  let skipped = 0;
  const unreadable: string[] = []; const gitThings: string[] = [];
  const walk = (dir: string, rel: string) => {
    let entries; try { entries = readdirSync(dir, { withFileTypes: true }); } catch { unreadable.push(rel || 'server-copy'); return; }
    for (const e of entries) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      // Git's own files inside the server files would make Git leave out or change them (Codex X-1, X-2): they are never saved, and the owner is asked to remove them
      if (/^\.git(attributes|ignore|modules)?$/i.test(e.name)) { gitThings.push(r); continue; }
      if (e.isSymbolicLink()) { skipped++; continue; } // a shortcut to somewhere else (perhaps the live server) is never followed
      if (e.isDirectory()) { if (/^storage_/i.test(e.name) || /^battleye$/i.test(e.name)) { skipped++; continue; } walk(join(dir, e.name), r); }
      else if (e.isFile()) { if (BINARY.test(e.name) || /^(thumbs\.db|desktop\.ini)$/i.test(e.name)) skipped++; else all.push(r); }
    }
  };
  walk(base, '');
  const count = (prefix: string) => all.filter((f) => f.toLowerCase().startsWith(prefix.toLowerCase())).length;
  const sub = (folder: string) => { try { return readdirSync(join(base, folder), { withFileTypes: true }).filter((e) => e.isDirectory() && !e.isSymbolicLink()).map((e) => e.name).sort(); } catch { return []; } };
  const missions = sub('mpmissions').map((name) => ({ name, files: count(`mpmissions/${name}/`), hasTypes: all.some((f) => f.toLowerCase() === `mpmissions/${name}/db/types.xml`.toLowerCase()) }));
  const mods = sub('mods').map((name) => ({ name, files: count(`mods/${name}/`) }));
  const other = [...new Set(all.filter((f) => !/^(mpmissions|mods)\//i.test(f)).map((f) => f.split('/')[0]!))].sort();
  const problems: string[] = []; const warnings: string[] = [];
  const rootLink = lookAt(base)?.isSymbolicLink() ?? false;
  if (rootLink) problems.push('server-copy is a link (shortcut or junction) to another folder. Studio only works in a real server-copy folder inside its data folder.');
  for (const u of unreadable) if (!(u === 'server-copy' && !lookAt(base, true))) problems.push(`Studio could not read the folder ${u.replace(/\//g, '\\')}. Check that it is not open or locked, then try again.`);
  for (const g of gitThings) problems.push(`${g.replace(/\//g, '\\')} is a Git file, not a server file. Remove it (it could make Git leave out or change your files), then try again.`);
  for (const n of readdirSync(dataFolder)) if (!AT_TOP.test(n)) problems.push(`${join(dataFolder, n)} is not inside server-copy, so it would not be saved. Move it into server-copy, or move it away.`);
  if (!all.length) problems.push('Nothing has been copied into server-copy yet.');
  else if (!missions.some((m) => m.hasTypes)) problems.push('No mission folder with db\\types.xml was found in server-copy\\mpmissions. Copy your mission folder (for example empty.deerisle) there.');
  // one map, and no copy of one: Export asks the same (api/one-map.ts)
  const map = mapsAtSetup(all.map((p) => `server-copy/${p}`), 'server-copy'); problems.push(...map.problems); warnings.push(...map.warnings);
  if (all.length && !mods.some((m) => m.files)) warnings.push(`No mod config folder was found in server-copy\\mods. Traders need the Expansion folders (Market, traders, traderzones, settings). If you want them, ask ${HELPER}, to add them.`);
  if (other.length) warnings.push(`These are not in mpmissions or mods and are saved as they are: ${other.join(', ')}.`);
  return { found: { missions, mods, other, files: all.length, skipped, problems, warnings }, paths: rootLink ? [] : all };
}

/** "I've copied them" part 2: when nothing is wrong, saves what is there as the starting point (the folder's first commit). */
export async function saveStartingPoint(dataFolder: string): Promise<{ found: FoundFiles; saved: boolean; commit: string | null }> {
  checkFolderItself(dataFolder);
  const marker = readMarker(dataFolder);
  if (!isStudios(marker)) throw new Error(`${dataFolder} is not set up as a Studio data folder. Nothing was changed.`);
  if (marker === 'verified') throw new Error('This data folder already has its starting point. Nothing was changed.');
  checkInsideFolders(dataFolder);
  await prepareHistory(dataFolder);
  const { found, paths } = scan(dataFolder);
  // these two files keep Git from changing line endings or leaving files out, so they must be exactly Studio's (re-check R-3)
  for (const [name, text] of GIT_FILES) {
    const full = join(dataFolder, name);
    if (lookAt(full, true) && readWhole(full).toString('utf8') !== text) found.problems.push(`${full} has been changed, or is not Studio's. Delete it (Studio writes it again), then try again.`);
  }
  if (found.problems.length) return { found, saved: false, commit: null };
  await ensureGitFiles(dataFolder);
  // Codex X-1, X-2, X-5: the starting point must hold exactly the files the page listed, byte for byte, and nothing else. Studio works out each file's Git id
  // from its bytes itself, stages exactly that list (whatever ignore rules say), and checks what Git staged and then committed against it.
  const want = new Map<string, string>();
  for (const p of paths) want.set(`server-copy/${p}`, gitBlobOid(readFileSync(join(dataFolder, 'server-copy', ...p.split('/')))));
  for (const f of ['.gitattributes', '.gitignore']) want.set(f, gitBlobOid(readFileSync(join(dataFolder, f))));
  const differ = (listed: string, entry: RegExp): string[] => {
    const got = new Map<string, string>(); const out: string[] = [];
    for (const line of listed.split('\0').filter(Boolean)) {
      const m = entry.exec(line);
      if (!m) { out.push(`Git holds an entry Studio did not expect (${line.slice(line.indexOf('\t') + 1)})`); continue; }
      got.set(m[3]!, m[2]!);
      if (m[1] !== '100644' && m[1] !== '100755') out.push(`${m[3]} is not stored as a plain file`);
    }
    for (const [p, oid] of want) { const g = got.get(p); if (g === undefined) out.push(`${p} is missing from what Git stored`); else if (g !== oid) out.push(`${p} was stored with different bytes from your copy`); }
    for (const p of got.keys()) if (!want.has(p)) out.push(`${p} was stored although Studio did not list it`);
    return out;
  };
  const refuse = (what: string[]) => new Error(`The starting point was NOT saved: ${what.slice(0, 5).join('; ')}${what.length > 5 ? ` (and ${what.length - 5} more)` : ''}. Your copied files are unchanged. Check the files named, then press I've copied them again.`);
  const oneLine = async (...a: string[]) => (await git(dataFolder, a)).stdout.toString('utf8').trim();
  const isOurFirstCommit = () => isStudioFirstCommit(dataFolder);
  // the first commit only: the branch goes back to having none. The marker still says "unverified", so a failure here cannot make the folder look ready.
  const takeBack = () => git(dataFolder, ['update-ref', '-d', 'HEAD']);
  // an earlier save that stopped before its checks finished left a commit nobody was told was saved: make it again
  if (await hasCommit(dataFolder)) {
    if (!(await isOurFirstCommit())) throw new Error(notOurs(dataFolder));
    await takeBack();
  }
  // a private index, so nothing anyone staged is touched unless the save succeeds
  const index = join(dataFolder, '.git', 'studio-setup-index');
  await rm(index, { force: true });
  try {
    for (const part of chunks([...want.keys()], 50)) {
      const add = await git(dataFolder, ['add', '-f', '--', ...lit(part)], { allowFail: true, index });
      if (add.code !== 0) throw new Error(`Git could not add the files: ${add.stderr.trim() || 'no reason given'}. Nothing was saved.`);
    }
    const stagedWrong = differ((await git(dataFolder, ['ls-files', '-s', '-z'], { index })).stdout.toString('utf8'), /^(\d+) ([0-9a-f]{40,64}) 0\t(.*)$/s);
    if (stagedWrong.length) throw refuse(stagedWrong);
    const n = paths.length;
    const c = await git(dataFolder, ['commit', '-q', '--no-verify', '-m', `${STARTING_POINT} ${n} server file${n === 1 ? '' : 's'} copied in by hand`], { allowFail: true, index });
    if (c.code !== 0) throw new Error(`Git could not save the starting point: ${c.stderr.trim() || 'no reason given'}. Nothing was saved.`);
    const committedWrong = differ((await git(dataFolder, ['ls-tree', '-r', '-z', '--full-tree', 'HEAD'])).stdout.toString('utf8'), /^(\d+) blob ([0-9a-f]{40,64})\t(.*)$/s);
    if (!(await isOurFirstCommit())) committedWrong.push(`Git did not record Studio's own first commit (it holds "${(await oneLine('log', '-1', '--format=%s', 'HEAD')).slice(0, 60)}")`);
    if (committedWrong.length) { await takeBack(); throw refuse(committedWrong); }
    // Git keeps a stored file it already has without looking inside it: read the whole history back before calling it saved (re-check R-1)
    const back = await readBack(dataFolder);
    if (!back.sound) { await takeBack(); throw new Error(`The starting point was NOT saved: Git could not read back what it stored${back.said ? ` (${back.said})` : ''}. Your copied files are unchanged. Press I've copied them again. If it keeps happening, ask ${HELPER}.`); }
    await git(dataFolder, ['read-tree', 'HEAD']); // the folder's own index now matches the starting point
    const commit = await oneLine('rev-parse', 'HEAD');
    await writeMarker(dataFolder, 'verified'); // last of all: only now may the folder be opened
    return { found, saved: true, commit };
  } finally {
    await rm(index, { force: true }).catch(() => {});
  }
}
