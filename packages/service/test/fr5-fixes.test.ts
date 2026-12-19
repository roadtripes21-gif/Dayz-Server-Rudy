// Step FR5 (Codex re-check of FR4, 18 Dec 2026, X-39 to X-50). The owner chose "remove the start-up repair, and stop-and-point in the clean-up" (decision card, 18 Dec 2026):
//  - nothing marks a proposal applied at start-up, whatever the ledger and Git look like;
//  - when the clean-up meets anything it cannot PROVE is Studio's own (the owner's staged work, a file mode, a staged entry below a path, a staged rename, an unreadable index, an ignored file),
//    it touches nothing of it, keeps the snapshot, and prints NO command.
// Every test works in its own throw-away repo (SYNTHETIC files). No test touches server-copy/ of the real project.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { writeFileSync, mkdirSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';

import { applyBatch, rollbackTo } from '../src/index';
import { Store } from '../src/api/store';
import * as fixstate from '../src/batch/fixstate';
import * as ledgerMod from '../src/batch/ledger';
import { makeRepo, typesChange, TYPES_PATH, type TestRepo } from './helpers';
import { makeRig, TYPES as API_TYPES, type Rig } from './api-helpers';

const repos: TestRepo[] = []; const rigs: Rig[] = [];
const fresh = () => { const r = makeRepo(); repos.push(r); return r; };
afterEach(async () => { vi.restoreAllMocks(); while (repos.length) repos.pop()!.cleanup(); while (rigs.length) await rigs.pop()!.cleanup(); });
const MANAGED = ['server-copy'];
const apply = (r: TestRepo, changes: Parameters<typeof applyBatch>[0]['changes'], testHooks?: Parameters<typeof applyBatch>[0]['testHooks']) =>
  applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes, summary: 's', ...(testHooks ? { testHooks } : {}) });
const rollback = (r: TestRepo, target: string, testHooks?: unknown) =>
  rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target, ...(testHooks ? { testHooks } : {}) } as Parameters<typeof rollbackTo>[0]);
const caught = async (p: Promise<unknown>): Promise<any> => { try { await p; } catch (e) { return e; } throw new Error('expected the call to fail, but it succeeded'); };
const lock = (r: TestRepo, rel: string) => { mkdirSync(dirname(join(r.root, rel)), { recursive: true }); writeFileSync(join(r.root, rel), ''); };
const unlock = (r: TestRepo, rel: string) => rmSync(join(r.root, rel), { force: true, recursive: true });
const tags = (r: TestRepo) => r.git('tag', '--list', 'studio/*').trim().split('\n').filter(Boolean);
const target = 'studio/B-0001-before';
const noCommands = (m: string) => expect(m).not.toMatch(/^ {2}git /m);
/** The common shape of a stop-and-point result: restore-failed, the "before" snapshot kept, no command printed, the owner's work named as not proven Studio's. */
const stopped = (err: any, r: TestRepo, tag: string) => {
  expect(err.code).toBe('restore-failed');
  expect(err.message).toContain('cannot prove');
  noCommands(err.message);
  expect(tags(r)).toContain(tag);
};

describe('FR5 (X-20, X-30, X-43, X-44): nothing is marked applied at start-up', () => {
  const setup = async () => {
    const g = await makeRig(); rigs.push(g);
    const id = (await g.post('/api/proposals', { kind: 'types', file: API_TYPES, name: 'Ratio', nominal: 30 })).body.id;
    await g.post('/api/proposals/' + id + '/approve', {});
    vi.spyOn(Store.prototype, 'markApplied').mockImplementationOnce(() => { throw new Error('db'); });
    await g.post('/api/batches', { proposalIds: [id] });
    vi.restoreAllMocks();
    return { g, id };
  };
  const statusAfterRestart = async (g: Rig, id: string) => { await g.restart(); return (await g.get('/api/proposals/' + id)).body.status; };
  it('a genuinely committed batch whose database note failed: not marked applied', async () => { const { g, id } = await setup(); expect(await statusAfterRestart(g, id)).not.toBe('applied'); });
  it('a ledger record committed on its own: not marked applied', async () => {
    const { g, id } = await setup(); const r = g.repo;
    r.git('reset', '--mixed', 'HEAD~1'); r.git('restore', '--', 'server-copy');
    for (const t of tags(r)) r.git('tag', '-d', t);
    r.git('add', 'studio/ledger/B-0001.json'); r.git('commit', '-qm', 'ledger only');
    expect(await statusAfterRestart(g, id)).not.toBe('applied');
  });
  it('a record that claims the unchanged bytes as its result: not marked applied', async () => {
    const { g, id } = await setup(); const r = g.repo; const f = 'studio/ledger/B-0001.json';
    const rec = JSON.parse(Buffer.from(r.read(f)).toString('utf8')); rec.files[0].sha256After = rec.files[0].sha256Before;
    r.git('reset', '--mixed', 'HEAD~1'); r.git('restore', '--', 'server-copy');
    for (const t of tags(r)) r.git('tag', '-d', t);
    r.write(f, JSON.stringify(rec)); r.git('add', f); r.git('commit', '-qm', 'record');
    expect(await statusAfterRestart(g, id)).not.toBe('applied');
  });
  it('a shallow-history boundary: not marked applied', async () => {
    const { g, id } = await setup(); const r = g.repo;
    r.write('.git/shallow', r.git('rev-parse', 'HEAD'));
    expect(await statusAfterRestart(g, id)).not.toBe('applied');
  });
});

describe('FR6, FR7 (X-76) (X-39, X-40, X-41, X-42, X-51, X-52, X-53, X-55, X-56, X-58): whatever the owner\'s own Git index holds, a failed run leaves it byte for byte as it was', () => {
  // The recovery matrix: every state the owner\'s index can be in x every moment a run can fail. Studio makes its commit in a private index, so the owner\'s .git/index is never written on any failure path.
  // FR7 (X-76): the states are REAL collisions with the path being written (the file below it, the folder above it, the ledger record Studio is about to write), HEAD is read after the set-up and
  // before the run, and each test proves the state was injected (a flag the hook sets), not that a variable exists.
  const blob = (r: TestRepo) => r.git('rev-parse', 'HEAD:README.md').trim(); // any existing object: the states are made in the index only, no file is needed
  const owner: [string, (r: TestRepo, ledger: string) => void][] = [
    ['a staged draft of the managed file', (r) => { const old = r.read(TYPES_PATH); r.write(TYPES_PATH, 'draft'); r.git('add', TYPES_PATH); r.write(TYPES_PATH, old); }],
    ['a staged executable bit', (r) => { r.git('update-index', '--chmod=+x', TYPES_PATH); }],
    ['a staged deletion of the managed file', (r) => { r.git('rm', '--cached', '-q', '-f', TYPES_PATH); }],
    ['a staged FILE below the managed file\'s path (a folder where the file was)', (r) => { r.git('rm', '--cached', '-q', '-f', TYPES_PATH); r.git('update-index', '--add', '--cacheinfo', `100644,${blob(r)},${TYPES_PATH}/child`); }],
    ['a staged FILE at the folder that holds the managed file (an ancestor of its path)', (r) => { const dir = dirname(TYPES_PATH); r.git('rm', '-r', '--cached', '-q', '-f', dir); r.git('update-index', '--add', '--cacheinfo', `100644,${blob(r)},${dir}`); }],
    ['a staged copy at the ledger record\'s own path (the id this run will use)', (r, ledger) => { r.git('update-index', '--add', '--cacheinfo', `100644,${blob(r)},${ledger}`); }],
    ['a staged copy at a folder below the ledger record\'s path', (r, ledger) => { r.git('update-index', '--add', '--cacheinfo', `100644,${blob(r)},${ledger}/x`); }],
    ['an unrelated staged file', (r) => { r.write('README.md', 'edited'); r.git('add', 'README.md'); }],
    ['the owner\'s index emptied (X-56)', (r) => { r.git('read-tree', '--empty'); }],
    ['the index file removed (X-56)', (r) => { rmSync(join(r.root, '.git/index'), { force: true }); }],
    ['the index file unreadable (X-55)', (r) => { writeFileSync(join(r.root, '.git/index'), 'not an index'); }],
  ];
  const AFTER_B = '.git/refs/tags/studio/B-0001-after.lock'; const AFTER_R = '.git/refs/tags/studio/R-0001-after.lock';
  const change = (r: TestRepo) => [typesChange(r, 'AlphaItem', 30, 20)];
  type Phase = { name: string; ledger: string; setup?: (r: TestRepo) => Promise<unknown>; run: (r: TestRepo, m: () => void) => Promise<unknown> };
  const stop = (m: () => void) => () => { m(); throw new Error('stop'); };
  const phases: Phase[] = [
    { name: 'apply fails after a file is written', ledger: 'studio/ledger/B-0001.json', run: (r, m) => apply(r, change(r), { afterWrite: stop(m) }) },
    { name: 'apply fails just before the commit', ledger: 'studio/ledger/B-0001.json', run: (r, m) => apply(r, change(r), { beforeCommit: stop(m) }) },
    { name: 'apply\'s "after" tag cannot be made and the commit is taken back', ledger: 'studio/ledger/B-0001.json', run: (r, m) => { lock(r, AFTER_B); return apply(r, change(r), { beforeTagRetry: m }); } },
    { name: 'rollback fails after the restore', ledger: 'studio/ledger/R-0001.json', setup: (r) => apply(r, change(r)), run: (r, m) => rollback(r, target, { afterRestore: stop(m) }) },
    { name: 'rollback fails after staging', ledger: 'studio/ledger/R-0001.json', setup: (r) => apply(r, change(r)), run: (r, m) => rollback(r, target, { afterStage: stop(m) }) },
    { name: 'rollback\'s "after" tag cannot be made and the commit is taken back', ledger: 'studio/ledger/R-0001.json', setup: (r) => apply(r, change(r)), run: (r, m) => { lock(r, AFTER_R); return rollback(r, target, { beforeTagRetry: m }); } },
  ];
  for (const ph of phases) for (const [label, mutate] of owner) {
    it(`${ph.name}; the owner has ${label}: .git/index is identical afterwards, HEAD is where the run started, the ledger record is gone, no command is printed`, async () => {
      const r = fresh();
      await ph.setup?.(r);
      const idx = join(r.root, '.git/index');
      const hash = () => (existsSync(idx) ? createHash('sha256').update(readFileSync(idx)).digest('hex') : null);
      const startedAt = r.git('rev-parse', 'HEAD').trim(); // after the set-up, before the run
      let injected = false; let mine: string | null | undefined;
      const err = await caught(ph.run(r, () => { mutate(r, ph.ledger); injected = true; mine = hash(); }));
      expect(injected).toBe(true);
      expect(hash()).toBe(mine); // the owner's index is exactly what the owner left it
      expect(r.git('rev-parse', 'HEAD').trim()).toBe(startedAt); // no commit is left
      noCommands(err.message);
      expect(existsSync(join(r.root, ph.ledger))).toBe(false);
    });
  }
});

describe('X-47: "no file was changed" is not said when a file was deliberately left as somebody else\'s version', () => {
  it('an occupied ledger temp name and an owner edit of a written file', async () => {
    const r = fresh();
    r.write('studio/ledger/B-0001.json.tmp', 'owner');
    const real = ledgerMod.writeLedgerFile;
    vi.spyOn(ledgerMod, 'writeLedgerFile').mockImplementationOnce((...a: Parameters<typeof real>) => { r.write(TYPES_PATH, 'owner edit'); return real(...a); }); // the owner edits the file after it was written and read back, just before the record is written
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20)]));
    expect(err.message).not.toMatch(/no file was changed/i);
    expect(err.message).toMatch(/changed by something else/);
    expect(Buffer.from(r.read(TYPES_PATH)).toString()).toBe('owner edit');
  });
});
