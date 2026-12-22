// Block 4 re-checks R-33 and R-34: the first-start save trusts only Studio's own single first commit, and Git settings left in the PC's environment never make
// Git work outside the data folder. Throw-away folders under the system temp folder only.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

// R-34: a Git that records another message than Studio asked for (what a hook or a wrapper could do). Only the commit call is changed.
let rewrite = false;
vi.mock('../src/batch/git', async (orig) => {
  const real = await orig<typeof import('../src/batch/git')>();
  return { ...real, git: (root: string, args: string[], opts?: Parameters<typeof real.git>[2]) => {
    const i = args.indexOf('commit');
    if (rewrite && i >= 0) { const a = [...args]; a[a.indexOf('-m') + 1] = 'WIP'; return real.git(root, a, opts); }
    return real.git(root, args, opts);
  } };
});
// A folder that cannot be read, made the same way on every system (chmod does nothing on Windows): only that one folder's listing fails.
let locked = '';
vi.mock('node:fs', async (orig) => {
  const real = await orig<typeof import('node:fs')>();
  const readdirSync = ((path: string, opts?: unknown) => {
    if (locked && path === locked) throw Object.assign(new Error('EPERM: operation not permitted, scandir'), { code: 'EPERM' });
    return (real.readdirSync as (p: string, o?: unknown) => unknown)(path, opts);
  }) as typeof real.readdirSync;
  return { ...real, readdirSync, default: { ...real, readdirSync } };
});
const { makeDataFolder, saveStartingPoint, folderState } = await import('../src/setup/data-folder');

const dirs: string[] = [];
afterEach(() => { rewrite = false; locked = ''; vi.unstubAllEnvs(); for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const places = () => { const base = mkdtempSync(join(tmpdir(), 'studio-d1c-')); dirs.push(base); const project = join(base, 'program'); mkdirSync(project); return { project, data: join(base, 'data') }; };
const put = (root: string, rel: string, text: string) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), text); };
const noHead = (data: string) => { try { execFileSync('git', ['rev-parse', '--verify', '--quiet', 'HEAD'], { cwd: data, stdio: 'ignore' }); return false; } catch { return true; } };

describe('D1: the save trusts only Studio\'s own first commit (re-check R-34)', () => {
  it('a commit with another message is taken back: not saved, no history, the folder can be saved again', async () => {
    const { project, data } = places();
    await makeDataFolder(project, data, process.platform);
    put(data, 'server-copy/mpmissions/m/db/types.xml', '<types/>\r\n');
    rewrite = true;
    await expect(saveStartingPoint(data)).rejects.toThrow(/NOT saved: Git did not record Studio's own first commit \(it holds "WIP"\)/);
    expect(noHead(data)).toBe(true);
    expect(await folderState(project, {})).toEqual({ state: 'needs-files', dataFolder: data });
    rewrite = false;
    expect((await saveStartingPoint(data)).saved).toBe(true);
  });
});

describe('D1: Git settings left in the PC\'s environment are ignored (re-check R-33)', () => {
  it('GIT_DIR, GIT_OBJECT_DIRECTORY and GIT_INDEX_FILE pointing elsewhere: everything still goes into the data folder', async () => {
    const { project, data } = places();
    const outside = join(dirname(data), 'outside'); mkdirSync(join(outside, 'objects'), { recursive: true });
    vi.stubEnv('GIT_DIR', join(outside, 'repo.git'));
    vi.stubEnv('GIT_OBJECT_DIRECTORY', join(outside, 'objects'));
    vi.stubEnv('GIT_INDEX_FILE', join(outside, 'index'));
    await makeDataFolder(project, data, process.platform);
    put(data, 'server-copy/mpmissions/m/db/types.xml', '<types/>\r\n');
    expect((await saveStartingPoint(data)).saved).toBe(true);
    expect(readdirSync(outside).sort()).toEqual(['objects']);
    expect(readdirSync(join(outside, 'objects'))).toEqual([]);
    vi.unstubAllEnvs();
    expect(execFileSync('git', ['log', '-1', '--format=%s'], { cwd: data, encoding: 'utf8' })).toMatch(/^Studio starting point: 1 server file/);
    expect(execFileSync('git', ['fsck', '--no-progress'], { cwd: data, encoding: 'utf8' })).toBe('');
  });
});

describe('D1: a folder Studio cannot read (Codex X-1)', () => {
  it('is a problem, not "nothing there": nothing is saved, and once it can be read the save works', async () => {
    const { project, data } = places();
    await makeDataFolder(project, data, process.platform);
    put(data, 'server-copy/mpmissions/m/db/types.xml', '<types/>\r\n');
    put(data, 'server-copy/mods/Locked/a.json', '{}');
    locked = join(data, 'server-copy', 'mods', 'Locked');
    const r = await saveStartingPoint(data);
    expect(r.saved).toBe(false);
    expect(r.found.problems.join(' ')).toMatch(/could not read the folder mods\\Locked/);
    expect(noHead(data)).toBe(true);
    locked = '';
    expect((await saveStartingPoint(data)).saved).toBe(true);
  });
});
