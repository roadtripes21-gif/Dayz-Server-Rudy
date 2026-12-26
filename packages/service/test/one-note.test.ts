// F-343 to F-347 (found by the fresh reviews of the fixes for Codex's findings of 25 Dec 2026): what comes between a save or restore that is not quite over and the next thing the owner does.
// SYNTHETIC files, real HTTP service. "Stopped" is played as in stopping.ts.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cpSync, existsSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { makeRig, rollBack, zoneJson, TYPES, ZONE, type Rig } from './api-helpers';
import { cleanUp, nominal, offered, photograph, press, ready, save, startOn, status, type Studio } from './stopping';
import { Store } from '../src/api/store';
import { step } from './step-mocks';

vi.mock('node:child_process', async (original) => (await import('./step-mocks')).childProcessWithSteps(original));
vi.mock('node:fs/promises', async (original) => (await import('./step-mocks')).fsWithSteps(original));
/** Set by a test: the next list for Export goes wrong in a way nobody thought of. */
const unforeseen = vi.hoisted(() => ({ list: false }));
vi.mock('../src/api/export', async (original) => { const real = await original<typeof import('../src/api/export')>(); return { ...real, exportState: async (o: Parameters<typeof real.exportState>[0]) => { if (unforeseen.list) { unforeseen.list = false; throw new Error('unexpected'); } return real.exportState(o); } }; });

let rig: Rig | undefined;
afterEach(async () => { vi.restoreAllMocks(); await cleanUp(); await rig?.cleanup(); rig = undefined; });
const SLOW = { timeout: 300_000 };
const lockIn = (root: string, name: string) => { const f = join(root, '.git', `${name}.lock`); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, ''); return f; };
const head = (s: Pick<Studio, 'git'>) => s.git('rev-parse', 'HEAD').trim();
const listed = async (s: Pick<Studio, 'get'>) => { const h = (await s.get('/api/history')).body; return [...h.batches.map((b: any) => b.batch), ...h.rollbacks.map((r: any) => r.id)]; };
/** The disk at the first step that `when` picks while `what` runs. */
async function stopped(of: Rig | Studio, when: (step: string) => boolean, what: () => Promise<unknown>): Promise<string> {
  const copy = () => { const to = photograph(rig!); if ('repo' in of) return to; rmSync(to, { recursive: true, maxRetries: 10, retryDelay: 200 }); cpSync(dirname(of.root), to, { recursive: true }); return to; };
  let dir = ''; step.at = (n) => { if (!dir && when(n)) dir = copy(); }; try { await what(); } finally { step.at = null; } expect(dir).not.toBe(''); return dir;
}
/** B-0002 is complete, and Studio was stopped: right after its last snapshot, or a moment later, before Git's staging area is written. */
async function b2Complete(moment: 'at its last snapshot' | 'after it' = 'after it') {
  rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); let made = false;
  const dir = await stopped(rig, (n) => { if (n === 'after git tag studio/B-0002-after') made = true; return made && (moment === 'at its last snapshot' || n === 'before git update-index --add'); }, () => save(rig!, nominal(40)));
  return startOn(dir);
}

describe('a save on top of one that was complete but not over: there is never more than one note (F-343)', SLOW, () => {
  it.each(['at its last snapshot', 'after it'] as const)('stopped %s, and then in a save that sets the old number again: the finished save is not taken back', async (moment) => {
    let s = await b2Complete(moment); const b2 = head(s); const after = s.read(TYPES); expect(await offered(s)).toEqual([]);
    const id = await ready(s, nominal(20)); const dir = await stopped(s, (n) => n === 'before git update-ref -m', () => s.post('/api/batches', { proposalIds: [id] })); await s.stop(); s = await startOn(dir);
    const all = await offered(s); expect(all.map((f) => f.id)).toEqual(['B-0003']); expect(await listed(s)).toEqual(['B-0001', 'B-0002']); expect((await press(s, all[0]!.uid)).body).toMatchObject({ commitTakenBack: false });
    expect(head(s)).toBe(b2); expect(s.read(TYPES)).toBe(after); expect(status(s)).toBe(''); expect(await offered(s)).toEqual([]); expect(await listed(s)).toEqual(['B-0001', 'B-0002']);
    expect((await save(s, nominal(60))).status).toBe(201); expect((await rollBack(s.post, 'studio/B-0001-before')).status).toBe(201);
  });
  it.each(['at its last snapshot', 'after it'] as const)('stopped %s, and the owner puts the old number back by hand: that does not make the finished save an unfinished one', async (moment) => {
    let s = await b2Complete(moment); const b2 = head(s); expect(await offered(s)).toEqual([]); const old = s.git('show', `HEAD~1:${TYPES}`); writeFileSync(join(s.root, TYPES), old);
    expect(await offered(s)).toEqual([]); await s.stop(); s = await startOn(dirname(s.root)); expect(await offered(s)).toEqual([]); expect(await listed(s)).toEqual(['B-0001', 'B-0002']); expect(head(s)).toBe(b2); expect(s.read(TYPES)).toBe(old);
  });
  it('stopped again in the next save, with Git\'s lock files left: one box, for that save, and History does not list it', async () => {
    let s = await b2Complete(); const b2 = head(s); const after = s.read(TYPES); const id = await ready(s, nominal(60));
    const dir = await stopped(s, (n) => n === 'before git update-ref -m', () => s.post('/api/batches', { proposalIds: [id] })); const files = ['HEAD', 'refs/heads/main', 'packed-refs'].map((n) => lockIn(join(dir, 'data'), n)); await s.stop();
    s = await startOn(dir); const all = await offered(s); expect(all.map((f) => f.id)).toEqual(['B-0003']); expect(await listed(s)).toEqual(['B-0001', 'B-0002']);
    expect((await press(s, all[0]!.uid)).status).toBe(200); expect(files.filter((f) => existsSync(f))).toEqual([]); expect(head(s)).toBe(b2); expect(s.read(TYPES)).toBe(after); expect(status(s)).toBe('');
    expect(await offered(s)).toEqual([]); expect((await save(s, nominal(61, 'Big'))).status).toBe(201); expect(status(s)).toBe('');
  });
  it('three tries that stumble over one lock file leave one box, and one press is enough', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const before = rig.repo.read(TYPES); const id = await ready(rig, nominal(40)); let file = '';
    step.at = (n) => { if (!file && n === 'before git update-ref -m') file = lockIn(rig!.repo.root, 'HEAD'); };
    for (let i = 0; i < 3; i++) { const r = await rig.post('/api/batches', { proposalIds: [id] }); expect(r.status, JSON.stringify(r.body)).toBe(500); expect(r.body.error.message).toContain('.git/HEAD.lock'); } step.at = null;
    const s = await startOn(photograph(rig)); const all = await offered(s); expect(all).toHaveLength(1); expect(all[0]).toMatchObject({ id: 'B-0002', putBack: true });
    expect((await press(s, all[0]!.uid)).body).toMatchObject({ putBack: true, restored: [], removed: [], commitTakenBack: false }); expect(await offered(s)).toEqual([]); expect(s.read(TYPES)).toBe(Buffer.from(before).toString('utf8'));
    expect((await s.post('/api/batches', { proposalIds: [id] })).status).toBe(201);
  });
  it('the database cannot write down that the save is complete, and Studio is stopped: Git says it too', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const real = Store.prototype.saveFailure; let made = false;
    vi.spyOn(Store.prototype, 'saveFailure').mockImplementation(function (this: Store, r) { if (r.saved) throw new Error('database is locked'); return real.call(this, r); });
    const dir = await stopped(rig, (n) => { if (n === 'after git tag studio/B-0002-after') made = true; return made && n === 'before git update-index --add'; }, () => save(rig!, nominal(40))); vi.restoreAllMocks();
    lockIn(join(dir, 'data'), 'index'); const s = await startOn(dir); const [f] = await offered(s); expect(f).toMatchObject({ id: 'B-0002', saved: true }); expect((await press(s, f!.uid)).body).toMatchObject({ saved: true, commitTakenBack: false }); expect(status(s)).toBe('');
  });
  it('the same when the database fails only at that moment, nobody looks before the stop, and he puts the old number back by hand: the finished save stays', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const before = rig.repo.read(TYPES); const id = await ready(rig, nominal(40)); const real = Store.prototype.saveFailure; let fails = 1; let made = false; let file = '';
    vi.spyOn(Store.prototype, 'saveFailure').mockImplementation(function (this: Store, r) { if (r.saved && fails-- > 0) throw new Error('database is locked'); return real.call(this, r); });
    step.at = (n) => { if (n === 'after git tag studio/B-0002-after') made = true; if (made && !file && n === 'before git update-index --add') file = lockIn(rig!.repo.root, 'index'); }; expect((await rig.post('/api/batches', { proposalIds: [id] })).status).toBe(201); step.at = null; vi.restoreAllMocks(); expect(fails).toBeLessThan(1);
    const dir = photograph(rig); writeFileSync(join(dir, 'data', TYPES), before); const s = await startOn(dir); const b2 = head(s); const [f] = await offered(s); expect(f).toMatchObject({ id: 'B-0002', saved: true }); expect((await press(s, f!.uid)).body).toMatchObject({ commitTakenBack: false }); expect(head(s)).toBe(b2); expect(await listed(s)).toContain('B-0002');
  });
  it('a finished save that the owner took back in Git himself is not called saved', async () => {
    let s = await b2Complete(); lockIn(s.root, 'index'); s.git('update-ref', 'HEAD', 'HEAD~1'); await s.stop(); s = await startOn(dirname(s.root)); expect(await offered(s)).toEqual([]); expect(await listed(s)).toContain('B-0001');
    const r = await s.post('/api/batches', { proposalIds: [await ready(s, nominal(60, 'Big'))] }); expect(r.status).toBe(409); // his own staged work or the lock file: said, never "B-0002 is saved"
    expect(r.body.error.message).not.toContain('B-0002');
  });
});

describe('a save or restore that failed and was put back, with a lock file left (F-344)', SLOW, () => {
  it.each(['save', 'restore'] as const)('a %s: a file that the owner changes after that is his, and does not keep the button from working', async (kind) => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const id = await ready(rig, nominal(40)); const was = Buffer.from(rig.repo.read(TYPES)).toString('utf8');
    step.at = (n) => { if (n === 'before git update-ref -m') lockIn(rig!.repo.root, 'HEAD'); };
    const r = kind === 'save' ? await rig.post('/api/batches', { proposalIds: [id] }) : await rollBack(rig.post, 'studio/B-0001-before'); step.at = null; expect(r.status, JSON.stringify(r.body)).toBe(500); expect(Buffer.from(rig.repo.read(TYPES)).toString('utf8')).toBe(was);
    const dir = photograph(rig); const mine = was.replace('</types>', '<!-- mine --></types>'); writeFileSync(join(dir, 'data', TYPES), mine); const s = await startOn(dir); const h = head(s);
    const [f] = await offered(s); expect(f).toMatchObject({ putBack: true, plain: expect.stringContaining('your files are as they were before it') }); const pv = (await s.post('/api/fixes/preview', { uid: f!.uid })).body; expect(pv).toMatchObject({ putBack: true, restore: [], remove: [], conflicts: [], cleanup: ['.git/HEAD.lock'] });
    expect((await press(s, f!.uid)).status).toBe(200); expect(s.read(TYPES)).toBe(mine); expect(head(s)).toBe(h); expect(existsSync(join(s.root, '.git', 'HEAD.lock'))).toBe(false); expect(await offered(s)).toEqual([]);
    writeFileSync(join(s.root, TYPES), was); expect((await s.post('/api/batches', { proposalIds: [id] })).status).toBe(201); expect(status(s)).toBe('');
  });
});

it('a save that failed and was put back, and the owner then types that very change into the file himself: it is his, and nothing is offered or refused once the lock file is gone (F-344)', SLOW, async () => {
  rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const id = await ready(rig, nominal(40)); const was = Buffer.from(rig.repo.read(TYPES)).toString('utf8'); let theirs = ''; let file = '';
  step.at = (n) => { if (n === 'before git update-ref -m') { theirs = Buffer.from(rig!.repo.read(TYPES)).toString('utf8'); file = lockIn(rig!.repo.root, 'HEAD'); } }; expect((await rig.post('/api/batches', { proposalIds: [id] })).status).toBe(500); step.at = null; expect(theirs).not.toBe(was);
  writeFileSync(join(rig.repo.root, TYPES), theirs); expect(await offered(rig)).toEqual([]); rmSync(file); expect(await offered(rig)).toEqual([]); expect(Buffer.from(rig.repo.read(TYPES)).toString('utf8')).toBe(theirs); expect((await rig.get('/api/export')).status).toBe(200);
});

describe('a lock file that was there before the save (F-345)', SLOW, () => {
  const old = (file: string) => { const t = new Date(Date.now() - 3600_000); utimesSync(file, t, t); return file; };
  const names = (r: { status: number; body: any }, file: string, code: number) => { expect(r.status, JSON.stringify(r.body)).toBe(code); expect(r.body.error.message).toContain(file); expect(r.body.error.message).toContain('close Studio, delete only that lock file, and start Studio again'); expect(r.body.error.message).not.toContain('ask for help'); };
  it('it is named by whatever it stops, also after a new start, Studio leaves it alone, and doing what is said helps', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const file = old(lockIn(rig.repo.root, 'index')); expect((await save(rig, nominal(40))).body.stagingNote).toContain('Studio saved the change'); const id = await ready(rig, nominal(60));
    for (const again of [false, true]) {
      if (again) { await rig.restart(); expect(await offered(rig)).toEqual([]); }
      names(await rig.post('/api/batches', { proposalIds: [id] }), file, 409); names(await rig.get('/api/export'), file, 500);
      const pv = await rig.post('/api/rollbacks/preview', { target: 'studio/B-0002-before' }); expect(pv.status).toBe(200); expect(pv.body.blocked).toContain(file); names(await rig.post('/api/rollbacks', { target: 'studio/B-0002-before', token: pv.body.token }), file, 409);
    }
    expect(existsSync(file)).toBe(true); await rig.svc.close(); rmSync(file); await rig.restart(); expect((await rig.post('/api/batches', { proposalIds: [id] })).status).toBe(201); expect(status(rig.repo)).toBe('');
  });
  it('one on the name of a snapshot, left by a save that failed, and then a restore went well: the next save has that name again, and says what is in the way', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const id = await ready(rig, nominal(40)); let file = '';
    step.at = (n) => { if (!file && n === 'before git tag studio/B-0002-before') file = lockIn(rig!.repo.root, 'refs/tags/studio/B-0002-before'); }; expect((await rig.post('/api/batches', { proposalIds: [id] })).status).toBe(500); step.at = null; expect(file).not.toBe('');
    expect((await rollBack(rig.post, 'studio/B-0001-before')).status).toBe(201); old(file); await rig.restart(); expect(await offered(rig)).toEqual([]); const next = await ready(rig, nominal(50)); names(await rig.post('/api/batches', { proposalIds: [next] }), file, 500);
    rmSync(file); expect((await rig.post('/api/batches', { proposalIds: [next] })).body.batch).toBe('B-0002');
  });
  it('"Fix this for me" takes away what Studio\'s own Git left, leaves that one, and names it', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const file = old(lockIn(rig.repo.root, 'index')); step.at = (n) => { if (n === 'before git update-ref -m') lockIn(rig!.repo.root, 'HEAD'); }; expect((await save(rig, nominal(40))).status).toBe(500); step.at = null;
    await rig.restart(); const [f] = await offered(rig); expect((await press(rig, f!.uid)).body).toMatchObject({ putBack: true, locked: [file] }); expect(existsSync(file)).toBe(true); expect(existsSync(join(rig.repo.root, '.git', 'HEAD.lock'))).toBe(false);
  });
  it('and when that one keeps the button from finishing, it is named too', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const file = old(lockIn(rig.repo.root, 'packed-refs')); const id = await ready(rig, nominal(40)); const was = rig.repo.read(TYPES); let dir = ''; step.at = (n) => { if (!dir && n === 'before git update-ref -m') dir = photograph(rig!); }; await rig.post('/api/batches', { proposalIds: [id] }); step.at = null;
    const theirs = join(dir, 'data', '.git', 'packed-refs.lock'); expect(existsSync(file)).toBe(true); old(theirs); const s = await startOn(dir); const [f] = await offered(s); const r = await press(s, f!.uid); expect(r.status, JSON.stringify(r.body)).toBeGreaterThanOrEqual(400); expect(r.body.error.message).toContain(theirs); expect(s.read(TYPES)).toBe(Buffer.from(was).toString('utf8'));
  });
  it('the same when the save was finished: it stays saved, and that lock file is named', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); let made = false; const dir = await stopped(rig, (n) => { if (n === 'after git tag studio/B-0002-after') made = true; return made && n === 'before git update-index --add'; }, () => save(rig!, nominal(40)));
    const theirs = old(lockIn(join(dir, 'data'), 'index')); lockIn(join(dir, 'data'), 'HEAD'); const s = await startOn(dir); const b2 = head(s); const [f] = await offered(s); expect(f).toMatchObject({ saved: true }); const r = await press(s, f!.uid);
    expect(r.status, JSON.stringify(r.body)).toBe(409); expect(r.body.error.message).toContain(theirs); expect(existsSync(theirs)).toBe(true); expect(head(s)).toBe(b2); rmSync(theirs); expect((await save(s, nominal(60))).status).toBe(201); expect(status(s)).toBe('');
  });
  it('the same for the lock file of the branch', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const file = old(lockIn(rig.repo.root, 'HEAD')); const id = await ready(rig, nominal(40)); const r = await rig.post('/api/batches', { proposalIds: [id] });
    names(r, file, 500); expect(r.body.error.message).toContain('Nothing was written or changed.'); rmSync(file); expect((await rig.post('/api/batches', { proposalIds: [id] })).status).toBe(201);
  });
});

describe('Git\'s staging area is not up to date after a good save, and a lock file is in the way', SLOW, () => {
  /** B-0002 is saved, with a lock file that came during it. */
  async function waiting() {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const s = (await rig.get('/api/export')).body; expect((await rig.post('/api/export', { token: s.token })).body.latest).toMatchObject({ id: 'E-0001', current: true });
    let made = false; let file = ''; step.at = (n) => { if (n === 'after git tag studio/B-0002-after') made = true; if (made && !file && n === 'before git update-index --add') file = lockIn(rig!.repo.root, 'index'); };
    const r = await save(rig, nominal(40)); step.at = null; expect(r.status).toBe(201); expect(r.body.stagingNote).toContain('Do not commit it yourself'); return file;
  }
  it('looking at a restore says that, and not that he should commit it (F-346)', async () => {
    const file = await waiting(); const look = async () => (await rig!.post('/api/rollbacks/preview', { target: 'studio/B-0001-before' })).body.blocked;
    const said = await look(); expect(said).toContain('has not finished updating Git\'s staging area'); expect(said).toContain('.git/index.lock'); expect(said).not.toMatch(/commit or unstage/i); rmSync(file); expect(await look()).toBeNull();
  });
  it('"I\'ve copied them" is written down, and that is what is said when the new list cannot be made (F-347)', async () => {
    const file = await waiting(); const r = await rig!.post('/api/export/copied', { id: 'E-0001' }); expect(r.status, JSON.stringify(r.body)).toBe(500);
    expect(r.body.error.message).toMatch(/^E-0001 is marked as copied\. But there is no new list yet: /); expect(r.body.error.message).toContain('.git/index.lock'); expect(r.body.error.message).not.toContain('Nothing was changed');
    rmSync(file); const s = (await rig!.get('/api/export')).body; expect(s.since).toMatchObject({ kind: 'copied' }); expect(s.latest).toBeNull();
  });
  it.each(['made', 'copied'] as const)('and when another program holds a server file just then: the folder was %s, and that is said (F-347)', async (what) => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const s = (await rig.get('/api/export')).body; if (what === 'copied') expect((await rig.post('/api/export', { token: s.token })).status).toBe(201); let due = false;
    step.at = (n) => { if (what === 'made' ? n.startsWith('after rename') && n.endsWith('/E-0001') : n.startsWith('after git update-ref')) due = true; }; step.read = (p) => { if (due && p.includes('/server-copy/')) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); };
    const r = what === 'made' ? await rig.post('/api/export', { token: s.token }) : await rig.post('/api/export/copied', { id: 'E-0001' }); step.at = null; step.read = null; expect(r.status, JSON.stringify(r.body)).toBeGreaterThanOrEqual(400);
    expect(r.body.error.message).toMatch(what === 'made' ? /^The folder E-0001 was made\. But there is no new list yet: / : /^E-0001 is marked as copied\. But there is no new list yet: /); const now = (await rig.get('/api/export')).body; if (what === 'made') expect(now.latest).toMatchObject({ id: 'E-0001' }); else expect(now.since.kind).toBe('copied');
  });
  it('and when something else goes wrong, or the database gives no answer either (F-347)', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const s = (await rig.get('/api/export')).body; let due = false; vi.spyOn(console, 'error').mockImplementation(() => {});
    unforeseen.list = true; const r = await rig.post('/api/export', { token: s.token }); expect(r.status, JSON.stringify(r.body)).toBe(500); expect(r.body.error.message).toBe('The folder E-0001 was made. But there is no new list yet: something went wrong inside Studio. Press "Check again".'); expect((await rig.get('/api/export')).body.latest).toMatchObject({ id: 'E-0001' });
    const real = Store.prototype.listFailures; vi.spyOn(Store.prototype, 'listFailures').mockImplementation(function (this: Store) { if (due) throw new Error('disk I/O error'); return real.call(this); });
    step.at = (n) => { if (due && n.startsWith('before git')) throw new Error('Git died'); if (n.startsWith('after git update-ref')) due = true; }; const c = await rig.post('/api/export/copied', { id: 'E-0001' }); step.at = null; expect(c.status, JSON.stringify(c.body)).toBe(500); expect(c.body.error.message).toMatch(/^E-0001 is marked as copied\. But there is no new list yet: /);
  });
  it('the same for a folder that was made (F-347)', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const s = (await rig.get('/api/export')).body; let made = false;
    step.at = (n) => { if (n.startsWith('after rename') && n.endsWith('/E-0001')) made = true; if (made && n.startsWith('before git')) throw new Error('Git died'); }; const r = await rig.post('/api/export', { token: s.token }); step.at = null;
    expect(r.status, JSON.stringify(r.body)).toBe(500); expect(r.body.error.message).toMatch(/^The folder E-0001 was made\. But there is no new list yet: /); expect(r.body.error.message).not.toContain('Nothing was changed'); expect((await rig.get('/api/export')).body.latest).toMatchObject({ id: 'E-0001', current: true });
  });
  it('Studio was stopped in the middle of a save after the folder was copied: that is put right first, and then it can be marked', async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201); const s0 = (await rig.get('/api/export')).body; await rig.post('/api/export', { token: s0.token }); const id = await ready(rig, { kind: 'zone-delete', path: ZONE });
    const s = await startOn(await stopped(rig, (n) => n === 'before git update-ref -m', () => rig!.post('/api/batches', { proposalIds: [id] }))); const no = await s.post('/api/export/copied', { id: 'E-0001' }); expect(no.body.error?.code, JSON.stringify(no.body)).toBe('unfinished-run');
    const [f] = await offered(s); expect((await press(s, f!.uid)).status).toBe(200); expect(s.read(ZONE)).toBe(zoneJson()); const yes = await s.post('/api/export/copied', { id: 'E-0001' }); expect(yes.status).toBe(200); expect(yes.body.files).toEqual([]);
  });
});
