// FR9 follow-up (Codex FR9 re-check of 18 Dec 2026: X-99 and the folder case of X-96; Ed agreed the two small fixes the same day). SYNTHETIC files in throw-away repos only.
// The container that runs these tests may run as root, where a real "permission denied" never happens. So the folder that cannot be looked into is simulated
// exactly as the operating system answers for it (Codex saw these answers as a non-root user): Git says "exit 1, nothing printed" for the ref, Node's existsSync
// says false, and lstat fails with EACCES. When the tests run as a normal user, the real folder permission is used as well.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { writeFileSync, mkdirSync, rmSync, chmodSync } from 'node:fs';
import { join, dirname, sep } from 'node:path';

const denied = { part: null as string | null };
const isDenied = (p: unknown) => denied.part !== null && String(p).split(/[\\/]/).join(sep).includes(denied.part);
const eacces = (p: unknown) => Object.assign(new Error(`EACCES: permission denied, lstat '${String(p)}'`), { code: 'EACCES' });
vi.mock('node:fs', async (orig) => {
  const real = await orig<typeof import('node:fs')>();
  return { ...real, existsSync: (p: Parameters<typeof real.existsSync>[0]) => (isDenied(p) ? false : real.existsSync(p)) };
});
vi.mock('node:fs/promises', async (orig) => {
  const real = await orig<typeof import('node:fs/promises')>();
  return {
    ...real,
    lstat: ((p: string, ...rest: unknown[]) => (isDenied(p) ? Promise.reject(eacces(p)) : (real.lstat as (...a: unknown[]) => unknown)(p, ...rest))) as typeof real.lstat,
    stat: ((p: string, ...rest: unknown[]) => (isDenied(p) ? Promise.reject(eacces(p)) : (real.stat as (...a: unknown[]) => unknown)(p, ...rest))) as typeof real.stat,
    readFile: ((p: string, ...rest: unknown[]) => (isDenied(p) ? Promise.reject(eacces(p)) : (real.readFile as (...a: unknown[]) => unknown)(p, ...rest))) as typeof real.readFile,
  };
});

import { applyBatch, previewRollback } from '../src/index';
import * as G from '../src/batch/git';
import { healIndex, pendingStaging, clearPending } from '../src/batch/commit';
import { makeRepo, typesChange, TYPES_PATH, type TestRepo } from './helpers';

const repos: TestRepo[] = [];
const fresh = () => { const r = makeRepo(); repos.push(r); return r; };
afterEach(() => { denied.part = null; vi.restoreAllMocks(); while (repos.length) repos.pop()!.cleanup(); });
const MANAGED = ['server-copy'];
const save = (r: TestRepo) => applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [typesChange(r, 'AlphaItem', 30, 20)], summary: 's' });
const caught = async (p: Promise<unknown>): Promise<any> => { try { await p; } catch (e) { return e; } throw new Error('expected the call to fail, but it succeeded'); };
const lock = (r: TestRepo, rel: string) => { mkdirSync(dirname(join(r.root, rel)), { recursive: true }); writeFileSync(join(r.root, rel), ''); };
const unlock = (r: TestRepo, rel: string) => rmSync(join(r.root, rel), { force: true, recursive: true });
const staged = (r: TestRepo) => r.git('diff', '--cached', '--name-only').trim();
const REF = 'refs/studio/pending-staging';
const DONE = 'refs/studio/staging-done';
const STUDIO_DIR = join('.git', 'refs', 'studio');
const leaveNote = async (r: TestRepo) => { lock(r, '.git/index.lock'); const res = await save(r); unlock(r, '.git/index.lock'); return res; }; // a genuine unfinished staging update
/** The folder .git/refs/studio cannot be looked into: what Git and Node answer for a ref inside it. */
const denyStudioFolder = (r: TestRepo) => {
  denied.part = join(r.root, STUDIO_DIR);
  const real = G.git;
  vi.spyOn(G, 'git').mockImplementation(async (a, b, c) => (b[0] === 'rev-parse' && (b.includes(REF) || b.includes(DONE)) ? { code: 1, stdout: Buffer.alloc(0), stderr: '' } : real(a, b, c)));
};
const allow = () => { denied.part = null; vi.restoreAllMocks(); };

describe('FR9 follow-up (X-96): a Studio folder that cannot be looked into is not "no note"', () => {
  it('Codex\'s reproduction: a genuine unfinished note, then .git/refs/studio cannot be looked into: heal and removal do not report success; the note and the unfinished staging stay', async () => {
    const r = fresh();
    const res = await leaveNote(r);
    const before = staged(r);
    expect(before).not.toBe('');
    denyStudioFolder(r);
    expect(await healIndex(r.root)).toBe(false);
    expect(await clearPending(r.root)).toBe(false);
    await expect(pendingStaging(r.root)).rejects.toThrow();
    allow();
    expect(await pendingStaging(r.root)).toBe(res.commit);
    expect(staged(r)).toBe(before);
    if (process.getuid && process.getuid() !== 0) { // a normal user: the real folder permission as well
      const d = join(r.root, STUDIO_DIR);
      chmodSync(d, 0);
      try { expect(await healIndex(r.root)).toBe(false); expect(await clearPending(r.root)).toBe(false); } finally { chmodSync(d, 0o700); }
      expect(await pendingStaging(r.root)).toBe(res.commit);
    }
    expect(await healIndex(r.root)).toBe(true); // once the folder can be read again, the update is finished as normal
    expect(staged(r)).toBe('');
  }, 60000);
  it('the same for the "staging done" record: a record that cannot be looked into is not "no record", so an unfinished note is not acted on', async () => {
    const r = fresh();
    await leaveNote(r);
    const before = staged(r);
    const real = G.git;
    denied.part = join(r.root, STUDIO_DIR, 'staging-done'); // only the record (the note itself is readable)
    vi.spyOn(G, 'git').mockImplementation(async (a, b, c) => (b[0] === 'rev-parse' && b.includes(DONE) ? { code: 1, stdout: Buffer.alloc(0), stderr: '' } : real(a, b, c)));
    writeFileSync(join(r.root, '.git', DONE), `${(await pendingStaging(r.root))!}\n`); // a real record that is there
    expect(await healIndex(r.root)).toBe(false);
    expect(staged(r)).toBe(before);
    allow();
  }, 60000);
  it('a missing folder or ref is still "no note" (an ordinary save after a finished one works)', async () => {
    const r = fresh();
    await save(r);
    expect(await pendingStaging(r.root)).toBeNull();
    expect(await healIndex(r.root)).toBe(true);
  }, 60000);
});

describe('FR9 follow-up (X-99): the refusal says what is really left', () => {
  it('Codex\'s "held" reproduction: staging finished and recorded, only Studio\'s note cannot be removed yet: the next save says the staging area is up to date and only the note is left', async () => {
    const r = fresh();
    const real = G.git;
    vi.spyOn(G, 'git').mockImplementation(async (a, b, c) => { if (b[0] === 'update-ref' && b[1] === '-d' && b[2] === REF) lock(r, `.git/${REF}.lock`); return real(a, b, c); });
    const first = await save(r);
    vi.restoreAllMocks(); // the note's lock stays held
    expect(first.stagingNote).toBeUndefined();
    expect(staged(r)).toBe('');
    const refused = await caught(save(r));
    expect(refused.code).toBe('staged-changes');
    expect(refused.message).toMatch(/staging area is up to date/);
    expect(refused.message).toMatch(/note/);
    expect(refused.message).not.toMatch(/has not finished updating/);
    unlock(r, `.git/${REF}.lock`);
    r.git('restore', '--staged', '--source=HEAD^', TYPES_PATH); // the owner's deliberate staged reversal survives a preview
    await previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' });
    expect(staged(r)).toBe(TYPES_PATH);
    expect(await pendingStaging(r.root)).toBeNull();
  }, 60000);
  it('a staging update that really is unfinished still says "has not finished"', async () => {
    const r = fresh();
    await leaveNote(r);
    lock(r, '.git/index.lock'); // Git's staging area is still busy, so the update cannot be finished
    const refused = await caught(save(r));
    unlock(r, '.git/index.lock');
    expect(refused.code).toBe('staged-changes');
    expect(refused.message).toMatch(/has not finished updating Git's staging area/);
  }, 60000);
});
