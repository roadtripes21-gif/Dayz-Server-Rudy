// The service must hand the computed min to the core planner with EVERY nominal change (owner review note, 9 Dec 2026).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const calls: { name: string; nominal?: number; min?: number }[][] = [];
vi.mock('@studio/core', async (orig) => {
  const m = await orig<typeof import('@studio/core')>();
  return { ...m, planTypesChanges: (doc: any, changes: any[]) => { calls.push(changes.map((c) => ({ ...c }))); return m.planTypesChanges(doc, changes); } };
});

import { proposeNominal, parseTypes } from '@studio/core';
import { makeRig, TYPES, typesXml, type Rig } from './api-helpers';
import { buildTypesChange } from '../src/index';

let rig: Rig;
beforeEach(async () => { calls.length = 0; rig = await makeRig(); });
afterEach(async () => { await rig.cleanup(); });
const doc = () => parseTypes(new TextEncoder().encode(typesXml()));
const entry = (n: string) => doc().entries.find((e) => e.name === n)!;
const text = () => new TextDecoder().decode(rig.repo.read(TYPES));

const CASES: [string, number, number][] = [
  ['Zero', 10, 6],      // raised from 0: 60% rounded up
  ['Zero', 7, 5],       // 4.2 rounds up to 5
  ['Ratio', 30, 20],    // ratio 10/15 kept
  ['Ratio', 14, 10],    // 9.33 rounds up to 10 (not above nominal 14)
  ['Ratio', 7, 5],      // 4.67 rounds up to 5
  ['Ratio', 0, 0],      // new nominal 0 gives min 0
  ['Same', 1, 1],       // ratio 0.6 on nominal 1: 0.6 rounds up to 1, never above nominal
];

describe('computed min is passed with every nominal change', () => {
  for (const [name, nominal, min] of CASES) {
    it(`${name} -> nominal ${nominal} sends min ${min} to the planner and writes it`, async () => {
      const r = await rig.post('/api/proposals', { kind: 'types', file: TYPES, name, nominal });
      expect(r.status).toBe(201);
      const sent = calls.flat().find((c) => c.name === name)!;
      expect(sent.nominal).toBe(nominal);
      expect(sent.min).toBe(min);
      expect(sent.min).toBe(proposeNominal(entry(name), nominal).newMin);
      await rig.post(`/api/proposals/${r.body.id}/approve`, {});
      await rig.post('/api/batches', { proposalIds: [r.body.id] });
      const block = new RegExp(`<type name="${name}">[\\s\\S]*?</type>`).exec(text())![0];
      expect(block).toContain(`<nominal>${nominal}</nominal>`);
      expect(block).toContain(`<min>${min}</min>`);
    });
  }

  for (const [name, nominal, min] of [['Zero', 0, 0], ['Big', 100, 50]] as const) {
    it(`${name} -> nominal ${nominal} (no change) still sends min ${min} to the planner, then says nothing would change`, async () => {
      const r = await rig.post('/api/proposals', { kind: 'types', file: TYPES, name, nominal });
      expect(r.status).toBe(422);
      expect(r.body.error.code).toBe('no-change');
      expect(calls.flat().find((c) => c.name === name)).toMatchObject({ nominal, min });
    });
  }

  it('also on the edit path: changing a pending proposal\'s nominal recomputes and sends min again', async () => {
    const r = await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 });
    calls.length = 0;
    await rig.patch(`/api/proposals/${r.body.id}`, { nominal: 60 });
    const sent = calls.flat().find((c) => c.name === 'Ratio')!;
    expect(sent).toMatchObject({ nominal: 60, min: 40 });
  });
  it('an owner override replaces the computed min, but a min is still always sent', async () => {
    await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Ratio', nominal: 30, min: 12 });
    expect(calls.flat().find((c) => c.name === 'Ratio')).toMatchObject({ nominal: 30, min: 12 });
  });
  it('no nominal change ever reaches the planner without an integer min (checked over every call made in this file)', async () => {
    for (const [name, nominal] of CASES) await rig.post('/api/proposals', { kind: 'types', file: TYPES, name, nominal });
    const all = calls.flat().filter((c) => c.nominal !== undefined);
    expect(all.length).toBeGreaterThanOrEqual(CASES.length);
    for (const c of all) expect(Number.isInteger(c.min)).toBe(true);
  });
  it('buildTypesChange refuses to produce a nominal change without a min (guard)', () => {
    const c = buildTypesChange(entry('Ratio'), { nominal: 30 });
    expect(c).toEqual({ name: 'Ratio', nominal: 30, min: 20 });
    expect(() => buildTypesChange(entry('Dup'), { nominal: 30 })).toThrow(/twice|locked/i);
  });
});
