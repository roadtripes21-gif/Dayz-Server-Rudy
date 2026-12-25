// What the second review of pull request 20 found (25 Dec 2026): Studio runs on, but Git gives no answer, or the disk is full, at a moment that decides what Studio may say and do about a
// save or restore. See stopped-run.test.ts and stopped-more.test.ts for a Studio that is stopped. SYNTHETIC files only, through the real HTTP service.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { makeRig, rollBack, TYPES, type Rig } from './api-helpers';
import { cleanUp, nominal, offered, press, ready, save, startOn, stoppedAt } from './stopping';
import { step } from './step-mocks';
import { Store } from '../src/api/store';
import { rollbackTo } from '../src/batch/rollback';

vi.mock('node:child_process', async (original) => (await import('./step-mocks')).childProcessWithSteps(original));
vi.mock('node:fs/promises', async (original) => (await import('./step-mocks')).fsWithSteps(original));

let rig: Rig | undefined;
afterEach(async () => { vi.restoreAllMocks(); await cleanUp(); await rig?.cleanup(); rig = undefined; });
const text = (r: Rig) => readFileSync(join(r.repo.root, TYPES), 'utf8');
const clean = (r: Rig) => { expect(r.repo.git('status', '--porcelain', '--untracked-files=all')).toBe(''); };
const head = (r: Rig) => r.repo.git('log', '-1', '--format=%s').trim();
const tags = (r: Rig) => r.repo.git('tag', '--list').trim().split('\n').filter(Boolean);
const BEFORE = 'studio/B-0001-before';
/** Every step is a real Git command, which takes many times longer on Windows. */
const SLOW = { timeout: 180_000 };
/** Git does not start any more after the step `last`, or for `times` calls only. */
const noGitAfter = (last: (n: string) => boolean, times = Infinity) => { let gone = false; let left = times; step.at = (n) => { if (gone && left > 0 && n.startsWith('before git')) { left--; throw new Error('Git could not start'); } if (last(n)) gone = true; }; };
/** A save, or a restore to before the first save, ready to be asked for. */
async function about(kind: 'save' | 'restore'): Promise<{ run: () => ReturnType<Rig['post']>; id: string }> {
  rig = await makeRig(); if (kind === 'restore') { await save(rig, nominal(40)); return { id: 'R-0001', run: () => rollBack(rig!.post, BEFORE) }; }
  const p = await ready(rig, nominal(40)); return { id: 'B-0001', run: () => rig!.post('/api/batches', { proposalIds: [p] }) };
}

describe.each(['save', 'restore'] as const)('a %s that is finished stays, whatever could not be checked after it (F-328)', SLOW, (kind) => {
  const finished = async (r: { status: number; body: any }, id: string, before: string) => {
    expect(r.status, JSON.stringify(r.body)).toBe(500); expect(r.body.error.code).toBe('snapshot-verify-failed'); expect(r.body.error.fixId).toBeUndefined();
    expect(r.body.error.message).toContain(`${id} is saved, with its snapshots "studio/${id}-before" and "studio/${id}-after", but Studio could not check it just now, so it is NOT reported as verified. ${kind === 'save' ? 'Do not make the change again. Open History' : 'Do not restore again:'}`);
    expect(r.body.error.message).toMatch(/The reason: git .+[^.]\.$/); expect(r.body.error.message).not.toMatch(/Fix this for me|failed, and something/);
    expect(text(rig!)).not.toBe(before); expect(head(rig!)).toContain(`Studio ${id}`); expect(tags(rig!)).toEqual(expect.arrayContaining([`studio/${id}-after`, `studio/${id}-before`]));
    for (const f of [TYPES, `studio/ledger/${id}.json`]) expect(readFileSync(join(rig!.repo.root, f), 'utf8')).toBe(rig!.repo.git('show', `HEAD:${f}`)); // the files are those of the commit; Git's own staging area follows at the next save, as after any save that could not finish that
  };
  it('Git gives no answer from its last snapshot on: it is called saved, no button offers to take it back, and Studio works on', async () => {
    const { run, id } = await about(kind); const before = text(rig!);
    noGitAfter((n) => n.startsWith(`after git tag studio/${id}-after`)); const r = await run(); step.at = null;
    await finished(r, id, before); expect(await offered(rig!)).toEqual([]);
    const h = (await rig!.get('/api/history')).body; expect(h.unavailable).toBeUndefined(); expect([...h.batches.map((b: any) => b.batch), ...h.rollbacks.map((b: any) => b.id)]).toContain(id);
    expect((await save(rig!, nominal(50))).status).toBe(201); clean(rig!);
  });
  it('the same when that snapshot was only made at the second try', async () => {
    const { run, id } = await about(kind); const before = text(rig!); let tries = 0;
    step.at = (n) => { if (n.startsWith(`before git tag studio/${id}-after`)) { if (++tries === 1) throw new Error('Git could not start'); } else if (tries > 1 && n.startsWith('before git')) throw new Error('Git could not start'); };
    const r = await run(); step.at = null; expect(tries).toBe(2); await finished(r, id, before); expect(await offered(rig!)).toEqual([]);
  });
  it.each(['rev-parse HEAD', 'ls-tree -r'])('the same when only "git %s" gives no answer', async (question) => {
    const { run, id } = await about(kind); const before = text(rig!); let made = false; let asked = 0;
    step.at = (n) => { if (n.startsWith(`after git tag studio/${id}-after`)) made = true; if (made && n.startsWith(`before git ${question}`)) { asked++; throw new Error('Git could not start'); } };
    const r = await run(); step.at = null; if (!asked) { expect([kind, question]).toEqual(['save', 'rev-parse HEAD']); expect(r.status).toBe(201); return; } // a save does not ask that one
    await finished(r, id, before); expect(r.body.error.message).toContain(`The reason: git ${question} failed`); expect(await offered(rig!)).toEqual([]);
  });
  it('the database could not let go of the note either: a button that is still on a screen is told that nothing is left to put back, and takes nothing back', async () => {
    const { run, id } = await about(kind); const before = text(rig!); const drop = vi.spyOn(Store.prototype, 'deleteFailure').mockImplementation(() => { throw new Error('database is locked'); });
    noGitAfter((n) => n.startsWith(`after git tag studio/${id}-after`)); const r = await run(); step.at = null; await finished(r, id, before);
    const db = new DatabaseSync(rig!.db, { readOnly: true }); const { uid } = JSON.parse((db.prepare('SELECT record FROM failed_runs').get() as { record: string }).record) as { uid: string }; db.close(); drop.mockRestore();
    for (const [path, more] of [['/api/fixes/preview', {}], ['/api/fixes', { token: 'x' }]] as const) {
      const q = await rig!.post(path, { uid, ...more }); expect(q.status).toBe(409); expect(q.body.error.code).toBe('nothing-to-fix');
      if (path.endsWith('preview')) expect(q.body.error.message).toBe(`Studio has looked again, and nothing of ${id} is left to put back, so it changed nothing. History shows what is saved.`);
    }
    await finished(r, id, before); expect(await offered(rig!)).toEqual([]);
  });
});

it('a snapshot that is damaged when it is checked is not called safe: the reason is said, and History says it as well (F-328)', SLOW, async () => {
  const { run } = await about('save'); const old = rig!.repo.git('rev-parse', `HEAD:${TYPES}`).trim(); const stored = join(rig!.repo.root, '.git/objects', old.slice(0, 2), old.slice(2));
  step.at = (n) => { if (n.startsWith('after git tag studio/B-0001-after')) { chmodSync(stored, 0o600); rmSync(stored); } }; // as an antivirus does that takes a file away
  const r = await run(); step.at = null; expect(r.status).toBe(500); expect(r.body.error.message).toContain(`NOT reported as verified. Do not make the change again. Open History and choose it: Studio checks its backup once more there. The reason: git cat-file failed: ${old} is not in the repository.`);
  expect(r.body.error.message).not.toMatch(/nothing is lost/i); const check = await rig!.get('/api/snapshots/verify?batch=B-0001'); expect(check.status === 200 && check.body.ok).toBe(false);
});

describe('a restore that failed while Git was writing a file (F-329)', SLOW, () => {
  /** Git is stopped, or runs out of disk space, in the middle of the file: half of it is there, or it is gone. */
  const broken = { half: (f: string) => truncateSync(f, Math.floor(readFileSync(f).length / 2)), gone: (f: string) => rmSync(f) };
  const sayNothingWrong = (r: { body: any }) => { expect(r.body.error.message).not.toMatch(/changed by something else|your version/); };
  it.each(['half', 'gone'] as const)('the file is %s: Studio puts it back, and does not take it for somebody else\'s work', async (how) => {
    const { run } = await about('restore'); const before = text(rig!); const f = join(rig!.repo.root, TYPES);
    step.at = (n) => { if (n.startsWith('after git restore')) broken[how](f); };
    const r = await run(); step.at = null; expect(r.status).toBe(500); sayNothingWrong(r); expect(text(rig!)).toBe(before); clean(rig!); expect(await offered(rig!)).toEqual([]); expect((await run()).status).toBe(201);
  });
  it.each(['half', 'gone'] as const)('the file is %s and the disk is full, so it cannot be put back yet: said, not exported, and one press puts it right once there is room', async (how) => {
    const { run } = await about('restore'); const before = text(rig!); const f = join(rig!.repo.root, TYPES);
    step.at = (n) => { if (n.startsWith('after git restore')) broken[how](f); if (n.startsWith('before sync') && n.endsWith('.types.xml.studio-tmp')) throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' }); };
    const r = await run(); step.at = null; expect(r.status).toBe(409); sayNothingWrong(r); expect(r.body.error.fixId).toBeTruthy(); expect(r.body.error.message).toContain('could not be put back');
    expect(existsSync(f) ? text(rig!).length : 0).toBeLessThan(before.length); expect((await rig!.get('/api/export')).body.blocked).toBe(true);
    for (const again of [false, true]) { if (again) await rig!.restart(); expect(await offered(rig!)).toEqual([expect.objectContaining({ uid: r.body.error.fixId, id: 'R-0001' })]); }
    expect((await press(rig!, r.body.error.fixId)).status).toBe(200); expect(text(rig!)).toBe(before); clean(rig!); expect((await run()).status).toBe(201);
  });
  it.each([['empty', (f: string) => truncateSync(f, 0)], ['gone', broken.gone]] as const)('the file is %s before Git was told to write it: that was not Studio, so it is left exactly as it is, and said', async (_how, change) => {
    const { run } = await about('restore'); const f = join(rig!.repo.root, TYPES); let left: string | undefined; const now = () => (existsSync(f) ? text(rig!) : 'gone');
    step.at = (n) => { if (n.startsWith('after git tag studio/R-0001-before')) { change(f); left = now(); } };
    const r = await run(); step.at = null; expect(r.status).toBe(409); expect(r.body.error.code).toBe('external-change'); expect(r.body.error.message).toContain('was changed by something else'); expect(['', 'gone']).toContain(left); expect(now()).toBe(left);
  });
  it('the same, and something else of that restore is left over: the button does not take that file for a half-written one', async () => {
    const { run } = await about('restore'); const f = join(rig!.repo.root, TYPES); let failed = false;
    step.at = (n) => { if (n.startsWith('after git tag studio/R-0001-before')) { truncateSync(f, 0); failed = true; } else if (failed && n.startsWith('before git tag')) throw new Error('Git could not start'); };
    const r = await run(); step.at = null; const { fixId } = r.body.error; expect(fixId, JSON.stringify(r.body)).toBeTruthy(); const pv = (await rig!.post('/api/fixes/preview', { uid: fixId })).body; expect(pv.restore).toEqual([]);
    expect(pv.conflicts).toEqual([expect.objectContaining({ path: TYPES })]); await rig!.post('/api/fixes', { uid: fixId, token: pv.token }); expect(text(rig!)).toBe('');
  });
  it('a restore that did not take, and was put back, says that nothing was restored (fourth review, 2)', async () => {
    const { run } = await about('restore'); const before = text(rig!); const f = join(rig!.repo.root, TYPES);
    step.at = (n) => { if (n.startsWith('after git restore')) writeFileSync(f, before); };
    const r = await run(); step.at = null; expect(r.body.error).toMatchObject({ code: 'snapshot-verify-failed', message: 'The working copy does not match the chosen point after restoring. Nothing was restored: Studio put back everything it had changed.' }); expect(r.body.error.fixId).toBeUndefined(); expect(text(rig!)).toBe(before); clean(rig!); expect(await offered(rig!)).toEqual([]);
  });
  it.each(['git restore', 'git diff --name-only', 'git ls-files --others'] as const)('the same when "%s" fails once in the middle of it, where only the technical reason was said before (F-333)', async (what) => {
    const { run } = await about('restore'); const before = text(rig!); let begun = false; let failed = 0;
    step.at = (n) => { if (n.startsWith('after git tag studio/R-0001-before')) begun = true; if (begun && !failed && n.startsWith(`before ${what}`)) { failed++; throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' }); } };
    const r = await run(); step.at = null; expect(failed).toBe(1); expect(r.status).not.toBe(201); expect(r.body.error.message).toMatch(/no space left on device\. Nothing was restored: Studio put back everything it had changed\.$/); expect(r.body.error.fixId).toBeUndefined(); expect(text(rig!)).toBe(before); clean(rig!); expect(await offered(rig!)).toEqual([]);
  });
  it('the same when it is Windows, and not Git, that says no (F-333)', async () => {
    await about('restore'); const before = text(rig!); const no = Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });
    const e = await rollbackTo({ repoRoot: rig!.repo.root, managedRoots: ['server-copy'], target: BEFORE, testHooks: { afterRestore: () => { throw no; } } } as Parameters<typeof rollbackTo>[0]).catch((x: unknown) => x as Error & { code: string });
    expect(e).toMatchObject({ code: 'git-failed', message: 'ENOSPC: no space left on device, write. Nothing was restored: Studio put back everything it had changed.', cause: no }); expect(text(rig!)).toBe(before); clean(rig!);
  });
  it('but that is not said when another program changed the file and Studio left it, or left something new there', async () => {
    const { run } = await about('restore'); const f = join(rig!.repo.root, TYPES);
    for (const [name, what] of [[f, '<types>mine</types>'], [join(dirname(f), 'new.xml'), '<types/>']] as const) {
      const before = text(rig!); step.at = (n) => { if (n.startsWith('after git restore')) writeFileSync(name, what); };
      const r = await run(); step.at = null; expect(r.status).not.toBe(201); expect(r.body.error.message).not.toContain('put back everything it had changed'); expect(readFileSync(name, 'utf8')).toBe(what); writeFileSync(f, before); if (name !== f) rmSync(name);
    }
  });
  it('the disk is full when a whole file is put back: that file is never left in half', async () => {
    const { run } = await about('restore'); const before = text(rig!); let made = false; let restored = '';
    step.at = (n) => { if (n.startsWith('before git write-tree')) { made = true; restored = text(rig!); throw new Error('no'); } if (made && n.startsWith('before git restore')) throw new Error('not through Git, which takes the old file away first'); if (n.startsWith('before sync') && n.endsWith('.studio-tmp')) throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' }); };
    const r = await run(); step.at = null; expect(r.status).toBe(409); expect(restored).not.toBe(before); expect(text(rig!)).toBe(restored); expect(rig!.repo.git('status', '--porcelain', '--untracked-files=all')).not.toContain('studio-tmp');
    expect((await press(rig!, r.body.error.fixId)).status).toBe(200); expect(text(rig!)).toBe(before); clean(rig!);
  });
  it.each(['save', 'restore'] as const)('the database is on that full disk too: what is offered says that the %s failed, not that Studio was stopped', async (kind) => {
    const { run } = await about(kind); const before = text(rig!); const real = Store.prototype.saveFailure;
    vi.spyOn(Store.prototype, 'saveFailure').mockImplementation(function (this: Store, r) { if (!r.running || r.plain.includes('failed')) throw new Error('database or disk is full'); return real.call(this, r); });
    let gone = false; step.at = (n) => { if (n.startsWith('before git write-tree')) gone = true; if (gone && n.startsWith('before git')) throw new Error('Git could not start'); };
    const r = await run(); step.at = null; vi.restoreAllMocks(); expect(r.body.error.fixId).toBeTruthy();
    const [f] = await offered(rig!); expect(f!.plain).toContain('failed'); expect(f!.plain).not.toContain('was stopped'); expect((await press(rig!, f!.uid)).status).toBe(200); expect(text(rig!)).toBe(before); clean(rig!);
  });
  it('the file is half there and Git cannot say just then what it was writing: it is not called somebody else\'s work, and one press puts it right', async () => {
    const { run } = await about('restore'); const before = text(rig!); const f = join(rig!.repo.root, TYPES);
    step.at = (n) => { if (n.startsWith('after git restore')) broken.half(f); if (n.startsWith('before git cat-file blob')) throw new Error('Git could not start'); };
    const r = await run(); step.at = null; expect(r.status).toBe(409); sayNothingWrong(r); expect(r.body.error.message).toContain('could not be put back'); expect((await press(rig!, r.body.error.fixId)).status).toBe(200); expect(text(rig!)).toBe(before); clean(rig!);
  });
  /** A save or a restore that failed, whose types.xml could not be put back because another program held it. */
  async function heldAfter(kind: 'save' | 'restore', damage?: 'half' | 'gone'): Promise<{ fixId: string; f: string }> {
    const { run } = await about(kind); const f = join(rig!.repo.root, TYPES); let failed = false;
    step.at = (n) => { if (damage && n.startsWith('after git restore')) broken[damage](f); if (n.startsWith('before git write-tree')) { failed = true; throw new Error('no'); } if ((failed || damage) && n.startsWith('before rename') && n.endsWith('/types.xml')) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); };
    const r = await run(); step.at = null; expect(r.body.error.fixId, JSON.stringify(r.body)).toBeTruthy(); return { fixId: r.body.error.fixId, f };
  }
  const cut = (f: string) => truncateSync(f, readFileSync(f).length - 1);
  it.each([['save', undefined, 'emptied', (f: string) => truncateSync(f, 0)], ['save', undefined, 'cut short', cut], ['restore', undefined, 'emptied', (f: string) => truncateSync(f, 0)], ['restore', undefined, 'deleted', broken.gone],
    ['restore', 'half', 'cut short', cut], ['restore', 'half', 'deleted', broken.gone]] as const)('after a failed %s (what was left of the file: %s) he has %s it himself: that is his, so the button refuses and names it', async (kind, damage, _what, change) => {
    const { fixId, f } = await heldAfter(kind, damage); change(f); const his = existsSync(f) ? text(rig!) : null; await rig!.restart();
    const pv = (await rig!.post('/api/fixes/preview', { uid: fixId })).body; expect(pv.conflicts).toEqual([{ path: TYPES, why: expect.stringMatching(/^it was (changed|removed or renamed) after the failure$/) }]); expect(pv.restore).toEqual([]);
    const no = await rig!.post('/api/fixes', { uid: fixId, token: pv.token }); expect(no.status).toBe(409); expect(no.body.error.message).toContain(TYPES); expect(existsSync(f) ? text(rig!) : null).toBe(his);
  });
  it.each(['save', 'restore'] as const)('Git does not say which snapshot is whose while a failed %s is written down: the button stays, and one press puts everything back (F-332)', async (kind) => {
    const { run } = await about(kind); const before = text(rig!); let failed = false; let asked = 0;
    step.at = (n) => { if (n.startsWith('before git write-tree')) { failed = true; throw new Error('no'); } if (failed && n.startsWith('before rename') && n.endsWith('/types.xml')) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); if (failed && !asked && n.startsWith('before git rev-parse --verify')) { asked++; throw new Error('Git could not start'); } };
    const r = await run(); step.at = null; expect(asked).toBe(1); expect(r.body.error.fixId, JSON.stringify(r.body)).toBeTruthy(); expect(r.body.error.message).not.toContain('not available'); expect(text(rig!)).not.toBe(before);
    expect((await press(rig!, r.body.error.fixId)).status).toBe(200); expect(text(rig!)).toBe(before); clean(rig!); expect((await save(rig!, nominal(50))).status).toBe(201);
  });
  it('after a failed save an empty file with the name of Studio\'s record is not taken for a half-written one', async () => {
    const { fixId } = await heldAfter('save'); const f = join(rig!.repo.root, 'studio/ledger/B-0001.json'); writeFileSync(f, ''); await rig!.restart();
    const pv = (await rig!.post('/api/fixes/preview', { uid: fixId })).body; expect(pv.cleanup).toEqual([]); await rig!.post('/api/fixes', { uid: fixId, token: pv.token }); expect(readFileSync(f, 'utf8')).toBe('');
  });
  it('after a failed restore a file with the name it is written through is not touched, also when it holds the same as the half that was left', async () => {
    const { fixId, f } = await heldAfter('restore', 'half'); const other = join(dirname(f), `.${basename(f)}.studio-tmp`); writeFileSync(other, readFileSync(f)); const has = text(rig!); await rig!.restart();
    const pv = (await rig!.post('/api/fixes/preview', { uid: fixId })).body; expect(pv.cleanup).toEqual([]); await rig!.post('/api/fixes', { uid: fixId, token: pv.token }); expect(readFileSync(other, 'utf8')).toBe(has);
  });
  it('after a failed save a lock file of another Git program, or a file with the name the record is written through, is not touched by the button', async () => {
    const { fixId } = await heldAfter('save'); const others = ['.git/index.lock', 'studio/ledger/B-0001.json.tmp'].map((x) => join(rig!.repo.root, x)); await new Promise((r) => setTimeout(r, 50)); for (const x of others) writeFileSync(x, ''); await new Promise((r) => setTimeout(r, 50)); await rig!.restart();
    const pv = (await rig!.post('/api/fixes/preview', { uid: fixId })).body; expect([...pv.cleanup, ...pv.willLeave].filter((x: string) => /lock|tmp/.test(x))).toEqual([]); expect((await rig!.post('/api/fixes', { uid: fixId, token: pv.token })).status).toBe(200); for (const x of others) expect(existsSync(x)).toBe(true);
  });
});

describe('nothing was written, so nothing is said to be left (F-330)', SLOW, () => {
  it('a save, no Git from its first snapshot until the answer: said plainly, no button, and the same change can be saved again', async () => {
    const { run } = await about('save'); const before = text(rig!); let gone = false;
    step.at = (n) => { if (n.startsWith(`before git tag ${BEFORE}`)) gone = true; if (gone && n.startsWith('before git')) throw new Error('Git could not start'); };
    const r = await run(); step.at = null; expect(r.status).toBe(500); expect(r.body.error).toEqual({ code: 'apply-failed', message: 'The changes could not be saved to Git. Nothing was written or changed.' });
    expect(text(rig!)).toBe(before); clean(rig!); expect(tags(rig!)).toEqual([]); expect(await offered(rig!)).toEqual([]); expect((await run()).status).toBe(201);
  });
  it('a restore: the same', async () => {
    const { run } = await about('restore'); const before = text(rig!); let gone = false;
    step.at = (n) => { if (n.startsWith('before git tag studio/R-0001-before')) gone = true; if (gone && n.startsWith('before git')) throw new Error('Git could not start'); };
    const r = await run(); step.at = null; expect(r.status).toBe(500); expect(r.body.error.fixId).toBeUndefined(); expect(r.body.error.message).toContain('No files were changed, so nothing needed to be put back.'); expect(r.body.error.message).not.toContain('Fix this for me');
    expect(text(rig!)).toBe(before); clean(rig!); expect(await offered(rig!)).toEqual([]); expect((await run()).status).toBe(201);
  });
  it('a file of somebody else has the name Studio writes its record through: that is said, the file stays, and nothing else is stopped by it', async () => {
    const { run } = await about('save'); const before = text(rig!); const other = await ready(rig!, { kind: 'market-global-sell', value: 60 }); const f = join(rig!.repo.root, 'studio/ledger/B-0001.json.tmp'); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, '{ "mine": 1 }');
    const r = await run(); expect(r.status).toBe(409); expect(r.body.error.fixId).toBeUndefined(); expect(r.body.error.message).toContain('studio/ledger/B-0001.json.tmp'); expect(r.body.error.message).toContain('no file was changed');
    expect(text(rig!)).toBe(before); expect(readFileSync(f, 'utf8')).toBe('{ "mine": 1 }'); expect(await offered(rig!)).toEqual([]); expect((await rig!.get('/api/export')).status).toBe(200);
    rmSync(f); expect((await rig!.post('/api/batches', { proposalIds: [other] })).status).toBe(201); expect((await run()).status).toBe(201);
  });
  it('but when Studio itself was stopped while it wrote that file, and it is all that is left, one press takes it away', async () => {
    const { run } = await about('save'); const before = text(rig!); // stopped in the clean-up of a save that failed: the server file is back already
    const [shot] = await stoppedAt(rig!, run, (n) => { if (n.startsWith('before git write-tree')) throw new Error('no'); return n.startsWith('before git update-ref -d'); });
    const db = new DatabaseSync(join(shot!.dir, 'pending.sqlite'), { readOnly: true }); const { ledgerText } = JSON.parse((db.prepare('SELECT record FROM failed_runs').get() as { record: string }).record) as { ledgerText: string }; db.close();
    const f = join(shot!.dir, 'data', 'studio/ledger/B-0001.json.tmp'); writeFileSync(f, ledgerText.slice(0, 100)); const s = await startOn(shot!.dir); expect(s.read(TYPES)).toBe(before);
    const [o, ...more] = await offered(s); expect(more).toEqual([]); expect((await press(s, o!.uid)).body).toMatchObject({ restored: [], leftovers: [] }); expect(existsSync(f)).toBe(false); expect((await save(s, nominal(50))).status).toBe(201);
  });
});

describe('Git gives no answer for a moment, just when Studio asks where its history is (F-325)', SLOW, () => {
  it.each(['save', 'restore'] as const)('a %s before its commit: Studio leaves everything as it is, says so, and one press puts it back', async (kind) => {
    const { run, id } = await about(kind); const before = text(rig!); let failed = false; let missed = 0;
    step.at = (n) => { if (n.startsWith('before git write-tree')) { failed = true; throw new Error('no'); } if (failed && missed < 4 && n.startsWith('before git rev-parse HEAD')) { missed++; throw new Error('Git could not start'); } };
    const r = await run(); step.at = null; expect(missed).toBe(4); expect(r.body.error.message).toContain('these files still differ from how they were before'); expect(r.body.error.message).toContain('Git gave no answer, so Studio changed nothing more.');
    expect(text(rig!)).not.toBe(before); expect(tags(rig!)).toContain(`studio/${id}-before`); expect((await press(rig!, r.body.error.fixId)).status).toBe(200); expect(text(rig!)).toBe(before); clean(rig!); expect(tags(rig!)).not.toContain(`studio/${id}-before`);
  });
  it('a save whose commit is made: it points to the button, and does not ask to be helped as well', async () => {
    const { run } = await about('save'); const before = text(rig!); let failed = 0; let missed = 0;
    step.at = (n) => { if (n.startsWith('before git tag studio/B-0001-after')) { failed++; throw new Error('no'); } if (failed && missed < 4 && n.startsWith('before git rev-list')) { missed++; throw new Error('Git could not start'); } };
    const r = await run(); step.at = null; expect([failed, missed]).toEqual([2, 4]); expect(r.body.error.message).toContain('because Git gave no answer, so Studio changed nothing more;'); expect(r.body.error.message).toMatch(/stay as they are\. The "Fix this for me" button/);
    expect((await press(rig!, r.body.error.fixId)).status).toBe(200); expect(text(rig!)).toBe(before); clean(rig!); expect(tags(rig!)).toEqual([]);
  });
});

it('"Fix this for me" waits for the disk as well when it replaces its own half-written file (F-326)', SLOW, async () => {
  const { run } = await about('save'); const before = text(rig!); const [shot] = await stoppedAt(rig!, run, (n) => n.startsWith('before git add')); const half = join(dirname(TYPES), `.${basename(TYPES)}.studio-fix`);
  writeFileSync(join(shot!.dir, 'data', half), before.slice(0, 200)); const s = await startOn(shot!.dir); const [f] = await offered(s); const steps: string[] = []; step.at = (n) => { steps.push(n); };
  expect((await press(s, f!.uid)).status).toBe(200); step.at = null; const flushed = steps.findIndex((n) => n.startsWith('after flush') && n.endsWith('.types.xml.studio-fix')); expect(flushed).toBeGreaterThan(-1); expect(steps.findIndex((n) => n.startsWith('before rename') && n.endsWith('/types.xml'))).toBeGreaterThan(flushed); expect(s.read(TYPES)).toBe(before);
});
