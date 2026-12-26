// Goal 3 of milestone 2 through the real service: a percentage for one subcategory of a category, from the proposal to the file, History and back.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { rollBack, type Api } from './api-helpers';
import { groupsIn } from '../src/api/subcategories';
import { CARBINES, FILE, OTHER, own, RIFLES, studio as start } from './m2-economy-rig';

// Git is several times slower on Windows, and each of these saves more than once.
vi.setConfig({ testTimeout: 240000 });
const undo: (() => void | Promise<void>)[] = [];
afterEach(async () => { while (undo.length) await undo.pop()!(); });
const studio = () => start(undo);

describe('a percentage for one subcategory', () => {
  it('moves its items only, from their stock, always rounded up, and is remembered for it alone', async () => {
    const s = await studio(); const p = await s.propose(150, RIFLES);
    expect(p.body.preview.group).toMatchObject({ category: 'weapons', part: { id: RIFLES, name: 'Assault rifles' }, percent: 150, was: 100, items: 3, before: 31, after: 47 }); expect(p.body.summary).toBe('weapons, Assault rifles: 150% of stock (3 items)');
    expect(new Set(p.body.preview.fields.map((f: any) => f.item))).toEqual(new Set(['Red_AssaultRifle', 'Blue_AssaultRifle', 'Grey_AssaultRifle']));
    await s.save(await s.approve(p));
    expect([s.counts('Red_AssaultRifle'), s.counts('Blue_AssaultRifle'), s.counts('Grey_AssaultRifle')]).toEqual([[12, 9], [5, 4], [30, 15]]); // done means 1 and 2
    expect([s.counts('Red_Carbine'), s.counts('Zorb'), s.counts('Red_Vest'), s.counts('Thing')]).toEqual([[10, 5], [10, 4], [5, 2], [5, 5]]);
    expect(await s.at()).toEqual({ ok: true, percents: [], parts: [{ category: 'weapons', group: RIFLES, percent: 150 }] });
    expect(s.file(OTHER)).toContain('<nominal>4</nominal>'); // another file has percentages of its own
    expect(s.file()).not.toMatch(/assault rifles/i); // the name of a subcategory is never in a server file
  });
  it('does not stack: 20 at 120%, then at 110%, is 22', async () => {
    const s = await studio(); await s.set(120, RIFLES); expect(s.counts('Grey_AssaultRifle')).toEqual([24, 12]);
    const p = await s.propose(110, RIFLES); expect(p.body.preview.group.was).toBe(120); await s.save(await s.approve(p)); expect(s.counts('Grey_AssaultRifle')).toEqual([22, 11]); // done means 3
    expect((await s.at()).parts).toEqual([{ category: 'weapons', group: RIFLES, percent: 110 }]);
  });
  it('goes on from what is remembered: the rest of the category keeps its percentage, and an item the owner set does not move', async () => {
    const s = await studio(); await s.set(200); expect(s.counts('Red_Carbine')).toEqual([20, 10]);
    await s.save(await s.approve(await s.post('/api/proposals', { kind: 'types', file: FILE, name: 'Red_AssaultRifle', nominal: 11 }))); const mine = s.counts('Red_AssaultRifle');
    const p = await s.propose(50, RIFLES); expect(p.body.preview.group).toMatchObject({ was: 200, own: ['Red_AssaultRifle'], items: 2 }); await s.save(await s.approve(p));
    expect([s.counts('Red_AssaultRifle'), s.counts('Grey_AssaultRifle'), s.counts('Red_Carbine')]).toEqual([mine, [10, 5], [20, 10]]); // done means 5
    expect(await s.at()).toMatchObject({ percents: [{ category: 'weapons', percent: 200 }], parts: [{ category: 'weapons', group: RIFLES, percent: 50 }] });
    // back to stock gives it the percentage of its subcategory
    await s.set(50, RIFLES, { follow: ['Red_AssaultRifle'] }); expect(s.counts('Red_AssaultRifle')).toEqual([4, 3]);
  });
  it('the items in no subcategory are a group of their own', async () => {
    const s = await studio(); const p = await s.propose(150, null); expect(p.body.preview.group).toMatchObject({ part: { id: null, name: 'Not sorted yet' }, items: 1, zeros: 1 }); expect(p.body.summary).toBe('weapons, Not sorted yet: 150% of stock (1 item)');
    await s.save(await s.approve(p)); expect([s.counts('Zorb'), s.counts('Zig'), s.counts('Red_Carbine'), s.counts('Red_AssaultRifle')]).toEqual([[15, 6], [0, 0], [10, 5], [8, 6]]);
    expect((await s.at()).parts).toEqual([{ category: 'weapons', group: null, percent: 150 }]);
  });
  it('one percentage for the whole category takes the place of those of its subcategories, and says which', async () => {
    const s = await studio(); await s.set(150, RIFLES); await s.set(50, null); const p = await s.propose(100);
    expect(p.status, JSON.stringify(p.body)).toBe(201); expect(p.body.preview.group.parts).toEqual([{ name: 'Assault rifles', was: 150 }, { name: 'Not sorted yet', was: 50 }]); await s.save(await s.approve(p));
    expect(s.file()).toBe(own); expect(await s.at()).toEqual({ ok: true, percents: [{ category: 'weapons', percent: 100 }] });
    expect((await s.propose(100)).body.error).toMatchObject({ code: 'no-change' });
  });
  it('100% for a whole category is a change also when no number moves, while one of its subcategories has another', async () => {
    const s = await studio(); await s.save(await s.approve(await s.post('/api/proposals', { kind: 'types', file: FILE, name: 'Zorb', nominal: 3 })));
    await s.set(150, null); expect(s.counts('Zorb')[0]).toBe(3); // the only one with stock is the owner's own, so nothing moved
    const p = await s.propose(100); expect(p.status, JSON.stringify(p.body)).toBe(201); expect(p.body.preview.fields).toEqual([]); await s.save(await s.approve(p)); expect((await s.at()).parts).toBeUndefined();
  });
  it('is refused when it says nothing new, or is not about a subcategory of that category', async () => {
    const s = await studio(); await s.set(150, RIFLES); const no = async (r: Promise<Api>) => { const { status, body } = await r; return [status, body.error?.code, body.error?.message]; };
    expect((await no(s.propose(150, RIFLES)))[1]).toBe('no-change'); expect((await no(s.propose(100, CARBINES)))[1]).toBe('no-change');
    expect((await no(s.propose(150, 'vests')))[0]).toBe(422); expect((await no(s.propose(150, 'nothing')))[0]).toBe(422); expect((await no(s.propose(150, 'smgs')))[0]).toBe(422); // that one has no item in this file
    expect((await no(s.propose(150, '')))[0]).toBe(400); expect((await no(s.propose(150, 7 as any)))[0]).toBe(400); expect((await no(s.propose(150, RIFLES, { category: null })))[0]).toBe(400);
    for (const [k, v] of [['follow', ['Red_Carbine']], ['keep', ['Red_Carbine']], ['except', ['Red_Carbine']], ['stock', { Red_Carbine: 4 }]] as const) expect((await no(s.propose(120, RIFLES, { [k]: v })))[0], k).toBeGreaterThanOrEqual(400);
  });
});

describe('which subcategory each item is in', () => {
  it('is given with the list, for one file, and by the category in that file', async () => {
    const s = await studio(); const { body } = await s.get(`/api/types/subcategories?file=${encodeURIComponent(FILE)}`);
    expect(body.of).toEqual({ Red_AssaultRifle: RIFLES, Blue_AssaultRifle: RIFLES, Grey_AssaultRifle: RIFLES, Red_Carbine: CARBINES, Blue_Carbine: CARBINES, Red_Vest: 'vests' }); expect(body.groups).toContainEqual({ id: RIFLES, category: 'weapons', name: 'Assault rifles' }); expect(body.zones).toEqual(['Tier1']);
    expect((await s.get(`/api/types/subcategories?file=${encodeURIComponent(OTHER)}`)).body.of).toEqual({ Mod_AssaultRifle: RIFLES }); expect((await s.get('/api/types/subcategories?file=nope.xml')).status).toBeGreaterThanOrEqual(400);
  });
  it('an item counts in a subcategory only when its loot file gives it that category; if not, it is not sorted yet', () => {
    const list = { groups: [{ id: RIFLES, category: 'weapons', name: 'Assault rifles', rule: [], tiers: [] }] } as unknown as Parameters<typeof groupsIn>[2]; const item = (name: string, category: string | null) => ({ path: FILE, name, group: RIFLES, category });
    const sorting = { own: [item('A', 'weapons'), item('B', 'clothes'), item('C', null)], families: [{ path: FILE, group: RIFLES, items: [{ name: 'D', category: 'weapons' }, { name: 'E', category: null }] }, { path: OTHER, group: RIFLES, items: [{ name: 'F', category: 'weapons' }] }] } as unknown as Parameters<typeof groupsIn>[1];
    expect([...groupsIn(FILE, sorting, list).keys()]).toEqual(['A', 'D']);
  });
  it('a proposal made before an item was moved to another subcategory is out of date after it', async () => {
    const s = await studio(); const p = await s.propose(150, RIFLES); expect(p.status).toBe(201);
    await s.save(await s.approve(await s.list(undefined, { to: CARBINES, items: [{ file: FILE, names: ['Red_AssaultRifle'], category: 'weapons' }] })));
    expect((await s.get(`/api/proposals`)).body.proposals.find((x: any) => x.id === p.body.id).status).toBe('stale'); expect((await s.post(`/api/proposals/${p.body.id}/approve`, { revision: p.body.revision })).status).toBe(409);
    expect((await s.propose(150, RIFLES)).body.preview.group.items).toBe(2);
  });
});

describe('a record of it that Studio never writes', () => {
  it.each<[string, (n: any) => void]>([
    ['a subcategory without a name', (n) => { delete n.group.said; }], ['one whose number is no text', (n) => { n.group.id = 7; }], ['one without a category', (n) => { n.category = null; }],
    ['one without a percentage', (n) => { delete n.percent; delete n.was; }], ['one that also takes the place of others', (n) => { n.parts = [{ id: CARBINES, said: 'Carbines', was: 100 }]; }],
  ])('is not used, and is named: %s', async (_what, f) => {
    const s = await studio(); const b = await s.set(150, RIFLES); const path = `studio/ledger/${b}.json`; const record = JSON.parse(s.file(path)); f(record.economy[0]); s.repo.write(path, JSON.stringify(record, null, 2)); s.repo.git('add', '-A', '--', 'studio/ledger'); s.repo.git('commit', '-q', '-m', 'damaged');
    expect(await s.at()).toEqual({ ok: false, message: expect.stringContaining(`its own record of ${b} in studio/ledger`), percents: [] }); expect((await s.propose(120, RIFLES)).status).toBeGreaterThanOrEqual(400);
  });
});

describe('two open proposals', () => {
  it('for two subcategories go together, and with one for the whole category they do not', async () => {
    const s = await studio(); const rifles = (await s.propose(150, RIFLES)).body.id, carbines = (await s.propose(120, CARBINES)).body.id; expect(await s.clashes(rifles)).toEqual([]);
    const whole = await s.propose(110); expect(await s.clashes(rifles)).toEqual([whole.body.id]); expect(await s.clashes(whole.body.id)).toEqual([rifles, carbines]);
    expect((await s.post(`/api/proposals/${whole.body.id}/approve`, { revision: whole.body.revision })).body.error.code).toBe('conflict'); await s.post(`/api/proposals/${whole.body.id}/reject`);
    const again = await s.propose(130, RIFLES); expect(await s.clashes(again.body.id)).toEqual([rifles]); await s.post(`/api/proposals/${again.body.id}/reject`);
    for (const id of [rifles, carbines]) await s.approve({ status: 201, body: (await s.get('/api/proposals')).body.proposals.find((x: any) => x.id === id) });
    await s.save(rifles, carbines); expect([s.counts('Red_AssaultRifle'), s.counts('Red_Carbine')]).toEqual([[12, 9], [12, 6]]); expect((await s.at()).parts).toEqual([{ category: 'weapons', group: RIFLES, percent: 150 }, { category: 'weapons', group: CARBINES, percent: 120 }]);
  });
  it('also clash when neither moves a number', async () => {
    // Zig has no stock and Zorb is the owner's own, so a percentage for them changes nothing in the file
    const s = await studio(); await s.save(await s.approve(await s.post('/api/proposals', { kind: 'types', file: FILE, name: 'Zorb', nominal: 3 })));
    const part = await s.propose(150, null), whole = await s.propose(100, undefined, { stock: { Zig: 2 } }); expect(part.body.preview.fields).toEqual([]); expect(await s.clashes(part.body.id)).toEqual([whole.body.id]);
  });
});

describe('History and going back', () => {
  it('names the subcategory, says what took its place, and a restore brings the percentage back with the numbers', async () => {
    const s = await studio(); const first = await s.set(150, RIFLES); await s.set(120, CARBINES); const third = await s.set(110, RIFLES); const status = async () => (await s.rows()).filter((r) => r.field === 'percentOfStock').map((r) => `${r.item}: ${r.oldValue} > ${r.newValue} = ${r.status}`);
    expect(await status()).toEqual(['weapons, Assault rifles: 100% > 150% = replaced by B-0003', 'weapons, Carbines: 100% > 120% = in effect', 'weapons, Assault rifles: 150% > 110% = in effect']);
    const whole = await s.set(130);
    expect(await status()).toEqual([`weapons, Assault rifles: 100% > 150% = replaced by ${third}`, `weapons, Carbines: 100% > 120% = replaced by ${whole}`, `weapons, Assault rifles: 150% > 110% = replaced by ${whole}`, 'weapons: 100% > 130% = in effect', 'weapons, Assault rifles: 110% > 130% = in effect', 'weapons, Carbines: 120% > 130% = in effect']);
    expect((await rollBack(s.post, `studio/${first}-after`)).status).toBeLessThan(300); expect(s.counts('Red_AssaultRifle')).toEqual([12, 9]); expect(s.counts('Red_Carbine')).toEqual([10, 5]); expect((await s.at()).parts).toEqual([{ category: 'weapons', group: RIFLES, percent: 150 }]);
    expect((await status()).map((r) => r.split(' = ')[1])).toEqual(['in effect', ...Array(5).fill('rolled back')]);
  });
});
