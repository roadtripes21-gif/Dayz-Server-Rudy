// Step R1 (rebuilt after the Codex review of 17 Dec 2026, X-1 to X-13): "Fix this for me" works only from the record Studio made of the failed run,
// touches exactly the recorded files and only while each is still in a state Studio left it in, and keeps the snapshot until everything is read back.
// Every test works in its own throw-away repo (SYNTHETIC files). No test touches server-copy/ of the real project.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { existsSync, writeFileSync, mkdirSync, rmSync, symlinkSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';

const mock = vi.hoisted(() => ({ run: null as null | (() => Promise<unknown>), orig: null as null | ((o: unknown) => Promise<unknown>) }));
vi.mock('../src/batch/batch', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../src/batch/batch')>();
  mock.orig = orig.applyBatch as never;
  return { ...orig, applyBatch: async (o: Parameters<typeof orig.applyBatch>[0]) => { if (mock.run) throw await mock.run(); return orig.applyBatch(o); } };
});

import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { applyBatch, rollbackTo, previewFix, fixFromSnapshot, withRecovery, nextId, readLedgerRecords, BatchError, type FailureRecord } from '../src/index';
import { makeRepo, typesChange, priceChange, TYPES_PATH, MARKET_PATH, type TestRepo } from './helpers';
import { makeRig, TYPES as API_TYPES, type Rig } from './api-helpers';

const repos: TestRepo[] = []; const rigs: Rig[] = [];
const fresh = () => { const r = makeRepo(); repos.push(r); return r; };
afterEach(async () => { mock.run = null; while (repos.length) repos.pop()!.cleanup(); while (rigs.length) await rigs.pop()!.cleanup(); });
const MANAGED = ['server-copy'];
const apply = (r: TestRepo, changes: Parameters<typeof applyBatch>[0]['changes'], testHooks?: Parameters<typeof applyBatch>[0]['testHooks']) =>
  applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes, summary: 's', ...(testHooks ? { testHooks } : {}) });
const rollback = (r: TestRepo, target: string, testHooks?: unknown) =>
  rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target, ...(testHooks ? { testHooks } : {}) } as Parameters<typeof rollbackTo>[0]);
const opts = (r: TestRepo, testHooks?: { beforeReset?: () => void | Promise<void>; afterReset?: () => void | Promise<void> }) => ({ repoRoot: r.root, managedRoots: MANAGED, ...(testHooks ? { testHooks } : {}) });
const tags = (r: TestRepo) => r.git('tag', '--list', 'studio/*').trim().split('\n').filter(Boolean);
const caught = async (p: Promise<unknown>): Promise<any> => { try { await p; } catch (e) { return e; } throw new Error('expected the call to fail, but it succeeded'); };
const lock = (r: TestRepo, rel: string) => { mkdirSync(dirname(join(r.root, rel)), { recursive: true }); writeFileSync(join(r.root, rel), ''); };
const unlock = (r: TestRepo, rel: string) => rmSync(join(r.root, rel), { force: true, recursive: true });
const execBlob = (r: TestRepo, commit: string, path: string): Buffer => execFileSync('git', ['cat-file', 'blob', `${commit}:${path}`], { cwd: r.root, env: r.env });
const tmpOf = (p: string) => join(dirname(p), `.${p.split('/').pop()}.studio-tmp`).split('\\').join('/'); // paths are shown with forward slashes, as Git writes them
const usable = (r: TestRepo) => { expect(r.git('diff', '--cached', '--name-only').trim()).toBe(''); expect(r.git('status', '--porcelain').trim()).toBe(''); };
const preview = (r: TestRepo, rec: FailureRecord) => previewFix(opts(r), rec);
/** The owner's two steps: look at the preview, then press "Fix now" with its token. */
const fix = async (r: TestRepo, rec: FailureRecord, hooks?: { beforeReset?: () => void | Promise<void>; afterReset?: () => void | Promise<void> }) => fixFromSnapshot(opts(r, hooks), rec, (await preview(r, rec)).token);

/** A batch whose files could not be put back: the tmp name is blocked by a folder, so the restore write fails. Returns the failure with its record. */
async function stuckBatch(r: TestRepo, blocker: (full: string) => void = (full) => mkdirSync(full)) {
  const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')], { afterWrite: (p: string) => { blocker(join(r.root, tmpOf(p))); throw new Error('stop'); } }));
  expect(err.code).toBe('restore-failed');
  const rec = err.recovery as FailureRecord;
  expect(rec?.id).toBe('B-0001');
  return { err, rec };
}
async function stuckRollback(r: TestRepo) {
  await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
  await apply(r, [typesChange(r, 'AlphaItem', 40, 25, 'P-2')]);
  const bytes = Array.from(r.read(TYPES_PATH)); const head = r.git('rev-parse', 'HEAD').trim();
  // FR6: the rollback's commit exists, but its "after" tag cannot be made and the branch cannot be moved back: files and HEAD both need the fix
  lock(r, '.git/refs/tags/studio/R-0001-after.lock');
  const err = await caught(rollback(r, 'studio/B-0001-after', { beforeTagRetry: () => lock(r, '.git/refs/heads/main.lock') }));
  unlock(r, '.git/refs/tags/studio/R-0001-after.lock'); unlock(r, '.git/refs/heads/main.lock');
  return { err, rec: err.recovery as FailureRecord, bytes, head };
}

describe('R1: a failed run records what it touched', () => {
  it('a failed apply carries a record of its files, snapshot commit and plain message (no terminal commands)', async () => {
    const r = fresh();
    const { err, rec } = await stuckBatch(r);
    expect(rec.kind).toBe('batch');
    expect(rec.files.map((f) => f.path)).toEqual([TYPES_PATH]);
    expect(rec.files[0]!.snapshotOid).toMatch(/^[0-9a-f]{40}$/); expect(rec.files[0]!.runOid).toMatch(/^[0-9a-f]{40}$/);
    expect(rec.preHead).toBe(r.git('rev-parse', 'studio/B-0001-before').trim());
    expect(rec.plain).toContain('could not put everything back');
    expect(rec.plain).not.toMatch(/terminal|git restore|git tag/);
    expect(err.message).not.toMatch(/^ {2}git /m); // FR6: no terminal command is printed any more
    expect(err.message).not.toContain('Fix this for me'); // FR7 (X-74): the library only records; the API promises the button once the database has stored the record (fr7-fixes.test.ts)
  });
  it('a failed rollback carries a record too', async () => {
    const r = fresh();
    const { rec } = await stuckRollback(r);
    expect(rec.id).toBe('R-0001'); expect(rec.kind).toBe('rollback');
    expect(rec.files.map((f) => f.path)).toEqual([TYPES_PATH]);
  });
  it('when Git history has moved there is no record, so no fix is offered', async () => {
    const r = fresh();
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')], { afterWrite: (p: string) => { mkdirSync(join(r.root, tmpOf(p))); r.git('commit', '-q', '--allow-empty', '-m', 'someone else'); throw new Error('stop'); } }));
    expect(err.code).toBe('restore-failed');
    expect(err.recovery).toBeUndefined();
  });
  it('an ordinary git failure that cleaned up fully has no record either (no fix for what was already fixed)', async () => {
    const r = fresh();
    const { BatchError } = await import('../src/index');
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')], { afterWrite: () => { throw new BatchError('git-failed', 'git x failed'); } }));
    expect(err.code).toBe('git-failed'); expect(err.recovery).toBeUndefined();
  });
  it('an ordinary failure that cleaned up fully has no record', async () => {
    const r = fresh();
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')], { afterWrite: () => { throw new Error('stop'); } }));
    expect(err.recovery).toBeUndefined();
  });
});

describe('R1: Fix this for me after a failed apply', () => {
  it('previews the files, puts them back byte for byte, reads them back, deletes the snapshot, and the next apply works', async () => {
    const r = fresh();
    const original = Array.from(r.read(TYPES_PATH)); const head = r.git('rev-parse', 'HEAD').trim();
    const { rec } = await stuckBatch(r);
    const p = await preview(r, rec);
    expect(p.restore).toEqual([TYPES_PATH]); expect(p.remove).toEqual([]); expect(p.conflicts).toEqual([]);
    expect(Array.from(r.read(TYPES_PATH))).not.toEqual(original); // a preview changes nothing
    const res = await fix(r, rec);
    expect(res.restored).toEqual([TYPES_PATH]);
    expect(Array.from(r.read(TYPES_PATH))).toEqual(original);
    expect(tags(r)).toEqual([]); expect(r.git('rev-parse', 'HEAD').trim()).toBe(head);
    expect(existsSync(join(r.root, 'studio/ledger/B-0001.json'))).toBe(false);
    rmSync(join(r.root, tmpOf(TYPES_PATH)), { recursive: true, force: true });
    usable(r);
    expect((await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')])).batch).toBe('B-0001');
  });
  it('X-1: a folder in the way of the temp name is never deleted: what is inside stays, and the result names it', async () => {
    const r = fresh();
    const original = Array.from(r.read(TYPES_PATH));
    const { rec } = await stuckBatch(r, (full) => { mkdirSync(full); writeFileSync(join(full, 'mine'), 'my work'); });
    const res = await fix(r, rec);
    expect(readFileSync(join(r.root, tmpOf(TYPES_PATH), 'mine'), 'utf8')).toBe('my work');
    expect(res.leftovers).toContain(tmpOf(TYPES_PATH));
    expect(res.untracked.some((u) => u.endsWith('/mine'))).toBe(true);
    expect(Array.from(r.read(TYPES_PATH))).toEqual(original);
  });
  it('X-1: a leftover temp FILE that holds only bytes Studio wrote is removed; a file with other bytes is kept', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    rmSync(join(r.root, tmpOf(TYPES_PATH)), { recursive: true }); writeFileSync(join(r.root, tmpOf(TYPES_PATH)), 'not studio bytes');
    const res = await fix(r, rec);
    expect(readFileSync(join(r.root, tmpOf(TYPES_PATH)), 'utf8')).toBe('not studio bytes');
    expect(res.leftovers).toContain(tmpOf(TYPES_PATH));
  });
  it('X-1: a ledger file that is not the record Studio wrote (different bytes) is never deleted', async () => {
    const r = fresh();
    const { rec } = await stuckRollback(r);
    r.write(rec.ledgerRel, 'foreign bytes');
    const res = await fix(r, rec);
    expect(readFileSync(join(r.root, rec.ledgerRel), 'utf8')).toBe('foreign bytes');
    expect(res.leftovers).toContain(rec.ledgerRel);
  });
  it('X-7: when the "after" tag cannot be deleted the "before" tag is kept (order matters)', async () => {
    const r = fresh();
    const { rec: rec0 } = await stuckRollback(r);
    r.git('tag', 'studio/R-0001-after', 'HEAD'); lock(r, '.git/refs/tags/studio/R-0001-after.lock');
    const rec = { ...rec0, tagOids: { ...rec0.tagOids, after: r.git('rev-parse', 'HEAD').trim() } }; // as if the record had been made while that tag existed
    const err = await caught(fix(r, rec));
    expect(err.code).toBe('restore-failed');
    expect(tags(r)).toContain('studio/R-0001-before'); expect(tags(r)).toContain('studio/R-0001-after');
  });
  it.skipIf(process.platform === 'win32')('X-1: a ledger folder that is really a link to somewhere else is never followed', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    const elsewhere = join(tmpdir(), `studio-elsewhere-${Date.now()}`); mkdirSync(elsewhere, { recursive: true });
    writeFileSync(join(elsewhere, 'B-0001.json'), 'not studio'); mkdirSync(join(r.root, 'studio'), { recursive: true });
    symlinkSync(elsewhere, join(r.root, 'studio/ledger'), 'dir');
    try { await fix(r, rec); expect(readFileSync(join(elsewhere, 'B-0001.json'), 'utf8')).toBe('not studio'); } finally { rmSync(elsewhere, { recursive: true, force: true }); }
  });
  it('X-2: a file added after the preview is not Studio\'s and is left alone (staged and on disk)', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    const p = await preview(r, rec);
    r.write('server-copy/a', 'mine'); r.git('add', '--', 'server-copy/a');
    await fixFromSnapshot(opts(r), rec, p.token);
    expect(readFileSync(join(r.root, 'server-copy/a'), 'utf8')).toBe('mine');
    expect(r.git('diff', '--cached', '--name-only').trim()).toBe('server-copy/a');
  });
  it('X-2: a recorded file somebody changed after the failure stops the fix: nothing is written and the file is named', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    r.write(TYPES_PATH, 'my own edit\n');
    const p = await preview(r, rec);
    expect(p.conflicts.map((c) => c.path)).toEqual([TYPES_PATH]);
    const err = await caught(fixFromSnapshot(opts(r), rec, p.token));
    expect(err.code).toBe('fix-conflict'); expect(err.message).toContain(TYPES_PATH);
    expect(readFileSync(join(r.root, TYPES_PATH), 'utf8')).toBe('my own edit\n');
    expect(tags(r)).toEqual(['studio/B-0001-before']);
  });
  it('X-2: an untracked replacement of a recorded file is a conflict too, not overwritten', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    r.git('rm', '--cached', '-q', '-f', '--', TYPES_PATH); r.write(TYPES_PATH, 'mine');
    const err = await caught(fix(r, rec));
    expect(err.code).toBe('fix-conflict');
    expect(readFileSync(join(r.root, TYPES_PATH), 'utf8')).toBe('mine');
  });
  it('X-2: a confirmation from an older preview is refused when the files changed since (stale token)', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    const err = await caught(fixFromSnapshot(opts(r), rec, 'not the token of this state'));
    expect(err.code).toBe('fix-stale');
    expect(tags(r)).toEqual(['studio/B-0001-before']);
  });
  it('X-8: a recorded file that was renamed and staged is a conflict, not a deletion: both versions stay', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    r.git('mv', TYPES_PATH, 'server-copy/new');
    const err = await caught(fix(r, rec));
    expect(err.code).toBe('fix-conflict');
    expect(existsSync(join(r.root, 'server-copy/new'))).toBe(true);
  });
  it('X-5: bytes are read from the file itself, so a path marked assume-unchanged is still put back', async () => {
    const r = fresh();
    const original = Array.from(r.read(TYPES_PATH));
    const { rec } = await stuckBatch(r);
    r.git('update-index', '--assume-unchanged', '--', TYPES_PATH);
    await fix(r, rec);
    expect(Array.from(r.read(TYPES_PATH))).toEqual(original);
  });
  it('X-7: another tag that merely looks like Studio\'s is not touched, and the fix still finishes', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    r.git('tag', 'studio/B-0001-other');
    await fix(r, rec);
    expect(tags(r)).toEqual(['studio/B-0001-other']);
  });
  it('X-7: if a snapshot tag cannot be deleted, the "before" snapshot and the record are kept and the next press finishes', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    lock(r, '.git/refs/tags/studio/B-0001-before.lock');
    const err = await caught(fix(r, rec));
    expect(err.code).toBe('restore-failed'); expect(err.recovery?.id).toBe('B-0001');
    expect(tags(r)).toEqual(['studio/B-0001-before']);
    unlock(r, '.git/refs/tags/studio/B-0001-before.lock');
    await fix(r, rec);
    expect(tags(r)).toEqual([]);
  });
  it('X-5: if a file cannot be put back, the error says so, the snapshot is kept, and the success path is not taken', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    mkdirSync(join(r.root, 'blocked'), { recursive: true });
    const p = await preview(r, rec);
    // the file turns into a folder between preview and fix: a conflict, nothing deleted, snapshot kept
    rmSync(join(r.root, TYPES_PATH)); mkdirSync(join(r.root, TYPES_PATH));
    const err = await caught(fixFromSnapshot(opts(r), rec, p.token));
    expect(['fix-conflict', 'restore-failed']).toContain(err.code);
    expect(tags(r)).toEqual(['studio/B-0001-before']);
  });
});

describe('R1: Fix this for me after a failed rollback', () => {
  it('puts the files back, leaves HEAD where it was, and deletes only the rollback snapshot', async () => {
    const r = fresh();
    const { rec, bytes, head } = await stuckRollback(r);
    await fix(r, rec);
    expect(r.git('rev-parse', 'HEAD').trim()).toBe(head);
    expect(Array.from(r.read(TYPES_PATH))).toEqual(bytes);
    expect(tags(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before', 'studio/B-0002-after', 'studio/B-0002-before']);
    usable(r);
    expect((await rollback(r, 'studio/B-0001-after')).id).toBe('R-0001');
  });
  it('takes back the rollback commit Studio itself made when its "after" tag and ref update both failed, and leaves another program\'s staged file staged', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    await apply(r, [typesChange(r, 'AlphaItem', 40, 25, 'P-2')]);
    const bytes = Array.from(r.read(TYPES_PATH)); const head = r.git('rev-parse', 'HEAD').trim();
    lock(r, '.git/refs/tags/studio/R-0001-after.lock');
    const err = await caught(rollback(r, 'studio/B-0001-after', { beforeTagRetry: () => lock(r, '.git/refs/heads/main.lock') }));
    unlock(r, '.git/refs/tags/studio/R-0001-after.lock'); unlock(r, '.git/refs/heads/main.lock');
    const rec = err.recovery as FailureRecord;
    expect(rec.made).toBeTruthy();
    expect(r.git('rev-parse', 'HEAD').trim()).not.toBe(head);
    r.write('README.md', 'edited by another program\n'); r.git('add', '--', 'README.md');
    const p = await preview(r, rec);
    expect(p.takesBackCommit).toBeTruthy();
    await fixFromSnapshot(opts(r), rec, p.token);
    expect(r.git('rev-parse', 'HEAD').trim()).toBe(head);
    expect(r.git('diff', '--cached', '--name-only').trim()).toBe('README.md');
    r.git('reset', '-q', '--mixed', 'HEAD', '--', 'README.md'); r.git('checkout', '--', 'README.md');
    expect(Array.from(r.read(TYPES_PATH))).toEqual(bytes);
    usable(r);
  });
});

describe('R1: history and ownership', () => {
  it('X-6: history that moves between the check and the ref update is caught by the compare-and-swap: HEAD and the files stay as they are', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    await apply(r, [typesChange(r, 'AlphaItem', 40, 25, 'P-2')]);
    lock(r, '.git/refs/tags/studio/R-0001-after.lock');
    const err0 = await caught(rollback(r, 'studio/B-0001-after', { beforeTagRetry: () => lock(r, '.git/refs/heads/main.lock') }));
    unlock(r, '.git/refs/tags/studio/R-0001-after.lock'); unlock(r, '.git/refs/heads/main.lock');
    const rec = err0.recovery as FailureRecord;
    const bytes = Array.from(r.read(TYPES_PATH));
    const err = await caught(fix(r, rec, { beforeReset: () => { r.git('commit', '-q', '--allow-empty', '-m', 'late'); } }));
    expect(err.code).toBe('history-moved');
    expect(r.git('log', '-1', '--format=%s').trim()).toBe('late');
    expect(Array.from(r.read(TYPES_PATH))).toEqual(bytes);
  });
  it('X-3: a commit that is not Studio\'s is never taken back, even if it touches the ledger file name', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    r.write('studio/ledger/B-0001.json', '{}'); r.git('add', '--', 'studio/ledger/B-0001.json'); r.git('commit', '-q', '-m', 'foreign');
    const head = r.git('rev-parse', 'HEAD').trim();
    const err = await caught(previewFix(opts(r), rec));
    expect(err.code).toBe('history-moved');
    expect((await caught(fixFromSnapshot(opts(r), rec, 'x'))).code).toBe('history-moved');
    expect(r.git('rev-parse', 'HEAD').trim()).toBe(head);
    expect(existsSync(join(r.root, 'studio/ledger/B-0001.json'))).toBe(true);
  });
  it('X-6: history that moves during the fix stops it: nothing more is written, no advice to undo anyone\'s commit', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    const dirty = Array.from(r.read(TYPES_PATH));
    const err = await caught(fix(r, rec, { afterReset: () => { r.git('commit', '-q', '--allow-empty', '-m', 'late'); } }));
    expect(err.code).toBe('history-moved');
    expect(err.message).not.toMatch(/git reset|git restore/);
    expect(Array.from(r.read(TYPES_PATH))).toEqual(dirty);
    expect(tags(r)).toEqual(['studio/B-0001-before']);
  });
  it('X-4: a finished batch is not fixable: with no record the service refuses even when HEAD is back at its before commit', async () => {
    const g = await makeRig(); rigs.push(g);
    const p = (await g.post('/api/proposals', { kind: 'types', file: API_TYPES, name: 'Ratio', nominal: 30 })).body.id;
    await g.post(`/api/proposals/${p}/approve`, {}); await g.post('/api/batches', { proposalIds: [p] });
    g.repo.git('checkout', '-q', '--detach', 'studio/B-0001-before');
    const res = await g.post('/api/fixes', { uid: '00000000-0000-4000-8000-000000000000', token: 'x' });
    expect(res.status).toBe(409); expect(res.body.error.code).toBe('nothing-to-fix');
    expect(g.repo.git('tag', '--list', 'studio/*').trim().split('\n')).toEqual(['studio/B-0001-after', 'studio/B-0001-before']);
  });
});

describe('R1: the service', () => {
  const rig = async () => { const g = await makeRig(); rigs.push(g); return g; };
  const stuckThroughHttp = async (g: Rig) => {
    const p = (await g.post('/api/proposals', { kind: 'types', file: API_TYPES, name: 'Ratio', nominal: 30 })).body.id;
    await g.post(`/api/proposals/${p}/approve`, {});
    mock.run = async () => caught(applyBatch({ repoRoot: g.repo.root, managedRoots: MANAGED, summary: 's', changes: [typesChange(g.repo, 'Ratio', 30, 20, 'P-1')],
      testHooks: { afterWrite: (path: string) => { mkdirSync(join(g.repo.root, tmpOf(path))); throw new Error('stop'); } } }).catch((e) => { throw e; }).then(() => null));
    // the mock is not the real apply, so call the real one for the failure and let the service see its error
    mock.run = async () => { const real = mock.orig!; return caught(real({ repoRoot: g.repo.root, managedRoots: MANAGED, summary: 's', changes: [typesChange(g.repo, 'Ratio', 30, 20, 'P-1')],
      testHooks: { afterWrite: (path: string) => { mkdirSync(join(g.repo.root, tmpOf(path))); throw new Error('stop'); } } })); };
    return g.post('/api/batches', { proposalIds: [p] });
  };
  it('X-11: a failed apply answers 409 restore-failed WITH fixId over HTTP, and the failure is listed as open (also after a restart)', async () => {
    const g = await rig();
    const original = Array.from(g.repo.read(API_TYPES));
    const res = await stuckThroughHttp(g);
    expect(res.status).toBe(409); expect(res.body.error.code).toBe('restore-failed'); const uid = res.body.error.fixId; expect(uid).toMatch(/^[0-9a-f-]{36}$/);
    mock.run = null;
    await g.restart();
    const open = (await g.get('/api/fixes/open')).body.failures;
    expect(open).toHaveLength(1); expect(open[0].id).toBe('B-0001'); expect(open[0].uid).toBe(uid); expect(open[0].plain).not.toMatch(/terminal|git restore/);
    expect((await g.post('/api/fixes', { uid })).status).toBe(400); // no token
    const pre = await g.post('/api/fixes/preview', { uid });
    expect(pre.status).toBe(200); expect(pre.body.restore).toEqual([API_TYPES]); expect(pre.body.conflicts).toEqual([]);
    const done = await g.post('/api/fixes', { uid, token: pre.body.token });
    expect(done.status).toBe(200); expect(done.body.restored).toEqual([API_TYPES]);
    expect(Array.from(g.repo.read(API_TYPES))).toEqual(original);
    expect((await g.get('/api/fixes/open')).body.failures).toEqual([]);
    expect((await g.post('/api/fixes', { uid, token: pre.body.token })).body.error.code).toBe('nothing-to-fix');
  });
  it('an error without a record carries no fixId (the F-212 body is unchanged)', async () => {
    const g = await rig();
    const p = (await g.post('/api/proposals', { kind: 'types', file: API_TYPES, name: 'Ratio', nominal: 30 })).body.id;
    await g.post(`/api/proposals/${p}/approve`, {});
    mock.run = async () => Object.assign(new Error('x'), {});
    const res = await g.post('/api/batches', { proposalIds: [p] });
    expect(res.body.error.fixId).toBeUndefined();
    expect((await g.post('/api/fixes/preview', { uid: '../x' })).status).toBe(400);
    expect((await g.post('/api/fixes/preview', { uid: '00000000-0000-4000-8000-000000000000' })).body.error.code).toBe('nothing-to-fix');
  });
});


describe('R1 hardening (Codex re-check X-14 to X-28): each protection has a test that fails without it', () => {
  const PLAIN = 'Batch B-0001 failed.';
  it('X-14: a file already named like Studio\'s fix temp file is never overwritten, and the failure is reported with the record kept', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    const theirs = join(r.root, dirname(TYPES_PATH), '.types.xml.studio-fix');
    writeFileSync(theirs, 'somebody else\'s file');
    const err = await caught(fix(r, rec));
    expect(err.code).toBe('restore-failed');
    expect(readFileSync(theirs, 'utf8')).toBe('somebody else\'s file');
    expect(tags(r)).toContain('studio/B-0001-before');
  });
  it('X-14: a temp file of an earlier fix that holds exactly the snapshot bytes is Studio\'s own: it is replaced and gone afterwards', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    const left = join(r.root, dirname(TYPES_PATH), '.types.xml.studio-fix');
    writeFileSync(left, Buffer.from(execBlob(r, rec.preHead, TYPES_PATH)));
    const res = await fix(r, rec);
    expect(existsSync(left)).toBe(false); expect(res.leftovers).toEqual([`${dirname(TYPES_PATH)}/.types.xml.studio-tmp`]); // only the folder that blocked the run (not Studio's file)
    usable(r);
  });
  it('X-15: a recorded path outside the managed folders is a conflict: nothing is written, nothing outside is touched', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    r.write('other/notes.txt', 'original');
    const theirOid = r.git('hash-object', 'other/notes.txt').trim(); // the file holds exactly the "snapshot" bytes of the forged entry, so only the folder rule can stop it
    const forged: FailureRecord = { ...rec, files: [...rec.files, { path: 'other/notes.txt', snapshotOid: theirOid, runOid: null }] };
    const pre = await preview(r, forged);
    expect(pre.conflicts.map((c) => c.path)).toEqual(['other/notes.txt']);
    const err = await caught(fix(r, forged));
    expect(err.code).toBe('fix-conflict');
    expect(readFileSync(join(r.root, 'other/notes.txt'), 'utf8')).toBe('original');
  });
  it('X-15: a ledger path that is not studio/ledger/<id>.json is refused outright', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    const err = await caught(preview(r, { ...rec, ledgerRel: 'README.md' }));
    expect(err.code).toBe('fix-conflict');
  });
  it.skipIf(process.platform === 'win32')('X-15: when a folder on the way is a link that leads outside the working copy, nothing is written through it', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    const dir = join(r.root, dirname(TYPES_PATH));
    const outside = join(tmpdir(), `studio-outside-${Date.now()}`); mkdirSync(outside, { recursive: true });
    for (const f of ['types.xml']) writeFileSync(join(outside, f), readFileSync(join(dir, f)));
    rmSync(dir, { recursive: true, force: true }); symlinkSync(outside, dir, 'dir');
    try {
      const before = readFileSync(join(outside, 'types.xml'));
      const err = await caught(fixFromSnapshot(opts(r), rec, (await preview(r, rec)).token));
      expect(err.code).toBe('restore-failed');
      expect(readFileSync(join(outside, 'types.xml')).equals(before)).toBe(true);
    } finally { rmSync(outside, { recursive: true, force: true }); }
  });
  it('X-16: every failure has its own identity, and records the snapshot tags it was made with', async () => {
    const a = fresh(); const b = fresh();
    const { rec: ra } = await stuckBatch(a); const { rec: rb } = await stuckBatch(b);
    expect(ra.uid).toMatch(/^[0-9a-f-]{36}$/); expect(ra.uid).not.toBe(rb.uid);
    expect(ra.tagOids.before).toBe(a.git('rev-parse', 'studio/B-0001-before').trim());
    expect(ra.branch).toMatch(/^refs\/heads\//);
  });
  it('X-16: a note whose snapshot tag now points somewhere else (the number was used again) is stale: nothing is touched and the note is marked to be dropped', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    r.git('tag', '-f', 'studio/B-0001-before', 'HEAD~0'); r.git('commit', '-q', '--allow-empty', '-m', 'x'); r.git('tag', '-f', 'studio/B-0001-before', 'HEAD');
    const dirty = Array.from(r.read(TYPES_PATH));
    const err = await caught(preview(r, rec));
    expect(err.code).toBe('nothing-to-fix'); expect(err.retire).toBe(true);
    expect(Array.from(r.read(TYPES_PATH))).toEqual(dirty);
    expect(r.git('rev-parse', 'studio/B-0001-before').trim()).toBe(r.git('rev-parse', 'HEAD').trim()); // the other run's tag is still there
  });
  it('X-16: a tag that is moved while the fix is running is not deleted, and the fix says so and keeps its note', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    const err = await caught(fixFromSnapshot({ ...opts(r), testHooks: { beforeWrite: () => { r.git('tag', '-f', 'studio/B-0001-before', rec.files[0]!.snapshotOid!); } } }, rec, (await preview(r, rec)).token));
    expect(err.code).toBe('restore-failed'); expect(err.message).toMatch(/points somewhere else/);
    expect(r.git('rev-parse', 'studio/B-0001-before').trim()).toBe(rec.files[0]!.snapshotOid);
  });
  it('X-18 (FR6, X-54): every planned file is recorded, including one the run never reached: the fix then checks it too and never silently skips a path', async () => {
    const r = fresh();
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1'), priceChange(r, 'fal', 12345, 'P-2')], { afterWrite: (p: string) => { mkdirSync(join(r.root, tmpOf(p))); throw new Error('stop'); } }));
    expect(err.recovery.files.map((f: { path: string }) => f.path).sort()).toHaveLength(2);
    expect(err.recovery.files.map((f: { path: string }) => f.path)).toContain(TYPES_PATH);
  });
  it('X-20: a file the owner edits while the fix is running (after the preview, before its write) is left alone and named', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    const edited = 'edited by the owner while Studio worked';
    const err = await caught(fixFromSnapshot({ ...opts(r), testHooks: { beforeWrite: () => { writeFileSync(join(r.root, TYPES_PATH), edited); } } }, rec, (await preview(r, rec)).token));
    expect(err.code).toBe('restore-failed'); expect(err.message).toMatch(/changed while Studio was working.*types\.xml/s);
    expect(readFileSync(join(r.root, TYPES_PATH), 'utf8')).toBe(edited);
    expect(tags(r)).toContain('studio/B-0001-before');
  });
  it('X-21: if Git is on another branch than when the run failed, the fix changes nothing', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    r.git('checkout', '-q', '-b', 'elsewhere');
    const err = await caught(preview(r, rec));
    expect(err.code).toBe('history-moved'); expect(err.message).toMatch(/different branch/);
  });
  it('X-17 (FR6): the owner\'s staged change of a file mode is the owner\'s: Studio never wrote the index, so it is neither a conflict nor touched, and the fix finishes', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    rmSync(join(r.root, tmpOf(TYPES_PATH)), { recursive: true });
    r.git('update-index', '--chmod=+x', TYPES_PATH);
    const pre = await preview(r, rec);
    expect(pre.conflicts).toEqual([]);
    await fixFromSnapshot(opts(r), rec, pre.token);
    expect(r.git('ls-files', '-s', TYPES_PATH)).toMatch(/^100755/); // still staged, exactly as the owner left it
  });
  it('X-17 (FR6): an entry the owner staged below a recorded path is not Studio\'s: not a conflict, not touched', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    rmSync(join(r.root, tmpOf(TYPES_PATH)), { recursive: true });
    r.git('update-index', '--add', '--replace', '--cacheinfo', `100644,${rec.files[0]!.snapshotOid},${TYPES_PATH}/inner`);
    const pre = await preview(r, rec);
    expect(pre.conflicts).toEqual([]);
    await fixFromSnapshot(opts(r), rec, pre.token);
    expect(r.git('ls-files', TYPES_PATH + '/inner').trim()).toBe(TYPES_PATH + '/inner');
  });
  it('X-22: the preview names the snapshot, the leftovers Studio will delete and the ones it will leave', async () => {
    const r = fresh();
    const { rec } = await stuckRollback(r);
    const dir = join(r.root, dirname(TYPES_PATH));
    writeFileSync(join(dir, '.types.xml.studio-tmp'), Buffer.from(execBlob(r, rec.preHead, TYPES_PATH))); // holds exactly the snapshot bytes: Studio's
    writeFileSync(join(dir, '.types.xml.studio-fix'), 'not studio');
    const pre = await preview(r, rec);
    expect(pre.snapshot).toBe('studio/R-0001-before');
    expect(pre.cleanup).toEqual([`${dirname(TYPES_PATH)}/.types.xml.studio-tmp`]);
    expect(pre.willLeave).toEqual([`${dirname(TYPES_PATH)}/.types.xml.studio-fix`]);
  });
  it('X-19: the token binds the failure itself: the same files under another failure\'s uid do not match', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    const pre = await preview(r, rec);
    expect((await caught(fixFromSnapshot(opts(r), { ...rec, uid: 'another-failure' }, pre.token))).code).toBe('fix-stale');
  });
  it('X-27: batch and rollback ids go past four digits everywhere', () => {
    const r = fresh();
    mkdirSync(join(r.root, 'studio/ledger'), { recursive: true });
    writeFileSync(join(r.root, 'studio/ledger/B-10000.json'), JSON.stringify({ batch: 'B-10000', files: [], entries: [], tags: { before: 'x', after: 'y' } }));
    const l = readLedgerRecords(r.root);
    expect(l.batches.map((b) => b.batch)).toEqual(['B-10000']);
    expect(nextId(l, 'B')).toBe('B-10001');
  });
  it('X-28: a failure carries a record only when the clean-up itself said it can be fixed (a plain message was set) and not marked no-fix', async () => {
    const r = fresh();
    const build = async () => ({ id: 'B-0001', kind: 'batch' as const, preHead: 'a', made: '', tags: { before: 'x', after: 'y' }, ledgerRel: 'studio/ledger/B-0001.json', ledgerOid: null, files: [] });
    const noPlain = new BatchError('restore-failed', 'm'); const noFix = Object.assign(new BatchError('restore-failed', 'm'), { plain: 'p', noFix: true });
    const otherCode = Object.assign(new BatchError('bad-path', 'm'), { plain: 'p' });
    for (const e of [noPlain, noFix, otherCode, new Error('plain error')]) expect(((await withRecovery(e, r.root, build)) as { recovery?: unknown }).recovery).toBeUndefined();
    const ok = Object.assign(new BatchError('restore-failed', 'm'), { plain: PLAIN });
    expect(((await withRecovery(ok, r.root, build)) as { recovery?: { plain: string } }).recovery?.plain).toBe(PLAIN);
  });
});

describe('R1 third round (Codex short check on 936c35a: X-20, X-22, X-16, X-25, X-15)', () => {
  it('X-20: an edit the owner makes AND stages while the fix runs keeps its staged version too (the file is left completely alone)', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    const err = await caught(fixFromSnapshot({ ...opts(r), testHooks: { beforeWrite: () => { r.write(TYPES_PATH, 'owner edit'); r.git('add', '--', TYPES_PATH); } } }, rec, (await preview(r, rec)).token));
    expect(err.code).toBe('restore-failed');
    expect(readFileSync(join(r.root, TYPES_PATH), 'utf8')).toBe('owner edit');
    expect(r.git('show', `:${TYPES_PATH}`)).toBe('owner edit');
  });
  /** A rollback that failed after its ledger record was staged; the record file is put back with exactly the bytes Studio wrote (the blob is still in Git). */
  const withOwnLedger = async (r: TestRepo) => {
    const s = await stuckRollback(r);
    mkdirSync(join(r.root, 'studio/ledger'), { recursive: true });
    writeFileSync(join(r.root, s.rec.ledgerRel), execFileSync('git', ['cat-file', 'blob', s.rec.ledgerOid!], { cwd: r.root, env: r.env }));
    return s.rec;
  };
  it('X-22: Studio\'s own record file is removed by the fix (listed in the preview)', async () => {
    const r = fresh(); const rec = await withOwnLedger(r);
    expect((await preview(r, rec)).cleanup).toContain(rec.ledgerRel);
    const res = await fix(r, rec);
    expect(existsSync(join(r.root, rec.ledgerRel))).toBe(false); expect(res.leftovers).not.toContain(rec.ledgerRel);
  });
  it('X-22: when Studio\'s own record file cannot be removed the fix is NOT finished: it says so, keeps the snapshot and the note', async () => {
    const r = fresh(); const rec = await withOwnLedger(r);
    const err = await caught(fixFromSnapshot({ ...opts(r), testHooks: { beforeLedgerRemove: () => { throw new Error('locked by another program'); } } }, rec, (await preview(r, rec)).token));
    expect(err.code).toBe('restore-failed'); expect(err.message).toContain(`${rec.ledgerRel} is still there`);
    expect(tags(r)).toContain('studio/R-0001-before'); expect(err.recovery.uid).toBe(rec.uid);
  });
  it('X-16: the tag is deleted only if it still points where it was recorded at the moment of deletion: one moved in between is kept', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    const other = rec.files[0]!.snapshotOid!;
    const err = await caught(fixFromSnapshot({ ...opts(r), testHooks: { beforeTagDelete: (t: string) => { r.git('tag', '-f', t, other); } } }, rec, (await preview(r, rec)).token));
    expect(err.code).toBe('restore-failed'); expect(err.message).toMatch(/could not delete the snapshot tag/);
    expect(r.git('rev-parse', 'studio/B-0001-before').trim()).toBe(other);
  });
  it('X-25: a refusal names every conflicting file, none cut off', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    const extra = Array.from({ length: 8 }, (_, i) => ({ path: `other/n${i}.txt`, snapshotOid: null, runOid: null }));
    const err = await caught(fixFromSnapshot(opts(r), { ...rec, files: [...rec.files, ...extra] }, (await preview(r, { ...rec, files: [...rec.files, ...extra] })).token));
    expect(err.code).toBe('fix-conflict');
    for (const e of extra) expect(err.message).toContain(e.path);
    expect(err.message).not.toMatch(/and \d+ more/);
  });
  it('X-15: the record file must be this failure\'s own (studio/ledger/<its id>.json), not another run\'s', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r);
    expect((await caught(preview(r, { ...rec, ledgerRel: 'studio/ledger/B-0099.json' }))).code).toBe('fix-conflict');
  });
});

describe('R1 hardening: the service and its stored notes', () => {
  const rig = async () => { const g = await makeRig(); rigs.push(g); return g; };
  const stuck = async (g: Rig) => {
    const p = (await g.post('/api/proposals', { kind: 'types', file: API_TYPES, name: 'Ratio', nominal: 30 })).body.id;
    await g.post(`/api/proposals/${p}/approve`, {});
    mock.run = async () => caught(mock.orig!({ repoRoot: g.repo.root, managedRoots: MANAGED, summary: 's', changes: [typesChange(g.repo, 'Ratio', 30, 20, 'P-1')],
      testHooks: { afterWrite: (path: string) => { mkdirSync(join(g.repo.root, tmpOf(path))); throw new Error('stop'); } } }));
    const res = await g.post('/api/batches', { proposalIds: [p] }); mock.run = null; return res.body.error.fixId as string;
  };
  it('X-23: when only Studio\'s own note cannot be cleared after the files are back, the answer says so, and pressing again finishes it', async () => {
    const g = await rig(); const uid = await stuck(g);
    const db = new DatabaseSync(g.db); db.exec("CREATE TRIGGER keep BEFORE DELETE ON failed_runs BEGIN SELECT RAISE(ABORT, 'locked'); END");
    const pre = await g.post('/api/fixes/preview', { uid });
    const done = await g.post('/api/fixes', { uid, token: pre.body.token });
    expect(done.status).toBe(200); expect(done.body.noteKept).toBe(true);
    db.exec('DROP TRIGGER keep'); db.close();
    const pre2 = await g.post('/api/fixes/preview', { uid });
    const again = await g.post('/api/fixes', { uid, token: pre2.body.token });
    expect(again.status).toBe(200); expect(again.body.noteKept).toBeUndefined();
    expect((await g.get('/api/fixes/open')).body.failures).toEqual([]);
  });
  it('X-24: a damaged stored note is skipped: the list still answers and the good notes stay', async () => {
    const g = await rig(); const uid = await stuck(g);
    const db = new DatabaseSync(g.db); db.prepare("INSERT INTO failed_runs (id, record, created_at) VALUES ('bad', '{not json', 'x')").run(); db.close();
    const open = await g.get('/api/fixes/open');
    expect(open.status).toBe(200); expect(open.body.failures.map((f: { uid: string }) => f.uid)).toEqual([uid]);
  });
  it('X-16: a stale note (its snapshot tag now belongs to another run) is dropped from the list when the button is used, and the other run\'s tag is untouched', async () => {
    const g = await rig(); const uid = await stuck(g);
    g.repo.git('commit', '-q', '--allow-empty', '-m', 'x'); g.repo.git('tag', '-f', 'studio/B-0001-before', 'HEAD');
    const res = await g.post('/api/fixes/preview', { uid });
    expect(res.status).toBe(409); expect(res.body.error.code).toBe('nothing-to-fix');
    expect((await g.get('/api/fixes/open')).body.failures).toEqual([]);
    expect(g.repo.git('rev-parse', 'studio/B-0001-before').trim()).toBe(g.repo.git('rev-parse', 'HEAD').trim());
  });
});
