// Step FR9 (Codex FR8 re-check of 18 Dec 2026: X-86, X-96, X-97; Ed approved FR9 the same day). SYNTHETIC files in throw-away repos only.
// Each test is Codex's own reproduction, asserting the SAFE result.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { writeFileSync, mkdirSync, rmSync, existsSync, readFileSync, utimesSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';

import { applyBatch, rollbackTo, previewRollback, previewFix, fixFromSnapshot } from '../src/index';
import { Store } from '../src/api/store';
import * as G from '../src/batch/git';
import { healIndex, pendingStaging, clearPending } from '../src/batch/commit';
import { makeRepo, typesChange, TYPES_PATH, MARKET_PATH, type TestRepo } from './helpers';
import { makeRig, TYPES as API_TYPES, type Rig } from './api-helpers';

const repos: TestRepo[] = []; const rigs: Rig[] = [];
const fresh = () => { const r = makeRepo(); repos.push(r); return r; };
afterEach(async () => { vi.restoreAllMocks(); while (repos.length) repos.pop()!.cleanup(); while (rigs.length) await rigs.pop()!.cleanup(); });
const MANAGED = ['server-copy'];
const save = (r: TestRepo, hooks: Parameters<typeof applyBatch>[0]['testHooks'] = {}) =>
  applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [typesChange(r, 'AlphaItem', 30, 20)], summary: 's', testHooks: hooks });
const back = (r: TestRepo, hooks: Parameters<typeof rollbackTo>[0]['testHooks'] = {}) =>
  rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before', testHooks: hooks });
const caught = async (p: Promise<unknown>): Promise<any> => { try { await p; } catch (e) { return e; } throw new Error('expected the call to fail, but it succeeded'); };
const lock = (r: TestRepo, rel: string) => { mkdirSync(dirname(join(r.root, rel)), { recursive: true }); writeFileSync(join(r.root, rel), ''); };
const unlock = (r: TestRepo, rel: string) => rmSync(join(r.root, rel), { force: true, recursive: true });
const sha = (p: string) => (existsSync(p) ? createHash('sha256').update(readFileSync(p)).digest('hex') : null);
const head = (r: TestRepo) => r.git('rev-parse', 'HEAD').trim();
const staged = (r: TestRepo) => r.git('diff', '--cached', '--name-only').trim();
const text = (r: TestRepo, p: string) => Buffer.from(r.read(p)).toString();
const tagList = (r: TestRepo) => r.git('tag', '--list', 'studio/*').trim().split('\n').filter(Boolean);
const REF = 'refs/studio/pending-staging';
const leaveNote = async (r: TestRepo) => { lock(r, '.git/index.lock'); const res = await save(r); unlock(r, '.git/index.lock'); return res; }; // a genuine unfinished staging update

describe('FR9 (X-86): a staging update that was finished is never replayed because its note could not be removed', () => {
  it('Codex\'s full reproduction: the note removal fails, the lock clears, the owner stages a reversal, a restore preview is opened: the reversal stays staged', async () => {
    const r = fresh();
    const real = G.git;
    vi.spyOn(G, 'git').mockImplementation(async (a, b, c) => { if (b[0] === 'update-ref' && b[1] === '-d' && b[2] === REF) lock(r, `.git/${REF}.lock`); return real(a, b, c); });
    await save(r);
    vi.restoreAllMocks(); unlock(r, `.git/${REF}.lock`);
    expect(await pendingStaging(r.root)).not.toBeNull();
    r.git('restore', '--staged', '--source=HEAD^', TYPES_PATH); // the owner's deliberate staged reversal
    expect(staged(r)).toBe(TYPES_PATH);
    await previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' });
    expect(staged(r)).toBe(TYPES_PATH);
    expect(await pendingStaging(r.root)).toBeNull(); // the leftover note itself is tidied away
  }, 30000);
});

describe('FR9 (X-96): "no note" only when its absence is proven', () => {
  it('a broken note (real Git: exit 1, nothing printed, a warning): not "no note"; heal and removal do not report success; the staging stays unfinished', async () => {
    const r = fresh();
    await leaveNote(r);
    const before = staged(r);
    expect(before).not.toBe('');
    r.write(`.git/${REF}`, 'bad\n');
    expect((await G.git(r.root, ['rev-parse', '-q', '--verify', REF], { allowFail: true })).code).toBe(1);
    await expect(pendingStaging(r.root)).rejects.toThrow();
    expect(await healIndex(r.root)).toBe(false);
    expect(await clearPending(r.root)).toBe(false);
    expect(staged(r)).toBe(before);
    expect(existsSync(join(r.root, '.git', REF))).toBe(true);
  }, 30000);
  it('an unreadable note (Git answers exit 1 with nothing printed, as Codex saw for a file it may not read; the same answer on Windows): not "no note"', async () => {
    const r = fresh();
    const res = await leaveNote(r);
    const real = G.git;
    vi.spyOn(G, 'git').mockImplementation(async (a, b, c) => (b[0] === 'rev-parse' && b.includes(REF) ? { code: 1, stdout: Buffer.alloc(0), stderr: '' } : real(a, b, c)));
    expect(await healIndex(r.root)).toBe(false);
    expect(await clearPending(r.root, res.commit)).toBe(false);
    vi.restoreAllMocks();
    expect(await pendingStaging(r.root)).toBe(res.commit);
    expect(await healIndex(r.root)).toBe(true);
    expect(staged(r)).toBe('');
  }, 30000);
  it('the note kept in packed-refs (after the owner\'s git gc), with the same unreadable answer: not "no note"', async () => {
    const r = fresh();
    const res = await leaveNote(r);
    r.git('pack-refs', '--all');
    expect(existsSync(join(r.root, '.git', REF))).toBe(false);
    const real = G.git;
    vi.spyOn(G, 'git').mockImplementation(async (a, b, c) => (b[0] === 'rev-parse' && b.includes(REF) ? { code: 1, stdout: Buffer.alloc(0), stderr: '' } : real(a, b, c)));
    expect(await healIndex(r.root)).toBe(false);
    vi.restoreAllMocks();
    expect(await pendingStaging(r.root)).toBe(res.commit);
  }, 30000);
  it('no note at all is still "no note" (an ordinary save after a finished one works)', async () => {
    const r = fresh();
    await save(r);
    expect(await pendingStaging(r.root)).toBeNull();
    expect(await healIndex(r.root)).toBe(true);
  }, 30000);
});

describe('FR9 (X-97): "Fix this for me" never reports success while the failed run\'s note is left', () => {
  it('Codex\'s reproduction: the note lock is still held through the fix: the fix says so and keeps its record; once Git is free, Fix again finishes', async () => {
    const r = fresh();
    await save(r);
    const a = '.git/refs/tags/studio/R-0001-after.lock'; const b = '.git/refs/heads/main.lock'; const c = `.git/${REF}.lock`;
    lock(r, a);
    const err = await caught(back(r, { beforeTagRetry: () => { lock(r, b); lock(r, c); } }));
    unlock(r, a); unlock(r, b);
    const o = { repoRoot: r.root, managedRoots: MANAGED };
    const v = await previewFix(o, err.recovery);
    const f = await caught(fixFromSnapshot(o, err.recovery, v.token));
    expect(f.code).toBe('restore-failed');
    expect(f.message).toMatch(/note/);
    expect(f.recovery).toBeTruthy();
    unlock(r, c);
    const v2 = await previewFix(o, err.recovery);
    await fixFromSnapshot(o, err.recovery, v2.token);
    expect(await pendingStaging(r.root)).toBeNull();
    expect(staged(r)).toBe('');
  }, 60000);
});

describe('FR9 (windows-premortem): a note that Windows holds for a moment is read again before a save is refused', () => {
  it('the first read of the note gets no answer (antivirus holding it), the next one does: the unfinished update is still finished', async () => {
    const r = fresh();
    await leaveNote(r);
    const real = G.git; let misses = 1;
    vi.spyOn(G, 'git').mockImplementation(async (a, b, c) => { if (b[0] === 'rev-parse' && b.includes(REF) && misses > 0) { misses--; return { code: 255, stdout: Buffer.alloc(0), stderr: '' }; } return real(a, b, c); });
    expect(await healIndex(r.root)).toBe(true);
    expect(staged(r)).toBe('');
    expect(await pendingStaging(r.root)).toBeNull();
  }, 30000);
});
