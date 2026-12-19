// Step C2b: the fix round for step C2 (Codex review of PR 97, docs/reviews/2026-12-17-step-c2/review.md).
// F-230 (verify needs every expected path; the committed tree is checked before the "after" tag), F-231 (the committed ledger record is the one written),
// F-232 (History keeps the order of `git tag --list`, tag.sort included), F-234 (a readable WRONG object is caught), F-235 (markApplied needs one row per id).
// Every test works in its own throw-away repo (SYNTHETIC files).
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyBatch, verifySnapshotRestores, BatchError } from '../src/index';
import { Store } from '../src/api/store';
import { makeRepo, gitPriv, typesChange, TYPES_PATH, type TestRepo } from './helpers';
import { makeRig, TYPES as API_TYPES, type Rig } from './api-helpers';

const repos: TestRepo[] = []; const rigs: Rig[] = []; const dirs: string[] = [];
const fresh = () => { const r = makeRepo(); repos.push(r); return r; };
afterEach(async () => {
  while (repos.length) repos.pop()!.cleanup();
  while (rigs.length) await rigs.pop()!.cleanup();
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});
const MANAGED = ['server-copy'];
const apply = (r: TestRepo, changes: Parameters<typeof applyBatch>[0]['changes'], testHooks?: Parameters<typeof applyBatch>[0]['testHooks']) =>
  applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes, summary: 's', ...(testHooks ? { testHooks } : {}) });
const caught = async (p: Promise<unknown>): Promise<any> => { try { await p; } catch (e) { return e; } throw new Error('expected the call to fail, but it succeeded'); };
const staged = (r: TestRepo) => r.git('diff', '--cached', '--name-only').trim().split('\n').filter(Boolean);
const tags = (r: TestRepo) => r.git('tag', '--list', 'studio/*').trim().split('\n').filter(Boolean);
const LEDGER = 'studio/ledger/B-0001.json';

describe('F-230 (X-1a): a snapshot check fails when an expected path is not in the snapshot', () => {
  it('an expected path that is never met is a mismatch, named', async () => {
    const r = fresh();
    const v = await verifySnapshotRestores({ repoRoot: r.root, ref: 'HEAD', managedRoots: MANAGED, expected: { 'server-copy/missing': 'wrong' } });
    expect(v.ok).toBe(false);
    expect(v.mismatches).toEqual(['server-copy/missing']);
  });
  it('the missing path is named after the others, and the files that are there are still counted', async () => {
    const r = fresh();
    const v = await verifySnapshotRestores({ repoRoot: r.root, ref: 'HEAD', managedRoots: MANAGED, expected: { [TYPES_PATH]: 'deadbeef', 'server-copy/gone-a': 'x', 'server-copy/gone-b': 'y' } });
    expect(v.ok).toBe(false);
    expect(v.mismatches).toEqual([TYPES_PATH, 'server-copy/gone-a', 'server-copy/gone-b']);
    expect(v.files).toBe(2);
  });
  it('a snapshot that holds every expected path still passes', async () => {
    const r = fresh();
    const buf = r.read(TYPES_PATH);
    const { sha256Hex } = await import('@studio/core');
    const v = await verifySnapshotRestores({ repoRoot: r.root, ref: 'HEAD', managedRoots: MANAGED, expected: { [TYPES_PATH]: sha256Hex(buf) } });
    expect(v).toEqual({ ok: true, files: 2, mismatches: [] });
  });
});

describe('F-230 (X-1b) and F-231 (X-2), FR6: what is committed is checked before the "after" tag; a wrong commit is taken back; a file changed on disk after staging is the owner\'s', () => {
  type Ctx = { indexFile: string };
  // Group 1: Studio's OWN staging area holds something wrong at the moment of the commit. The commit is made, checked, found wrong and taken back; everything is put back and the next apply works.
  const wrong: [string, (r: TestRepo, c: Ctx) => void][] = [
    ['the batch file is staged with other bytes', (r, c) => { writeFileSync(join(r.root, TYPES_PATH), 'other bytes\n'); gitPriv(r, c, 'add', '--', TYPES_PATH); }],
    ['the ledger record is staged with other bytes', (r, c) => { writeFileSync(join(r.root, LEDGER), '{"batch":"B-0001","somebody":"else"}\n'); gitPriv(r, c, 'add', '--', LEDGER); }],
    ['the ledger record is taken out of the staging area (X-2)', (r, c) => { gitPriv(r, c, 'reset', '-q', '--', LEDGER); }],
  ];
  for (const [label, hook] of wrong) {
    it(`${label} just before the commit: the apply fails, no commit is left, and the next apply works`, async () => {
      const r = fresh();
      const head = r.git('rev-parse', 'HEAD');
      const bytes = Array.from(r.read(TYPES_PATH));
      const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')], { beforeCommit: (c: Ctx) => hook(r, c) }));
      expect(err).toBeInstanceOf(BatchError);
      expect(err.message).not.toMatch(/^ {2}git /m); // FR6: no Git command is ever printed
      expect(r.git('rev-parse', 'HEAD')).toBe(head); // no commit is left
      expect(existsSync(join(r.root, LEDGER))).toBe(false);
      expect(staged(r)).toEqual([]); // the owner's index was never written
      if (r.exists(TYPES_PATH) && !Array.from(r.read(TYPES_PATH)).every((b, k) => b === bytes[k])) {
        // the other bytes on disk are not Studio's: left as they are, named, and the owner puts the file back
        expect(err.message).toContain(TYPES_PATH);
        r.git('restore', '--source=HEAD', '--worktree', '--', TYPES_PATH);
      }
      expect(Array.from(r.read(TYPES_PATH))).toEqual(bytes);
      expect(r.git('status', '--porcelain').trim()).toBe('');
      const ok = await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-2')]);
      expect(ok.snapshotsVerified).toBe(true);
      expect(tags(r).sort()).toEqual(['studio/B-0001-after', 'studio/B-0001-before']);
    });
  }
  // Group 2: another program changes a file ON DISK after Studio staged it. The commit holds exactly what Studio wrote; the file on disk is the owner's and is not overwritten; the batch is not reported as verified.
  const cases: [string, (r: TestRepo) => void, string | null][] = [
    ['the working file is removed', (r) => rmSync(join(r.root, TYPES_PATH)), null],
    ['a `git rm -f` deletion of the file', (r) => { r.git('rm', '-q', '-f', '--', TYPES_PATH); }, null],
    ['the ledger record is deleted', (r) => rmSync(join(r.root, LEDGER)), LEDGER],
    ['the ledger record is replaced', (r) => writeFileSync(join(r.root, LEDGER), '{"batch":"B-0001","somebody":"else"}\n'), LEDGER],
    ['the file is replaced by other bytes', (r) => writeFileSync(join(r.root, TYPES_PATH), 'other bytes\n'), 'other bytes\n'],
  ];
  for (const [label, hook, theirs] of cases) {
    it(`${label} just after Studio staged it: the commit is kept exactly as Studio wrote it, the file is left as the other program made it and named, and the batch is not reported as verified`, async () => {
      const r = fresh();
      const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')], { beforeCommit: () => hook(r) }));
      expect(err).toBeInstanceOf(BatchError);
      expect(err.code).toBe('external-change');
      expect(err.message).toMatch(/NOT reported as verified/);
      expect(err.message).not.toMatch(/^ {2}git /m);
      expect(err.message).toContain(theirs === LEDGER || theirs === null ? (theirs === null ? TYPES_PATH : LEDGER) : TYPES_PATH);
      expect(tags(r).sort()).toEqual(['studio/B-0001-after', 'studio/B-0001-before']); // the commit and its snapshots are kept
      expect(r.git('show', `HEAD:${TYPES_PATH}`)).toContain('<nominal>30</nominal>'); // what is committed is what Studio wrote
      if (theirs && theirs !== LEDGER) expect(new TextDecoder().decode(r.read(TYPES_PATH))).toBe(theirs); // the other program's bytes are not overwritten
      if (theirs === null) expect(r.exists(TYPES_PATH)).toBe(false);
    });
  }
});

describe('F-232 (X-3): History keeps the order of `git tag --list`, a configured tag.sort included', () => {
  it('with tag.sort set to -refname the list is in that order, as before C2', async () => {
    const g = await makeRig(); rigs.push(g);
    const batch = async (name: string, nominal: number) => {
      const id = (await g.post('/api/proposals', { kind: 'types', file: API_TYPES, name, nominal })).body.id;
      await g.post(`/api/proposals/${id}/approve`, {});
      expect((await g.post('/api/batches', { proposalIds: [id] })).status).toBe(201);
    };
    await batch('Ratio', 30); await batch('Big', 120); await batch('Same', 25);
    g.repo.git('tag', '-a', 'studio/zz-annotated', '-m', 'annotated', 'studio/B-0002-after');
    g.repo.git('config', 'tag.sort', '-refname');
    const expected = g.repo.git('tag', '--list', 'studio/*').trim().split('\n');
    expect(expected[0]).toBe('studio/zz-annotated'); // the setting really changes the order
    const h = (await g.get('/api/history')).body;
    expect(h.snapshots.map((s: any) => s.tag)).toEqual(expected);
    for (const s of h.snapshots) expect(s.commit).toBe(g.repo.git('rev-parse', `${s.tag}^{commit}`).trim());
  });
});

describe('F-234 (X-5): a readable WRONG object is caught by the Git object-id comparison', () => {
  it('with the types.xml blob replaced by the README.md blob, verify without expected hashes says not ok and names types.xml', async () => {
    const r = fresh();
    const typesBlob = r.git('rev-parse', `HEAD:${TYPES_PATH}`).trim();
    const readmeBlob = r.git('rev-parse', 'HEAD:README.md').trim();
    r.git('replace', typesBlob, readmeBlob); // Git now hands out the README bytes when asked for the types.xml object
    const v = await verifySnapshotRestores({ repoRoot: r.root, ref: 'HEAD', managedRoots: MANAGED });
    expect(v.ok).toBe(false);
    expect(v.mismatches).toEqual([TYPES_PATH]);
  });
});

describe('F-235 (X-6): markApplied needs exactly one changed row per proposal', () => {
  const store = (n: number) => {
    const dir = mkdtempSync(join(tmpdir(), 'studio-store-')); dirs.push(dir);
    const s = new Store(join(dir, 'p.sqlite'));
    for (let i = 1; i <= n; i++) s.insert({ id: `P-000${i}`, kind: 'types', status: 'approved', request: {}, payload: {}, requiresConfirmation: false }, 't0');
    return s;
  };
  it('a missing id rolls everything back and throws, naming it', () => {
    const s = store(3);
    try {
      expect(() => s.markApplied(['P-0001', 'P-0009', 'P-0003'], 'B-0001', 't1')).toThrow(/P-0009/);
      expect(s.list().map((x) => [x.id, x.status, x.batch])).toEqual([['P-0001', 'approved', null], ['P-0002', 'approved', null], ['P-0003', 'approved', null]]);
      s.markApplied(['P-0001', 'P-0003'], 'B-0001', 't1'); // the store is still usable after the failure
      expect(s.list().map((x) => x.status)).toEqual(['applied', 'approved', 'applied']);
    } finally { s.close(); }
  });
  it('the first of two ids that is missing leaves the other unapplied', () => {
    const s = store(2);
    try {
      expect(() => s.markApplied(['P-0002', 'P-0007'], 'B-0001', 't1')).toThrow(/P-0007/);
      expect(s.list().map((x) => x.status)).toEqual(['approved', 'approved']);
    } finally { s.close(); }
  });
});
