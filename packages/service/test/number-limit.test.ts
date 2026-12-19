// Step 7c, item 2 (R-039, M-07): nominal and min are whole numbers 0 to 999 only, enforced by the service as well.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeRig, TYPES, type Rig } from './api-helpers';

let rig: Rig;
beforeEach(async () => { rig = await makeRig(); });
afterEach(async () => { await rig.cleanup(); });

const REFUSED: unknown[] = [1000, 2147483647, 2147483648, 999999999999999, -1, 1.5, 'abc', '12', null, NaN];

describe('nominal limit 0 to 999', () => {
  for (const nominal of [0, 1, 999]) {
    it(`nominal ${nominal} makes a proposal`, async () => {
      const r = await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal });
      expect(r.status).toBe(201);
    });
  }
  for (const nominal of REFUSED) {
    it(`nominal ${String(nominal)} is refused and no proposal exists`, async () => {
      const r = await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal });
      expect(r.status).toBe(400);
      expect(JSON.stringify(r.body)).toMatch(/0 (to|and) 999/);
      const list = await rig.get('/api/proposals');
      expect(list.body.proposals).toHaveLength(0);
    });
  }
  it('nominal 0 gives a valid proposal with min 0', async () => {
    const r = await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 0 });
    expect(r.status).toBe(201);
    expect(r.body.preview.minInfo.minProposed).toBe(0);
  });
  it('the computed min never goes above the nominal', async () => {
    for (const nominal of [1, 7, 14, 999]) {
      const r = await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal });
      expect(r.status).toBe(201);
      expect(r.body.preview.minInfo.minProposed).toBeLessThanOrEqual(nominal);
    }
  });
});

describe('min limit 0 to 999', () => {
  for (const min of [0, 1, 5]) {
    it(`min ${min} alone makes a proposal`, async () => {
      const r = await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Big', min });
      expect(r.status).toBe(201);
    });
  }
  for (const min of REFUSED) {
    it(`min ${String(min)} is refused`, async () => {
      const r = await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Big', min });
      expect(r.status).toBe(400);
      expect((await rig.get('/api/proposals')).body.proposals).toHaveLength(0);
    });
    it(`min ${String(min)} is refused when sent with a valid nominal`, async () => {
      const r = await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Big', nominal: 100, min });
      expect(r.status).toBe(400);
    });
  }
});

describe('min preview obeys the same limit', () => {
  it('999 is accepted, 1000 and 2147483648 are refused', async () => {
    expect((await rig.post('/api/types/min-preview', { file: TYPES, name: 'Big', nominal: 999 })).status).toBe(200);
    for (const nominal of [1000, 2147483648, -1]) expect((await rig.post('/api/types/min-preview', { file: TYPES, name: 'Big', nominal })).status).toBe(400);
  });
});

describe('an existing value above 999 in the file (step 7c follow-up, F-004)', () => {
  const plant = () => {
    const f = join(rig.repo.root, TYPES);
    writeFileSync(f, readFileSync(f, 'utf8').replace(/(<type name="Big">\r\n    <nominal>)100(<\/nominal>)/, '$11200$2'));
  };
  it('a min-only proposal for that item is accepted (the rule is for numbers the owner types)', async () => {
    plant();
    const r = await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Big', min: 7 });
    expect(r.status).toBe(201);
  });
  it('F-013: a nominal change that carries a min above 999 is refused; the nominal alone is accepted with a computed min', async () => {
    const f = join(rig.repo.root, TYPES);
    const before = readFileSync(f, 'utf8');
    const planted = before.replace(/(<type name="Big">\r\n    <nominal>)100(<\/nominal>)/, '$12000$2').replace(/(<type name="Big">[\s\S]*?<min>)\d+(<\/min>)/, '$11500$2');
    if (planted === before) throw new Error('F-032: the planted edit changed nothing, so this test would prove nothing');
    expect(planted).toContain('<nominal>2000</nominal>'); expect(planted).toContain('<min>1500</min>');
    writeFileSync(f, planted);
    expect((await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Big', nominal: 40, min: 1500 })).status).toBe(400); // why the screen must not offer it
    const ok = await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Big', nominal: 40 });
    expect(ok.status).toBe(201);
  });
  it('a nominal typed above 999 is still refused for that item', async () => {
    plant();
    expect((await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Big', nominal: 1201 })).status).toBe(400);
    expect((await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Big', nominal: 999 })).status).toBe(201);
  });
});
