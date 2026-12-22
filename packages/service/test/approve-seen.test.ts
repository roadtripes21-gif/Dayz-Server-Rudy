// Codex X-5 (F-142): an approval counts only for the version of the proposal the owner was looking at. SYNTHETIC files, the real HTTP service.
import { describe, it, expect, afterEach } from 'vitest';
import { makeRig, TYPES, type Rig } from './api-helpers';

let rig: Rig;
afterEach(async () => { await rig?.cleanup(); });
const made = async (nominal = 30) => (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal })).body;
const now = async (id: string) => (await rig.get(`/api/proposals/${id}`)).body;
const approve = (id: string, revision?: unknown, o = {}) => rig.post(`/api/proposals/${id}/approve`, { revision, ...o });

describe('POST /api/proposals/:id/approve and the version seen', () => {
  it('a proposal changed in another window after the owner looked is not approved: it stays as it is, and the new version can be approved', async () => {
    rig = await makeRig(); const seen = await made();
    expect(seen.revision).toMatch(/^[0-9a-f]{64}$/);
    expect((await rig.get('/api/proposals')).body.proposals[0].revision).toBe(seen.revision);
    const other = (await rig.patch(`/api/proposals/${seen.id}`, { nominal: 99 })).body;
    expect(other.revision).not.toBe(seen.revision);
    const r = await approve(seen.id, seen.revision);
    expect([r.status, r.body.error.code]).toEqual([409, 'proposal-changed']);
    expect(r.body.error.message).toMatch(new RegExp(`^${seen.id} was changed after you looked at it, so it was not approved\\. Nothing was written\\.`));
    expect(await now(seen.id)).toMatchObject({ status: 'pending', revision: other.revision });
    expect((await rig.post('/api/batches', { proposalIds: [seen.id] })).status).toBe(409);
    expect((await approve(seen.id, other.revision)).body).toMatchObject({ status: 'approved', revision: other.revision });
  });
  it('the same holds for a changed min and for a percentage proposal; a proposal nobody touched keeps its version, also after a restart', async () => {
    rig = await makeRig(); const a = await made();
    await rig.patch(`/api/proposals/${a.id}`, { min: 3 });
    expect((await approve(a.id, a.revision)).status).toBe(409);
    await rig.post(`/api/proposals/${a.id}/reject`, {});
    const p = (await rig.post('/api/proposals', { kind: 'types-percent', file: TYPES, category: null, percent: 150 })).body;
    expect((await rig.patch(`/api/proposals/${p.id}`, { percent: 200 })).status).toBe(200);
    expect((await approve(p.id, p.revision)).body.error.code).toBe('proposal-changed');
    await rig.post(`/api/proposals/${p.id}/reject`, {});
    const b = await made(40);
    await rig.restart();
    expect((await now(b.id)).revision).toBe(b.revision);
    expect((await approve(b.id, b.revision)).body).toMatchObject({ status: 'approved' });
  });
  it('without a version, or with something that is not one, nothing is approved', async () => {
    rig = await makeRig(); const p = await made();
    for (const v of [undefined, '', 7, null]) {
      // sent as it is: the test helper adds a version only when the request has no such field at all
      const r = await fetch(`${rig.base}/api/proposals/${p.id}/approve`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(v === undefined ? {} : { revision: v }) });
      expect([r.status, (await r.json()).error.message]).toEqual([400, expect.stringMatching(/^Look at the proposal first/)]);
    }
    expect((await now(p.id)).status).toBe('pending');
  });
  it('a change made from an old view is refused as well, so it cannot take over another window\'s change unseen (review S-5)', async () => {
    rig = await makeRig(); const seen = await made();
    const other = (await rig.patch(`/api/proposals/${seen.id}`, { nominal: 99 })).body;
    const r = await rig.patch(`/api/proposals/${seen.id}`, { min: 12, revision: seen.revision });
    expect([r.status, r.body.error.code]).toEqual([409, 'proposal-changed']);
    expect(await now(seen.id)).toMatchObject({ revision: other.revision });
    expect((await rig.patch(`/api/proposals/${seen.id}`, { min: 12, revision: 7 })).status).toBe(400);
    const mine = await rig.patch(`/api/proposals/${seen.id}`, { min: 12, revision: other.revision });
    expect(mine.body).toMatchObject({ request: { nominal: 99, min: 12 }, preview: { minInfo: { nominalAfter: 99, minProposed: 12 } } });
    expect(mine.body.request.revision).toBeUndefined();
  });
});
