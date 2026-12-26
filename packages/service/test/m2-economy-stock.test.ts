// Goal 3 of milestone 2 meets goal 4: an amount approved on the Suggestions screen, for items whose subcategory has a percentage of its own. SYNTHETIC files.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { rollBack } from './api-helpers';
import { CARBINES, FILE, OTHER, RIFLES, studio as start } from './m2-economy-rig';

vi.setConfig({ testTimeout: 240000 }); // Git is several times slower on Windows
const undo: (() => void | Promise<void>)[] = [];
afterEach(async () => { while (undo.length) await undo.pop()!(); });
/** Weapons at 200%, but Carbines at 120% and Assault rifles at 150%. */
const studio = async () => { const s = await start(undo); await s.set(200); await s.set(120, CARBINES); await s.set(150, RIFLES); return s; };
const amounts = (of: Record<string, number>, file = FILE) => ({ kind: 'stock-suggested', file, rows: Object.entries(of).map(([name, amount]) => ({ names: [name], amount, like: null, typed: true })) });

describe('a stock amount approved on the Suggestions screen, where subcategories have percentages of their own', () => {
  it('counts with the percentage of the item\'s own subcategory, and leaves every percentage as it was', async () => {
    const s = await studio(); const before = s.file(); const vest = s.counts('Red_Vest');
    const p = await s.post('/api/proposals', amounts({ Red_Carbine: 15, Zorb: 20, Red_Vest: 6 })); expect(p.body.preview.list.rows.map((r: any) => [r.item, r.after, r.note])).toEqual([
      ['Red_Carbine', '18 (min 10)', 'typed by you; its 100% is 15, and weapons, Carbines is at 120%'], ['Zorb', '40 (min 16)', 'typed by you; its 100% is 20, and weapons, Not sorted yet is at 200%'], ['Red_Vest', '6 (min 3)', 'typed by you']]);
    const b = await s.save(await s.approve(p)); expect([s.counts('Red_Carbine'), s.counts('Zorb'), s.counts('Red_Vest')]).toEqual([[18, 10], [40, 16], [6, 3]]);
    const at = async () => { const { percents, parts } = await s.at(); return { whole: (percents as { category: string }[]).filter((x) => x.category === 'weapons'), parts: parts!.filter((x) => x.group !== null).map((x) => [x.group, x.percent]), rest: parts!.find((x) => x.group === null)?.percent ?? 200 }; };
    expect(await at()).toEqual({ whole: [{ category: 'weapons', percent: 200 }], parts: [[CARBINES, 120], [RIFLES, 150]], rest: 200 });
    const high = await s.post('/api/proposals', amounts({ Blue_Carbine: 900, Red_Vest: 7 })); expect(high.body.preview.notes).toEqual(['Left alone because the percentage of their category or subcategory would take them above 999: Blue_Carbine (1,080).']); await s.post(`/api/proposals/${high.body.id}/reject`);
    // from now on the amount he approved is the 100% of the item, also for the percentage of its subcategory
    await s.set(100, CARBINES); expect([s.counts('Red_Carbine'), s.counts('Blue_Carbine'), s.counts('Red_AssaultRifle')]).toEqual([[15, 8], [7, 7], [12, 9]]);
    expect((await rollBack(s.post, `studio/${b}-before`)).status).toBeLessThan(300); expect(s.file()).toBe(before); expect(s.counts('Red_Vest')).toEqual(vest); expect((await at()).parts).toEqual([[CARBINES, 120], [RIFLES, 150]]);
  });
  it('does not go together with another percentage for that subcategory or the whole category, nor with a change to the list about it; with one for another subcategory it does', async () => {
    const s = await studio(); const id = (await s.post('/api/proposals', amounts({ Red_Carbine: 15 }))).body.id as string;
    const mine = (await s.propose(130, CARBINES)).body.id, whole = (await s.propose(130)).body.id, other = (await s.propose(110, RIFLES)).body.id, gone = (await s.list({ do: 'remove', group: CARBINES })).body.id;
    expect((await s.clashes(id)).sort()).toEqual([mine, whole, gone].sort()); for (const x of [mine, whole, gone]) await s.post(`/api/proposals/${x}/reject`);
    const all = (await s.get('/api/proposals')).body.proposals; await s.save(...(await Promise.all([id, other].map((x) => s.approve({ status: 201, body: all.find((p: any) => p.id === x) }))))); expect([s.counts('Red_Carbine'), s.counts('Grey_AssaultRifle')]).toEqual([[18, 10], [22, 11]]);
  });
  it('amounts for items of two subcategories do not go together with a percentage for either, also when that leaves the item out', async () => {
    const s = await studio(); const id = (await s.post('/api/proposals', amounts({ Red_Carbine: 15, Zorb: 20 }))).body.id as string;
    const rest = (await s.propose(130, null, { except: ['Zorb'] })).body.id, carbines = (await s.propose(130, CARBINES, { except: ['Red_Carbine'] })).body.id; await s.propose(110, RIFLES); expect((await s.clashes(id)).sort()).toEqual([rest, carbines].sort());
  });
  it('leaves the percentage of a subcategory that was removed as well: it is there again when that is undone', async () => {
    const s = await start(undo); await s.set(120, CARBINES); const gone = await s.save(await s.approve(await s.list({ do: 'remove', group: CARBINES }))); expect(s.counts('Red_Carbine')).toEqual([10, 5]);
    await s.save(await s.approve(await s.post('/api/proposals', amounts({ Red_Carbine: 15 })))); expect(s.counts('Red_Carbine')).toEqual([15, 8]);
    await s.save(await s.approve(await s.list({ do: 'undo', change: `${gone}/0` }))); expect([s.counts('Red_Carbine'), s.counts('Blue_Carbine')]).toEqual([[18, 10], [9, 9]]); expect((await s.at()).parts!.find((x) => x.group === CARBINES)!.percent).toBe(120);
  });
  it('is out of date once the subcategory has another percentage, here by a restore', async () => {
    const s = await start(undo); await s.save(await s.approve(await s.post('/api/proposals', amounts({ Red_Carbine: 15 })))); const b = await s.set(120, CARBINES); const id = (await s.post('/api/proposals', amounts({ Red_Carbine: 20 }))).body.id as string;
    expect((await rollBack(s.post, `studio/${b}-before`)).status).toBeLessThan(300); expect((await s.get('/api/proposals')).body.proposals.find((p: any) => p.id === id).status).toBe('stale');
  });
  it('the screen gets that percentage with each item, and nothing where a category has one percentage', async () => {
    const s = await start(undo); const item = async () => (await s.get('/api/stock')).body.families.flatMap((f: any) => f.items).find((i: any) => i.name === 'Mod_AssaultRifle'); expect((await item()).part).toBeUndefined();
    await s.save(await s.approve(await s.post('/api/proposals', { kind: 'types-percent', file: OTHER, category: 'weapons', group: RIFLES, percent: 150 }))); expect((await item()).part).toEqual({ id: RIFLES, said: 'Assault rifles', percent: 150 });
  });
});
