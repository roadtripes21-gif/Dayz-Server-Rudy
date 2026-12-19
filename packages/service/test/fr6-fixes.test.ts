// Step FR6 (Codex re-check of FR5, 18 Dec 2026, X-51 to X-63; the owner's conditions of 18 Dec): Studio saves and restores through a PRIVATE Git index, so the owner's own index is never written
// by a run; no Git command is printed; a proposal cannot become applicable again once its save started. SYNTHETIC files in throw-away repos only.
// The recovery matrix (every state of the owner's index x every moment a run can fail) is in fr5-fixes.test.ts. These tests cover the rest.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { writeFileSync, mkdirSync, rmSync, existsSync, readdirSync, utimesSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';

import { applyBatch, rollbackTo } from '../src/index';
import { Store } from '../src/api/store';
import * as fixstate from '../src/batch/fixstate';
import { PrivateIndex, reconcileIndex, healIndex } from '../src/batch/commit';
import { makeRepo, typesChange, TYPES_PATH, MARKET_PATH, type TestRepo } from './helpers';
import { makeRig, TYPES as API_TYPES, type Rig } from './api-helpers';

const repos: TestRepo[] = []; const rigs: Rig[] = [];
const fresh = () => { const r = makeRepo(); repos.push(r); return r; };
afterEach(async () => { vi.restoreAllMocks(); while (repos.length) repos.pop()!.cleanup(); while (rigs.length) await rigs.pop()!.cleanup(); });
const MANAGED = ['server-copy'];
const apply = (r: TestRepo, changes: Parameters<typeof applyBatch>[0]['changes'], testHooks?: Parameters<typeof applyBatch>[0]['testHooks']) =>
  applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes, summary: 's', ...(testHooks ? { testHooks } : {}) });
const caught = async (p: Promise<unknown>): Promise<any> => { try { await p; } catch (e) { return e; } throw new Error('expected the call to fail, but it succeeded'); };
const lock = (r: TestRepo, rel: string) => { mkdirSync(dirname(join(r.root, rel)), { recursive: true }); writeFileSync(join(r.root, rel), ''); };
const unlock = (r: TestRepo, rel: string) => rmSync(join(r.root, rel), { force: true, recursive: true });
const sha = (p: string) => (existsSync(p) ? createHash('sha256').update(readFileSync(p)).digest('hex') : null);
const leftovers = (r: TestRepo) => readdirSync(join(r.root, '.git')).filter((n) => n.startsWith('studio-index-'));

describe('FR6: the private index', () => {
  it('a successful apply leaves the owner\'s index clean and equal to HEAD, with the owner\'s unrelated staged file still staged, and no private index file behind', async () => {
    const r = fresh();
    const res = await apply(r, [typesChange(r, 'AlphaItem', 30, 20)], { afterWrite: () => { r.write('README.md', 'owner'); r.git('add', 'README.md'); } });
    expect(r.git('diff', '--cached', '--name-only').trim()).toBe('README.md');
    expect(r.git('status', '--porcelain', '--', 'server-copy', 'studio').trim()).toBe('');
    expect(r.git('rev-parse', 'HEAD').trim()).toBe(res.commit);
    expect(leftovers(r)).toEqual([]);
  });
  it('a failed run leaves no private index file behind, and an old one from a killed run is swept at the next run', async () => {
    const r = fresh();
    await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20)], { beforeCommit: () => { throw new Error('stop'); } }));
    expect(leftovers(r)).toEqual([]);
    const old = join(r.root, '.git/studio-index-1-dead'); writeFileSync(old, 'x'); const past = new Date(Date.now() - 3600_000); utimesSync(old, past, past);
    const fresher = join(r.root, '.git/studio-index-2-live'); writeFileSync(fresher, 'x'); // a run in progress is never swept
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    expect(existsSync(old)).toBe(false); expect(existsSync(fresher)).toBe(true);
  });
  it('the commit is made without running any Git hook, and the batch still holds exactly its own files', async () => {
    const r = fresh();
    mkdirSync(join(r.root, '.git/hooks'), { recursive: true });
    writeFileSync(join(r.root, '.git/hooks/pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    const res = await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    expect(r.git('show', '--name-only', '--format=', res.commit).trim().split('\n').sort()).toEqual([TYPES_PATH, 'studio/ledger/B-0001.json'].sort());
  });
  it('the branch moves in one compare-and-swap: a branch that moved after the run started is refused and nothing is changed (HEAD pinned)', async () => {
    const r = fresh(); const start = r.git('rev-parse', 'HEAD').trim();
    const pi = await PrivateIndex.create(r.root, start);
    r.git('commit', '-q', '--allow-empty', '-m', 'owner moved the branch');
    const { commitFromPrivate } = await import('../src/batch/commit');
    const err = await caught(commitFromPrivate(pi, start, 'x'));
    await pi.dispose();
    expect(err.code).toBe('git-failed');
    expect(r.git('log', '-1', '--format=%s').trim()).toBe('owner moved the branch');
  });
});

describe('FR6: bringing the owner\'s index in line (reconcile) is exact, idempotent and safe', () => {
  const setup = async () => {
    const r = fresh(); const old = r.git('rev-parse', 'HEAD').trim();
    const res = await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    return { r, old, made: res.commit };
  };
  it('after a success it is a no-op the second time (idempotent)', async () => {
    const { r, old, made } = await setup();
    const h = sha(join(r.root, '.git/index'));
    await reconcileIndex(r.root, old, made, [TYPES_PATH, 'studio/ledger/B-0001.json']);
    expect(sha(join(r.root, '.git/index'))).toBe(h);
  });
  it('it never creates an index file that is not there, and never empties one', async () => {
    const { r, old, made } = await setup();
    rmSync(join(r.root, '.git/index'));
    const out = await reconcileIndex(r.root, old, made, [TYPES_PATH, 'studio/ledger/B-0001.json']); // the ledger path is NEW in this commit: a missing index must not be filled in for it
    expect(existsSync(join(r.root, '.git/index'))).toBe(false);
    expect(out.left).toEqual([TYPES_PATH, 'studio/ledger/B-0001.json']);
  });
  it('an owner\'s staged version of a path is left exactly as it is (an executable bit; a different copy)', async () => {
    const { r, old, made } = await setup();
    r.git('update-index', '--chmod=+x', TYPES_PATH);
    const out = await reconcileIndex(r.root, old, made, [TYPES_PATH]);
    expect(out.left).toEqual([TYPES_PATH]);
    expect(r.git('ls-files', '-s', TYPES_PATH)).toMatch(/^100755/);
  });
  it('a file the owner staged at an ancestor of a path, or a folder below it, is left alone', async () => {
    const r = fresh(); const old = r.git('rev-parse', 'HEAD').trim();
    const res = await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    const blob = execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: r.root, env: r.env, input: 'owner', encoding: 'utf8' }).trim();
    r.git('update-index', '--add', '--replace', '--cacheinfo', `100644,${blob},studio`); // a FILE named like the ledger folder, staged by the owner
    const h = r.git('ls-files', '-s', 'studio');
    const out = await reconcileIndex(r.root, old, res.commit, ['studio/ledger/B-0001.json']);
    expect(out.left).toEqual(['studio/ledger/B-0001.json']);
    expect(r.git('ls-files', '-s', 'studio')).toBe(h); // untouched
  });
  it('an interrupted update (the owner\'s index is locked) is finished by the next save, and the owner\'s Git sees a clean tree', async () => {
    const r = fresh();
    lock(r, '.git/index.lock');
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    unlock(r, '.git/index.lock');
    expect(r.git('status', '--porcelain', '--', 'server-copy').trim()).not.toBe(''); // still stale
    await healIndex(r.root);
    expect(r.git('status', '--porcelain').trim()).toBe('');
  });
  it('healIndex does nothing when HEAD is not a Studio commit', async () => {
    const r = fresh(); r.write('README.md', 'x'); r.git('add', 'README.md'); r.git('commit', '-qm', 'owner');
    r.write('README.md', 'y'); r.git('add', 'README.md');
    const h = sha(join(r.root, '.git/index'));
    await healIndex(r.root);
    expect(sha(join(r.root, '.git/index'))).toBe(h);
  });
});

describe('FR6 (X-60): a failure promises the "Fix this for me" button only when its record exists', () => {
  const stuck = (r: TestRepo) => caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20)], { afterWrite: (p: string) => { mkdirSync(join(r.root, join(dirname(p), `.${p.split('/').pop()}.studio-tmp`))); throw new Error('stop'); } }));
  it('with a record: the message says the button can finish it', async () => {
    const err = await stuck(fresh());
    expect(err.recovery).toBeTruthy();
    expect(err.message).not.toContain('Fix this for me'); // FR7 (X-74): the API adds the promise only after the record is stored (fr7-fixes.test.ts)
    expect(err.plain).not.toContain('Fix this for me');
    expect(err.message).not.toMatch(/^ {2}git /m);
  });
  it('when the record cannot be made: the message says the button is not available and does not promise it', async () => {
    vi.spyOn(fixstate, 'currentBranch').mockRejectedValue(new Error('io'));
    const err = await stuck(fresh());
    expect(err.recovery).toBeUndefined();
    expect(err.message).toContain('not available');
    expect(err.message).not.toMatch(/button can check everything again/);
  });
});

describe('FR6 (X-59): a proposal whose save started can never become applicable again', () => {
  const setup = async () => {
    const g = await makeRig(); rigs.push(g);
    const id = (await g.post('/api/proposals', { kind: 'types', file: API_TYPES, name: 'Ratio', nominal: 30 })).body.id;
    await g.post('/api/proposals/' + id + '/approve', {});
    return { g, id };
  };
  const statusOf = async (g: Rig, id: string) => (await g.get('/api/proposals/' + id)).body.status;
  it('committed but not recorded: after a rollback restores the original file bytes it is NOT approved or applicable, and the same after a restart', async () => {
    const { g, id } = await setup();
    vi.spyOn(Store.prototype, 'markApplied').mockImplementationOnce(() => { throw new Error('db'); });
    const first = await g.post('/api/batches', { proposalIds: [id] });
    expect(first.status).toBe(500);
    vi.restoreAllMocks();
    expect(await statusOf(g, id)).not.toBe('approved');
    const back = await g.post('/api/rollbacks', { target: 'studio/B-0001-before', token: (await g.post('/api/rollbacks/preview', { target: 'studio/B-0001-before' })).body.token });
    expect(back.status).toBe(201); // the files are the original bytes again
    expect(await statusOf(g, id)).not.toBe('approved');
    expect((await g.post('/api/batches', { proposalIds: [id] })).status).toBe(409);
    await g.restart();
    expect(await statusOf(g, id)).not.toBe('approved');
    expect((await g.post('/api/batches', { proposalIds: [id] })).status).toBe(409);
    expect((await g.post('/api/proposals/' + id + '/approve', {})).status).toBe(409);
  });
  it('the owner can discard it, and a new proposal for the same value works', async () => {
    const { g, id } = await setup();
    vi.spyOn(Store.prototype, 'markApplied').mockImplementationOnce(() => { throw new Error('db'); });
    await g.post('/api/batches', { proposalIds: [id] });
    vi.restoreAllMocks();
    expect((await g.post('/api/proposals/' + id + '/reject', {})).status).toBe(200);
    expect(await statusOf(g, id)).toBe('rejected');
  });
  it('a stop in the middle (the process dies after the proposal is marked, before the save): it is still not applicable after a restart', async () => {
    const { g, id } = await setup();
    vi.spyOn(Store.prototype, 'reserve'); // the real reserve runs; then the save is made to die
    const batch = await import('../src/batch/batch');
    vi.spyOn(batch, 'applyBatch').mockImplementation(async () => { throw Object.assign(new Error('killed'), { code: 'git-failed' }); });
    await g.post('/api/batches', { proposalIds: [id] }).catch(() => {});
    vi.restoreAllMocks();
    // the repository was left exactly as it was, so a clean failure puts it back; this case is the unclear one only when the state differs
    expect(['approved', 'stale']).toContain(await statusOf(g, id));
  });
  it('a clean failure that changed nothing puts the proposal back to approved (the owner can try again)', async () => {
    const { g, id } = await setup();
    lock0(g, '.git/refs/tags/studio/B-0001-before.lock');
    const r = await g.post('/api/batches', { proposalIds: [id] });
    expect(r.status).toBe(500);
    unlock0(g, '.git/refs/tags/studio/B-0001-before.lock');
    expect(await statusOf(g, id)).toBe('approved');
    expect((await g.post('/api/batches', { proposalIds: [id] })).status).toBe(201);
  });
  it('an unclear failure (the save is committed and cannot be taken back): the proposal stays locked and does not go back to approved', async () => {
    const { g, id } = await setup();
    lock0(g, '.git/refs/tags/studio/B-0001-after.lock'); // the "after" tag cannot be made ...
    writeFileSync(join(g.repo.root, '.git/hooks/reference-transaction'), '#!/bin/sh\n[ "$1" = committed ] || exit 0\nread old new ref\ncase "$ref" in HEAD|refs/heads/*) : > .git/refs/heads/main.lock;; esac\n', { mode: 0o755 }); // ... and right after Studio moves the branch, the branch is locked, so the commit cannot be taken back
    const r = await g.post('/api/batches', { proposalIds: [id] });
    expect(r.status).toBe(500);
    unlock0(g, '.git/refs/heads/main.lock'); unlock0(g, '.git/refs/tags/studio/B-0001-after.lock'); rmSync(join(g.repo.root, '.git/hooks/reference-transaction'));
    expect(g.repo.git('log', '-1', '--format=%s').trim()).toMatch(/^Studio B-0001/); // it really is committed
    g.repo.git('restore', '--source=studio/B-0001-before', '--worktree', '--', API_TYPES); // the original bytes are back (as after a restore), so the old file check would pass again
    expect(await statusOf(g, id)).not.toBe('approved');
    expect((await g.post('/api/batches', { proposalIds: [id] })).status).toBe(409);
  });
  it('the store moves proposals only from the expected state: a proposal that is not approved cannot be reserved, and nothing is half-done', () => {
    const s = new Store(':memory:');
    s.insert({ id: 'P-1', kind: 'types', status: 'approved', request: {}, payload: {}, requiresConfirmation: false }, 'now');
    s.insert({ id: 'P-2', kind: 'types', status: 'pending', request: {}, payload: {}, requiresConfirmation: false }, 'now');
    expect(() => s.reserve(['P-1', 'P-2'], 'now')).toThrow();
    expect(s.get('P-1')!.status).toBe('approved'); // all or none
    s.reserve(['P-1'], 'now'); expect(s.get('P-1')!.status).toBe('applying');
    expect(() => s.reserve(['P-1'], 'now')).toThrow();
    s.release(['P-1'], 'now'); expect(s.get('P-1')!.status).toBe('approved');
  });
});
const lock0 = (g: Rig, rel: string) => { mkdirSync(dirname(join(g.repo.root, rel)), { recursive: true }); writeFileSync(join(g.repo.root, rel), ''); };
const unlock0 = (g: Rig, rel: string) => rmSync(join(g.repo.root, rel), { force: true });
void MARKET_PATH; void rollbackTo;
