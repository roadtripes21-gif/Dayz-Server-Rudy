// npm run setup: makes a fresh copy of this project ready to test (owner, 24 Dec 2026). Plain Node, so it runs before anything is installed, and the same in Windows PowerShell.
//   npm run setup                          the private files are looked for next to this folder, in Dayz-Server-Fixtures
//   npm run setup "<folder>"                or in the folder you name
// 1. Looks at everything first: a private file that is already there and different stops it before anything is changed. It never overwrites or deletes one of them.
//    (npm ci, in step 3, does put node_modules/ back as new.)
// 2. Hides the private files from Git (.git/info/exclude), because this repository is public. They cannot go in .gitignore: Studio itself saves server-copy/ in Git, in its own data folder.
// 3. npm ci, then the copy, then the browser for the screen tests if it is missing.
// 4. Asks Git whether it can see any of them, and only then says READY.
// GitHub does not use this: there the private files must come last (docs/records/public-repo-ci.md).
import { spawnSync } from 'node:child_process';
import { appendFileSync, constants, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '');
const REPO = 'https://github.com/roadtripes21-gif/Dayz-Server-Fixtures.git';
/** A folder of the private repository, and where its files go in the project. */
const PLACES = [['server-copy', 'server-copy'], ['reference', 'reference'], ['golden-inputs/server-copy', 'packages/core/test/golden/inputs/server-copy']];
/** What Git must not see. The golden inputs are in .gitignore already. Without a last slash, so that a link with this name is hidden too. */
const HIDE = ['/server-copy', '/reference'];
const NOTHING = 'Nothing was changed.';

const stop = (text) => { console.error(`\nNOT READY. ${text}\n`); process.exit(1); };
// Windows can refuse a file for a moment (antivirus, or a program that has it open): then its own words, with the file in them, and never a page of code
process.on('uncaughtException', (e) => stop(`${e.message}\nClose the programs that may be using the project, then run this again. It carries on from where it stopped.`));
const kind = (p) => { let s; try { s = lstatSync(p); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null; throw e; } return s.isSymbolicLink() ? 'link' : s.isDirectory() ? 'folder' : s.isFile() ? 'file' : 'other'; };
const list = (names) => `${names.slice(0, 5).map((n) => `\n  ${n}`).join('')}${names.length > 5 ? `\n  and ${names.length - 5} more` : ''}`;
function git(...args) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.error) stop(`Git could not be started (${r.error.code}). Install Git, open a new window, then run this again. ${NOTHING}`);
  return r;
}
/** Every file under a folder, as a path with forward slashes. A link is never followed: `link` says what it is. */
function filesIn(dir, link, at = '') {
  return readdirSync(join(dir, at), { withFileTypes: true }).flatMap((e) => {
    const p = at ? `${at}/${e.name}` : e.name;
    if (e.isDirectory()) return filesIn(dir, link, p);
    return e.isFile() ? [p] : link(p);
  });
}

// ---- 1. look first
const args = process.argv.slice(2);
if (args.length > 1 || args[0]?.startsWith('-')) stop(`Use "npm run setup", or npm run setup "<folder with the private files>". ${NOTHING}`);
const top = git('rev-parse', '--show-toplevel');
if (top.status !== 0) stop(`This is not a Git copy that Git can use, so the private files could not be hidden:\n  ${root}\nGit says: ${top.stderr.trim()}\nIf the folder is no Git copy at all, get the project with "git clone". ${NOTHING}`);
if (realpathSync.native(top.stdout.trim()) !== realpathSync.native(root)) stop(`${root} is not a Git copy of the project by itself, so the private files could not be hidden. Get the project with "git clone". ${NOTHING}`);

/** The project's own folder, also from a second working folder of the same copy: that one may lie inside it, and the private files must not. */
const main = dirname(resolve(root, git('rev-parse', '--git-common-dir').stdout.trim()));
// Windows PowerShell 5.1 makes "D:\that folder\" end in a quotation mark, which no Windows path can hold
const from = args.length ? resolve(process.env.INIT_CWD ?? process.cwd(), args[0].replace(/"$/, '')) : join(dirname(main), 'Dayz-Server-Fixtures');
if (!existsSync(from)) stop(`The private test files were not found. Looked for this folder:\n  ${from}\nGet them with\n  git clone ${REPO} "${from}"\nor name the folder: npm run setup "<folder>". ${NOTHING}`);
const real = realpathSync.native;
const inside = (dir, p) => { const way = relative(dir, p); return !/^\.\.([\\/]|$)/.test(way) && !isAbsolute(way); };
/** Every working folder of this copy: the main one, and those made with "git worktree". */
const folders = [root, main, ...git('worktree', 'list', '--porcelain').stdout.split(/\r?\n/).filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9))].filter((d) => existsSync(d));
if (folders.some((d) => inside(resolve(d), from) || inside(real(d), real(from)))) stop(`The folder with the private files lies inside the project, where Git can see it:\n  ${from}\nThis repository is public. Move that folder out of the project, then run this again. ${NOTHING}`);
// a download that was cut short: only a clone can tell, by its own last commit. A plain folder is taken as it is
const other = git('--no-optional-locks', '-c', 'core.fileMode=false', '-C', from, 'diff', '--name-only', '-z', 'HEAD', '--', ...PLACES.map(([name]) => name));
if (other.status !== 0 && existsSync(join(from, '.git'))) stop(`Git cannot read the folder with the private files, so nothing can tell whether they are whole:\n  ${from}\nGit says: ${other.stderr.trim()}\n${NOTHING}`);
if (other.status === 0 && other.stdout) stop(`The private test files are not whole. Missing or changed in ${from}:${list(other.stdout.split('\0').filter(Boolean))}\nIf you did not change them yourself, give that folder another name, and get them again with\n  git clone ${REPO} "${from}"\nIf you did, commit them there first. ${NOTHING}`);
const files = PLACES.flatMap(([name, to]) => {
  const dir = join(from, ...name.split('/')); const found = existsSync(dir) ? filesIn(dir, (p) => stop(`${join(dir, p)} is a link, not a file, so the private files cannot be used. ${NOTHING}`)) : [];
  if (!found.length) stop(`The private test files are not whole: there is nothing in\n  ${dir}\nGet them again with "git pull" in ${from}, or clone them again from ${REPO}. ${NOTHING}`);
  return found.map((f) => ({ source: join(dir, ...f.split('/')), rel: `${to}/${f}`, target: join(root, ...to.split('/'), ...f.split('/')) }));
});

const tracked = git('ls-files', '-z', '--', ...PLACES.map(([, to]) => `:(top)${to}`)).stdout.split('\0').filter(Boolean);
if (tracked.length) stop(`Git already keeps ${tracked.length} file(s) in these folders, so hiding them would not help:${list(tracked)}\nIf Studio works in this folder, that is as it should be: leave it alone, and use a fresh copy of the project for the tests. If not, ask for help before you commit or push anything, because this repository is public. ${NOTHING}`);

/** The part of the way to a file that is not a plain folder, if there is one. */
const blocked = (target) => { const parts = []; for (let d = dirname(target); d.length > root.length; d = dirname(d)) parts.unshift(d); return parts.map((p) => [p, kind(p)]).find(([, k]) => k !== null && k !== 'folder'); };
const missing = []; const different = new Set(); const links = new Set();
for (const f of files) {
  if (existsSync(f.target) && kind(f.target) !== 'folder') { if (!readFileSync(f.target).equals(readFileSync(f.source))) different.add(f.target); continue; }
  const way = blocked(f.target); // the file is not there
  if (way?.[1] === 'link') links.add(way[0]); else if (way) different.add(way[0]); else if (kind(f.target) !== null) different.add(f.target); else missing.push(f);
}
if (different.size) stop(`${different.size} of the private test files ${different.size === 1 ? 'is' : 'are'} already there, but not the same:${list([...different])}\nIf you did not change ${different.size === 1 ? 'it' : 'them'} yourself, move ${different.size === 1 ? 'it' : 'them'} away and run this again. If you or Studio did, test in a fresh copy of the project instead. ${NOTHING}`);
if (links.size) stop(`This is a link to another place, and files are missing there. Studio's set-up never writes through a link:${list([...links])}\nRemove the link and run this again. ${NOTHING}`);

// ---- 2. hide them, before there is anything to see
const exclude = resolve(root, git('rev-parse', '--git-path', 'info/exclude').stdout.trim());
const lines = existsSync(exclude) ? readFileSync(exclude, 'utf8') : '';
const add = HIDE.filter((h) => !lines.split(/\r?\n/).includes(h));
if (add.length) {
  mkdirSync(dirname(exclude), { recursive: true });
  appendFileSync(exclude, `${lines && !lines.endsWith('\n') ? '\n' : ''}# Private test files, never in this public repository (npm run setup)\n${add.join('\n')}\n`);
}

// ---- 3. install and copy
console.log('Installing the packages (npm ci)...');
const npm = process.env.npm_execpath; // the npm that runs this script; without it, npm from the PATH (on Windows that is a .cmd file, which needs a shell)
const ci = npm ? spawnSync(process.execPath, [npm, 'ci'], { cwd: root, stdio: 'inherit' }) : spawnSync('npm ci', { cwd: root, stdio: 'inherit', shell: true });
if (ci.status !== 0) stop('The packages could not be installed: "npm ci" failed, and its own message is above. Close Studio, and any editor or other window that uses this folder, then run this again. No private files were copied.');

console.log(`Copying the private test files from ${from}...`);
for (const f of missing) {
  mkdirSync(dirname(f.target), { recursive: true });
  copyFileSync(f.source, f.target, constants.COPYFILE_EXCL); // never over a file that is there
}
const wrong = files.filter((f) => !readFileSync(f.target).equals(readFileSync(f.source)));
if (wrong.length) stop(`Not the same after copying:${list(wrong.map((f) => f.target))}\nDelete ${wrong.length === 1 ? 'it' : 'them'} and run this again.`);
const known = new Set(files.map((f) => f.rel));
const extra = PLACES.flatMap(([, to]) => filesIn(join(root, ...to.split('/')), (p) => [p]).map((f) => `${to}/${f}`)).filter((f) => !known.has(f));

// ---- 4. can Git see them?
const seen = git('status', '--porcelain', '-z', '--untracked-files=all', '--', ...PLACES.map(([, to]) => `:(top)${to}`));
if (seen.status !== 0 || seen.stdout) stop(`Git can still see private files, so do not commit anything:${list(seen.stdout.split('\0').filter(Boolean))}\n${seen.stderr}Ask for help with this.`);
console.log(`${files.length} private test files: ${missing.length ? `${missing.length} copied${missing.length < files.length ? `, ${files.length - missing.length} already there` : ''}` : 'all already there'}. Git does not see them.`);
if (extra.length) console.log(`${extra.length} more ${extra.length === 1 ? 'file is' : 'files are'} in these folders and not among the private test files. ${extra.length === 1 ? 'It was' : 'They were'} left alone:${list(extra)}`);

const require = createRequire(join(root, 'package.json'));
const starts = async () => { try { await (await require('playwright').chromium.launch()).close(); return null; } catch (e) { return e instanceof Error ? e.message.split('\n')[0] : String(e); } };
if (await starts()) {
  console.log('Installing the browser for the screen tests...');
  spawnSync(process.execPath, [join(dirname(require.resolve('playwright/package.json')), 'cli.js'), 'install', 'chromium'], { cwd: root, stdio: 'inherit' });
  const why = await starts();
  if (why) stop(`The browser for the screen tests (npm run clickthrough) does not start: ${why}\nEverything else is ready, so "npx vitest run" works.`);
}
console.log('\nREADY. Next: "npx vitest run" for the tests, "npm run clickthrough" for the screens, "npm start" for Studio.');
