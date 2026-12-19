// Step C3+C4 (service half): validation caps (F-177), bad request bodies and addresses (F-015/F-191, F-178), the overlap wording (F-176).
// Every test works in a throw-away repo with SYNTHETIC files (GR-033).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { makeRig, raw, ZONE, MAP, type Rig } from './api-helpers';

let rig: Rig;
beforeEach(async () => { rig = await makeRig(); });
afterEach(async () => { await rig.cleanup(); });
const post = (b: unknown) => rig.post('/api/proposals', b);

describe('F-015 / F-191: a body that is not a JSON object is a clear 400, never a 500', () => {
  for (const [label, body] of [['null', 'null'], ['an array', '[1,2]'], ['a number', '7'], ['a string', '"x"']] as const) {
    it(`POST /api/types/min-preview with ${label}`, async () => {
      const r = await raw(rig.svc.port, { method: 'POST', path: '/api/types/min-preview', headers: { 'content-type': 'application/json' }, body });
      expect(r.status).toBe(400);
      expect(JSON.parse(r.body).error.code).toBe('bad-json');
    });
  }
  it('the same for other write routes (proposals, batches, rollbacks)', async () => {
    for (const path of ['/api/proposals', '/api/batches', '/api/rollbacks', '/api/rollbacks/preview']) {
      const r = await raw(rig.svc.port, { method: 'POST', path, headers: { 'content-type': 'application/json' }, body: 'null' });
      expect(r.status, path).toBe(400);
    }
  });
});

describe('F-178: a bad %-encoding in an address is a 400, not a 500', () => {
  it('GET /api/proposals/%E0%A4%A', async () => {
    const r = await raw(rig.svc.port, { path: '/api/proposals/%E0%A4%A' });
    expect(r.status).toBe(400);
  });
});

describe('F-177: caps (owner, 16 Dec 2026): sell -1 or 0 to 100, buy 0 to 200, radius 1 to 2000, x and z 0 to 16384, y 0 to 1000', () => {
  it('item sell percentage', async () => {
    for (const v of [0, 50, 100]) expect((await post({ kind: 'market-item-sell', className: 'ratio', value: v })).status, String(v)).toBe(201);
    const off = await post({ kind: 'market-item-sell', className: 'ratio', value: -1 }); // already -1 in the fixture: "no change", but not a cap refusal
    expect(off.body.error.code).toBe('no-change');
    for (const v of [100.5, 101, 257, -2, 1e15]) { const r = await post({ kind: 'market-item-sell', className: 'ratio', value: v }); expect(r.status, String(v)).toBe(422); expect(r.body.error.message).toMatch(/-1|0 to 100/); }
  });
  it('global sell percentage', async () => {
    for (const v of [0, 65, 100]) expect((await post({ kind: 'market-global-sell', value: v })).status, String(v)).toBe(201);
    for (const v of [100.5, 750, -1, 1e15]) { const r = await post({ kind: 'market-global-sell', value: v }); expect(r.status, String(v)).toBe(422); }
  });
  it('zone buy percentage, radius and position', async () => {
    for (const b of [{ buyPercent: 0 }, { buyPercent: 200 }, { radius: 1 }, { radius: 2000 }, { position: [0, 0, 16384] }, { position: [16384, 1000, 0] }]) expect((await post({ kind: 'zone', file: ZONE, ...b })).status, JSON.stringify(b)).toBe(201);
    for (const b of [{ buyPercent: 201 }, { buyPercent: -1 }, { radius: 0 }, { radius: 2001 }, { radius: 1e15 }, { position: [-1, 0, 5] }, { position: [16385, 0, 5] }, { position: [5, 1001, 5] }, { position: [5, -1, 5] }, { position: [5, 0, 16385] }]) {
      const r = await post({ kind: 'zone', file: ZONE, ...b });
      expect(r.status, JSON.stringify(b)).toBe(422);
    }
  });
  it('trader position', async () => {
    expect((await post({ kind: 'trader-position', file: MAP, index: 0, position: [100, 5, 200] })).status).toBe(201);
    for (const p of [[-5, 0, 0], [16385, 0, 0], [0, 1001, 0], [0, 0, 16385]]) expect((await post({ kind: 'trader-position', file: MAP, index: 0, position: p })).status, JSON.stringify(p)).toBe(422);
  });
});

describe('F-176: only a real overlap says "overlap"', () => {
  it('a decimal that does not fit gets its own message, not the overlap one', async () => {
    const r = await post({ kind: 'market-price', className: 'ratio', price: 1e21 });
    expect(r.status).toBeLessThan(500);
    expect(JSON.stringify(r.body)).not.toMatch(/overlap/i);
  });
});

import { rangeErrorToApi } from '../src/api/errors';
describe('F-176: the RangeError mapping', () => {
  it('overlap and out-of-range edits stay a 409 conflict', () => {
    expect(rangeErrorToApi(new RangeError('Edits overlap at byte 5')).status).toBe(409);
    expect(rangeErrorToApi(new RangeError('Edit out of range: 1-9 (file is 4 bytes)')).status).toBe(409);
  });
  it('any other number problem is a 422 with its own words, never "overlap"', () => {
    const a = rangeErrorToApi(new RangeError('The value is too large or too small to write plainly.'));
    expect(a.status).toBe(422);
    expect(a.message).toBe('The value is too large or too small to write plainly.');
  });
});
