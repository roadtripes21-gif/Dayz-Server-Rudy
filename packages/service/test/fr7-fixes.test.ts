// Step FR7 (Codex DEEP re-check of FR6, 18 Dec 2026, X-64 and X-69 to X-78; owner's decision of 18 Dec: X-65 to X-68 are notes). SYNTHETIC files in throw-away repos only.
// Most of these are Codex's own reproductions (its probe appendix), kept as permanent tests: each asserts the SAFE result.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { writeFileSync, mkdirSync, rmSync, existsSync, readFileSync, utimesSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';

import { applyBatch, rollbackTo, previewRollback, previewFix, fixFromSnapshot } from '../src/index';
import { Store } from '../src/api/store';
import * as G from '../src/batch/git';
import { healIndex, pendingStaging, clearPending } from '../src/batch/commit';
import { makeRepo, typesChange, TYPES_PATH, MARKET_PATH, type TestRepo } from './helpers';
import { makeRig, TYPES as API_TYPES, type Rig } from './api-helpers';

const repos: TestRepo[] = []; const rigs: Rig[] = [];
const fresh = () => { const r = makeRepo(); repos.push(r); return r; };
afterEach(async () => { vi.restoreAllMocks(); while (repos.length) repos.pop()!.cleanup(); while (rigs.length) await rigs.pop()!.cleanup(); });
const MANAGED = ['server-copy'];
const save = (r: TestRepo, hooks: Parameters<typeof applyBatch>[0]['testHooks'] = {}) =>
  applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [typesChange(r, 'AlphaItem', 30, 20)], summary: 's', testHooks: hooks });
const back = (r: TestRepo, hooks: Parameters<typeof rollbackTo>[0]['testHooks'] = {}) =>
  rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before', testHooks: hooks });
const caught = async (p: Promise<unknown>): Promise<any> => { try { await p; } catch (e) { return e; } throw new Error('expected the call to fail, but it succeeded'); };
const lock = (r: TestRepo, rel: string) => { mkdirSync(dirname(join(r.root, rel)), { recursive: true }); writeFileSync(join(r.root, rel), ''); };
const unlock = (r: TestRepo, rel: string) => rmSync(join(r.root, rel), { force: true, recursive: true });
const sha = (p: string) => (existsSync(p) ? createHash('sha256').update(readFileSync(p)).digest('hex') : null);
const head = (r: TestRepo) => r.git('rev-parse', 'HEAD').trim();
const staged = (r: TestRepo) => r.git('diff', '--cached', '--name-only').trim();
const text = (r: TestRepo, p: string) => Buffer.from(r.read(p)).toString();
const tagList = (r: TestRepo) => r.git('tag', '--list', 'studio/*').trim().split('\n').filter(Boolean);

describe('FR7 (X-64): a restore replaces only the files it planned, and only while they are as the clean check found them', () => {
  for (const f of [TYPES_PATH, MARKET_PATH]) {
    it(`a program writes ${f === TYPES_PATH ? 'a planned' : 'an unplanned'} managed file while the restore starts: the edit survives and nothing is reported as restored`, async () => {
      const r = fresh();
      await save(r);
      const savedTypes = text(r, TYPES_PATH); const savedHead = head(r);
      const real = G.git; let startedTagging = false;
      vi.spyOn(G, 'git').mockImplementation(async (a, b, c) => { if (b[0] === 'tag' && b[1] === 'studio/R-0001-before') startedTagging = true; return real(a, b, c); });
      const err = await caught(back(r, { beforeStart: () => r.write(f, 'unsaved') }));
      if (f === TYPES_PATH) expect(startedTagging).toBe(false); // a planned file found changed at the first check stops the restore before it has made any snapshot or changed anything
      expect(text(r, f)).toBe('unsaved'); // the outside edit is never overwritten
      if (f === MARKET_PATH) expect(text(r, TYPES_PATH)).toBe(savedTypes); // what Studio did change is put back
      expect(head(r)).toBe(savedHead);
      expect(existsSync(join(r.root, 'studio/ledger/R-0001.json'))).toBe(false);
      expect(tagList(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before']);
      expect(err.message).toBeTruthy();
    });
  }
  it('the planned file changes between the first check and the replace: the edit survives, the restore stops, everything it did is put back', async () => {
    const r = fresh();
    await save(r);
    const real = G.git; let hit = false;
    vi.spyOn(G, 'git').mockImplementation(async (a, b, c) => {
      if (!hit && b[0] === 'tag' && b[1] === 'studio/R-0001-before') { hit = true; r.write(TYPES_PATH, 'late edit'); } // after the first check, before the first replace
      return real(a, b, c);
    });
    const err = await caught(back(r));
    expect(hit).toBe(true);
    expect(text(r, TYPES_PATH)).toBe('late edit');
    expect(err.code).toBe('external-change');
    expect(tagList(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before']);
  });
});

describe('FR7 (X-72): a restore is not verified when its ledger record on disk is not what Studio saved', () => {
  it('another program replaces studio/ledger/R-0001.json: not verified, the file is left alone, the commit and tags stay', async () => {
    const r = fresh();
    await save(r);
    const err = await caught(back(r, { afterTag: () => r.write('studio/ledger/R-0001.json', 'bad') }));
    expect(err.code).toBe('external-change');
    expect(err.message).toContain('studio/ledger/R-0001.json');
    expect(err.message).toMatch(/NOT reported as verified/);
    expect(text(r, 'studio/ledger/R-0001.json')).toBe('bad');
    expect(tagList(r)).toContain('studio/R-0001-after');
  });
});

describe('FR7 (X-69, X-70, X-78): the owner\'s staging area is finished only from a record Studio made', () => {
  it('after a finished save, a revert the owner staged on purpose survives healIndex and a restore preview', async () => {
    const r = fresh();
    await save(r);
    expect(await pendingStaging(r.root)).toBeNull(); // a finished save leaves no note
    r.git('restore', '--staged', '--source=HEAD^', TYPES_PATH);
    await healIndex(r.root);
    expect(staged(r)).toBe(TYPES_PATH);
    const view = await previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' });
    expect(view.blocked).toBeTruthy(); // the staged work is named, and not touched
    expect(staged(r)).toBe(TYPES_PATH);
  });
  it('the owner\'s index is locked while a save finishes: the save is reported with a plain note, the note is recorded, and the next save or restore finishes it', async () => {
    const r = fresh();
    lock(r, '.git/index.lock');
    const res = await save(r);
    unlock(r, '.git/index.lock');
    expect(res.stagingNote).toMatch(/could not finish updating Git's staging area/);
    expect(res.stagingNote).not.toMatch(/\bgit\s+[a-z]/); // no command
    expect(await pendingStaging(r.root)).toBe(res.commit);
    expect(staged(r)).not.toBe(''); // the old version is still staged: that is what the note is about
    expect(await healIndex(r.root)).toBe(true);
    expect(staged(r)).toBe('');
    expect(await pendingStaging(r.root)).toBeNull();
  });
  it('while the unfinished update still cannot be finished, a new save is refused with a plain message, and works once it can', async () => {
    const r = fresh();
    lock(r, '.git/index.lock');
    await save(r);
    const refused = await caught(applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [typesChange(r, 'BetaItem', 30, 20, 'P-2')], summary: 's' }));
    expect(refused.code).toBe('staged-changes');
    expect(refused.message).toMatch(/has not finished updating Git's staging area/);
    unlock(r, '.git/index.lock');
    expect((await applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes: [typesChange(r, 'BetaItem', 30, 20, 'P-2')], summary: 's' })).batch).toBe('B-0002');
  }, 20000);
  it('a note whose commit was taken back is dropped, never "finished"', async () => {
    const r = fresh();
    const made = head(r);
    await save(r); r.git('reset', '-q', '--hard', made); // the save is gone from the branch
    r.git('update-ref', 'refs/studio/pending-staging', r.git('rev-parse', 'HEAD@{1}').trim());
    expect(await healIndex(r.root)).toBe(true);
    expect(await pendingStaging(r.root)).toBeNull();
  });
  it('a failed restore with a repair record: a preview before "Fix this for me" does not heal anything, and the fix leaves nothing staged', async () => {
    const r = fresh();
    await save(r);
    lock(r, '.git/refs/tags/studio/R-0001-after.lock');
    const err = await caught(back(r, { beforeTagRetry: () => lock(r, '.git/refs/heads/main.lock') }));
    unlock(r, '.git/refs/heads/main.lock'); unlock(r, '.git/refs/tags/studio/R-0001-after.lock');
    expect(err.recovery).toBeTruthy();
    expect(await pendingStaging(r.root)).toBeNull(); // a failure with a repair record is never finished behind the owner's back
    await previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' });
    await healIndex(r.root);
    const o = { repoRoot: r.root, managedRoots: MANAGED };
    const v = await previewFix(o, err.recovery);
    await fixFromSnapshot(o, err.recovery, v.token);
    expect(staged(r)).toBe('');
  });
  it('FR8 (X-89): the owner\'s index file is missing: the update is NOT reported as finished, the note stays, and the owner is told', async () => {
    const r = fresh();
    const res = await save(r, { beforeCommit: () => rmSync(join(r.root, '.git/index'), { force: true }) });
    expect(res.stagingNote).toBeTruthy();
    expect(await pendingStaging(r.root)).toBe(res.commit);
  });
  it('FR8 (X-89): a Git question that fails inside the heal keeps the note and says "not finished"', async () => {
    const r = fresh();
    lock(r, '.git/index.lock');
    const res = await save(r);
    unlock(r, '.git/index.lock');
    const real = G.git;
    vi.spyOn(G, 'git').mockImplementation(async (a, b, c) => (b[0] === 'diff' && b.includes('--name-only') && b.includes('-z') && b.includes(res.commit) ? { code: 128, stdout: Buffer.alloc(0), stderr: 'fatal' } : real(a, b, c)));
    expect(await healIndex(r.root)).toBe(false);
    expect(await pendingStaging(r.root)).toBe(res.commit);
    vi.restoreAllMocks();
    expect(await healIndex(r.root)).toBe(true);
    expect(staged(r)).toBe('');
  }, 20000);
  it('FR8 (X-87): a note whose commit is no longer HEAD is dropped and its change is never replayed over a later reversal', async () => {
    const r = fresh();
    await save(r);
    const made = head(r);
    r.git('revert', '--no-edit', 'HEAD'); // the owner committed a normal reversal
    r.git('update-ref', 'refs/studio/pending-staging', made); // a stale note
    expect(staged(r)).toBe('');
    expect(await healIndex(r.root)).toBe(true);
    expect(staged(r)).toBe('');
    expect(await pendingStaging(r.root)).toBeNull();
  });
  it('FR8 (X-87): the owner commits another file on top while the note is there: Studio\'s own paths, unchanged since, are still finished, and the owner\'s file is not touched', async () => {
    const r = fresh();
    lock(r, '.git/index.lock');
    const res = await save(r);
    unlock(r, '.git/index.lock');
    expect(res.stagingNote).toBeTruthy();
    r.write('README.md', 'owner'); r.git('commit', '-q', '-m', 'owner', '--', 'README.md'); // the owner's own commit of one other file
    expect(staged(r)).not.toBe(''); // the old version of Studio's file still shows as staged
    expect(await healIndex(r.root)).toBe(true);
    expect(staged(r)).toBe('');
    expect(r.git('status', '--porcelain').trim()).toBe('');
    expect(await pendingStaging(r.root)).toBeNull();
  }, 20000);
  it('FR8 (X-89): the history question inside the heal fails: the note stays and nothing is called finished', async () => {
    const r = fresh();
    lock(r, '.git/index.lock');
    const res = await save(r);
    unlock(r, '.git/index.lock');
    r.write('README.md', 'owner'); r.git('commit', '-q', '-m', 'owner', '--', 'README.md'); // HEAD is no longer the noted commit, so the heal must ask Git about the history
    const real = G.git;
    vi.spyOn(G, 'git').mockImplementation(async (a, b, c) => ((b[0] === 'merge-base' || (b[0] === 'diff' && b.includes(res.commit) && b.includes('HEAD'))) ? { code: 128, stdout: Buffer.alloc(0), stderr: 'fatal' } : real(a, b, c)));
    expect(await healIndex(r.root)).toBe(false);
    expect(await pendingStaging(r.root)).toBe(res.commit);
    vi.restoreAllMocks();
    expect(await healIndex(r.root)).toBe(true);
    expect(staged(r)).toBe('');
  }, 20000);
  it('FR8 (pre-mortem): the note cannot be READ (Git could not start, for example antivirus): that is not "no note", so nothing is called finished and the note stays', async () => {
    const r = fresh();
    lock(r, '.git/index.lock');
    const res = await save(r);
    unlock(r, '.git/index.lock');
    const real = G.git;
    vi.spyOn(G, 'git').mockImplementation(async (a, b, c) => (b[0] === 'rev-parse' && b.includes('refs/studio/pending-staging') ? { code: 255, stdout: Buffer.alloc(0), stderr: '' } : real(a, b, c)));
    expect(await healIndex(r.root)).toBe(false);
    expect(await clearPending(r.root, res.commit)).toBe(false);
    vi.restoreAllMocks();
    expect(await pendingStaging(r.root)).toBe(res.commit);
    expect(await healIndex(r.root)).toBe(true);
    expect(staged(r)).toBe('');
  }, 30000);
  it('FR8 (X-86), FR9: the note cannot be removed (a lock) after the staging update was finished: the update is recorded as done, so nothing is ever replayed, and the note is removed later', async () => {
    const r = fresh();
    const real = G.git;
    vi.spyOn(G, 'git').mockImplementation(async (a, b, c) => { if (b[0] === 'update-ref' && b[1] === '-d' && b[2] === 'refs/studio/pending-staging') lock(r, '.git/refs/studio/pending-staging.lock'); return real(a, b, c); });
    const res = await save(r);
    vi.restoreAllMocks(); unlock(r, '.git/refs/studio/pending-staging.lock');
    expect(res.stagingNote).toBeUndefined(); // FR9: the staging area IS up to date; only Studio's own bookkeeping was left, and it is recorded as finished
    expect(await pendingStaging(r.root)).toBe(res.commit);
    expect(staged(r)).toBe('');
    expect(await healIndex(r.root)).toBe(true);
    expect(await pendingStaging(r.root)).toBeNull();
    expect(staged(r)).toBe('');
  }, 20000);
});

describe('FR7 (X-71): a failure does not write the owner\'s index', () => {
  it('only the file\'s modification time changed: a failed save leaves .git/index byte for byte as it was', async () => {
    const r = fresh();
    utimesSync(join(r.root, TYPES_PATH), new Date(100000), new Date(100000));
    const idx = join(r.root, '.git/index'); const h = sha(idx);
    await caught(save(r, { beforeCommit: () => { throw new Error('stop'); } }));
    expect(sha(idx)).toBe(h);
  });
  it('the commit cannot be undone and keeps its place: the owner\'s index is not written by the failure', async () => {
    const r = fresh();
    const idx = join(r.root, '.git/index'); let h: string | null = null;
    await caught(save(r, { beforeCommit: () => { lock(r, '.git/refs/tags/studio/B-0001-after.lock'); h = sha(idx); }, beforeTagRetry: () => lock(r, '.git/refs/heads/main.lock') }));
    expect(sha(idx)).toBe(h);
    expect(await pendingStaging(r.root)).not.toBeNull(); // the next save or restore finishes it
  });
  it('a file is changed on disk after the commit: the save is not verified, and the owner\'s index is not written', async () => {
    const r = fresh();
    const idx = join(r.root, '.git/index'); const h = sha(idx);
    const err = await caught(save(r, { beforeCommit: () => r.write(TYPES_PATH, 'outside') }));
    expect(err.code).toBe('external-change');
    expect(sha(idx)).toBe(h);
    expect(text(r, TYPES_PATH)).toBe('outside');
  });
});

describe('FR7 (X-73): clean-up deletes only tags this run made', () => {
  it('a tag named like the "after" tag that something else made is kept, and is not reported as left over', async () => {
    const r = fresh();
    const err = await caught(save(r, { beforeCommit: () => { r.git('tag', 'studio/B-0001-after'); throw new Error('stop'); } }));
    expect(tagList(r)).toEqual(['studio/B-0001-after']); // the before tag (Studio's own) is gone, the foreign one stays
    expect(err.code).not.toBe('restore-failed');
  });
  it('Studio\'s own retry finds the tag already there (made by someone else, at the very commit): the tag stays', async () => {
    const r = fresh();
    lock(r, '.git/refs/tags/studio/B-0001-after.lock');
    await caught(save(r, { beforeTagRetry: () => { unlock(r, '.git/refs/tags/studio/B-0001-after.lock'); r.git('tag', 'studio/B-0001-after', 'HEAD'); } }));
    expect(tagList(r)).toContain('studio/B-0001-after');
    expect(tagList(r)).not.toContain('studio/B-0001-before');
  });
  it('the same for a restore', async () => {
    const r = fresh();
    await save(r);
    await caught(back(r, { beforeCommit: () => { r.git('tag', 'studio/R-0001-after', 'studio/B-0001-before'); throw new Error('stop'); } }));
    expect(tagList(r)).toContain('studio/R-0001-after');
    expect(tagList(r)).not.toContain('studio/R-0001-before');
  });
});

describe('FR7 (X-77): a lock is not described as moved history', () => {
  it('the branch lock is held: the message says Git could not make the commit, and history did not move', async () => {
    const r = fresh();
    lock(r, '.git/refs/heads/main.lock');
    const err = await caught(save(r));
    expect(err.code).toBe('git-failed');
    expect(err.message).toMatch(/Git could not make the commit/);
    expect(err.message).not.toMatch(/history moved/);
  });
  it('the branch really moved: the message says so', async () => {
    const r = fresh();
    const err = await caught(save(r, { beforeCommit: () => { r.git('commit', '--allow-empty', '-q', '-m', 'x'); } }));
    expect(err.message).toMatch(/Git history moved/);
  });
});

describe('FR7 (X-74): the "Fix this for me" button is promised only once its record is stored', () => {
  const failSave = async (g: Rig) => {
    const id = (await g.post('/api/proposals', { kind: 'types', file: API_TYPES, name: 'Ratio', nominal: 30 })).body.id;
    await g.post('/api/proposals/' + id + '/approve', {});
    lock(g.repo, '.git/refs/tags/studio/B-0001-before.lock');
    const real = G.git; let later = false;
    vi.spyOn(G, 'git').mockImplementation(async (a, b, c) => {
      if (b[0] === 'tag' && b[1] === 'studio/B-0001-before') unlock(g.repo, '.git/refs/tags/studio/B-0001-before.lock');
      const x = await real(a, b, c);
      if (b[0] === 'tag' && b[1] === 'studio/B-0001-before') { lock(g.repo, '.git/refs/tags/studio/B-0001-before.lock'); later = true; }
      if (later && b[0] === 'read-tree') { later = false; throw new Error('stop'); }
      return x;
    });
    return g.post('/api/batches', { proposalIds: [id] });
  };
  it('the database cannot store the record: no promise, no button, and the message says to keep the snapshot', async () => {
    const g = await makeRig(); rigs.push(g);
    vi.spyOn(Store.prototype, 'saveFailure').mockImplementation(() => { throw new Error('db'); });
    const res = await failSave(g);
    expect(res.body.error.code).toBe('restore-failed');
    expect(res.body.error.fixId).toBeUndefined();
    expect(res.body.error.message).not.toMatch(/button can check everything again/);
    expect(res.body.error.message).toMatch(/not available/);
  });
  it('the record is stored: the promise and the fix id come together', async () => {
    const g = await makeRig(); rigs.push(g);
    const res = await failSave(g);
    expect(res.body.error.code).toBe('restore-failed');
    expect(res.body.error.fixId).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.body.error.message).toMatch(/button can check everything again/);
  });
});

describe('FR7 (X-75): a proposal whose save is not confirmed says so, and offers no "make it again"', () => {
  it('after a committed-but-not-recorded save the status is "unconfirmed", approve and apply say why, and discard still works', async () => {
    const g = await makeRig(); rigs.push(g);
    const id = (await g.post('/api/proposals', { kind: 'types', file: API_TYPES, name: 'Ratio', nominal: 30 })).body.id;
    await g.post('/api/proposals/' + id + '/approve', {});
    vi.spyOn(Store.prototype, 'markApplied').mockImplementationOnce(() => { throw new Error('db'); });
    expect((await g.post('/api/batches', { proposalIds: [id] })).status).toBe(500);
    vi.restoreAllMocks();
    expect((await g.get('/api/proposals/' + id)).body.status).toBe('unconfirmed');
    const again = await g.post('/api/batches', { proposalIds: [id] });
    expect(again.status).toBe(409); expect(again.body.error.code).toBe('save-unconfirmed');
    expect(again.body.error.message).toMatch(/Open History/);
    const approve = await g.post('/api/proposals/' + id + '/approve', {});
    expect(approve.body.error.code).toBe('save-unconfirmed');
    expect((await g.post('/api/proposals/' + id + '/reject', {})).status).toBe(200);
  });
});

describe('FR7: the restore path with converted line endings configured on the machine', () => {
  it('a save and its restore give back the same bytes with core.autocrlf on and the managed folder marked -text', async () => {
    const r = makeRepo({ autocrlf: true, attributes: true }); repos.push(r);
    const first = Buffer.from(r.read(TYPES_PATH)).toString('latin1');
    await save(r);
    const out = await back(r);
    expect(out.restoreVerified).toBe(true);
    expect(Buffer.from(r.read(TYPES_PATH)).toString('latin1')).toBe(first);
    expect(staged(r)).toBe('');
  });
});

describe('FR8: tags, record files and the wording', () => {
  it('X-85: a snapshot tag that moves between the check and the delete is not deleted', async () => {
    const r = fresh();
    r.write('README.md', 'new'); r.git('commit', '-qam', 'second');
    const real = G.git; let moved = false;
    vi.spyOn(G, 'git').mockImplementation(async (a, b, c) => {
      if (!moved && b[0] === 'update-ref' && b[1] === '-d' && String(b[2]).startsWith('refs/tags/studio/B-0001-before')) { moved = true; r.git('tag', '-f', 'studio/B-0001-before', 'HEAD^'); }
      return real(a, b, c);
    });
    await caught(save(r, { beforeCommit: () => { throw new Error('stop'); } }));
    expect(moved).toBe(true);
    expect(tagList(r)).toContain('studio/B-0001-before');
  });
  it('X-88: Fix this for me removes the failed restore\'s unfinished-staging note itself', async () => {
    const r = fresh();
    await save(r);
    lock(r, '.git/refs/tags/studio/R-0001-after.lock');
    const err = await caught(back(r, { beforeTagRetry: () => { lock(r, '.git/refs/heads/main.lock'); lock(r, '.git/refs/studio/pending-staging.lock'); } }));
    unlock(r, '.git/refs/heads/main.lock'); unlock(r, '.git/refs/tags/studio/R-0001-after.lock'); unlock(r, '.git/refs/studio/pending-staging.lock');
    expect(await pendingStaging(r.root)).not.toBeNull(); // the note could not be removed while locked
    const o = { repoRoot: r.root, managedRoots: MANAGED };
    const v = await previewFix(o, err.recovery);
    await fixFromSnapshot(o, err.recovery, v.token);
    expect(await pendingStaging(r.root)).toBeNull();
    expect(staged(r)).toBe('');
  }, 30000);
  it('X-88 (Codex\'s steps): the note of a failed restore cannot be removed, a restore preview is opened, then "Fix this for me": nothing is left staged and the note is gone', async () => {
    const r = fresh();
    await save(r);
    lock(r, '.git/refs/tags/studio/R-0001-after.lock');
    const err = await caught(back(r, { beforeTagRetry: () => { lock(r, '.git/refs/heads/main.lock'); lock(r, '.git/refs/studio/pending-staging.lock'); } }));
    unlock(r, '.git/refs/heads/main.lock'); unlock(r, '.git/refs/tags/studio/R-0001-after.lock'); unlock(r, '.git/refs/studio/pending-staging.lock');
    expect(err.recovery).toBeTruthy();
    expect(await pendingStaging(r.root)).toBe(err.recovery.made); // the note is still there: the lock stopped its removal
    await previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target: 'studio/B-0001-before' }); // the preview may finish the staging update of the commit that is still HEAD
    const o = { repoRoot: r.root, managedRoots: MANAGED };
    const v = await previewFix(o, err.recovery);
    const res = await fixFromSnapshot(o, err.recovery, v.token);
    expect(res.commitTakenBack).toBe(true);
    expect(staged(r)).toBe('');
    expect(r.git('status', '--porcelain').trim()).toBe('');
    expect(await pendingStaging(r.root)).toBeNull();
  }, 30000);
  it('X-90: a file changed on disk during a restore: the restore is not verified and the owner\'s index is not written', async () => {
    const r = fresh();
    await save(r);
    const idx = join(r.root, '.git/index'); const h = sha(idx);
    const err = await caught(back(r, { afterTag: () => r.write(TYPES_PATH, 'draft') }));
    expect(err.code).toBe('external-change');
    expect(sha(idx)).toBe(h);
    expect(text(r, TYPES_PATH)).toBe('draft');
  });
  it('X-91: the record file replaced while the staging update runs: the restore is not reported as verified', async () => {
    const r = fresh();
    await save(r);
    const real = G.git;
    vi.spyOn(G, 'git').mockImplementation(async (a, b, c) => { if (b[0] === 'update-index') r.write('studio/ledger/R-0001.json', 'bad'); return real(a, b, c); });
    const err = await caught(back(r));
    expect(err.code).toBe('external-change');
    expect(err.message).toMatch(/NOT reported as verified/);
    expect(text(r, 'studio/ledger/R-0001.json')).toBe('bad');
  });
  it('X-93: the committed-but-not-recorded message says "Save not confirmed", not "stale"', async () => {
    const g = await makeRig(); rigs.push(g);
    const id = (await g.post('/api/proposals', { kind: 'types', file: API_TYPES, name: 'Ratio', nominal: 30 })).body.id;
    await g.post('/api/proposals/' + id + '/approve', {});
    vi.spyOn(Store.prototype, 'markApplied').mockImplementationOnce(() => { throw new Error('db'); });
    const res = await g.post('/api/batches', { proposalIds: [id] });
    expect(res.body.error.code).toBe('committed-not-recorded');
    expect(res.body.error.message).toMatch(/Save not confirmed/);
    expect(res.body.error.message).not.toMatch(/stale/i);
  });
});
