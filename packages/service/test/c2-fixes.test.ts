// Step C2: F-222 (apply commits only its own files), F-212 (HTTP status of restore-failed and history-unavailable), F-183 (one transaction for "applied"),
// F-173 (statuses are fast) and the edge cases of the batched snapshot verify (F-171). Every test works in its own throw-away repo (SYNTHETIC files).
import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, existsSync, writeFileSync, chmodSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const mock = vi.hoisted(() => ({ failApply: null as null | (() => unknown) }));
vi.mock('../src/batch/batch', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../src/batch/batch')>();
  return { ...orig, applyBatch: (o: Parameters<typeof orig.applyBatch>[0]) => (mock.failApply ? Promise.reject(mock.failApply()) : orig.applyBatch(o)) };
});

import { applyBatch, readLedger, computeStatuses, verifySnapshotRestores, BatchError, type Ledger, type BatchRecord } from '../src/index';
import { Store } from '../src/api/store';
import { makeRepo, typesChange, TYPES_PATH, type TestRepo } from './helpers';
import { makeRig, TYPES as API_TYPES, type Rig } from './api-helpers';

const repos: TestRepo[] = []; const rigs: Rig[] = []; const dirs: string[] = [];
const fresh = (files?: Record<string, Uint8Array | string>) => { const r = makeRepo(files ? { files } : {}); repos.push(r); return r; };
afterEach(async () => {
  mock.failApply = null;
  while (repos.length) repos.pop()!.cleanup();
  while (rigs.length) await rigs.pop()!.cleanup();
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});
const MANAGED = ['server-copy'];
const apply = (r: TestRepo, changes: Parameters<typeof applyBatch>[0]['changes'], testHooks?: Parameters<typeof applyBatch>[0]['testHooks']) =>
  applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes, summary: 's', ...(testHooks ? { testHooks } : {}) });
const caught = async (p: Promise<unknown>): Promise<any> => { try { await p; } catch (e) { return e; } throw new Error('expected the call to fail, but it succeeded'); };
const stageReadme = (r: TestRepo) => { r.write('README.md', 'edited by another program\n'); r.git('add', '--', 'README.md'); };
const staged = (r: TestRepo) => r.git('diff', '--cached', '--name-only').trim().split('\n').filter(Boolean);
const filesOf = (r: TestRepo, rev: string) => r.git('show', '--name-only', '--format=', rev).trim().split('\n').filter(Boolean).sort();

describe('F-222: apply commits only the batch\'s files and its own ledger record', () => {
  it('Codex\'s reproduction (FR6): another program stages README.md after the write: the batch is saved with only its own files, README.md stays staged and untouched, and the next apply works', async () => {
    const r = fresh();
    const readmeBlob = r.git('rev-parse', 'HEAD:README.md');
    const res = await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')], { afterWrite: () => stageReadme(r) });
    expect(res.snapshotsVerified).toBe(true);
    expect(filesOf(r, res.commit)).toEqual([TYPES_PATH, 'studio/ledger/B-0001.json'].sort()); // Studio commits from its own private index: nothing another program stages can get in
    expect(r.git('rev-parse', `${res.commit}:README.md`)).toBe(readmeBlob);
    expect(staged(r)).toEqual(['README.md']); // the other program's staged file is still staged, byte for byte
    expect(r.git('show', ':README.md')).toBe('edited by another program\n');
    expect(new TextDecoder().decode(r.read('README.md'))).toBe('edited by another program\n');
    r.git('restore', '--staged', '--worktree', '--', 'README.md'); // the other program is done
    const ok = await apply(r, [typesChange(r, 'AlphaItem', 31, 20, 'P-2')]);
    expect(ok.snapshotsVerified).toBe(true);
    expect(filesOf(r, 'HEAD')).toEqual([TYPES_PATH, 'studio/ledger/B-0002.json'].sort());
  });

  it('a file staged between the check and the commit is not committed (the commit takes only its own paths); it stays staged for its owner', async () => {
    const r = fresh();
    const res = await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')], { beforeCommit: () => stageReadme(r) });
    expect(res.snapshotsVerified).toBe(true);
    expect(filesOf(r, res.commit)).toEqual([TYPES_PATH, 'studio/ledger/B-0001.json'].sort()); // README.md is not in the batch's commit
    expect(r.git('show', `${res.commit}:README.md`)).toBe('readme\n');
    expect(staged(r)).toEqual(['README.md']); // the other program's staging is left alone
    expect(r.git('tag', '--list', 'studio/*').trim().split('\n').sort()).toEqual(['studio/B-0001-after', 'studio/B-0001-before']);
  });

  it('no Git hook runs and none can add a file to the batch\'s commit (a prepare-commit-msg hook that edits and stages README.md)', async () => {
    const r = fresh();
    mkdirSync(join(r.root, '.git/hooks'), { recursive: true });
    const hook = join(r.root, '.git/hooks/prepare-commit-msg');
    writeFileSync(hook, '#!/bin/sh\necho ran > .git/hook-ran\necho "edited by a hook" > README.md\ngit add README.md\n'); chmodSync(hook, 0o755);
    const res = await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    expect(existsSync(join(r.root, '.git/hook-ran'))).toBe(false); // FR6: Studio makes the commit with plumbing commands, so no commit hook runs at all
    expect(res.snapshotsVerified).toBe(true);
    expect(filesOf(r, res.commit)).toEqual([TYPES_PATH, 'studio/ledger/B-0001.json'].sort());
    expect(r.git('show', `${res.commit}:README.md`)).toBe('readme\n');
  });
});

describe('F-212: the HTTP status of restore-failed and history-unavailable', () => {
  const rig = async () => { const g = await makeRig(); rigs.push(g); return g; };
  it('restore-failed is a conflict (409); the words are unchanged', async () => {
    const g = await rig();
    const p = (await g.post('/api/proposals', { kind: 'types', file: API_TYPES, name: 'Ratio', nominal: 30 })).body.id;
    await g.post(`/api/proposals/${p}/approve`, {});
    const message = 'Batch B-0001 failed (x) and Studio could not put everything back as it was. What is left: y.';
    mock.failApply = () => new BatchError('restore-failed', message);
    const res = await g.post('/api/batches', { proposalIds: [p] });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: { code: 'restore-failed', message } });
  });
  it('history-unavailable is 503; the words are unchanged', async () => {
    const g = await rig();
    const p = (await g.post('/api/proposals', { kind: 'types', file: API_TYPES, name: 'Ratio', nominal: 30 })).body.id;
    await g.post(`/api/proposals/${p}/approve`, {});
    await g.post('/api/batches', { proposalIds: [p] });
    // a record that was never committed and whose tags are gone: Git cannot say whether it is in effect (as in c1b-fixes)
    const rec = JSON.parse(new TextDecoder().decode(g.repo.read('studio/ledger/B-0001.json')));
    rec.batch = 'B-0002'; rec.tags = { before: 'studio/B-0002-before', after: 'studio/B-0002-after' }; rec.entries.forEach((e: any) => { e.batch = 'B-0002'; });
    g.repo.write('studio/ledger/B-0002.json', JSON.stringify(rec));
    const pre = await g.post('/api/rollbacks/preview', { target: 'studio/B-0001-before' });
    expect(pre.status).toBe(503);
    expect(pre.body.error.code).toBe('history-unavailable');
    expect(pre.body.error.message).toMatch(/^The status of the changes is unavailable: Studio cannot tell which changes are in effect, because the snapshot tag for B-0002/);
    const roll = await g.post('/api/rollbacks', { target: 'studio/B-0001-before', token: 'x' });
    expect(roll.status).toBe(503);
  });
  it('the other codes keep their status', async () => {
    const g = await rig();
    expect((await g.post('/api/rollbacks', { target: 'studio/nothing', token: 'x' })).status).toBe(400); // bad-target
    const p = (await g.post('/api/proposals', { kind: 'types', file: API_TYPES, name: 'Ratio', nominal: 30 })).body.id;
    await g.post(`/api/proposals/${p}/approve`, {});
    mock.failApply = () => new BatchError('snapshot-verify-failed', 'x');
    expect((await g.post('/api/batches', { proposalIds: [p] })).status).toBe(500);
    mock.failApply = () => new BatchError('staged-changes', 'x');
    expect((await g.post('/api/batches', { proposalIds: [p] })).status).toBe(409);
  });
});

describe('F-183: proposals are marked applied in one transaction', () => {
  it('all of them are marked, with the batch, and nothing else about them changes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'studio-store-')); dirs.push(dir);
    const store = new Store(join(dir, 'p.sqlite'));
    for (const n of [1, 2, 3]) store.insert({ id: `P-000${n}`, kind: 'types', status: 'approved', request: { n }, payload: { n, big: 'x'.repeat(50) }, requiresConfirmation: n === 2 }, 't0');
    store.update('P-0002', { confirmed: true }, 't0');
    store.markApplied(['P-0001', 'P-0002', 'P-0003'], 'B-0007', 't1');
    const rows = store.list();
    expect(rows.map((x) => [x.id, x.status, x.batch, x.confirmed, x.requiresConfirmation, x.updatedAt, x.createdAt])).toEqual([
      ['P-0001', 'applied', 'B-0007', false, false, 't1', 't0'], ['P-0002', 'applied', 'B-0007', true, true, 't1', 't0'], ['P-0003', 'applied', 'B-0007', false, false, 't1', 't0'],
    ]);
    expect(rows[1]!.payload).toEqual({ n: 2, big: 'x'.repeat(50) });
    store.close();
  });
  it('all or none: when one update fails, no proposal is marked', () => {
    const dir = mkdtempSync(join(tmpdir(), 'studio-store-')); dirs.push(dir);
    const file = join(dir, 'p.sqlite');
    const store = new Store(file);
    try {
      for (const n of [1, 2, 3]) store.insert({ id: `P-000${n}`, kind: 'types', status: 'approved', request: {}, payload: {}, requiresConfirmation: false }, 't0');
      const other = new DatabaseSync(file); // makes the third update fail
      try { other.exec("CREATE TRIGGER stop BEFORE UPDATE ON proposals WHEN NEW.id = 'P-0003' BEGIN SELECT RAISE(ABORT, 'disk full'); END"); } finally { other.close(); }
      expect(() => store.markApplied(['P-0001', 'P-0002', 'P-0003'], 'B-0001', 't1')).toThrow(/disk full/);
      expect(store.list().map((x) => [x.id, x.status, x.batch])).toEqual([['P-0001', 'approved', null], ['P-0002', 'approved', null], ['P-0003', 'approved', null]]);
    } finally { store.close(); }
  });
});

describe('F-173: statuses of a big ledger are quick', () => {
  it('30 batches of 2000 entries with a few rolled back: well under three seconds (the earlier code needed about a minute)', () => {
    const id = (n: number) => `B-${String(n).padStart(4, '0')}`;
    const batches: BatchRecord[] = Array.from({ length: 30 }, (_, b) => ({
      batch: id(b + 1), createdAt: 'x', summary: 's', files: [], tags: { before: 'a', after: 'b' },
      entries: Array.from({ length: 2000 }, (_, e) => ({ batch: id(b + 1), path: `f${e % 5}.xml`, item: `i${(b * 31 + e * 7) % 2600}`, field: e % 2 ? 'nominal' : 'min', oldValue: '1', newValue: '2', proposal: 'P-1', source: 'manual' as const })),
    }));
    const l: Ledger = { batches, rollbacks: [], inEffect: batches.map((b) => b.batch).filter((_, i) => i % 5 !== 3) };
    const t0 = performance.now();
    const rows = computeStatuses(l);
    const took = performance.now() - t0;
    expect(rows.length).toBe(60000);
    expect(rows.filter((x) => x.status === 'rolled back').length).toBe(6 * 2000);
    expect(took).toBeLessThan(3000);
  });
});

describe('F-171: the batched snapshot verify keeps every check', () => {
  const many = (n: number): Record<string, Uint8Array | string> => {
    const files: Record<string, Uint8Array | string> = { [TYPES_PATH]: new Uint8Array([60, 116, 62]) };
    for (let i = 0; i < n; i++) files[`server-copy/m/f${i}.json`] = `{"n": ${i}}\r\n`;
    return files;
  };
  it('files of every size and content, empty, binary and larger than a read chunk, come out byte-exact; identical files at two paths are both checked', async () => {
    const bin = new Uint8Array(3_000_017); for (let i = 0; i < bin.length; i++) bin[i] = (i * 31 + (i >> 8)) & 255;
    const r = fresh({ 'server-copy/a/empty.bin': new Uint8Array(0), 'server-copy/a/big.bin': bin, 'server-copy/a/crlf.txt': 'a\r\nb\r\n\r\n', 'server-copy/a/same1.txt': 'same\n', 'server-copy/a/same2.txt': 'same\n', 'server-copy/a/nl.bin': new Uint8Array([10, 10, 10]) });
    const exp = { 'server-copy/a/big.bin': (await import('@studio/core')).sha256Hex(bin) };
    const v = await verifySnapshotRestores({ repoRoot: r.root, ref: 'HEAD', managedRoots: MANAGED, expected: exp });
    expect(v).toEqual({ ok: true, files: 6, mismatches: [] });
    const bad = await verifySnapshotRestores({ repoRoot: r.root, ref: 'HEAD', managedRoots: MANAGED, expected: { 'server-copy/a/big.bin': '00', 'server-copy/a/same2.txt': '11' } });
    expect(bad.ok).toBe(false);
    expect(bad.mismatches).toEqual(['server-copy/a/big.bin', 'server-copy/a/same2.txt']);
  });
  it('a missing or damaged object is an error (git-failed), never a pass', async () => {
    for (const damage of ['delete', 'truncate'] as const) {
      const r = fresh(many(8));
      const oid = r.git('rev-parse', 'HEAD:server-copy/m/f3.json').trim();
      const obj = join(r.root, '.git/objects', oid.slice(0, 2), oid.slice(2));
      if (damage === 'delete') rmSync(obj, { force: true }); else { chmodSync(obj, 0o666); writeFileSync(obj, Buffer.from([1, 2, 3])); } // Git writes objects read-only
      const err = await caught(verifySnapshotRestores({ repoRoot: r.root, ref: 'HEAD', managedRoots: MANAGED }));
      expect(err).toBeInstanceOf(BatchError);
      expect(err.code).toBe('git-failed');
    }
  });
  it('a snapshot that does not exist is an error', async () => {
    const r = fresh(many(2));
    await expect(verifySnapshotRestores({ repoRoot: r.root, ref: 'studio/nothing', managedRoots: MANAGED })).rejects.toMatchObject({ code: 'git-failed' });
  });
  it('an apply on a copy with many files still proves both snapshots', async () => {
    const types = fresh().read(TYPES_PATH);
    const r = fresh({ ...many(40), [TYPES_PATH]: types });
    const res = await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    expect(res.snapshotsVerified).toBe(true);
    expect(readLedger(r.root).batches.map((b) => b.batch)).toEqual(['B-0001']);
  });
});
