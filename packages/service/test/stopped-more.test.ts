// More of Studio being stopped (24 Dec 2026, see stopped-run.test.ts): files that were being written at that moment, a note that cannot be kept, a save that is still going on, closing
// Studio properly, a real process that is killed, and a file that another program holds.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, truncateSync, utimesSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeRig, rollBack, TYPES, type Rig } from './api-helpers';
import { asks, cleanUp, nominal, offered, photograph, press, ready, save, startOn, status, stoppedAt } from './stopping';
import { step } from './step-mocks';
import { DatabaseSync } from 'node:sqlite';
import { onlyPartOf } from '../src/index';
import { stopOnSignals } from '../src/launch';
import { Store } from '../src/api/store';

vi.mock('node:child_process', async (original) => (await import('./step-mocks')).childProcessWithSteps(original));
/** A file that another program holds, so that it cannot be deleted. */
const held = vi.hoisted(() => ({ path: '' }));
vi.mock('node:fs/promises', async (original) => {
  const real = await (await import('./step-mocks')).fsWithSteps(original);
  const rm = async (p: string, o: unknown) => { if (held.path && p === held.path) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); return real.rm(p, o); };
  return { ...real, rm, default: { ...real, rm } };
});

let rig: Rig | undefined; const children: ChildProcess[] = [];
afterEach(async () => { held.path = ''; for (const c of children.splice(0)) c.kill('SIGKILL'); await cleanUp(); await rig?.cleanup(); rig = undefined; });
const text = (r: Rig) => Buffer.from(r.repo.read(TYPES)).toString('utf8');
const tmp = (rel: string) => join(dirname(rel), `.${basename(rel)}.studio-tmp`);
const LEDGER = 'studio/ledger/B-0001.json';

describe('stopped in the middle of writing one file', () => {
  /** The disk just before Studio puts its new text in the place of the old one, or (`record`) when that is done and its own record is written as well. */
  async function justBefore(target: 'types.xml' | 'record'): Promise<{ dir: string; before: string }> {
    rig = await makeRig(); const id = await ready(rig, nominal(40)); const before = text(rig);
    const shots = await stoppedAt(rig, () => rig!.post('/api/batches', { proposalIds: [id] }), (n) => (target === 'record' ? n.startsWith('before git add') : n.startsWith('before rename') && n.endsWith(target))); expect(shots).toHaveLength(1);
    return { dir: shots[0]!.dir, before };
  }
  const back = async (dir: string, before: string, uses: (root: string) => void) => {
    uses(join(dir, 'data')); const s = await startOn(dir); const [f, ...more] = await offered(s); expect(more).toEqual([]); expect(f).toMatchObject({ id: 'B-0001' });
    const r = await press(s, f!.uid); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(r.body.leftovers).toEqual([]);
    expect(s.read(TYPES)).toBe(before); expect(status(s)).toBe(''); expect((await save(s, nominal(50))).status).toBe(201);
  };
  it('the temporary file is only half there, empty, or full of zeros', { timeout: 300_000 }, async () => {
    const { dir, before } = await justBefore('types.xml');
    await back(dir, before, (root) => truncateSync(join(root, tmp(TYPES)), 300));
    for (const make of [(f: string) => truncateSync(f, 0), (f: string) => { const n = readFileSync(f).length; writeFileSync(f, Buffer.alloc(n)); }]) {
      await cleanUp(); await rig!.cleanup(); const again = await justBefore('types.xml'); await back(again.dir, again.before, (root) => make(join(root, tmp(TYPES))));
    }
  });
  it('a power cut: the file itself has the right length but holds zeros', async () => {
    const { dir, before } = await justBefore('record');
    await back(dir, before, (root) => { const f = join(root, TYPES); const b = readFileSync(f); b.fill(0, 400); writeFileSync(f, b); });
  });
  it('Studio\'s own record is empty, or its temporary file is left', async () => {
    const { dir, before } = await justBefore('record');
    await back(dir, before, (root) => { expect(existsSync(join(root, LEDGER))).toBe(true); writeFileSync(join(root, LEDGER), ''); });
    await cleanUp(); await rig!.cleanup(); const again = await justBefore('record');
    await back(again.dir, again.before, (root) => { const whole = readFileSync(join(root, LEDGER)); rmSync(join(root, LEDGER)); writeFileSync(join(root, `${LEDGER}.tmp`), whole.fill(0)); });
  });
  it('Studio\'s own record, or the file it is written through, is only half there (F-323)', async () => {
    const { dir, before } = await justBefore('record');
    await back(dir, before, (root) => truncateSync(join(root, LEDGER), 120));
    await cleanUp(); await rig!.cleanup(); const again = await justBefore('record');
    await back(again.dir, again.before, (root) => { const whole = readFileSync(join(root, LEDGER)); rmSync(join(root, LEDGER)); writeFileSync(join(root, `${LEDGER}.tmp`), whole.subarray(0, 120)); });
  });
  it('a record that holds anything else is not Studio\'s: it is named and left', async () => {
    const { dir } = await justBefore('record'); writeFileSync(join(dir, 'data', `${LEDGER}.tmp`), '{ "mine": 1 }');
    const s = await startOn(dir); const [f] = await offered(s); const r = await press(s, f!.uid); expect(r.body.leftovers).toEqual([`${LEDGER}.tmp`]); expect(s.read(`${LEDGER}.tmp`)).toBe('{ "mine": 1 }');
  });
  it('stopped once more while "Fix this for me" was writing: the half file of the fix is not called left behind, and one press is enough', async () => {
    const { dir, before } = await justBefore('record'); const half = join(dirname(TYPES), `.${basename(TYPES)}.studio-fix`).split('\\').join('/');
    writeFileSync(join(dir, 'data', half), before.slice(0, 200));
    const s = await startOn(dir); const [f] = await offered(s); const pv = await s.post('/api/fixes/preview', { uid: f!.uid }); expect(pv.body.cleanup).toContain(half); expect(pv.body.willLeave).toEqual([]);
    const r = await press(s, f!.uid); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(r.body.leftovers).toEqual([]); expect(s.read(TYPES)).toBe(before); expect(status(s)).toBe('');
  });
  it('a file that is gone after a stopped save was taken away by somebody else: Studio says so and changes nothing', async () => {
    const { dir } = await justBefore('record'); rmSync(join(dir, 'data', TYPES));
    const s = await startOn(dir); const [f] = await offered(s); const pv = await s.post('/api/fixes/preview', { uid: f!.uid });
    expect(pv.body.conflicts).toEqual([expect.objectContaining({ path: TYPES })]); expect((await s.post('/api/fixes', { uid: f!.uid, token: pv.body.token })).status).toBe(409); expect(existsSync(join(dir, 'data', TYPES))).toBe(false);
  });
  it('a restore that had taken a file away and not yet put the other one in its place', async () => {
    rig = await makeRig(); await save(rig, nominal(40)); const before = text(rig);
    const [shot] = await stoppedAt(rig, () => rollBack(rig!.post, 'studio/B-0001-before'), (n) => n.startsWith('after git restore')); expect(shot).toBeDefined();
    for (const how of [(f: string) => rmSync(f), (f: string) => writeFileSync(f, ''), (f: string) => truncateSync(f, 200)]) {
      const s0 = photographOf(shot!.dir); how(join(s0, 'data', TYPES));
      const s = await startOn(s0); const [f] = await offered(s); expect(f).toMatchObject({ id: 'R-0001', kind: 'rollback' });
      const r = await press(s, f!.uid); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(s.read(TYPES)).toBe(before); expect(status(s)).toBe('');
      expect((await rollBack(s.post, 'studio/B-0001-before')).status).toBe(201);
    }
  });
  it('somebody\'s own work in that file is never overwritten: Studio says so and changes nothing', async () => {
    const { dir } = await justBefore('record'); const own = `${readFileSync(join(dir, 'data', TYPES), 'utf8')}<!-- mine -->`; writeFileSync(join(dir, 'data', TYPES), own);
    const s = await startOn(dir); const [f] = await offered(s); const pv = await s.post('/api/fixes/preview', { uid: f!.uid });
    expect(pv.body.conflicts).toEqual([expect.objectContaining({ path: TYPES })]); expect((await s.post('/api/fixes', { uid: f!.uid, token: pv.body.token })).status).toBe(409); expect(s.read(TYPES)).toBe(own);
  });
  it('what counts as a part of what Studio was writing', () => {
    const w = Buffer.from('<types></types>');
    for (const [have, part] of [['', true], ['<typ', true], ['<types></types>', true], ['<typ\0\0\0\0', true], ['<typ\0\0\0\0/types>', true], ['<tyqes>', false], ['<types></types> ', false]] as const) expect(onlyPartOf(Buffer.from(have), w), JSON.stringify(have)).toBe(part);
  });
});
/** A second copy of a disk that was already photographed. */
const photographOf = (dir: string) => { const to = photograph(rig!); rmSync(to, { recursive: true, maxRetries: 10, retryDelay: 200 }); cpSync(dir, to, { recursive: true }); return to; };

describe('Git was stopped together with Studio (a power cut, the window closed)', () => {
  const at = async (when: (n: string) => boolean) => {
    rig = await makeRig(); const id = await ready(rig, nominal(40)); const before = text(rig);
    const shots = await stoppedAt(rig, () => rig!.post('/api/batches', { proposalIds: [id] }), when); return { dir: shots[0]!.dir, before };
  };
  const branch = (dir: string) => readFileSync(join(dir, 'data', '.git', 'HEAD'), 'utf8').trim().slice('ref: '.length);
  const lock = (dir: string, name: string) => { const f = join(dir, 'data', '.git', `${name}.lock`); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, ''); return f; };
  it.each<[string, string, (dir: string) => string]>([
    ['the "before" name', 'before git tag studio/B-0001-before', () => 'refs/tags/studio/B-0001-before'],
    ['the branch', 'before git update-ref', branch],
    ['HEAD', 'before git update-ref', () => 'HEAD'],
    ['Studio\'s own note in Git', 'before git update-ref', () => 'refs/studio/pending-staging'],
    ['the "after" name', 'before git tag studio/B-0001-after', () => 'refs/tags/studio/B-0001-after'],
  ])('it left its lock file for %s: Studio names it, the fix takes it away, and the next save works', async (_what, when, name) => {
    const { dir, before } = await at((n) => n.startsWith(when)); const file = lock(dir, name(dir));
    const s = await startOn(dir); const [f] = await offered(s); expect(f).toMatchObject({ id: 'B-0001' });
    const pv = await s.post('/api/fixes/preview', { uid: f!.uid }); expect(pv.body.cleanup).toContain(`.git/${name(dir)}.lock`);
    const r = await press(s, f!.uid); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(r.body.leftovers).toEqual([]); expect(existsSync(file)).toBe(false);
    expect(s.read(TYPES)).toBe(before); expect(status(s)).toBe(''); const next = await save(s, nominal(50)); expect(next.status, JSON.stringify(next.body)).toBe(201);
  });
  it('a lock file that cannot be deleted: Studio says which one, changes nothing, and the button works afterwards', async () => {
    const { dir, before } = await at((n) => n.startsWith('before git update-ref')); const file = lock(dir, branch(dir)); const name = `.git/${branch(dir)}.lock`;
    const s = await startOn(dir); const [f] = await offered(s); const now = s.read(TYPES); expect(now).not.toBe(before); held.path = file;
    const r = await press(s, f!.uid); expect(r.status, JSON.stringify(r.body)).toBe(409); expect(r.body.error.message).toContain(`it could not delete ${name}`); expect(s.read(TYPES)).toBe(now);
    held.path = ''; const again = await press(s, f!.uid); expect(again.status, JSON.stringify(again.body)).toBe(200); expect(s.read(TYPES)).toBe(before); expect((await save(s, nominal(50))).status).toBe(201);
  });
  it('a lock file of a program that is working now is never touched', async () => {
    const { dir } = await at((n) => n.startsWith('after rename') && n.endsWith('types.xml'));
    const old = lock(dir, 'HEAD'); utimesSync(old, new Date('2026-01-01'), new Date('2026-01-01')); // there long before that save
    const s = await startOn(dir); await new Promise((r) => setTimeout(r, 30)); const now = lock(dir, 'index');
    const [f] = await offered(s); const pv = await s.post('/api/fixes/preview', { uid: f!.uid }); expect(pv.body.cleanup.filter((x: string) => x.startsWith('.git/'))).toEqual([]);
    await press(s, f!.uid); expect([existsSync(old), existsSync(now)]).toEqual([true, true]);
  });
  it('the save was made, but its "after" snapshot was not: it is not called saved, and the fix takes it back', async () => {
    const { dir, before } = await at((n) => n === 'before git tag studio/B-0001-after');
    const s = await startOn(dir); const [f] = await offered(s); expect(f).toMatchObject({ id: 'B-0001' });
    expect((await press(s, f!.uid)).body).toMatchObject({ commitTakenBack: true, leftovers: [] }); expect(s.read(TYPES)).toBe(before);
    const next = await save(s, nominal(50)); expect(next.status).toBe(201); expect((await s.get(`/api/snapshots/verify?batch=${next.body.batch}`)).body.ok).toBe(true);
  });
});

describe('the note a save or restore keeps', () => {
  it('a database that cannot keep it stops no save and no restore', { timeout: 300_000 }, async () => { // F-526: 364 starts of Git, several times slower on Windows
    rig = await makeRig(); const real = Store.prototype.saveFailure; let calls = 0;
    for (const failAt of [1, 2, 3]) { // the first note, only the one with the commit in it, or only the one that says the run is complete (F-334)
      vi.spyOn(Store.prototype, 'saveFailure').mockImplementation(function (this: Store, r) { if (++calls === failAt) throw new Error('database is locked'); return real.call(this, r); });
      calls = 0; expect((await save(rig, nominal(30 + failAt))).status).toBe(201); expect(calls).toBe(3);
      calls = 0; expect((await rollBack(rig.post, 'studio/B-0001-before')).status).toBe(201); expect(calls).toBe(3);
      vi.restoreAllMocks(); expect(await offered(rig)).toEqual([]); expect(rig.repo.git('status', '--porcelain', '--untracked-files=all')).toBe('');
    }
  });
  it('is gone after a save, a restore, and a save that failed and was put back', async () => {
    rig = await makeRig(); const notes = () => { const db = new DatabaseSync(rig!.db, { readOnly: true }); try { return (db.prepare('SELECT COUNT(*) AS n FROM failed_runs').get() as { n: number }).n; } finally { db.close(); } };
    let during = 0; step.at = (n) => { if (n.startsWith('before rename') && n.endsWith('types.xml')) during = notes(); };
    await save(rig, nominal(40)); expect(during).toBe(1); expect(notes()).toBe(0);
    during = 0; step.at = (n) => { if (n.startsWith('before git restore')) during = notes(); };
    await rollBack(rig.post, 'studio/B-0001-before'); expect(during).toBe(1); expect(notes()).toBe(0);
    step.at = (n) => { if (n.startsWith('before git write-tree')) throw new Error('no'); };
    expect((await save(rig, nominal(60))).status).toBe(500); step.at = null; expect(notes()).toBe(0); expect(rig.repo.git('status', '--porcelain', '--untracked-files=all')).toBe('');
  });
  it('is not offered as a failure while the save is still going on', async () => {
    rig = await makeRig(); const id = await ready(rig, nominal(40)); let go!: () => void; let there!: () => void; const reached = new Promise<void>((r) => { there = r; }); const wait = new Promise<void>((r) => { go = r; });
    step.at = (n) => { if (n.startsWith('after rename') && n.endsWith('types.xml')) { there(); return wait; } };
    const saving = rig.post('/api/batches', { proposalIds: [id] }); await reached;
    expect(await offered(rig)).toEqual([]);
    go(); step.at = null; expect((await saving).status).toBe(201); expect(await offered(rig)).toEqual([]);
  });
  it('stays when Studio cannot look just now (another program holds the file, or Git gives no answer): the next look offers the button', async () => {
    rig = await makeRig(); const id = await ready(rig, nominal(40));
    const [shot] = await stoppedAt(rig, () => rig!.post('/api/batches', { proposalIds: [id] }), (n) => n.startsWith('after rename') && n.endsWith('types.xml'));
    const s = await startOn(shot!.dir);
    step.read = (p) => { if (p.endsWith('types.xml')) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); }; expect(await offered(s)).toHaveLength(1); step.read = null;
    step.at = (n) => { if (n.startsWith('before git symbolic-ref')) throw new Error('Git could not start'); }; expect(await offered(s)).toHaveLength(1); step.at = null;
    const [f] = await offered(s); expect((await press(s, f!.uid)).status).toBe(200); expect(await offered(s)).toEqual([]);
  });
  it('means nothing any more once Git\'s history has moved on by hand', async () => {
    rig = await makeRig(); const id = await ready(rig, nominal(40));
    const [shot] = await stoppedAt(rig, () => rig!.post('/api/batches', { proposalIds: [id] }), (n) => n.startsWith('after rename') && n.endsWith('types.xml'));
    let s = await startOn(shot!.dir); expect(await offered(s)).toHaveLength(1); await s.stop();
    s.git('add', '-A'); s.git('-c', 'user.name=me', '-c', 'user.email=me@localhost', 'commit', '-q', '-m', 'mine');
    s = await startOn(shot!.dir); expect(await offered(s)).toEqual([]); const r = await save(s, nominal(50)); expect(r.status, JSON.stringify(r.body)).toBe(201); expect(r.body.batch).toBe('B-0002');
  });
  it('History says in plain words why it is not available while a stopped save is not put right', async () => {
    rig = await makeRig(); const id = await ready(rig, nominal(40)); const other = await ready(rig, { kind: 'market-global-sell', value: 60 });
    const shots = await stoppedAt(rig, () => rig!.post('/api/batches', { proposalIds: [id] }), (n) => n.startsWith('before git write-tree'));
    const s = await startOn(shots[0]!.dir); const h = (await s.get('/api/history')).body;
    expect(h.unavailable).toBe('The status of the changes is not known until "Fix this for me" is pressed for B-0001: Studio was stopped in the middle of it.');
    expect(h.batches).toEqual([]); expect(h.entries).toEqual([]); // not listed as if it had been saved
    const refused = await s.post('/api/batches', { proposalIds: [other] }); expect(refused.status).toBe(409); expect(refused.body.error).toMatchObject({ code: 'unfinished-run', message: expect.stringContaining('Fix this for me') }); expect(refused.body.error.plain).not.toMatch(/git|tag/i);
  });
});

describe('Studio runs on, but the clean-up of a failed save or restore cannot be done just then (F-325)', () => {
  /** From this step on Git does not start any more (an antivirus that blocks it, no memory left, Windows that is shutting down). */
  const noGitFrom = (from: string) => { let gone = false; step.at = (n) => { if (n.startsWith(from)) gone = true; if (gone && n.startsWith('before git')) throw new Error('Git could not start'); }; };
  const isOffered = async (r: { status: number; body: any }, id: string) => {
    expect(r.status, JSON.stringify(r.body)).toBeGreaterThanOrEqual(400); expect(r.body.error.fixId, JSON.stringify(r.body)).toBeTruthy(); expect(r.body.error.message).toContain('"Fix this for me" button'); expect(r.body.error.message).not.toMatch(/has moved|not available/);
    for (const again of [false, true]) { if (again) await rig!.restart(); expect(await offered(rig!)).toEqual([expect.objectContaining({ uid: r.body.error.fixId, id })]); } // also after a new start
  };
  it.each(['before git add', 'before git write-tree', 'before git update-ref', 'before git tag studio/B-0001-after'])('a save, no Git from "%s" on: the button is there, and one press puts everything back', { timeout: 120_000 }, async (from) => {
    rig = await makeRig(); const id = await ready(rig, nominal(40)); const before = text(rig);
    noGitFrom(from); const r = await rig.post('/api/batches', { proposalIds: [id] }); step.at = null; expect(text(rig)).not.toBe(before);
    await isOffered(r, 'B-0001'); expect((await rig.get('/api/history')).body.unavailable ?? 'for B-0001: it could not be put back completely.').toContain('for B-0001: it could not be put back completely.');
    expect((await press(rig, r.body.error.fixId)).status).toBe(200);
    expect(text(rig)).toBe(before); expect(rig.repo.git('status', '--porcelain', '--untracked-files=all')).toBe(''); expect((await save(rig, nominal(50))).status).toBe(201);
  });
  it.each(['after git restore', 'before git write-tree', 'before git update-ref', 'before git tag studio/R-0001-after'])('a restore, no Git from "%s" on: the same', { timeout: 120_000 }, async (from) => {
    rig = await makeRig(); await save(rig, nominal(40)); const before = text(rig);
    noGitFrom(from); const r = await rollBack(rig.post, 'studio/B-0001-before'); step.at = null; expect(text(rig)).not.toBe(before);
    await isOffered(r, 'R-0001'); expect((await press(rig, r.body.error.fixId)).status).toBe(200);
    expect(text(rig)).toBe(before); expect(rig.repo.git('status', '--porcelain', '--untracked-files=all')).toBe(''); expect((await rollBack(rig.post, 'studio/B-0001-before')).status).toBe(201);
  });
  it('Git is back after a moment: everything is put back by the clean-up itself, and no button is needed', async () => {
    rig = await makeRig(); const id = await ready(rig, nominal(40)); const before = text(rig); let missed = 0;
    step.at = (n) => { if ((missed || n.startsWith('before git write-tree')) && n.startsWith('before git') && missed < 3) { missed++; throw new Error('Git could not start'); } };
    const r = await rig.post('/api/batches', { proposalIds: [id] }); step.at = null; expect(r.status).toBe(500); expect(r.body.error).toMatchObject({ code: 'apply-failed' }); expect(missed).toBe(3);
    expect(text(rig)).toBe(before); expect(await offered(rig)).toEqual([]); expect((await rig.post('/api/batches', { proposalIds: [id] })).status).toBe(201);
  });
  it('the file it was writing through cannot be deleted either: said, and one press later it is gone', async () => {
    rig = await makeRig(); const id = await ready(rig, nominal(40)); const before = text(rig); held.path = join(rig.repo.root, tmp(TYPES));
    step.at = (n) => { if (n.startsWith('before rename') && n.endsWith('types.xml')) throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); };
    const r = await rig.post('/api/batches', { proposalIds: [id] }); step.at = null; held.path = '';
    expect(r.body.error.plain).toMatch(/^Saving B-0001 failed, and something of it is still on the disk\. Nothing is lost/); await isOffered(r, 'B-0001');
    const done = await press(rig, r.body.error.fixId); expect(done.status, JSON.stringify(done.body)).toBe(200); expect(done.body.leftovers).toEqual([]);
    expect(text(rig)).toBe(before); expect(rig.repo.git('status', '--porcelain', '--untracked-files=all')).toBe(''); expect((await save(rig, nominal(50))).status).toBe(201);
  });
});

describe('a power cut a moment after the answer (F-326)', () => {
  it('Studio waits until a file is on the disk before it goes on: in a save, a restore and a fix; Git does too, in a window of its own', async () => {
    rig = await makeRig(); let steps: string[] = []; const all = (n: string) => { steps.push(n); }; const first = (start: string, end: string) => steps.findIndex((n) => n.startsWith(start) && n.endsWith(end));
    const starts: { args: string[]; opts: { windowsHide?: boolean } }[] = []; step.git = (args, opts) => { starts.push({ args, opts }); };
    const inOrder = (...at: number[]) => { expect(at).not.toContain(-1); expect([...at].sort((a, b) => a - b)).toEqual(at); };
    const id = await ready(rig, nominal(40)); step.at = all; expect((await rig.post('/api/batches', { proposalIds: [id] })).status).toBe(201);
    inOrder(first('before sync', '.types.xml.studio-tmp'), first('before rename', '/types.xml'), first('before git add', ''));
    steps = []; expect((await rollBack(rig.post, 'studio/B-0001-before')).status).toBe(201); inOrder(first('after git restore', ''), first('before sync', '/types.xml'), first('before git add', ''));
    step.at = null; const again = await ready(rig, nominal(50)); const [shot] = await stoppedAt(rig, () => rig!.post('/api/batches', { proposalIds: [again] }), (n) => n.startsWith('before git add'));
    const s = await startOn(shot!.dir); const [f] = await offered(s); steps = []; step.at = all; expect((await press(s, f!.uid)).status).toBe(200); inOrder(first('after flush', '.types.xml.studio-fix'), first('before rename', '/types.xml'));
    expect(starts.length).toBeGreaterThan(20); for (const g of starts) { expect(g.opts.windowsHide).toBe(true); expect(g.args).toContain('core.fsync=objects,reference,index'); }
  });
});

describe('Studio is closed while it is saving', () => {
  it('one key press can arrive twice; a second one, more than a second later, does not wait; closing the window never shortens the wait', async () => {
    const on = vi.spyOn(process, 'on').mockImplementation(() => process); const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never); const now = vi.spyOn(Date, 'now');
    try {
      let done!: () => void; stopOnSignals(() => ({ close: () => new Promise<void>((r) => { done = r; }) }));
      const gets = (signal: string, at: number) => { now.mockReturnValue(at); (on.mock.calls.find(([n]) => n === signal)![1] as (s: string) => void)(signal); };
      gets('SIGINT', 10_000); gets('SIGINT', 10_300); gets('SIGHUP', 15_000); expect(exit).not.toHaveBeenCalled();
      gets('SIGINT', 16_000); expect(exit.mock.calls).toEqual([[1]]);
      done(); await vi.waitFor(() => expect(exit.mock.calls).toEqual([[1], [0]]));
    } finally { vi.restoreAllMocks(); }
  });
  it('the save is finished and answered first; what comes after it is refused, and nothing is left behind', async () => {
    rig = await makeRig(); const id = await ready(rig, nominal(40)); const other = await ready(rig, { kind: 'market-global-sell', value: 60 }); let go!: () => void; let there!: () => void; const reached = new Promise<void>((r) => { there = r; }); const wait = new Promise<void>((r) => { go = r; });
    step.at = (n) => { if (n.startsWith('after rename') && n.endsWith('types.xml')) { there(); return wait; } };
    const saving = rig.post('/api/batches', { proposalIds: [id] }); await reached;
    const behind = rig.post('/api/batches', { proposalIds: [other] }); await new Promise((r) => setTimeout(r, 50));
    let closed = false; const closing = rig.svc.close().then(() => { closed = true; }); await new Promise((r) => setTimeout(r, 100)); expect(closed).toBe(false);
    go(); step.at = null; expect((await saving).status).toBe(201); const b = await behind; expect(b.status).toBe(503); expect(b.body.error.message).toMatch(/being stopped/); await closing;
    await rig.restart(); expect(await offered(rig)).toEqual([]); expect((await rig.get('/api/history')).body.batches).toHaveLength(1); expect((await rig.post('/api/batches', { proposalIds: [other] })).status).toBe(201);
  });
  it('a real process: with Ctrl+C the save ends in an answer, and after that or a kill Studio carries on or one press puts it right', { timeout: 600_000 }, async () => {
    rig = await makeRig(); const dirs = [0, 1, 2, 3, 4, 5].map(() => photograph(rig!)); await rig.svc.close();
    const outcomes: string[] = [];
    for (const [i, dir] of dirs.entries()) {
      const c = spawn(process.execPath, ['--import', 'tsx', fileURLToPath(new URL('./stopped-child.ts', import.meta.url)), join(dir, 'data'), join(dir, 'pending.sqlite')], { cwd: fileURLToPath(new URL('../../../', import.meta.url)), stdio: ['ignore', 'pipe', 'ignore'], detached: process.platform !== 'win32' }); children.push(c);
      const port = await new Promise<string>((r) => { let t = ''; c.stdout!.on('data', (d) => { t += d; const m = /PORT (\d+)/.exec(t); if (m) r(m[1]!); }); });
      const gone = new Promise<number | null>((r) => { c.on('exit', (code) => r(code)); });
      const a = asks(`http://127.0.0.1:${port}`); const id = await ready(a, nominal(40)); const before = readFileSync(join(dir, 'data', TYPES), 'utf8');
      const answer = a.post('/api/batches', { proposalIds: [id] }).then((r) => r.status, () => 'none');
      await new Promise((r) => setTimeout(r, 25 + i * 100));
      const ctrlC = process.platform !== 'win32' && i % 2 === 0; // Node cannot send Ctrl+C to another process on Windows
      if (ctrlC) process.kill(-c.pid!, 'SIGINT'); else c.kill('SIGKILL'); // Ctrl+C reaches the Git command that is running just then as well
      const code = await gone; if (process.platform === 'win32') await new Promise((r) => setTimeout(r, 1000)); // a Git command can run on for a moment there
      if (ctrlC) { expect(code).toBe(0); expect(await answer).toBeTypeOf('number'); } // answered, not cut off
      const s = await startOn(dir); const [f] = await offered(s);
      if (f) { expect((await press(s, f.uid)).status).toBe(200); expect(s.read(TYPES)).toBe(before); }
      outcomes.push(f ? 'put back' : s.read(TYPES) === before ? 'nothing changed' : 'saved');
      expect((await save(s, nominal(77, 'Big'))).status, outcomes.join()).toBe(201); expect((await s.get('/api/history')).body.unavailable).toBeUndefined(); await s.stop();
    }
    expect(outcomes).toHaveLength(6);
  });
});

describe('a file another program holds is named', () => {
  it('for a save, and nothing is changed', async () => {
    rig = await makeRig(); const before = text(rig); const id = await ready(rig, nominal(40));
    step.at = (n) => { if (n.startsWith('before rename') && n.endsWith('types.xml')) throw Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM', path: join(rig!.repo.root, tmp(TYPES)), dest: join(rig!.repo.root, TYPES) }); };
    const r = await rig.post('/api/batches', { proposalIds: [id] }); step.at = null;
    expect(r.status, JSON.stringify(r.body)).toBe(409); expect(r.body.error).toMatchObject({ code: 'file-in-use', message: expect.stringContaining(`${TYPES} could not be written, because another program has it open`) });
    expect(text(rig)).toBe(before); expect(await offered(rig)).toEqual([]); expect((await rig.post('/api/batches', { proposalIds: [id] })).status).toBe(201); // the approval is still there
  });
  it('for a restore, in the words Git uses on Windows', async () => {
    rig = await makeRig(); await save(rig, nominal(40)); const before = text(rig);
    step.at = (n) => { if (n.startsWith('before git restore')) throw new Error(`error: unable to unlink old '${TYPES}': Invalid argument\n`); };
    const r = await rollBack(rig.post, 'studio/B-0001-before'); step.at = null;
    expect(r.status, JSON.stringify(r.body)).toBe(409); expect(r.body.error).toMatchObject({ code: 'file-in-use', message: expect.stringContaining(`${TYPES} could not be put back, because another program has it open`) });
    expect(text(rig)).toBe(before); expect(await offered(rig)).toEqual([]);
    // another reason is not blamed on another program
    step.at = (n) => { if (n.startsWith('before git restore')) throw new Error(`error: unable to create file ${TYPES}: No space left on device\n`); };
    const full = await rollBack(rig.post, 'studio/B-0001-before'); step.at = null; expect(full.body.error.code).not.toBe('file-in-use'); expect(text(rig)).toBe(before);
    expect((await rollBack(rig.post, 'studio/B-0001-before')).status).toBe(201);
  });
});
