// X1: the export folder and the "I've copied them" mark, through the real HTTP service on a throw-away repo with SYNTHETIC files.
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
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
/** Makes the folder; a folder still waiting is answered with "No, or only part of it" (Codex X-7), unless `answer` says otherwise. */
const make = async (q = '', answer?: { notCopied?: string }) => { const s = await state(q); return rig.post('/api/export', { token: s.token, ...(q ? { all: true } : {}), ...(answer ?? (s.latest ? { notCopied: s.latest.id } : {})) }); };
const copied = async (id: string) => (await rig.post('/api/export/copied', { id })).body;
const paths = (s: any) => s.files.map((f: any) => f.path);
const all = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(join(dir, e.name)) : [join(dir, e.name)]));
const inside = (dir: string) => all(dir).map((f) => relative(dir, f).split('\\').join('/')).sort();
const short = (p: string) => p.replace('server-copy/', '');
const marksDir = () => join(rig.repo.root, '.git', 'refs', 'tags', 'studio-export');
const twinDir = () => join(rig.repo.root, '.git', 'refs', 'studio-export');
const exportDir = () => join(rig.repo.root, 'studio', 'export');
/** Studio's own words: none of Git's, and no command. When one file is in the way, its full path. */
const plain = (message: string, names?: string) => {
  const slashes = (t: string) => t.split('\\').join('/'); const said = slashes(message);
  const named = names && slashes(realpathSync.native(names)); // Windows may give the temporary folder a short name (RUNNER~1); Git gives the long one
  if (named) expect(said).toContain(`(the file ${named} is in the way`);
  expect(named ? said.replace(named, '') : said).not.toMatch(/\bgit [a-z-]+|fatal|error:|refs\/|exit \d|Another git process/);
};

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
  it.each(['before the first change', 'after everything was copied'])('F-481: also when nothing is on the list, %s: then it does not say that no server file has changed', async (when) => {
    rig = await makeRig(); if (when.startsWith('after')) { await nominal(30); await copied((await make()).body.latest.id); }
    rig.repo.write(MARKET, '{}');
    const s = await state(); expect(s).toMatchObject({ files: [], blocked: true });
    const r = await rig.post('/api/export', { token: s.token });
    expect([r.status, r.body.error.code]).toEqual([409, 'export-blocked']);
    expect(r.body.error.message).toContain(MARKET); expect(r.body.error.message).not.toContain('nothing to copy');
  });
  it('refuses a changed file that cannot be read (committed by hand)', async () => {
    rig = await makeRig(); await nominal(30);
    rig.repo.write('server-copy/mods/broken.json', '{ "a": ');
    rig.repo.git('add', '-A', '--', 'server-copy'); rig.repo.git('commit', '-q', '-m', 'by hand');
    const r = await rig.post('/api/export', { token: (await state()).token });
    expect(r.body.error).toMatchObject({ code: 'export-blocked', message: expect.stringContaining('server-copy/mods/broken.json') });
  });
  it('refuses when Git keeps other bytes than the working copy has, though Git itself sees no change; a folder made before is then not called identical either (Codex X-1 of 23 Dec)', async () => {
    rig = await makeRig();
    await nominal(31);
    const folder = (await make()).body.latest;
    expect(folder).toMatchObject({ state: 'complete', current: true });
    const working = rig.repo.read(TYPES);
    rig.repo.write('.gitattributes', '*.xml text eol=crlf\n');
    rig.repo.git('add', '--renormalize', '.'); rig.repo.git('commit', '-q', '-m', 'normalise');
    expect(rig.repo.git('status', '--porcelain', '--', 'server-copy').trim()).toBe('');
    expect(Buffer.from(rig.repo.read(TYPES)).equals(Buffer.from(working))).toBe(true); // the file itself was not touched: only Git's copy is different now
    const s = await state();
    expect(s.blocked).toBe(true);
    expect(s.checks.find((c: any) => c.id === 'other-bytes')).toMatchObject({ level: 'fix', items: [{ path: TYPES, detail: expect.stringContaining('.gitattributes') }] });
    const r = await make();
    expect(r.status).toBe(409);
    expect(r.body.error).toMatchObject({ code: 'export-blocked', message: expect.stringContaining(TYPES) });
    expect(readdirSync(exportDir()).filter((f) => f.startsWith('E-'))).toEqual(['E-0001']);
    rig.repo.write('.gitattributes', '* -text\n'); rig.repo.git('add', '-A', '--', '.gitattributes', 'server-copy'); rig.repo.git('add', '--renormalize', '.'); rig.repo.git('commit', '-q', '-m', 'and back');
    expect(await state()).toMatchObject({ blocked: false, latest: { id: 'E-0001', state: 'complete', current: true } });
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
    expect(rig.repo.git('for-each-ref', 'refs/tags/studio-export', 'refs/studio-export').trim()).toBe('');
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
    expect((await rig.get('/api/export')).status).toBeGreaterThanOrEqual(400); // nor is anything called identical (Codex X-13)
  });
  it('when Git cannot answer at all, that is said in plain words (S6-3)', async () => {
    rig = await makeRig(); await nominal(30);
    const config = join(rig.repo.root, '.git', 'config'); const was = readFileSync(config);
    writeFileSync(config, '[broken');
    const e = (await rig.get('/api/export')).body.error; writeFileSync(config, was);
    expect(e.code).toMatch(/^(git-failed|history-unavailable)$/); expect(e.message).toMatch(/^Studio .*Nothing was changed/s); plain(e.message);
  });
  it('names the right lock file when the folder has an apostrophe in its name (T6-2)', async () => {
    const was = { TMPDIR: process.env.TMPDIR, TEMP: process.env.TEMP, TMP: process.env.TMP };
    const home = mkdtempSync(join(tmpdir(), "studio-Ed's rv6-"));
    try {
      Object.assign(process.env, { TMPDIR: home, TEMP: home, TMP: home });
      try { rig = await makeRig(); } finally { for (const [k, v] of Object.entries(was)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
      expect(rig.repo.root).toContain("Ed's rv6");
      await nominal(30); const token = (await state()).token;
      mkdirSync(marksDir(), { recursive: true }); const lock = join(marksDir(), 'E-0001-made.lock'); writeFileSync(lock, '');
      const said = (await rig.post('/api/export', { token })).body.error.message;
      plain(said, lock);
    } finally { await rig.cleanup(); rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
  });
  it('removes the folder again when it cannot be written down in Git (R-6)', async () => {
    rig = await makeRig(); await nominal(30);
    const token = (await state()).token;
    const lock = join(rig.repo.root, '.git', 'refs', 'tags', 'studio-export'); mkdirSync(lock, { recursive: true }); writeFileSync(join(lock, 'E-0001-made.lock'), '');
    const r = await rig.post('/api/export', { token });
    expect(r.body.error).toMatchObject({ code: 'export-failed', message: expect.stringMatching(/^The export folder could not be made .*Your working copy was not changed\. Try again/s) });
    plain(r.body.error.message, join(lock, 'E-0001-made.lock')); expect(r.body.error.message).toContain('close Studio, delete that file, and start Studio again');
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
  // Every mark is kept in two places in Git and says in itself what it is and which files it holds, so one lost or damaged copy is never a guess (Codex X-2, X-6)
  const copiedThenRestored = async () => {
    rig = await makeRig(); const b = await nominal(30); await make(); await rig.post('/api/export/copied', { id: 'E-0001' });
    await rollBack(rig.post, `studio/${b}-before`);
    return b;
  };
  it.each([marksDir, twinDir].flatMap((dir, i) => ([['is gone', null], ['is empty', ''], ['holds zero bytes', '\0'.repeat(41)], ['holds an all-zero id', '0'.repeat(40) + '\n']] as const).map(([what, bytes]) => [i ? 'second' : 'first', what, bytes, dir] as const)))('the %s copy of a "copied" mark %s: the other one still says what was copied, and the restored file stays on the list (X-2, R-2)', async (_which, _what, bytes, dir) => {
    const b = await copiedThenRestored(); const was = await state();
    expect(was).toMatchObject({ since: { kind: 'copied', id: 'E-0001' }, latest: null, files: [{ path: TYPES, undone: [b] }] });
    const f = join(dir(), 'E-0001-copied'); if (bytes === null) rmSync(f); else writeFileSync(f, bytes);
    expect(await state()).toEqual(was);
    // and a later folder can be made and marked as usual
    expect((await make()).body.latest.id).toBe('E-0002');
    expect((await rig.post('/api/export/copied', { id: 'E-0002' })).body).toMatchObject({ files: [], since: { id: 'E-0002' } });
  });
  it('both copies of a "copied" mark damaged: no list, the files named, and a way out that keeps the restored file on the list (R-2)', async () => {
    await copiedThenRestored();
    const both = [marksDir(), twinDir()].map((d) => join(d, 'E-0001-copied')); for (const f of both) writeFileSync(f, '');
    const r = await rig.get('/api/export');
    expect(r.status).toBe(503);
    for (const f of both) { expect(r.body.error.message).toContain(f); rmSync(f); }
    expect((await state()).latest).toMatchObject({ id: 'E-0001' });
    expect((await rig.post('/api/export/copied', { id: 'E-0001' })).body.files.map((f: any) => f.path)).toEqual([TYPES]);
  });
  it('both copies of a "copied" mark gone: Studio asks again about that folder, and its files stay on the list until it is answered (X-2)', async () => {
    await copiedThenRestored();
    for (const d of [marksDir(), twinDir()]) rmSync(join(d, 'E-0001-copied'));
    expect(await state()).toMatchObject({ latest: { id: 'E-0001', current: false }, files: [{ path: TYPES }] });
    expect(paths(await copied('E-0001'))).toEqual([TYPES]);
  });
  it('every mark holds all Studio knew when it was made, so older marks that are lost or damaged change nothing (X-2)', async () => {
    await copiedThenRestored(); await price(77); await make(); const was = await state();
    expect(paths(was)).toEqual([MARKET, TYPES]);
    for (const d of [marksDir(), twinDir()]) { rmSync(join(d, 'E-0001-copied')); writeFileSync(join(d, 'E-0001-made'), ''); }
    expect(await state()).toEqual(was);
    expect(was.since).toMatchObject({ kind: 'copied', id: 'E-0001', at: expect.stringMatching(/^\d{4}-/) });
  });
  it('marks that Git has packed into one file count as well, also when an empty file stands in front of one', async () => {
    await copiedThenRestored(); const was = await state();
    rig.repo.git('pack-refs', '--all', '--prune');
    expect(existsSync(join(marksDir(), 'E-0001-copied'))).toBe(false);
    expect(await state()).toEqual(was);
    mkdirSync(marksDir(), { recursive: true }); writeFileSync(join(marksDir(), 'E-0001-copied'), '');
    expect(await state()).toEqual(was);
  });
  it('something else at the name of a "copied" mark never counts as copied: the folder\'s own "made" mark, an empty folder (X-6)', async () => {
    rig = await makeRig(); await nominal(30); await make();
    const at = join(marksDir(), 'E-0001-copied');
    writeFileSync(at, readFileSync(join(marksDir(), 'E-0001-made')));
    expect((await rig.get('/api/export')).status).toBe(503);
    rmSync(at); mkdirSync(at);
    expect((await rig.get('/api/export')).status).toBe(503);
    rmSync(at, { recursive: true });
    expect(await state()).toMatchObject({ since: { kind: 'first' }, files: [{ path: TYPES }], latest: { id: 'E-0001' } });
  });
  it('a damaged "made" mark: the other copy is used; with both damaged the list stops and says what to do, unless that folder was copied', async () => {
    rig = await makeRig(); await nominal(30); await make();
    const both = [marksDir(), twinDir()].map((d) => join(d, 'E-0001-made'));
    writeFileSync(both[0]!, ''); expect((await state()).latest).toMatchObject({ id: 'E-0001', state: 'complete' });
    writeFileSync(both[1]!, '');
    const r = await rig.get('/api/export');
    expect(r.status).toBe(503);
    for (const f of both) { expect(r.body.error.message).toContain(f); rmSync(f); } // the way out it names
    expect(await state()).toMatchObject({ latest: null, files: [{ path: TYPES }] });
    expect((await make()).body.latest.id).toBe('E-0002');
    await rig.post('/api/export/copied', { id: 'E-0002' });
    for (const d of [marksDir(), twinDir()]) writeFileSync(join(d, 'E-0002-made'), '');
    expect(await state()).toMatchObject({ since: { id: 'E-0002' }, files: [] });
  });
  it('a mark whose Git object is gone, and a mark that cannot be written, are said in plain words (R-11)', async () => {
    rig = await makeRig(); await nominal(30); await make();
    for (const d of [marksDir(), twinDir()]) {
      const lock = join(d, 'E-0001-copied.lock'); writeFileSync(lock, '');
      const w = await rig.post('/api/export/copied', { id: 'E-0001' });
      expect(w.body.error).toMatchObject({ code: 'export-failed', message: expect.stringMatching(/could not write down that E-0001 was copied.*Try again/s) });
      plain(w.body.error.message, lock);
      expect((await state()).since).toMatchObject({ kind: 'first' }); // neither copy was written
      rmSync(lock);
    }
    const oid = rig.repo.git('rev-parse', 'refs/tags/studio-export/E-0001-made').trim(); rmSync(join(rig.repo.root, '.git', 'objects', oid.slice(0, 2), oid.slice(2)), { force: true });
    const gone = (await rig.get('/api/export')).body.error;
    expect(gone).toMatchObject({ code: 'history-unavailable', message: expect.stringMatching(/^Studio cannot tell what was copied to the server/) });
    plain(gone.message);
  });
  it('a restored file stays on the list until a folder that holds it is copied: also after "everything since the start", which holds it too (X-1)', async () => {
    const b = await copiedThenRestored(); await price(77);
    expect((await state()).files.map((f: any) => [f.path, f.undone])).toEqual([[MARKET, []], [TYPES, [b]]]);
    expect((await state('?from=start')).files.map((f: any) => f.path)).toEqual([MARKET, TYPES]);
    const r = await make('?from=start');
    expect(inside(join(exportDir(), 'E-0002'))).toEqual([short(MARKET), short(TYPES)].sort());
    expect(readFileSync(join(exportDir(), 'E-0002', short(TYPES)))).toEqual(Buffer.from(rig.repo.read(TYPES)));
    expect(r.body.latest.id).toBe('E-0002');
    expect((await rig.post('/api/export/copied', { id: 'E-0002' })).body.files).toEqual([]);
  });
  it('a copy the owner made but did not write down, then a restore: the file stays on the list, and Studio asks before it makes another folder (X-7)', async () => {
    rig = await makeRig(); const b = await nominal(30); await make(); // copied by hand here, nothing pressed
    await rollBack(rig.post, `studio/${b}-before`);
    expect((await state()).files).toMatchObject([{ path: TYPES, undone: [b] }]);
    await price(77);
    expect(paths(await state())).toEqual([MARKET, TYPES]);
    for (const answer of [{}, { notCopied: 'E-0002' }]) {
      const r = await make('', answer);
      expect([r.status, r.body.error.code]).toEqual([409, 'answer-needed']);
      expect(r.body.error.message).toMatch(/Did you copy E-0001 to your server\?/);
    }
    expect(readdirSync(exportDir()).filter((n) => n.startsWith('E-'))).toEqual(['E-0001']);
    // "No, or only part of it": the new folder holds the restored file too, so copying it puts the server right either way
    expect((await make('', { notCopied: 'E-0001' })).status).toBe(201);
    expect(inside(join(exportDir(), 'E-0002'))).toEqual([short(MARKET), short(TYPES)].sort());
    expect(paths(await copied('E-0002'))).toEqual([]);
  });
  it('the other answer, "Yes": what the folder held counts as copied, and only what the server still needs is left (X-7)', async () => {
    rig = await makeRig(); const b = await nominal(30); await make(); await price(77);
    expect(paths(await copied('E-0001'))).toEqual([MARKET]);
    await rollBack(rig.post, `studio/${b}-before`); // undoes the price as well: the server only has the old nominal wrong
    expect((await state()).files).toMatchObject([{ path: TYPES, undone: [b] }]);
  });
  it('files copied with different folders are all remembered: a restore to the start puts every one of them back on the list (review S-3)', async () => {
    rig = await makeRig(); const b = await nominal(30); await make(); await copied('E-0001');
    await price(77); await make(); await copied('E-0002');
    await rollBack(rig.post, `studio/${b}-before`);
    expect(paths(await state())).toEqual([MARKET, TYPES]);
  });
  it('a new file that was copied and is then restored away has to be deleted on the server (review S-3)', async () => {
    rig = await makeRig(); await nominal(30); const NEW = 'server-copy/mods/New.json';
    rig.repo.write(NEW, '{}'); rig.repo.git('add', '-A', '--', 'server-copy'); rig.repo.git('commit', '-q', '-m', 'by hand');
    await make(); await copied('E-0001');
    rig.repo.git('rm', '-q', '--', NEW); rig.repo.git('commit', '-q', '-m', 'by hand');
    expect((await state()).files).toMatchObject([{ path: NEW, change: 'delete', oid: null }]);
  });
  it('two good marks of one name that say different things, or a damaged one that Git keeps only in its packed list: Studio stops, it does not choose', async () => {
    rig = await makeRig(); await nominal(30); await make(); await copied('E-0001');
    const other = rig.repo.git('cat-file', 'tag', 'refs/studio-export/E-0001-copied').replace(/"files":\[\[/, '"files":[["server-copy/x",null],[');
    writeFileSync(join(rig.repo.root, 'tag.txt'), other);
    const oid = rig.repo.git('hash-object', '-t', 'tag', '-w', 'tag.txt').trim(); rmSync(join(rig.repo.root, 'tag.txt'));
    rig.repo.git('update-ref', 'refs/studio-export/E-0001-copied', oid);
    expect((await rig.get('/api/export')).status).toBe(503);
    rig.repo.git('update-ref', 'refs/studio-export/E-0001-copied', 'refs/tags/studio-export/E-0001-copied');
    expect((await state()).files).toEqual([]);
    rig.repo.git('pack-refs', '--all', '--prune');
    const packed = join(rig.repo.root, '.git', 'packed-refs');
    writeFileSync(packed, readFileSync(packed, 'utf8').replace(/^[0-9a-f]{40}( refs\/\S*studio-export\/E-0001-copied)$(\n\^.*)?/gm, `${'1'.repeat(40)}$1`));
    const r = await rig.get('/api/export');
    expect(r.status).toBe(503);
    expect(r.body.error.message).toMatch(/^Studio cannot tell what was copied to the server/);
  });
  it('the check of the tier and category list does not call a file changed that is only listed because an earlier folder held it (review S-4)', async () => {
    rig = await makeRig(); await nominal(30); const LIMITS = 'server-copy/mpmissions/empty.deerisle/cfglimitsdefinition.xml';
    const limits = (s: any) => s.checks.find((c: any) => c.id === 'limits-untouched').level;
    rig.repo.write(LIMITS, '<lists/>'); rig.repo.git('add', '-A', '--', 'server-copy'); rig.repo.git('commit', '-q', '-m', 'by hand');
    expect(limits(await state())).toBe('look');
    await make(); await copied('E-0001');
    expect(limits(await state())).toBe('ok');
    await make('?from=start'); // E-0002 holds it again, and nobody said it was copied: it was changed, so it is not called untouched (re-check V-2)
    expect((await state()).files.find((f: any) => f.path === LIMITS)).toMatchObject({ again: 'unsure' });
    expect(limits(await state())).toBe('look');
    await copied('E-0002');
    rig.repo.git('rm', '-q', '--', LIMITS); rig.repo.git('commit', '-q', '-m', 'by hand');
    expect(limits(await state())).toBe('look');
    await make(); await copied('E-0003');
    const s = await state('?from=start');
    expect(s.files.find((f: any) => f.path === LIMITS)).toMatchObject({ change: 'delete', again: 'same' });
    expect(limits(s)).toBe('ok');
    await make('?from=start'); // not answered: it is as it was at the start, so it is not called changed (re-check W-2)
    const waiting = await state();
    expect(waiting.files.find((f: any) => f.path === LIMITS)).toMatchObject({ again: 'unsure', asAtStart: true });
    expect(limits(waiting)).toBe('ok');
  });
  it('"No" about a folder made from "everything since the start" keeps its files on the list too, though Studio knows of no change in them (re-check T-1)', async () => {
    rig = await makeRig(); await nominal(30); await make(); await copied('E-0001');
    await make('?from=start'); // E-0002 holds the types file again; the owner copies it after changing it, or only in part
    expect((await state()).files).toMatchObject([{ path: TYPES, change: 'replace', again: 'unsure' }]);
    await price(77);
    expect((await make('', { notCopied: 'E-0002' })).status).toBe(201);
    expect(inside(join(exportDir(), 'E-0003'))).toEqual([short(MARKET), short(TYPES)].sort());
    expect(paths(await state())).toEqual([MARKET, TYPES]); // also while E-0003 waits
    await make(); expect(paths(await state())).toEqual([MARKET, TYPES]);
    expect(paths(await copied('E-0004'))).toEqual([]);
  });
  it('several folders, copied or not, with restores in between: nothing drops off before a folder with the right bytes is copied', async () => {
    rig = await makeRig(); const b1 = await nominal(30); await make(); await copied('E-0001');
    await price(77); await make(); // E-0002: not copied
    await rollBack(rig.post, `studio/${b1}-before`);
    expect(paths(await state())).toEqual([MARKET, TYPES]);
    await make(); // E-0003 holds both, as they were at the start
    expect(paths(await state())).toEqual([MARKET, TYPES]);
    expect(paths(await copied('E-0003'))).toEqual([]);
    await rig.restart();
    expect(paths(await state())).toEqual([]);
    // the whole list again names every file that was ever in a folder, also when nothing differs any more: the way back from any wrong answer
    expect((await state('?from=start')).files).toMatchObject([{ path: MARKET, again: 'same' }, { path: TYPES, again: 'same' }]);
  });
  it('new and deleted files are remembered by file as well: deleted and copied, then restored, is a new file for the server; and the other way round', async () => {
    rig = await makeRig(); const b = await save({ kind: 'zone-delete', path: ZONE }); await make(); await rig.post('/api/export/copied', { id: 'E-0001' });
    await rollBack(rig.post, `studio/${b}-before`);
    expect((await state()).files).toMatchObject([{ path: ZONE, change: 'new' }]);
    expect((await state('?from=start')).files).toMatchObject([{ path: ZONE, change: 'new' }]);
    await make(); await rig.post('/api/export/copied', { id: 'E-0002' });
    expect((await state()).files).toEqual([]);
    await save({ kind: 'zone-delete', path: ZONE });
    expect((await state()).files).toMatchObject([{ path: ZONE, change: 'delete' }]);
  });
  it('a long list is written down whole (more than a Windows command line can hold)', async () => {
    rig = await makeRig(); await nominal(30);
    for (let i = 0; i < 400; i++) rig.repo.write(`server-copy/mods/A long folder name for number ${i}/config file.xml`, `<a n="${i}"/>`);
    rig.repo.git('add', '-A', '--', 'server-copy'); rig.repo.git('commit', '-q', '-m', 'by hand');
    expect((await make()).status).toBe(201);
    expect((await rig.post('/api/export/copied', { id: 'E-0001' })).body.files).toEqual([]);
  }, 240_000); // 400 files: about 5 s on Linux, 21 to over 60 on GitHub's Windows machine (F-295; the owner's yes, 25 Dec 2026)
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
