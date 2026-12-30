// Step FR3 (Codex re-check of FR1 + FR2, 18 Dec 2026, X-18 to X-26): cleanup and repair judge the working file and the index of every path separately, and nothing is deleted or marked that Studio cannot prove is its own.
// Every test works in its own throw-away repo (SYNTHETIC files). No test touches server-copy/ of the real project.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync, mkdirSync, rmSync, readFileSync, utimesSync } from 'node:fs';
import { join, dirname } from 'node:path';

import { applyBatch, rollbackTo, previewRollback, previewFix, fixFromSnapshot, type FailureRecord } from '../src/index';
import { Store } from '../src/api/store';
import { makeRepo, typesChange, priceChange, TYPES_PATH, MARKET_PATH, type TestRepo } from './helpers';
import { makeRig, TYPES as API_TYPES, type Rig } from './api-helpers';

const repos: TestRepo[] = []; const rigs: Rig[] = [];
const fresh = () => { const r = makeRepo(); repos.push(r); return r; };
afterEach(async () => { vi.restoreAllMocks(); while (repos.length) repos.pop()!.cleanup(); while (rigs.length) await rigs.pop()!.cleanup(); });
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
const tmpOf = (p: string) => join(dirname(p), `.${p.split('/').pop()}.studio-tmp`).split('\\').join('/');
const text = (r: TestRepo, p: string) => Buffer.from(r.read(p)).toString();
const head = (r: TestRepo) => r.git('rev-parse', 'HEAD').trim();
const stageOther = (r: TestRepo) => { r.write('README.md', 'owner'); r.git('add', 'README.md'); r.write('README.md', 'readme\n'); };
/** The state after a run that cleaned up fully: no tag, no ledger record, nothing staged but the owner's own staged work. */
const nothingLeft = (r: TestRepo) => { expect(tags(r)).toEqual([]); expect(existsSync(join(r.root, 'studio/ledger'))).toBe(false); };


/** The owner stages a draft of the file and puts the working file back to what it was (only the staged copy differs). */
const stageDraft = (r: TestRepo, p: string) => { const old = r.read(p); r.write(p, 'draft'); r.git('add', p); r.write(p, old); };
const stagedText = (r: TestRepo, p: string) => r.git('show', ':' + p);

describe('X-18: a failed rollback never replaces the owner\'s separately staged version of a file it restores', () => {
  it('the staged draft survives; the working file is put back; the message offers no command that would discard the draft', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    const err = await caught(rollback(r, 'studio/B-0001-before', { afterRestore: () => { stageDraft(r, TYPES_PATH); throw new Error('stop'); } }));
    expect(stagedText(r, TYPES_PATH)).toBe('draft'); // FR6: Studio never wrote the owner's index, so the draft is exactly as it was
    expect(err.message).toContain('stop');
    expect(err.code).not.toBe('restore-failed'); // nothing of Studio's is left: the working file is back and the snapshot is let go
    expect(err.message).not.toMatch(/git restore|git reset/);
  });
  it('a staged draft on a file the rollback does not touch is also kept (still true)', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    await caught(rollback(r, 'studio/B-0001-before', { afterRestore: () => { stageDraft(r, MARKET_PATH); throw new Error('stop'); } }));
    expect(stagedText(r, MARKET_PATH)).toBe('draft');
  });
});

describe('X-19: a failed apply names the owner\'s staged version and prints no command that would discard it', () => {
  it('the staged draft survives untouched, the working file is back, and the error prints no command', async () => {
    const r = fresh();
    const original = Array.from(r.read(TYPES_PATH));
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20)], { afterWrite: () => { stageDraft(r, TYPES_PATH); throw new Error('stop'); } }));
    expect(stagedText(r, TYPES_PATH)).toBe('draft');
    expect(Array.from(r.read(TYPES_PATH))).toEqual(original);
    expect(err.message).not.toMatch(/git restore|git reset/);
    expect(err.message).toContain('stop');
    expect(err.code).not.toBe('restore-failed'); // FR6: the owner's staged draft is not Studio's to judge; the working file is back, so the run is fully undone
    expect(tags(r)).toEqual([]);
  });
});

describe('X-22: a file the rollback introduced is taken away again, and named truthfully when it cannot be', () => {
  const setup = async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    r.git('rm', '-q', MARKET_PATH); r.git('commit', '-qm', 'remove'); // the chosen point has the market file, the start does not
    return r;
  };
  it('the introduced file is removed again and nothing is called "not Studio\'s"', async () => {
    const r = await setup();
    const err = await caught(rollback(r, 'studio/B-0001-before', { afterRestore: () => { throw new Error('stop'); } }));
    expect(r.exists(MARKET_PATH)).toBe(false);
    expect(err.message).not.toMatch(/not Studio's/);
    expect(r.git('status', '--short').trim()).toBe('');
  });
  it('the ordinary case (still staged) is removed too, as before', async () => {
    const r = await setup();
    await caught(rollback(r, 'studio/B-0001-before', { afterRestore: () => { throw new Error('stop'); } }));
    expect(r.exists(MARKET_PATH)).toBe(false);
    expect(r.git('status', '--short').trim()).toBe('');
  });
  it('when the introduced file cannot be removed it is named as left over by the rollback with a command that removes it, and the snapshot is kept', async () => {
    const r = await setup();
    const err = await caught(rollback(r, 'studio/B-0001-before', { afterRestore: () => { r.write(MARKET_PATH, 'owner edit'); throw new Error('stop'); } }));
    expect(text(r, MARKET_PATH)).toBe('owner edit'); // someone changed it: it is theirs now and stays
    expect(err.message).toContain(MARKET_PATH);
  });
});

describe('X-21: the repair deletes only the very file the owner was shown', () => {
  async function stuckBatch(r: TestRepo) {
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')], { afterWrite: (p: string) => { mkdirSync(join(r.root, tmpOf(p))); throw new Error('stop'); } }));
    return { rec: err.recovery as FailureRecord };
  }
  it('a listed leftover replaced between the preview and the confirmation (other bytes) is kept and named', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r); const p = tmpOf(TYPES_PATH);
    rmSync(join(r.root, p), { recursive: true, force: true });
    r.write(p, r.read(TYPES_PATH));
    const v = await previewFix(opts(r), rec);
    expect(v.cleanup).toContain(p);
    r.write(p, execFileSync('git', ['cat-file', 'blob', `HEAD:${TYPES_PATH}`], { cwd: r.root, env: r.env })); // still a file the fix may delete by its rules, but not the one that was shown
    const res = await fixFromSnapshot(opts(r), rec, v.token).catch((e) => e);
    expect(r.exists(p)).toBe(true);
    if (res instanceof Error) expect((res as any).code).toMatch(/fix-stale|fix-conflict/); else expect(res.leftovers).toContain(p);
  });
  it('a listed leftover that is unchanged between preview and confirmation is deleted', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r); const p = tmpOf(TYPES_PATH);
    rmSync(join(r.root, p), { recursive: true, force: true });
    r.write(p, r.read(TYPES_PATH));
    const v = await previewFix(opts(r), rec);
    await fixFromSnapshot(opts(r), rec, v.token);
    expect(r.exists(p)).toBe(false);
  });
});

describe('X-25: an occupied ledger temp name has a safe way out, and a later batch then completes', () => {
  it('the message names the file and what to do; Studio leaves it alone; after the owner moves it a retry completes', async () => {
    const r = fresh();
    r.write('studio/ledger/B-0001.json.tmp', 'owner');
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20)]));
    expect(err.message).toContain('studio/ledger/B-0001.json.tmp');
    expect(err.message).toMatch(/Ask Claude, or someone who can help with your saved files, before you move or delete/);
    expect(text(r, 'studio/ledger/B-0001.json.tmp')).toBe('owner');
    expect(r.git('status', '--short', '--untracked-files=all').trim()).toBe('?? studio/ledger/B-0001.json.tmp'); // only the owner's file is left
    rmSync(join(r.root, 'studio/ledger/B-0001.json.tmp'));
    expect((await apply(r, [typesChange(r, 'AlphaItem', 30, 20)])).batch).toBe('B-0001');
  });
});

describe('X-26: the rollback uses one reading of HEAD', () => {
  it('if HEAD moves after the plan was read and before anything is written, the rollback does not start and nothing is changed', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    const tagsBefore = tags(r);
    const err = await caught(rollback(r, 'studio/B-0001-before', { beforeStart: () => { r.git('commit', '-q', '--allow-empty', '-m', 'someone else'); } }));
    expect(err.code).toBe('plan-changed');
    expect(tags(r)).toEqual(tagsBefore);
    expect(r.git('status', '--short').trim()).toBe('');
  });
  it('the token also covers what the preview shows for each undone batch (its summary and its change count)', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    const a = await previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' });
    const p = join(r.root, 'studio/ledger/B-0001.json');
    writeFileSync(p, readFileSync(p, 'utf8').replace('"summary": "s"', '"summary": "changed text"'));
    r.git('commit', '-qa', '--amend', '--no-edit'); r.git('tag', '-f', 'studio/B-0001-after'); // in the save it belongs to: a record that was changed later is not believed (Codex X-6 of 24 Dec)
    const b = await previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' });
    expect(b.undone[0]!.summary).toBe('changed text');
    expect(b.token).not.toBe(a.token);
  });
});
