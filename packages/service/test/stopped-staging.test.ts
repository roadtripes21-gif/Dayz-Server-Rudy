// F-334 (Codex X-2, 25 Dec 2026): a save or restore that is complete, and Studio stopped dead while Git's staging area was still being brought up to date. Git can leave a lock file then, and
// refuses everything after it. "Fix this for me" takes that file away and finishes. It never takes the finished save or restore back.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cpSync, existsSync, mkdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { makeRig, rollBack, TYPES, type Rig } from './api-helpers';
import { cleanUp, nominal, offered, photograph, press, ready, save, startOn, status, type Studio } from './stopping';
import { step } from './step-mocks';

vi.mock('node:child_process', async (original) => (await import('./step-mocks')).childProcessWithSteps(original));
const held = vi.hoisted(() => ({ path: '' }));
vi.mock('node:fs/promises', async (original) => {
  const real = await (await import('./step-mocks')).fsWithSteps(original);
  const rm = async (p: string, o: unknown) => { if (held.path && p === held.path) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); return real.rm(p, o); };
  return { ...real, rm, default: { ...real, rm } };
});

let rig: Rig | undefined;
afterEach(async () => { held.path = ''; await cleanUp(); await rig?.cleanup(); rig = undefined; });
const SLOW = { timeout: 300_000 };
const text = (r: Rig) => Buffer.from(r.repo.read(TYPES)).toString('utf8');
const PENDING = 'refs/studio/pending-staging';
const lockIn = (root: string, name: string) => { const f = join(root, '.git', `${name}.lock`); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, ''); return f; };
const again = (dir: string) => { const to = photograph(rig!); rmSync(to, { recursive: true, maxRetries: 10, retryDelay: 200 }); cpSync(dir, to, { recursive: true }); return to; };

/** A save (or a restore) that was complete, seen at two moments of what comes after it: just before Git's staging area is written, and just after it. */
async function complete(kind: 'save' | 'restore') {
  rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); let run: () => Promise<{ status: number }>;
  if (kind === 'save') { const id = await ready(rig, nominal(40)); run = () => rig!.post('/api/batches', { proposalIds: [id] }); } else run = () => rollBack(rig!.post, 'studio/B-0001-before');
  let due = false; const shots: Record<string, string> = {};
  step.at = (n) => { if (n.startsWith('after git tag ') && n.endsWith('-after')) due = true; if (due && ['before git update-index --add', 'after git update-index --add'].includes(n)) shots[n] = photograph(rig!); };
  try { expect((await run()).status).toBe(201); } finally { step.at = null; }
  const of = (name: string) => again(shots[name]!);
  return { id: kind === 'save' ? 'B-0002' : 'R-0001', after: text(rig), before: () => of('before git update-index --add'), written: () => of('after git update-index --add') };
}
/** The run is there, whole: its file, its commit and its two snapshots. */
function stands(s: Studio, id: string, after: string, head: string) {
  expect(s.read(TYPES)).toBe(after); expect(s.git('rev-parse', 'HEAD').trim()).toBe(head); expect(s.git('rev-parse', `studio/${id}-after`).trim()).toBe(head);
  expect(s.git('rev-parse', `studio/${id}-before`).trim()).toBe(s.git('rev-parse', 'HEAD~1').trim());
}

describe('stopped dead after a save or restore was complete, and Git left a lock file', SLOW, () => {
  it.each(['save', 'restore'] as const)('of a %s: it stays, one press takes only the lock file away, and saving and restoring work again', async (kind) => {
    const c = await complete(kind);
    for (const [dir, name] of [[c.before(), 'index'], [c.written(), 'index'], [c.before(), 'packed-refs'], [c.written(), PENDING]] as const) {
      const where = `${name}.lock`; const file = lockIn(join(dir, 'data'), name);
      const s = await startOn(dir); const head = s.git('rev-parse', 'HEAD').trim(); const [f, ...more] = await offered(s);
      expect(f, where).toMatchObject({ id: c.id, saved: true, plain: expect.stringContaining('nothing of it has to be put back') }); expect(more).toEqual([]);
      // it is saved, so History lists it, and nothing is saved on top of it until Git is free
      const h = (await s.get('/api/history')).body; expect(h.unavailable, where).toBeUndefined(); expect([...h.batches.map((b: any) => b.batch), ...h.rollbacks.map((r: any) => r.id)], where).toContain(c.id);
      const refused = await s.post('/api/rollbacks/preview', { target: 'studio/B-0001-before' }); expect(refused.body.error, where).toMatchObject({ code: 'unfinished-run', fixId: f!.uid });
      const pv = await s.post('/api/fixes/preview', { uid: f!.uid }); expect(pv.body, where).toMatchObject({ saved: true, restore: [], remove: [], takesBackCommit: null, conflicts: [], willLeave: [], cleanup: [`.git/${name}.lock`] });
      expect(existsSync(file), where).toBe(true); // looking changes nothing
      const r = await s.post('/api/fixes', { uid: f!.uid, token: pv.body.token }); expect(r.status, `${where}: ${JSON.stringify(r.body)}`).toBe(200);
      expect(r.body, where).toMatchObject({ saved: true, restored: [], removed: [], commitTakenBack: false, leftovers: [] });
      expect(existsSync(file), where).toBe(false); stands(s, c.id, c.after, head); expect(status(s), where).toBe(''); expect(await offered(s), where).toEqual([]);
      const next = await save(s, nominal(77, 'Big')); expect(next.status, `${where}: ${JSON.stringify(next.body)}`).toBe(201);
      if (name === 'index') { const back = await rollBack(s.post, `studio/${next.body.batch}-before`); expect(back.status, `${where}: ${JSON.stringify(back.body)}`).toBe(201); expect(s.read(TYPES), where).toBe(c.after); }
      expect(status(s), where).toBe(''); await s.stop();
    }
  });
  it('the file of that save was changed since by hand: it is not touched, and neither is the save', async () => {
    const c = await complete('save'); const dir = c.before(); lockIn(join(dir, 'data'), 'index'); const mine = c.after.replace('</types>', '<!-- mine --></types>'); writeFileSync(join(dir, 'data', TYPES), mine);
    const s = await startOn(dir); const head = s.git('rev-parse', 'HEAD').trim(); const [f] = await offered(s); expect((await press(s, f!.uid)).body).toMatchObject({ saved: true, commitTakenBack: false });
    stands(s, c.id, mine, head); expect(status(s)).toBe(`M ${TYPES}`);
  });
  it('also when it was put back by hand to what it was before the save', async () => {
    const c = await complete('save'); const dir = c.written(); lockIn(join(dir, 'data'), 'index'); let s = await startOn(dir); const old = s.git('show', `HEAD~1:${TYPES}`); await s.stop(); writeFileSync(join(dir, 'data', TYPES), old);
    s = await startOn(dir); const head = s.git('rev-parse', 'HEAD').trim(); const [f] = await offered(s); expect(f).toMatchObject({ saved: true }); expect((await press(s, f!.uid)).body).toMatchObject({ saved: true, commitTakenBack: false }); stands(s, c.id, old, head);
  });
  it('the lock file cannot be deleted: Studio says which one, the save stays, and the button works afterwards', async () => {
    const c = await complete('save'); const dir = c.before(); held.path = lockIn(join(dir, 'data'), 'index'); const s = await startOn(dir); const head = s.git('rev-parse', 'HEAD').trim();
    const [f] = await offered(s); const r = await press(s, f!.uid); expect(r.status).toBe(409); expect(r.body.error.message).toContain('B-0002 is saved, but Studio could not finish it in Git yet, because it could not delete .git/index.lock'); stands(s, c.id, c.after, head);
    held.path = ''; const [g] = await offered(s); expect(g).toMatchObject({ uid: f!.uid, saved: true }); expect((await press(s, g!.uid)).status).toBe(200); stands(s, c.id, c.after, head); expect(status(s)).toBe('');
  });
  it('the lock file was replaced after the owner looked: Studio does nothing', async () => {
    const c = await complete('save'); const dir = c.before(); const file = lockIn(join(dir, 'data'), 'index'); const s = await startOn(dir);
    const [f] = await offered(s); const pv = await s.post('/api/fixes/preview', { uid: f!.uid }); const { atime, mtime } = statSync(file); rmSync(file); writeFileSync(file, 'of another program'); utimesSync(file, atime, mtime);
    const r = await s.post('/api/fixes', { uid: f!.uid, token: pv.body.token }); expect(r.status, JSON.stringify(r.body)).toBe(409); expect(r.body.error.code).toBe('fix-stale'); expect(existsSync(file)).toBe(true);
    expect(r.body.error.message).toContain('so Studio did nothing. A lock file of Git is in the way'); expect(r.body.error.message).toContain(file); // nothing is listed any more, so he is told which file it is and what to do
  });
  it('without a lock file nothing is offered: the next save finishes it by itself', async () => {
    const c = await complete('save'); const s = await startOn(c.before()); expect(await offered(s)).toEqual([]);
    expect((await save(s, nominal(50))).status).toBe(201); expect(status(s)).toBe(''); expect(await offered(s)).toEqual([]);
  });
  it.each(['save', 'restore'] as const)('and Export, opened first, does not say that the file of that %s was changed outside Studio (F-342)', async (kind) => {
    const c = await complete(kind); const s = await startOn(c.before()); expect(status(s)).not.toBe('');
    const x = await s.get('/api/export'); expect(x.status, JSON.stringify(x.body)).toBe(200); expect(x.body.checks.find((k: any) => k.id === 'outside')).toMatchObject({ level: 'ok', items: [] }); expect(x.body.blocked).toBe(false); expect(status(s)).toBe('');
  });
  it('a file that really was changed outside Studio is still named then (F-342)', async () => {
    const c = await complete('save'); const dir = c.before(); writeFileSync(join(dir, 'data', TYPES), c.after.replace('</types>', '<!-- mine --></types>'));
    const x = await (await startOn(dir)).get('/api/export'); expect(x.body.checks.find((k: any) => k.id === 'outside')).toMatchObject({ level: 'fix', items: [{ path: TYPES }] }); expect(x.body.blocked).toBe(true);
  });
});

describe('a lock file while Studio runs on', SLOW, () => {
  it('one that a program holds now is never touched: Studio says what is in the way, and works again once it is gone', async () => {
    const c = await complete('save'); const s = await startOn(c.before()); await new Promise((r) => setTimeout(r, 30)); const file = lockIn(s.root, 'index');
    expect(await offered(s)).toEqual([]); const id = await ready(s, nominal(50)); const r = await s.post('/api/batches', { proposalIds: [id] }); expect(r.status).toBe(409); expect(r.body.error.message).toContain(file); expect(r.body.error.message).toContain('close Studio, delete only that lock file, and start Studio again'); // F-349: it came while Studio's Git was not at work, so it is not Studio's, and no button is promised for it
    const x = await s.get('/api/export'); expect(x.status).toBe(500); expect(x.body.error.message).toContain('Studio could not work out what there is to copy'); expect(x.body.error.message).toContain(file);
    expect(existsSync(file)).toBe(true); expect(await offered(s)).toEqual([]); rmSync(file); expect((await s.get('/api/export')).body.blocked).toBe(false); expect((await s.post('/api/batches', { proposalIds: [id] })).status).toBe(201); expect(status(s)).toBe('');
  });
  it.each(['save', 'restore'] as const)('Git died alone at the end of a %s: it is saved, the next save says the way out, and after a new start one press is enough', async (kind) => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); let done = false;
    step.at = (n) => { if (n.startsWith('after git tag ') && n.endsWith('-after')) done = true; if (done && n === 'before git update-index --add') { done = false; lockIn(rig!.repo.root, 'index'); } };
    const r = kind === 'save' ? await save(rig, nominal(40)) : await rollBack(rig.post, 'studio/B-0001-before'); step.at = null; expect(r.status, JSON.stringify(r.body)).toBe(201); expect(r.body.stagingNote).toContain('Studio saved the change');
    const after = text(rig); const head = rig.repo.git('rev-parse', 'HEAD').trim(); expect(await offered(rig)).toEqual([]);
    const id = await ready(rig, nominal(60)); const no = await rig.post('/api/batches', { proposalIds: [id] }); expect(no.status).toBe(409); expect(no.body.error.message).toContain('.git/index.lock');
    const s = await startOn(photograph(rig)); const [f] = await offered(s); expect(f).toMatchObject({ saved: true }); expect((await press(s, f!.uid)).status).toBe(200);
    stands(s, kind === 'save' ? 'B-0002' : 'R-0001', after, head); expect(status(s)).toBe(''); expect((await s.post('/api/batches', { proposalIds: [id] })).status).toBe(201);
  });
  it('a save fails because of it and is put back: the note is kept, so that after a new start one press takes the lock file away', async () => {
    rig = await makeRig(); const before = text(rig); step.at = (n) => { if (n.startsWith('before git update-ref') && !n.includes('-d')) lockIn(rig!.repo.root, 'HEAD'); };
    const id = await ready(rig, nominal(40)); const r = await rig.post('/api/batches', { proposalIds: [id] }); step.at = null; expect(r.status, JSON.stringify(r.body)).toBe(500); expect(text(rig)).toBe(before); expect(await offered(rig)).toEqual([]);
    const s = await startOn(photograph(rig)); const [f] = await offered(s); expect(f, JSON.stringify(r.body)).toMatchObject({ id: 'B-0001', plain: expect.stringContaining('your files are as they were before it') });
    expect((await press(s, f!.uid)).status).toBe(200); expect(s.read(TYPES)).toBe(before); expect(status(s)).toBe(''); expect((await s.post('/api/batches', { proposalIds: [id] })).status).toBe(201);
  });
  it('a lock file that only the save after it stumbles over: that one is not lost sight of either', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); let done = false; // Git died at its very last step: the next save still works, the one after it does not
    step.at = (n) => { if (n.startsWith('after git tag ') && n.endsWith('-after')) done = true; if (done && n === 'after git update-ref -d') { done = false; lockIn(rig!.repo.root, 'packed-refs'); } };
    expect((await save(rig, nominal(40))).status).toBe(201); step.at = null; await new Promise((r) => setTimeout(r, 2100)); expect((await save(rig, nominal(50, 'Big'))).status).toBe(201);
    const third = await rig.post('/api/batches', { proposalIds: [await ready(rig, nominal(55, 'Same'))] }); expect(third.status).toBe(409); expect(third.body.error.message).toContain('.git/packed-refs.lock');
    const s = await startOn(photograph(rig)); const after = s.read(TYPES); const [f] = await offered(s); expect(f).toMatchObject({ saved: true }); expect((await press(s, f!.uid)).status).toBe(200); expect(s.read(TYPES)).toBe(after);
    for (const n of [60, 61]) { const r = await save(s, nominal(n)); expect(r.status, JSON.stringify(r.body)).toBe(201); } expect(status(s)).toBe('');
  });
});
