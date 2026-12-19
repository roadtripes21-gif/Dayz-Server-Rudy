// Step P2b (16 Dec 2026): two Windows fixes in the P2 tooling, proved on Linux by injecting the platform and the file reader.
//   F-194: git-rules must turn a Git Bash path (/c/Users/ed/repo) into C:\Users\ed\repo on Windows before asking git for the branch.
//   F-195: the no-write snapshot must retry a file that is locked (EBUSY, EPERM, EACCES) and say which file it could not read.
// WHAT THESE TESTS CANNOT PROVE: real Windows. They show the logic with the platform named 'win32' and a fake reader; they do not show what Windows,
// an antivirus scan or Git Bash really do. The Owner PC check in docs/reports/2026-12-16-step-p2b.md covers that.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
type Rules = {
  resolveDir: (dir: string, to: string, platform?: string) => string;
  check: (cmd: string, ps?: boolean, dir?: string, depth?: number, opts?: { platform?: string; branchOf?: (d: string) => string | null }) => string | null;
};
type NoWrite = {
  hashTree: (dir: string, io?: Io) => string;
  snapshot: (root: string, io?: Io) => Record<string, string>;
  trySnapshot: (root: string, io?: Io) => { snap: Record<string, string> | null; problem: string | null };
};
type Io = { read?: (f: string) => Buffer; sleep?: (ms: number) => void };
const rules = async () => (await import(pathToFileURL(join(root, 'scripts', 'git-rules.mjs')).href)) as Rules;
const noWrite = async () => (await import(pathToFileURL(join(root, 'scripts', 'checks', 'no-write.mjs')).href)) as NoWrite;
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const tree = (files: Record<string, string>) => { const d = mkdtempSync(join(tmpdir(), 'p2b-')); dirs.push(d); for (const [n, c] of Object.entries(files)) { mkdirSync(join(d, n, '..'), { recursive: true }); writeFileSync(join(d, n), c); } return d; };
const codeErr = (code: string) => Object.assign(new Error(`${code}: simulated`), { code });

describe('F-194: Git Bash paths on Windows (platform injected)', () => {
  it.each([
    ['/c/Users/ed/repo', 'C:\\Users\\ed\\repo'],
    ['/C/Users/ed/repo', 'C:\\Users\\ed\\repo'],
    ['/d/games/dayz', 'D:\\games\\dayz'],
    ['/c/Users/Ed Smith/my repo', 'C:\\Users\\Ed Smith\\my repo'],
    ['/c', 'C:\\'],
    ['/c/', 'C:\\'],
    ['/mnt/c/Users/ed/repo', 'C:\\Users\\ed\\repo'],
    ['/c/Users\\ed/repo', 'C:\\Users\\ed\\repo'],
  ])('on win32 %s becomes %s', async (to, want) => { expect((await rules()).resolveDir('C:\\work', to, 'win32')).toBe(want); });
  it('a normal Windows path is unchanged, and a relative one is joined to the current folder', async () => {
    const m = await rules();
    expect(m.resolveDir('C:\\work', 'C:\\x', 'win32')).toBe('C:\\x');
    expect(m.resolveDir('C:\\work', 'D:\\x\\y', 'win32')).toBe('D:\\x\\y');
    expect(m.resolveDir('C:\\work', 'sub\\dir', 'win32')).toBe('C:\\work\\sub\\dir');
    expect(m.resolveDir('C:\\work', '..', 'win32')).toBe('C:\\');
  });
  it('a word that only starts like a drive letter is not turned into one', async () => {
    const m = await rules();
    expect(m.resolveDir('C:\\work', '/cat/x', 'win32')).not.toMatch(/^C:\\at/);
    expect(m.resolveDir('C:\\work', '/mnt/cx/y', 'win32')).not.toMatch(/^C:\\x/);
  });
  it('on Linux a Linux path is unchanged, and /c/x is NOT treated as a drive', async () => {
    const m = await rules();
    expect(m.resolveDir('/home/u', '/c/x', 'linux')).toBe('/c/x');
    expect(m.resolveDir('/home/u', '/home/u/repo', 'linux')).toBe('/home/u/repo');
    expect(m.resolveDir('/home/u', 'sub', 'linux')).toBe('/home/u/sub');
  });
  it('the default platform is the real one', async () => { const m = await rules(); expect(m.resolveDir('/home/u', '/c/x')).toBe(process.platform === 'win32' ? 'C:\\x' : '/c/x'); });

  const seen = (platform: string, cmd: string, start = 'C:\\work') => { const asked: string[] = []; const why = rules().then((m) => m.check(cmd, false, start, 0, { platform, branchOf: (d) => { asked.push(d); return 'main'; } })); return why.then((w) => ({ why: w, asked })); };
  it('cd /c/Users/ed/repo then git push on main: the branch is asked for C:\\Users\\ed\\repo and the push is refused', async () => {
    const r = await seen('win32', 'cd /c/Users/ed/repo && git push origin HEAD');
    expect(r.asked).toEqual(['C:\\Users\\ed\\repo']);
    expect(r.why).toMatch(/main/);
  });
  it('git -C /c/Users/ed/repo push (no branch named) on main is refused, with the converted path', async () => {
    const r = await seen('win32', 'git -C /c/Users/ed/repo push');
    expect(r.asked).toEqual(['C:\\Users\\ed\\repo']);
    expect(r.why).toMatch(/main/);
  });
  it('a path with spaces in quotes after cd is converted too', async () => {
    const r = await seen('win32', 'cd "/c/Users/Ed Smith/my repo" && git push');
    expect(r.asked).toEqual(['C:\\Users\\Ed Smith\\my repo']);
    expect(r.why).toMatch(/main/);
  });
  it('inside bash -c the converted path is used as well', async () => {
    const r = await seen('win32', `bash -c "cd /c/Users/ed/repo && git push origin HEAD"`);
    expect(r.asked).toEqual(['C:\\Users\\ed\\repo']);
    expect(r.why).toMatch(/main/);
  });
  it('a normal C:\\x path is passed on unchanged', async () => {
    const r = await seen('win32', 'git -C C:\\x\\repo push');
    expect(r.asked).toEqual(['C:\\x\\repo']);
  });
  it('on Linux the same words are not converted', async () => {
    const r = await seen('linux', 'cd /c/Users/ed/repo && git push', '/home/u');
    expect(r.asked).toEqual(['/c/Users/ed/repo']);
  });
  it('a push of a named branch is not affected, and the hook still allows it', async () => {
    const m = await rules();
    expect(m.check('cd /c/x && git push -u origin claude/step', false, 'C:\\work', 0, { platform: 'win32', branchOf: () => 'claude/step' })).toBeNull();
  });
});

describe('F-195: the no-write snapshot retries a locked file', () => {
  const noSleep = () => { const waits: number[] = []; return { waits, sleep: (ms: number) => { waits.push(ms); } }; };
  it('a read that fails twice with EBUSY and then works gives the same hash as a normal read', async () => {
    const m = await noWrite(); const d = tree({ 'a.txt': 'one', 'sub/b.txt': 'two' });
    const want = m.hashTree(d);
    let calls = 0; const s = noSleep();
    const read = (f: string) => { if (f.endsWith('a.txt') && calls++ < 2) throw codeErr('EBUSY'); return Buffer.from(f.endsWith('a.txt') ? 'one' : 'two'); };
    expect(m.hashTree(d, { read, sleep: s.sleep })).toBe(want);
    expect(calls).toBe(3);
    expect(s.waits.length).toBe(2);
  });
  it.each(['EBUSY', 'EPERM', 'EACCES'])('%s is retried', async (code) => {
    const m = await noWrite(); const d = tree({ 'a.txt': 'x' }); let calls = 0; const s = noSleep();
    m.hashTree(d, { read: () => { if (calls++ < 1) throw codeErr(code); return Buffer.from('x'); }, sleep: s.sleep });
    expect(calls).toBe(2);
  });
  it('a read that always fails is tried 5 times, with a wait that grows, and then reports the file by name', async () => {
    const m = await noWrite(); const d = tree({ 'locked.sqlite-wal': 'x' }); let calls = 0; const s = noSleep();
    expect(() => m.hashTree(d, { read: () => { calls++; throw codeErr('EBUSY'); }, sleep: s.sleep })).toThrow(/locked\.sqlite-wal/);
    expect(calls).toBe(5);
    expect(s.waits.length).toBe(4);
    expect(s.waits[0]).toBe(100);
    for (let i = 1; i < s.waits.length; i++) expect(s.waits[i]).toBeGreaterThan(s.waits[i - 1]!);
  });
  it('ENOENT is not retried', async () => {
    const m = await noWrite(); const d = tree({ 'a.txt': 'x' }); let calls = 0; const s = noSleep();
    m.hashTree(d, { read: () => { calls++; throw codeErr('ENOENT'); }, sleep: s.sleep });
    expect(calls).toBe(1);
    expect(s.waits).toEqual([]);
  });
  it('a file that vanishes while it is read counts as a change, not as a crash', async () => {
    const m = await noWrite(); const d = tree({ 'a.txt': 'x' });
    const before = m.hashTree(d);
    expect(m.hashTree(d, { read: () => { throw codeErr('ENOENT'); }, sleep: () => {} })).not.toBe(before);
  });
  it('another error (not a lock) is not retried and is not hidden', async () => {
    const m = await noWrite(); const d = tree({ 'a.txt': 'x' }); let calls = 0;
    expect(() => m.hashTree(d, { read: () => { calls++; throw codeErr('EIO'); }, sleep: () => {} })).toThrow(/EIO/);
    expect(calls).toBe(1);
  });
  it('snapshot passes the reader to server-copy/ and to the facts database file', async () => {
    const m = await noWrite(); const d = tree({ 'server-copy/a.xml': 'x', 'studio/item-facts.sqlite': 'db' }); const names: string[] = [];
    m.snapshot(d, { read: (f) => { names.push(f.replace(/\\/g, '/').split('/').slice(-2).join('/')); return Buffer.from('x'); }, sleep: () => {} });
    expect(names.sort()).toEqual(['server-copy/a.xml', 'studio/item-facts.sqlite']);
  });
  it('trySnapshot turns an unreadable file into a clear problem instead of throwing, and works normally otherwise', async () => {
    const m = await noWrite(); const d = tree({ 'server-copy/a.xml': 'x', 'studio/item-facts.sqlite': 'db' });
    const bad = m.trySnapshot(d, { read: () => { throw codeErr('EBUSY'); }, sleep: () => {} });
    expect(bad.snap).toBeNull();
    expect(bad.problem).toMatch(/could not read/i);
    expect(bad.problem).toMatch(/a\.xml|item-facts\.sqlite/);
    expect(bad.problem).toMatch(/EBUSY/);
    const ok = m.trySnapshot(d);
    expect(ok.problem).toBeNull();
    expect(ok.snap).toEqual(m.snapshot(d));
  });
  it('the real wait really waits (a sync sleep, no busy loop of zero)', async () => {
    const m = await noWrite(); const d = tree({ 'a.txt': 'x' }); let calls = 0; const t = Date.now();
    m.hashTree(d, { read: () => { if (calls++ < 1) throw codeErr('EBUSY'); return Buffer.from('x'); } });
    expect(Date.now() - t).toBeGreaterThanOrEqual(90);
  });
});
