// Goal 4 of milestone 2 through the real service: each item of a mod gets the amount of the vanilla item it is most like. Made-up items (m2-stock-rig.ts).
import { describe, it, expect } from 'vitest';
import { GEAR, OWN, row, stock, studio, type, types, numbers, VEST } from './m2-stock-rig';

describe('GET /api/stock', () => {
  it('gives each family its items, the vanilla item it is like and that item\'s amount, and the totals of the map', async () => {
    const { status, body } = await (await studio()).get('/api/stock'); expect(status).toBe(200);
    const vest = body.families.find((f: any) => f.name === 'DG_Plate_Vest'); expect(vest).toMatchObject({ mod: 'Demo Gear', path: GEAR, differ: 'colours', match: { to: 'Plate_Vest_Black', stock: 15 } }); expect(vest.items.map((i: any) => i.name)).toEqual(VEST);
    expect(vest.items[0]).toEqual({ name: 'DG_Plate_Vest_Black', category: 'clothes', locked: null, nominal: 0, min: 0, stock: { nominal: 0, min: 0 }, first: { nominal: 0, min: 0 }, own: null });
    expect(body.families.find((f: any) => f.name === 'DG_Zorb').match).toBeNull(); expect(body.families.find((f: any) => f.name === 'DC_Truck').match).toBeNull();
    expect(body.totals).toEqual(expect.arrayContaining([{ category: 'weapons', now: 101, own: 100 }, { category: 'clothes', now: 15, own: 15 }, { category: 'tools', now: 11, own: 10 }, { category: null, now: 3, own: 0 }]));
    expect(body).toMatchObject({ own: 4, percents: [], unread: [], doubts: [], categories: ['weapons', 'clothes', 'tools'] });
  });
  it('starts a mod at 25% when all of its amounts would make a category of the map grow by more than half, and says which', async () => {
    const start = async (s: Awaited<ReturnType<typeof studio>>, mod: string) => (await s.get('/api/stock')).body.mods.find((m: any) => m.mod === mod).start;
    const s = await studio(); expect(await start(s, 'Demo Gear')).toEqual({ percent: 25, because: { category: 'clothes', adds: 16, own: 15 } }); expect(await start(s, 'Demo Cars')).toEqual({ percent: 100, because: null });
    await s.save(stock(GEAR, row(VEST, 4))); expect(await start(s, 'Demo Gear')).toEqual({ percent: 25, because: { category: 'clothes', adds: 16, own: 15 } }); // the same after an approval
  });
  it("takes the vanilla item's 100%, not the number its percentage makes of it now", async () => {
    const s = await studio(); await s.save({ kind: 'types-percent', file: OWN, category: 'clothes', percent: 200 }); expect(numbers(s.text(OWN), 'Plate_Vest_Black')[0]).toBe(30);
    const { body } = await s.get('/api/stock'); expect(body.families.find((f: any) => f.name === 'DG_Plate_Vest').match.stock).toBe(15); expect(body.percents).toEqual([{ path: OWN, category: 'clothes', percent: 200 }]); expect(body.totals.find((t: any) => t.category === 'clothes')).toEqual({ category: 'clothes', now: 30, own: 30 });
  });
  it('lists a loot file it cannot read, and says so when one is not saved in Git yet', async () => {
    const s = await studio({ 'server-copy/mods/Broken/types.xml': '<types><type name="X">' }); s.write('server-copy/mods/Demo Gear/more_types.xml', types(type('DG_Hat', 1, 1, 'clothes')));
    const { body } = await s.get('/api/stock'); expect(body.unread).toEqual([{ path: 'server-copy/mods/Broken/types.xml', message: expect.any(String) }]); expect(body.doubts).toEqual([expect.stringMatching(/more_types\.xml is not saved in Git yet/)]);
  });
  it("gives the map's own items on their own, and looks one of them up among all the others", async () => {
    const s = await studio({ [OWN]: types(type('Plate_Vest_Black', 15, 8, 'clothes'), type('Plate_Vest_Blue', 15, 8, 'clothes'), type('Heavy_Plate_Vest', 6, 3, 'clothes'), type('Crowbar_Long', 10, 5, 'tools')) });
    const { families } = (await s.get('/api/stock/own')).body; const vest = families.find((f: any) => f.name === 'Plate_Vest'); expect(vest).toMatchObject({ mod: null, match: null }); expect(vest.items.map((i: any) => i.name)).toEqual(['Plate_Vest_Black', 'Plate_Vest_Blue']);
    expect((await s.post('/api/stock/like', { names: ['Plate_Vest_Black', 'Plate_Vest_Blue'] })).body.match).toMatchObject({ to: 'Heavy_Plate_Vest', stock: 6 });
    expect((await s.post('/api/stock/like', { names: ['Crowbar_Long'] })).body.match).toBeNull(); expect((await s.post('/api/stock/like', { names: ['Plate_Vest_Black'] })).status).toBe(404); expect((await s.post('/api/stock/like', {})).status).toBe(400);
  });
  it('gives an item and the family of its colours, where both have the same name, each an id of its own', async () => {
    const s = await studio({ [OWN]: types(type('Old_Truck_02', 4, 2, 'tools'), type('Old_Truck_02_Black', 0, 0, 'tools'), type('Old_Truck_02_Blue', 0, 0, 'tools')) });
    const { families } = (await s.get('/api/stock/own')).body; expect(families.map((f: any) => [f.name, f.items.length])).toEqual([['Old_Truck_02', 1], ['Old_Truck_02', 2]]); expect(new Set(families.map((f: any) => f.id)).size).toBe(2);
  });
});
