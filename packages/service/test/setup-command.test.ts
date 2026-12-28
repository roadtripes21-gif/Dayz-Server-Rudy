// The set-up command, npm run setup (owner, 24 Dec 2026): it installs the packages, copies the private test files in and hides them from Git, because this repository is public.
// Every test runs the real scripts/setup.mjs in a throw-away project with SYNTHETIC private files. npm and Playwright are stand-ins, so nothing is downloaded.
import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isolatedGitEnv } from './helpers';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const dirs: string[] = [];
afterEach(async () => { for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }); // not rmSync, which gives up at once on Windows while a folder is in use (F-285)

const TYPES = 'server-copy/mpmissions/empty.deerisle/db/types.xml';
const GOLDEN = 'packages/core/test/golden/inputs/';
/** Private file -> where it goes in the project. Bytes that a text copy would change: a byte order mark, CRLF, no last newline, bytes that are not text. */
const FILES: [from: string, to: string, data: Buffer][] = [
  [TYPES, TYPES, Buffer.from('\uFEFF<types>\r\n</types>')],
  ['server-copy/mods/Names with spaces/é.json', 'server-copy/mods/Names with spaces/é.json', Buffer.from([0, 1, 254, 255, 13, 10])],
  ['server-copy/desktop.ini', 'server-copy/desktop.ini', Buffer.from('also when Git ignores it by name')],
  ['reference/expansion-deerisle/a.json', 'reference/expansion-deerisle/a.json', Buffer.from('{}\n')],
  ['golden-inputs/server-copy/db/types.xml', `${GOLDEN}server-copy/db/types.xml`, Buffer.from('<types/>')],
];

/** The environment for the script, with the stand-in as the npm that runs it. Windows takes "npm_execpath" and "NPM_EXECPATH" for one name, and Vitest there hands the tests every name in capitals too.
 *  Of the two, a started program gets the one in capitals: the real npm, there when the tests are started with npm or npx. So any real one is taken out first. */
const withNpm = (env: NodeJS.ProcessEnv, npm: string): NodeJS.ProcessEnv => ({ ...Object.fromEntries(Object.entries(env).filter(([k]) => k.toLowerCase() !== 'npm_execpath')), npm_execpath: npm });

interface Rig { project: string; fixtures: string; /** Puts them in one more folder. */ privateFiles: (dir: string) => void; log: () => string[]; git: (...a: string[]) => string; run: (args?: string[], env?: Record<string, string>) => { code: number | null; out: string }; seen: () => Record<string, string> }
/** `browser`: what the stand-in for Playwright does. 'missing' = it starts only after "playwright install". */
function rig(o: { browser?: 'there' | 'missing' | 'broken'; npm?: 'fails'; fixtures?: string } = {}): Rig {
  const base = mkdtempSync(join(tmpdir(), 'studio-setup-')); dirs.push(base);
  const project = join(base, "Ed's project"), fixtures = join(base, o.fixtures ?? 'Dayz-Server-Fixtures'), log = join(base, 'log.txt'), npm = join(base, 'npm-stand-in.cjs');
  const put = (p: string, d: Buffer | string) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, d); };
  const privateFiles = (dir: string) => { for (const [from, , data] of FILES) put(join(dir, from), data); };
  privateFiles(fixtures);
  put(join(project, 'package.json'), '{ "name": "x", "private": true }'); put(join(project, GOLDEN, 'README.md'), 'public, and in Git, as in the real project'); copyFileSync(join(root, '.gitignore'), join(project, '.gitignore'));
  mkdirSync(join(project, 'scripts')); copyFileSync(join(root, 'scripts', 'setup.mjs'), join(project, 'scripts', 'setup.mjs'));
  put(npm, `const fs = require('fs'), path = require('path'); fs.appendFileSync(${JSON.stringify(log)}, 'npm ' + process.argv.slice(2).join(' ') + (fs.existsSync('server-copy') ? ' (private files already there)' : '') + '\\n');
    if (process.env.CHANGE_THIS) fs.writeFileSync(process.env.CHANGE_THIS, 'changed meanwhile');
    ${o.npm === 'fails' ? 'process.exit(7);' : ''}
    const dir = path.join('node_modules', 'playwright'); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), '{ "name": "playwright", "version": "0.0.0", "main": "index.js" }');
    fs.writeFileSync(path.join(dir, 'index.js'), ${JSON.stringify(`const fs = require('fs'); exports.chromium = { launch: async () => { if (!fs.existsSync(__dirname + '/browser')) throw new Error("Executable doesn't exist at x"); return { close: async () => {} }; } };`)});
    fs.writeFileSync(path.join(dir, 'cli.js'), ${JSON.stringify(`require('fs').appendFileSync(${JSON.stringify(log)}, 'playwright ' + process.argv.slice(2).join(' ') + '\\n'); ${o.browser === 'broken' ? '' : "require('fs').writeFileSync(__dirname + '/browser', '');"}`)});
    ${o.browser === 'missing' || o.browser === 'broken' ? '' : "fs.writeFileSync(path.join(dir, 'browser'), '');"}`);
  const env = isolatedGitEnv();
  const git = (...a: string[]) => { const r = spawnSync('git', a, { cwd: project, env, encoding: 'utf8' }); if (r.status !== 0) throw new Error(r.stderr); return r.stdout; };
  git('init', '-q', '-b', 'main'); git('add', '-A'); git('-c', 'user.name=T', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'initial');
  const all = (d: string): string[] => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() && !['.git', 'node_modules'].includes(e.name) ? all(join(d, e.name)) : e.isDirectory() ? [] : [join(d, e.name)])) : []);
  return {
    project, fixtures, privateFiles, git, log: () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []),
    run: (args = [], more = {}) => { const r = spawnSync(process.execPath, [join(project, 'scripts', 'setup.mjs'), ...args], { cwd: base, env: { ...withNpm(env, npm), ...more }, encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; },
    seen: () => Object.fromEntries([...all(project), join(project, '.git', 'info', 'exclude')].filter(existsSync).map((f) => [f, readFileSync(f).toString('base64')])),
  };
}
const status = (r: Rig) => r.git('status', '--porcelain', '--untracked-files=all').trim();
const placed = (r: Rig) => { for (const [, to, data] of FILES) expect(readFileSync(join(r.project, to)).equals(data), to).toBe(true); };

describe('npm run setup', () => {
  it('on a fresh copy: packages installed, every private file in place byte for byte, and Git shows none of them', () => {
    const r = rig();
    const { code, out } = r.run();
    expect(out).toMatch(/^READY\./m); expect(out).toContain(`${FILES.length} private test files`); expect(code).toBe(0);
    placed(r);
    expect(status(r)).toBe('');
    expect(r.git('status', '--porcelain', '--ignored').split('\n').filter((l) => /server-copy|reference/.test(l)).length).toBeGreaterThan(0); // they are there, and hidden
    r.git('add', '-A'); expect(r.git('diff', '--cached', '--name-only')).toBe(''); // the accident this is for
    expect(r.log()).toEqual(['npm ci']); // before the private files are there, as on GitHub
  });
  it('a second run changes nothing and says that all is there', () => {
    const r = rig(); r.run(); const was = r.seen();
    const { code, out } = r.run();
    expect(code).toBe(0); expect(out).toContain('already there'); expect(r.seen()).toEqual(was);
  });
  it('fills in what is missing after a run that was cut short, and leaves files of your own alone', () => {
    const r = rig(); r.run();
    rmSync(join(r.project, TYPES)); writeFileSync(join(r.project, 'server-copy', 'mine.txt'), 'mine');
    const { code, out } = r.run();
    expect(code).toBe(0); placed(r); expect(readFileSync(join(r.project, 'server-copy', 'mine.txt'), 'utf8')).toBe('mine');
    expect(out).toMatch(/1 more file.*not among the private test files/); expect(status(r)).toBe('');
  });
  it('a file that is there and different: it stops, names the file and changes nothing at all', () => {
    const r = rig(); mkdirSync(dirname(join(r.project, TYPES)), { recursive: true }); writeFileSync(join(r.project, TYPES), 'my own work');
    const was = r.seen();
    const { code, out } = r.run();
    expect(code).toBe(1); expect(out).toContain(join(r.project, TYPES)); expect(out).toMatch(/Nothing was changed/); expect(out).not.toMatch(/^READY/m);
    expect(r.seen()).toEqual(was); expect(r.log()).toEqual([]);
  });
  it('a folder where a file should be, and the other way round, count as different', () => {
    const r = rig(); mkdirSync(join(r.project, TYPES), { recursive: true }); writeFileSync(join(r.project, 'reference'), 'a file');
    const was = r.seen(); const { code, out } = r.run();
    expect(code).toBe(1); expect(out).toContain(join(r.project, TYPES)); expect(out).toContain(join(r.project, 'reference')); expect(r.seen()).toEqual(was); expect(r.log()).toEqual([]);
  });
  it('without the private files it says where it looked and how to get them, and changes nothing', () => {
    const r = rig({ fixtures: 'somewhere else' }); const was = r.seen();
    const { code, out } = r.run();
    expect(code).toBe(1); expect(out).toContain(join(dirname(r.project), 'Dayz-Server-Fixtures')); expect(out).toContain('npm run setup "<folder>"'); expect(out).toContain('git clone'); expect(r.seen()).toEqual(was); expect(r.log()).toEqual([]);
    expect(r.run([r.fixtures]).code).toBe(0); placed(r); expect(status(r)).toBe('');
    expect(r.run([`${r.fixtures}${sep}"`]).code).toBe(0); // what Windows PowerShell 5.1 makes of "D:\that folder\"
    for (const bad of [[join(r.fixtures, 'nope')], ['--force'], [r.fixtures, 'more']]) { const x = r.run(bad); expect(x.code, bad.join()).toBe(1); expect(x.out).toMatch(/Nothing was changed/); }
  });
  it('a folder of private files that is not whole is not used', () => {
    const r = rig(); rmSync(join(r.fixtures, 'reference'), { recursive: true }); mkdirSync(join(r.fixtures, 'reference')); const was = r.seen();
    const { code, out } = r.run();
    expect(code).toBe(1); expect(out).toContain(join(r.fixtures, 'reference')); expect(r.seen()).toEqual(was);
    // in a clone, Git knows which files belong there: one missing file is enough
    const c = rig(); const at = (...a: string[]) => spawnSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...a], { cwd: c.fixtures, env: isolatedGitEnv() }).status;
    expect([at('init', '-q'), at('add', '-A', '-f'), at('commit', '-q', '-m', 'x')]).toEqual([0, 0, 0]); const before = c.seen();
    const no = (file: string, why = /not whole/) => { const x = c.run(); expect(x.code).toBe(1); expect(x.out).toContain(file); expect(x.out).toMatch(why); expect(c.seen()).toEqual(before); expect(c.log()).toEqual([]); };
    rmSync(join(c.fixtures, TYPES)); no(TYPES);
    writeFileSync(join(c.fixtures, TYPES), 'cut sh'); no(TYPES);
    expect(at('restore', '.')).toBe(0); renameSync(join(c.fixtures, '.git', 'index'), join(c.fixtures, '.git', 'away')); no('server-copy/desktop.ini'); // what a full disk leaves: the files, some of them cut short, and no index
    renameSync(join(c.fixtures, '.git', 'away'), join(c.fixtures, '.git', 'index'));
    renameSync(join(c.fixtures, '.git', 'HEAD'), join(c.fixtures, '.git', 'away')); no(c.fixtures, /Git cannot read[^]*Git says: \S/); // a clone, and Git gives no answer: that is not "whole"
    renameSync(join(c.fixtures, '.git', 'away'), join(c.fixtures, '.git', 'HEAD')); chmodSync(join(c.fixtures, TYPES), 0o755); expect(c.run().code).toBe(0); placed(c); // the same bytes are enough
  });
  it('never writes through a link, and hides a link to the private files as well', () => {
    const r = rig(); const away = join(dirname(r.project), 'away'); mkdirSync(away); symlinkSync(away, join(r.project, 'server-copy'), 'junction');
    const no = r.run();
    expect(no.code).toBe(1); expect(no.out).toContain(join(r.project, 'server-copy')); expect(readdirSync(away)).toEqual([]); expect(r.log()).toEqual([]);
    rmSync(join(r.project, 'server-copy')); symlinkSync(join(r.fixtures, 'server-copy'), join(r.project, 'server-copy'), 'junction');
    expect(r.run().code).toBe(0); placed(r); expect(status(r)).toBe('');
  });
  it('stops when Git already keeps such a file: hiding would not help any more', () => {
    const r = rig(); mkdirSync(join(r.project, 'reference')); writeFileSync(join(r.project, 'reference', 'x.json'), '{}'); r.git('add', '-f', 'reference/x.json'); const was = r.seen();
    const { code, out } = r.run();
    expect(code).toBe(1); expect(out).toContain('reference/x.json'); expect(out).toMatch(/before you commit or push/); expect(r.seen()).toEqual(was);
  });
  it('refuses private files that lie inside the project, where Git sees them: from any working folder, and also through a link', () => {
    const r = rig(); const inner = join(r.project, 'Dayz-Server-Fixtures'); r.privateFiles(inner); const was = r.seen();
    const { code, out } = r.run([inner]);
    expect(code).toBe(1); expect(out).toContain(inner); expect(out).toMatch(/inside the project/); expect(out).not.toMatch(/^READY/m); expect(r.seen()).toEqual(was); expect(r.log()).toEqual([]);
    const second = join(dirname(r.project), 'second'); r.git('worktree', 'add', '-q', '--detach', second);
    const x = spawnSync(process.execPath, [join(second, 'scripts', 'setup.mjs'), inner], { env: withNpm(isolatedGitEnv(), join(dirname(r.project), 'npm-stand-in.cjs')), encoding: 'utf8' });
    expect(x.status).toBe(1); expect(x.stderr).toMatch(/inside the project/); expect(r.log()).toEqual([]);
    const no = (folder: string) => { const y = r.run([folder]); expect(y.code, folder).toBe(1); expect(y.out, folder).toMatch(/inside the project/); expect(r.log()).toEqual([]); };
    const link = join(dirname(r.project), 'link to it'); symlinkSync(inner, link, 'junction'); no(link); // outside, and leads inside
    for (const there of [join(r.project, '..x'), join(second, 'private')]) { r.privateFiles(there); no(there); } // an odd name; and in another working folder of the same copy
    symlinkSync(r.fixtures, join(r.project, 'way out'), 'junction'); no(join(r.project, 'way out')); // inside, and leads out: Git on Windows may look through it
    expect(r.run().code).toBe(0); placed(r);
  });
  it('asks Git at the end whether it sees them: when something else in the project un-hides them it does not say READY', () => {
    const r = rig(); writeFileSync(join(r.project, '.gitignore'), `${readFileSync(join(r.project, '.gitignore'), 'utf8')}\n!/reference\n!/packages/core/test/golden/inputs/server-copy/\n`);
    const { code, out } = r.run();
    expect(code).toBe(1); expect(out).toMatch(/Git can still see private files, so do not commit/); for (const f of ['reference/expansion-deerisle/a.json', `${GOLDEN}server-copy/db/types.xml`]) expect(out).toContain(f); expect(out).not.toMatch(/^READY/m);
  });
  it('compares every file again after copying: one that is not the same any more is named', () => {
    const r = rig(); r.run();
    const { code, out } = r.run([], { CHANGE_THIS: join(r.project, TYPES) });
    expect(code).toBe(1); expect(out).toMatch(/Not the same after copying/); expect(out).toContain(join(r.project, TYPES)); expect(out).not.toMatch(/^READY/m);
  });
  it('keeps the lines that are in the exclude file, adds its own once, and also works in a second working folder of the same copy', () => {
    const r = rig(); const exclude = join(r.project, '.git', 'info', 'exclude'); writeFileSync(exclude, '# mine\nnotes.txt'); // no last newline
    r.run(); r.run();
    const lines = readFileSync(exclude, 'utf8').split('\n');
    expect(lines.slice(0, 2)).toEqual(['# mine', 'notes.txt']); for (const l of ['/server-copy', '/reference']) expect(lines.filter((x) => x === l)).toHaveLength(1);
    const second = join(dirname(r.project), 'second'); r.git('worktree', 'add', '-q', '--detach', second);
    const x = spawnSync(process.execPath, [join(second, 'scripts', 'setup.mjs')], { env: withNpm(isolatedGitEnv(), join(dirname(r.project), 'npm-stand-in.cjs')), encoding: 'utf8' });
    expect(x.status, x.stdout + x.stderr).toBe(0); expect(r.git('-C', second, 'status', '--porcelain', '--untracked-files=all').trim()).toBe('');
  });
  it('in a second working folder inside the project it looks next to the project, and never sends the private files into it', () => {
    const r = rig({ fixtures: 'somewhere else' }); const inner = join(r.project, '.claude', 'worktrees', 'x'); r.git('worktree', 'add', '-q', '--detach', inner);
    const run = () => { const x = spawnSync(process.execPath, [join(inner, 'scripts', 'setup.mjs')], { env: withNpm(isolatedGitEnv(), join(dirname(r.project), 'npm-stand-in.cjs')), encoding: 'utf8' }); return { code: x.status, out: x.stdout + x.stderr }; };
    const no = run(); expect(no.code).toBe(1); expect(no.out).toContain('Dayz-Server-Fixtures'); expect(no.out).not.toContain(join('worktrees', 'Dayz-Server-Fixtures'));
    renameSync(r.fixtures, join(dirname(r.project), 'Dayz-Server-Fixtures')); const yes = run(); expect(yes.code, yes.out).toBe(0);
  });
  it('a link deeper in one of the folders is left alone and named', () => {
    const r = rig(); r.run(); const away = join(dirname(r.project), 'away'); mkdirSync(away); symlinkSync(away, join(r.project, 'reference', 'link'), 'junction');
    const { code, out } = r.run(); expect(code, out).toBe(0); expect(out).toContain('reference/link'); expect(status(r)).toBe(''); expect(readdirSync(away)).toEqual([]);
  });
  it('when the disk refuses, it says NOT READY in words, names the file and says that it can be run again', () => {
    const r = rig(); rmSync(join(r.project, '.git', 'info'), { recursive: true, force: true }); writeFileSync(join(r.project, '.git', 'info'), 'in the way');
    const { code, out } = r.run(); expect(code).toBe(1); expect(out).toMatch(/^NOT READY\./m); expect(out).toContain('info'); expect(out).toMatch(/run this again/); expect(out).not.toMatch(/^\s+at /m);
  });
  it('when the packages cannot be installed it says so, and does not go on', () => {
    const r = rig({ npm: 'fails' });
    const { code, out } = r.run();
    expect(code).toBe(1); expect(out).toMatch(/npm ci/); expect(out).not.toMatch(/^READY/m); expect(existsSync(join(r.project, 'server-copy'))).toBe(false);
  });
  it('installs the browser for the screen tests only when it is missing', () => {
    const r = rig({ browser: 'missing' });
    expect(r.run().code).toBe(0); expect(r.log()).toEqual(['npm ci', 'playwright install chromium']);
    const bad = rig({ browser: 'broken' }); const { code, out } = bad.run();
    expect(code).toBe(1); expect(out).toMatch(/screen tests/); expect(out).toMatch(/Everything else is ready/); placed(bad);
  });
  it('a folder that is not a Git copy, or lies inside another one, is refused', () => {
    const r = rig(); rmSync(join(r.project, '.git'), { recursive: true, force: true }); const files = Object.keys(r.seen());
    const { code, out } = r.run(); expect(code).toBe(1); expect(out).toMatch(/not a Git copy/); expect(Object.keys(r.seen())).toEqual(files);
    expect(spawnSync('git', ['init', '-q'], { cwd: dirname(r.project), env: isolatedGitEnv() }).status).toBe(0);
    const inOther = r.run(); expect(inOther.code).toBe(1); expect(inOther.out).toMatch(/not a Git copy of the project by itself/); expect(Object.keys(r.seen())).toEqual(files); expect(r.log()).toEqual([]);
  });
});
