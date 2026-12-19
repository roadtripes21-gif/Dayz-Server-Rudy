// Step 6c-fix5: F-056 (a mods folder that cannot be listed) and F-057 (a folder that lists but whose entries cannot be opened).
// Every folder and file is SYNTHETIC. Permission problems are tested twice: as an ordinary user (root ignores permissions, so a child
// process is started with setpriv) where the machine allows it, and with an injected failure everywhere.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, readdirSync, lstatSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { spawnSync } from 'node:child_process';
import { scanMods } from '../src/facts/scan';
import { runFacts } from '../src/facts/run';

const made: string[] = [];
const tmp = () => { const d = realpathSync(mkdtempSync(join(tmpdir(), 'facts-f5-'))); made.push(d); chmodSync(d, 0o755); return d; };
afterEach(() => { for (const d of made.splice(0)) { try { spawnSync('chmod', ['-R', 'u+rwx', d]); } catch { /* ignore */ } rmSync(d, { recursive: true, force: true }); } });
const CFG = 'class CfgWeapons { class A { weight = 1; }; };';
const mkMod = (d: string) => { mkdirSync(join(d, 'addons'), { recursive: true }); writeFileSync(join(d, 'addons', 'config.cpp'), CFG); };
const err = (code: string) => Object.assign(new Error('injected'), { code });

describe('F-056: a mods folder that cannot be listed gets a failed row with a plain reason (injected failure)', () => {
  it('the row names the folder and the error code; Mods found is not 0 with nothing said', () => {
    const mods = tmp(); mkMod(join(mods, '@A'));
    const r = scanMods([mods], { readdir: (p) => { if (p === mods) throw err('EACCES'); return readdirSync(p); } });
    expect(r.mods).toHaveLength(1); expect(r.mods[0]).toMatchObject({ status: 'failed', mod: basename(mods) });
    expect(r.mods[0]!.reason).toBe('Not read: the mods folder could not be listed (EACCES), so none of its mods were read.');
  });
  it('the summary says so and counts it', () => {
    const mods = tmp(), repo = tmp(); mkMod(join(mods, '@A'));
    const run = runFacts({ repoRoot: repo, modsPaths: [mods], scan: { readdir: (p) => { if (p === mods) throw err('EACCES'); return readdirSync(p); } } });
    expect(run.counts).toMatchObject({ modsFound: 1, modsRead: 0, modsNotRead: 1 }); expect(run.summary).toMatch(/could not be listed \(EACCES\)/);
  });
  it('another folder given in the same run is still read', () => {
    const bad = tmp(), good = tmp(); mkMod(join(good, '@B'));
    const r = scanMods([bad, good], { readdir: (p) => { if (p === bad) throw err('EACCES'); return readdirSync(p); } });
    expect(r.mods.map((m) => m.status).sort()).toEqual(['failed', 'read']);
  });
});

describe('F-057: a folder that lists but whose entries cannot be opened is not read as empty (injected failure)', () => {
  const lstatDenied = (denied: string) => (p: string) => { if (p.endsWith(denied)) throw err('EACCES'); return lstatSync(p, { throwIfNoEntry: false }); };
  it('inside a mod: an entry that cannot be opened is an error row with the code, and the mod is not called empty', () => {
    const mods = tmp(); mkMod(join(mods, '@B'));
    const r = scanMods([mods], { lstat: lstatDenied('config.cpp') });
    expect(r.mods[0]!.status).toBe('failed'); expect(r.mods[0]!.reason).toMatch(/addons\/config\.cpp: This entry could not be opened \(EACCES\)/); expect(r.mods[0]!.reason).not.toMatch(/No PBO files/);
    expect(r.sources.find((s) => s.status === 'error')!.sourceFile).toBe('@B/addons/config.cpp');
  });
  it('in a mod that is otherwise read, the summary lists it', () => {
    const mods = tmp(), repo = tmp(); mkMod(join(mods, '@B')); writeFileSync(join(mods, '@B', 'addons', 'locked.txt'), 'x');
    const run = runFacts({ repoRoot: repo, modsPaths: [mods], scan: { lstat: lstatDenied('locked.txt') } });
    expect(run.summary).toMatch(/@B\/addons\/locked\.txt: This entry could not be opened \(EACCES\)/);
  });
  it('in the mods folder itself: an entry that cannot be opened is a failed row with the code', () => {
    const mods = tmp(); mkMod(join(mods, '@A')); mkMod(join(mods, '@Locked'));
    const r = scanMods([mods], { lstat: lstatDenied('@Locked') });
    expect(r.mods.find((m) => m.mod === '@Locked')).toMatchObject({ status: 'failed', reason: 'Not read: the entry could not be opened (EACCES).' }); expect(r.mods.find((m) => m.mod === '@A')!.status).toBe('read');
  });
  it('a file that is simply gone (ENOENT) is not an error', () => {
    const mods = tmp(); mkMod(join(mods, '@A'));
    const r = scanMods([mods], { lstat: (p) => { if (p.endsWith('config.cpp')) throw err('ENOENT'); return lstatSync(p, { throwIfNoEntry: false }); } });
    expect(r.sources.some((s) => s.status === 'error')).toBe(false);
  });
});

// ---- as an ordinary user -----------------------------------------------------------------------------------------
const SCRIPT = (root: string) => `
import { scanMods } from ${JSON.stringify(join(process.cwd(), 'packages/service/src/facts/scan.ts'))};
const out = {};
for (const p of process.argv.slice(2)) { const r = scanMods([p]); out[p] = { mods: r.mods.map((m) => [m.mod, m.status, m.reason]), errors: r.sources.filter((s) => s.status === 'error').map((s) => [s.sourceFile, s.error]) }; }
console.log(JSON.stringify(out));`;
const asUser = (script: string, folders: string[]): { ok: boolean; out?: Record<string, { mods: string[][]; errors: string[][] }> } => {
  const file = join(tmp(), 'child.mts'); writeFileSync(file, script); chmodSync(file, 0o644);
  const r = spawnSync('setpriv', ['--reuid=65534', '--regid=65534', '--clear-groups', process.execPath, '--import', 'tsx', file, ...folders], { cwd: process.cwd(), encoding: 'utf8', timeout: 60000 });
  if (r.status !== 0) return { ok: false }; try { return { ok: true, out: JSON.parse(r.stdout.trim().split('\n').pop()!) }; } catch { return { ok: false }; }
};
const canRunAsUser = (): boolean => {
  if (process.platform === 'win32' || typeof process.getuid !== 'function' || process.getuid() !== 0) return false;
  const probe = tmp(); mkMod(join(probe, '@P')); return asUser(SCRIPT(probe), [probe]).out?.[probe]?.mods[0]?.[1] === 'read';
};

describe('F-056 and F-057 as an ordinary user (user 65534, started with setpriv; skipped where the machine does not allow it)', () => {
  it('a mods folder with no read permission (F-056) and a folder that lists but cannot be opened (F-057)', (ctx) => {
    if (!canRunAsUser()) return ctx.skip('this machine cannot run a child process as an ordinary user (needs root and setpriv), so only the injected-failure tests ran');
    const base = tmp(); const m = join(base, 'm'), m2 = join(base, 'm2'); mkMod(join(m, '@A')); mkMod(join(m2, '@B'));
    chmodSync(m, 0o311); // can enter, cannot list
    chmodSync(join(m2, '@B', 'addons'), 0o444); // can list, cannot open the entries
    const r = asUser(SCRIPT(base), [m, m2]); expect(r.ok).toBe(true);
    const one = r.out![m]!.mods; expect(one).toHaveLength(1); expect(one[0]![1]).toBe('failed'); expect(one[0]![2]).toMatch(/could not be listed \(EACCES\)/);
    const two = r.out![m2]!; expect(two.mods[0]![1]).toBe('failed'); expect(two.mods[0]![2]).toMatch(/\(EACCES\)/); expect(two.mods[0]![2]).not.toMatch(/No PBO files/);
    expect(two.errors[0]![0]).toBe('@B/addons/config.cpp');
  });
});
