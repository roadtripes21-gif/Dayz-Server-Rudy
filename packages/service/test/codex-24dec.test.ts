// The Studio findings of the Codex review of 24 Dec 2026 that live in the service. SYNTHETIC files in a throw-away repo, through the real HTTP service.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { makeRig, TYPES, ZONE, type Rig } from './api-helpers';
import { readLedger } from '../src/index';
import { gives } from './gives';

/** A folder that another program closes just when Export looks whether a file is gone (that look asks for the names only; the checks before it ask for more). */
const shut = vi.hoisted(() => ({ dir: '', /** A folder that no look at all can read. */ never: '', /** Called once, after that look at `seen` was answered. */ seen: '', next: null as (() => void) | null }));
vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>();
  const readdir = (async (dir: string, ...more: unknown[]) => { if ((shut.dir && dir === shut.dir && !more.length) || (shut.never && dir === shut.never)) throw Object.assign(new Error('EACCES'), { code: 'EACCES', path: dir }); const names = await (real.readdir as any)(dir, ...more); if (shut.next && dir === shut.seen && !more.length) { const go = shut.next; shut.next = null; go(); } return names; }) as typeof real.readdir;
  return { ...real, readdir, default: { ...real, readdir } };
});

let rig: Rig; const copies: string[] = [];
afterEach(async () => { shut.dir = ''; shut.never = ''; shut.next = null; await rig?.cleanup(); while (copies.length) rmSync(copies.pop()!, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
const t = (name: string, nominal: number, min: number) => `  <type name="${name}">\r\n    <nominal>${nominal}</nominal>\r\n    <min>${min}</min>\r\n    <category name="alpha"/>\r\n  </type>\r\n`;
const doc = (...e: string[]) => '<types>\r\n' + e.join('') + '</types>';
const commit = (message = 'by hand') => { rig.repo.git('add', '-A', '--', 'server-copy', ...(existsSync(full('studio')) ? ['studio'] : [])); rig.repo.git('commit', '-q', '-m', message); };
const save = async (req: Record<string, unknown>) => {
  const p = await rig.post('/api/proposals', req); expect(p.status, JSON.stringify(p.body)).toBe(201);
  expect((await rig.post(`/api/proposals/${p.body.id}/approve`, {})).status).toBe(200);
  const r = await rig.post('/api/batches', { proposalIds: [p.body.id] }); expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.batch as string;
};
const percent = (n: number, file = TYPES) => save({ kind: 'types-percent', file, category: 'alpha', percent: n });
const start = async (xml: string) => { rig = await makeRig(); rig.repo.write(TYPES, xml); commit('fixture'); };
const list = async () => (await rig.get('/api/export')).body;
const types = async (file = TYPES) => (await rig.get(`/api/types?file=${encodeURIComponent(file)}`)).body;
const full = (rel: string) => join(rig.repo.root, rel);

describe('X-2: Export asks the owner to delete a file only when it is proven gone from the working copy', () => {
  const check = (s: any) => s.checks.find((c: any) => c.id === 'not-gone');
  const OTHER = 'server-copy/mpmissions/empty.deerisle/db/new_types.xml';
  /** A loot file beside the map's own: without its own db/types.xml a map is not whole, and Export stops for that as well (D-053). */
  const MORE = 'server-copy/mpmissions/empty.deerisle/db/more_types.xml'; const startMore = async (xml: string) => { await start(doc(t('Own', 1, 1))); rig.repo.write(MORE, xml); commit('fixture'); };
  /** The same in a folder of its own, which goes with it. */
  const DEEP = 'server-copy/mpmissions/empty.deerisle/more/deep_types.xml'; const startDeep = async (xml: string) => { await start(doc(t('Own', 1, 1))); rig.repo.write(DEEP, xml); commit('fixture'); };
  it('a file that is still there, but that Git was told to ignore, is not called deleted: no folder is made, and the reason names the file', async () => {
    await startMore(doc(t('A', 10, 5), t('B', 20, 10)));
    await percent(120, MORE);
    rig.repo.write('.gitignore', `/${MORE}\n`); rig.repo.git('rm', '-q', '--cached', '--', MORE);
    rig.repo.write(OTHER, doc(t('C', 1, 1))); rig.repo.git('add', '-A'); rig.repo.git('commit', '-q', '-m', 'ignored');
    const s = await list();
    expect(s.files.map((f: any) => [f.path, f.change])).toEqual([[MORE, 'delete'], [OTHER, 'new']]);
    expect(existsSync(full(MORE))).toBe(true);
    expect(s.blocked).toBe(true);
    expect(check(s)).toMatchObject({ level: 'fix', items: [{ path: MORE, detail: expect.stringContaining('still in your working copy') }] });
    const r = await rig.post('/api/export', { token: s.token });
    expect(r.status).toBe(409); expect(r.body.error.message).toContain(MORE);
    // once it is really gone, the same list is fine
    rmSync(full(MORE));
    const after = await list();
    expect(after.blocked).toBe(false); expect(check(after)).toBeUndefined();
    expect((await rig.post('/api/export', { token: after.token, deletes: gives(after) })).body.latest.deletes).toEqual([MORE.replace('server-copy/', '')]);
  });
  it('a file that is still there under other capitals counts as still there', async () => {
    await startDeep(doc(t('A', 10, 5)));
    await percent(120, DEEP);
    rig.repo.write('.gitignore', `/${dirname(DEEP)}/\n`); rig.repo.git('rm', '-q', '--cached', '--', DEEP); rig.repo.git('add', '.gitignore'); rig.repo.git('commit', '-q', '-m', 'ignored');
    const caps = DEEP.replace('types', 'Types'); renameSync(full(DEEP), full(caps));
    expect(check(await list())).toMatchObject({ items: [{ path: DEEP, detail: expect.stringContaining(caps) }] });
  });
  it('a file that Windows still lists for a moment after it was deleted is looked at once more, and is then no reason to stop', async () => {
    await startMore(doc(t('A', 10, 5), t('B', 20, 10)));
    await percent(120, MORE);
    rig.repo.write('.gitignore', `/${MORE}\n`); rig.repo.git('rm', '-q', '--cached', '--', MORE); rig.repo.git('add', '.gitignore'); rig.repo.git('commit', '-q', '-m', 'ignored');
    shut.seen = dirname(full(MORE)); shut.next = () => rmSync(full(MORE));
    const s = await list(); expect(shut.next).toBeNull(); expect(existsSync(full(MORE))).toBe(false);
    expect(check(s)).toBeUndefined(); expect(s.blocked).toBe(false);
  });
  it('nor does Studio say then that nothing was changed outside it', async () => {
    await startMore(doc(t('A', 10, 5)));
    await percent(120, MORE);
    expect((await list()).checks[0]).toMatchObject({ id: 'outside', level: 'ok' });
    rig.repo.write('.gitignore', `/${MORE}\n`); rig.repo.git('rm', '-q', '--cached', '--', MORE); rig.repo.git('add', '.gitignore'); rig.repo.git('commit', '-q', '-m', 'ignored');
    const s = await list();
    expect(s.checks[0].id).toBe('not-gone'); expect(s.checks.some((c: any) => c.id === 'outside')).toBe(false);
  });
  it.each(['mpmissions/empty.deerisle/db', 'mpmissions/empty.deerisle', 'mpmissions'])('the folder %s cannot be read: that is no word about a file that is gone, there is no list, and nothing tells him to repair anything (D-053; Codex, 30 December)', async (dir) => {
    await start(doc(t('A', 10, 5))); await percent(120); const good = await list(); expect(good.blocked).toBe(false);
    shut.never = full(`server-copy/${dir}`); const r = await rig.get('/api/export'); expect([r.status, r.body.error.code]).toEqual([409, 'external-change']);
    expect(r.body.error.message).toBe(`Studio could not look into server-copy/${dir} (EACCES), so it cannot tell what is in it. That does not mean that anything is gone. Nothing was changed. Another program may be using it: close that, and check again.`);
    const no = await rig.post('/api/export', { token: good.token, deletes: [] }); expect(no.status).toBe(409); expect(existsSync(full('studio/export'))).toBe(false); shut.never = ''; expect(await list()).toEqual(good); 
  });
  it.each(['gone', 'gone, and that is saved in Git'])('the whole working copy is %s: Export says that it stopped and to leave the rest, and there is no list', async (how) => {
    await start(doc(t('A', 10, 5))); await percent(120); renameSync(full('server-copy'), full('aside')); if (how !== 'gone') { rig.repo.git('rm', '-rq', '--cached', 'server-copy'); rig.repo.git('commit', '-q', '-m', 'gone'); }
    const r = await rig.get('/api/export'); expect([r.status, r.body.error.code]).toEqual([409, 'external-change']); expect(r.body.error.message).toMatch(/^Export has stopped: Studio could not find the folder server-copy, .* Leave everything else where it is, and do not go back in History\. Ask Claude/);
    expect((await rig.post('/api/export', { token: 'x', deletes: [] })).status).toBe(409); expect(existsSync(full('studio/export'))).toBe(false);
  });
  it('a folder that cannot be read proves nothing: the file in it is not called deleted', async () => {
    await startDeep(doc(t('A', 10, 5)));
    await percent(120, DEEP);
    rig.repo.git('rm', '-q', '--', DEEP); rig.repo.git('commit', '-q', '-m', 'gone');
    expect((await list()).blocked).toBe(false);
    mkdirSync(dirname(full(DEEP)), { recursive: true }); shut.dir = dirname(full(DEEP));
    const s = await list();
    expect(s.blocked).toBe(true); expect(check(s)).toMatchObject({ level: 'fix', items: [{ path: DEEP, detail: 'Studio could not look whether this file is really gone (EACCES).' }] });
  });
  it('a file that only got other capitals, saved in Git, is on the list under its new name and stops nothing', async () => {
    await start(doc(t('A', 10, 5)));
    await percent(120);
    const caps = TYPES.replace('types', 'Types'); rig.repo.git('mv', '-f', TYPES, caps); rig.repo.git('commit', '-q', '-m', 'capitals');
    const s = await list();
    expect(s.files.map((f: any) => [f.path, f.change]).sort()).toEqual([[caps, 'new'], [TYPES, 'delete']].sort());
    expect(check(s)).toBeUndefined(); expect(s.blocked).toBe(false);
  });
  it('a zone Studio itself deleted is gone, also when its folder went with it', async () => {
    rig = await makeRig();
    await save({ kind: 'zone-delete', path: ZONE });
    rmSync(full(dirname(ZONE)), { recursive: true, force: true });
    const s = await list();
    expect(s.files).toMatchObject([{ path: ZONE, change: 'delete' }]); expect(s.blocked).toBe(false);
  });
});

describe('X-6: a record of Studio is checked against the save it belongs to, not only against the newest copy in Git', () => {
  const RECORD = 'studio/ledger/B-0001.json';
  const alter = () => rig.repo.write(RECORD, Buffer.from(rig.repo.read(RECORD)).toString('utf8').replace('"percent": 120', '"percent": 90'));
  const damaged = async () => {
    const e = await types(); expect(e.remembered.ok).toBe(false); expect(e.remembered.message ?? e.remembered.note ?? JSON.stringify(e.remembered)).toContain('B-0001');
    const h = await rig.get('/api/history'); expect(h.status).toBe(200); expect(h.body.unavailable).toContain('its own record of B-0001 in studio/ledger holds something Studio never writes: it was changed after that save');
    expect((await rig.get('/api/export')).status).toBe(503);
  };
  it('a record that was altered and then saved in Git is not believed', async () => {
    await start(doc(t('A', 10, 5)));
    await percent(120); const was = rig.repo.read(RECORD);
    alter(); commit();
    await damaged();
    // the way out Studio names: the right record put back
    rig.repo.write(RECORD, was); commit('put back');
    expect((await types()).remembered).toEqual({ ok: true, percents: [{ category: 'alpha', percent: 120 }] });
    expect((await rig.get('/api/history')).body.unavailable).toBeUndefined();
  });
  it('also when Studio was started later, and when the snapshot of that save has lost its name', async () => {
    await start(doc(t('A', 10, 5)));
    await percent(120); await percent(130);
    const copy = () => { const d = mkdtempSync(join(tmpdir(), 'studio-copy-')); copies.push(d); cpSync(rig.repo.root, d, { recursive: true }); return d; }; // a folder this process has never seen: nothing is remembered about it
    expect(readLedger(copy()).unavailable).toBeUndefined();
    alter(); commit();
    expect(readLedger(copy()).damaged).toContain('its own record of B-0001 in studio/ledger holds something Studio never writes');
    rig.repo.git('tag', '-d', 'studio/B-0001-after');
    expect(readLedger(copy()).damaged).toContain('its own record of B-0001 in studio/ledger holds something Studio never writes');
  });
  it('other line endings, saved by another Git program, are still the same record', async () => {
    await start(doc(t('A', 10, 5)));
    await percent(120);
    rig.repo.write(RECORD, Buffer.from(rig.repo.read(RECORD)).toString('utf8').replace(/\n/g, '\r\n')); commit();
    expect((await types()).remembered).toEqual({ ok: true, percents: [{ category: 'alpha', percent: 120 }] });
  });
});

describe('a record that is damaged stops only what needs it (fresh review, R-1)', () => {
  const RECORD = 'studio/ledger/B-0001.json';
  it.each<[string, (r: any) => string]>([
    ['its Economy notes are not a list', (r) => JSON.stringify({ ...r, economy: {} })],
    ['it has no changes', ({ entries, ...r }) => JSON.stringify(r)],
    ['it is the record of another change', (r) => JSON.stringify({ ...r, batch: 'B-0009' })],
    ['it is empty, after a power cut', () => ''],
  ])('%s: other changes are still saved, under the next free number, and the backup of a sound one can be checked', async (_what, damage) => {
    await start(doc(t('A', 10, 5), t('B', 20, 10)));
    await percent(120); await percent(130);
    rig.repo.write(RECORD, damage(JSON.parse(readFileSync(full(RECORD), 'utf8'))));
    expect((await rig.get('/api/snapshots/verify?batch=B-0002')).body.ok).toBe(true);
    const own = await rig.get('/api/snapshots/verify?batch=B-0001');
    expect(own.status).toBe(503); expect(own.body.error.message).toContain('its own record of B-0001 in studio/ledger');
    expect(await save({ kind: 'types', file: TYPES, name: 'B', nominal: 44, min: 11 })).toBe('B-0003');
    expect(readFileSync(full(TYPES), 'utf8')).toContain('<nominal>44</nominal>');
    expect((await rig.get('/api/history')).body.unavailable).toContain('B-0001');
  });
  it.each<[string, () => void]>([
    ['the newest record is damaged', () => rig.repo.write('studio/ledger/B-0002.json', '{')],
    ['the newest record cannot be opened at all', () => { rmSync(full('studio/ledger/B-0002.json')); mkdirSync(full('studio/ledger/B-0002.json')); }],
  ])('%s: the next save still takes a number that is free, and History names the record', async (_what, damage) => {
    await start(doc(t('A', 10, 5), t('B', 20, 10)));
    await percent(120); await percent(130); damage();
    expect(await save({ kind: 'types', file: TYPES, name: 'B', nominal: 44, min: 11 })).toBe('B-0003');
    const h = await rig.get('/api/history'); expect(h.status).toBe(200); expect(h.body.unavailable).toContain('its own record of B-0002 in studio/ledger cannot be read');
  });
  it('the newest record file is missing: the next save takes a number whose snapshots are free too, and History names the missing one (second review, 2)', async () => {
    await start(doc(t('A', 10, 5), t('B', 20, 10)));
    await percent(120); await percent(130); rmSync(full('studio/ledger/B-0002.json'));
    expect(await save({ kind: 'types', file: TYPES, name: 'B', nominal: 44, min: 11 })).toBe('B-0003');
    expect((await rig.get('/api/history')).body.unavailable).toContain('B-0002');
  });
  it('a record that came in with a merge, so that no save of its own can be found, is not believed either', async () => {
    await start(doc(t('A', 10, 5)));
    await percent(120); await percent(130);
    const g = (...a: string[]) => rig.repo.git(...a).trim();
    // the same files, as one merge of two saves that both do not have the record
    const [one, two] = ['one', 'two'].map((m) => g('commit-tree', g('rev-parse', 'studio/B-0001-before^{tree}'), '-m', m));
    const merged = g('commit-tree', 'HEAD^{tree}', '-p', one!, '-p', two!, '-m', 'merged');
    for (const id of ['B-0001', 'B-0002']) g('tag', '-d', `studio/${id}-after`);
    g('reset', '-q', '--soft', merged);
    const d = mkdtempSync(join(tmpdir(), 'studio-copy-')); copies.push(d); cpSync(rig.repo.root, d, { recursive: true }); // a folder this process has never seen: nothing is remembered about it
    expect(readLedger(d).damaged).toContain('B-0001, B-0002 in studio/ledger cannot be checked, because the save it belongs to could not be found in Git');
  });
});

describe('X-7: a record that is readable but not built like one of Studio\'s is named, and History still opens', () => {
  const RECORD = 'studio/ledger/B-0001.json';
  const STRANGE = 'holds something Studio never writes';
  it.each<[string, (r: any) => unknown, string?]>([
    ['its Economy notes are not a list', (r) => ({ ...r, economy: {} })],
    ['an Economy note is empty', (r) => ({ ...r, economy: [null] })],
    ['a list inside an Economy note holds something else', (r) => ({ ...r, economy: [{ ...r.economy[0], stock: [{ name: 'A' }] }] })],
    ['it has no changes', ({ entries, ...r }) => r],
    ['a change has no name', (r) => ({ ...r, entries: [{}] })],
    ['it has no snapshots', ({ tags, ...r }) => r],
    ['it is a list', () => []],
    ['it is a number', () => 7, 'cannot be read'],
    ['it is the record of another change', (r) => ({ ...r, batch: 'B-0009' })],
  ])('%s', async (_what, damage, reads = STRANGE) => {
    await start(doc(t('A', 10, 5)));
    await percent(120); await percent(130);
    rig.repo.write(RECORD, JSON.stringify(damage(JSON.parse(readFileSync(full(RECORD), 'utf8')))));
    for (const saved of [false, true]) {
      if (saved) commit();
      const h = await rig.get('/api/history');
      expect(h.status).toBe(200); expect(h.body.unavailable).toContain(`its own record of B-0001 in studio/ledger ${reads}`);
      expect(h.body.batches.map((b: any) => b.batch)).toEqual(['B-0002']); // the sound one is still shown
      expect(h.body.entries.every((e: any) => e.batch === 'B-0002' && e.status === 'unavailable')).toBe(true);
      expect((await types()).remembered.ok).toBe(false);
      expect((await rig.get('/api/export')).status).toBe(503);
    }
  });
  it('the record of a restore', async () => {
    await start(doc(t('A', 10, 5)));
    await percent(120);
    const { body } = await rig.post('/api/rollbacks/preview', { target: 'studio/B-0001-before' }); expect((await rig.post('/api/rollbacks', { target: 'studio/B-0001-before', token: body.token })).status).toBe(201);
    writeFileSync(full('studio/ledger/R-0001.json'), JSON.stringify({ ...JSON.parse(readFileSync(full('studio/ledger/R-0001.json'), 'utf8')), undone: 'B-0001' }));
    const h = await rig.get('/api/history');
    expect(h.status).toBe(200); expect(h.body.unavailable).toContain('R-0001');
  });
});

describe('X-12: a types file that gets a new name and is written out anew in the same save keeps what Studio remembers', () => {
  const NEW = 'server-copy/mpmissions/empty.deerisle/db/mine/my_types.xml';
  const names = 'ABCDEFGH'.split('');
  const flat = (xml: string) => xml.replace(/>\s+</g, '><');
  const put = (rel: string, data: string) => { mkdirSync(dirname(full(rel)), { recursive: true }); rig.repo.write(rel, data); };
  it('the same items: it is the same file, although Git sees none', async () => {
    await start(doc(...names.map((n) => t(n, 10, 5))));
    await percent(120);
    const now = readFileSync(full(TYPES), 'utf8'); rmSync(full(TYPES)); put(NEW, flat(now)); commit('a new name, written out anew');
    expect(rig.repo.git('show', '-M', '--name-status', '--format=', 'HEAD')).toMatch(/^A\t/m); // Git does not call it a rename
    const r = await types(NEW);
    expect(r.remembered).toEqual({ ok: true, percents: [{ category: 'alpha', percent: 120 }] });
    expect(r.entries[0]).toMatchObject({ name: 'A', nominal: 12, stock: { nominal: 10, min: 5 } });
  });
  it('two files that could both be it, or two new ones that hold the same: nothing is assumed, and that is said', async () => {
    await start(doc(...names.map((n) => t(n, 10, 5))));
    await percent(120);
    const now = readFileSync(full(TYPES), 'utf8'); rmSync(full(TYPES)); put(NEW, flat(now)); put(NEW.replace('my_', 'other_'), flat(now)); commit('two of them');
    const r = await types(NEW);
    expect(r.remembered).toEqual({ ok: true, percents: [], note: expect.stringContaining(`Studio changed ${TYPES} before, and that file is gone now.`) });
  });
  it('one save that also renames and removes sixty other files is read in a few steps, not file by file', async () => {
    const mod = (i: number) => `server-copy/mpmissions/empty.deerisle/db/mod/f${i}.xml`;
    rig = await makeRig(); rig.repo.write(TYPES, doc(...names.map((n) => t(n, 10, 5)))); mkdirSync(dirname(full(mod(0))), { recursive: true });
    for (let i = 0; i < 60; i++) rig.repo.write(mod(i), doc(t(`Mod${i}`, i, 0), t(`More${i}`, 1, 1))); commit('fixture');
    await percent(120);
    const now = readFileSync(full(TYPES), 'utf8'); rmSync(full(TYPES)); put(NEW, flat(now)); for (let i = 0; i < 60; i++) { if (i % 2) rmSync(full(mod(i))); else renameSync(full(mod(i)), full(mod(i + 100))); } commit('a mod update');
    const trace = join(rig.repo.root, '.git', 'calls.txt'); process.env.GIT_TRACE = trace;
    try { expect((await types(NEW)).remembered).toEqual({ ok: true, percents: [{ category: 'alpha', percent: 120 }] }); } finally { delete process.env.GIT_TRACE; }
    const calls = readFileSync(trace, 'utf8').split('\n').filter((l) => / trace: built-in: git /.test(l)).length;
    expect(calls).toBeGreaterThan(0); expect(calls).toBeLessThan(60); // before: about 4 for each of the other files
  });
  it('other items: another file', async () => {
    await start(doc(...names.map((n) => t(n, 10, 5))));
    await percent(120);
    rmSync(full(TYPES)); put(NEW, flat(doc(...names.map((n, i) => t(i < 3 ? n : `Other${n}`, 10, 5))))); commit('another mod');
    expect((await types(NEW)).remembered).toMatchObject({ ok: true, percents: [], note: expect.any(String) });
  });
});
