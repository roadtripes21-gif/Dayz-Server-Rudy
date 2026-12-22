// X1: the export folder and the "I've copied them" mark, through the real HTTP service on a throw-away repo with SYNTHETIC files.
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { makeRig, rollBack, TYPES, MARKET, ZONE, type Rig } from './api-helpers';

let rig: Rig;
afterEach(async () => { await rig?.cleanup(); });
const save = async (req: Record<string, unknown>) => {
  const p = (await rig.post('/api/proposals', req)).body;
  expect((await rig.post(`/api/proposals/${p.id}/approve`, {})).status).toBe(200);
  const r = await rig.post('/api/batches', { proposalIds: [p.id] });
  expect(r.status).toBe(201);
  return r.body.batch as string;
};
const nominal = (n: number, name = 'Ratio') => save({ kind: 'types', file: TYPES, name, nominal: n });
const price = (n: number) => save({ kind: 'market-price', className: 'orphan', price: n });
const state = async (q = '') => (await rig.get(`/api/export${q}`)).body;
const make = async (q = '') => rig.post('/api/export', { token: (await state(q)).token, ...(q ? { all: true } : {}) });
const all = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(join(dir, e.name)) : [join(dir, e.name)]));
const inside = (dir: string) => all(dir).map((f) => relative(dir, f).split('\\').join('/')).sort();
const short = (p: string) => p.replace('server-copy/', '');
const marksDir = () => join(rig.repo.root, '.git', 'refs', 'tags', 'studio-export');
const exportDir = () => join(rig.repo.root, 'studio', 'export');

describe('GET /api/export', () => {
  it('before any change: nothing to copy, all checks, no folder', async () => {
    rig = await makeRig();
    const s = await state();
    expect(s).toMatchObject({ since: { kind: 'none' }, files: [], blocked: false, latest: null });
    expect(s.checks).toHaveLength(8);
    expect(existsSync(exportDir())).toBe(false);
  });
  it('lists what changed since the start, and writes nothing', async () => {
    rig = await makeRig();
    const b = await nominal(30);
    const before = rig.repo.git('for-each-ref');
    const s = await state();
    expect(s.since).toMatchObject({ kind: 'first' });
    expect(s.files).toEqual([{ path: TYPES, name: short(TYPES), change: 'replace', oid: expect.any(String), batches: [b], undone: [], items: 1 }]);
    expect(rig.repo.git('for-each-ref')).toBe(before);
    expect(existsSync(exportDir())).toBe(false);
  });
});

describe('POST /api/export', () => {
  it('makes a new folder with only the changed files, byte for byte, laid out as in the working copy; the working copy and History are untouched', async () => {
    rig = await makeRig();
    await nominal(30); await price(77); await save({ kind: 'zone-delete', path: ZONE });
    const s = await state();
    const history = (await rig.get('/api/history')).body;
    const r = await make();
    expect(r.status).toBe(201);
    const l = r.body.latest;
    expect(l).toMatchObject({ id: 'E-0001', state: 'complete', problems: [], current: true, files: s.files.filter((f: any) => f.change !== 'delete').length, deletes: s.files.filter((f: any) => f.change === 'delete').map((f: any) => f.name) });
    expect(l.folder).toBe(join(exportDir(), 'E-0001'));
    expect(inside(l.folder)).toEqual(s.files.filter((f: any) => f.change !== 'delete').map((f: any) => f.name).sort());
    for (const p of [TYPES, MARKET]) expect(Buffer.compare(readFileSync(join(l.folder, short(p))), Buffer.from(rig.repo.read(p)))).toBe(0);
    expect(rig.repo.git('status', '--porcelain', '--untracked-files=all').split('\n').filter((x: string) => /export/.test(x))).toEqual([]);
    expect((await rig.get('/api/history')).body).toEqual(history);
    expect((await nominal(31))).toMatch(/^B-/); // saving still works afterwards
  });
  it('making the folder does not count as copied: the list stays, and a second one is a new folder', async () => {
    rig = await makeRig(); await nominal(30);
    await make();
    writeFileSync(join(exportDir(), 'E-0001', 'mine.txt'), 'x');
    const r = await make();
    expect(r.body.files).toHaveLength(1);
    expect(r.body.latest.id).toBe('E-0002');
    expect(existsSync(join(exportDir(), 'E-0001', 'mine.txt'))).toBe(true);
    expect(inside(join(exportDir(), 'E-0002'))).toEqual([short(TYPES)]);
  });
  it('never writes into a folder that is already there, whoever made it', async () => {
    rig = await makeRig(); await nominal(30);
    mkdirSync(join(exportDir(), 'E-0004'), { recursive: true }); mkdirSync(join(exportDir(), 'E-0006.part'));
    expect((await make()).body.latest.id).toBe('E-0007');
    expect(readdirSync(join(exportDir(), 'E-0004'))).toEqual([]);
  });
  it('refuses when the list on the screen is no longer the list, when there is nothing to copy, and without a token', async () => {
    rig = await makeRig();
    expect((await make()).body.error.code).toBe('nothing-to-export');
    await nominal(30);
    const { token } = await state();
    await price(77);
    const r = await rig.post('/api/export', { token });
    expect([r.status, r.body.error.code]).toEqual([409, 'plan-changed']);
    expect((await rig.post('/api/export', {})).status).toBe(400);
    expect(existsSync(exportDir())).toBe(false);
  });
  it('refuses while files were changed outside Studio, and says which', async () => {
    rig = await makeRig(); await nominal(30);
    rig.repo.write(MARKET, '{}');
    const s = await state();
    expect(s.blocked).toBe(true);
    const r = await rig.post('/api/export', { token: s.token });
    expect([r.status, r.body.error.code]).toEqual([409, 'export-blocked']);
    expect(r.body.error.message).toContain(MARKET);
    expect(existsSync(exportDir())).toBe(false);
  });
  it('refuses a changed file that cannot be read (committed by hand)', async () => {
    rig = await makeRig(); await nominal(30);
    rig.repo.write('server-copy/mods/broken.json', '{ "a": ');
    rig.repo.git('add', '-A', '--', 'server-copy'); rig.repo.git('commit', '-q', '-m', 'by hand');
    const r = await rig.post('/api/export', { token: (await state()).token });
    expect(r.body.error).toMatchObject({ code: 'export-blocked', message: expect.stringContaining('server-copy/mods/broken.json') });
  });
  it('leaves nothing behind when it fails half-way, and never says the folder is made', async () => {
    rig = await makeRig(); await nominal(30);
    const s = await state();
    // the blob to copy is gone from Git's store (a damaged repository): the list can still be made, the copy cannot
    const oid = s.files[0].oid as string; const obj = join(rig.repo.root, '.git', 'objects', oid.slice(0, 2), oid.slice(2));
    expect(existsSync(obj)).toBe(true); rmSync(obj, { force: true });
    const r = await rig.post('/api/export', { token: s.token });
    expect(r.status).toBeGreaterThanOrEqual(500);
    expect(readdirSync(exportDir()).filter((n) => n.startsWith('E-'))).toEqual([]);
    expect(rig.repo.git('tag', '--list', 'studio-export/*').trim()).toBe('');
  });
  it('refuses when studio/export is a file', async () => {
    rig = await makeRig(); await nominal(30);
    mkdirSync(join(rig.repo.root, 'studio'), { recursive: true }); writeFileSync(exportDir(), 'mine');
    expect((await make()).status).toBeGreaterThanOrEqual(400);
    expect(readFileSync(exportDir(), 'utf8')).toBe('mine');
    expect(statSync(exportDir()).isFile()).toBe(true);
  });
  it('refuses when studio/export is a link to another folder, and writes nothing through it (R-6)', async () => {
    rig = await makeRig(); await nominal(30);
    const target = join(rig.repo.root, 'elsewhere'); mkdirSync(target); mkdirSync(join(rig.repo.root, 'studio'), { recursive: true });
    symlinkSync(target, exportDir(), 'junction'); // a junction needs no special rights on Windows
    expect((await make()).status).toBeGreaterThanOrEqual(400);
    expect(readdirSync(target)).toEqual([]);
  });
  it('refuses while Git hides a server file from Studio: a change to it would not be seen (R-6)', async () => {
    rig = await makeRig(); await nominal(30);
    const token = (await state()).token;
    rig.repo.git('update-index', '--skip-worktree', '--', MARKET);
    expect((await rig.post('/api/export', { token })).status).toBeGreaterThanOrEqual(400);
    expect(existsSync(exportDir())).toBe(false);
  });
  it('removes the folder again when it cannot be written down in Git (R-6)', async () => {
    rig = await makeRig(); await nominal(30);
    const token = (await state()).token;
    const lock = join(rig.repo.root, '.git', 'refs', 'tags', 'studio-export'); mkdirSync(lock, { recursive: true }); writeFileSync(join(lock, 'E-0001-made.lock'), '');
    expect((await rig.post('/api/export', { token })).status).toBeGreaterThanOrEqual(500);
    expect(readdirSync(exportDir()).filter((n) => n.startsWith('E-'))).toEqual([]);
  });
});

describe('the folder on the disk is looked at every time (R-1)', () => {
  const folder = () => join(exportDir(), 'E-0001');
  const latest = async () => (await state()).latest;
  it('says what is missing, different or extra; files Windows adds by itself do not count', async () => {
    rig = await makeRig(); await nominal(30); await price(77); await make();
    writeFileSync(join(folder(), 'desktop.ini'), 'x'); writeFileSync(join(folder(), 'Thumbs.db'), 'x');
    expect(await latest()).toMatchObject({ state: 'complete', problems: [] });
    rmSync(join(folder(), short(MARKET))); writeFileSync(join(folder(), short(TYPES)), 'rubbish'); writeFileSync(join(folder(), 'mine.txt'), 'x');
    expect(await latest()).toMatchObject({ state: 'changed', problems: [`${short(MARKET)} is missing`, `${short(TYPES)} is not the same any more`, 'mine.txt was not put there by Studio'] });
  });
  it('a folder that is gone is "gone"; a file in its place is not the folder', async () => {
    rig = await makeRig(); await nominal(30); await make();
    rmSync(folder(), { recursive: true });
    expect(await latest()).toMatchObject({ state: 'gone' });
    writeFileSync(folder(), 'x');
    expect(await latest()).toMatchObject({ state: 'changed' });
  });
});

describe('POST /api/export/copied', () => {
  it('starts the next list from the copied folder, also after a restart', async () => {
    rig = await makeRig(); const b1 = await nominal(30);
    await make();
    const r = await rig.post('/api/export/copied', { id: 'E-0001' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ files: [], latest: null, since: { kind: 'copied', id: 'E-0001', after: b1, at: expect.stringMatching(/^\d{4}-/) } });
    const b2 = await price(77);
    await rig.restart();
    expect((await state()).files.map((f: any) => [f.path, f.batches])).toEqual([[MARKET, [b2]]]);
    expect((await state('?from=start')).files.map((f: any) => f.path).sort()).toEqual([MARKET, TYPES].sort());
  });
  it('changes saved after the folder was made stay on the list: only what was in the folder counts as copied', async () => {
    rig = await makeRig(); await nominal(30);
    await make(); await price(77);
    expect((await state()).latest).toMatchObject({ id: 'E-0001', current: false });
    await rig.post('/api/export/copied', { id: 'E-0001' });
    expect((await state()).files.map((f: any) => f.path)).toEqual([MARKET]);
  });
  it('a restore of an earlier state after copying puts the file back on the list, naming the undone batch', async () => {
    rig = await makeRig(); const b = await nominal(30);
    await make(); await rig.post('/api/export/copied', { id: 'E-0001' });
    expect((await rollBack(rig.post, `studio/${b}-before`)).status).toBe(201);
    expect((await state()).files).toMatchObject([{ path: TYPES, change: 'replace', batches: [], undone: [b] }]);
  });
  it('only the newest folder that is not yet copied can be marked', async () => {
    rig = await makeRig(); await nominal(30);
    expect((await rig.post('/api/export/copied', { id: 'E-0001' })).status).toBe(409);
    await make(); await make();
    expect((await rig.post('/api/export/copied', { id: 'E-0001' })).status).toBe(409);
    expect((await rig.post('/api/export/copied', { id: 'E-0002' })).status).toBe(200);
    expect((await rig.post('/api/export/copied', { id: 'E-0002' })).status).toBe(409);
    expect((await rig.post('/api/export/copied', { id: '../x' })).status).toBe(400);
  });
  it('the whole list again, made into a folder: it holds everything changed since the start', async () => {
    rig = await makeRig(); await nominal(30);
    await make(); await rig.post('/api/export/copied', { id: 'E-0001' }); await price(77);
    const r = await make('?from=start');
    expect(r.status).toBe(201);
    expect(inside(join(exportDir(), 'E-0002'))).toEqual([short(MARKET), short(TYPES)].sort());
  });
  it('a mark Studio cannot read stops with a message; the list never starts from a guess', async () => {
    rig = await makeRig(); await nominal(30);
    rig.repo.git('tag', 'studio-export/E-0001-copied', `HEAD:${TYPES}`);
    expect((await rig.get('/api/export')).status).toBe(503);
  });
  it.each([['empty', ''], ['zero bytes', '\0'.repeat(41)], ['an all-zero id', '0'.repeat(40) + '\n']])('a "copied" mark damaged by a power cut (%s), which Git leaves out of its list, still counts: its folder\'s own mark says what was copied (R-2)', async (_what, bytes) => {
    rig = await makeRig(); const b = await nominal(30); await make(); await rig.post('/api/export/copied', { id: 'E-0001' });
    writeFileSync(join(marksDir(), 'E-0001-copied'), bytes);
    await rollBack(rig.post, `studio/${b}-before`);
    expect(await state()).toMatchObject({ since: { kind: 'copied', id: 'E-0001' }, latest: null, files: [{ path: TYPES, undone: [b] }] });
    // and a later folder can be made and marked as usual
    expect((await make()).body.latest.id).toBe('E-0002');
    expect((await rig.post('/api/export/copied', { id: 'E-0002' })).body).toMatchObject({ files: [], since: { id: 'E-0002' } });
  });
  it('a damaged "copied" mark is read from its OWN folder, not another, and the time it was made is not made up (R-13, R-15)', async () => {
    rig = await makeRig(); await nominal(30); await make(); await rig.post('/api/export/copied', { id: 'E-0001' });
    await price(77); await make(); await rig.post('/api/export/copied', { id: 'E-0002' });
    writeFileSync(join(marksDir(), 'E-0002-copied'), '');
    expect(await state()).toMatchObject({ since: { id: 'E-0002', at: null }, files: [], latest: null });
    await save({ kind: 'zone-delete', path: ZONE }); await make();
    rmSync(join(marksDir(), 'E-0002-copied')); writeFileSync(join(marksDir(), 'E-0001-copied'), '');
    expect(await state()).toMatchObject({ since: { id: 'E-0001', at: null }, files: [{ path: MARKET }, { path: ZONE, change: 'delete' }] });
  });
  it('a damaged mark Studio cannot work out stops the list, names the file and says what to do (R-2)', async () => {
    rig = await makeRig(); await nominal(30); await make();
    const made = join(marksDir(), 'E-0001-made'); writeFileSync(made, '');
    const r = await rig.get('/api/export');
    expect(r.status).toBe(503);
    expect(r.body.error.message).toContain(made);
    rmSync(made); // the way out it names
    expect(await state()).toMatchObject({ latest: null, files: [{ path: TYPES }] });
    writeFileSync(join(marksDir(), 'E-0001-copied'), ''); // copied, but what the folder held is not known
    expect((await rig.get('/api/export')).status).toBe(503);
  });
  it('a mark whose Git object is gone, and a mark that cannot be written, are said in plain words (R-11)', async () => {
    rig = await makeRig(); await nominal(30); await make();
    writeFileSync(join(marksDir(), 'E-0001-copied.lock'), '');
    const w = await rig.post('/api/export/copied', { id: 'E-0001' });
    expect(w.body.error).toMatchObject({ code: 'export-failed', message: expect.stringMatching(/could not write down that E-0001 was copied.*Try again.*\.lock/s) });
    rmSync(join(marksDir(), 'E-0001-copied.lock'));
    const oid = rig.repo.git('rev-parse', 'refs/tags/studio-export/E-0001-made').trim(); rmSync(join(rig.repo.root, '.git', 'objects', oid.slice(0, 2), oid.slice(2)), { force: true });
    expect((await rig.get('/api/export')).body.error).toMatchObject({ code: 'history-unavailable', message: expect.stringMatching(/^Studio cannot tell what was copied to the server/) });
  });
  it('files moved out of the folder: marking that folder keeps a later change on the list, also after a restore (R-8, R-9)', async () => {
    rig = await makeRig(); const b = await nominal(30); await make(); rmSync(join(exportDir(), 'E-0001'), { recursive: true });
    await price(77);
    expect((await rig.post('/api/export/copied', { id: 'E-0001' })).body.files.map((f: any) => f.path)).toEqual([MARKET]);
    await rollBack(rig.post, `studio/${b}-before`);
    expect((await state()).files.map((f: any) => f.path)).toEqual([TYPES]);
  });
  it('History and restores do not see the marks', async () => {
    rig = await makeRig(); await nominal(30); await make(); await rig.post('/api/export/copied', { id: 'E-0001' });
    expect((await rig.get('/api/history')).body.snapshots.map((s: any) => s.tag).every((t: string) => t.startsWith('studio/'))).toBe(true);
  });
});
