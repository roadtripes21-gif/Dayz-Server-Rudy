// Economy percentages measured from stock and remembered (owner, 22 and 23 Dec 2026). SYNTHETIC fixtures in a throw-away repo, through the real HTTP service.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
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
    // also the numbers above 999; only the min that came in above its nominal is not written back (R-035, Codex X-12)
    expect(onDisk()).toBe(XML.replace('<nominal>10</nominal>\r\n    <min>30</min>', '<nominal>10</nominal>\r\n    <min>10</min>'));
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
    rig.repo.write(rel, JSON.stringify(old, null, 2) + '\n'); rig.repo.git('add', '-A', '--', 'studio/ledger'); rig.repo.git('commit', '-q', '--amend', '--no-edit'); rig.repo.git('tag', '-f', `studio/${b}-after`); // as an older Studio wrote it, in that same save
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
    await start(doc(t('Odd', 10, 3, 'alpha'), t('Common', 10, 5, 'alpha')));
    const was = onDisk();
    await set(100, { stock: { Odd: 11, Common: 0 } });
    expect(onDisk()).not.toBe(was);
    await set(100, { stock: { Odd: 10, Common: 10 } });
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

describe('Codex review of 23 Dec 2026', () => {
  const ledger = (id: string) => join(rig.repo.root, 'studio', 'ledger', `${id}.json`);
  const change = (id: string, f: (r: any) => void) => { const r = JSON.parse(readFileSync(ledger(id), 'utf8')); f(r); writeFileSync(ledger(id), JSON.stringify(r, null, 2) + '\n'); };
  const at = async (file: string) => (await rig.get(`/api/types?file=${encodeURIComponent(file)}`)).body;
  const one = (body: any, name = 'Q') => { const e = body.entries.find((x: any) => x.name === name); return { now: [e.nominal, e.min], stock: e.stock && [e.stock.nominal, e.stock.min], own: e.own }; };
  const move = (from: string, to: string, message = 'a new name') => { mkdirSync(dirname(join(rig.repo.root, to)), { recursive: true }); rig.repo.git('mv', from, to); rig.repo.git('commit', '-q', '-m', message); };
  const Q = doc(t('Q', 10, 4, 'alpha'), t('R', 40, 20, 'alpha'), t('S', 8, 8, 'beta'), t('T', 3, 1, 'beta'));

  describe('X-4, X-9: a record that is gone or damaged is never passed over', () => {
    it('the record of a restore is gone: no stock amount, no percentage, no status and no restore, but the reason', async () => {
      await start(Q);
      const b = await set(120);
      await back(`studio/${b}-before`);
      expect(await percents()).toEqual([]);
      rmSync(ledger('R-0001')); await rig.restart();
      const why = 'its own record of R-0001 is missing from studio/ledger';
      const r = await read();
      expect(r.remembered).toEqual({ ok: false, message: expect.stringContaining(why), percents: [] });
      expect(one(r)).toEqual({ now: [10, 4], stock: null, own: null });
      expect((await ask(110)).body.error).toMatchObject({ code: 'history-unavailable', message: expect.stringContaining(why) });
      const h = (await rig.get('/api/history')).body;
      expect(h.unavailable).toContain(why);
      expect(new Set(h.entries.map((e: any) => e.status))).toEqual(new Set(['unavailable']));
      expect((await rig.post('/api/rollbacks/preview', { target: `studio/${b}-after` })).body.error).toMatchObject({ code: 'history-unavailable', message: expect.stringContaining(why) });
      expect((await rig.get('/api/export')).body.error.message).toContain(why);
      rig.repo.git('checkout', '--', 'studio/ledger/R-0001.json');
      expect((await read()).remembered).toEqual({ ok: true, percents: [] });
      expect((await rig.get('/api/history')).body.unavailable).toBeUndefined();
    });
    it('a record that was deleted by hand and committed is missed too', async () => {
      await start(Q);
      const b = await set(120);
      await back(`studio/${b}-before`);
      rig.repo.git('rm', '-q', 'studio/ledger/R-0001.json'); rig.repo.git('commit', '-q', '-m', 'tidying');
      expect((await read()).remembered.message).toContain('its own record of R-0001 is missing');
    });
    it('a record that still reads, but is not what Studio saved', async () => {
      await start(Q);
      const b = await set(120);
      change(b, (r) => { r.economy[0].percent = 90; });
      const why = `its own record of ${b} in studio/ledger is not as Studio saved it`;
      expect((await read()).remembered).toEqual({ ok: false, message: expect.stringContaining(why), percents: [] });
      expect((await rig.get('/api/history')).body.unavailable).toContain(why);
    });
    it.each<[string, (r: any) => void]>([
      ['a percentage Studio never offers', (r) => { r.economy[0].percent = 900; }], ['no percentage before it', (r) => { delete r.economy[0].was; }],
      ['a stock amount that is no number', (r) => { r.economy[0].stock[0].nominal = 'many'; }], ['a list that is no list', (r) => { r.economy[0].follow = 'Q'; }],
      ['a nominal that is no number', (r) => { r.entries[0].newValue = '-'; }],
    ])('and one that was saved in Git like that: %s', async (_what, f) => {
      await start(Q);
      const b = await set(120, { stock: { R: 50 } });
      change(b, f); rig.repo.git('add', '-A', '--', 'studio/ledger'); rig.repo.git('commit', '-q', '-m', 'damaged');
      expect((await read()).remembered).toEqual({ ok: false, message: expect.stringContaining(`its own record of ${b} in studio/ledger holds something Studio never writes`), percents: [] });
    });
    it.each([['empty, as after a power cut', ''], ['cut off', '{"batch": "B-0'], ['no record at all', 'null']])('a record that cannot be read is named everywhere, also in History: %s', async (_what, bytes) => {
      await start(Q);
      const b = await set(120);
      rig.repo.write(`studio/ledger/${b}.json`, bytes);
      const why = `its own record of ${b} in studio/ledger cannot be read`;
      expect((await read()).remembered.message).toContain(why);
      const h = await rig.get('/api/history'); expect([h.status, h.body.unavailable]).toEqual([200, expect.stringContaining(why)]);
      expect((await rig.post('/api/rollbacks/preview', { target: `studio/${b}-before` })).body.error.message).toContain(why);
      expect((await rig.get('/api/export')).body.error.message).toContain(why);
    });
    it('other line endings, as another Git program may write them, are not damage', async () => {
      await start(Q);
      const b = await set(120);
      writeFileSync(ledger(b), readFileSync(ledger(b), 'utf8').replace(/\n/g, '\r\n'));
      expect((await read()).remembered).toEqual({ ok: true, percents: [{ category: 'alpha', percent: 120 }] });
    });
  });

  it('X-5: what is remembered is recorded like any change: what it was, what it became and which proposal it comes from; History shows it and what replaced it', async () => {
    await start(doc(t('Q', 1, 1, 'alpha'), t('R', 20, 12, 'alpha')));
    const first = await set(150);
    const p = (await ask(160, { except: ['R'], stock: { Q: 1 } })).body; // Q has 2 at both
    const b = await apply(p.id);
    const record = JSON.parse(readFileSync(ledger(b), 'utf8'));
    expect(record).toMatchObject({ entries: [], economy: [{ path: TYPES, proposal: p.id, category: 'alpha', was: 150, percent: 160 }] });
    const rows = async (batch: string) => (await rig.get('/api/history')).body.entries.filter((e: any) => e.batch === batch && !['nominal', 'min'].includes(e.field));
    expect(await rows(b)).toEqual([{ batch: b, path: TYPES, item: 'alpha', field: 'percentOfStock', oldValue: '150%', newValue: '160%', proposal: p.id, source: 'manual', status: 'in effect' }]);
    expect(await rows(first)).toMatchObject([{ field: 'percentOfStock', oldValue: '100%', newValue: '150%', status: `replaced by ${b}` }]);
    await hand('R', { nominal: 33, min: 20 });
    const c = await set(160, { stock: { R: 30 }, follow: ['R'] });
    expect(await rows(c)).toMatchObject([
      { item: 'R', field: 'stockNominal', oldValue: '20', newValue: '30' }, { item: 'R', field: 'stockMin', oldValue: '12', newValue: '18' },
      { item: 'R', field: 'setBy', oldValue: 'you', newValue: 'the percentage', status: 'in effect' }]);
    const d = await hand('R', { nominal: 40, min: 20 }); // typing a number decides again who sets it
    expect((await rows(c)).at(-1).status).toBe(`replaced by ${d}`);
    await back(`studio/${b}-before`);
    expect((await rows(first))[0].status).toBe('in effect');
    expect((await rows(b))[0].status).toBe('rolled back');
  });

  describe('X-6: only "Back to stock" releases an item the owner set', () => {
    it('its stock amount typed again changes nothing', async () => {
      await start(doc(t('Q', 20, 12, 'alpha'), t('R', 10, 5, 'alpha')));
      await set(120); await hand('Q', { nominal: 33, min: 20 });
      expect((await ask(120, { stock: { Q: 20 } })).body.error.code).toBe('no-change');
      const p = (await ask(130, { stock: { Q: 20 } })).body;
      expect(p.preview.group).toMatchObject({ own: ['Q'], follow: [], stock: [] });
      await apply(p.id);
      expect(await item('Q')).toEqual({ now: [33, 20], stock: [20, 12], own: 'hand' });
    });
    it('another stock amount is remembered, and used once it is put back', async () => {
      await start(doc(t('Q', 20, 12, 'alpha')));
      await set(120); await hand('Q', { nominal: 33, min: 20 });
      const p = (await ask(120, { stock: { Q: 30 } })).body;
      expect(p.preview).toMatchObject({ fields: [], group: { items: 0, own: ['Q'], follow: [], stock: [{ name: 'Q', from: 20, to: 30 }] } });
      await apply(p.id);
      expect(await item('Q')).toEqual({ now: [33, 20], stock: [30, 18], own: 'hand' });
      await set(120, { follow: ['Q'] });
      expect(await item('Q')).toEqual({ now: [36, 22], stock: [30, 18], own: null });
    });
  });

  it('X-10: a restore can bring back only the mark "set by you"', async () => {
    await start(Q);
    const a = await hand('Q', { nominal: 20, min: 8 }); const b = await hand('Q', { nominal: 10, min: 4 });
    expect((await item('Q')).own).toBe('hand');
    await back(`studio/${a}-before`);
    expect((await item('Q')).own).toBe(null);
    expect((await rig.post('/api/rollbacks/preview', { target: `studio/${b}-after` })).body).toMatchObject({ undone: [], files: [], nothingToDo: false, economy: true });
    await back(`studio/${b}-after`);
    expect(await item('Q')).toEqual({ now: [10, 4], stock: [10, 4], own: 'hand' });
    expect((await rig.post('/api/rollbacks/preview', { target: `studio/${b}-after` })).body.nothingToDo).toBe(true);
  });

  describe('X-11: a types file that gets a new name keeps what Studio remembers', () => {
    const CAPS = TYPES.replace('types', 'Types'); const MOVED = 'server-copy/mpmissions/empty.deerisle/db/mine/my_types.xml';
    const kept = { now: [19, 8], stock: [10, 4], own: 'hand' };
    it('another name in another folder', async () => {
      const to = MOVED;
      await start(Q);
      await set(120); await hand('Q', { nominal: 19 });
      move(TYPES, to);
      const r = await at(to);
      expect(r.remembered).toEqual({ ok: true, percents: [{ category: 'alpha', percent: 120 }] });
      expect(one(r)).toEqual(kept);
      const p = await rig.post('/api/proposals', { kind: 'types-percent', file: to, category: 'alpha', percent: 150, follow: ['Q'] });
      await apply(p.body.id);
      expect(one(await at(to))).toEqual({ now: [15, 6], stock: [10, 4], own: null });
      expect(one(await at(to), 'R')).toEqual({ now: [60, 30], stock: [40, 20], own: null });
      // back to before it was renamed, and forward again
      await back('studio/B-0002-after');
      expect(one(await read())).toEqual(kept);
      await back('studio/B-0003-after');
      expect(one(await at(to))).toEqual({ now: [15, 6], stock: [10, 4], own: null });
      expect((await at(to)).remembered.percents).toEqual([{ category: 'alpha', percent: 150 }]);
    });
    it('only the capitals change, saved in Git', async () => { // no restore across it here: Windows has one file where Git has two, so a restore refuses there (older than this)
      await start(Q);
      await set(120); await hand('Q', { nominal: 19 });
      move(TYPES, CAPS);
      const r = await at(CAPS);
      expect(r.remembered).toEqual({ ok: true, percents: [{ category: 'alpha', percent: 120 }] });
      expect(one(r)).toEqual(kept);
      await apply((await rig.post('/api/proposals', { kind: 'types-percent', file: CAPS, category: 'alpha', percent: 150, follow: ['Q'] })).body.id);
      expect(one(await at(CAPS))).toEqual({ now: [15, 6], stock: [10, 4], own: null });
    });
    it('one mod\'s file away and another mod\'s in, in one save: not taken for the same file, however alike they look to Git', async () => {
      const mod = (names: string[]) => doc(names.map((n, i) => t(n, 10 + i, 4, 'alpha').replace('<min>', '<lifetime>7200</lifetime><restock>1800</restock><min>')).join(''));
      const all = 'ABCDEFGHIJ'.split(''); const alike = all.map((n, i) => (i < 4 ? n : `Other${n}`));
      await start(mod(all));
      await set(120);
      const now = readFileSync(join(rig.repo.root, TYPES), 'utf8');
      mkdirSync(dirname(join(rig.repo.root, MOVED)), { recursive: true });
      rig.repo.git('mv', TYPES, MOVED); rig.repo.write(MOVED, alike.reduce((x, n, i) => x.replace(`name="${all[i]}"`, `name="${n}"`), now)); rig.repo.git('add', '-A', '--', 'server-copy'); rig.repo.git('commit', '-q', '-m', 'mods');
      expect(rig.repo.git('show', '-M', '--name-status', '--format=', 'HEAD')).toMatch(/^R\d+/); // Git does call it a rename
      const r = await at(MOVED);
      expect(r.remembered).toEqual({ ok: true, percents: [], note: expect.stringContaining(`Studio changed ${TYPES} before, and that file is gone now.`) });
      expect(one(r, 'A')).toEqual({ now: [12, 5], stock: [12, 5], own: null });
    });
    it('a number changed by hand in the same save is still "changed outside Studio"', async () => {
      await start(Q);
      await set(120);
      rig.repo.git('mv', TYPES, MOVED.replace('mine/', '')); const to = MOVED.replace('mine/', '');
      rig.repo.write(to, readFileSync(join(rig.repo.root, to), 'utf8').replace('<nominal>12</nominal>', '<nominal>77</nominal>')); rig.repo.git('add', '-A', '--', 'server-copy'); rig.repo.git('commit', '-q', '-m', 'both');
      expect(one(await at(to))).toEqual({ now: [77, 5], stock: [10, 4], own: 'outside' });
    });
    it('on Windows a file renamed by capitals only, which Git does not notice, is still the same file', async () => {
      await start(Q);
      await set(120); await hand('Q', { nominal: 19 });
      renameSync(join(rig.repo.root, TYPES), join(rig.repo.root, CAPS));
      expect(one(await at(CAPS))).toEqual(kept);
      const r = (await at(CAPS)).remembered;
      expect(r).toEqual({ ok: true, percents: [{ category: 'alpha', percent: 120 }], note: expect.stringContaining(`Git knows this file as ${TYPES}, with other capital letters.`) }); // saving would be refused, so that is said first
    });
    it('a new name on disk that is not saved in Git yet: that is said, nothing can be saved, and the memory is back once it is saved (review of the fixes, 1)', async () => {
      await start(Q);
      await set(120);
      const to = TYPES.replace('types', 'my_types'); renameSync(join(rig.repo.root, TYPES), join(rig.repo.root, to));
      const r = await at(to);
      expect(r.remembered).toEqual({ ok: true, percents: [], note: expect.stringContaining('This file is not saved in Git yet') });
      const p = await rig.post('/api/proposals', { kind: 'types-percent', file: to, category: 'alpha', percent: 110 });
      await rig.post(`/api/proposals/${p.body.id}/approve`, {});
      expect((await rig.post('/api/batches', { proposalIds: [p.body.id] })).status).toBe(409);
      rig.repo.git('add', '-A', '--', 'server-copy'); rig.repo.git('commit', '-q', '-m', 'a new name');
      expect((await at(to)).remembered).toEqual({ ok: true, percents: [{ category: 'alpha', percent: 120 }] });
      expect(one(await at(to))).toEqual({ now: [12, 5], stock: [10, 4], own: null });
      expect((await rig.get('/api/proposals')).body.proposals.find((x: any) => x.id === p.body.id).status).toBe('stale');
    });
    it('what a restore undid does not count: an item that came in again has the numbers it came in with now (review of the fixes, 4)', async () => {
      await start(Q);
      await set(120);
      const without = readFileSync(join(rig.repo.root, TYPES), 'utf8'); const withNew = (n: number) => without.replace('</types>', `${t('New', n, 5, 'alpha')}</types>`);
      save(withNew(50), 'a mod adds an item');
      await set(130);
      await back('studio/B-0001-after');
      expect(readFileSync(join(rig.repo.root, TYPES), 'utf8')).toBe(without);
      save(withNew(10), 'the item again, with another number');
      expect(await item('New')).toEqual({ now: [10, 5], stock: [10, 5], own: null });
    });
    it('a restore to before a rename: what had the old name since then does not count either (review of the fixes, 4)', async () => {
      await start(Q);
      await set(150);
      move(TYPES, MOVED);
      save(doc(t('Q', 70, 30, 'alpha')), 'another file under the old name');
      await set(200);
      await back('studio/B-0001-after');
      expect((await read()).remembered).toEqual({ ok: true, percents: [{ category: 'alpha', percent: 150 }] });
      expect(await item('Q')).toEqual({ now: [15, 6], stock: [10, 4], own: null });
    });
    it('another file under the old name starts afresh, and what happens to it is not the renamed one\'s', async () => {
      await start(Q);
      await set(120);
      move(TYPES, MOVED);
      save(doc(t('Q', 70, 30, 'alpha')), 'the new version of the game file');
      expect((await read()).remembered).toEqual({ ok: true, percents: [] });
      expect(await item('Q')).toEqual({ now: [70, 30], stock: [70, 30], own: null });
      await set(200);
      expect(await item('Q')).toEqual({ now: [140, 60], stock: [70, 30], own: null });
      expect((await at(MOVED)).remembered.percents).toEqual([{ category: 'alpha', percent: 120 }]);
      expect(one(await at(MOVED))).toEqual({ now: [12, 5], stock: [10, 4], own: null });
    });
    it('when it cannot be told that it is the same file, that is said', async () => {
      await start(Q);
      await set(120);
      rig.repo.git('rm', '-q', TYPES); rig.repo.git('commit', '-q', '-m', 'away');
      mkdirSync(dirname(join(rig.repo.root, MOVED)), { recursive: true });
      rig.repo.write(MOVED, Q); rig.repo.git('add', '-A', '--', 'server-copy'); rig.repo.git('commit', '-q', '-m', 'and here');
      const r = await at(MOVED);
      expect(r.remembered).toEqual({ ok: true, percents: [], note: expect.stringContaining(`Studio changed ${TYPES} before, and that file is gone now.`) });
      expect(one(r)).toEqual({ now: [10, 4], stock: [10, 4], own: null });
      await apply((await rig.post('/api/proposals', { kind: 'types-percent', file: MOVED, category: 'alpha', percent: 150 })).body.id);
      expect((await at(MOVED)).remembered).toEqual({ ok: true, percents: [{ category: 'alpha', percent: 150 }] }); // from here on it has a memory of its own
    });
  });

  it('X-12: going back to 100% never writes a min above its nominal, and leaves alone what is still as it came in', async () => {
    await start(doc(t('Q', 10, 30, 'alpha')));
    expect((await ask(100)).body.error.code).toBe('no-change');
    await set(120); await set(110);
    expect((await item('Q')).now).toEqual([11, 11]);
    const p = (await ask(100)).body;
    expect(p.preview.warnings).toEqual([]);
    await apply(p.id);
    expect(await item('Q')).toEqual({ now: [10, 10], stock: [10, 30], own: null });
    expect((await ask(100)).body.error.code).toBe('no-change');
  });
});
