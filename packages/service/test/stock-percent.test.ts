// Economy percentages measured from stock and remembered (owner, 22 and 23 Dec 2026). SYNTHETIC fixtures in a throw-away repo, through the real HTTP service.
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeRig, TYPES, type Rig } from './api-helpers';
import { STARTING_POINT } from '../src/batch/git';

let rig: Rig;
afterEach(async () => { await rig?.cleanup(); });
const t = (name: string, nominal: number, min: number, cat?: string) => `  <type name="${name}">\r\n    <nominal>${nominal}</nominal>\r\n    <min>${min}</min>\r\n${cat ? `    <category name="${cat}"/>\r\n` : ''}  </type>\r\n`;
const doc = (...e: string[]) => '<types>\r\n' + e.join('') + '</types>';
const XML = doc(t('Common', 10, 5, 'alpha'), t('Rare', 1, 1, 'alpha'), t('Off', 0, 0, 'alpha'), t('MinAbove', 10, 30, 'alpha'), t('Huge', 1500, 1200, 'alpha'), t('Other', 40, 20, 'beta'));
const save = (xml: string, message = 'by hand') => { rig.repo.write(TYPES, xml); rig.repo.git('add', '-A', '--', 'server-copy'); rig.repo.git('commit', '-q', '-m', message); };
const start = async (xml = XML) => { rig = await makeRig(); save(xml, 'percent fixture'); };
const ask = (percent: number, o: Record<string, unknown> = {}) => rig.post('/api/proposals', { kind: 'types-percent', file: TYPES, category: 'alpha', percent, ...o });
const apply = async (...ids: string[]) => {
  for (const id of ids) expect((await rig.post(`/api/proposals/${id}/approve`, {})).status).toBe(200);
  const r = await rig.post('/api/batches', { proposalIds: ids });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.batch as string;
};
const set = async (percent: number, o: Record<string, unknown> = {}) => { const r = await ask(percent, o); expect(r.status, JSON.stringify(r.body)).toBe(201); return apply(r.body.id); };
const hand = async (name: string, o: Record<string, unknown>) => apply((await rig.post('/api/proposals', { kind: 'types', file: TYPES, name, ...o })).body.id);
const back = async (target: string) => { const { body } = await rig.post('/api/rollbacks/preview', { target }); const r = await rig.post('/api/rollbacks', { target, token: body.token }); expect(r.status, JSON.stringify(r.body)).toBe(201); };
const read = async () => (await rig.get(`/api/types?file=${encodeURIComponent(TYPES)}`)).body;
const item = async (name: string) => { const e = (await read()).entries.find((x: any) => x.name === name); return { now: [e.nominal, e.min], stock: e.stock && [e.stock.nominal, e.stock.min], own: e.own }; };
const percents = async () => (await read()).remembered.percents;
const onDisk = () => readFileSync(join(rig.repo.root, TYPES), 'utf8');

describe('a percentage is of the stock amount, and it is remembered', () => {
  it('120% and then 110% gives 110% of stock, also after Studio is started again; 100% puts the file back byte for byte', async () => {
    await start();
    expect((await read()).remembered).toEqual({ ok: true, percents: [] });
    await set(120);
    expect(await item('Common')).toEqual({ now: [12, 6], stock: [10, 5], own: null });
    await rig.restart();
    expect(await percents()).toEqual([{ category: 'alpha', percent: 120 }]);
    await set(110);
    expect(await item('Common')).toEqual({ now: [11, 6], stock: [10, 5], own: null });
    expect(await percents()).toEqual([{ category: 'alpha', percent: 110 }]);
    await set(100);
    expect(onDisk()).toBe(XML); // also the min that was above its nominal, and the numbers above 999
  });
  it('0% is not a dead end, and rounding up never builds up', async () => {
    await start();
    await set(0);
    expect((await item('Common')).now).toEqual([0, 0]);
    for (const p of [101, 102, 103]) await set(p);
    expect((await item('Common')).now).toEqual([11, 6]);
    expect((await item('Rare')).now).toEqual([2, 2]);
  });
  it('a percentage that changes no number is still saved and remembered, and can be undone', async () => {
    await start(doc(t('Rare', 1, 1, 'alpha')));
    await set(150);
    const was = onDisk();
    const p = (await ask(200)).body;
    expect(p.preview).toMatchObject({ fields: [], group: { percent: 200, was: 150, items: 0 } });
    const b = await apply(p.id);
    expect(onDisk()).toBe(was);
    expect(await percents()).toEqual([{ category: 'alpha', percent: 200 }]);
    expect((await ask(200)).body.error.code).toBe('no-change');
    const h = (await rig.get('/api/history')).body;
    expect(h.batches.at(-1)).toMatchObject({ batch: b, entries: [], economy: [{ path: TYPES, category: 'alpha', percent: 200 }] });
    await back(`studio/${b}-before`);
    expect(await percents()).toEqual([{ category: 'alpha', percent: 150 }]);
    expect(rig.repo.git('status', '--porcelain', '--', 'server-copy').trim()).toBe('');
  });
  it('is nothing to copy to the server, and a later change of the same file still is', async () => {
    await start(doc(t('Rare', 1, 1, 'alpha'), t('Other', 40, 20, 'beta')));
    await set(150); // Rare: 1 to 2
    const list = async () => (await rig.get('/api/export')).body;
    const { body: made } = await rig.post('/api/export', { token: (await list()).token });
    expect((await rig.post('/api/export/copied', { id: made.latest.id })).status).toBe(200);
    await set(200); // Rare stays 2
    expect(await list()).toMatchObject({ files: [], blocked: false });
    expect((await rig.get('/api/history')).body.batches.at(-1).summary).toBe('alpha: 200% of stock (0 items)');
    await hand('Other', { nominal: 50 });
    expect((await list()).files).toMatchObject([{ path: TYPES, change: 'replace', items: 1 }]);
  });
  it('one that cannot be saved leaves nothing behind, and is not remembered', async () => {
    await start(doc(t('Rare', 1, 1, 'alpha')));
    await set(150);
    const seen = () => [onDisk(), rig.repo.git('rev-parse', 'HEAD'), rig.repo.git('for-each-ref', 'refs/tags'), rig.repo.git('status', '--porcelain')];
    const was = seen(); const p = (await ask(200)).body;
    await rig.post(`/api/proposals/${p.id}/approve`, {});
    const lock = join(rig.repo.root, '.git', 'refs', 'tags', 'studio', 'B-0002-after.lock'); // the last tag of the save cannot be made
    writeFileSync(lock, '');
    const r = await rig.post('/api/batches', { proposalIds: [p.id] });
    expect(r.status).toBeGreaterThanOrEqual(400);
    rmSync(lock);
    expect(seen()).toEqual(was);
    expect(await percents()).toEqual([{ category: 'alpha', percent: 150 }]);
    const again = await rig.post('/api/batches', { proposalIds: [p.id] });
    expect(again.status, JSON.stringify(again.body)).toBe(201);
    expect(await percents()).toEqual([{ category: 'alpha', percent: 200 }]);
  });
  it('a restore brings back the percentage that belongs to the files', async () => {
    await start();
    const one = await set(120); await set(200);
    await back(`studio/${one}-after`);
    expect(await percents()).toEqual([{ category: 'alpha', percent: 120 }]);
    expect(await item('Common')).toEqual({ now: [12, 6], stock: [10, 5], own: null });
    await back(`studio/${one}-before`);
    expect(await percents()).toEqual([]);
    expect(onDisk()).toBe(XML);
  });
  it('each category, and each file, has its own', async () => {
    await start();
    await set(120); await set(50, { category: 'beta' });
    expect(await percents()).toEqual([{ category: 'alpha', percent: 120 }, { category: 'beta', percent: 50 }]);
    const MOD = 'server-copy/mods/Demo/types.xml';
    rig.repo.write(MOD, XML); rig.repo.git('add', '-A', '--', 'server-copy'); rig.repo.git('commit', '-q', '-m', 'a mod');
    expect((await rig.get(`/api/types?file=${MOD}`)).body.remembered.percents).toEqual([]);
  });
});

describe('items the owner set himself', () => {
  it('are left alone by the percentage, until they are put back to stock: then it decides again', async () => {
    await start();
    await set(120); await hand('Common', { nominal: 33 });
    expect(await item('Common')).toEqual({ now: [33, 17], stock: [10, 5], own: 'hand' });
    const p = (await ask(110)).body;
    expect(p.preview.group).toMatchObject({ own: ['Common'], follow: [] });
    await apply(p.id);
    expect((await item('Common')).now).toEqual([33, 17]);
    await set(110, { follow: ['Common'] });
    expect(await item('Common')).toEqual({ now: [11, 6], stock: [10, 5], own: null });
    await set(150);
    expect((await item('Common')).now).toEqual([15, 8]);
  });
  it('a min alone counts too, and so does a number put back while its item already has it', async () => {
    await start();
    await hand('Common', { min: 9 });
    expect((await item('Common')).own).toBe('hand');
    await hand('Common', { min: 5 });
    expect(await item('Common')).toEqual({ now: [10, 5], stock: [10, 5], own: 'hand' });
    await set(100, { follow: ['Common'] }); // no number changes
    expect(await item('Common')).toEqual({ now: [10, 5], stock: [10, 5], own: null });
  });
  it('an item kept at the number it has counts as set by the owner', async () => {
    await start();
    await set(120, { keep: ['Common'] });
    expect(await item('Common')).toEqual({ now: [10, 5], stock: [10, 5], own: 'hand' });
  });
  it('an item only left out (another proposal has it) is not marked, and the next percentage takes it along', async () => {
    await start();
    await set(120, { except: ['Common'] });
    expect(await item('Common')).toEqual({ now: [10, 5], stock: [10, 5], own: null });
    await set(120);
    expect((await item('Common')).now).toEqual([12, 6]);
  });
  it('a number changed outside Studio is left alone too, and can be put back', async () => {
    await start();
    await set(120);
    save(onDisk().replace('<nominal>12</nominal>', '<nominal>77</nominal>'));
    expect((await item('Common')).own).toBe('outside');
    await set(130);
    expect((await item('Common')).now).toEqual([77, 6]);
    await set(130, { follow: ['Common'] });
    expect(await item('Common')).toEqual({ now: [13, 7], stock: [10, 5], own: null });
  });
  it('a restore to before the hand edit takes the mark away with it', async () => {
    await start();
    await set(120); const b = await hand('Common', { nominal: 33 });
    await back(`studio/${b}-before`);
    expect(await item('Common')).toEqual({ now: [12, 6], stock: [10, 5], own: null });
  });
});

describe('stock amounts', () => {
  it('the owner can type one: the percentage works from it, its min by the usual rule, and it is remembered', async () => {
    await start();
    const p = (await ask(120, { stock: { Rare: 12, Off: 10 } })).body;
    expect(p.preview.group.stock).toEqual([{ name: 'Rare', from: 1, to: 12 }, { name: 'Off', from: 0, to: 10 }]);
    await apply(p.id);
    expect(await item('Rare')).toEqual({ now: [15, 15], stock: [12, 12], own: null });
    expect(await item('Off')).toEqual({ now: [12, 8], stock: [10, 6], own: null });
    expect((await read()).entries.find((e: any) => e.name === 'Rare').stock).toEqual({ nominal: 12, min: 12, first: 1, firstMin: 1 });
    await set(100);
    expect((await item('Rare')).now).toEqual([12, 12]);
    await set(100, { stock: { Rare: 1 } });
    expect((await item('Rare')).stock).toEqual([1, 1]);
  });
  it('an item or a file that came later has the numbers it came with, whatever Studio did before that', async () => {
    await start();
    await set(120);
    save(onDisk().replace('</types>', t('Later', 8, 4, 'alpha') + '</types>'));
    expect(await item('Later')).toEqual({ now: [8, 4], stock: [8, 4], own: null });
    expect((await item('Common')).stock).toEqual([10, 5]);
    await set(150);
    expect(await item('Later')).toEqual({ now: [12, 6], stock: [8, 4], own: null });
  });
  it('in a data folder Studio set up, stock is what the owner copied in, also when a file was changed by hand before Studio changed anything', async () => {
    rig = await makeRig();
    rig.repo.write(TYPES, XML);
    rig.repo.git('checkout', '-q', '--orphan', 'fresh'); rig.repo.git('add', '-A'); rig.repo.git('commit', '-q', '-m', `${STARTING_POINT} test`);
    save(XML.replace('<nominal>10</nominal>\r\n    <min>5</min>', '<nominal>25</nominal>\r\n    <min>5</min>'));
    expect(await item('Common')).toEqual({ now: [25, 5], stock: [10, 5], own: 'outside' });
  });
  it('batches from before this was kept: what a percentage wrote is not "set by you", and the next one starts from stock', async () => {
    await start();
    const b = await set(120);
    const rel = `studio/ledger/${b}.json`; const { economy: _gone, ...old } = JSON.parse(readFileSync(join(rig.repo.root, rel), 'utf8'));
    rig.repo.write(rel, JSON.stringify(old, null, 2) + '\n'); rig.repo.git('add', '-A', '--', 'studio/ledger'); rig.repo.git('commit', '-q', '-m', 'as an older Studio wrote it');
    expect(await percents()).toEqual([]);
    expect(await item('Common')).toEqual({ now: [12, 6], stock: [10, 5], own: null });
    await set(110);
    expect((await item('Common')).now).toEqual([11, 6]);
  });
  it('when Studio\'s own record is gone it says so and gives no stock amount; one item can still be changed', async () => {
    await start();
    const b = await set(120);
    rmSync(join(rig.repo.root, 'studio', 'ledger', `${b}.json`));
    const r = await read();
    expect(r.remembered).toEqual({ ok: false, message: expect.stringContaining(`its own record of ${b} is missing`), percents: [] });
    expect(r.entries.every((e: any) => e.stock === null && e.own === null)).toBe(true);
    expect((await ask(110)).status).toBeGreaterThanOrEqual(400);
    expect((await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Common', nominal: 33 })).status).toBe(201);
  });
});

describe('proposals', () => {
  it('two percentages for one category never go together, also when neither changes a number', async () => {
    await start(doc(t('Rare', 1, 1, 'alpha'), t('Other', 40, 20, 'beta')));
    await set(150);
    const waiting = (await ask(300)).body;
    expect(waiting.preview.group.was).toBe(150);
    await rig.post(`/api/proposals/${waiting.id}/reject`, {});
    const a = (await ask(300)).body;
    const b = (await ask(200)).body;
    expect(b.conflictsWith).toEqual([a.id]); // two for one category never go together
    await rig.post(`/api/proposals/${a.id}/reject`, {});
    await apply(b.id);
    expect(await percents()).toEqual([{ category: 'alpha', percent: 200 }]);
  });
  it('putting an item back to stock clashes with a hand edit of the same item, also when the number stays', async () => {
    await start();
    await hand('Common', { nominal: 12, min: 6 });
    const p = (await ask(120, { follow: ['Common'] })).body;
    expect(p.preview.fields.some((f: any) => f.item === 'Common')).toBe(false);
    const own = (await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Common', nominal: 14 })).body;
    expect(own.conflictsWith).toEqual([p.id]);
  });
  it('a restore that leaves the file as it was, but not what is remembered, makes a waiting percentage stale', async () => {
    await start(doc(t('Rare', 1, 1, 'alpha')));
    await set(150); const b = await set(200);
    const p = (await ask(250)).body;
    await back(`studio/${b}-before`);
    expect((await rig.get(`/api/proposals/${p.id}`)).body.status).toBe('stale');
  });
  it('refuses what cannot be meant', async () => {
    await start(doc(t('Common', 10, 5, 'alpha'), t('Twin', 5, 1, 'alpha'), t('Twin', 6, 1, 'alpha'), t('Other', 40, 20, 'beta')));
    expect((await ask(120, { follow: ['Common'], except: ['Common'] })).status).toBe(400);
    expect((await ask(120, { stock: { Common: 12 }, keep: ['Common'] })).status).toBe(400);
    for (const v of [-1, 1000, 1.5, '3', null]) expect((await ask(120, { stock: { Common: v } })).status, String(v)).toBe(400);
    expect((await ask(120, { stock: [] })).status).toBe(400);
    expect((await ask(120, { follow: ['Other'] })).body.error.message).toContain('so it cannot be put back to stock here');
    expect((await ask(120, { follow: ['Twin'] })).body.error.code).toBe('locked-entry');
    expect((await ask(100, { follow: ['Common'] })).body.error.code).toBe('no-change');
  });
});

describe('review of 23 Dec 2026', () => {
  const swap = (from: string, to: string) => save(onDisk().replace(from, to), 'a new version of the mod');
  const count = (name: string, nominal: number, min: number) => new RegExp(`name="${name}">\\r\\n    <nominal>${nominal}</nominal>\\r\\n    <min>${min}<`);
  it('A-1: an item set by hand and then changed outside Studio is not called "set by you"', async () => {
    await start();
    await hand('Common', { nominal: 33, min: 17 });
    expect((await item('Common')).own).toBe('hand');
    swap('<nominal>33</nominal>\r\n    <min>17', '<nominal>25</nominal>\r\n    <min>5');
    expect(await item('Common')).toEqual({ now: [25, 5], stock: [10, 5], own: 'outside' });
    const p = (await ask(150)).body;
    expect(p.preview.group).toMatchObject({ own: [], outside: ['Common'] });
    await rig.post(`/api/proposals/${p.id}/reject`, {});
    await set(100, { keep: ['Common'] }); // the owner keeps the outside number: from now on it is his
    expect((await item('Common')).own).toBe('hand');
    swap('<nominal>25</nominal>\r\n    <min>5', '<nominal>26</nominal>\r\n    <min>5');
    expect((await item('Common')).own).toBe('outside');
    await hand('Common', { nominal: 40, min: 5 }); // only the nominal changes; the min from outside is part of what he set
    expect(await item('Common')).toEqual({ now: [40, 5], stock: [10, 5], own: 'hand' });
    expect(onDisk()).toMatch(count('Common', 40, 5));
  });
  it('B-4: a nominal set by hand on an item whose min was changed outside: the item is his', async () => {
    await start();
    swap('<nominal>10</nominal>\r\n    <min>5', '<nominal>10</nominal>\r\n    <min>7');
    expect((await item('Common')).own).toBe(null); // before Studio's first batch: that is how it came in
    await set(120, { except: ['Common'] });
    swap('<nominal>10</nominal>\r\n    <min>7', '<nominal>10</nominal>\r\n    <min>8');
    expect((await item('Common')).own).toBe('outside');
    await hand('Common', { nominal: 11, min: 8 });
    expect(await item('Common')).toEqual({ now: [11, 8], stock: [10, 7], own: 'hand' });
  });
  it('B-4: two files with the same item names have their own stock amounts', async () => {
    await start(doc(t('Same', 10, 5, 'alpha')));
    const other = 'server-copy/mods/Some-Mod/types.xml';
    rig.repo.write(other, doc(t('Same', 50, 20, 'alpha'))); rig.repo.git('add', '-A', '--', 'server-copy'); rig.repo.git('commit', '-q', '-m', 'a mod');
    const stock = async (f: string) => { const e = (await rig.get(`/api/types?file=${encodeURIComponent(f)}`)).body.entries[0]; return [e.stock.nominal, e.stock.min]; };
    expect([await stock(TYPES), await stock(other), await stock(TYPES)]).toEqual([[10, 5], [50, 20], [10, 5]]);
  });
  it('B-2: a restore can bring back only a percentage', async () => {
    await start(doc(t('Rare', 1, 1, 'alpha'), t('Other', 40, 20, 'beta')));
    await set(150); await set(200); await hand('Other', { nominal: 50 });
    await back('studio/B-0002-before');
    expect(await percents()).toEqual([{ category: 'alpha', percent: 150 }]);
    const was = onDisk();
    const { body } = await rig.post('/api/rollbacks/preview', { target: 'studio/B-0003-before' });
    expect(body).toMatchObject({ undone: [], files: [], nothingToDo: false, economy: true });
    await back('studio/B-0003-before');
    expect(onDisk()).toBe(was);
    expect(await percents()).toEqual([{ category: 'alpha', percent: 200 }]);
    expect((await rig.post('/api/rollbacks/preview', { target: 'studio/B-0003-before' })).body).toMatchObject({ nothingToDo: true });
  });
  it('A-3: a stock amount typed and typed back gives the original file, byte for byte', async () => {
    await start(doc(t('Odd', 10, 3, 'alpha'), t('MinAbove', 10, 30, 'alpha'), t('Common', 10, 5, 'alpha')));
    const was = onDisk();
    await set(100, { stock: { Odd: 11, MinAbove: 12, Common: 0 } });
    expect(onDisk()).not.toBe(was);
    await set(100, { stock: { Odd: 10, MinAbove: 10, Common: 10 } });
    expect(onDisk()).toBe(was);
  });
  it('"could not tell" is not "stale": when the history cannot be read just now, the list says so and nothing is approved or applied', async () => {
    await start();
    await set(120);
    const a = (await ask(150)).body; const b = (await rig.post('/api/proposals', { kind: 'types-percent', file: TYPES, category: 'beta', percent: 150 })).body;
    await rig.post(`/api/proposals/${b.id}/reject`, {});
    const file = join(rig.repo.root, 'studio', 'ledger', 'B-0001.json'); const text = readFileSync(file, 'utf8');
    writeFileSync(file, '{ "batch"');
    const seen = (await rig.get(`/api/proposals/${a.id}`)).body;
    expect(seen.status).toBe('pending'); expect(seen.revision).toBe(a.revision);
    expect(seen.preview.warnings.join()).toMatch(/Studio cannot work out the stock amounts/);
    const no = await rig.post(`/api/proposals/${a.id}/approve`, {});
    expect(no.status).toBeGreaterThanOrEqual(400); expect(no.body.error.message ?? no.body.message).toMatch(/Studio cannot work out the stock amounts/);
    writeFileSync(file, text);
    expect((await rig.post(`/api/proposals/${a.id}/approve`, {})).status).toBe(200);
    writeFileSync(file, '{ "batch"');
    const was = onDisk();
    expect((await rig.post('/api/batches', { proposalIds: [a.id] })).status).toBeGreaterThanOrEqual(400);
    expect(onDisk()).toBe(was);
    writeFileSync(file, text);
    expect((await rig.post('/api/batches', { proposalIds: [a.id] })).status).toBe(201);
  });
});
