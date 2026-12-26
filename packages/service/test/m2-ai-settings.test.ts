// Milestone 2, goal 6: the AI settings as the service keeps them: the key, the limit, the switches, and what happens when there is no key, no folder or a broken file (lines 1, 6 and 7).
import { describe, it, expect, afterEach, vi } from 'vitest';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startService } from '../src/index';
import { startSetupService } from '../src/setup/setup-service';
import { LockError } from '../src/ai/key-guard';
import { AI_FILE, AiStore } from '../src/ai/store';
import { TYPES, typesXml } from './api-helpers';
import { makeRepo } from './helpers';
import { aiRig, KEY, madeUpKey, work, type AiRig } from './m2-ai-rig';

const undo: (() => void | Promise<void>)[] = [];
afterEach(async () => { vi.restoreAllMocks(); while (undo.length) await undo.pop()!(); });
const rig = async (o: Parameters<typeof aiRig>[0] = {}): Promise<AiRig> => { const r = await aiRig(o); undo.push(() => r.close()); return r; };
const state = async (r: AiRig) => (await r.get('/api/ai')).body;

describe('without a key', () => {
  it('there is nothing but starting values, and looking makes no file', async () => {
    const r = await rig({ works: [work()] });
    expect(await state(r)).toMatchObject({ canKeep: true, key: null, limit: 2000, spent: 0, left: 2000, month: { until: '31 January', next: 'February' }, running: null, runs: [] });
    expect((await r.get('/api/ai-spend')).body).toEqual({ spent: 0, cap: 20, currency: 'GBP' });
    expect(existsSync(r.folder)).toBe(false);
  });
  it('a run does not start, nothing is asked, and everything else works as before', async () => {
    const r = await rig({ works: [work()] });
    expect(await r.start()).toMatchObject({ status: 409, body: { error: { code: 'ai-no-key' } } });
    expect(r.provider.asked).toEqual([]); expect(r.provider.keys).toEqual([]);
    const p = await r.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Zero', nominal: 5 });
    expect(p.status).toBeLessThan(300);
    expect((await r.post(`/api/proposals/${p.body.id}/approve`)).status).toBe(200);
    expect((await r.post('/api/batches', { proposalIds: [p.body.id], summary: 'Without a key' })).status).toBeLessThan(300);
    expect((await r.get('/api/history')).body.entries[0]).toMatchObject({ item: 'Zero', newValue: '5' });
  });
  it('a Studio that was given no folder keeps nothing, says so, and never looks for one itself', async () => {
    const r = await rig({ noFolder: true, works: [work()] });
    expect(await state(r)).toMatchObject({ canKeep: false, key: null, spent: 0, limit: 2000 });
    for (const [p, b] of [['/api/ai/key', { key: KEY }], ['/api/ai/limit', { pence: 500 }], ['/api/ai/job', { id: 'sort', on: false }]] as const) expect(await r.post(p, b)).toMatchObject({ status: 409, body: { error: { code: 'ai-no-folder' } } });
    expect(r.provider.keys).toEqual([]); // not even sent to be checked
  });
  it('the Studio of the tests has no such folder: nothing here can touch the owner\'s own file', async () => {
    const repo = makeRepo({ attributes: true, files: { [TYPES]: typesXml() } }); undo.push(() => repo.removeWhenFree());
    const s = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0 }); undo.push(() => s.close());
    expect((await (await fetch(`http://127.0.0.1:${s.port}/api/ai`, { headers: { connection: 'close' } })).json() as { canKeep: boolean }).canKeep).toBe(false);
  });
});

describe('the key', () => {
  it('is checked, kept, and only its last four characters come back', async () => {
    const r = await rig();
    const a = await r.post('/api/ai/key', { key: `  ${KEY}\n` });
    expect(a.status).toBe(200); expect(a.body.key).toEqual({ end: 'x4Qa', state: 'works' }); expect(r.provider.keys).toEqual([KEY]);
    await r.restart(); expect((await state(r)).key).toEqual({ end: 'x4Qa', state: 'works' });
    expect((await r.post('/api/ai/key/remove')).body.key).toBeNull();
    await r.restart(); expect((await state(r)).key).toBeNull();
  });
  it('one that Anthropic refuses is not kept, and the one before it stays', async () => {
    const r = await rig(); r.provider.says = 'refused';
    const first = await r.post('/api/ai/key', { key: KEY });
    expect(first).toMatchObject({ status: 409, body: { error: { code: 'ai-key-refused' } } }); expect(first.body.error.message).not.toContain('still there'); expect((await state(r)).key).toBeNull();
    r.provider.says = 'works'; await r.post('/api/ai/key', { key: KEY }); r.provider.says = 'refused';
    const second = await r.post('/api/ai/key', { key: madeUpKey('new1') });
    expect(second.body.error.message).toContain('The key you had is still there.'); expect((await state(r)).key).toEqual({ end: 'x4Qa', state: 'works' });
  });
  it('when Anthropic cannot be reached it is kept and marked; checking again settles it', async () => {
    const r = await rig(); r.provider.says = 'no-answer';
    expect((await r.post('/api/ai/key', { key: KEY })).body.key).toEqual({ end: 'x4Qa', state: 'unchecked' });
    expect(await r.post('/api/ai/key/check')).toMatchObject({ status: 503, body: { error: { code: 'ai-no-answer' } } }); expect((await state(r)).key.state).toBe('unchecked');
    r.provider.says = 'refused'; expect((await r.post('/api/ai/key/check')).body.key.state).toBe('refused');
    r.provider.says = 'works'; expect((await r.post('/api/ai/key/check')).body.key.state).toBe('works');
    expect(new Set(r.provider.keys)).toEqual(new Set([KEY]));
  });
  it('a late answer about the old key does not mark the new one, and a refused key starts nothing', async () => {
    const r = await rig({ works: [work()] }); await r.post('/api/ai/key', { key: KEY }); let go!: () => void; const wait = new Promise<void>((ok) => { go = ok; }); let here!: () => void; const arrived = new Promise<void>((ok) => { here = ok; }); const check = r.provider.check;
    r.provider.check = async () => { here(); await wait; return 'refused'; }; const late = r.post('/api/ai/key/check'); await arrived; r.provider.check = check; await r.post('/api/ai/key', { key: madeUpKey('new1') }); go(); await late; expect((await state(r)).key).toEqual({ end: 'new1', state: 'works' });
    r.provider.says = 'refused'; await r.post('/api/ai/key/check'); expect(await r.start()).toMatchObject({ status: 409, body: { error: { code: 'ai-key-refused' } } }); expect(r.provider.asked).toEqual([]);
  });
  it('something that is no key is refused without being sent or repeated', async () => {
    const r = await rig(); const nearly = `${KEY} oops`;
    for (const key of [nearly, '', 'hello-my-password', undefined, 5, { a: KEY }, ['sk', 'ant', 'admin01', 'x'.repeat(40)].join('-')]) {
      const a = await r.post('/api/ai/key', { key });
      expect(a.status).toBe(400); expect(JSON.stringify(a.body)).not.toContain('hello-my-password'); expect(JSON.stringify(a.body)).not.toContain(KEY.slice(0, 20));
    }
    expect(r.provider.keys).toEqual([]);
  });
  it('one that is removed or changed while another is being checked is not brought back', async () => {
    const r = await rig(); await r.post('/api/ai/key', { key: KEY });
    let go!: () => void; const wait = new Promise<void>((ok) => { go = ok; }); const check = r.provider.check; let asked!: () => void; const arrived = new Promise<void>((ok) => { asked = ok; });
    r.provider.check = async (k) => { asked(); await wait; return check(k); };
    const late = r.post('/api/ai/key', { key: madeUpKey('late') }); await arrived;
    expect((await r.post('/api/ai/key/remove')).body.key).toBeNull(); go();
    expect(await late).toMatchObject({ status: 409, body: { error: { code: 'ai-changed' } } }); expect((await state(r)).key).toBeNull();
  });
  it('when Windows cannot lock it, it is not kept; when Windows cannot open it, Studio says what to do', async () => {
    const guard = { lock: async (k: string) => k.split('').reverse().join(''), open: async (): Promise<string> => { throw new Error(`cannot open ${KEY}`); } };
    const said = vi.spyOn(console, 'error').mockImplementation(() => {}); const r = await rig({ guard, works: [work()] });
    await r.post('/api/ai/key', { key: KEY });
    const a = await r.start(); expect(a).toMatchObject({ status: 409, body: { error: { code: 'ai-key-locked' } } }); expect(JSON.stringify(a.body)).not.toContain(KEY);
    guard.open = async () => { throw new LockError('Windows took too long to unprotect the key.', true); }; expect(await r.start()).toMatchObject({ status: 503, body: { error: { code: 'ai-key-lock', message: expect.stringContaining('Try again') } } });
    expect(JSON.stringify(said.mock.calls)).toContain('took too long'); expect(JSON.stringify(said.mock.calls)).not.toContain('MadeUp');
    guard.lock = async (k) => { throw new Error(k); };
    const b = await r.post('/api/ai/key', { key: madeUpKey('new1') }); expect(b.status).toBe(500); expect(JSON.stringify(b.body)).not.toContain('MadeUp'); expect((await state(r)).key.end).toBe('x4Qa');
  });
});

describe('the limit, the switches and the file', () => {
  it('the limit is kept, and both the screen and the menu get it', async () => {
    const r = await rig(); r.spend(214);
    expect((await r.post('/api/ai/limit', { pence: 1250 })).body).toMatchObject({ limit: 1250, spent: 214, left: 1036 });
    expect((await r.get('/api/ai-spend')).body).toEqual({ spent: 2.14, cap: 12.5, currency: 'GBP' });
    expect((await r.post('/api/ai/limit', { pence: 100 })).body.left).toBe(0);
    for (const pence of [0, 99, 100_001, 12.5, '500', null, -5, Number.NaN]) expect((await r.post('/api/ai/limit', { pence })).status).toBe(400);
    await r.restart(); expect((await state(r)).limit).toBe(100);
  });
  it('a job that is switched off does not start', async () => {
    const r = await rig({ works: [work()] }); await r.post('/api/ai/key', { key: KEY });
    const a = await r.post('/api/ai/job', { id: 'sort', on: false });
    expect(a.body.jobs.map((j: any) => [j.id, j.on])).toEqual([['sort', false], ['harder', true], ['web', false], ['second', true]]); expect(a.body.ready[0].blocked).toEqual({ why: 'off', what: 'Sort leftover items' });
    expect(await r.start()).toMatchObject({ status: 409, body: { error: { code: 'ai-blocked' } } }); expect(r.provider.asked).toEqual([]);
    expect((await r.post('/api/ai/job', { id: 'sort', on: true })).body.ready[0].blocked).toBeNull();
    for (const b of [{ id: 'nothing', on: true }, { id: 'sort' }, { id: 'toString', on: false }]) expect((await r.post('/api/ai/job', b)).status).toBe(400);
  });
  it('the web search starts switched off, and is switched on only by someone who read what it can do to the limit', async () => {
    const r = await rig({ works: [work({ id: 'web-1', job: 'web', count: 1 })] }); await r.post('/api/ai/key', { key: KEY });
    expect((await state(r)).ready[0].blocked).toEqual({ why: 'off', what: 'Search the web for a family' }); expect(await r.start()).toMatchObject({ status: 409, body: { error: { code: 'ai-blocked' } } });
    for (const b of [{ id: 'web', on: true }, { id: 'web', on: true, understood: 'yes' }]) expect((await r.post('/api/ai/job', b)).status).toBe(400); expect((await state(r)).ready[0].blocked).toMatchObject({ why: 'off' });
    expect((await r.post('/api/ai/job', { id: 'web', on: true, understood: true })).body.ready[0].blocked).toBeNull(); await r.restart(); expect((await state(r)).ready[0].blocked).toBeNull();
    expect((await r.post('/api/ai/job', { id: 'web', on: false })).body.ready[0].blocked).toMatchObject({ why: 'off' }); expect(r.provider.asked).toEqual([]);
  });
  it('the page of a first start shows what was spent and his limit too: a new data folder does not start the count again', async () => {
    const r = await rig(); const d = new Date(); r.spend(214, `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-15T12:00:00.000Z`); await r.post('/api/ai/limit', { pence: 3000 }); const s = await startSetupService({ projectRoot: r.root, port: 0, env: {}, aiFolder: r.folder }); undo.push(() => s.close());
    expect(await (await fetch(`http://127.0.0.1:${s.port}/api/ai-spend`)).json()).toEqual({ spent: 2.14, cap: 30, currency: 'GBP' });
    writeFileSync(join(r.folder, AI_FILE), 'not a database, but long enough to be looked at as one'); const no = await fetch(`http://127.0.0.1:${s.port}/api/ai-spend`); expect(no.status).toBe(503); expect((await no.json() as { error: { message: string } }).error.message).toMatch(/AI/);
  });
  it('a file of the first version keeps everything it holds: a look changes nothing in it, and the first change adds what is new', async () => {
    const r = await rig(); r.spend(500); await r.post('/api/ai/limit', { pence: 3000 }); await r.post('/api/ai/job', { id: 'sort', on: false }); const { DatabaseSync } = await import('node:sqlite'); const open = () => new DatabaseSync(join(r.folder, AI_FILE));
    let db = open(); db.exec('DROP TABLE answers; DROP TABLE wanted; PRAGMA user_version = 1'); db.close(); const before = readFileSync(join(r.folder, AI_FILE));
    expect(await state(r)).toMatchObject({ spent: 500, limit: 3000, answers: { unsure: 0, refused: 0 } }); expect(readFileSync(join(r.folder, AI_FILE)).equals(before)).toBe(true);
    await r.post('/api/ai/limit', { pence: 4000 }); const now = await state(r); expect(now).toMatchObject({ spent: 500, limit: 4000 }); expect(now.jobs[0].on).toBe(false); expect(now.runs).toHaveLength(1);
    db = open(); expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 2 }); expect(db.prepare('SELECT COUNT(*) AS n FROM answers').get()).toEqual({ n: 0 }); db.close();
  });
  it('a new month starts at nothing, and what was spent before is still known', async () => {
    const r = await rig(); r.spend(1900);
    expect(await state(r)).toMatchObject({ spent: 1900, month: { until: '31 January' } });
    r.clock.now = '2027-02-01T09:00:00.000Z'; expect(await state(r)).toMatchObject({ spent: 0, left: 2000, runs: [], month: { until: '28 February', next: 'March' } });
    r.clock.now = '2027-01-31T09:00:00.000Z'; expect((await state(r)).spent).toBe(1900);
    r.clock.now = '2028-12-15T09:00:00.000Z'; expect((await state(r)).month).toEqual({ until: '31 December', next: 'January' });
  });
  it('a file that cannot be read turns the AI off, with a message, and nothing else', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await rig({ works: [work()] }); mkdirSync(r.folder); writeFileSync(join(r.folder, AI_FILE), 'this is no database, it is a text of some length'.repeat(50));
    for (const a of [await r.get('/api/ai'), await r.get('/api/ai-spend'), await r.post('/api/ai/key', { key: KEY }), await r.post('/api/ai/start', { id: 'sort-1', count: 1, cost: 1, seen: 'x' })]) expect(a).toMatchObject({ status: 503, body: { error: { code: 'ai-file' } } });
    expect(r.provider.keys).toEqual([]); expect(quiet).toHaveBeenCalled(); expect((await r.get('/api/proposals')).status).toBe(200);
    expect(readFileSync(join(r.folder, AI_FILE), 'utf8')).toContain('this is no database'); // and it is left as it was
  });
  it('when the very first thing could not be kept, an empty file is left: looking still works, and the next try begins again', async () => {
    const r = await rig(); mkdirSync(r.folder); writeFileSync(join(r.folder, AI_FILE), ''); // what SQLite leaves behind on a full disk
    expect(await state(r)).toMatchObject({ canKeep: true, key: null, spent: 0, limit: 2000 }); expect(readFileSync(join(r.folder, AI_FILE)).length).toBe(0);
    expect((await r.post('/api/ai/limit', { pence: 500 })).body.limit).toBe(500); await r.restart(); expect((await state(r)).limit).toBe(500);
  });
  it('a file with something else in it is not taken over', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {}); const r = await rig(); mkdirSync(r.folder); const { DatabaseSync } = await import('node:sqlite'); const db = new DatabaseSync(join(r.folder, AI_FILE)); db.exec('CREATE TABLE other (x)'); db.close();
    expect((await r.get('/api/ai')).status).toBe(503); expect((await r.post('/api/ai/limit', { pence: 500 })).status).toBe(503);
  });
  it('a part of Studio that cannot say what it has does not take the key, the limit and the other work with it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {}); const r = await rig({ works: [work()] }); await r.post('/api/ai/key', { key: KEY }); expect((await state(r)).missing).toBe(false); r.broken = true;
    const s = await state(r); expect(s.missing).toBe(true); expect(s.ready.map((x: any) => x.id)).toEqual(['sort-1']); expect((await r.start()).status).toBe(200); await r.run.idle();
    for (const [p, b] of [['/api/ai/stop', {}], ['/api/ai/limit', { pence: 500 }], ['/api/ai/key/remove', {}]] as const) expect((await r.post(p, b)).status, p).toBe(200); expect(await state(r)).toMatchObject({ key: null, limit: 500 });
  });
  it('a file of a newer Studio is left alone', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await rig(); r.spend(500);
    const { DatabaseSync } = await import('node:sqlite'); const db = new DatabaseSync(join(r.folder, AI_FILE)); db.exec('PRAGMA user_version = 3'); db.close();
    expect((await r.get('/api/ai')).status).toBe(503); expect((await r.post('/api/ai/limit', { pence: 5000 })).status).toBe(503);
  });
  it('something that fails half way changes nothing', async () => {
    const r = await rig(); r.spend(100);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => AiStore.use(r.folder, 'write', (s) => { s.setLimit(9999); throw new Error('half way'); })).toThrow(/AI settings/);
    expect((await state(r)).limit).toBe(2000);
    expect(readdirSync(r.folder)).toEqual([AI_FILE]);
  });
});
