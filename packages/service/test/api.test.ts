import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { rollBack, makeRig, raw, TYPES, MARKET, SETTINGS, ZONE, MAP, type Rig } from './api-helpers';

let rig: Rig;
beforeEach(async () => { rig = await makeRig(); });
afterEach(async () => { await rig.cleanup(); });
const text = (p: string) => new TextDecoder().decode(rig.repo.read(p));

describe('safety of the service itself (GR-056)', () => {
  it('listens on the loopback address only', () => { expect(rig.svc.address).toBe('127.0.0.1'); });
  it('refuses a foreign Host header (DNS rebinding) and a foreign Origin on writes', async () => {
    expect((await raw(rig.svc.port, { path: '/api/health', headers: { host: 'evil.example' } })).status).toBe(403);
    expect((await raw(rig.svc.port, { path: '/api/health', headers: { host: `localhost:${rig.svc.port}` } })).status).toBe(200);
    const w = { method: 'POST', path: '/api/proposals', body: '{}' };
    expect((await raw(rig.svc.port, { ...w, headers: { 'content-type': 'application/json', origin: 'http://evil.example' } })).status).toBe(403);
  });
  it('requires JSON on writes, rejects broken JSON and oversized bodies, and answers unknown routes in plain language', async () => {
    expect((await raw(rig.svc.port, { method: 'POST', path: '/api/proposals', headers: { 'content-type': 'text/plain' }, body: 'x' })).status).toBe(415);
    expect((await raw(rig.svc.port, { method: 'POST', path: '/api/proposals', headers: { 'content-type': 'application/json' }, body: '{nope' })).status).toBe(400);
    expect((await raw(rig.svc.port, { method: 'POST', path: '/api/proposals', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ a: 'x'.repeat(2_000_000) }) })).status).toBe(413);
    const r = await rig.get('/api/nothing');
    expect(r.status).toBe(404);
    expect(r.body.error.message).toMatch(/no such/i);
  });
});

describe('reading the working copy', () => {
  it('health, AI spend widget (no AI in M1) and a workspace scan that classifies files and explains problems', async () => {
    expect((await rig.get('/api/health')).body.ok).toBe(true);
    expect((await rig.get('/api/ai-spend')).body).toEqual({ spent: 0, cap: 20, currency: 'GBP' });
    const w = (await rig.get('/api/workspace')).body;
    const kind = (p: string) => w.files.find((f: any) => f.path === p)?.kind;
    expect([kind(TYPES), kind(MARKET), kind(SETTINGS), kind(ZONE), kind(MAP)]).toEqual(['types', 'market-category', 'market-settings', 'trader-zone', 'traders-map']);
    expect(w.files.find((f: any) => f.path === TYPES)).toMatchObject({ ok: true, eol: 'crlf', hasBom: true });
  });
  it('lists types entries with the duplicate locked and a plain reason', async () => {
    const r = (await rig.get(`/api/types?file=${encodeURIComponent(TYPES)}`)).body;
    const by = (n: string) => r.entries.filter((e: any) => e.name === n);
    expect(by('Ratio')[0]).toMatchObject({ nominal: 15, min: 10, locked: null });
    expect(by('Dup')).toHaveLength(2);
    expect(by('Dup').every((e: any) => e.locked === 'duplicate-name' && /twice/i.test(e.lockedReason))).toBe(true);
  });
  it('lists market items with variant counts, the global sell percentage and an unmatched warning (warning only)', async () => {
    const m = (await rig.get('/api/market')).body;
    expect(m.globalSellPercent).toBe(75);
    const ratio = m.items.find((i: any) => i.className === 'ratio');
    expect(ratio).toMatchObject({ minPrice: 6020, maxPrice: 10030, variants: { following: 1, own: 1 }, typesMatch: true });
    const orphan = m.items.find((i: any) => i.className === 'orphan');
    expect(orphan.typesMatch).toBe(false);
    expect(m.warnings.some((w: string) => /orphan/.test(w))).toBe(true);
  });
  it('rejects a file path that leaves the working copy', async () => {
    expect((await rig.get(`/api/types?file=${encodeURIComponent('../README.md')}`)).status).toBe(400);
    expect((await rig.get(`/api/types?file=${encodeURIComponent('README.md')}`)).status).toBe(400);
  });
});

describe('proposals (stored in SQLite, never touching the files)', () => {
  it('creates a types proposal with byte-level before and after, and leaves the file alone', async () => {
    const before = rig.repo.read(TYPES);
    const r = await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ id: 'P-0001', status: 'pending', kind: 'types' });
    expect(r.body.preview.fields.map((f: any) => [f.field, f.before, f.after])).toEqual([['nominal', 15, 30], ['min', 10, 20]]);
    expect(r.body.preview.bytes[0]).toMatchObject({ path: TYPES, before: '15', after: '30' });
    expect(Array.from(rig.repo.read(TYPES))).toEqual(Array.from(before));
  });
  it('survives a restart of the service', async () => {
    await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 });
    await rig.restart();
    const l = (await rig.get('/api/proposals')).body;
    expect(l.proposals.map((p: any) => p.id)).toEqual(['P-0001']);
  });
  it('refuses a locked duplicate in plain language and stores nothing', async () => {
    const r = await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Dup', nominal: 9 });
    expect(r.status).toBe(422);
    expect(r.body.error.message).toMatch(/twice/i);
    expect((await rig.get('/api/proposals')).body.proposals).toHaveLength(0);
  });
  it('validates input: unknown kind, missing fields, fractional or negative numbers, unknown item', async () => {
    for (const bad of [{ kind: 'nope' }, { kind: 'types', file: TYPES }, { kind: 'types', file: TYPES, name: 'Ratio', nominal: 1.5 }, { kind: 'types', file: TYPES, name: 'Ratio', nominal: -1 }, { kind: 'types', file: TYPES, name: 'Missing', nominal: 1 }, { kind: 'market-price', className: 'ratio', price: 'x' }]) {
      const r = await rig.post('/api/proposals', bad);
      expect([400, 404, 422]).toContain(r.status);
      expect(r.body.error.message.length).toBeGreaterThan(5);
    }
  });
  it('fixed price sets min and max equal and reports how many variants follow', async () => {
    const r = await rig.post('/api/proposals', { kind: 'market-price', className: 'ratio', price: 9000 });
    expect(r.status).toBe(201);
    expect(r.body.preview.fields.map((f: any) => [f.field, f.after])).toEqual([['MinPriceThreshold', 9000], ['MaxPriceThreshold', 9000]]);
    expect(r.body.preview.notes.join(' ')).toMatch(/1 variant.* follow.*1 .*own entry/i);
  });
  it('item sell percentage that bfloat16 cannot hold needs the owner\'s confirmation to approve', async () => {
    const r = await rig.post('/api/proposals', { kind: 'market-item-sell', className: 'ratio', value: 33.3 }); // F-177: sell percentages are capped at 100, so the bfloat16 example is 33.3 (was 257)
    expect(r.body.requiresConfirmation).toBe(true);
    expect(r.body.preview.notes.join(' ')).toMatch(/33\.25/);
    const no = await rig.post(`/api/proposals/${r.body.id}/approve`, {});
    expect(no.status).toBe(409);
    expect(no.body.error.code).toBe('confirmation-needed');
    expect((await rig.post(`/api/proposals/${r.body.id}/approve`, { confirm: true })).body.status).toBe('approved');
  });
  it('global sell, zone and traders.map proposals build', async () => {
    expect((await rig.post('/api/proposals', { kind: 'market-global-sell', value: 65 })).body.preview.fields[0]).toMatchObject({ field: 'SellPricePercent', before: 75, after: 65 });
    expect((await rig.post('/api/proposals', { kind: 'zone', file: ZONE, position: [1000, 0, 2000], radius: 200 })).body.preview.fields.length).toBe(3);
    expect((await rig.post('/api/proposals', { kind: 'trader-position', file: MAP, index: 0, position: [100, 5, 200] })).body.preview.fields.length).toBe(3);
  });
  it('a pending proposal can be changed (its min overridden) and rejected', async () => {
    const p = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    const e = await rig.patch(`/api/proposals/${p.id}`, { min: 25 });
    expect(e.body.preview.fields.map((f: any) => f.after)).toEqual([30, 25]);
    expect(e.body.preview.fields[1].overridden).toBe(true);
    expect((await rig.post(`/api/proposals/${p.id}/reject`, {})).body.status).toBe('rejected');
    expect((await rig.post(`/api/proposals/${p.id}/approve`, {})).status).toBe(409);
  });
});

describe('approve, apply, history, rollback (the loop through the API)', () => {
  it('applies approved proposals as one batch: files, Git, ledger, status', async () => {
    const a = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    const b = (await rig.post('/api/proposals', { kind: 'market-price', className: 'ratio', price: 9000 })).body;
    await rig.post(`/api/proposals/${a.id}/approve`, {}); await rig.post(`/api/proposals/${b.id}/approve`, {});
    const r = await rig.post('/api/batches', { proposalIds: [a.id, b.id], summary: 'First' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ batch: 'B-0001', snapshotsVerified: true });
    expect(text(TYPES)).toContain('<nominal>30</nominal>');
    expect(text(TYPES)).toContain('<min>20</min>');
    expect(text(MARKET).match(/9000/g)).toHaveLength(2);
    expect(rig.repo.git('status', '--porcelain').trim()).toBe('');
    expect((await rig.get(`/api/proposals/${a.id}`)).body).toMatchObject({ status: 'applied', batch: 'B-0001' });
    const h = (await rig.get('/api/history')).body;
    expect(h.batches[0]).toMatchObject({ batch: 'B-0001', summary: 'First' });
    expect(h.entries.filter((e: any) => e.status === 'in effect').length).toBe(4);
  });
  it('refuses to apply a proposal that was not approved', async () => {
    const a = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    const r = await rig.post('/api/batches', { proposalIds: [a.id] });
    expect(r.status).toBe(409);
    expect(text(TYPES)).toContain('<nominal>15</nominal>');
  });
  it('marks proposals stale when the file changed underneath them (GR-100) and refuses them', async () => {
    const a = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    const b = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Big', nominal: 200 })).body;
    await rig.post(`/api/proposals/${a.id}/approve`, {}); await rig.post(`/api/proposals/${b.id}/approve`, {});
    await rig.post('/api/batches', { proposalIds: [a.id] });
    // b was made against the old bytes of the same file, so it is now stale
    expect((await rig.get(`/api/proposals/${b.id}`)).body.status).toBe('stale');
    const r = await rig.post('/api/batches', { proposalIds: [b.id] });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('stale-proposal');
    expect((await rig.post(`/api/proposals/${b.id}/approve`, {})).status).toBe(409);
  });
  it('flags two pending proposals on the same field and refuses to approve either until one is rejected (step 6)', async () => {
    const a = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    const b = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 40 })).body;
    const l = (await rig.get('/api/proposals')).body.proposals;
    expect(l.find((p: any) => p.id === a.id).conflictsWith).toEqual([b.id]);
    for (const p of [a, b]) {
      const r = await rig.post(`/api/proposals/${p.id}/approve`, {});
      expect(r.status).toBe(409);
      expect(r.body.error.code).toBe('conflict');
      expect(r.body.error.message).toMatch(/same|reject/i);
    }
    const r = await rig.post('/api/batches', { proposalIds: [a.id, b.id] });
    expect(r.status).toBe(409); // neither is approved
    await rig.post(`/api/proposals/${b.id}/reject`, {});
    expect((await rig.post(`/api/proposals/${a.id}/approve`, {})).body.status).toBe('approved');
  });
  it('refuses to apply an approved proposal that a later proposal now conflicts with, until the conflict is resolved', async () => {
    const a = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    await rig.post(`/api/proposals/${a.id}/approve`, {});
    const b = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 40 })).body;
    const r = await rig.post('/api/batches', { proposalIds: [a.id] });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('conflict');
    expect(text(TYPES)).toContain('<nominal>15</nominal>');
    await rig.post(`/api/proposals/${b.id}/reject`, {});
    expect((await rig.post('/api/batches', { proposalIds: [a.id] })).status).toBe(201);
  });
  it('refuses to apply while files were hand-edited and uncommitted, and says so plainly', async () => {
    const a = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    await rig.post(`/api/proposals/${a.id}/approve`, {});
    rig.repo.write(MARKET, text(MARKET) + ' ');
    const r = await rig.post('/api/batches', { proposalIds: [a.id] });
    expect(r.status).toBe(409);
    expect(r.body.error.message).toMatch(/outside Studio/i);
  });
  it('rolls back through the API: files restored, history keeps everything, proposals untouched', async () => {
    const orig = rig.repo.read(TYPES);
    const a = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    await rig.post(`/api/proposals/${a.id}/approve`, {});
    await rig.post('/api/batches', { proposalIds: [a.id] });
    const r = await rollBack((p, b) => rig.post(p, b), 'studio/B-0001-before');
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ id: 'R-0001', undoneBatches: ['B-0001'], restoreVerified: true });
    expect(Array.from(rig.repo.read(TYPES))).toEqual(Array.from(orig));
    const h = (await rig.get('/api/history')).body;
    expect(h.rollbacks).toHaveLength(1);
    expect(h.entries.every((e: any) => e.status === 'rolled back')).toBe(true);
    expect(h.snapshots.map((s: any) => s.tag)).toContain('studio/B-0001-before');
    expect((await rig.post('/api/rollbacks', { target: 'nonsense', token: 'x' })).status).toBe(400);
  });
});

describe('conflicts are shown when a proposal is created (step 5 note)', () => {
  it('the create response lists open proposals on the same field, and the earlier one learns of the new one', async () => {
    const a = await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 });
    expect(a.body.conflictsWith).toEqual([]);
    const b = await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 40 });
    expect(b.status).toBe(201);
    expect(b.body.conflictsWith).toEqual([a.body.id]);
    expect((await rig.get(`/api/proposals/${a.body.id}`)).body.conflictsWith).toEqual([b.body.id]);
    // a different field does not conflict, a rejected proposal no longer does
    const c = await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Big', nominal: 200 });
    expect(c.body.conflictsWith).toEqual([]);
    await rig.post(`/api/proposals/${a.body.id}/reject`, {});
    expect((await rig.get(`/api/proposals/${b.body.id}`)).body.conflictsWith).toEqual([]);
  });
  it('the change response also shows conflicts', async () => {
    const a = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    const b = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Big', nominal: 200 })).body;
    const e = await rig.patch(`/api/proposals/${b.id}`, { name: 'Ratio', nominal: 50 });
    expect(e.status).toBe(200);
    expect(e.body.conflictsWith).toEqual([a.id]);
  });
});

describe('the min that goes with a nominal change is shown in the proposal (step 6)', () => {
  const info = async (body: object) => (await rig.post('/api/proposals', body)).body.preview.minInfo;
  it('gives before, computed, proposed and the rule for each owner rule', async () => {
    expect(await info({ kind: 'types', file: TYPES, name: 'Zero', nominal: 10 })).toEqual({ nominalBefore: 0, nominalAfter: 10, minBefore: 0, minComputed: 6, minProposed: 6, rule: 'raise-from-zero-60pct', overridden: false });
    expect(await info({ kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).toEqual({ nominalBefore: 15, nominalAfter: 30, minBefore: 10, minComputed: 20, minProposed: 20, rule: 'keep-ratio', overridden: false });
    expect(await info({ kind: 'types', file: TYPES, name: 'Ratio', nominal: 0 })).toMatchObject({ minComputed: 0, rule: 'zero' });
  });
  it('shows the min even when it does not change (min already at the computed value)', async () => {
    // the owner sets min to the value already in the file: no min edit is made, but the min is still shown
    const r = await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30, min: 10 });
    expect(r.body.preview.minInfo).toMatchObject({ minComputed: 20, minProposed: 10, overridden: true, minBefore: 10 });
    expect(r.body.preview.fields.map((f: any) => f.field)).toEqual(['nominal']); // min equals what is in the file: no min edit, but still shown
  });
  it('records an owner override, and a min-only proposal has no computed min', async () => {
    expect(await info({ kind: 'types', file: TYPES, name: 'Ratio', nominal: 30, min: 25 })).toMatchObject({ minComputed: 20, minProposed: 25, overridden: true });
    expect(await info({ kind: 'types', file: TYPES, name: 'Ratio', min: 8 })).toEqual({ nominalBefore: 15, nominalAfter: 15, minBefore: 10, minComputed: null, minProposed: 8, rule: null, overridden: false });
  });
  it('is absent for proposals that are not types changes', async () => {
    expect((await rig.post('/api/proposals', { kind: 'market-price', className: 'ratio', price: 9000 })).body.preview.minInfo).toBeUndefined();
  });
  it('follows an edit: a new nominal recomputes, an explicit min overrides, and resending the nominal resets the override', async () => {
    const p = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 })).body;
    expect((await rig.patch(`/api/proposals/${p.id}`, { min: 12 })).body.preview.minInfo).toMatchObject({ minProposed: 12, overridden: true });
    expect((await rig.patch(`/api/proposals/${p.id}`, { nominal: 60 })).body.preview.minInfo).toMatchObject({ nominalAfter: 60, minProposed: 40, overridden: false });
    expect((await rig.patch(`/api/proposals/${p.id}`, { nominal: 60, min: 30 })).body.preview.minInfo).toMatchObject({ minProposed: 30, overridden: true });
    expect((await rig.patch(`/api/proposals/${p.id}`, { nominal: 60 })).body.preview.minInfo).toMatchObject({ minProposed: 40, overridden: false });
  });
});
