// F-163 and Studio stopped dead in the middle of a save or a restore (24 Dec 2026): what is left on the disk at every step, and how the owner gets on from there.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { makeRig, rollBack, TYPES, type Api, type Rig } from './api-helpers';
import { cleanUp, nominal, offered, press, ready, save, startOn, status, stoppedAt, type Shot } from './stopping';

vi.mock('node:child_process', async (original) => (await import('./step-mocks')).childProcessWithSteps(original));
vi.mock('node:fs/promises', async (original) => (await import('./step-mocks')).fsWithSteps(original));

let rig: Rig | undefined;
afterEach(async () => { await cleanUp(); await rig?.cleanup(); rig = undefined; });

describe('F-163: a snapshot name that was left behind never blocks a save or a restore', () => {
  it('a left-over "before" of a save: the next save takes the next number, and the left-over stays as it is', async () => {
    rig = await makeRig(); rig.repo.git('tag', 'studio/B-0001-before', 'HEAD');
    const r = await save(rig, nominal(40)); expect(r.status, JSON.stringify(r.body)).toBe(201); expect(r.body.batch).toBe('B-0002');
    expect(rig.repo.git('tag', '--list').trim().split('\n')).toEqual(['studio/B-0001-before', 'studio/B-0002-after', 'studio/B-0002-before']);
    const h = (await rig.get('/api/history')).body; expect(h.unavailable).toBeUndefined(); expect(h.batches.map((b: any) => b.batch)).toEqual(['B-0002']);
    // and everything else works with the gap
    expect((await rig.get('/api/snapshots/verify?batch=B-0002')).body.ok).toBe(true);
    expect((await rollBack(rig.post, 'studio/B-0002-before')).status).toBe(201);
    expect((await save(rig, nominal(50))).body.batch).toBe('B-0003');
  });
  it('both names of a save that was made on another branch (what happened on 14 December)', async () => {
    rig = await makeRig(); rig.repo.git('checkout', '-q', '-b', 'other');
    await save(rig, nominal(40)); await rollBack(rig.post, 'studio/B-0001-before');
    const branch = rig.repo.git('branch', '--format=%(refname:short)').trim().split('\n').find((b) => b !== 'other')!; rig.repo.git('checkout', '-q', branch);
    const r = await save(rig, { kind: 'market-global-sell', value: 60 }); expect(r.status, JSON.stringify(r.body)).toBe(201); expect(r.body.batch).toBe('B-0002');
    const back = await rollBack(rig.post, 'studio/B-0002-before'); expect(back.status, JSON.stringify(back.body)).toBe(201); expect(back.body.id).toBe('R-0002');
    expect((await rig.get('/api/history')).body.unavailable).toBeUndefined();
  });
  it('a left-over "before" of a restore', async () => {
    rig = await makeRig(); await save(rig, nominal(40)); rig.repo.git('tag', 'studio/R-0001-before', 'HEAD');
    const back = await rollBack(rig.post, 'studio/B-0001-before'); expect(back.status, JSON.stringify(back.body)).toBe(201); expect(back.body.id).toBe('R-0002');
    expect((await rig.get('/api/history')).body.rollbacks.map((r: any) => r.id)).toEqual(['R-0002']);
  });
});

/** After a stop: either nothing is left to do, or one press puts exactly that run back. Then everything works again: tried in full for the first stop of each outcome. */
async function comesBack(at: Shot, id: string, before: string, after: string, words: string, tried: Record<string, unknown>): Promise<'nothing changed' | 'finished' | 'put back'> {
  const s = await startOn(at.dir); const where = `stopped ${at.name}`;
  const found = await offered(s); const file = s.read(TYPES);
  expect([before, after], where).toContain(file);
  let how: 'nothing changed' | 'finished' | 'put back';
  if (found.length) {
    expect(found, where).toEqual([expect.objectContaining({ id, plain: expect.stringContaining(words) })]);
    // until it is put right nothing is saved, restored or exported on top of it, and each says why
    for (const r of [await s.post('/api/rollbacks/preview', { target: 'studio/B-0001-before' }), await s.get('/api/export')]) { expect(r.status, where).toBe(409); expect(r.body.error, where).toMatchObject({ code: 'unfinished-run', fixId: found[0]!.uid, message: expect.stringContaining(words) }); }
    expect(s.read(TYPES), where).toBe(file); // Studio repairs nothing by itself
    const r = await press(s, found[0]!.uid); expect(r.status, `${where}: ${JSON.stringify(r.body)}`).toBe(200); expect(r.body.leftovers, where).toEqual([]);
    expect(s.read(TYPES), where).toBe(before); expect(await offered(s), where).toEqual([]); how = 'put back';
  } else how = file === before ? 'nothing changed' : 'finished';
  if (how !== 'finished') expect(status(s), where).toBe(''); // a finished run's staging area is brought up to date by the next save (FR7)
  expect((await s.get('/api/history')).body.unavailable, where).toBeUndefined();
  // what is called saved has both its snapshots
  if (how === 'finished' && id.startsWith('B')) expect((await s.get(`/api/snapshots/verify?batch=${id}`)).body, where).toMatchObject({ ok: true });
  if (how === 'finished') expect(s.git('rev-parse', `studio/${id}-after`).trim(), where).toBe(s.git('rev-parse', 'HEAD').trim());
  if (tried[how]) return how;
  const next = await save(s, nominal(77, 'Big')); expect(next.status, `${where}: ${JSON.stringify(next.body)}`).toBe(201);
  const back = await rollBack(s.post, `studio/${next.body.batch}-before`); expect(back.status, `${where}: ${JSON.stringify(back.body)}`).toBe(201); expect(s.read(TYPES), where).toBe(how === 'finished' ? after : before);
  expect(status(s), where).toBe('');
  return how;
}

const text = (r: Rig) => Buffer.from(r.repo.read(TYPES)).toString('utf8');
describe('Studio stopped dead in the middle', () => {
  it('of a save: at every step of it Studio carries on, or one press of "Fix this for me" puts it right', { timeout: 600_000 }, async () => {
    rig = await makeRig(); expect((await save(rig, nominal(20))).status).toBe(201);
    const before = text(rig); const id = await ready(rig, nominal(40));
    let result: Api | undefined; const shots = await stoppedAt(rig, async () => { result = await rig!.post('/api/batches', { proposalIds: [id] }); });
    expect(result!.status).toBe(201); const after = text(rig); expect(after).not.toBe(before);
    const seen: Record<string, string[]> = {};
    for (const shot of shots) { const how = await comesBack(shot, 'B-0002', before, after, 'Studio was stopped while it was saving B-0002', seen); (seen[how] ??= []).push(shot.name); }
    expect(Object.keys(seen).sort()).toEqual(['finished', 'nothing changed', 'put back']);
    expect(seen['put back']!.length).toBeGreaterThan(2);
  });
  it('of a restore', { timeout: 600_000 }, async () => {
    rig = await makeRig(); await save(rig, nominal(20)); await save(rig, nominal(40));
    const before = text(rig);
    const shots = await stoppedAt(rig, async () => { expect((await rollBack(rig!.post, 'studio/B-0002-before')).status).toBe(201); });
    const after = text(rig); expect(after).not.toBe(before);
    const seen: Record<string, string[]> = {};
    for (const shot of shots) { const how = await comesBack(shot, 'R-0001', before, after, 'Studio was stopped while it was restoring an earlier state (R-0001)', seen); (seen[how] ??= []).push(shot.name); }
    expect(Object.keys(seen).sort()).toEqual(['finished', 'nothing changed', 'put back']);
  });
});
