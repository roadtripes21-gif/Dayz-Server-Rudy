// A file that says what kind of thing an item is cannot be read, so the item can be in another subcategory, or in none: every screen that shows it says so, and so does what is made meanwhile (F-693, F-696). SYNTHETIC data.
import { rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { mayBeElsewhere } from '../src/api/subcategories';
import { Workspace } from '../src/api/workspace';
import { SortingReader } from '../src/sorting/read';
import { CARS, GEAR, M, OWN, runTogether, studio, type, types } from './m2-loot-rig';

const FILE = 'server-copy/mods/Bundle/Market/Assault_Rifles.json', RIFLES = 'assault-rifles', half = (t: string) => t.slice(0, -20);
const market = JSON.stringify({ m_Version: 12, DisplayName: 'Assault Rifles', Icon: '', Color: '', IsExchange: 0, InitStockPercent: 75, Items: [{ ClassName: 'Zorb', MaxPriceThreshold: 10, MinPriceThreshold: 10, SellPricePercent: -1, MaxStockThreshold: 1, MinStockThreshold: 1, QuantityPercent: -1, SpawnAttachments: [], Variants: [] }] }, null, 4);
const guns = types(type('Red_AssaultRifle', 8, 6, 'weapons'), type('Zorb', 10, 4, 'weapons'), type('Zig', 6, 3, 'weapons')); const SAID = `${FILE} could not be read, so an item can be in another subcategory here than usual, or in none: `;
const percent = (group: string | null | undefined, n = 150, more: object = {}) => ({ kind: 'types-percent', file: OWN, category: 'weapons', percent: n, ...(group === undefined ? {} : { group }), ...more });
const itemsOf = (p: any) => [...new Set(p.preview.fields.map((f: any) => f.item))].sort();

runTogether();
it.concurrent('F-696: only a Market file says that an item is an assault rifle; half of that file is named on each screen and in each proposal that goes by it, and nowhere once it is whole', async () => {
  const s = await studio({ [OWN]: guns, [FILE]: market }, { facts: false });
  const screens = async () => { const [sort, stock, eco] = await Promise.all(['/api/sorting', '/api/stock', `/api/types/subcategories?file=${encodeURIComponent(OWN)}`].map(async (p) => (await s.get(p)).body)); return [sort.elsewhere, stock.elsewhere, eco.unsure]; };
  expect(await screens()).toEqual([[], [], []]); const before = await s.ask(percent(RIFLES)); expect(itemsOf(before)).toEqual(['Red_AssaultRifle', 'Zorb']); expect(before.preview.warnings).toEqual([]);
  s.write(FILE, half(market)); for (const said of await screens()) expect(said).toEqual([expect.stringMatching(new RegExp(`^${SAID.replace(/[.\\/]/g, '\\$&')}.+`))]);
  // one that was made before is not called out of date by a file that cannot be read: nobody can tell just now
  const shown = (await s.get(`/api/proposals/${before.id}`)).body; expect(shown).toMatchObject({ status: 'pending', unsure: expect.stringMatching(/Assault_Rifles\.json\..* or it is damaged\..*If this stays, ask Claude, or someone who can help with your saved files, to look at that file\.$/) });
  for (const [group, items] of [[RIFLES, ['Red_AssaultRifle']], [null, ['Zig', 'Zorb']]] as const) { const p = await s.ask(percent(group)); expect(itemsOf(p)).toEqual(items); expect(p.preview.warnings).toEqual([expect.stringContaining(`When this was made: ${SAID}`)]); expect((await s.post(`/api/proposals/${p.id}/reject`, { revision: p.revision })).status).toBe(200); }
  expect((await s.ask(percent(undefined))).preview.warnings).toEqual([]); // all of them, whatever their subcategory
  s.write(FILE, market); expect(await screens()).toEqual([[], [], []]); expect(await s.status(before.id)).toBe('pending'); expect((await s.get(`/api/proposals/${before.id}`)).body.unsure).toBeUndefined();
});
it.concurrent('F-696: made while the file was half: it still fits when the file is whole again and the items are the same, and not when they are others', async () => {
  const s = await studio({ [OWN]: guns, [FILE]: market }, { facts: false }); s.write(FILE, half(market)); const p = await s.ask(percent(RIFLES)); expect(await s.status(p.id)).toBe('pending'); s.write(FILE, market); expect(await s.status(p.id)).toBe('stale');
  s.write(FILE, half(market.replace('Zorb', 'Nobody'))); const q = await s.ask(percent(RIFLES)); expect(q.preview.warnings).toHaveLength(1); s.write(FILE, market.replace('Zorb', 'Nobody')); expect(await s.status(q.id)).toBe('pending');
});
it.concurrent('F-696: with a percentage for a subcategory in effect, a suggested stock and a merge say it too, and stay what they are when only the file is whole again', async () => {
  const s = await studio({ [OWN]: guns, [FILE]: market }, { facts: false }); await s.save(percent(RIFLES)); const other = market.replace('Zorb', 'Nobody'); s.write(FILE, other); s.commit();
  s.write(FILE, half(other)); const stock = await s.ask({ kind: 'stock-suggested', file: OWN, rows: [{ names: ['Red_AssaultRifle'], amount: 20, like: 'Zig', typed: false }] }), merge = await s.ask({ kind: 'sorting-list', change: { do: 'merge', group: RIFLES, into: 'carbines' } });
  for (const p of [stock, merge]) expect(p.preview.warnings, p.summary).toEqual([expect.stringContaining(`When this was made: ${SAID}`)]);
  s.write(FILE, other); expect([await s.status(stock.id), await s.status(merge.id)]).toEqual(['pending', 'pending']);
});
it.concurrent('F-693: only the item facts say that a mod item is a hand tool; with that file half, a percentage for hand tools says why it can leave items out, and so does Economy; without any such file nothing is said', async () => {
  const s = await studio({ [OWN]: types(type('Crowbar', 10, 5)), [GEAR]: types(type('DG_Crowbar', 5, 3), type('DG_Hammer', 4, 2)) }); const ask = () => s.ask({ kind: 'types-percent', file: GEAR, category: 'tools', group: 'hand-tools', percent: 50 }); const eco = async () => (await s.get(`/api/types/subcategories?file=${encodeURIComponent(GEAR)}`)).body.unsure;
  const drop = async (p: any) => { expect((await s.post(`/api/proposals/${p.id}/reject`, { revision: p.revision })).status).toBe(200); return p.preview.warnings; };
  expect(await eco()).toEqual([]); expect(await drop(await ask())).toEqual([]); writeFileSync(s.facts, 'half');
  const said = await eco(); expect(said).toEqual([expect.stringMatching(/item facts.* Until then an item can be in another subcategory here than usual, or in none\.$/)]); expect(await drop(await ask())).toEqual([`When this was made: ${said[0]}`]);
  rmSync(s.facts); expect(await eco()).toEqual([]);
  // a loot file: of the map itself, or of the same mod; not of another mod, and not the file itself
  const cut = (p: string) => s.write(p, s.text(p).slice(0, -30)); cut(CARS); expect(await eco()).toEqual([]); s.write('server-copy/mods/Demo Gear/more_types.xml', '<types><type'); cut(OWN); expect(await eco()).toEqual([OWN, 'server-copy/mods/Demo Gear/more_types.xml'].sort().map((p) => expect.stringContaining(`${p} could not be read, so an item can be in another subcategory`)));
});
it.concurrent("F-698: Items without an entry is told which file that cannot be read is the map's own", async () => {
  const s = await studio(); s.write(OWN, '<types>'); s.write(CARS, '<types>'); expect((await s.get('/api/loot/items')).body.unread).toEqual(expect.arrayContaining([{ path: OWN, message: expect.any(String), own: true }, { path: CARS, message: expect.any(String) }]));
});
it.concurrent('F-696: a merge that changes no amount says it too: the items it does not see can be the ones that would change', async () => {
  const s = await studio({ [OWN]: guns, [GEAR]: types(type('DG_Crowbar', 10, 5), type('TW_Saw', 4, 2)) }); const tools = { kind: 'types-percent', file: GEAR, category: 'tools', group: 'hand-tools', percent: 150 }; await s.save(tools); writeFileSync(s.facts, 'half');
  const merge = (change: object) => s.ask({ kind: 'sorting-list', change }); const p = await merge({ do: 'merge', group: 'carbines', into: RIFLES }); expect(p.preview.amounts).toBeUndefined(); expect(p.preview.warnings).toEqual([expect.stringMatching(/^When this was made: The item facts file could not be read.* or in none\.$/)]);
  expect((await merge({ do: 'rename', group: RIFLES, name: 'Long guns' })).preview.warnings).toEqual([]); // a name moves nothing
});
it.concurrent('F-693: an item facts file of another version is there and cannot be used: said as well', async () => {
  const s = await studio(); const eco = async () => (await s.get(`/api/types/subcategories?file=${encodeURIComponent(GEAR)}`)).body.unsure; expect(await eco()).toEqual([]);
  const db = new DatabaseSync(s.facts); db.exec("UPDATE meta SET value = '2' WHERE key = 'schema'"); db.close(); const said = [expect.stringMatching(/^The item facts file could not be read.* Until then an item can be in another subcategory here than usual, or in none\.$/)]; expect(await eco()).toEqual(said); expect((await s.get('/api/sorting')).body.without).toEqual(said);
});
it("what makes unsure where the items of a file are: every source, the map's own files and those of the same mod, never the file itself", () => {
  const file = (path: string, own?: true) => ({ path, message: 'half', ...(own ? { own } : {}) }); const now = { names: { path: `${M}/cfglimitsdefinition.xml` }, unreadMarket: [file(FILE)], unusable: ['The list is half.'], unread: [file(OWN, true), file(GEAR), file('server-copy/mods/Demo Gear/more.xml'), file(CARS)] } as unknown as Parameters<typeof mayBeElsewhere>[0];
  expect(mayBeElsewhere(now, GEAR).map((t) => t.split(/ could| Until/)[0])).toEqual([FILE, 'The list is half.', OWN, 'server-copy/mods/Demo Gear/more.xml']);
});
it.concurrent("brazzblood's list that is there and cannot be used is one of them, and one that is not there is none", async () => {
  const s = await studio(); const list = `${s.facts}.list.json`; const without = async () => (await new SortingReader(new Workspace(s.repo.root, 'server-copy'), { factsPath: s.facts, itemListPath: list }).now()).unusable; expect(await without()).toEqual([]); writeFileSync(list, '{"half":'); expect(await without()).toHaveLength(1);
});
