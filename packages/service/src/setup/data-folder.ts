// Block 4 step D1 (owner-approved, 21 Dec 2026, mock-up 9): the Studio data folder. Studio keeps its working copy (server-copy/) and its history (Git) in a folder of
// the owner's choosing, D:\DayZ-Studio-Data by default, outside the project folder. The first start shows a one-time page: Studio makes the folder, starts its
// history with a "-text" rule (Git never changes line endings), and the owner copies the server files in BY HAND. "I've copied them" makes Studio look at what is
// there, list it, and save it as the starting point (the first commit). Studio never reads or writes the live server (D-026): it only ever looks inside this folder.
import { existsSync, readFileSync, readdirSync, lstatSync, realpathSync } from 'node:fs';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, win32 } from 'node:path';
import { git } from '../batch/git';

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
  '# Windows and editors', 'Thumbs.db', 'desktop.ini', '*.tmp', '*.bak', '',
].join('\n');

export type FolderState =
  | { state: 'needs-folder'; suggested: string; problem?: string }
  | { state: 'needs-files'; dataFolder: string }
  | { state: 'ready'; dataFolder: string };

/** D:\DayZ-Studio-Data on Windows (owner, 21 Dec 2026); in the home folder elsewhere (only tests and development run there). */
export function suggestedFolder(platform: NodeJS.Platform = process.platform): string {
  return platform === 'win32' ? 'D:\\DayZ-Studio-Data' : join(homedir(), 'DayZ-Studio-Data');
}

export function readSettings(projectRoot: string): string | null {
  try {
    const v = (JSON.parse(readFileSync(join(projectRoot, SETTINGS_FILE), 'utf8')) as { dataFolder?: unknown }).dataFolder;
    return typeof v === 'string' && v ? v : null;
  } catch { return null; }
}
async function writeSettings(projectRoot: string, dataFolder: string): Promise<void> {
  const full = join(projectRoot, SETTINGS_FILE);
  const tmp = `${full}.studio-tmp`;
  await rm(tmp, { force: true }); // only Studio's own temp name next to its own settings file
  const fh = await open(tmp, 'wx');
  try { await fh.writeFile(`${JSON.stringify({ dataFolder }, null, 2)}\n`); } finally { await fh.close(); }
  // Windows: a virus scanner may hold the new file for a moment; try the rename a few times before giving up
  for (let i = 0; ; i++) {
    try { await rename(tmp, full); return; } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (i >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(code ?? '')) throw new Error(`Studio could not save its setting ${SETTINGS_FILE} in the program folder (${code ?? 'no reason given'}). Close anything that has it open and try again.`);
      await new Promise((r) => setTimeout(r, 100 * (i + 1)));
    }
  }
}

const lower = (p: string, win: boolean) => (win ? p.toLowerCase() : p);
/** True when `inner` is `outer` or inside it (Windows paths ignore case). */
function within(outer: string, inner: string, win: boolean): boolean {
  const rel = (win ? win32.relative : relative)(lower(outer, win), lower(inner, win));
  return rel === '' || (!rel.startsWith('..') && !(win ? win32.isAbsolute : isAbsolute)(rel));
}
async function hasCommit(folder: string): Promise<boolean> {
  return (await git(folder, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], { allowFail: true })).code === 0;
}
/** The folder is the top of its own Git repository (not a folder inside another one). */
async function isOwnRepo(folder: string): Promise<boolean> {
  if (!existsSync(join(folder, '.git'))) return false;
  const r = await git(folder, ['rev-parse', '--show-toplevel'], { allowFail: true });
  // Git for Windows refuses a repository on a drive it thinks belongs to someone else (often a USB drive formatted exFAT or FAT32)
  if (/dubious ownership/i.test(r.stderr)) throw new Error(`Git will not work in ${folder} because Windows does not record you as its owner (this happens on USB drives formatted exFAT or FAT32). Choose a folder on an NTFS drive, such as D:\\DayZ-Studio-Data.`);
  const top = r.stdout.toString('utf8').trim();
  // compare real full names: a short 8.3 name, a subst drive or a junction must not make the same folder look like another one
  const real = (p: string) => { try { return realpathSync.native(p); } catch { return resolve(p); } };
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
    while (!existsSync(at)) { const up = (win ? win32.dirname : dirname)(at); if (up === at) break; rest.unshift((win ? win32.basename : basename)(at)); at = up; }
    let real = at; try { real = realpathSync.native(at); } catch { /* not readable: the checks above stand */ }
    const realFull = (win ? win32.join : join)(real, ...rest);
    let realRoot = root; try { realRoot = realpathSync.native(root); } catch { /* keep the typed one */ }
    // also when only the program folder is reached through a link (block 4 re-check R-20)
    if (realFull.toLowerCase() !== full.toLowerCase() || realRoot.toLowerCase() !== root.toLowerCase()) {
      if (realFull.split(/[\\/]/).some((s) => s.toLowerCase() === 'steamapps')) throw new Error('That folder leads (through a link) into Steam\'s game folders. Choose a folder of your own: Studio never works in the live server\'s folders.');
      if (within(realRoot, realFull, win) || within(realFull, realRoot, win)) throw new Error('That folder leads (through a link) into or around the Studio program folder. Choose a folder of its own, such as D:\\DayZ-Studio-Data.');
    }
  }
  return full;
}

/** Where things stand for this project folder. `env` may name the data folder (STUDIO_DATA_FOLDER), which wins over the saved setting. */
export async function folderState(projectRoot: string, env: Record<string, string | undefined> = process.env): Promise<FolderState> {
  const chosen = env.STUDIO_DATA_FOLDER || readSettings(projectRoot);
  if (!chosen) return { state: 'needs-folder', suggested: suggestedFolder() };
  if (!existsSync(chosen)) return { state: 'needs-folder', suggested: chosen, problem: `The data folder ${chosen} is not there any more (was the drive unplugged, or the folder moved?). Choose it again, or make a new one.` };
  let own: boolean;
  try { own = await isOwnRepo(chosen); } catch (e) { return { state: 'needs-folder', suggested: chosen, problem: (e as Error).message }; }
  if (!own) return { state: 'needs-folder', suggested: chosen, problem: `${chosen} has no Studio history in it. Choose the folder again so Studio can set it up.` };
  return (await hasCommit(chosen)) ? { state: 'ready', dataFolder: chosen } : { state: 'needs-files', dataFolder: chosen };
}

/**
 * "Make the folder": makes it (and server-copy\mpmissions, server-copy\mods), starts its history with the "-text" rule and the ignore list, and remembers it.
 * A folder that is already a Studio data folder is taken as it is. A folder with other things in it is refused: Studio never mixes its history into other files.
 */
export async function makeDataFolder(projectRoot: string, typed: unknown, platform: NodeJS.Platform = process.platform): Promise<FolderState> {
  const full = checkFolderName(typed, projectRoot, platform);
  if (existsSync(full)) {
    const st = lstatSync(full);
    if (st.isSymbolicLink()) throw new Error(`${full} is a link (shortcut or junction) to another folder. Choose a normal folder, such as D:\\DayZ-Studio-Data.`);
    if (!st.isDirectory()) throw new Error(`${full} is a file, not a folder. Choose another name.`);
    const own = await isOwnRepo(full);
    if (own && (await hasCommit(full)) && !existsSync(join(full, 'server-copy'))) throw new Error(`${full} already holds another Git history, not a Studio data folder. Choose an empty or new folder.`);
    if (!own && readdirSync(full).length) throw new Error(`${full} already has files in it. Choose an empty or new folder, so Studio's history holds only your server files.`);
    if (own) {
      const attrs = existsSync(join(full, '.gitattributes')) ? readFileSync(join(full, '.gitattributes'), 'utf8') : null;
      if (attrs !== null && !/^\*\s+-text\s*$/m.test(attrs)) throw new Error(`${full} has a .gitattributes file without the "* -text" rule, so Git could change line endings in your server files. Choose an empty or new folder.`);
    }
  }
  try {
    await mkdir(join(full, 'server-copy', 'mpmissions'), { recursive: true });
    await mkdir(join(full, 'server-copy', 'mods'), { recursive: true });
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') throw new Error(`Studio could not make ${full}: the drive ${platform === 'win32' ? full.slice(0, 2) : ''} is not there. Check the drive letter.`);
    if (code === 'EPERM' || code === 'EACCES') throw new Error(`Windows did not let Studio make ${full}. Choose a folder you can write to, such as D:\\DayZ-Studio-Data.`);
    throw new Error(`Studio could not make ${full} (${code ?? 'no reason given'}).`);
  }
  if (!existsSync(join(full, '.git'))) {
    const r = await git(full, ['init', '-q'], { allowFail: true });
    if (r.code !== 0) throw new Error(`Git could not start the history in ${full}: ${r.stderr.trim() || 'no reason given'}. Is Git for Windows installed?`);
  }
  await writeNew(join(full, '.gitattributes'), GITATTRIBUTES);
  await writeNew(join(full, '.gitignore'), GITIGNORE);
  await writeSettings(projectRoot, full);
  return (await hasCommit(full)) ? { state: 'ready', dataFolder: full } : { state: 'needs-files', dataFolder: full };
}
/** Writes a small file only if there is none of that name: a file already there is never overwritten. */
async function writeNew(full: string, text: string): Promise<void> {
  if (existsSync(full)) return;
  const fh = await open(full, 'wx');
  try { await fh.writeFile(text); } finally { await fh.close(); }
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
const BINARY = /\.(pbo|ebo|bikey|bisign|dll|exe|so|rpt|mdmp|adm|log|sqlite\d?|tmp|bak)$/i;

/** "I've copied them" part 1: what is in server-copy\ now. Reads only the data folder. */
export function findFiles(dataFolder: string): FoundFiles {
  const base = join(dataFolder, 'server-copy');
  const all: string[] = [];
  let skipped = 0;
  const walk = (dir: string, rel: string) => {
    let entries; try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const r = rel ? `${rel}/${e.name}` : e.name;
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
  if (!all.length) problems.push('Nothing has been copied into server-copy yet.');
  else if (!missions.some((m) => m.hasTypes)) problems.push('No mission folder with db\\types.xml was found in server-copy\\mpmissions. Copy your mission folder (for example empty.deerisle) there.');
  if (missions.filter((m) => m.hasTypes).length > 1) warnings.push(`There are ${missions.filter((m) => m.hasTypes).length} mission folders. Studio works best with the one your server uses; you can remove the others before saving.`);
  for (const m of missions.filter((x) => !x.hasTypes)) warnings.push(`The mission folder ${m.name} has no db\\types.xml.`);
  if (all.length && !mods.some((m) => m.files)) warnings.push('No mod config folder was found in server-copy\\mods. Traders need the Expansion folders (Market, traders, traderzones, settings); you can copy them in later.');
  if (other.length) warnings.push(`These are not in mpmissions or mods and are saved as they are: ${other.join(', ')}.`);
  return { missions, mods, other, files: all.length, skipped, problems, warnings };
}

/** "I've copied them" part 2: when nothing is wrong, saves what is there as the starting point (the folder's first commit). Never a second time. */
export async function saveStartingPoint(dataFolder: string): Promise<{ found: FoundFiles; saved: boolean; commit: string | null }> {
  const found = findFiles(dataFolder);
  if (found.problems.length) return { found, saved: false, commit: null };
  if (await hasCommit(dataFolder)) throw new Error('This data folder already has its starting point. Nothing was changed.');
  const add = await git(dataFolder, ['add', '-A', '--', 'server-copy', '.gitattributes', '.gitignore'], { allowFail: true });
  if (add.code !== 0) throw new Error(`Git could not add the files: ${add.stderr.trim() || 'no reason given'}`);
  const staged = (await git(dataFolder, ['diff', '--cached', '--name-only', '-z'])).stdout.toString('utf8').split('\0').filter((f: string) => f.startsWith('server-copy/'));
  if (!staged.length) throw new Error('Git found no server files to save. Check that the files are inside server-copy and are not only mod binaries.');
  const c = await git(dataFolder, ['commit', '-q', '--no-verify', '-m', `Studio starting point: ${staged.length} server file${staged.length === 1 ? '' : 's'} copied in by hand`], { allowFail: true });
  if (c.code !== 0) throw new Error(`Git could not save the starting point: ${c.stderr.trim() || 'no reason given'}`);
  return { found, saved: true, commit: (await git(dataFolder, ['rev-parse', 'HEAD'])).stdout.toString('utf8').trim() };
}

