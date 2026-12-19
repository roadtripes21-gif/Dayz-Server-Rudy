import { describe, it, expect, afterEach } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { applyBatch, rollbackTo, readLedger, computeStatuses, effectiveValue } from '../src/index';
import { makeRepo, typesChange, priceChange, TYPES_PATH, MARKET_PATH, README, type TestRepo } from './helpers';

const repos: TestRepo[] = [];
const fresh = (o?: Parameters<typeof makeRepo>[0]) => { const r = makeRepo(o); repos.push(r); return r; };
afterEach(() => { while (repos.length) repos.pop()!.cleanup(); });
const MANAGED = ['server-copy'];
const same = (a: Uint8Array, b: Uint8Array) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;

async function twoBatches(r: TestRepo) {
  await applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [typesChange(r, 'AlphaItem', 30, 20, 'P-1')], summary: 'one' });
  await applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [typesChange(r, 'AlphaItem', 40, 25, 'P-2'), priceChange(r, 'fal', 20000, 'P-3')], summary: 'two' });
}

describe('rollbackTo (temporary repos, synthetic fixtures)', () => {
  it('returns everything to the chosen point, undoing all later changes, as a new forward commit', async () => {
    const r = fresh();
    const t0 = r.read(TYPES_PATH); const m0 = r.read(MARKET_PATH);
    await twoBatches(r);
    const commitsBefore = Number(r.git('rev-list', '--count', 'HEAD'));
    const res = await rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' });
    expect(res.id).toBe('R-0001');
    expect(res.undoneBatches).toEqual(['B-0001', 'B-0002']);
    expect(same(r.read(TYPES_PATH), t0)).toBe(true);
    expect(same(r.read(MARKET_PATH), m0)).toBe(true);
    expect(Number(r.git('rev-list', '--count', 'HEAD'))).toBe(commitsBefore + 1); // history kept, nothing rewritten
    expect(r.git('status', '--porcelain').trim()).toBe('');
    expect(r.git('tag', '--list', 'studio/R-0001-*').trim().split('\n').sort()).toEqual(['studio/R-0001-after', 'studio/R-0001-before']);
    expect(res.restoreVerified).toBe(true);
  });

  it('keeps the whole ledger and marks undone batches (the history is never erased)', async () => {
    const r = fresh();
    await twoBatches(r);
    await rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' });
    expect(existsSync(join(r.root, 'studio/ledger/B-0001.json'))).toBe(true);
    expect(existsSync(join(r.root, 'studio/ledger/B-0002.json'))).toBe(true);
    expect(existsSync(join(r.root, 'studio/ledger/R-0001.json'))).toBe(true);
    const ledger = readLedger(r.root);
    expect(ledger.rollbacks[0]).toMatchObject({ id: 'R-0001', undone: ['B-0001', 'B-0002'], target: 'studio/B-0001-before' });
    const st = computeStatuses(ledger);
    expect(st.every((s) => s.status === 'rolled back')).toBe(true);
    expect(effectiveValue(ledger, TYPES_PATH, 'AlphaItem', 'nominal')).toBeUndefined(); // back to the original file value
  });

  it('a partial rollback keeps earlier batches in effect and un-supersedes them', async () => {
    const r = fresh();
    await twoBatches(r);
    await rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-after' });
    const ledger = readLedger(r.root);
    expect(ledger.rollbacks[0]!.undone).toEqual(['B-0002']);
    const st = computeStatuses(ledger);
    const nominalB1 = st.find((s) => s.entry.batch === 'B-0001' && s.entry.field === 'nominal')!;
    expect(nominalB1.status).toBe('in effect'); // no longer replaced, because B-0002 was undone
    expect(effectiveValue(ledger, TYPES_PATH, 'AlphaItem', 'nominal')).toBe('30');
    // a later batch gets the next number and supersedes correctly again
    await applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [typesChange(r, 'AlphaItem', 50, 30, 'P-9')], summary: 'three' });
    const l2 = readLedger(r.root);
    expect(l2.batches.map((b) => b.batch)).toEqual(['B-0001', 'B-0002', 'B-0003']);
    expect(effectiveValue(l2, TYPES_PATH, 'AlphaItem', 'nominal')).toBe('50');
  });

  it('removes files that were added after the chosen point (no overlay), and leaves unrelated paths alone', async () => {
    const r = fresh();
    await applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [typesChange(r, 'AlphaItem', 30, 20)], summary: 'one' });
    r.write('server-copy/mods/Added/added.json', '{"added": true}');
    r.git('add', 'server-copy/mods/Added/added.json'); r.git('commit', '-qm', 'owner added a file');
    r.write(README, 'unrelated work in progress\n');
    await rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-after' });
    expect(existsSync(join(r.root, 'server-copy/mods/Added/added.json'))).toBe(false);
    expect(new TextDecoder().decode(r.read(README))).toBe('unrelated work in progress\n');
    expect(r.git('status', '--porcelain').trimEnd()).toBe(' M README.md');
  });

  it('refuses when a managed file is dirty, when the target is not in history, or when there is nothing to undo', async () => {
    const r = fresh();
    await twoBatches(r);
    r.write(TYPES_PATH, 'hand edit');
    await expect(rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' })).rejects.toMatchObject({ code: 'external-change' });
    r.git('checkout', '--', TYPES_PATH);
    await expect(rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/nope' })).rejects.toMatchObject({ code: 'bad-target' });
    await expect(rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'HEAD' })).rejects.toMatchObject({ code: 'nothing-to-roll-back' });
    // a target that is not an ancestor of HEAD
    r.git('checkout', '-q', '-b', 'side', 'studio/B-0001-before'); r.write('server-copy/side.txt', 's'); r.git('add', '-A'); r.git('commit', '-qm', 'side');
    const sideCommit = r.git('rev-parse', 'HEAD').trim();
    r.git('checkout', '-q', 'main');
    await expect(rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: sideCommit })).rejects.toMatchObject({ code: 'bad-target' });
  });

  it('works across several rollbacks with their own numbering', async () => {
    const r = fresh();
    await twoBatches(r);
    await rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0002-before' });
    await applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [typesChange(r, 'BetaItem', 99, 50, 'P-8')], summary: 'three' });
    const second = await rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' });
    expect(second.id).toBe('R-0002');
    expect(second.undoneBatches).toEqual(['B-0001', 'B-0003']); // B-0002 was already undone by R-0001
  });
});
