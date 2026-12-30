// Codex's findings of 25 Dec 2026 that need no stopped Studio: Export after a restore, the check of a backup, and a disk that does not confirm. X-2 is in stopped-staging.test.ts; the
// screen's part of X-1, X-5 and X-6 is in packages/ui/test. SYNTHETIC files, real HTTP service.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeRig, rollBack, zoneJson, TYPES, ZONE, type Rig } from './api-helpers';
import { nominal, save } from './stopping';
import { step } from './step-mocks';
import { gives } from './gives';

vi.mock('node:child_process', async (original) => (await import('./step-mocks')).childProcessWithSteps(original));
/** How often another program still holds a file when Studio opens it to wait for the disk, by the end of its name. */
const held = vi.hoisted(() => ({ times: {} as Record<string, number> }));
vi.mock('node:fs/promises', async (original) => {
  const real = await (await import('./step-mocks')).fsWithSteps(original);
  const open = async (path: string, flags?: string, ...more: unknown[]) => { const name = flags === 'r+' && Object.keys(held.times).find((n) => held.times[n]! > 0 && path.endsWith(n)); if (name) { held.times[name]!--; throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); } return real.open(path, flags, ...more); };
  return { ...real, open, default: { ...real, open } };
});

let rig: Rig | undefined;
const SLOW = { timeout: 300_000 }; // Windows starts Git many times slower
afterEach(async () => { step.at = null; held.times = {}; await rig?.cleanup(); rig = undefined; });
const text = (rel: string) => Buffer.from(rig!.repo.read(rel)).toString('utf8');
const look = async () => (await rig!.get('/api/export')).body;
const make = async (more: object = {}) => { const s = await look(); const r = await rig!.post('/api/export', { token: s.token, deletes: gives(s), ...more }); expect(r.status, JSON.stringify(r.body)).toBe(201); return r.body; };
const NAME = ZONE.replace('server-copy/', '');

describe('a delete, a folder with it, and then a restore (X-1)', SLOW, () => {
  it.each([['only the file to delete', false], ['a changed file as well', true]] as const)('the folder held %s: it is not current any more, and what it held can still be called copied', async (_what, more) => {
    rig = await makeRig(); if (more) await save(rig, nominal(40)); const del = await save(rig, { kind: 'zone-delete', path: ZONE });
    expect((await make()).latest).toMatchObject({ id: 'E-0001', current: true, files: more ? 1 : 0, deletes: [NAME] });
    expect((await rollBack(rig.post, `studio/${del.body.batch}-before`)).status).toBe(201); expect(text(ZONE)).toBe(zoneJson());
    const s = await look(); expect(s.latest).toMatchObject({ id: 'E-0001', state: 'complete', current: false, deletes: [NAME] }); expect(s.blocked).toBe(false);
    expect(s.files.filter((f: any) => f.change === 'delete')).toEqual([]); // the list itself asks for no deletion
    const after = (await rig.post('/api/export/copied', { id: 'E-0001' })).body; expect(after.files).toEqual([expect.objectContaining({ path: ZONE, change: 'new' })]); // he had deleted it on the server: now it has to go back
  });
});

it('a file put back outside Studio after an approved delete is named as changed outside Studio, and stops the export (X-6)', async () => {
  rig = await makeRig(); await save(rig, { kind: 'zone-delete', path: ZONE }); rig.repo.write(ZONE, Buffer.from(zoneJson()));
  const s = await look(); expect(s.blocked).toBe(true); expect(s.files).toEqual([expect.objectContaining({ path: ZONE, change: 'delete' })]);
  expect(s.checks.filter((c: any) => c.level === 'fix')).toEqual([expect.objectContaining({ id: 'outside', items: [expect.objectContaining({ path: ZONE })] })]); // the very path the screen looks for in its list
});

describe('the check of a backup, when its own record is not the one Studio saved (X-3)', SLOW, () => {
  const verify = (id: string) => rig!.get(`/api/snapshots/verify?batch=${id}`);
  const record = (id: string) => `studio/ledger/${id}.json`;
  const two = async () => { rig = await makeRig(); await save(rig, nominal(20)); await save(rig, nominal(40)); await rig.restart(); for (const id of ['B-0001', 'B-0002']) expect((await verify(id)).body).toMatchObject({ batch: id, ok: true }); };
  const refused = async (id: string, why: string) => { const r = await verify(id); expect(r.status, JSON.stringify(r.body)).toBe(503); expect(r.body.error).toMatchObject({ code: 'history-unavailable', message: expect.stringContaining(`Studio cannot check the backup of ${id}`) }); expect(r.body.error.message).toContain(why); expect(r.body.ok).toBeUndefined(); };
  it('one character changed, so that it points at another snapshot: not called good, also after a new start; a sound batch beside it still is', async () => {
    await two(); const was = text(record('B-0002')); rig!.repo.write(record('B-0002'), Buffer.from(was.replace('studio/B-0002-before', 'studio/B-0001-before')));
    await refused('B-0002', 'is not as Studio saved it'); await rig!.restart(); await refused('B-0002', 'is not as Studio saved it'); expect((await verify('B-0001')).body.ok).toBe(true);
    rig!.repo.write(record('B-0002'), Buffer.from(was)); expect((await verify('B-0002')).body.ok).toBe(true);
    rig!.repo.write(record('B-0002'), Buffer.from(was.replace(/\n/g, '\r\n'))); expect((await verify('B-0002')).body.ok).toBe(true); // only the line endings, as another Git program can leave them
  });
  it('the same after that change was saved in Git as well, and without its snapshot name', async () => {
    await two(); rig!.repo.write(record('B-0002'), Buffer.from(text(record('B-0002')).replace('studio/B-0002-before', 'studio/B-0001-before'))); rig!.repo.git('commit', '-q', '-am', 'by hand');
    await refused('B-0002', 'is not as Studio saved it'); rig!.repo.git('tag', '-d', 'studio/B-0002-after'); await refused('B-0002', 'is not as Studio saved it');
  });
  it('a copy of another record with its number changed is not a batch that can be called good, saved in Git or not', async () => {
    await two(); rig!.repo.write(record('B-0003'), Buffer.from(text(record('B-0001')).replaceAll('"B-0001"', '"B-0003"'))); await refused('B-0003', 'the save it belongs to could not be found in Git');
    rig!.repo.git('add', '-A'); rig!.repo.git('commit', '-q', '-m', 'by hand'); await refused('B-0003', 'holds something Studio never writes');
  });
  it('Git gives no answer just then: said, and not called good', async () => {
    await two(); await rig!.restart(); const git = rig!.repo.root + '/.git/HEAD'; const { renameSync } = await import('node:fs'); renameSync(git, `${git}-away`); // one file, not the whole folder: Windows refuses to move a folder while a program still looks into it
    try { const r = await verify('B-0002'); expect(r.status).not.toBe(200); expect(r.body.ok).toBeUndefined(); } finally { renameSync(`${git}-away`, git); }
    expect((await verify('B-0002')).body.ok).toBe(true);
  });
  it('no record at all is no batch', async () => { rig = await makeRig(); await save(rig, nominal(20)); expect((await verify('B-0009')).status).toBe(404); });
});

describe('the disk does not confirm a file that a restore put back (X-4)', SLOW, () => {
  const no = (code: string) => { throw Object.assign(new Error(`${code}: i/o error`), { code }); };
  const saved = async () => { rig = await makeRig(); await save(rig, nominal(20)); return text(TYPES); };
  it('the restore is saved and stays, but it is not called verified: which file and why is said, the disk is asked only once, and nothing is offered to be put back', async () => {
    const after = await saved(); let asked = 0; step.at = (n) => { if (n.startsWith('before sync') && n.endsWith('/types.xml')) { asked++; no('EIO'); } };
    const r = await rollBack(rig!.post, 'studio/B-0001-before'); step.at = null; expect(asked).toBe(1); expect(r.status, JSON.stringify(r.body)).toBe(500); expect(r.body.restoreVerified).toBeUndefined();
    expect(r.body.error).toMatchObject({ code: 'snapshot-verify-failed', message: expect.stringContaining('The rollback R-0001 is saved') }); expect(r.body.error.fixId).toBeUndefined();
    for (const said of ['did not confirm', `${TYPES} (EIO)`, 'NOT reported as verified', 'Do not restore again']) expect(r.body.error.message).toContain(said);
    expect(text(TYPES)).not.toBe(after); expect(rig!.repo.git('status', '--porcelain', '--untracked-files=all')).toBe(''); expect((await rig!.get('/api/fixes/open')).body.failures).toEqual([]);
    const h = (await rig!.get('/api/history')).body; expect(h.unavailable).toBeUndefined(); expect(h.rollbacks.map((x: any) => x.id)).toEqual(['R-0001']); expect(rig!.repo.git('rev-parse', 'studio/R-0001-after')).toBe(rig!.repo.git('rev-parse', 'HEAD'));
    expect((await save(rig!, nominal(30))).status).toBe(201); // Studio works on
  });
  it('and what it tells him to do works: a file that was lost with the power is named by Export, also when only its bytes are gone', async () => {
    rig = await makeRig(); await save(rig, nominal(20)); await save(rig, nominal(40)); step.at = (n) => { if (n.startsWith('before sync') && n.endsWith('/types.xml')) no('EIO'); };
    expect((await rollBack(rig.post, 'studio/B-0002-before')).status).toBe(500); step.at = null; await look();
    const full = join(rig.repo.root, TYPES); const { atime, mtime, size } = statSync(full); writeFileSync(full, Buffer.alloc(size)); utimesSync(full, atime, mtime); await rig.restart(); // NTFS keeps the length and the time of a file whose bytes never arrived
    const s = await look(); expect(s.blocked).toBe(true); expect(s.checks.filter((c: any) => c.level === 'fix').flatMap((c: any) => c.items.map((i: any) => i.path))).toContain(TYPES);
  });
  it('another program holds the file for a moment: Studio waits for it, and the restore is verified', async () => {
    await saved(); held.times = { 'types.xml': 3 }; const r = await rollBack(rig!.post, 'studio/B-0001-before'); expect(held.times['types.xml']).toBe(0); expect(r.status, JSON.stringify(r.body)).toBe(201); expect(r.body.restoreVerified).toBe(true);
  });
  it('and when that program does not let go, it is said, and named', async () => {
    await saved(); held.times = { 'types.xml': 1000 }; const r = await rollBack(rig!.post, 'studio/B-0001-before'); expect(r.status).toBe(500); expect(r.body.error.message).toContain(`${TYPES} (EBUSY)`);
  });
  it('two files that are both held for a moment: the first does not use up the time of the second (Windows check, 25 Dec)', async () => {
    await saved(); expect((await save(rig!, { kind: 'zone-delete', path: ZONE })).status).toBe(201); held.times = { 'types.xml': 9, 'Test.json': 9 };
    const r = await rollBack(rig!.post, 'studio/B-0001-before'); expect(held.times).toEqual({ 'types.xml': 0, 'Test.json': 0 }); expect(r.status, JSON.stringify(r.body)).toBe(201); expect(r.body.restoreVerified).toBe(true);
  });
});
