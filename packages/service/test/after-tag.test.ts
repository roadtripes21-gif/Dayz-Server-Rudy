// F-135: Git makes the commit but cannot create the "after" tag. One retry, then this batch's own commit is undone,
// and only when HEAD is exactly that commit. Throw-away Git repos, synthetic fixtures.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { applyBatch } from '../src/index';
import { healIndex, pendingStaging } from '../src/batch/commit';
import { makeRepo, typesChange, listDir, sha, TYPES_PATH, type TestRepo } from './helpers';

const repos: TestRepo[] = [];
const fresh = () => { const r = makeRepo(); repos.push(r); return r; };
afterEach(() => { while (repos.length) repos.pop()!.cleanup(); });

const AFTER_LOCK = '.git/refs/tags/studio/B-0001-after.lock';
const lock = (r: TestRepo, rel: string) => { const p = join(r.root, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, ''); return () => rmSync(p); };
const head = (r: TestRepo) => r.git('rev-parse', 'HEAD').trim();
const tags = (r: TestRepo) => r.git('tag', '--list', 'studio/*').trim().split('\n').filter(Boolean);
const apply = (r: TestRepo, beforeTagRetry: () => void) =>
  applyBatch({ repoRoot: r.root, managedRoots: ['server-copy'], changes: [typesChange(r, 'AlphaItem', 30, 20)], summary: 's', testHooks: { beforeTagRetry } });

describe('applyBatch when the "after" tag cannot be created (F-135)', () => {
  it('tries once more, and carries on as a normal success if that works', async () => {
    const r = fresh();
    const unlock = lock(r, AFTER_LOCK);
    let retries = 0;
    const res = await apply(r, () => { retries++; unlock(); });
    expect(retries).toBe(1);
    expect(res).toMatchObject({ batch: 'B-0001', snapshotsVerified: true, commit: head(r) });
    expect(tags(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before']);
    expect(r.git('rev-parse', 'studio/B-0001-after').trim()).toBe(head(r));
    expect(r.git('status', '--porcelain').trim()).toBe('');
  });

  it('changes nothing more when HEAD was moved by something else, and says what state Git is in', async () => {
    const r = fresh();
    const was = sha(r.read(TYPES_PATH));
    lock(r, AFTER_LOCK);
    let made = '';
    const e: any = await apply(r, () => { made = head(r); r.git('update-ref', 'HEAD', r.git('commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'something else').trim(), made); /* another Git operation that does not use the index (FR6: a plain `git commit` would commit the owner's own index) */ }).then(() => null, (x) => x);
    expect(e).toMatchObject({ code: 'git-failed' });
    expect(e.message).toMatch(/^Git still holds batch B-0001 .*HEAD has moved.*check the Git history/);
    expect(e.message).not.toMatch(/nothing was written/i);
    expect(r.git('log', '-1', '--format=%s').trim()).toBe('something else');
    expect(r.git('rev-parse', 'HEAD~1').trim()).toBe(made);
    expect(tags(r)).toEqual(['studio/B-0001-before']);
    expect(listDir(r.root, 'studio/ledger')).toEqual(['B-0001.json']);
    expect(sha(r.read(TYPES_PATH))).not.toBe(was);
    // FR7 (X-71): a failure never writes the owner's index. The unfinished staging update is recorded, and the next save or restore finishes it
    expect(r.git('diff', '--cached', '--name-only').trim()).not.toBe('');
    expect(await pendingStaging(r.root)).toBe(made);
    // FR8 (X-87): the branch moved on, but the later commit left Studio's paths as Studio made them, so the recorded update is still Studio's to finish
    expect(await healIndex(r.root)).toBe(true);
    expect(r.git('status', '--porcelain').trim()).toBe('');
    expect(await pendingStaging(r.root)).toBeNull();
  });

  it('keeps the new files, with nothing left staged, when its own commit cannot be undone', async () => {
    const r = fresh();
    const was = sha(r.read(TYPES_PATH));
    lock(r, AFTER_LOCK);
    let made = '';
    const e: any = await apply(r, () => { made = head(r); lock(r, '.git/refs/heads/main.lock'); }).then(() => null, (x) => x);
    expect(e).toMatchObject({ code: 'git-failed' });
    expect(e.message).toMatch(/^Git still holds batch B-0001 .*could not be undone.*check the Git history/);
    expect(head(r)).toBe(made);
    expect(listDir(r.root, 'studio/ledger')).toEqual(['B-0001.json']);
    expect(sha(r.read(TYPES_PATH))).not.toBe(was);
    // FR7 (X-71): the owner's index is not written by the failure; the recorded staging update is finished by the next save or restore
    expect(await pendingStaging(r.root)).toBe(made);
    await healIndex(r.root);
    expect(r.git('diff', '--cached', '--name-only').trim()).toBe('');
    expect(r.git('status', '--porcelain').trim()).toBe('');
  });
});
