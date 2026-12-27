// Milestone 2 as a whole (goal 7): what goes wrong only when two parts meet, found by the last review. Made-up files, through the real service.
import { describe, it, expect } from 'vitest';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { knownItem, noFacts } from '../src/lookup/items';
import { numbers, OWN, row, stock, studio, type, types, VEST } from './m2-stock-rig';

const GEAR = 'server-copy/mods/Demo Gear/types.xml', CARS = 'server-copy/mods/Demo Cars/types.xml', M = 'server-copy/mpmissions/demo.island';
const entry = (name: string, low: number, top: number) => ({ ClassName: name, MaxPriceThreshold: top, MinPriceThreshold: low, SellPricePercent: -1, MaxStockThreshold: 100, MinStockThreshold: 1, QuantityPercent: -1, SpawnAttachments: [], Variants: [] });
const market = (shown: string, ...items: object[]) => JSON.stringify({ m_Version: 12, DisplayName: shown, Icon: 'Deliver', Color: 'FBFCFEFF', IsExchange: 0, InitStockPercent: 75, Items: items }, null, 4);
const RIFLES = 'server-copy/mods/Bundle/Market/Rifles.json', TOOLS = 'server-copy/mods/Bundle/Market/Tools.json';
const shop = { [RIFLES]: market('Rifles', entry('hunting_rifle', 100, 1000), entry('pistol_magnum', 50, 500)), [TOOLS]: market('Tools', entry('crowbar_long', 5, 50)) };
const price = (name: string, n: number, o: object = {}) => ({ name, price: n, from: 'own', guess: false, ...o });
const chosen = (file: string, ...rows: object[]) => ({ kind: 'prices-chosen', file, rows });

describe('one item has one price', () => {
  it("Studio's own price writes only the lowest, a price typed on Traders only the highest: the two conflict and are never saved together", async () => {
    const s = await studio(shop); const own = await s.ask(chosen(RIFLES, price('hunting_rifle', 1000))); const typed = await s.ask({ kind: 'market-price', className: 'hunting_rifle', price: 100 });
    expect(own.preview.fields.map((f: any) => f.field)).toEqual(['MinPriceThreshold']); expect(typed.preview.fields.map((f: any) => f.field)).toEqual(['MaxPriceThreshold']); // what made it possible: each writes one half
    expect(typed.conflictsWith).toEqual([own.id]);
    const before = s.text(RIFLES); for (const p of [own, typed]) await s.post(`/api/proposals/${p.id}/approve`, { revision: p.revision }); const both = await s.post('/api/batches', { proposalIds: [own.id, typed.id] }); expect(both.status).toBe(409); expect(s.text(RIFLES)).toBe(before);
    await s.post(`/api/proposals/${typed.id}/reject`); await s.approve(own); expect(JSON.parse(s.text(RIFLES)).Items[0]).toMatchObject({ MinPriceThreshold: 1000, MaxPriceThreshold: 1000 });
  });
  it('two prices of two items of one file still go together', async () => {
    const s = await studio(shop); const one = await s.ask(chosen(RIFLES, price('hunting_rifle', 1000))); const two = await s.ask({ kind: 'market-price', className: 'pistol_magnum', price: 50 }); expect(two.conflictsWith).toEqual([]); await s.approve(one, two);
    expect(JSON.parse(s.text(RIFLES)).Items.map((i: any) => [i.MinPriceThreshold, i.MaxPriceThreshold])).toEqual([[1000, 1000], [50, 50]]);
  });
  it('two proposals that add the same new item to two Market files conflict, also when the one has it as a colour of another', async () => {
    const s = await studio(shop); const one = await s.ask(chosen(RIFLES, price('DG_Crowbar_Long', 60, { colours: [] }))); const two = await s.ask(chosen(TOOLS, price('DG_Zorb', 70, { colours: ['DG_Crowbar_Long'] }))); const other = await s.ask(chosen(TOOLS, price('DG_Hunting_Rifle', 9, { colours: [] })));
    expect(two.conflictsWith).toEqual([one.id]); expect(other.conflictsWith).toEqual([two.id]); // the last two only make the same new file
  });
});

describe('what Studio did itself is no evidence', () => {
  it('a new item in the Market file Studio made for it leaves the sorting exactly as it was', async () => {
    const s = await studio(shop); const of = async () => { const { body } = await s.get('/api/sorting'); return JSON.stringify(body.families); }; const before = await of();
    await s.save(chosen(TOOLS, price('DG_Zorb', 70, { colours: [], guess: true }))); expect(JSON.parse(s.text('server-copy/mods/Bundle/Market/Tools_Mods.json')).Items[0].ClassName).toBe('dg_zorb'); expect(await of()).toBe(before);
  });
  it('a Market file of the owner still counts', async () => {
    const with_ = await studio({ ...shop, [TOOLS]: market('Tools', entry('crowbar_long', 5, 50), entry('dg_zorb', 1, 2)) }), without = await studio(shop); const zorb = async (s: typeof without) => (await s.get('/api/sorting')).body.families.find((f: any) => f.name === 'DG_Zorb'); expect((await zorb(with_)).category).toBe('tools'); expect((await zorb(without)).category).not.toBe('tools');
  });
});

describe('a stock for an item that has no place on the map', () => {
  const tier = (xml: string, t: string) => xml.replace('<value name="Tier1"/>', `<value name="${t}"/>`); const limits = (t: string) => ['<lists>', '<categories>', ...['weapons', 'clothes', 'tools'].map((c) => `<category name="${c}"/>`), '</categories>', '<usageflags><usage name="Town"/></usageflags>', '<valueflags><value name="Tier1"/><value name="Tier2"/>', `<value name="${t}"/></valueflags>`, '</lists>', ''].join('\r\n');
  const files = { [`${M}/cfglimitsdefinition.xml`]: limits('Unique'), [CARS]: types(tier(type('DC_Truck', 0, 0, 'tools'), 'Unique'), type('DC_Wheel', 0, 0, 'tools'), tier(type('DC_Horn', 0, 0, 'tools'), 'Unique')) };
  it('is said in the proposal, with how many and which tier, and on the screen for each family', async () => {
    const s = await studio(files); const p = await s.ask(stock(CARS, row(['DC_Truck', 'DC_Wheel'], 4), row(['DC_Horn'], 0, { typed: true })));
    expect(p.preview.notes).toEqual(['1 item of these has no tier that is a place on the map (Unique), so do not expect it on the map yet. Give it tiers on Sorting, Sort items.', '1 item already has that amount.']);
    const { families } = (await s.get('/api/stock')).body; expect(Object.fromEntries(families.filter((f: any) => f.path === CARS).flatMap((f: any) => f.items.map((i: any) => [i.name, f.nowhere])))).toEqual({ DC_Truck: { items: 1, tiers: ['Unique'] }, DC_Wheel: undefined, DC_Horn: { items: 1, tiers: ['Unique'] } });
    await s.approve(p); expect(numbers(s.text(CARS), 'DC_Truck')).toEqual([4, 3]);
  });
  it('counts within a family, and one real tier is enough to be on the map', async () => {
    const vests = VEST.map((n) => type(n, 0, 0, 'clothes')); const both = type('DC_Wheel', 0, 0, 'tools').replace('<value name="Tier1"/>', '<value name="Tier1"/><value name="Unique"/>');
    const s = await studio({ ...files, [CARS]: types(tier(type('DC_Truck', 0, 0, 'tools'), 'Unique'), both), [GEAR]: types(tier(vests[0]!, 'Unique'), ...vests.slice(1)) }); const { families } = (await s.get('/api/stock')).body; const of = (name: string) => families.find((f: any) => f.items.some((i: any) => i.name === name));
    expect(of(VEST[0]!).items.length).toBe(VEST.length); expect(VEST.length).toBeGreaterThan(1); expect(of(VEST[0]!).nowhere).toEqual({ items: 1, tiers: ['Unique'] }); expect(of('DC_Truck').nowhere).toEqual({ items: 1, tiers: ['Unique'] }); expect(of('DC_Wheel').nowhere).toBeUndefined();
    expect((await s.ask(stock(CARS, row(['DC_Wheel'], 3)))).preview.notes).toEqual([]);
  });
  it('is not said of an ordinary one, nor of one without any tier', async () => {
    const s = await studio({ ...files, [GEAR]: types(type('DG_Free', 0, 0, 'tools').replace(/\s*<value name="Tier1"\/>/, ''), type(VEST[0]!, 0, 0, 'clothes')) }); const p = await s.ask(stock(GEAR, row(['DG_Free'], 2), row([VEST[0]!], 2))); expect(p.preview.notes).toEqual([]); expect(s.text(OWN)).toContain('Tier1');
  });
});

describe('loot files: names the map lacks', () => {
  it('says how many of those items have no stock, because sorting changes the file only for items that have some', async () => {
    const odd = (name: string, nominal: number) => type(name, nominal, 0, 'tools').replace('<category name="tools"/>', '<category name="spares"/>'); const s = await studio({ [CARS]: types(odd('DC_Truck', 0), odd('DC_Wheel', 3), odd('DC_Horn', 0)) });
    const { files } = (await s.get('/api/loot')).body; expect(files.find((f: any) => f.path === CARS).strange).toEqual([{ name: 'spares', items: 3, idle: 2, stuck: 0 }]);
  });
  it('and how many it cannot change at all: an unusual entry, or a usage, which Sorting never writes', async () => {
    const spares = (name: string, nominal: number) => type(name, nominal, 0, 'tools').replace('<category name="tools"/>', '<category name="spares"/>'); const twice = spares('DC_Wheel', 3).replace('<value name="Tier1"/>', '<value name="Tier1">x</value>'); const harbour = type('DC_Horn', 3, 0, 'tools').replace(/<usage name="[^"]+"\/>/, '<usage name="Harbour"/>'); expect(twice).toContain('>x<'); expect(harbour).toContain('Harbour');
    const s = await studio({ [CARS]: types(spares('DC_Truck', 0), twice, harbour) }); const { files } = (await s.get('/api/loot')).body; expect(files.find((f: any) => f.path === CARS).strange).toEqual([{ name: 'spares', items: 2, idle: 1, stuck: 1 }, { name: 'Harbour', items: 1, idle: 0, stuck: 1 }]);
    const refused = await s.post('/api/proposals', { kind: 'sorting-items', file: CARS, rows: [{ names: ['DC_Wheel'], category: 'tools', group: null, tiers: ['Tier2'], own: true }] }); expect(refused.status === 201 ? refused.body.preview.sorting.inFile : 0).toBe(0); // what the count promises: Sorting leaves its entry alone
  });
});

describe('a placed trader stays the one he marked, also when its line has another number by then (F-432)', () => {
  const MAP = `${M}/expansion/traders/traders.map`; const line = (name: string, x: number) => `${name}|${x} 2 300|0 0 0|\r\n`; const BOATS = line('Demo_Al.Boats', 100), GUNS = line('Demo_Bo.Weapons', 200), CLOTHES = line('Demo_Cy.Clothing', 400); const all = BOATS + GUNS + CLOTHES;
  const remove = (...marked: [number, string, number][]) => ({ kind: 'trader-remove', file: MAP, lines: marked.map(([n]) => n), was: marked.map(([, name, x]) => ({ name, position: [x, 2, 300] })) });
  const move = (index: number, name: string, x: number, to: number) => ({ kind: 'trader-position', file: MAP, index, position: [to, 2, 300], was: { name, position: [x, 2, 300] } });
  it('"Make it again" takes the same trader, not the one that has its number now', async () => {
    const s = await studio({ [MAP]: all }); const boats = await s.ask(remove([0, 'Demo_Al.Boats', 100])); const guns = await s.ask(remove([1, 'Demo_Bo.Weapons', 200])); const shift = await s.ask(move(2, 'Demo_Cy.Clothing', 400, 450)); await s.approve(boats); expect(s.text(MAP)).toBe(GUNS + CLOTHES);
    expect((await s.get(`/api/proposals/${guns.id}`)).body.status).toBe('stale'); const again = await s.ask(guns.request); expect(again.summary).toBe('Remove placed trader: Demo_Bo.Weapons'); expect(again.request).toEqual({ ...guns.request, lines: [0] }); expect(again.preview.fields).toEqual([expect.objectContaining({ item: 'Demo_Bo.Weapons', field: 'traders.map line 1' })]);
    const moved = await s.ask(shift.request); expect(moved.request).toEqual({ ...shift.request, index: 1 }); expect(moved.preview.fields).toEqual([{ path: MAP, item: 'Demo_Cy.Clothing', field: 'Position[0]', before: 400, after: 450 }]);
    await s.approve(moved); expect(s.text(MAP)).toBe(GUNS + line('Demo_Cy.Clothing', 450)); await s.approve(await s.ask(guns.request)); expect(s.text(MAP)).toBe(line('Demo_Cy.Clothing', 450));
  });
  it('several at once: each is looked up, in the order of the file', async () => {
    const s = await studio({ [MAP]: all }); await s.save(remove([0, 'Demo_Al.Boats', 100])); const both = await s.ask(remove([2, 'Demo_Cy.Clothing', 400], [1, 'Demo_Bo.Weapons', 200])); expect(both.request).toEqual(remove([0, 'Demo_Bo.Weapons', 200], [1, 'Demo_Cy.Clothing', 400])); await s.approve(both); expect(existsSync(join(s.repo.root, MAP))).toBe(false);
  });
  it('is refused with the name when that trader is gone or stands somewhere else, or when it is not clear which one it was', async () => {
    const s = await studio({ [MAP]: BOATS + GUNS + GUNS + GUNS }); const asked = remove([0, 'Demo_Al.Boats', 100]); await s.save(move(0, 'Demo_Al.Boats', 100, 150)); const no = async (request: object, name: string) => expect(await s.post('/api/proposals', request)).toMatchObject({ status: 409, body: { error: { code: 'trader-moved', message: `${name} is not in traders.map any more as it was when you made this change, so no proposal was made for it. Open Traders again to see how it is now, and make the change there.` } } });
    await no(asked, 'Demo_Al.Boats'); await no(move(0, 'Demo_Al.Boats', 100, 160), 'Demo_Al.Boats'); await no(remove([7, 'Demo_Bo.Weapons', 200]), 'Demo_Bo.Weapons'); await no(remove([2, 'Demo_Cy.Clothing', 200]), 'Demo_Cy.Clothing'); expect((await s.get('/api/proposals')).body.proposals.filter((p: any) => p.status === 'pending')).toEqual([]);
    expect((await s.ask(remove([2, 'Demo_Bo.Weapons', 200]))).request.lines).toEqual([2]); // the number tells three equal ones apart
  });
  const ZONE = 'server-copy/mods/Bundle/traderzones/Port.json'; const port = (position: number[], radius = 150) => JSON.stringify({ m_Version: 6, m_DisplayName: 'Port', Position: position, Radius: radius, BuyPricePercent: 100, SellPricePercent: -1, Stock: {} }, null, 4);
  it('"delete the zone with its traders" is about the traders he saw in it (F-433)', async () => {
    const s = await studio({ [ZONE]: port([100, 2, 300]), [MAP]: all }); const seen = [{ name: 'Demo_Bo.Weapons', position: [200, 2, 300] }, { name: 'Demo_Al.Boats', position: [100, 2, 300] }]; const both = { kind: 'zone-delete', path: ZONE, removeTraders: true, was: seen }; const wait = await s.ask(both); expect(wait.summary).toBe('Delete zone Port (Port.json) and its 2 traders'); expect(wait.request).toEqual(both);
    await s.save(move(2, 'Demo_Cy.Clothing', 400, 120)); expect((await s.get(`/api/proposals/${wait.id}`)).body.status).toBe('stale');
    expect(await s.post('/api/proposals', wait.request)).toMatchObject({ status: 409, body: { error: { code: 'zone-traders', message: 'The traders in zone Port are not the same any more as when you chose to delete it with its traders, so no proposal was made for it. Open Traders again to see who stands there now, and delete the zone there.' } } });
    for (const was of [null, {}, ['x']]) expect((await s.post('/api/proposals', { ...both, was })).status, JSON.stringify(was)).toBe(400); const old = await s.ask({ ...both, was: undefined }); expect(old.summary).toContain('its 3 traders'); await s.post(`/api/proposals/${old.id}/reject`); // of an older Studio
    const third = { name: 'Demo_Cy.Clothing', position: [120, 2, 300] }; await s.approve(await s.ask({ ...both, was: [third, ...seen] })); expect(existsSync(join(s.repo.root, ZONE))).toBe(false); expect(existsSync(join(s.repo.root, MAP))).toBe(false);
  });
  it('a number of a zone he did not touch stays as the file has it, also when a proposal is made again (F-434)', async () => {
    const s = await studio({ [ZONE]: port([100, 2, 300]) }); const at = (position: number[]) => ({ kind: 'zone', file: ZONE, position, was: { position: [100, 2, 300] } }); const x = await s.ask(at([160, 2, 300])), z = await s.ask(at([100, 2, 350])); await s.approve(x);
    expect((await s.get(`/api/proposals/${z.id}`)).body.status).toBe('stale'); const again = await s.ask(z.request); expect(again.preview.fields).toEqual([expect.objectContaining({ field: 'Position[2]', before: 300, after: 350 })]); expect(again.request).toEqual({ ...z.request, position: [160, 2, 350], was: { position: [160, 2, 300] } });
    await s.approve(again); expect(JSON.parse(s.text(ZONE)).Position).toEqual([160, 2, 350]); for (const was of [null, {}, { position: [1, 2] }]) expect((await s.post('/api/proposals', { ...at([1, 2, 3]), was })).status, JSON.stringify(was)).toBe(400);
    expect((await s.ask({ kind: 'zone', file: ZONE, position: [100, 2, 350] })).preview.fields).toEqual([expect.objectContaining({ field: 'Position[0]', before: 160, after: 100 })]); // without it, as before
  });
  it('what the screen showed must be whole, and a request without it goes by the number, as before', async () => {
    const s = await studio({ [MAP]: all }); const seen = { name: 'Demo_Al.Boats', position: [100, 2, 300] }; const bad = async (was: unknown, o: object) => expect((await s.post('/api/proposals', { ...o, was })).status, JSON.stringify(was)).toBe(400);
    for (const was of [null, {}, { name: 'Demo_Al.Boats' }, { ...seen, position: ['100', 2, 300] }, { ...seen, name: '' }]) await bad(was, move(0, 'Demo_Al.Boats', 100, 150)); for (const was of [seen, [], [seen, seen], [null]]) await bad(was, remove([0, 'Demo_Al.Boats', 100]));
    const plain = await s.ask({ kind: 'trader-remove', file: MAP, lines: [1] }); expect(plain.summary).toBe('Remove placed trader: Demo_Bo.Weapons'); expect(plain.request).toEqual({ kind: 'trader-remove', file: MAP, lines: [1] });
  });
});

describe('a missing item facts file', () => {
  it('is said with the folder it goes in, because that is another one than for the map file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'm2-joined-')); try {
      expect(knownItem({ factsPath: join(dir, 'studio', 'item-facts.sqlite') }, 'X').sources.mods).toEqual({ ok: false, message: `There is no item facts file yet, so nothing is known from the mods' own files. Copy item-facts.sqlite into the folder ${join(dir, 'studio')}, and open this page again.` });
    } finally { rmSync(dir, { recursive: true, force: true }); }
    expect(noFacts({}, 'x')).toBe('There is no item facts file yet, so x.');
  });
});
