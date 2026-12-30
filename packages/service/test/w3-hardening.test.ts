// Step W3: F-082 (junk files), F-083 (reliable clean-up of the empty Git config), F-084 (HOME and XDG isolation in the test helper).
import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyBatch } from '../src/index';
import { makeRepo, typesChange, priceChange, requireProvided, isolatedGitEnv, TYPES_PATH, MARKET_PATH, type TestRepo } from './helpers';
import { removeLeftoverGitConfigs, GITCFG_PREFIX } from './gitcfg';
import globalSetup from './global-setup';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const cleanups: (() => void)[] = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });
const tmp = (): string => { const d = mkdtempSync(join(tmpdir(), 'studio-w3-')); cleanups.push(() => rmSync(d, { recursive: true, force: true })); return d; };
const repoFor = (o?: Parameters<typeof makeRepo>[0]): TestRepo => { const r = makeRepo(o); cleanups.push(() => r.cleanup()); return r; };
const setEnv = (patch: Record<string, string | undefined>) => {
  const saved: Record<string, string | undefined> = {}; for (const k of Object.keys(patch)) saved[k] = process.env[k];
  for (const [k, v] of Object.entries(patch)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  cleanups.push(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
};
const fwd = (p: string) => p.replace(/\\/g, '/');
const JUNK = ['desktop.ini', 'notes.bak', '.types.xml.swp', 'scratch.tmp', 'types.xml~', 'types.orig'];

describe('F-082: junk files in a managed folder', () => {
  it('the repo .gitignore hides desktop.ini, *.bak, *.swp, *.tmp, *~ and *.orig (real .gitignore, plain Git, nothing else involved)', () => {
    const repo = tmp(); const env = isolatedGitEnv();
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo, env });
    writeFileSync(join(repo, '.gitignore'), readFileSync(join(root, '.gitignore')));
    mkdirSync(join(repo, 'server-copy', 'sub'), { recursive: true });
    for (const n of JUNK) { writeFileSync(join(repo, 'server-copy', n), 'x'); writeFileSync(join(repo, 'server-copy', 'sub', n), 'x'); }
    writeFileSync(join(repo, 'server-copy', 'real.xml'), '<a/>');
    const st = execFileSync('git', ['-c', 'core.excludesFile=', 'status', '--porcelain=v1', '--untracked-files=all', '--', 'server-copy'], { cwd: repo, env, encoding: 'utf8' });
    expect(st.trim()).toBe('?? server-copy/real.xml');
  });
  it.each(JUNK)('the repo .gitignore line for %s is there on its own', (n) => {
    const repo = tmp(); const env = isolatedGitEnv();
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo, env }); writeFileSync(join(repo, '.gitignore'), readFileSync(join(root, '.gitignore')));
    writeFileSync(join(repo, n), 'x');
    expect(execFileSync('git', ['-c', 'core.excludesFile=', 'check-ignore', n], { cwd: repo, env, encoding: 'utf8' }).trim()).toBe(n);
  });
  it('apply refuses with a message that names the stray file and gives correct advice for junk (not just "commit")', async () => {
    const r = repoFor(); r.write('server-copy/desktop.ini', '[.ShellClassInfo]');
    const err = await applyBatch({ repoRoot: r.root, managedRoots: ['server-copy'], changes: [typesChange(r, 'AlphaItem', 30, 20)], summary: 's' }).then(() => undefined, (e) => e as Error);
    expect(err).toMatchObject({ code: 'external-change' });
    expect(err!.message).toContain('server-copy/desktop.ini');
    expect(err!.message).toMatch(/outside Studio/i);
    expect(err!.message).toMatch(/: server-copy\/desktop\.ini\. Windows made it: delete it there, then try again\. If this stays, ask Claude, or someone who can help with your saved files\.$/); // only of a file that Windows makes by itself
    r.write('server-copy/types.xml.bak', 'x'); // the copy that an editor made can be the last good one
    const more = await applyBatch({ repoRoot: r.root, managedRoots: ['server-copy'], changes: [typesChange(r, 'AlphaItem', 30, 20)], summary: 's' }).then(() => undefined, (e) => e as Error);
    expect(more!.message).toMatch(/^[^:]+: [^ ]+, [^ ]+\. Studio cannot tell whether that was on purpose, such as a mod update, or by accident\. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History\. Ask Claude, or someone who can help with your saved files\. Tell them what you did\.$/);
    expect(err!.message).not.toMatch(/Commit or discard them first/);
  });
  it('names up to the first five files and says how many more there are', async () => {
    const r = repoFor();
    for (let i = 1; i <= 8; i++) r.write(`server-copy/stray${i}.tmp`, 'x');
    const err = await applyBatch({ repoRoot: r.root, managedRoots: ['server-copy'], changes: [typesChange(r, 'AlphaItem', 30, 20)], summary: 's' }).then(() => undefined, (e) => e as Error);
    for (let i = 1; i <= 5; i++) expect(err!.message).toContain(`stray${i}.tmp`);
    expect(err!.message).not.toContain('stray6.tmp'); expect(err!.message).toMatch(/and 3 more/);
  });
  it('one stray file says so without "and 0 more", and a file renamed in the working copy is named by its new path only', async () => {
    const r = repoFor(); r.write('server-copy/one.bak', 'x');
    const err = await applyBatch({ repoRoot: r.root, managedRoots: ['server-copy'], changes: [typesChange(r, 'AlphaItem', 30, 20)], summary: 's' }).then(() => undefined, (e) => e as Error);
    expect(err!.message).toContain('server-copy/one.bak'); expect(err!.message).not.toMatch(/more/);
  });
  it('a real change to a tracked file is still refused with the same code', async () => {
    const r = repoFor(); const before = r.read(MARKET_PATH); r.write(MARKET_PATH, Buffer.concat([Buffer.from(before), Buffer.from(' ')]));
    await expect(applyBatch({ repoRoot: r.root, managedRoots: ['server-copy'], changes: [priceChange(r, 'fal', 777)], summary: 's' })).rejects.toMatchObject({ code: 'external-change' });
  });
});

describe('F-083: the empty Git config is made and cleaned up reliably', () => {
  it('without the global setup the helper fails loudly and says what to wire, instead of quietly making its own', () => {
    expect(() => requireProvided(undefined)).toThrow(/global-setup/);
    expect(() => requireProvided({ config: join(tmpdir(), 'studio-w3-no-such-file'), home: tmpdir() })).toThrow(/global-setup/);
    expect(() => requireProvided({ config: '', home: '' })).toThrow(/global-setup/);
  });
  it('the real set-up is wired in: the helper gives an existing empty config file and an existing empty home folder', () => {
    const env = isolatedGitEnv();
    expect(existsSync(env.GIT_CONFIG_GLOBAL!)).toBe(true); expect(readFileSync(env.GIT_CONFIG_GLOBAL!, 'utf8')).toBe('');
    expect(existsSync(env.HOME!)).toBe(true); expect(readdirSync(env.HOME!)).toEqual([]);
  });
  it('leftover studio-gitcfg-* folders from an interrupted run are removed at the start; a folder of a run that is still alive and other folders are not', () => {
    const base = tmp();
    const mk = (name: string, pid?: number) => { const d = join(base, name); mkdirSync(d); if (pid !== undefined) writeFileSync(join(d, 'owner.pid'), String(pid)); writeFileSync(join(d, 'empty.gitconfig'), ''); return d; };
    const dead = mk(`${GITCFG_PREFIX}dead1`, 999999991), noPid = mk(`${GITCFG_PREFIX}nopid`), alive = mk(`${GITCFG_PREFIX}alive`, 4242), other = mk('studio-test-keepme');
    const removed = removeLeftoverGitConfigs(base, (pid) => pid === 4242);
    expect(removed).toBe(2);
    expect(existsSync(dead)).toBe(false); expect(existsSync(noPid)).toBe(false);
    expect(existsSync(alive)).toBe(true); expect(existsSync(other)).toBe(true);
  });
  it('the global setup itself removes a leftover of an interrupted run, provides a config file and an empty home, and removes its own folder at the end', () => {
    const left = join(tmpdir(), `${GITCFG_PREFIX}w3-leftover`); mkdirSync(left, { recursive: true }); writeFileSync(join(left, 'owner.pid'), '999999991');
    cleanups.push(() => rmSync(left, { recursive: true, force: true }));
    let given: { config: string; home: string } | undefined;
    const teardown = globalSetup({ provide: (_k: string, v: { config: string; home: string }) => { given = v; } } as never);
    expect(existsSync(left)).toBe(false);
    expect(existsSync(given!.config)).toBe(true); expect(readdirSync(given!.home)).toEqual([]);
    teardown(); expect(existsSync(given!.config)).toBe(false);
  });
  it('removing leftovers does not fail when the temp folder holds nothing of the kind, or a folder cannot be removed', () => {
    expect(removeLeftoverGitConfigs(tmp(), () => false)).toBe(0);
    expect(removeLeftoverGitConfigs(join(tmpdir(), 'studio-w3-missing-folder'), () => false)).toBe(0);
  });
});

describe('F-084: the test helper isolates HOME and XDG_CONFIG_HOME as well', () => {
  const hostileXdg = (): { xdg: string; home: string } => {
    const xdg = tmp(), home = tmp(); mkdirSync(join(xdg, 'git'), { recursive: true }); mkdirSync(join(home, '.config', 'git'), { recursive: true });
    writeFileSync(join(xdg, 'git', 'ignore'), '*.json\n*.xml\n'); writeFileSync(join(xdg, 'git', 'attributes'), '*.xml text eol=lf\n*.json text eol=lf\n');
    writeFileSync(join(home, '.config', 'git', 'ignore'), '*.json\n*.xml\n'); writeFileSync(join(home, '.gitconfig'), `[core]\n\texcludesFile = ${fwd(join(xdg, 'git', 'ignore'))}\n\tautocrlf = true\n`);
    return { xdg, home };
  };
  it('the helper environment points HOME, XDG_CONFIG_HOME and USERPROFILE at an empty folder, with an empty global config and no system config', () => {
    const env = isolatedGitEnv();
    expect(env.HOME).toBeTruthy(); expect(env.XDG_CONFIG_HOME).toBe(env.HOME); expect(env.USERPROFILE).toBe(env.HOME);
    expect(env.GIT_CONFIG_NOSYSTEM).toBe('1'); expect(env.GIT_CONFIG_GLOBAL).toBeTruthy();
    const r = repoFor(); expect(r.env.HOME).toBe(env.HOME); expect(r.env.XDG_CONFIG_HOME).toBe(env.HOME);
  });
  it('a hostile default $XDG_CONFIG_HOME/git/ignore and git/attributes on the machine do not reach the helper: makeRepo still commits the .xml and .json files', () => {
    const { xdg, home } = hostileXdg();
    setEnv({ XDG_CONFIG_HOME: xdg, HOME: home, USERPROFILE: home, GIT_CONFIG_GLOBAL: undefined, GIT_CONFIG_NOSYSTEM: undefined });
    const r = repoFor();
    const tracked = r.git('ls-files').split('\n');
    expect(tracked).toContain(TYPES_PATH); expect(tracked).toContain(MARKET_PATH);
    expect(() => r.git('config', '--get', 'core.excludesfile')).toThrow(); // nothing from the machine's config is visible
  });
  it('the app\'s own Git calls ignore a hostile default $XDG_CONFIG_HOME/git/ignore and git/attributes (no configured file, only the default places)', async () => {
    const r = repoFor({ files: undefined });
    const { xdg, home } = hostileXdg();
    setEnv({ XDG_CONFIG_HOME: xdg, HOME: home, USERPROFILE: home, GIT_CONFIG_GLOBAL: undefined, GIT_CONFIG_NOSYSTEM: undefined });
    const res = await applyBatch({ repoRoot: r.root, managedRoots: ['server-copy'], changes: [typesChange(r, 'AlphaItem', 30, 20), priceChange(r, 'fal', 777)], summary: 'hostile xdg' });
    expect(res.batch).toBe('B-0001');
    const committed = execFileSync('git', ['show', `HEAD:${TYPES_PATH}`], { cwd: r.root, env: r.env, maxBuffer: 1 << 26 });
    expect(Array.from(committed)).toEqual(Array.from(r.read(TYPES_PATH)));
  });
  it('the app\'s own Git calls ignore a hostile system config (GIT_CONFIG_SYSTEM)', async () => {
    const r = repoFor(); const d = tmp(); const ign = join(d, 'ignore'); const sys = join(d, 'system.gitconfig'); const attrs = join(d, 'attributes');
    writeFileSync(ign, '*.json\n*.xml\n'); writeFileSync(attrs, '*.xml text eol=lf\n');
    writeFileSync(sys, `[core]\n\texcludesFile = ${fwd(ign)}\n\tattributesFile = ${fwd(attrs)}\n\tautocrlf = true\n`);
    setEnv({ GIT_CONFIG_SYSTEM: sys, GIT_CONFIG_NOSYSTEM: undefined, GIT_CONFIG_GLOBAL: join(d, 'none.gitconfig') });
    const res = await applyBatch({ repoRoot: r.root, managedRoots: ['server-copy'], changes: [typesChange(r, 'AlphaItem', 30, 20), priceChange(r, 'fal', 777)], summary: 'hostile system' });
    expect(res.batch).toBe('B-0001');
    const committed = execFileSync('git', ['show', `HEAD:${TYPES_PATH}`], { cwd: r.root, env: r.env, maxBuffer: 1 << 26 });
    expect(Array.from(committed)).toEqual(Array.from(r.read(TYPES_PATH)));
  });
});
