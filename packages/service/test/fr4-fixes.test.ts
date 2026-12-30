// Step FR4 (Codex re-check of FR3, 18 Dec 2026, X-28 to X-38): combined failures. Each test below is a case the re-check reproduced; the recovery commands Studio prints are REPLAYED
// in the throw-away repo and the result is checked, because a command that reads well but destroys the owner's staged work is the failure these tests exist to catch.
// Every test works in its own throw-away repo (SYNTHETIC files). No test touches server-copy/ of the real project.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';

import { applyBatch, rollbackTo, previewRollback } from '../src/index';
import { Store } from '../src/api/store';
import { BatchError } from '../src/batch/errors';
import { makeRepo, typesChange, TYPES_PATH, MARKET_PATH, type TestRepo } from './helpers';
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
const tmpOf = (p: string) => join(dirname(p), `.${p.split('/').pop()}.studio-tmp`).split('\\').join('/');
const text = (r: TestRepo, p: string) => Buffer.from(r.read(p)).toString();
const tags = (r: TestRepo) => r.git('tag', '--list', 'studio/*').trim().split('\n').filter(Boolean);
const target = 'studio/B-0001-before';
const stageDraft = (r: TestRepo, p: string) => { const old = r.read(p); r.write(p, 'draft'); r.git('add', p); r.write(p, old); };
const stagedText = (r: TestRepo, p: string) => r.git('show', ':' + p);
/** Runs the commands a failure message prints (the indented "git ..." lines), one after the other, exactly as the owner would in a terminal. */
const replay = (r: TestRepo, message: string) => {
  const cmds = message.split('\n').filter((l) => /^ {2}git /.test(l)).map((l) => l.trim());
  expect(cmds.length).toBeGreaterThan(0);
  for (const c of cmds) execFileSync('sh', ['-c', c], { cwd: r.root, env: r.env, stdio: 'pipe' });
  return cmds;
};

describe('X-28: when the rollback commit cannot be taken back, the owner\'s staged draft is not touched and no command is printed', () => {
  it('the draft stays, the snapshot is kept, no command is printed', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    const a = '.git/refs/tags/studio/R-0001-after.lock'; const b = '.git/refs/heads/main.lock';
    lock(r, a);
    const err = await caught(rollback(r, target, { beforeTagRetry: () => { stageDraft(r, TYPES_PATH); lock(r, b); } }));
    unlock(r, a); unlock(r, b);
    expect(stagedText(r, TYPES_PATH)).toBe('draft');
    expect(err.message).not.toMatch(/^ {2}git /m); // FR5: anything not provably Studio's stops the clean-up: no command
    expect(tags(r)).toContain('studio/R-0001-before');
  });
});

describe('X-29: a kept working file does not hide Studio\'s own staged entry, and the recovery point stays while it is there', () => {
  it('owner edit in the working file + locked index (FR6): the edit stays and is named, the owner\'s index lock does not matter to Studio, and nothing of Studio\'s is left', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    const err = await caught(rollback(r, target, { afterRestore: () => { r.write(TYPES_PATH, 'owner'); lock(r, '.git/index.lock'); throw new Error('stop'); } }));
    unlock(r, '.git/index.lock');
    expect(err.code).not.toBe('restore-failed');
    expect(err.message).toContain(TYPES_PATH); // the kept file is named
    expect(tags(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before']); // only the earlier batch's
    expect(text(r, TYPES_PATH)).toBe('owner'); // still the owner's
    expect(r.git('diff', '--cached', '--name-only').trim()).toBe('');
  });
});

describe('X-34: a staged deletion of a managed file is the owner\'s, and the restored working file is not called a failure', () => {
  it('the working file is back, the deletion stays staged, and the message does not offer to restore it or call it somebody else\'s', async () => {
    const r = fresh();
    const original = Array.from(r.read(TYPES_PATH));
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20)], { afterWrite: () => { r.git('rm', '--cached', '-q', '-f', TYPES_PATH); throw new Error('stop'); } }));
    expect(Array.from(r.read(TYPES_PATH))).toEqual(original);
    expect(r.git('diff', '--cached', '--name-status').trim()).toBe(`D\t${TYPES_PATH}`);
    expect(err.message).not.toMatch(/git restore|could not be put back|not Studio's/);
    expect(err.message).toContain('stop');
  });
});

describe('X-34 (other side): a staged deletion does not hide a working file that could not be put back', () => {
  it('the put-back is blocked: the file is named as left, with the snapshot kept', async () => {
    const r = fresh();
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20)], { afterWrite: () => { r.git('rm', '--cached', '-q', '-f', TYPES_PATH); r.write(tmpOf(TYPES_PATH), 'draft'); throw new Error('stop'); } }));
    expect(err.code).toBe('restore-failed');
    expect(err.message).toContain(TYPES_PATH);
    expect(err.message).toMatch(/could not be put back/);
    expect(tags(r)).toContain('studio/B-0001-before');
  });
});

describe('X-35: a staged file-mode change of a restored file is the owner\'s', () => {
  it('only the executable bit is staged by the owner: it stays', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    await caught(rollback(r, target, { afterRestore: () => { r.git('update-index', '--chmod=+x', TYPES_PATH); throw new Error('stop'); } }));
    expect(r.git('ls-files', '-s', TYPES_PATH)).toMatch(/^100755/);
  });
});

describe('X-33: "no file was changed" is only said by the code that knows it', () => {
  it('an occupied ledger temp name and a failed put-back: the message does not say nothing was changed', async () => {
    const r = fresh();
    r.write('studio/ledger/B-0001.json.tmp', 'owner');
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20)], { afterWrite: () => r.write(tmpOf(TYPES_PATH), 'draft') }));
    expect(err.message).not.toContain('No file was changed');
    expect(err.message).not.toMatch(/nothing was changed/i);
  });
  it('an occupied ledger temp name with a clean put-back: the whole message says so and how to go on', async () => {
    const r = fresh();
    r.write('studio/ledger/B-0001.json.tmp', 'owner');
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20)]));
    expect(err.message).toContain('studio/ledger/B-0001.json.tmp');
    expect(err.message).toMatch(/put back|no file was changed/i);
    expect(err.message).toMatch(/Ask Claude, or someone who can help with your saved files, before you move or delete/);
  });
});

describe('X-33 (other side): another kind of failure never gets the "no file was changed" sentence', () => {
  it('a different failure with a clean put-back is not given the ledger-name advice', async () => {
    const r = fresh();
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20)], { afterWrite: () => { throw new BatchError('git-failed', 'something else'); } }));
    expect(err.message).not.toMatch(/no file was changed|move or delete/i);
  });
});

describe('X-36: the earlier guards are shown by their own tests', () => {
  // since the Codex review of 23 Dec (X-4, X-9) a record that is not as Studio saved it stops the restore before any token is made: neither a new preview nor the token seen before gets through
  const refusedNow = async (r: TestRepo, token: string) => {
    const before = text(r, TYPES_PATH); const head = r.git('rev-parse', 'HEAD');
    for (const f of [() => previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target }), () => rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target, token })])
      expect(await caught(f())).toMatchObject({ code: 'history-unavailable', message: expect.stringContaining('record of B-0001') });
    expect([text(r, TYPES_PATH), r.git('rev-parse', 'HEAD')]).toEqual([before, head]);
  };
  it('a restore is refused when only the record summary changes, HEAD unmoved', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    const view = () => previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target });
    const a = await view();
    const f = 'studio/ledger/B-0001.json';
    const rec = JSON.parse(text(r, f));
    rec.summary = 'new'; r.write(f, JSON.stringify(rec));
    await refusedNow(r, a.token);
  });
  it('a restore is refused when only the entry count changes, HEAD unmoved', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    const view = () => previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target });
    const a = await view();
    const f = 'studio/ledger/B-0001.json';
    const rec = JSON.parse(text(r, f));
    rec.entries.pop(); r.write(f, JSON.stringify(rec));
    await refusedNow(r, a.token);
  });
  it('apply (FR6): a staged draft and a locked owner index: the draft stays byte for byte, nothing of Studio\'s is left, no command is printed', async () => {
    const r = fresh();
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20)], { beforeCommit: () => { stageDraft(r, TYPES_PATH); lock(r, '.git/index.lock'); throw new Error('stop'); } }));
    unlock(r, '.git/index.lock');
    expect(err.code).not.toBe('restore-failed');
    expect(stagedText(r, TYPES_PATH)).toBe('draft');
    expect(err.message).not.toMatch(/^ {2}git /m);
    expect(tags(r)).toEqual([]);
  });
});
