// Step FR1 (Codex FR review of 17 Dec 2026, X-1 to X-4, X-7, X-8, X-9): the service write paths never overwrite, delete or restore anything Studio does not own.
// Every test works in its own throw-away repo (SYNTHETIC files). No test touches server-copy/ of the real project.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { existsSync, writeFileSync, mkdirSync, rmSync, readFileSync, utimesSync } from 'node:fs';
import { join, dirname } from 'node:path';

import { applyBatch, rollbackTo, previewFix, fixFromSnapshot, type FailureRecord } from '../src/index';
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

describe('X-1: apply re-checks each file just before replacing it', () => {
  it('a later file the owner changed after the first write is kept; the file already written is put back; the error names it', async () => {
    const r = fresh();
    const original = Array.from(r.read(TYPES_PATH)); const h = head(r);
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20), priceChange(r, 'fal', 45)], { afterWrite: (p) => { if (p === TYPES_PATH) r.write(MARKET_PATH, 'owner'); } }));
    expect(err.code).toBe('external-change');
    expect(err.message).toContain(MARKET_PATH);
    expect(text(r, MARKET_PATH)).toBe('owner');
    expect(Array.from(r.read(TYPES_PATH))).toEqual(original);
    expect(head(r)).toBe(h); nothingLeft(r);
    expect(r.git('diff', '--cached', '--name-only').trim()).toBe('');
  });
  it('the owner changes the second file with the same bytes length and the same name: still refused (bytes are compared, not size)', async () => {
    const r = fresh();
    const m = Buffer.from(r.read(MARKET_PATH)); const edited = Buffer.from(m); edited[edited.length - 3] = edited[edited.length - 3] === 0x20 ? 0x21 : 0x20;
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20), priceChange(r, 'fal', 45)], { afterWrite: (p) => { if (p === TYPES_PATH) r.write(MARKET_PATH, edited); } }));
    expect(err.code).toBe('external-change');
    expect(Array.from(r.read(MARKET_PATH))).toEqual(Array.from(edited));
  });
});

describe('X-2: automatic apply clean-up restores a file only while it still holds the bytes this run wrote', () => {
  it('the owner replaced the file right after the write: the owner\'s bytes stay and the conflict is reported', async () => {
    const r = fresh();
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20)], { afterWrite: (p) => { r.write(p, 'owner'); throw new Error('stop'); } }));
    expect(text(r, TYPES_PATH)).toBe('owner');
    expect(err.code).toBe('external-change');
    expect(err.message).toContain('stop'); expect(err.message).toContain(TYPES_PATH);
    expect(err.message).not.toMatch(/git restore|git reset/); // no command that would overwrite the owner's version
  });
  it('with two files: the file the owner changed is kept, the other one is put back', async () => {
    const r = fresh();
    const marketOriginal = Array.from(r.read(MARKET_PATH));
    let n = 0;
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20), priceChange(r, 'fal', 45)], { afterWrite: (p) => {
      if (++n === 2) { r.write(TYPES_PATH, 'owner'); throw new Error('stop'); } void p;
    } }));
    expect(err.code).toBe('external-change');
    expect(text(r, TYPES_PATH)).toBe('owner');
    expect(Array.from(r.read(MARKET_PATH))).toEqual(marketOriginal);
  });
  it('a file the owner deleted is not re-created by the clean-up', async () => {
    const r = fresh();
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20)], { afterWrite: (p) => { rmSync(join(r.root, p)); throw new Error('stop'); } }));
    expect(err.code).toBe('external-change');
    expect(r.exists(TYPES_PATH)).toBe(false);
  });
});

describe('X-3: a failed rollback restores only the files it was going to change, and only while they hold what it wrote', () => {
  it('an unrelated managed file the owner edited during the rollback is kept (Types-only batch, Market edited)', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    const applied = Array.from(r.read(TYPES_PATH));
    const err = await caught(rollback(r, 'studio/B-0001-before', { afterRestore: () => { r.write(MARKET_PATH, 'owner'); throw new Error('stop'); } }));
    expect(text(r, MARKET_PATH)).toBe('owner');
    expect(Array.from(r.read(TYPES_PATH))).toEqual(applied); // its own file is put back as it was before the rollback
    expect(err.message).toContain('stop');
    expect(tags(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before']);
    expect(existsSync(join(r.root, 'studio/ledger/R-0001.json'))).toBe(false);
  });
  it('a file the rollback was going to change but the owner changed after the restore is kept, and reported', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    const err = await caught(rollback(r, 'studio/B-0001-before', { afterRestore: () => { r.write(TYPES_PATH, 'owner'); throw new Error('stop'); } }));
    expect(err.code).toBe('external-change');
    expect(text(r, TYPES_PATH)).toBe('owner');
    expect(err.message).toContain(TYPES_PATH);
    expect(r.git('diff', '--cached', '--name-only').trim()).toBe(''); // the rollback's staged copy of it is taken out of the index
    expect(existsSync(join(r.root, 'studio/ledger/R-0001.json'))).toBe(false);
  });
  it('a rollback that fails with nothing else going on still puts its own files back and clears everything', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20), priceChange(r, 'fal', 45)]);
    const applied = [TYPES_PATH, MARKET_PATH].map((p) => Array.from(r.read(p)));
    await caught(rollback(r, 'studio/B-0001-before', { afterRestore: () => { throw new Error('stop'); } }));
    expect([TYPES_PATH, MARKET_PATH].map((p) => Array.from(r.read(p)))).toEqual(applied);
    expect(r.git('status', '--porcelain').trim()).toBe('');
    expect(tags(r)).toEqual(['studio/B-0001-after', 'studio/B-0001-before']);
  });
});

describe('X-4: clean-up unstages only the index entries this run created', () => {
  it('apply, failing before the commit: a file the owner staged (staged-only) is still staged', async () => {
    const r = fresh();
    const original = Array.from(r.read(TYPES_PATH));
    await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20)], { afterWrite: () => { stageOther(r); throw new Error('stop'); } }));
    expect(r.git('show', ':README.md')).toBe('owner');
    expect(Array.from(r.read(TYPES_PATH))).toEqual(original);
    expect(r.git('diff', '--cached', '--name-only').trim()).toBe('README.md');
    nothingLeft(r);
  });
  it('apply, failing after the commit (taken back): the owner\'s staged-only file is still staged, the batch\'s own entries are not', async () => {
    const r = fresh();
    const original = Array.from(r.read(TYPES_PATH)); const h = head(r);
    lock(r, '.git/refs/tags/studio/B-0001-after.lock');
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20)], { beforeTagRetry: () => stageOther(r) }));
    unlock(r, '.git/refs/tags/studio/B-0001-after.lock');
    expect(err.message).toBeTruthy();
    expect(head(r)).toBe(h);
    expect(Array.from(r.read(TYPES_PATH))).toEqual(original);
    expect(r.git('show', ':README.md')).toBe('owner');
    expect(r.git('diff', '--cached', '--name-only').trim()).toBe('README.md');
  });
  it('apply: an entry the run staged is unstaged only while the index still holds the run\'s version', async () => {
    const r = fresh();
    // the owner stages their own version of the batch\'s file after Studio staged its own: that staged copy is theirs
    await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20)], { beforeCommit: () => { r.write(TYPES_PATH, 'owner'); r.git('add', TYPES_PATH); throw new Error('stop'); } }));
    expect(r.git('show', ':' + TYPES_PATH)).toBe('owner');
  });
  it('rollback: a file the owner staged (staged-only) is still staged after the rollback fails', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    const applied = Array.from(r.read(TYPES_PATH));
    await caught(rollback(r, 'studio/B-0001-before', { afterRestore: () => { stageOther(r); throw new Error('stop'); } }));
    expect(r.git('show', ':README.md')).toBe('owner');
    expect(Array.from(r.read(TYPES_PATH))).toEqual(applied);
    expect(r.git('diff', '--cached', '--name-only').trim()).toBe('README.md');
  });
});

describe('X-7: temporary files are created exclusively and only a file this call created is ever deleted', () => {
  it('a temp file that appears after the write is the owner\'s: the clean-up does not delete it', async () => {
    const r = fresh();
    const p = tmpOf(TYPES_PATH);
    await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20)], { afterWrite: () => { r.write(p, 'owner'); throw new Error('stop'); } }));
    expect(r.exists(p)).toBe(true); expect(text(r, p)).toBe('owner');
  });
  it('the temp name of a LATER file that the owner creates while the batch runs is never overwritten or deleted; the batch stops and puts the first file back', async () => {
    const r = fresh();
    const p = tmpOf(MARKET_PATH);
    const original = Array.from(r.read(TYPES_PATH)); const h = head(r);
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20), priceChange(r, 'fal', 45)], { afterWrite: (f) => { if (f === TYPES_PATH) r.write(p, 'owner'); } }));
    expect(text(r, p)).toBe('owner');
    expect(err.message).toContain('.Test_Category.json.studio-tmp');
    expect(Array.from(r.read(TYPES_PATH))).toEqual(original);
    expect(head(r)).toBe(h); expect(tags(r)).toEqual([]);
  });
  it('a ledger temp file that is already there is never overwritten or deleted; the batch stops and puts its files back', async () => {
    const r = fresh();
    const p = 'studio/ledger/B-0001.json.tmp'; r.write(p, 'owner');
    const original = Array.from(r.read(TYPES_PATH)); const h = head(r);
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20)]));
    expect(text(r, p)).toBe('owner');
    expect(err.message).toContain('B-0001.json.tmp');
    expect(Array.from(r.read(TYPES_PATH))).toEqual(original);
    expect(head(r)).toBe(h); expect(tags(r)).toEqual([]);
    expect(r.exists('studio/ledger/B-0001.json')).toBe(false);
  });
  it('a ledger temp file that is already there also stops a rollback, and is kept', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20)]);
    const p = 'studio/ledger/R-0001.json.tmp'; r.write(p, 'owner');
    const applied = Array.from(r.read(TYPES_PATH));
    await caught(rollback(r, 'studio/B-0001-before'));
    expect(text(r, p)).toBe('owner');
    expect(Array.from(r.read(TYPES_PATH))).toEqual(applied);
  });
});

describe('X-8: a batch that is committed but not recorded says so (FR5: nothing is repaired at start-up)', () => {
  const approve = async (g: Rig, name: string, nominal: number) => {
    const id = (await g.post('/api/proposals', { kind: 'types', file: API_TYPES, name, nominal })).body.id as string;
    expect((await g.post('/api/proposals/' + id + '/approve', {})).status).toBe(200);
    return id;
  };
  it('names the batch, says the files were changed and committed but not recorded, and says what to do', async () => {
    const g = await makeRig(); rigs.push(g);
    const id = await approve(g, 'Ratio', 30);
    vi.spyOn(Store.prototype, 'markApplied').mockImplementationOnce(() => { throw new Error('db'); });
    const res = await g.post('/api/batches', { proposalIds: [id] });
    expect(g.repo.git('tag', '--list')).toContain('studio/B-0001-after');
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('committed-not-recorded');
    const m = res.body.error.message as string;
    expect(m).toContain('B-0001'); expect(m).toMatch(/changed and committed/); expect(m).toMatch(/not recorded/); expect(m).toMatch(/History/); expect(m).not.toMatch(/start Studio again/i);
    expect(m).not.toContain('Nothing was changed');
  });
  it('after a restart the proposal is NOT marked applied (FR5: no start-up repair), and the batch is still in the ledger and in Git', async () => {
    const g = await makeRig(); rigs.push(g);
    const a = await approve(g, 'Ratio', 30);
    vi.spyOn(Store.prototype, 'markApplied').mockImplementationOnce(() => { throw new Error('db'); });
    await g.post('/api/batches', { proposalIds: [a] });
    vi.restoreAllMocks();
    await g.restart();
    expect((await g.get('/api/proposals/' + a)).body.status).not.toBe('applied');
    expect(g.repo.exists('studio/ledger/B-0001.json')).toBe(true);
    expect(g.repo.git('tag', '--list')).toContain('studio/B-0001-after');
  });
});

describe('X-8: the repair at start marks a proposal only when the batch record is really its own', () => {
  /** A batch that was committed but not recorded; returns the rig, the proposal id and a way to change its ledger record before the restart. */
  async function unrecorded() {
    const g = await makeRig(); rigs.push(g);
    const id = (await g.post('/api/proposals', { kind: 'types', file: API_TYPES, name: 'Ratio', nominal: 30 })).body.id as string;
    await g.post('/api/proposals/' + id + '/approve', {});
    vi.spyOn(Store.prototype, 'markApplied').mockImplementationOnce(() => { throw new Error('db'); });
    await g.post('/api/batches', { proposalIds: [id] });
    vi.restoreAllMocks();
    const edit = (f: (rec: any) => void) => { const path = join(g.repo.root, 'studio/ledger/B-0001.json'); const rec = JSON.parse(readFileSync(path, 'utf8')); f(rec); writeFileSync(path, JSON.stringify(rec)); };
    return { g, id, edit };
  }
  it('a record whose file did not start from the content the proposal was made against is not its record', async () => {
    const { g, id, edit } = await unrecorded();
    edit((rec) => { rec.files[0].sha256Before = '0'.repeat(64); });
    await g.restart();
    expect((await g.get('/api/proposals/' + id)).body.status).not.toBe('applied');
  });
  it('a record that lists other changes under the same proposal id is not its record', async () => {
    const { g, id, edit } = await unrecorded();
    edit((rec) => { for (const e of rec.entries) e.item = 'SomethingElse'; });
    await g.restart();
    expect((await g.get('/api/proposals/' + id)).body.status).not.toBe('applied');
  });
});

describe('X-9: Fix this for me deletes only the leftovers the preview showed, each only while it is still the same file', () => {
  /** A batch whose files could not be put back: the tmp name is blocked by a folder, so the restore write fails. */
  async function stuckBatch(r: TestRepo) {
    const err = await caught(apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')], { afterWrite: (p: string) => { mkdirSync(join(r.root, tmpOf(p))); throw new Error('stop'); } }));
    expect(err.code).toBe('restore-failed');
    return { err, rec: err.recovery as FailureRecord };
  }
  it('a temp file that appears after the preview, holding the run\'s own bytes, is not deleted', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r); const p = tmpOf(TYPES_PATH);
    rmSync(join(r.root, p), { recursive: true, force: true });
    const v = await previewFix(opts(r), rec);
    expect(v.cleanup).toEqual([]);
    const res = await fixFromSnapshot(opts(r, { afterReset: () => r.write(p, r.read(TYPES_PATH)) }), rec, v.token);
    expect(r.exists(p)).toBe(true);
    expect(res.leftovers).toContain(p);
  });
  it('a listed leftover that was replaced between the preview and the delete (same bytes, a different file) is kept', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r); const p = tmpOf(TYPES_PATH);
    rmSync(join(r.root, p), { recursive: true, force: true });
    r.write(p, r.read(TYPES_PATH)); // a leftover that holds exactly the bytes the failed run wrote: it is listed in the preview
    const v = await previewFix(opts(r), rec);
    expect(v.cleanup).toContain(p);
    const res = await fixFromSnapshot(opts(r, { afterReset: () => { r.write(p, r.read(TYPES_PATH)); const t = new Date(Date.now() + 60_000); utimesSync(join(r.root, p), t, t); } }), rec, v.token);
    expect(r.exists(p)).toBe(true);
    expect(res.leftovers).toContain(p);
  });
  it('a listed leftover that is unchanged is deleted, as before', async () => {
    const r = fresh();
    const { rec } = await stuckBatch(r); const p = tmpOf(TYPES_PATH);
    rmSync(join(r.root, p), { recursive: true, force: true });
    r.write(p, r.read(TYPES_PATH));
    const v = await previewFix(opts(r), rec);
    expect(v.cleanup).toContain(p);
    const res = await fixFromSnapshot(opts(r), rec, v.token);
    expect(r.exists(p)).toBe(false);
    expect(res.leftovers).not.toContain(p);
    expect(readFileSync(join(r.root, TYPES_PATH)).length).toBeGreaterThan(0);
  });
});
