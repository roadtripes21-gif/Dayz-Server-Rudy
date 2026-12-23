// E1: one proposal for one category percentage. Synthetic fixtures in a throw-away repo, through the real HTTP service.
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeRig, TYPES, type Rig } from './api-helpers';

let rig: Rig;
afterEach(async () => { await rig?.cleanup(); });
const t = (name: string, nominal: number, min: number, cat?: string) => `  <type name="${name}">\r\n    <nominal>${nominal}</nominal>\r\n    <min>${min}</min>\r\n${cat ? `    <category name="${cat}"/>\r\n` : ''}  </type>\r\n`;
const xml = '<types>\r\n' + t('Common', 20, 10, 'alpha') + t('Rare', 1, 1, 'alpha') + t('Off', 0, 0, 'alpha') + t('Twin', 5, 1, 'alpha') + t('Twin', 6, 1, 'alpha') + t('Huge', 900, 9, 'alpha') + t('Other', 40, 20, 'beta') + t('Loose', 9, 4) + '</types>';
const start = async () => { rig = await makeRig(); rig.repo.write(TYPES, xml); rig.repo.git('add', '-A'); rig.repo.git('commit', '-q', '-m', 'percent fixture'); };
const ask = (o: Record<string, unknown> = {}) => rig.post('/api/proposals', { kind: 'types-percent', file: TYPES, category: 'alpha', percent: 125, ...o });
const onDisk = () => readFileSync(join(rig.repo.root, TYPES), 'utf8');

describe('types-percent proposals (synthetic)', () => {
  it('is one proposal that lists every item, what stayed and why, and writes nothing', async () => {
    await start();
    const r = await ask();
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ kind: 'types-percent', status: 'pending', requiresConfirmation: false, summary: 'alpha: 125% of stock (2 items)' });
    expect(r.body.preview.fields.map((f: any) => [f.item, f.field, f.before, f.after])).toEqual([
      ['Common', 'nominal', 20, 25], ['Common', 'min', 10, 13], ['Rare', 'nominal', 1, 2], ['Rare', 'min', 1, 2],
    ]);
    expect(r.body.preview.group).toEqual({ category: 'alpha', percent: 125, items: 2, before: 921, after: 927, zeros: 1, unchanged: 0, locked: ['Twin'], excepted: [], overLimit: [{ name: 'Huge', wouldBe: 1125 }], was: 100, own: [], outside: [], follow: [], keep: [], stock: [] });
    expect(onDisk()).toBe(xml);
  });
  it('approved and applied, only those numbers change, and History has an entry for each item', async () => {
    await start();
    const id = (await ask()).body.id;
    expect((await rig.post(`/api/proposals/${id}/approve`, {})).status).toBe(200);
    expect((await rig.post('/api/batches', { proposalIds: [id] })).status).toBe(201);
    expect(onDisk()).toBe(xml.replace('<nominal>20</nominal>\r\n    <min>10</min>', '<nominal>25</nominal>\r\n    <min>13</min>').replace('<nominal>1</nominal>\r\n    <min>1</min>', '<nominal>2</nominal>\r\n    <min>2</min>'));
    const h = (await rig.get('/api/history')).body;
    expect(h.entries.map((e: any) => [e.item, e.field, e.oldValue, e.newValue, e.proposal, e.source])).toEqual([
      ['alpha', 'percentOfStock', '100%', '125%', id, 'manual'], // what is remembered (Codex X-5 of 23 Dec)
      ['Common', 'nominal', '20', '25', id, 'arithmetic'], ['Common', 'min', '10', '13', id, 'arithmetic'], ['Rare', 'nominal', '1', '2', id, 'arithmetic'], ['Rare', 'min', '1', '2', id, 'arithmetic'],
    ]);
  });
  it('an item left out of the group can have its own proposal, and both go in one batch', async () => {
    await start();
    const g = (await ask({ except: ['Common'] })).body;
    expect(g.preview.group).toMatchObject({ items: 1, before: 901, after: 902, excepted: ['Common'] });
    const own = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Common', nominal: 30 })).body;
    expect(own.conflictsWith).toEqual([]);
    for (const p of [g, own]) expect((await rig.post(`/api/proposals/${p.id}/approve`, {})).status).toBe(200);
    expect((await rig.post('/api/batches', { proposalIds: [g.id, own.id] })).status).toBe(201);
    expect(onDisk()).toContain('<nominal>30</nominal>\r\n    <min>15</min>');
    expect(onDisk()).toContain('<nominal>2</nominal>\r\n    <min>2</min>');
  });
  it('clashes with another open proposal for one of its items, and with a second percentage for the same category', async () => {
    await start();
    const g = (await ask()).body;
    const own = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Rare', nominal: 3 })).body;
    expect(own.conflictsWith).toEqual([g.id]);
    expect((await rig.post(`/api/proposals/${own.id}/reject`, {})).status).toBe(200);
    expect((await ask({ percent: 200 })).body.conflictsWith).toEqual([g.id]);
    expect((await rig.post(`/api/proposals/${g.id}/approve`, {})).status).toBe(409);
  });
  it('clashes with a proposal for the min alone of an item it changes, also when the percentage leaves that min as it is: together they could put the min above the nominal (R-3)', async () => {
    await start();
    const g = (await ask({ percent: 95 })).body; // Common 20 to 19, its min stays 10
    expect(g.preview.fields.filter((f: any) => f.item === 'Common').map((f: any) => f.field)).toEqual(['nominal']);
    const own = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Common', min: 20 })).body;
    expect(own.conflictsWith).toEqual([g.id]);
    expect((await rig.post(`/api/proposals/${own.id}/approve`, {})).status).toBe(409);
  });
  it('goes stale when the file changes; it is never worked out again on top of itself', async () => {
    await start();
    const g = (await ask()).body;
    const loose = (await ask({ category: null, percent: 200 })).body;
    expect(loose.preview.fields[0]).toMatchObject({ item: 'Loose', after: 18 });
    await rig.post(`/api/proposals/${loose.id}/approve`, {}); await rig.post('/api/batches', { proposalIds: [loose.id] });
    expect((await rig.get(`/api/proposals/${g.id}`)).body.status).toBe('stale');
    expect((await rig.post(`/api/proposals/${g.id}/approve`, {})).status).toBe(409);
  });
  it('refuses what it cannot do, in plain words', async () => {
    await start();
    for (const percent of [-1, 301, 12.5, '125', null, undefined]) expect((await ask({ percent })).status, String(percent)).toBe(400);
    expect((await ask({ category: 'nope' })).body.error.message).toBe('No item in this file has the category "nope".');
    expect((await ask({ category: 5 })).status).toBe(400);
    expect((await ask({ category: undefined })).status).toBe(400);
    expect((await ask({ percent: 100 })).body.error).toMatchObject({ code: 'no-change' });
    expect((await ask({ except: ['Other'] })).body.error.message).toBe('"Other" is not in the category "alpha", so it cannot be left out.');
    expect((await ask({ except: 'Common' })).status).toBe(400);
    expect((await ask({ file: 'server-copy/x.json' })).status).toBe(400);
    expect((await rig.get('/api/proposals')).body.proposals).toEqual([]);
  });
});
