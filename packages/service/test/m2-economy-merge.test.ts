// Goal 3 of milestone 2 through the real service: merging or removing a subcategory takes the amounts of its items along, through Proposals.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { rollBack } from './api-helpers';
import { CARBINES, FILE, RIFLES, studio as start } from './m2-economy-rig';

// Git is several times slower on Windows, and each of these saves more than once.
vi.setConfig({ testTimeout: 240000 });
const undo: (() => void | Promise<void>)[] = [];
afterEach(async () => { while (undo.length) await undo.pop()!(); });
const studio = () => start(undo);

const MERGE = { do: 'merge', group: CARBINES, into: RIFLES };
describe('a change to the list of subcategories that changes amounts', () => {
  it('merging one into another with another percentage takes the amounts along, in one proposal that says so', async () => {
    const s = await studio(); await s.set(120, CARBINES); await s.set(150, RIFLES); expect([s.counts('Red_Carbine'), s.counts('Blue_Carbine')]).toEqual([[12, 6], [9, 9]]); const before = s.file();
    const seen = await s.post('/api/proposals/check', { kind: 'sorting-list', change: MERGE }); expect(seen.status).toBe(200); expect((await s.get('/api/proposals')).body.proposals.filter((p: any) => p.kind === 'sorting-list')).toEqual([]);
    const p = await s.list(MERGE); expect(p.body.preview).toEqual(seen.body.preview); expect(p.body.preview.sorting).toBeUndefined();
    expect(p.body.preview.amounts.moves).toEqual([{ from: 120, to: 150, items: 2 }]); expect(p.body.preview.notes).toEqual(['2 items go from 120% to 150% of their stock.']);
    expect(p.body.preview.list).toMatchObject({ title: 'Subcategories', change: 'Carbines merged into Assault rifles, and 2 items get other amounts', suggested: false, added: 0, rows: [{ item: 'Red_Carbine', before: '12, min 6', after: '15, min 8' }, { item: 'Blue_Carbine', before: '9, min 9', after: '11, min 11' }] });
    expect(s.file()).toBe(before); await s.save(await s.approve(p)); expect([s.counts('Red_Carbine'), s.counts('Blue_Carbine'), s.counts('Red_AssaultRifle'), s.counts('Zorb')]).toEqual([[15, 8], [11, 11], [12, 9], [10, 4]]);
    expect((await s.at()).parts).toEqual([{ category: 'weapons', group: RIFLES, percent: 150 }]); // Carbines is not there any more, so nothing says it has one
    // from now on they go with Assault rifles, from the stock they came in with
    await s.set(100, RIFLES); expect([s.counts('Red_Carbine'), s.counts('Blue_Carbine'), s.counts('Red_AssaultRifle')]).toEqual([[10, 5], [7, 7], [8, 6]]);
  });
  it('undoing the merge brings the subcategory, its percentage and its amounts back, through Proposals too', async () => {
    const s = await studio(); await s.set(120, CARBINES); await s.set(150, RIFLES); const before = s.file(); const merged = await s.save(await s.approve(await s.list(MERGE)));
    const p = await s.list({ do: 'undo', change: `${merged}/0` }); expect(p.body.preview.amounts.moves).toEqual([{ from: 150, to: 120, items: 2 }]); await s.save(await s.approve(p));
    expect(s.file()).toBe(before); expect((await s.at()).parts).toEqual([{ category: 'weapons', group: CARBINES, percent: 120 }, { category: 'weapons', group: RIFLES, percent: 150 }]);
    const said = (await s.rows()).filter((r) => r.field === 'percentOfStock' || r.field === 'nominal').map((r) => `${r.batch} ${r.item}: ${r.status}`);
    expect(said).toEqual(expect.arrayContaining(['B-0001 weapons, Carbines: in effect', 'B-0002 weapons, Assault rifles: in effect', 'B-0003 Red_Carbine: replaced by B-0004', 'B-0004 Red_Carbine: in effect']));
  });
  it('removing one gives its items the percentage of the rest of the category', async () => {
    const s = await studio(); await s.set(200); await s.set(120, CARBINES); const p = await s.list({ do: 'remove', group: CARBINES }); expect(p.body.preview.amounts.moves).toEqual([{ from: 120, to: 200, items: 2 }]);
    await s.save(await s.approve(p)); expect([s.counts('Red_Carbine'), s.counts('Zorb')]).toEqual([[20, 10], [20, 8]]); expect((await s.at()).parts).toBeUndefined();
    expect((await s.rows()).find((r) => r.item === 'weapons, Carbines').status).toBe('replaced by B-0003');
  });
  it('leaves alone what the owner set himself, and says so; an amount above 999 stays too', async () => {
    const s = await studio(); await s.save(await s.approve(await s.post('/api/proposals', { kind: 'types', file: FILE, name: 'Red_Carbine', nominal: 33 }))); const mine = s.counts('Red_Carbine');
    await s.set(100, CARBINES, { stock: { Blue_Carbine: 900 } }); await s.set(120, RIFLES);
    const one = await s.list(MERGE); expect(one.body.preview.sorting).toMatchObject({ change: 'Carbines merged into Assault rifles', inFile: 0 }); expect(one.body.preview.list).toBeUndefined(); await s.post(`/api/proposals/${one.body.id}/reject`); // neither can move, so it is a change of the list alone
    await s.set(100, CARBINES, { stock: { Blue_Carbine: 10 } }); const two = await s.list(MERGE); expect(two.body.preview.notes).toEqual(['1 item goes from 100% to 120% of its stock.', 'Set by you, or changed outside Studio, so left alone: Red_Carbine.']); expect(two.body.preview.list.change).toBe('Carbines merged into Assault rifles, and 1 item gets another amount');
    await s.save(await s.approve(two)); expect([s.counts('Red_Carbine'), s.counts('Blue_Carbine')]).toEqual([mine, [12, 12]]);
  });
  it('changes no amount, and no file, when the two are at one percentage, or no subcategory has one of its own', async () => {
    const s = await studio(); await s.set(150); const p = await s.list(MERGE); expect(p.body.preview).toMatchObject({ fields: [], sorting: { inFile: 0, inStudio: 0 } }); expect(p.body.preview.amounts).toBeUndefined(); await s.post(`/api/proposals/${p.body.id}/reject`);
    await s.set(120, RIFLES); await s.set(120, CARBINES); expect((await s.list(MERGE)).body.preview.fields).toEqual([]);
  });
  it('rests on every percentage of that file: it does not go together with an open one, and is out of date when they change', async () => {
    const s = await studio(); await s.set(120, CARBINES); const point = await s.set(150, RIFLES); const p = await s.list(MERGE); const id = p.body.id as string;
    const rifles = (await s.propose(200, RIFLES)).body.id, rest = (await s.propose(110, null)).body.id, whole = (await s.propose(130)).body.id; expect(await s.clashes(id)).toEqual([rifles, rest, whole]);
    for (const x of [rifles, rest, whole]) { expect(await s.clashes(x)).toContain(id); await s.post(`/api/proposals/${x}/reject`); }
    expect((await rollBack(s.post, `studio/${point}-before`)).status).toBeLessThan(300); expect((await s.get('/api/proposals')).body.proposals.find((x: any) => x.id === id).status).toBe('stale'); expect((await s.list(MERGE)).body.preview.amounts.moves).toEqual([{ from: 120, to: 100, items: 2 }]);
  });
  it('does not go together with an open percentage of one of the two, also when no amount changes yet', async () => {
    const s = await studio(); const q = await s.propose(150, CARBINES), other = await s.propose(150, null); const p = await s.list(MERGE); expect(p.body.preview.fields).toEqual([]); expect(p.body.conflictsWith).toEqual([q.body.id]); expect(await s.clashes(other.body.id)).toEqual([]);
    await s.post(`/api/proposals/${p.body.id}/reject`); const rifles = await s.propose(150, RIFLES); expect((await s.list({ do: 'remove', group: CARBINES })).body.conflictsWith).toEqual([q.body.id, other.body.id, rifles.body.id]); // its items go to the ones not sorted yet, or back to where the owner's own words had taken them from
  });
  it('undoing a change does not go together with an open percentage of any subcategory: its items would leave one and come into another', async () => {
    const s = await studio(); const merged = await s.save(await s.approve(await s.list(MERGE))); const q = await s.propose(150, RIFLES); const whole = await s.propose(150, undefined); await s.post(`/api/proposals/${whole.body.id}/reject`);
    const p = await s.list({ do: 'undo', change: `${merged}/0` }); expect(p.body.preview.fields).toEqual([]); expect(p.body.conflictsWith).toEqual([q.body.id]); expect((await s.post(`/api/proposals/${p.body.id}/approve`, { revision: p.body.revision })).body.error.code).toBe('conflict');
    await s.post(`/api/proposals/${q.body.id}/reject`); await s.save(await s.approve({ status: 201, body: (await s.get('/api/proposals')).body.proposals.find((x: any) => x.id === p.body.id) })); expect((await s.get('/api/types/percentages')).body.groups).toHaveProperty(CARBINES);
  });
  it('says at which percentages each subcategory is, over all files', async () => {
    const s = await studio(); const at = async () => (await s.get('/api/types/percentages')).body.groups; expect(await at()).toEqual({ [RIFLES]: [100], [CARBINES]: [100], vests: [100] });
    await s.set(120); await s.set(150, RIFLES); expect(await at()).toEqual({ [RIFLES]: [100, 150], [CARBINES]: [120], vests: [100] }); // the other file has an assault rifle at 100%
  });
});
