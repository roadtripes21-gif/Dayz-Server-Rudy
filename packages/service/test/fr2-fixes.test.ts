// Step FR2 (Codex FR review of 17 Dec 2026, X-5): a restore runs only if the plan is still the one the owner looked at.
// Every test works in its own throw-away repo (SYNTHETIC files). No test touches server-copy/ of the real project.
import { describe, it, expect, afterEach } from 'vitest';
import { applyBatch, rollbackTo, previewRollback } from '../src/index';
import { makeRepo, typesChange, priceChange, TYPES_PATH, MARKET_PATH, type TestRepo } from './helpers';
import { makeRig, ZONE, MAP, zoneJson, mapText, type Rig } from './api-helpers';

const repos: TestRepo[] = []; const rigs: Rig[] = [];
const fresh = () => { const r = makeRepo(); repos.push(r); return r; };
afterEach(async () => { while (repos.length) repos.pop()!.cleanup(); while (rigs.length) await rigs.pop()!.cleanup(); });
const MANAGED = ['server-copy'];
const apply = (r: TestRepo, changes: Parameters<typeof applyBatch>[0]['changes']) => applyBatch({ repoRoot: r.root, managedRoots: MANAGED, changes, summary: 's' });
const prev = (r: TestRepo, target: string) => previewRollback({ repoRoot: r.root, managedRoots: MANAGED, target });
const roll = (r: TestRepo, target: string, token?: string) => rollbackTo({ repoRoot: r.root, managedRoots: MANAGED, target, ...(token === undefined ? {} : { token }) });
const caught = async (p: Promise<unknown>): Promise<any> => { try { await p; } catch (e) { return e; } throw new Error('expected the call to fail, but it succeeded'); };

describe('X-5: the restore is bound to its preview', () => {
  it('a batch saved after the preview makes the old confirmation refuse, and nothing is written', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    const pv = await prev(r, 'studio/B-0001-before');
    expect(pv.files.map((f) => f.path)).toEqual([TYPES_PATH]);
    await apply(r, [priceChange(r, 'fal', 45)]); // saved between the preview and the confirmation (for example from another Studio tab)
    const market = r.read(MARKET_PATH); const head = r.git('rev-parse', 'HEAD').trim();
    const err = await caught(roll(r, 'studio/B-0001-before', pv.token));
    expect(err.code).toBe('plan-changed');
    expect(err.message).toContain('Open the restore again');
    expect(Array.from(r.read(MARKET_PATH))).toEqual(Array.from(market));
    expect(r.git('rev-parse', 'HEAD').trim()).toBe(head);
    expect(r.git('tag', '--list', 'studio/R-*').trim()).toBe('');
    // the new preview shows the new list and its token is accepted
    const pv2 = await prev(r, 'studio/B-0001-before');
    expect(pv2.files.map((f) => f.path).sort()).toEqual([MARKET_PATH, TYPES_PATH].sort());
    expect(pv2.token).not.toBe(pv.token);
    expect((await roll(r, 'studio/B-0001-before', pv2.token)).undoneBatches).toEqual(['B-0001', 'B-0002']);
  });
  it('an unchanged plan is accepted with its own token', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    const pv = await prev(r, 'studio/B-0001-before');
    expect((await prev(r, 'studio/B-0001-before')).token).toBe(pv.token); // the same plan has the same token
    const res = await roll(r, 'studio/B-0001-before', pv.token);
    expect(res.undoneBatches).toEqual(['B-0001']);
  });
  it('Git history moving after the preview (even by a commit that changes no managed file) makes the confirmation refuse', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    const pv = await prev(r, 'studio/B-0001-before');
    r.git('commit', '-q', '--allow-empty', '-m', 'someone else');
    expect((await caught(roll(r, 'studio/B-0001-before', pv.token))).code).toBe('plan-changed');
  });
  it('a token from a different restore point is refused', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    await apply(r, [priceChange(r, 'fal', 45)]);
    const other = await prev(r, 'studio/B-0002-before');
    expect((await caught(roll(r, 'studio/B-0001-before', other.token))).code).toBe('plan-changed');
  });
  it('a token that is not a real one is refused', async () => {
    const r = fresh();
    await apply(r, [typesChange(r, 'AlphaItem', 30, 20, 'P-1')]);
    expect((await caught(roll(r, 'studio/B-0001-before', 'x'))).code).toBe('plan-changed');
  });
  it('the API asks for the token and answers 409 plan-changed for an old one', async () => {
    const g = await makeRig(); rigs.push(g);
    const T = 'server-copy/mpmissions/empty.deerisle/db/types.xml';
    const p = (await g.post('/api/proposals', { kind: 'types', file: T, name: 'Ratio', nominal: 30 })).body.id;
    await g.post(`/api/proposals/${p}/approve`, {});
    await g.post('/api/batches', { proposalIds: [p] });
    const none = await g.post('/api/rollbacks', { target: 'studio/B-0001-before' });
    expect(none.status).toBe(400); expect(none.body.error.message).toContain('token');
    const pv = (await g.post('/api/rollbacks/preview', { target: 'studio/B-0001-before' })).body;
    expect(typeof pv.token).toBe('string');
    const p2 = (await g.post('/api/proposals', { kind: 'types', file: T, name: 'Big', nominal: 90 })).body.id;
    await g.post(`/api/proposals/${p2}/approve`, {});
    await g.post('/api/batches', { proposalIds: [p2] });
    const late = await g.post('/api/rollbacks', { target: 'studio/B-0001-before', token: pv.token });
    expect(late.status).toBe(409); expect(late.body.error.code).toBe('plan-changed');
  });
});

describe('X-13: a coordinate the file already has does not stop an edit of another coordinate', () => {
  const post = (g: Rig, b: object) => g.post('/api/proposals', b);
  it('zone: an old y above the cap stays; a new value above the cap is still refused', async () => {
    const g = await makeRig(); rigs.push(g);
    g.repo.write(ZONE, zoneJson().replace(/(Position": \[\n\s+7500\.0,\n\s+)0\.0/, '$11500.0'));
    const ok = await post(g, { kind: 'zone', file: ZONE, position: [7501, 1500, 7500] }); // only x changes; y 1500 is the file's own value
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    expect((await post(g, { kind: 'zone', file: ZONE, position: [7500, 1501, 7500] })).status).toBe(422); // y moved, and above the cap
    expect((await post(g, { kind: 'zone', file: ZONE, position: [-1, 1500, 7500] })).status).toBe(422); // x new and below 0
    expect((await post(g, { kind: 'zone', file: ZONE, position: [7501, 5, 7500] })).status).toBe(201); // moving y back inside the caps is fine
  });
  it('trader position: the same rule', async () => {
    const g = await makeRig(); rigs.push(g);
    g.repo.write(MAP, mapText().replace('5129.500000 59.479023 7988.390137', '5129.500000 2000.000000 7988.390137'));
    expect((await post(g, { kind: 'trader-position', file: MAP, index: 0, position: [5130, 2000, 7988.390137] })).status).toBe(201);
    expect((await post(g, { kind: 'trader-position', file: MAP, index: 0, position: [5130, 2001, 7988.390137] })).status).toBe(422);
  });
});
