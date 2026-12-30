// Step C1c (F-214 to F-221): the second fix round for step C1. Each test is one reproduction from
// docs/reviews/2026-12-16-step-c1/codex-c1b-recheck.md (appendices F, G, H). Every test works in its own throw-away repo.
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, writeFileSync, mkdirSync, rmSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { applyBatch, rollbackTo, previewRollback, readLedger, computeStatuses, effectiveValue, undoneBatches } from '../src/index';
import { finishCleanup, type CleanupScope } from '../src/batch/recovery';
import { healIndex, pendingStaging } from '../src/batch/commit';
import { folderWithoutGit, makeRepo, gitPriv, typesChange, TYPES_PATH, type TestRepo } from './helpers';

const repos: TestRepo[] = [];
const fresh = () => { const r = makeRepo(); repos.push(r); return r; };
afterEach(() => { while (repos.length) repos.pop()!.cleanup(); });
const MANAGED = ['server-copy'];
const apply = (r: TestRepo, changes: Parameters<typeof applyBatch>[0]['changes'], testHooks?: unknown) =>
  applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes, summary: 's', ...(testHooks ? { testHooks } : {}) } as Parameters<typeof applyBatch>[0]);
const rollback = (r: TestRepo, target: string, testHooks?: unknown) =>
  rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target, ...(testHooks ? { testHooks } : {}) } as Parameters<typeof rollbackTo>[0]);
const tags = (r: TestRepo) => r.git('tag', '--list', 'studio/*').trim().split('\n').filter(Boolean);
const nothingStaged = (r: TestRepo) => r.git('diff', '--cached', '--name-only').trim() === '';
const lock = (r: TestRepo, rel: string) => { mkdirSync(dirname(join(r.root, rel)), { recursive: true }); writeFileSync(join(r.root, rel), ''); };
const unlock = (r: TestRepo, rel: string) => rmSync(join(r.root, rel), { force: true });
const nominalOf = (r: TestRepo, name: string) => Number(new RegExp(`<type name="${name}">[\\s\\S]*?<nominal>(\\d+)</nominal>`).exec(new TextDecoder().decode(r.read(TYPES_PATH)))![1]);
const caught = async (p: Promise<unknown>): Promise<any> => { try { await p; } catch (e) { return e; } throw new Error('expected the call to fail, but it succeeded'); };
const words = (line: string): string[] => [...line.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]!);
const commandsIn = (message: string): string[][] => message.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('git ')).map((l) => words(l).slice(1));
const L1 = 'studio/ledger/R-0001.json';

/** Two batches (30, then 40) in a repo. */
const twoBatches = async () => {
  const r = fresh();
  await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
  await apply(r, [typesChange(r, 'AlphaItem', 40, 25, 'P-2')]);
  return r;
};
/** The state every refused rollback must leave: HEAD, bytes, tags and staging as before, no rollback record, and the next apply works. */
async function expectUntouched(r: TestRepo, before: { head: string; bytes: number[]; tags: string[] }) {
  expect(r.git('rev-parse', 'HEAD').trim()).toBe(before.head);
  expect(Array.from(r.read(TYPES_PATH))).toEqual(before.bytes);
  expect(tags(r)).toEqual(before.tags);
  expect(nothingStaged(r)).toBe(true);
  expect(existsSync(join(r.root, L1))).toBe(false);
  expect(readLedger(r.root).rollbacks).toEqual([]);
  expect(r.git('status', '--porcelain').trim()).toBe('');
  expect((await apply(r, [typesChange(r, 'BetaItem', 30, 20, 'P-9')])).batch).toBe('B-0003');
}
const snapshot = (r: TestRepo) => ({ head: r.git('rev-parse', 'HEAD').trim(), bytes: Array.from(r.read(TYPES_PATH)), tags: tags(r) });

describe('F-214 (X-1): the ledger record is checked in the commit, byte for byte', () => {
  it('reproduction A: the record is reset out of the index before the commit: the commit is taken back, never verified', async () => {
    const r = await twoBatches(); const before = snapshot(r);
    const err = await caught(rollback(r, 'studio/B-0001-after', { beforeCommit: (c: { indexFile: string }) => { gitPriv(r, c, 'reset', '-q', '--', L1); } }));
    expect(err.code).toBe('snapshot-verify-failed');
    await expectUntouched(r, before);
  });
  it('reproduction B: the record is replaced by "{}" and staged: the commit is taken back, never verified', async () => {
    const r = await twoBatches(); const before = snapshot(r);
    const err = await caught(rollback(r, 'studio/B-0001-after', { beforeCommit: (c: { indexFile: string }) => { r.write(L1, '{}'); gitPriv(r, c, 'add', '--', L1); } }));
    expect(err.code).toBe('snapshot-verify-failed');
    await expectUntouched(r, before);
  });
  it('a good rollback commits exactly the record that was written', async () => {
    const r = await twoBatches();
    const res = await rollback(r, 'studio/B-0001-after');
    expect(res.restoreVerified).toBe(true);
    expect(r.git('show', `HEAD:${L1}`)).toBe(new TextDecoder().decode(r.read(L1)));
  });
});

describe('F-215 (X-2): the working copy is read back before success, and a changed file is never overwritten', () => {
  it('a file written between the last check and the commit: reported by name, left as it is, commit and snapshots kept', async () => {
    const r = await twoBatches();
    const err = await caught(rollback(r, 'studio/B-0001-after', { beforeCommit: () => { r.write(TYPES_PATH, 'changed'); } }));
    expect(err.code).toBe('external-change');
    expect(err.message).toContain(TYPES_PATH);
    expect(err.message).toMatch(/did not (change|touch|overwrite)/i);
    expect(err.message).toContain('studio/R-0001-after'); // says the commit and the snapshots were kept
    expect(new TextDecoder().decode(r.read(TYPES_PATH))).toBe('changed'); // not overwritten
    expect(tags(r)).toContain('studio/R-0001-after');
    expect(tags(r)).toContain('studio/R-0001-before');
    // FR6: no Git command is printed; the owner puts the rolled-back file in place by hand, then Studio works again
    expect(commandsIn(err.message)).toEqual([]);
    r.git('restore', '--source=studio/R-0001-after', '--worktree', '--', TYPES_PATH);
    // FR8 (X-90): the failure is found BEFORE the owner's staging area is touched, so the staging update is left recorded as unfinished; the next save or restore finishes it
    expect(await pendingStaging(r.root)).toBe(r.git('rev-parse', 'HEAD').trim());
    expect(await healIndex(r.root)).toBe(true);
    expect(await pendingStaging(r.root)).toBeNull();
    expect(r.git('status', '--porcelain').trim()).toBe('');
    expect(nominalOf(r, 'AlphaItem')).toBe(30);
    expect((await apply(r, [typesChange(r, 'BetaItem', 30, 20, 'P-9')])).batch).toBe('B-0003');
  });
});

describe('F-217 (X-4): clean-up changes no ref when HEAD is not where this run left it', () => {
  it('rollback: another Git operation moved HEAD before the commit: HEAD stays where it was moved, the message says so, no undo command is printed', async () => {
    const r = await twoBatches();
    const moved = r.git('rev-parse', 'HEAD~1').trim();
    const err = await caught(rollback(r, 'studio/B-0001-after', { afterStage: () => { r.git('update-ref', 'HEAD', 'HEAD~1'); throw new Error('stop'); } }));
    expect(err.message).toMatch(/moved/i);
    expect(err.message).toContain('stop');
    expect(r.git('rev-parse', 'HEAD').trim()).toBe(moved); // the other operation is preserved
    expect(commandsIn(err.message)).toEqual([]);
    expect(tags(r)).toContain('studio/R-0001-before'); // the recovery point is kept
  });
  it('apply: another Git operation moved HEAD during the apply: HEAD stays, the message says so, no undo command is printed', async () => {
    const r = await twoBatches();
    const moved = r.git('rev-parse', 'HEAD~1').trim();
    const err = await caught(apply(r, [typesChange(r, 'BetaItem', 50, 30, 'P-3')], { afterWrite: () => { r.git('update-ref', 'HEAD', 'HEAD~1'); throw new Error('stop'); } }));
    expect(err.message).toMatch(/moved/i);
    expect(r.git('rev-parse', 'HEAD').trim()).toBe(moved);
    expect(commandsIn(err.message)).toEqual([]);
    expect(tags(r)).toContain('studio/B-0003-before');
  });
});

describe('F-218 (X-5): after a tag retry the verified commit is the one returned, and HEAD must still be it', () => {
  it('HEAD moved during the tag retry: an explicit conflict, nothing undone, the verified commit named', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 10, 'P-1')]);
    lock(r, '.git/refs/tags/studio/R-0001-after.lock');
    const err = await caught(rollback(r, 'studio/B-0001-before', { beforeTagRetry: () => { unlock(r, '.git/refs/tags/studio/R-0001-after.lock'); r.git('reset', '--mixed', 'HEAD~1'); } }));
    expect(err.message).toMatch(/moved/i);
    expect(err.message).toContain(r.git('rev-parse', 'studio/R-0001-after').trim().slice(0, 7));
    expect(commandsIn(err.message)).toEqual([]);
  });
  it('a normal rollback returns the commit its "after" tag names', async () => {
    const r = await twoBatches();
    const res = await rollback(r, 'studio/B-0001-after');
    expect(res.commit).toBe(r.git('rev-parse', res.tags.after).trim());
  });
});

describe('F-219 (X-6) and F-216: History is "unavailable" when an existing repository\'s history cannot be read', () => {
  const nested = async () => {
    const r = await twoBatches();
    await rollback(r, 'studio/B-0001-after');
    await rollback(r, 'studio/B-0002-after');
    r.git('tag', '-d', 'studio/B-0002-after');
    return r;
  };
  const unavailable = (r: TestRepo) => {
    const l = readLedger(r.root);
    expect(l.unavailable).toBeTruthy();
    expect(computeStatuses(l).every((s) => s.status === 'unavailable')).toBe(true);
    expect(() => effectiveValue(l, TYPES_PATH, 'AlphaItem', 'nominal')).toThrow(/unavailable/i);
  };
  it('an invalid tag.sort setting', async () => { const r = await nested(); r.git('config', 'tag.sort', 'nonsense'); unavailable(r); });
  it('a rollback record with an unknown targetCommit', async () => {
    const r = await nested();
    const f = join(r.root, 'studio/ledger/R-0002.json');
    writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), targetCommit: 'badref' }));
    unavailable(r);
  });
  it('a shallow repository (.git/shallow exists) with a missing tag: the recovered commit cannot be trusted', async () => {
    const r = await nested();
    r.write('.git/shallow', r.git('rev-parse', 'HEAD~1'));
    unavailable(r);
    await expect(previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: 'HEAD~1' })).rejects.toMatchObject({ code: 'history-unavailable' });
  });
  it('control: complete history gives the right answer for the same sequence', async () => {
    const r = await nested();
    expect(effectiveValue(readLedger(r.root), TYPES_PATH, 'AlphaItem', 'nominal')).toBe('40');
  });
  it('only with no Git repository at all, the old rollback lists are used', () => {
    const dir = folderWithoutGit();
    try {
      const rec = { batch: 'B-0001', createdAt: 'x', summary: 's', files: [], entries: [], tags: { before: 'studio/B-0001-before', after: 'studio/B-0001-after' } };
      mkdirSync(join(dir, 'studio/ledger'), { recursive: true });
      writeFileSync(join(dir, 'studio/ledger/B-0001.json'), JSON.stringify(rec));
      writeFileSync(join(dir, 'studio/ledger/R-0001.json'), JSON.stringify({ id: 'R-0001', createdAt: 'x', target: 't', targetCommit: 'c', undone: ['B-0001'], tags: { before: 'a', after: 'b' } }));
      const l = readLedger(dir);
      expect(l.unavailable).toBeUndefined();
      expect([...undoneBatches(l)]).toEqual(['B-0001']);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('F-221 (X-9): untracked files in the managed folders are named, never deleted', () => {
  it('desktop.ini appears during the rollback: refused, named, left alone; after the owner removes it the next apply works', async () => {
    const r = await twoBatches();
    const err = await caught(rollback(r, 'studio/B-0001-after', { afterStage: () => { r.write('server-copy/desktop.ini', 'x'); } }));
    expect(err.code).toBe('snapshot-verify-failed');
    expect(err.message).toContain('server-copy/desktop.ini');
    expect(err.message).toMatch(/not touched|did not touch|left it/i);
    expect(err.message).toMatch(/Ask Claude, or someone who can help with your saved files, before you move or delete/);
    expect(existsSync(join(r.root, 'server-copy/desktop.ini'))).toBe(true); // never deleted by Studio
    await expect(apply(r, [typesChange(r, 'BetaItem', 30, 20, 'P-9')])).rejects.toMatchObject({ code: 'external-change' });
    rmSync(join(r.root, 'server-copy/desktop.ini'));
    expect((await apply(r, [typesChange(r, 'BetaItem', 30, 20, 'P-9')])).batch).toBe('B-0003');
    expect((await rollback(r, 'studio/B-0001-after')).id).toBe('R-0001'); // no tag was left to block it
  });
});

describe('F-221: the clean-up itself reads back and names untracked files', () => {
  it('a failure (not a check) while desktop.ini is there: the clean-up names the file, keeps the original error, leaves the file, and the next apply works once it is gone', async () => {
    const r = await twoBatches();
    const err = await caught(rollback(r, 'studio/B-0001-after', { afterStage: () => { r.write('server-copy/desktop.ini', 'x'); throw new Error('stop'); } }));
    expect(err.message).toContain('stop');
    expect(err.message).toContain('server-copy/desktop.ini');
    expect(err.message).toMatch(/did not touch/);
    expect(existsSync(join(r.root, 'server-copy/desktop.ini'))).toBe(true);
    expect(tags(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before', 'studio/B-0002-after', 'studio/B-0002-before']); // no stale R tag blocks the next rollback
    rmSync(join(r.root, 'server-copy/desktop.ini'));
    expect((await apply(r, [typesChange(r, 'BetaItem', 30, 20, 'P-9')])).batch).toBe('B-0003');
  });
  it('when something else is also left over, the "restore-failed" message names the untracked file as well', async () => {
    const r = fresh();
    r.git('tag', 'studio/R-0001-before', 'HEAD');
    const scope: CleanupScope = { repoRoot: r.root, kind: 'rollback', id: 'R-0001', tags: { before: 'studio/R-0001-before', after: 'studio/R-0001-after' }, paths: MANAGED, ledgerRel: L1, preHead: r.git('rev-parse', 'HEAD').trim(), made: '' };
    r.write(L1, '{}\n'); r.git('add', '--', L1); r.write('server-copy/desktop.ini', 'x');
    const err = await caught(finishCleanup(scope, new Error('stop'), false));
    expect(err.code).toBe('restore-failed');
    expect(err.message).toContain('server-copy/desktop.ini');
    expect(err.message).toMatch(/not tracked by Git/);
    expect(commandsIn(err.message).flat().join(' ')).not.toContain('desktop.ini'); // never a command that deletes it
  });
  it('a clean clean-up returns the untracked files it found', async () => {
    const r = fresh();
    r.git('tag', 'studio/R-0001-before', 'HEAD');
    r.write('server-copy/desktop.ini', 'x');
    const scope: CleanupScope = { repoRoot: r.root, kind: 'rollback', id: 'R-0001', tags: { before: 'studio/R-0001-before', after: 'studio/R-0001-after' }, paths: MANAGED, ledgerRel: L1, preHead: r.git('rev-parse', 'HEAD').trim(), made: '' };
    expect(await finishCleanup(scope, new Error('stop'), false)).toEqual(['server-copy/desktop.ini']);
  });
});

describe('F-220 (X-8): negative tests for the mutations that survived', () => {
  it('the pre-commit managed-index refusal stops the rollback BEFORE any commit exists (the reflog shows no commit)', async () => {
    const r = await twoBatches();
    const entries = () => r.git('reflog', 'show', 'HEAD').split('\n').filter((l) => /: commit/.test(l)).length; // commits made, taken back or not
    const before = entries();
    const err = await caught(rollback(r, 'studio/B-0001-after', { afterStage: (c: { indexFile: string }) => { const good = r.read(TYPES_PATH); r.write(TYPES_PATH, 'unexpected'); gitPriv(r, c, 'add', '--', TYPES_PATH); r.write(TYPES_PATH, good); } }));
    expect(err.code).toBe('snapshot-verify-failed'); // FR6: Studio's own staging area was tampered with: stopped before any commit, and everything is put back
    expect(err.message).toMatch(/before anything was committed/);
    expect(entries()).toBe(before); // no commit was made (and taken back)
  });
  it('the final verification reads the snapshot through its tag: a tag moved to the wrong commit is not reported as verified', async () => {
    const r = await twoBatches();
    const res = await rollback(r, 'studio/B-0001-after', { afterTag: () => { r.git('tag', '-f', 'studio/R-0001-after', 'HEAD~1'); } });
    expect(res.restoreVerified).toBe(false);
  });
  it('a good rollback is still reported as verified (the check is not always false)', async () => {
    const r = await twoBatches();
    expect((await rollback(r, 'studio/B-0001-after')).restoreVerified).toBe(true);
  });
  it('a snapshot name of exactly 500 characters that exists is resolved; 501 is refused', async () => {
    const r = await twoBatches();
    const name = 'studio/' + 'abcdefghi/'.repeat(48) + 'abcdefghijkl'; // 7 + 480 + 12 = 499
    const exact500 = name + 'm';
    expect(exact500.length).toBe(500);
    // Windows cannot create a 500-character Git ref (path length limit, "cannot lock ref"), so only Linux checks that it resolves.
    if (process.platform !== 'win32') {
      r.git('tag', exact500, 'studio/B-0001-after');
      const p = await previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: exact500 });
      expect(p.undone.map((u) => u.batch)).toEqual(['B-0002']); // really resolved to B-0001-after
    }
    await expect(previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: exact500 + 'x' })).rejects.toMatchObject({ code: 'bad-target', message: expect.stringContaining('too long') });
  });
});
