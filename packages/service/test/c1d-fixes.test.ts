// Step C1d (F-223 to F-226): the final small fix round for step C1. Each test is a reproduction from the Codex C1c re-check (X-11 to X-14).
// Every test works in its own throw-away repo.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { PrivateIndex } from '../src/batch/commit';
import { existsSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { applyBatch, rollbackTo, previewRollback, readLedger, computeStatuses, effectiveValue, undoneBatches } from '../src/index';
import { folderWithoutGit, makeRepo, typesChange, TYPES_PATH, MARKET_PATH, type TestRepo } from './helpers';

const repos: TestRepo[] = [];
const fresh = () => { const r = makeRepo(); repos.push(r); return r; };
afterEach(() => { vi.restoreAllMocks(); while (repos.length) repos.pop()!.cleanup(); });
const MANAGED = ['server-copy'];
const apply = (r: TestRepo, changes: Parameters<typeof applyBatch>[0]['changes'], testHooks?: unknown) =>
  applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes, summary: 's', ...(testHooks ? { testHooks } : {}) } as Parameters<typeof applyBatch>[0]);
const rollback = (r: TestRepo, target: string, testHooks?: unknown) =>
  rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target, ...(testHooks ? { testHooks } : {}) } as Parameters<typeof rollbackTo>[0]);
const tags = (r: TestRepo) => r.git('tag', '--list', 'studio/*').trim().split('\n').filter(Boolean);
const caught = async (p: Promise<unknown>): Promise<any> => { try { await p; } catch (e) { return e; } throw new Error('expected the call to fail, but it succeeded'); };
const twoBatches = async () => {
  const r = fresh();
  await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
  await apply(r, [typesChange(r, 'AlphaItem', 40, 25, 'P-2')]);
  return r;
};

describe('F-224 (X-12): a final check that could not run is a failure, never "nothing found"', () => {
  it('the check cannot run after the tag (Studio\'s own index cannot be made): the rollback is not reported verified; the commit, the snapshots and the outside file are kept', async () => {
    const r = await twoBatches();
    const err = await caught(rollback(r, 'studio/B-0001-after', { afterTag: () => { r.write(TYPES_PATH, 'private'); vi.spyOn(PrivateIndex, 'create').mockRejectedValue(new Error('could not read the index')); } }));
    expect(err.code).toBe('snapshot-verify-failed');
    expect(err.message).toMatch(/could not (be )?(check|read)/i);
    expect(err.message).toContain('studio/R-0001-after'); // the commit and the snapshot are kept
    expect(new TextDecoder().decode(r.read(TYPES_PATH))).toBe('private'); // the outside file content is untouched
    expect(tags(r)).toContain('studio/R-0001-after');
    expect(tags(r)).toContain('studio/R-0001-before');
  });
});

describe('FR6: the owner\'s own index is not what the final check reads', () => {
  it('the owner\'s index is unreadable after the tag: Studio does not depend on it; the changed outside file is named (external-change), the commit and snapshots are kept', async () => {
    const r = await twoBatches();
    const err = await caught(rollback(r, 'studio/B-0001-after', { afterTag: () => { r.write(TYPES_PATH, 'private'); writeFileSync(join(r.root, '.git/index'), 'not an index'); } }));
    expect(err.code).toBe('external-change');
    expect(err.message).toContain(TYPES_PATH);
    expect(tags(r)).toContain('studio/R-0001-after');
  });
});

describe('F-225 (X-13): the old accumulated lists are for "no Git repository", not for "Git could not be asked"', () => {
  it('a malformed .git/config after two rollbacks: History is unavailable, not the old wrong list', async () => {
    const r = await twoBatches();
    await rollback(r, 'studio/B-0001-after');
    await rollback(r, 'studio/B-0002-after');
    writeFileSync(join(r.root, '.git/config'), '[core\n  broken');
    const l = readLedger(r.root);
    expect(l.unavailable).toBeTruthy();
    expect(computeStatuses(l).every((s) => s.status === 'unavailable')).toBe(true);
    expect(() => effectiveValue(l, TYPES_PATH, 'AlphaItem', 'nominal')).toThrow(/unavailable/i);
  });
  it('control: a plain folder with no Git at all still uses the old rollback lists', () => {
    const dir = folderWithoutGit();
    try {
      mkdirSync(join(dir, 'studio/ledger'), { recursive: true });
      writeFileSync(join(dir, 'studio/ledger/B-0001.json'), JSON.stringify({ batch: 'B-0001', createdAt: 'x', summary: 's', files: [], entries: [], tags: { before: 'studio/B-0001-before', after: 'studio/B-0001-after' } }));
      writeFileSync(join(dir, 'studio/ledger/R-0001.json'), JSON.stringify({ id: 'R-0001', createdAt: 'x', target: 't', targetCommit: 'c', undone: ['B-0001'], tags: { before: 'a', after: 'b' } }));
      const l = readLedger(dir);
      expect(l.unavailable).toBeUndefined();
      expect([...undoneBatches(l)]).toEqual(['B-0001']);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('F-223 (X-11): a working copy that hides files from Git is refused before anything is written', () => {
  const MARKET_DIR = 'server-copy/mods';
  const variants: { name: string; set: (r: TestRepo) => void; undo: (r: TestRepo) => void; mention: RegExp }[] = [
    { name: 'sparse-checkout (no-cone, mods excluded)', set: (r) => r.git('sparse-checkout', 'set', '--no-cone', '/*', `!/${MARKET_DIR}/`), undo: (r) => r.git('sparse-checkout', 'disable'), mention: /sparse-checkout/i },
    { name: 'skip-worktree on a managed file', set: (r) => r.git('update-index', '--skip-worktree', '--', MARKET_PATH), undo: (r) => r.git('update-index', '--no-skip-worktree', '--', MARKET_PATH), mention: /skip-worktree/ },
    { name: 'assume-unchanged on a managed file', set: (r) => r.git('update-index', '--assume-unchanged', '--', MARKET_PATH), undo: (r) => r.git('update-index', '--no-assume-unchanged', '--', MARKET_PATH), mention: /assume-unchanged/ },
  ];
  for (const v of variants) {
    it(`${v.name}: rollback is refused, nothing is changed, and it works after the owner undoes the setting`, async () => {
      const r = await twoBatches();
      v.set(r);
      const head = r.git('rev-parse', 'HEAD').trim(); const tagsBefore = tags(r);
      const err = await caught(rollback(r, 'studio/B-0001-after'));
      expect(err.code).toBe('external-change');
      expect(err.message).toMatch(v.mention);
      expect(err.message).toMatch(/Ask for help/); expect(err.message).not.toMatch(/terminal|\bgit [a-z-]+ -/); // no command (the owner, 19 Dec 2026)
      expect(err.message).not.toMatch(/git (sparse-checkout|update-index)/);
      expect(r.git('rev-parse', 'HEAD').trim()).toBe(head);
      expect(tags(r)).toEqual(tagsBefore);
      expect(existsSync(join(r.root, 'studio/ledger/R-0001.json'))).toBe(false);
      const p = await previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-after' });
      expect(p.blocked).toMatch(v.mention); // the restore dialog shows why
      v.undo(r);
      const ok = await rollback(r, 'studio/B-0001-after');
      expect(ok.restoreVerified).toBe(true);
    });
  }
  it('apply is refused the same way, and works after the owner undoes the setting', async () => {
    const r = fresh();
    r.git('update-index', '--skip-worktree', '--', MARKET_PATH);
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]));
    expect(err.code).toBe('external-change');
    expect(err.message).toContain(MARKET_PATH);
    expect(tags(r)).toEqual([]);
    r.git('update-index', '--no-skip-worktree', '--', MARKET_PATH);
    expect((await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')])).batch).toBe('B-0001');
  });
  it('a normal repository is not refused (the check is not always refusing)', async () => {
    const r = await twoBatches();
    expect((await rollback(r, 'studio/B-0001-after')).restoreVerified).toBe(true);
  });
});

describe('F-226 (X-14): a failed apply names untracked files in the managed folders, never deletes them', () => {
  it('desktop.ini created during the apply, then a failure: the first error names the file; after the owner removes it the next apply works', async () => {
    const r = await twoBatches();
    const err = await caught(apply(r, [typesChange(r, 'BetaItem', 50, 30, 'P-3')], { afterWrite: () => { r.write('server-copy/desktop.ini', 'x'); throw new Error('stop'); } }));
    expect(err.message).toContain('stop');
    expect(err.message).toContain('server-copy/desktop.ini');
    expect(err.message).toMatch(/did not touch/);
    expect(existsSync(join(r.root, 'server-copy/desktop.ini'))).toBe(true); // never deleted
    expect(tags(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before', 'studio/B-0002-after', 'studio/B-0002-before']);
    rmSync(join(r.root, 'server-copy/desktop.ini'));
    expect((await apply(r, [typesChange(r, 'BetaItem', 50, 30, 'P-3')])).batch).toBe('B-0003');
  });
});
