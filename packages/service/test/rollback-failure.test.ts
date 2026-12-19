// Step C1 (F-168, F-169, F-170, F-175): failure paths of rollback and apply, and ledger statuses after rollbacks across rollbacks.
// Every test works in its own throw-away repo (helpers.makeRepo); the real project repository is never touched.
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { applyBatch, rollbackTo, previewRollback, readLedger, computeStatuses, effectiveValue } from '../src/index';
import { makeRepo, typesChange, typesFixture, marketFixture, TYPES_PATH, MARKET_PATH, type TestRepo } from './helpers';

const repos: TestRepo[] = [];
const fresh = (o?: Parameters<typeof makeRepo>[0]) => { const r = makeRepo(o); repos.push(r); return r; };
afterEach(() => { while (repos.length) repos.pop()!.cleanup(); });
const MANAGED = ['server-copy'];
const apply = (r: TestRepo, changes: Parameters<typeof applyBatch>[0]['changes'], summary = 's', testHooks?: unknown) =>
  applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes, summary, ...(testHooks ? { testHooks } : {}) } as Parameters<typeof applyBatch>[0]);
const rollback = (r: TestRepo, target: string, testHooks?: unknown) =>
  rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target, ...(testHooks ? { testHooks } : {}) } as Parameters<typeof rollbackTo>[0]);
const text = (r: TestRepo, rel = TYPES_PATH) => new TextDecoder().decode(r.read(rel));
const tags = (r: TestRepo) => r.git('tag', '--list', 'studio/*').trim().split('\n').filter(Boolean);
const lock = (r: TestRepo, rel: string) => { mkdirSync(dirname(join(r.root, rel)), { recursive: true }); writeFileSync(join(r.root, rel), ''); };
const unlock = (r: TestRepo, rel: string) => rmSync(join(r.root, rel), { force: true });
const nothingStaged = (r: TestRepo) => r.git('diff', '--cached', '--name-only').trim() === '';

describe('F-168: a failed rollback leaves nothing behind', () => {
  it('rollback commit fails (locked branch ref): no ledger record, nothing staged, files and tags as before, and the next apply and rollback work', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    await apply(r, [typesChange(r, 'AlphaItem', 40, 25, 'P-2')]);
    const bytes = Array.from(r.read(TYPES_PATH));
    const head = r.git('rev-parse', 'HEAD');
    const tagsBefore = tags(r);
    lock(r, '.git/refs/heads/main.lock');
    await expect(rollback(r, 'studio/B-0001-before')).rejects.toThrow();
    expect(existsSync(join(r.root, 'studio/ledger/R-0001.json'))).toBe(false);
    expect(nothingStaged(r)).toBe(true);
    expect(tags(r)).toEqual(tagsBefore); // the rollback's "before" tag is deleted again
    expect(Array.from(r.read(TYPES_PATH))).toEqual(bytes);
    expect(r.git('status', '--porcelain').trim()).toBe('');
    expect(r.git('rev-parse', 'HEAD')).toBe(head);
    expect(readLedger(r.root).rollbacks).toEqual([]); // History must not show the rollback
    unlock(r, '.git/refs/heads/main.lock');
    const next = await apply(r, [typesChange(r, 'BetaItem', 30, 20, 'P-3')]);
    expect(next.batch).toBe('B-0003');
    const rb = await rollback(r, 'studio/B-0001-before');
    expect(rb.id).toBe('R-0001'); // the failed attempt did not use up a number
    expect(readLedger(r.root).rollbacks.map((x) => x.id)).toEqual(['R-0001']);
  });

  it('a failure after the ledger record and the restored files are staged unstages and deletes them (leftover-staged-file case)', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    const bytes = Array.from(r.read(TYPES_PATH));
    await expect(rollback(r, 'studio/B-0001-before', { afterStage: () => { throw new Error('simulated crash after staging'); } })).rejects.toThrow(/simulated crash after staging/);
    expect(nothingStaged(r)).toBe(true);
    expect(existsSync(join(r.root, 'studio/ledger/R-0001.json'))).toBe(false);
    expect(tags(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before']);
    expect(Array.from(r.read(TYPES_PATH))).toEqual(bytes);
    expect(r.git('status', '--porcelain').trim()).toBe('');
    const next = await apply(r, [typesChange(r, 'BetaItem', 30, 20, 'P-3')]);
    expect(next.batch).toBe('B-0002');
  });

  it('the commit is made but the "after" tag cannot be written: the commit is taken back, nothing is left behind', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    const bytes = Array.from(r.read(TYPES_PATH));
    const head = r.git('rev-parse', 'HEAD');
    lock(r, '.git/refs/tags/studio/R-0001-after.lock');
    await expect(rollback(r, 'studio/B-0001-before')).rejects.toThrow();
    unlock(r, '.git/refs/tags/studio/R-0001-after.lock');
    expect(r.git('rev-parse', 'HEAD')).toBe(head);
    expect(existsSync(join(r.root, 'studio/ledger/R-0001.json'))).toBe(false);
    expect(nothingStaged(r)).toBe(true);
    expect(tags(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before']);
    expect(Array.from(r.read(TYPES_PATH))).toEqual(bytes);
    expect(r.git('status', '--porcelain').trim()).toBe('');
  });
});

describe('F-169: ledger statuses come from Git ancestry, so rollbacks across rollbacks stay true', () => {
  /** Item1 stands for AlphaItem. */
  const nominalOf = (r: TestRepo, name: string) => Number(new RegExp(`<type name="${name}">[\\s\\S]*?<nominal>(\\d+)</nominal>`).exec(text(r))![1]);

  it('E2: B1, B2, rollback to B1, B3, rollback to B2-after: statuses, effective value, undone lists and the files all agree', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')], 'one');
    await apply(r, [typesChange(r, 'AlphaItem', 40, 25, 'P-2')], 'two');
    const r1 = await rollback(r, 'studio/B-0001-after');
    expect(r1.undoneBatches).toEqual(['B-0002']);
    await apply(r, [typesChange(r, 'BetaItem', 99, 50, 'P-3')], 'three');
    const preview = await previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0002-after' });
    expect(preview.undone.map((u) => u.batch)).toEqual(['B-0003']); // the restore dialog
    const r2 = await rollback(r, 'studio/B-0002-after');
    expect(r2.undoneBatches).toEqual(['B-0003']);
    // the files
    expect(nominalOf(r, 'AlphaItem')).toBe(40);
    expect(nominalOf(r, 'BetaItem')).toBe(20);
    // History
    const ledger = readLedger(r.root);
    const st = (batch: string, field: string) => computeStatuses(ledger).find((s) => s.entry.batch === batch && s.entry.field === field)!.status;
    expect(st('B-0001', 'nominal')).toBe('replaced by B-0002');
    expect(st('B-0002', 'nominal')).toBe('in effect');
    expect(st('B-0003', 'nominal')).toBe('rolled back');
    expect(effectiveValue(ledger, TYPES_PATH, 'AlphaItem', 'nominal')).toBe('40');
    expect(effectiveValue(ledger, TYPES_PATH, 'BetaItem', 'nominal')).toBeUndefined();
  });

  it('several nested rollbacks: B1, B2, R to B1-after, R to B2-after, R to B1-after again undoes B2 and says so', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')], 'one');
    await apply(r, [typesChange(r, 'AlphaItem', 40, 25, 'P-2')], 'two');
    await rollback(r, 'studio/B-0001-after');
    await rollback(r, 'studio/B-0002-after');
    expect(nominalOf(r, 'AlphaItem')).toBe(40);
    const mid = readLedger(r.root);
    expect(effectiveValue(mid, TYPES_PATH, 'AlphaItem', 'nominal')).toBe('40');
    const third = await rollback(r, 'studio/B-0001-after');
    expect(third.undoneBatches).toEqual(['B-0002']); // B-0002 was in effect again, so this rollback really undoes it
    expect(nominalOf(r, 'AlphaItem')).toBe(30);
    const ledger = readLedger(r.root);
    expect(ledger.rollbacks.map((x) => x.id)).toEqual(['R-0001', 'R-0002', 'R-0003']);
    const rows = computeStatuses(ledger);
    expect(rows.filter((s) => s.entry.batch === 'B-0001' && s.entry.field === 'nominal').map((s) => s.status)).toEqual(['in effect']);
    expect(rows.filter((s) => s.entry.batch === 'B-0002').every((s) => s.status === 'rolled back')).toBe(true);
    expect(effectiveValue(ledger, TYPES_PATH, 'AlphaItem', 'nominal')).toBe('30');
  });

  it('a rollback to before everything, then new batches, then a rollback to a batch from before it: every status matches the files', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')], 'one');
    await rollback(r, 'studio/B-0001-before'); // original files again
    await apply(r, [typesChange(r, 'BetaItem', 99, 50, 'P-2')], 'two'); // B-0002 sits on top of the rollback
    await rollback(r, 'studio/B-0001-after'); // back to B-0001's state: B-0001 in effect again, B-0002 undone
    expect(nominalOf(r, 'AlphaItem')).toBe(30);
    expect(nominalOf(r, 'BetaItem')).toBe(20);
    const ledger = readLedger(r.root);
    const status = (batch: string) => computeStatuses(ledger).find((s) => s.entry.batch === batch && s.entry.field === 'nominal')!.status;
    expect(status('B-0001')).toBe('in effect');
    expect(status('B-0002')).toBe('rolled back');
    expect(effectiveValue(ledger, TYPES_PATH, 'AlphaItem', 'nominal')).toBe('30');
    expect(effectiveValue(ledger, TYPES_PATH, 'BetaItem', 'nominal')).toBeUndefined();
  });
});

describe('F-170: a failed restore after a failed batch is not swallowed', () => {
  const tmpDirOf = (p: string) => join(dirname(p), `.${p.split('/').pop()}.studio-tmp`);

  it('names the files that could not be put back, keeps the "before" tag, and the advice in the message works', async () => {
    const r = fresh();
    const original = Array.from(r.read(TYPES_PATH));
    let err: any;
    try {
      await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')], 's', {
        afterWrite: (p: string) => { mkdirSync(join(r.root, tmpDirOf(p))); throw new Error('simulated crash'); }, // a directory where the temporary file must go: the restore cannot write
      });
    } catch (e) { err = e; }
    expect(err, 'the apply must fail').toBeDefined();
    expect(err.code).toBe('restore-failed');
    expect(err.message).toContain(TYPES_PATH); // which file
    expect(err.message).toContain('simulated crash'); // why the batch failed
    expect(err.message).toContain('studio/B-0001-before'); // what to restore from
    expect(err.message).toMatch(/could not be put back/);
    expect(tags(r)).toContain('studio/B-0001-before'); // kept so the owner can recover
    expect(tags(r)).not.toContain('studio/B-0001-after');
    expect(nothingStaged(r)).toBe(true);
    expect(existsSync(join(r.root, 'studio/ledger/B-0001.json'))).toBe(false);
    expect(Array.from(r.read(TYPES_PATH))).not.toEqual(original); // the file really is left changed: this is why the owner is told
    // the steps the message gives, followed exactly
    rmSync(join(r.root, tmpDirOf(TYPES_PATH)), { recursive: true });
    r.git('restore', '--source=studio/B-0001-before', '--', TYPES_PATH);
    r.git('tag', '-d', 'studio/B-0001-before');
    expect(Array.from(r.read(TYPES_PATH))).toEqual(original);
    const next = await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    expect(next.batch).toBe('B-0001');
  });
});

describe('F-175: the rollback preview lists a renamed file correctly', () => {
  it('a file renamed by hand and another edited by hand show their real paths, not a status letter', async () => {
    const OTHER = 'server-copy/db/other.xml';
    const body = '<?xml version="1.0" encoding="utf-8"?>\n<types>\n' + '  <type name="X"><nominal>1</nominal></type>\n'.repeat(20) + '</types>\n';
    const r = fresh({ files: { [TYPES_PATH]: typesFixture(), [MARKET_PATH]: marketFixture(), [OTHER]: body } });
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    r.git('mv', OTHER, 'server-copy/db/renamed.xml');
    r.write(MARKET_PATH, text(r, MARKET_PATH).replace('75.0', '80.0'));
    r.git('add', '-A'); r.git('commit', '-qm', 'owner renamed one file and edited another');
    const p = await previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' });
    const files = [...p.files].sort((a, b) => a.path.localeCompare(b.path));
    expect(files).toEqual([
      { path: MARKET_PATH, change: 'modified' },
      { path: OTHER, change: 'added' }, // going back puts the old name back ...
      { path: 'server-copy/db/renamed.xml', change: 'deleted' }, // ... and removes the new one
      { path: TYPES_PATH, change: 'modified' },
    ].sort((a, b) => a.path.localeCompare(b.path)));
    const done = await rollback(r, 'studio/B-0001-before');
    expect(done.restoreVerified).toBe(true);
    expect(r.exists(OTHER)).toBe(true);
    expect(r.exists('server-copy/db/renamed.xml')).toBe(false);
  });
});
