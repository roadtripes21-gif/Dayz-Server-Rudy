// F-349 (Codex X-2 of 26 Dec 2026): Studio deletes a lock file of Git only when it can show that the file is its own. It used to go by the time on the file, with two seconds to spare, so a
// lock file that another program had made just before a save was taken for Studio's own. Now it writes down which lock names were taken before its own Git started, and which had come when that
// Git had stopped. SYNTHETIC files, real HTTP service. "Stopped" is played as in stopping.ts.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cpSync, existsSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { makeRig, rollBack, TYPES, type Rig } from './api-helpers';
import { cleanUp, nominal, offered, photograph, press, ready, save, startOn, status, type Studio } from './stopping';
import { step } from './step-mocks';
import { closeLocks, locksOf, startNote, stillOwn } from '../src/batch/stopped';
import { DONE_REF, PENDING_REF } from '../src/batch/commit';

vi.mock('node:child_process', async (original) => (await import('./step-mocks')).childProcessWithSteps(original));
vi.mock('node:fs/promises', async (original) => (await import('./step-mocks')).fsWithSteps(original));

let rig: Rig | undefined;
afterEach(async () => { await cleanUp(); await rig?.cleanup(); rig = undefined; });
const SLOW = { timeout: 300_000 };
/** What another program left: it has something in it, so it is told from Studio's own. */
const theirs = (root: string, name: string, secondsAgo = 0) => { const f = join(root, '.git', `${name}.lock`); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, 'of another program'); if (secondsAgo) { const t = new Date(Date.now() - secondsAgo * 1000); utimesSync(f, t, t); } return f; };
const own = (root: string, name: string) => { const f = join(root, '.git', `${name}.lock`); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, ''); return f; };
const later = () => new Promise((r) => setTimeout(r, 60));
/** The note of a save that is about to start, as Studio makes it. */
const aNote = (root: string) => startNote(root, { id: 'B-0001', kind: 'batch', preHead: rig!.repo.git('rev-parse', 'HEAD').trim(), tags: { before: 'studio/B-0001-before', after: 'studio/B-0001-after' }, ledgerText: '{}', files: [], at: new Date() });
/** Everything the owner can press, pressed: whatever Studio offers, it must leave `file` alone. */
async function pressAll(s: Rig | Studio): Promise<string[]> { const names: string[] = []; for (const f of await offered(s)) { names.push(...(await s.post('/api/fixes/preview', { uid: f.uid })).body.cleanup); await press(s, f.uid); } return names; }
/** The same as photograph, of a Studio that was started on a folder. */
const photographOf = (s: Studio): string => { const to = photograph(rig!); rmSync(to, { recursive: true, maxRetries: 10, retryDelay: 200 }); cpSync(dirname(s.root), to, { recursive: true }); return to; };
/** The note in Studio's database, changed by hand. */
function note(dbFile: string, change: (r: any) => void): void { const db = new DatabaseSync(dbFile); try { const row = db.prepare('SELECT id, record FROM failed_runs').get() as { id: string; record: string }; const r = JSON.parse(row.record); change(r); db.prepare('UPDATE failed_runs SET record = ? WHERE id = ?').run(JSON.stringify(r), row.id); } finally { db.close(); } }
/** B-0002 is saved, and Studio was stopped dead just before Git's staging area was written. */
async function stoppedAtTheEnd(): Promise<string> {
  rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const id = await ready(rig, nominal(40)); let made = false; let dir = '';
  step.at = (n) => { if (n === 'after git tag studio/B-0002-after') made = true; if (made && !dir && n === 'before git update-index --add') dir = photograph(rig!); };
  expect((await rig.post('/api/batches', { proposalIds: [id] })).status).toBe(201); step.at = null; return dir;
}

describe('a lock file that was there before the save or restore is never Studio\'s own, however new it is', SLOW, () => {
  it('every name that a save writes under, at every age: from an hour to "just now", on both sides of the two seconds that Studio used to allow, and with a time that is a little ahead', async () => {
    rig = await makeRig(); const root = rig.repo.root;
    const NAMES = ['index', 'HEAD', 'refs/heads/main', 'packed-refs', 'refs/tags/studio/B-0001-before', 'refs/tags/studio/B-0001-after', PENDING_REF, DONE_REF]; const claimed: string[] = [];
    for (const [i, name] of NAMES.entries()) for (const ago of [3600, 5, 2.1, 1.9, 1, 0.2, 0, -0.5]) {
      const file = theirs(root, name, ago); const other = NAMES[(i + 1) % NAMES.length]!;
      const n = await aNote(root); await later();
      const mine = own(root, other); // what Studio's own Git leaves in the same save is found beside it
      for (const [when, note] of [['while it runs', n], ['once its Git has stopped', await closeLocks(root, n)]] as const) { const l = await locksOf(root, note, Infinity); if (l.join() !== `.git/${other}.lock`) claimed.push(`${name}, ${ago} s, ${when}: ${l.join()}`); }
      rmSync(file); rmSync(mine);
    }
    expect(claimed).toEqual([]);
  });
  it.each([['index', 0], ['HEAD', 1], ['refs/studio/pending-staging', 0]] as const)('%s.lock, made %s seconds before a save: nothing that he can press takes it away, and it is named', async (name, ago) => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const id = await ready(rig, nominal(40)); const file = theirs(rig.repo.root, name, ago);
    const first = await rig.post('/api/batches', { proposalIds: [id] }); expect([201, 409, 500]).toContain(first.status); await later(); await rig.restart();
    expect(await pressAll(rig)).not.toContain(`.git/${name}.lock`); expect(existsSync(file), 'the lock file of the other program').toBe(true);
    // and it is named, with what to do about it, by the first thing that it stops
    let said = await rig.get('/api/export'); if (said.status === 200) said = await rig.post('/api/batches', { proposalIds: [await ready(rig, nominal(60, 'Big'))] });
    expect(said.status).toBeGreaterThanOrEqual(400); expect(said.body.error.message).toContain(file); expect(said.body.error.message).toContain('Studio does not do that itself, because it cannot tell whose it is.'); expect(existsSync(file)).toBe(true);
    rmSync(file); expect((await save(rig, nominal(61, 'Same'))).status).toBe(201); expect(status(rig.repo)).toBe('');
  });
  it('index.lock, made just before a restore', async () => {
    const name = 'index'; rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const pv = await rig.post('/api/rollbacks/preview', { target: 'studio/B-0001-before' }); const file = theirs(rig.repo.root, name);
    await rig.post('/api/rollbacks', { target: 'studio/B-0001-before', token: pv.body.token }); await later(); await rig.restart();
    expect(await pressAll(rig)).not.toContain(`.git/${name}.lock`); expect(existsSync(file)).toBe(true); rmSync(file); expect((await save(rig, nominal(61))).status).toBe(201);
  });
  it('also when Studio is stopped dead in that save: only the lock file that came during it goes', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const id = await ready(rig, nominal(40)); const before = Buffer.from(rig.repo.read(TYPES)).toString('utf8'); theirs(rig.repo.root, 'index'); let dir = '';
    step.at = (n) => { if (!dir && n === 'before git update-ref -m') dir = photograph(rig!); }; await rig.post('/api/batches', { proposalIds: [id] }); step.at = null;
    const mine = own(join(dir, 'data'), 'HEAD'); const s = await startOn(dir); const kept = join(s.root, '.git', 'index.lock'); const [f] = await offered(s); expect(f).toMatchObject({ id: 'B-0002' });
    const pv = await s.post('/api/fixes/preview', { uid: f!.uid }); expect(pv.body.cleanup).toContain('.git/HEAD.lock'); expect(pv.body.cleanup).not.toContain('.git/index.lock');
    await press(s, f!.uid); expect([existsSync(mine), existsSync(kept)]).toEqual([false, true]);
    rmSync(kept); for (const g of await offered(s)) expect((await press(s, g.uid)).status).toBe(200); expect(s.read(TYPES)).toBe(before); expect(status(s)).toBe('');
  });
  it('one that comes during the save, but says that it is older than the save, is not claimed either', async () => {
    rig = await makeRig(); const root = rig.repo.root; const n = await aNote(root); theirs(root, 'index', 60); expect(await locksOf(root, n, Infinity)).toEqual([]); expect(await locksOf(root, await closeLocks(root, n), Infinity)).toEqual([]);
  });
  it('a name that cannot be looked at just then, or under which something else is, such as a folder, counts as taken', async () => {
    rig = await makeRig(); const root = rig.repo.root; theirs(root, 'HEAD'); step.look = (p) => { if (p.endsWith('/HEAD.lock')) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); }; const held = await aNote(root); step.look = null; await later();
    theirs(root, 'HEAD'); expect(await locksOf(root, held, Infinity)).toEqual([]); rmSync(join(root, '.git', 'HEAD.lock'));
    const folder = join(root, '.git', 'packed-refs.lock'); mkdirSync(folder); const n = await aNote(root); await later();
    rmSync(folder, { recursive: true }); theirs(root, 'packed-refs'); expect(await locksOf(root, n, Infinity)).toEqual([]); expect(await locksOf(root, await closeLocks(root, n), Infinity)).toEqual([]);
  });
});

describe('a lock file that comes after Studio\'s own Git has stopped is not Studio\'s own either', SLOW, () => {
  it('while Studio is doing nothing, with the end of a save still to be finished: also after a new start it is left alone and named', async () => {
    const s = await startOn(await stoppedAtTheEnd()); expect(await offered(s)).toEqual([]); await later(); const file = theirs(s.root, 'index'); await later(); await s.stop();
    const t = await startOn(dirname(s.root)); expect(await offered(t)).toEqual([]); const r = await t.post('/api/batches', { proposalIds: [await ready(t, nominal(60, 'Big'))] }); expect(r.status).toBe(409); expect(r.body.error.message).toContain(file); expect(r.body.error.message).toContain('close Studio, delete only that lock file');
    expect(existsSync(file)).toBe(true); rmSync(file); expect((await save(t, nominal(61))).status).toBe(201); expect(status(t)).toBe('');
  });
  it('after an Export that could not finish that save, because another program held a lock file', async () => {
    const s = await startOn(await stoppedAtTheEnd()); const first = theirs(s.root, 'index'); expect((await s.get('/api/export')).status).toBe(500); await later(); const second = theirs(s.root, 'HEAD'); await later(); await s.stop();
    const t = await startOn(dirname(s.root)); expect(await pressAll(t)).toEqual([]); expect([existsSync(first), existsSync(second)]).toEqual([true, true]);
  });
  it.each(['at the end of a save', 'in a save that failed'] as const)('Git died alone %s, and later another program leaves one too: the button takes only Studio\'s own away', async (when) => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const id = await ready(rig, nominal(40)); const end = when === 'at the end of a save'; let due = false; let mine = '';
    step.at = (n) => { if (n === 'after git tag studio/B-0002-after') due = true; if (!mine && (end ? due && n === 'before git update-index --add' : n === 'before git update-ref -m')) mine = own(rig!.repo.root, end ? 'index' : 'HEAD'); };
    expect((await rig.post('/api/batches', { proposalIds: [id] })).status).toBe(end ? 201 : 500); step.at = null; expect(mine).not.toBe(''); await later();
    const file = theirs(rig.repo.root, 'refs/studio/staging-done'); await later(); await rig.restart(); expect(await offered(rig)).toHaveLength(1);
    expect(await pressAll(rig)).toEqual([`.git/${end ? 'index' : 'HEAD'}.lock`]); expect([existsSync(mine), existsSync(file)]).toEqual([false, true]);
  });
  it('Studio\'s own lock file is waiting for the button, and another one comes: after one more start only Studio\'s own is listed', async () => {
    const dir = await stoppedAtTheEnd(); const mine = own(join(dir, 'data'), 'index'); const s = await startOn(dir); expect(await offered(s)).toHaveLength(1); await later(); const file = theirs(s.root, 'HEAD'); await later(); await s.stop();
    const t = await startOn(dir); const [f] = await offered(t); expect((await t.post('/api/fixes/preview', { uid: f!.uid })).body.cleanup).toEqual(['.git/index.lock']);
    expect((await press(t, f!.uid)).body).toMatchObject({ saved: true, locked: [file] }); expect([existsSync(mine), existsSync(file)]).toEqual([false, true]);
  });
  it('the owner took Studio\'s own away by hand, and another program left one under the same name', async () => {
    const dir = await stoppedAtTheEnd(); const mine = own(join(dir, 'data'), 'index'); const s = await startOn(dir); expect(await offered(s)).toHaveLength(1); await s.stop(); rmSync(mine); await later(); const file = theirs(join(dir, 'data'), 'index'); await later();
    const t = await startOn(dir); expect(await pressAll(t)).toEqual([]); expect(existsSync(file)).toBe(true); rmSync(file); expect((await save(t, nominal(61))).status).toBe(201); expect(status(t)).toBe('');
  });
  it('a note of an older Studio does not say which lock files were there: none is claimed, and the save stays', async () => {
    const dir = await stoppedAtTheEnd(); const file = own(join(dir, 'data'), 'index'); note(join(dir, 'pending.sqlite'), (r) => { delete r.locks; }); const s = await startOn(dir); const head = s.git('rev-parse', 'HEAD');
    expect(await offered(s)).toEqual([]); const r = await s.post('/api/batches', { proposalIds: [await ready(s, nominal(60, 'Big'))] }); expect(r.status).toBe(409); expect(r.body.error.message).toContain(file); expect(s.git('rev-parse', 'HEAD')).toBe(head);
    rmSync(file); expect((await save(s, nominal(61))).status).toBe(201); expect(status(s)).toBe('');
  });
});

describe('what Studio\'s own Git left is still found, so one press is still enough', SLOW, () => {
  it.each(['export', 'restore'] as const)('Studio was stopped once more, while a look at %s finished that save', async (what) => {
    const dir = await stoppedAtTheEnd(); const s = await startOn(dir); let shot = ''; step.at = (n) => { if (!shot && n === 'before git update-index --add') shot = photographOf(s); };
    if (what === 'export') await s.get('/api/export'); else await s.post('/api/rollbacks/preview', { target: 'studio/B-0001-before' }); step.at = null; expect(shot).not.toBe('');
    const file = own(join(shot, 'data'), 'index'); const t = await startOn(shot); const [f] = await offered(t); expect(f).toMatchObject({ id: 'B-0002', saved: true }); expect((await press(t, f!.uid)).status).toBe(200); expect(existsSync(file)).toBe(false); expect(status(t)).toBe('');
  });
  it.each(['Export', 'the next save'] as const)('Git died alone while %s finished that save: Studio says so, and after a new start one press is enough', async (what) => {
    const dir = await stoppedAtTheEnd(); const s = await startOn(dir); const id = await ready(s, nominal(60, 'Big')); let file = ''; step.at = (n) => { if (!file && n === 'before git update-index --add') file = own(s.root, 'index'); };
    const x = what === 'Export' ? await s.get('/api/export') : await s.post('/api/batches', { proposalIds: [id] }); step.at = null; expect(x.status).toBe(what === 'Export' ? 500 : 409); expect(x.body.error.message).toContain('stop Studio and start it again: it then offers "Fix this for me" for it'); await s.stop(); await later();
    const t = await startOn(dir); const [f] = await offered(t); expect(f).toMatchObject({ saved: true }); expect((await press(t, f!.uid)).status).toBe(200); expect(existsSync(file)).toBe(false); expect(status(t)).toBe('');
  });
  it('Studio was stopped once more, in the middle of "Fix this for me"', async () => {
    rig = await makeRig(); const before = Buffer.from(rig.repo.read(TYPES)).toString('utf8'); const id = await ready(rig, nominal(40)); let dir = ''; step.at = (n) => { if (!dir && n === 'before git tag studio/B-0001-after') dir = photograph(rig!); }; await rig.post('/api/batches', { proposalIds: [id] }); step.at = null;
    const s = await startOn(dir); const [f] = await offered(s); let shot = ''; step.at = (n) => { if (!shot && n === 'before git update-ref -m') shot = photographOf(s); }; await press(s, f!.uid); step.at = null; expect(shot).not.toBe('');
    const file = own(join(shot, 'data'), 'HEAD'); const t = await startOn(shot); const [g] = await offered(t); expect((await t.post('/api/fixes/preview', { uid: g!.uid })).body.cleanup).toContain('.git/HEAD.lock'); expect((await press(t, g!.uid)).status).toBe(200); expect(existsSync(file)).toBe(false); expect(t.read(TYPES)).toBe(before); expect(status(t)).toBe('');
  });
  it('the restore after it: what the save before it left is still Studio\'s own', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); let made = false; let file = '';
    step.at = (n) => { if (n === 'after git tag studio/B-0002-after') made = true; if (made && !file && n === 'after git update-ref -d') file = own(rig!.repo.root, 'packed-refs'); }; expect((await save(rig, nominal(40))).status).toBe(201); step.at = null; expect(file).not.toBe('');
    expect((await rollBack(rig.post, 'studio/B-0002-before')).status).toBe(201); await later(); await rig.restart(); const [f, ...more] = await offered(rig); expect(more).toEqual([]); expect(f).toMatchObject({ saved: true }); expect((await press(rig, f!.uid)).status).toBe(200); expect(existsSync(file)).toBe(false);
  });
});

// F-480 (Codex X-7 of 27 Dec 2026; F-360): the names of a run's own two snapshots are the only ones that the next save or restore does not write under. Its lock file was forgotten there.
describe('Git died alone at a snapshot of its own, and he works on: one press is still enough', SLOW, () => {
  /** Git leaves `file` and refuses, as it does when it is killed there. */
  const dies = (at: string, tag: string) => { let file = ''; step.at = (n) => { if (n === `before git tag ${at}` && !file) file = own(rig!.repo.root, `refs/tags/${tag}`); }; return () => { step.at = null; expect(file).not.toBe(''); return file; }; };
  const only = async (s: Rig | Studio, id: string, tag: string) => { const all = await offered(s); expect(all).toHaveLength(1); expect(all[0]).toMatchObject({ id, putBack: true }); expect((await s.post('/api/fixes/preview', { uid: all[0]!.uid })).body.cleanup).toEqual([`.git/refs/tags/${tag}.lock`]); return all[0]!; };
  const FIRST = 'studio/B-0001-before';

  it.each([['before', 1], ['before', 3], ['after', 1]] as const)('the "%s" snapshot of a restore, and then %s saves', async (which, saves) => {
    rig = await makeRig(); const start = Buffer.from(rig.repo.read(TYPES)).toString('utf8'); expect((await save(rig, nominal(20))).status).toBe(201); const tag = `studio/R-0001-${which}`;
    const dead = dies(tag, tag); const failed = await rollBack(rig.post, FIRST); const file = dead(); expect(failed.status).toBe(500); expect(failed.body.error.message).toContain('it then offers "Fix this for me" for it');
    for (let i = 0; i < saves; i++) expect((await save(rig, nominal(40 + i))).status).toBe(201);
    // while Studio runs it cannot tell whether a program is using the file: a restore says what to do, and it is not forgotten by that either
    expect(await offered(rig)).toEqual([]); const again = await rollBack(rig.post, FIRST); expect(again.status).toBe(500); expect(again.body.error.message).toContain('it then offers "Fix this for me" for it');
    await later(); await rig.restart(); const f = await only(rig, 'R-0001', tag); const now = Buffer.from(rig.repo.read(TYPES)).toString('utf8');
    expect((await press(rig, f.uid)).body).toMatchObject({ putBack: true, restored: [], removed: [] }); expect(existsSync(file)).toBe(false); expect(Buffer.from(rig.repo.read(TYPES)).toString('utf8')).toBe(now); expect(await offered(rig)).toEqual([]);
    expect((await rollBack(rig.post, FIRST)).status).toBe(201); expect(Buffer.from(rig.repo.read(TYPES)).toString('utf8')).toBe(start); expect(status(rig.repo)).toBe('');
  });
  it('a restart right after the save, without another try: what the box says is true although the files were changed since', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const dead = dies('studio/R-0001-before', 'studio/R-0001-before'); await rollBack(rig.post, FIRST); dead(); expect((await save(rig, nominal(40))).status).toBe(201);
    await later(); await rig.restart(); const f = await only(rig, 'R-0001', 'studio/R-0001-before'); expect(f.plain).not.toContain('your files are as they were before it'); expect(f.plain).toBe('Restoring an earlier state (R-0001) failed, and everything of it was put back. What you saved or restored after that stays. But Git left a lock file behind. Until that is gone, Studio cannot save or restore anything.');
  });
  it('the first snapshot of a save, and then a restore: without the button no save would ever work again', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const id = await ready(rig, nominal(40)); const tag = 'studio/B-0002-before'; const dead = dies(tag, tag); expect((await rig.post('/api/batches', { proposalIds: [id] })).status).toBe(500); const file = dead();
    expect((await rollBack(rig.post, FIRST)).status).toBe(201); await later(); await rig.restart(); const f = await only(rig, 'B-0002', tag); expect(f.plain).toContain('Saving B-0002 failed, and everything of it was put back. What you saved or restored after that stays.');
    expect((await press(rig, f.uid)).status).toBe(200); expect(existsSync(file)).toBe(false); expect((await save(rig, nominal(41, 'Big'))).status).toBe(201); expect(status(rig.repo)).toBe('');
  });
  it('Studio is stopped dead in the save after it: both are put right, whichever is pressed first', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const before = Buffer.from(rig.repo.read(TYPES)).toString('utf8'); const dead = dies('studio/R-0001-before', 'studio/R-0001-before'); await rollBack(rig.post, FIRST); dead();
    const id = await ready(rig, nominal(40)); let dir = ''; step.at = (n) => { if (!dir && n === 'before git update-ref -m') dir = photograph(rig!); }; await rig.post('/api/batches', { proposalIds: [id] }); step.at = null; own(join(dir, 'data'), 'HEAD'); const two = photographOf({ root: join(dir, 'data') } as Studio);
    for (const [d, turn] of [[dir, false], [two, true]] as const) {
      const s = await startOn(d); const all = await offered(s); expect(all.map((f) => f.id).sort()).toEqual(['B-0002', 'R-0001']); if (turn) all.reverse();
      for (const f of all) expect((await press(s, f.uid)).status, f.id).toBe(200); expect(await offered(s)).toEqual([]); expect(s.read(TYPES)).toBe(before); expect((await rollBack(s.post, FIRST)).status).toBe(201); expect(status(s)).toBe('');
    }
  });
  it('what another program left under the name of that snapshot is still never Studio\'s own, with a save in between as well', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const file = theirs(rig.repo.root, 'refs/tags/studio/R-0001-before'); expect((await rollBack(rig.post, FIRST)).status).toBe(500); expect((await save(rig, nominal(40))).status).toBe(201);
    await later(); await rig.restart(); expect(await pressAll(rig)).toEqual([]); expect(existsSync(file)).toBe(true); const r = await rollBack(rig.post, FIRST); expect(r.status).toBe(500); expect(r.body.error.message).toContain(file); expect(r.body.error.message).toContain('Studio does not do that itself');
  });
  it('nor is one that comes later, under another name or under the same one after he took Studio\'s own away by hand', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const dead = dies('studio/R-0001-before', 'studio/R-0001-before'); await rollBack(rig.post, FIRST); const file = dead(); expect((await save(rig, nominal(40))).status).toBe(201); await later();
    const other = theirs(rig.repo.root, 'HEAD'); await later(); await rig.restart(); await only(rig, 'R-0001', 'studio/R-0001-before'); rmSync(file); await later(); theirs(rig.repo.root, 'refs/tags/studio/R-0001-before'); await later();
    await rig.restart(); expect(await pressAll(rig)).toEqual([]); expect([existsSync(file), existsSync(other)]).toEqual([true, true]);
  });
  it('the lock file cannot be looked at just while the next save begins, because another program holds it: it is not forgotten by that', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const tag = 'studio/R-0001-before'; const dead = dies(tag, tag); await rollBack(rig.post, FIRST); const file = dead(); const id = await ready(rig, nominal(40));
    for (const held of [`${tag}.lock`, '/index.lock']) {
      const next = held === '/index.lock' ? await ready(rig, nominal(41)) : id; let looked = 0; step.look = (p) => { if (p.endsWith(held)) { looked++; throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); } };
      const r = await rig.post('/api/batches', { proposalIds: [next] }); step.look = null; expect(r.status, JSON.stringify(r.body)).toBe(201); expect(looked).toBeGreaterThan(0);
    }
    await later(); await rig.restart(); const f = await only(rig, 'R-0001', tag); expect((await press(rig, f.uid)).status).toBe(200); expect(existsSync(file)).toBe(false); expect((await rollBack(rig.post, FIRST)).status).toBe(201);
  });
  it.each([['HEAD', 'before git update-ref -m'], ['index', 'before git update-index --add']] as const)('two boxes, the other one about %s.lock: the first press never blames another program for what the second one takes away, in either order', async (name, at) => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const dead = dies('studio/R-0001-before', 'studio/R-0001-before'); await rollBack(rig.post, FIRST); dead();
    const id = await ready(rig, nominal(40)); let dir = ''; let due = name === 'HEAD'; step.at = (n) => { if (n === 'after git tag studio/B-0002-after') due = true; if (due && !dir && n === at) dir = photograph(rig!); }; await rig.post('/api/batches', { proposalIds: [id] }); step.at = null; own(join(dir, 'data'), name); const two = photographOf({ root: join(dir, 'data') } as Studio);
    for (const [d, first] of [[dir, 'R-0001'], [two, 'B-0002']] as const) {
      const s = await startOn(d); const all = (await offered(s)).sort((a) => (a.id === first ? -1 : 1)); expect(all).toHaveLength(2);
      const one = await press(s, all[0]!.uid); expect(one.status, JSON.stringify(one.body)).toBe(200); expect(one.body).toMatchObject({ more: true }); expect(one.body.locked).toBeUndefined();
      const last = await press(s, all[1]!.uid); expect(last.status, JSON.stringify(last.body)).toBe(200); expect([last.body.more, last.body.locked]).toEqual([undefined, undefined]); expect((await save(s, nominal(61, 'Big'))).status).toBe(201); expect(status(s)).toBe('');
    }
  });
  it('two boxes and a lock file of another program: that one is still named', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const dead = dies('studio/R-0001-before', 'studio/R-0001-before'); await rollBack(rig.post, FIRST); dead(); const id = await ready(rig, nominal(40)); let dir = ''; step.at = (n) => { if (!dir && n === 'before git update-ref -m') dir = photograph(rig!); }; await rig.post('/api/batches', { proposalIds: [id] }); step.at = null;
    own(join(dir, 'data'), 'HEAD'); const s = await startOn(dir); const r = (await offered(s)).find((f) => f.id === 'R-0001')!; const file = theirs(s.root, 'packed-refs'); const x = await press(s, r.uid); expect(x.status, JSON.stringify(x.body)).toBe(200); expect(x.body).toMatchObject({ more: true, locked: [file] }); expect(existsSync(file)).toBe(true);
  });
  it('two boxes, and a newer lock file under a name of the other one: its button will not take that away, so it is named', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const dead = dies('studio/R-0001-before', 'studio/R-0001-before'); await rollBack(rig.post, FIRST); dead(); const id = await ready(rig, nominal(40)); let dir = ''; step.at = (n) => { if (!dir && n === 'before git update-ref -m') dir = photograph(rig!); }; await rig.post('/api/batches', { proposalIds: [id] }); step.at = null;
    const s = await startOn(dir); await later(); const r = (await offered(s)).find((f) => f.id === 'R-0001')!; let file = ''; step.at = (n) => { if (!file && n.startsWith('before git ')) file = own(s.root, 'HEAD'); }; const x = await press(s, r.uid); step.at = null; expect(file).not.toBe('');
    expect(x.status, JSON.stringify(x.body)).toBe(200); expect(x.body).toMatchObject({ more: true, locked: [file] });
  });
  it('the staging area of the save after it still waits, and Git cannot write it, without a lock file: then it is not said that Studio can work again', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const dead = dies('studio/R-0001-before', 'studio/R-0001-before'); await rollBack(rig.post, FIRST); dead();
    const cannot = (n: string) => { if (n === 'before git update-index --add') throw new Error('Git cannot write'); }; let due = false; step.at = (n) => { if (n === 'after git tag studio/B-0002-after') due = true; if (due) cannot(n); }; expect((await save(rig, nominal(40))).status).toBe(201); step.at = null; await later(); await rig.restart();
    const f = await only(rig, 'R-0001', 'studio/R-0001-before'); step.at = cannot; const x = await press(rig, f.uid); step.at = null; expect(x.status, JSON.stringify(x.body)).toBe(200); expect(x.body).toMatchObject({ putBack: true, waits: true }); expect((await save(rig, nominal(41))).status).toBe(201); expect(status(rig.repo)).toBe('');
  });
  it('the note that stays is one of a run that was put back, also when the database could not write that down before; one of a run that is complete does not stay', async () => {
    rig = await makeRig(); const was = await aNote(rig.repo.root); const next = { ...was, tags: { before: 'studio/R-0001-before', after: 'studio/R-0001-after' } }; const names = ['.git/HEAD.lock', '.git/refs/tags/studio/B-0001-after.lock'];
    expect(stillOwn(was, names, next)).toMatchObject({ uid: was.uid, putBack: true, locks: { only: [names[1]] } }); expect(stillOwn(was, null, next)!.locks!.only).toEqual(['.git/refs/tags/studio/B-0001-before.lock', names[1]]);
    expect(stillOwn(was, [names[0]!], next)).toBeNull(); expect(stillOwn(was, names, was)).toBeNull(); expect(stillOwn({ ...was, saved: true }, names, next)).toBeNull();
  });
  it('one that another program leaves while Export looks is not taken for that restore\'s', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const dead = dies('studio/R-0001-before', 'studio/R-0001-before'); await rollBack(rig.post, FIRST); dead(); expect((await save(rig, nominal(40))).status).toBe(201);
    let file = ''; step.at = (n) => { if (!file && n.startsWith('before git ')) file = theirs(rig!.repo.root, 'index'); }; await rig.get('/api/export'); step.at = null; expect(file).not.toBe('');
    await later(); await rig.restart(); await only(rig, 'R-0001', 'studio/R-0001-before'); expect(await pressAll(rig)).toEqual(['.git/refs/tags/studio/R-0001-before.lock']); expect(existsSync(file)).toBe(true);
  });
});
