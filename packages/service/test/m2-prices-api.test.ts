// Goal 5 of milestone 2 through the real service, on made-up files: both prices are read, what the owner chose becomes a proposal, approving writes one fixed price, and a new item goes in a Market file of its own.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startService } from '../src/index';
import type { Api } from './api-helpers';
import { makeRepo } from './helpers';
import { ownerFetch } from './seen';

// Git is several times slower on Windows, and each of these saves more than once.
vi.setConfig({ testTimeout: 240000 });
const undo: (() => void | Promise<void>)[] = [];
afterEach(async () => { while (undo.length) await undo.pop()!(); });

const M = 'server-copy/mpmissions/demo.island', B = 'server-copy/mods/Bundle'; const RIFLES = `${B}/Market/Rifles.json`, NEW = `${B}/Market/Rifles_Mods.json`, MONEY = `${B}/Market/Coins.json`, TRADER = `${B}/Traders/Guns.json`;
const type = (name: string, n = 5) => `<type name="${name}"><nominal>${n}</nominal><min>1</min><flags count_in_map="1"/><category name="weapons"/><value name="Tier1"/></type>`;
const types = (...t: string[]) => ['<types>', ...t, '</types>', ''].join('\n');
const limits = '<lists><categories><category name="weapons"/></categories><usageflags/><valueflags><value name="Tier1"/></valueflags></lists>\n';
const entry = (name: string, low: number, top: number, variants: string[] = []) => ({ ClassName: name, MaxPriceThreshold: top, MinPriceThreshold: low, SellPricePercent: -1, MaxStockThreshold: 100, MinStockThreshold: 1, QuantityPercent: -1, SpawnAttachments: [], Variants: variants });
const market = (shown: string, items: object[], money = 0) => JSON.stringify({ m_Version: 12, DisplayName: shown, Icon: 'Deliver', Color: 'FBFCFEFF', IsExchange: money, InitStockPercent: 75, Items: items }, null, 4);
const trader = (...categories: string[]) => JSON.stringify({ m_Version: 13, DisplayName: 'Guns', MinRequiredReputation: 0, MaxRequiredReputation: 0, RequiredFaction: '', RequiredCompletedQuestID: -1, TraderIcon: 'Deliver', Currencies: [], DisplayCurrencyValue: 1, DisplayCurrencyName: '', UseCategoryOrder: 0, Categories: categories, Items: {} }, null, 4);
const files = { [`${M}/cfglimitsdefinition.xml`]: limits, [`${M}/db/types.xml`]: types(type('Rifle_One'), type('Rifle_Two'), type('Rifle_Two_Black')), 'server-copy/mods/Demo Guns/types.xml': types(type('DG_Rifle_Tan'), type('DG_Rifle_Green'), type('DG_Rifle_Long', 0)),
  [RIFLES]: market('#STR_RIFLES', [entry('rifle_one', 100, 1000), entry('rifle_two', 400, 400, ['rifle_two_black'])]), [MONEY]: market('Coins', [entry('coin', 1, 1)], 1), [TRADER]: trader('Rifles:1') };
/** Another server's list, in its own layout. */
const list = (prices: Record<string, [number, number]>) => JSON.stringify({ meta: { madeBy: 'someone', date: '2026-12-01' }, mods: ['x'], cats: ['Weapons'], fields: ['Damage (Health)', 'Fire Rate (rpm)', 'Length (m)', 'Rounds'], prices: Object.fromEntries(Object.entries(prices).map(([k, [a, b]]) => [k, [a, b, 0, 0]])),
  items: ['Rifle_One', 'Rifle_Two', 'DG_Rifle_Tan', 'DG_Rifle_Green'].map((k) => ({ k, n: k, c: 0, m: 0, s: { 0: '100', 1: k.startsWith('DG') ? '660' : '600', 2: '0.9', 3: 'Ammo_X' } })) });

async function studio(more: Record<string, string> = {}, prices: Record<string, [number, number]> | null = { Rifle_One: [4000, 5000], DG_Rifle_Tan: [1500, 1500], DG_Rifle_Green: [1500, 1500] }) {
  const repo = makeRepo({ attributes: true, files: { ...files, ...more } }); undo.push(() => repo.removeWhenFree()); const db = mkdtempSync(join(tmpdir(), 'm2-prices-')); undo.push(() => rmSync(db, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const itemListPath = join(db, 'list.json'); if (prices) writeFileSync(itemListPath, list(prices));
  const s = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: join(db, 'pending.sqlite'), port: 0, itemListPath }); undo.push(() => s.close());
  const call = async (method: string, p: string, body?: unknown): Promise<Api> => { const r = await ownerFetch(`http://127.0.0.1:${s.port}${p}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  const post = (p: string, b: unknown = {}) => call('POST', p, b), get = (p: string) => call('GET', p); const json = (p: string) => JSON.parse(readFileSync(join(repo.root, p), 'utf8'));
  const send = (rows: unknown, file = RIFLES) => post('/api/proposals', { kind: 'prices-chosen', file, rows });
  const save = async (rows: unknown, file = RIFLES) => { const p = await send(rows, file); expect(p.status, JSON.stringify(p.body)).toBe(201); const a = await post(`/api/proposals/${p.body.id}/approve`, { revision: p.body.revision }); expect(a.status, JSON.stringify(a.body)).toBe(200); const b = await post('/api/batches', { proposalIds: [p.body.id] }); expect(b.status, JSON.stringify(b.body)).toBe(201); return { proposal: p.body, batch: b.body.batch as string }; };
  const row = async (name: string) => (await get('/api/prices')).body.categories.flatMap((c: any) => c.rows).find((r: any) => r.name === name);
  return { repo, get, post, json, send, save, row, itemListPath };
}
const TAN = { name: 'DG_Rifle_Green', colours: ['DG_Rifle_Tan'] };

describe('the two prices', () => {
  it('are not there, and the answer says why, while the working copy has no map: Traders asks too, and works without one', async () => {
    const s = await studio(); const limits = Object.keys(files).find((f) => f.endsWith('cfglimitsdefinition.xml'))!; rmSync(join(s.repo.root, limits)); const r = await s.get('/api/prices'); expect(r.status).toBe(200); expect(r.body).toEqual({ cannot: expect.stringContaining('has no cfglimitsdefinition.xml') });
  });
  it('are given for each item with what they rest on, for each Market file that holds goods', async () => {
    const s = await studio(); const { status, body } = await s.get('/api/prices'); expect(status).toBe(200); expect(body.categories.map((c: any) => [c.name, c.items, c.into])).toEqual([['Rifles', 2, { name: 'Rifles_Mods', there: false, offered: [] }]]);
    expect(await s.row('Rifle_One')).toMatchObject({ now: { low: 100, top: 1000, follow: 0 }, own: { price: 1000, from: null }, theirs: 4000, far: true }); expect(await s.row('Rifle_Two')).toMatchObject({ now: { low: 400, top: 400, follow: 1 }, theirs: null, far: false });
    expect(await s.row('DG_Rifle_Tan')).toMatchObject({ colours: ['DG_Rifle_Green'], now: null, mod: 'Demo Guns', own: { price: 1100, from: { name: 'Rifle_One', top: 1000 } }, theirs: 1500 }); expect(body.sources).toMatchObject({ facts: { ok: false }, list: { ok: true } });
  });
  it('change when the list, a Market file or a trader does', async () => {
    const s = await studio({}, null); expect((await s.row('Rifle_One')).theirs).toBeNull(); writeFileSync(s.itemListPath, list({ Rifle_One: [7, 9] })); expect((await s.row('Rifle_One')).theirs).toBe(7);
    s.repo.write(RIFLES, market('#STR_RIFLES', [entry('rifle_one', 5, 50)])); expect(await s.row('Rifle_One')).toMatchObject({ own: { price: 50 } }); s.repo.write(TRADER, trader('Rifles', 'Rifles_Mods:2')); expect((await s.get('/api/prices')).body.categories[0].into.offered).toEqual(['Guns']);
  });
  it('leave out a Market file that cannot be read, and say so; an item in two files is locked in both', async () => {
    const s = await studio({ [`${B}/Market/Bad.json`]: '{ "m_Version": 99 }', [`${B}/Market/Twice.json`]: market('Twice', [entry('rifle_one', 1, 2)]) }); const { body } = await s.get('/api/prices');
    expect(body.unread).toEqual([{ path: `${B}/Market/Bad.json`, message: expect.stringContaining('version') }]); expect(body.unreadLoot).toEqual([]);
    s.repo.write('server-copy/mods/Demo Guns/types.xml', '<types><type name="x'); expect((await s.get('/api/prices')).body.unreadLoot).toMatchObject([{ path: 'server-copy/mods/Demo Guns/types.xml' }]); expect(body.categories.flatMap((c: any) => c.rows).filter((r: any) => r.name === 'Rifle_One').map((r: any) => r.locked)).toEqual([true, true]);
  });
});

describe('approving a price', () => {
  it('writes it as the lowest and the highest price of an item in the file, and says what it was', async () => {
    const s = await studio(); const { proposal, batch } = await s.save([{ name: 'Rifle_One', price: 4000, from: 'theirs' }, { name: 'Rifle_Two', price: 401, from: 'typed' }]);
    expect(proposal.preview.list).toMatchObject({ title: 'Prices: Rifles', change: '2 prices', suggested: false, added: 0, made: "You chose these on Suggestions, Trader prices: 1 from BRAZZ & BLOOD's list, as they ask it; 1 typed by you. No AI was used.", rows: [{ item: 'Rifle_One', before: '100 to 1,000', after: '4,000' }, { item: 'Rifle_Two', note: 'typed by you, and 1 colour that follows it', before: '400', after: '401' }] }); // the names as the loot files spell them
    expect(s.json(RIFLES).Items.map((i: any) => [i.MinPriceThreshold, i.MaxPriceThreshold])).toEqual([[4000, 4000], [401, 401]]); expect(existsSync(join(s.repo.root, NEW))).toBe(false);
    const rows = (await s.get('/api/history')).body.entries.filter((e: any) => e.batch === batch); expect(rows.map((e: any) => [e.item, e.field, e.oldValue, e.newValue, e.source])).toContainEqual(['rifle_one', 'MaxPriceThreshold', '1000', '4000', 'rule']); expect(rows).toHaveLength(4);
  });
  it('puts an item no file has in a Market file of its own, that no trader offers; the next one goes in the same file; Restore takes the file away again', async () => {
    const s = await studio(); const before = s.repo.git('rev-parse', 'HEAD:server-copy'); const first = await s.save([{ ...TAN, price: 1100, from: 'own' }]); expect(first.proposal.preview.notes.join(' ')).toMatch(/a new Market file, Rifles_Mods\.json\. No trader offers that file, so nothing in it is sold until you add it to a trader/); expect(first.proposal.preview.warnings).toEqual([]);
    expect(first.proposal.preview.list).toMatchObject({ change: '1 price, 1 new item', suggested: true, added: 1, rows: [{ item: 'DG_Rifle_Green', note: 'and 1 colour at the same price', before: null, after: '1,100' }] });
    expect(s.json(NEW)).toEqual({ ...s.json(RIFLES), DisplayName: 'Rifles (mods)', Items: [entry('dg_rifle_green', 1100, 1100, ['dg_rifle_tan'])] }); expect(readFileSync(join(s.repo.root, RIFLES), 'utf8')).toBe(files[RIFLES]);
    await s.save([{ name: 'DG_Rifle_Long', colours: [], price: 9, from: 'typed' }, { name: 'Rifle_One', price: 1000, from: 'own' }]); expect(s.json(NEW).Items.map((i: any) => i.ClassName)).toEqual(['dg_rifle_green', 'dg_rifle_long']); expect((await s.get('/api/prices')).body.categories.map((c: any) => [c.name, c.into.name, c.into.there])).toEqual([['Rifles', 'Rifles_Mods', true], ['Rifles_Mods', 'Rifles_Mods', true]]);
    const target = `studio/${first.batch}-before`; const { token } = (await s.post('/api/rollbacks/preview', { target })).body; expect((await s.post('/api/rollbacks', { target, token })).status).toBe(201); expect(s.repo.git('rev-parse', 'HEAD:server-copy')).toBe(before); expect(existsSync(join(s.repo.root, NEW))).toBe(false);
  });
  it('says which prices are guesses, and only for prices of its own', async () => {
    const s = await studio(); const { preview } = (await s.send([{ name: 'DG_Rifle_Long', colours: [], price: 9, from: 'own', guess: true }, { ...TAN, price: 5, from: 'typed', guess: true }])).body;
    expect(preview.list.rows.map((r: any) => r.note)).toEqual(["Studio's own price, low confidence", 'typed by you, and 1 colour at the same price']);
    const most = (await s.send([{ name: 'Rifle_One', price: 9, from: 'theirs' }, { name: 'Rifle_Two', price: 9, from: 'theirs' }, { name: 'DG_Rifle_Long', colours: [], price: 9, from: 'own' }])).body; expect(most.preview.list.rows.map((r: any) => r.note)).toEqual([undefined, 'and 1 colour that follows it', "Studio's own price"]); expect(preview.notes.join(' ')).toContain('1 price is marked low confidence: nothing you sell is much like that item.');
  });
  it('an item is never added a second time, however its name is spelled; and the file for new items is known in any capitals', async () => {
    const s = await studio({ [`${B}/Market/Rifles_mods.json`]: market('Mine', [entry('dg_rifle_tan', 7, 7)]) }); for (const name of ['DG_Rifle_Tan', 'dg_rifle_tan', 'DG_RIFLE_TAN', 'Rifle_One']) expect((await s.send([{ name, colours: [], price: 5, from: 'typed' }])).body.error.message).toBe(`"${name}" is in a Market file already.`);
    expect((await s.send([{ name: 'DG_Rifle_Green', colours: ['DG_RIFLE_TAN'], price: 5, from: 'typed' }])).body.error.message).toMatch(/Market file already/); expect((await s.get('/api/prices')).body.categories.map((c: any) => [c.name, c.into.name])).toEqual([['Rifles', 'Rifles_mods'], ['Rifles_mods', 'Rifles_mods']]);
    await s.save([{ name: 'DG_Rifle_Green', colours: [], price: 5, from: 'typed' }], `${B}/Market/Rifles_mods.json`); expect(s.json(`${B}/Market/Rifles_mods.json`).Items.map((i: any) => i.ClassName)).toEqual(['dg_rifle_tan', 'dg_rifle_green']); expect(existsSync(join(s.repo.root, `${B}/Market/Rifles_mods_Mods.json`))).toBe(false);
  });
  it('warns when a trader offers the file for new items already', async () => {
    const s = await studio({ [TRADER]: trader('Rifles', 'rifles_mods') }); expect((await s.send([{ ...TAN, price: 5, from: 'own' }])).body.preview.warnings).toEqual(['The new item is on sale at once: Guns offers everything in Rifles_Mods.json.']);
  });
  /** A trader that offers the file Rifles, and lists items by itself. */
  const alone = (items: Record<string, number>, ...categories: string[]) => JSON.stringify({ ...JSON.parse(trader('Rifles', ...categories)), Items: items }); const told = async (s: Awaited<ReturnType<typeof studio>>, rows: object[]) => { const r = await s.send(rows); expect(r.status, JSON.stringify(r.body)).toBe(201); return { notes: r.body.preview.notes.join(' ') as string, warnings: r.body.preview.warnings as string[] }; };
  it('says so when a trader lists the new item, or one of its colours, by itself already (F-551)', async () => {
    const s = await studio({ [TRADER]: alone({ dg_rifle_green: 1 }), [NEW]: market('Mine', [entry('another', 1, 1)]) }); const LONG = { name: 'DG_Rifle_Long', colours: [], price: 9, from: 'typed' }; const one = await told(s, [{ ...TAN, price: 5, from: 'own' }]);
    expect(one.notes).toContain('No trader offers that whole file. A new item is sold without'); expect(one.notes).not.toMatch(/until you add/); expect(one.warnings).toEqual(["On a trader's own list already, so its price counts there at once: DG_Rifle_Green (Guns)."]);
    expect((await s.row('DG_Rifle_Tan')).onTrader).toEqual(['Guns']); expect((await s.row('Rifle_One')).onTrader).toBeUndefined(); const other = await told(s, [LONG]); expect(other.warnings).toEqual([]); expect(other.notes).toContain('No trader offers that file, so nothing in it is sold until you add it to a trader.');
    s.repo.write(`${B}/Traders/Boats.json`, alone({ DG_Rifle_Tan: 0, dg_rifle_green: 9 })); expect((await told(s, [{ ...TAN, price: 5, from: 'own' }, LONG])).warnings).toEqual(["On a trader's own list already, so their prices count there at once: DG_Rifle_Green (Guns); DG_Rifle_Tan (Boats).", "On a trader's own list in a way Studio does not know, so it does not know whether this item is on sale there at once: DG_Rifle_Green (Boats)."]);
  });
  it('says nothing about the other items of a file that is there: a trader can list one of those by itself', async () => {
    const s = await studio({ [TRADER]: alone({ another: 1 }), [NEW]: market('Mine', [entry('another', 1, 1)]) }); expect(await told(s, [{ ...TAN, price: 5, from: 'own' }])).toEqual({ notes: expect.stringContaining('No trader offers that file, so the new item is not sold until you add it to a trader.'), warnings: [] });
    expect((await told(s, [{ ...TAN, price: 5, from: 'own' }, { name: 'DG_Rifle_Long', colours: [], price: 9, from: 'typed' }])).notes).toContain('No trader offers that file, so the new items are not sold until you add them to a trader.');
  });
  it('an entry with an odd ending still names the file; and while a trader file cannot be read, nothing is said to be off sale', async () => {
    const odd = await studio({ [TRADER]: trader('Rifles', 'Rifles_Mods:9') }); expect(await told(odd, [{ ...TAN, price: 5, from: 'own' }])).toEqual({ notes: expect.not.stringMatching(/No trader|until you add/), warnings: ['Guns lists Rifles_Mods.json in a way Studio does not know, so it does not know whether the new item is on sale at once.'] });
    const s = await studio({ [`${B}/Traders/Bad.json`]: '{ "m_Version": 99 }' }); const r = await told(s, [{ ...TAN, price: 5, from: 'own' }]); expect(r.notes).not.toMatch(/No trader|until you add/); expect(r.warnings).toEqual(['Studio cannot read Bad.json, so it does not know whether that trader sells the new item at once.']); expect((await s.get('/api/prices')).body.unreadTraders).toEqual([`${B}/Traders/Bad.json`]);
  });
  it('the number behind a trader\'s entry decides what is said: buying, only selling, only as an attachment, or not known (F-600)', async () => {
    const LONG = { name: 'DG_Rifle_Long', colours: [], price: 9, from: 'typed' }; const MINE = { ...TAN, price: 5, from: 'own' }; const s = await studio(); const now = async (text: string, rows: object[] = [LONG]) => { s.repo.write(TRADER, text); const r = await told(s, rows); expect(r.notes).not.toMatch(/until you add/); return r.warnings; };
    const only = async (items: Record<string, number>, ...categories: string[]) => { s.repo.write(TRADER, alone(items, ...categories)); const { onTrader, offers } = await s.row('DG_Rifle_Tan'); return { onTrader, ...offers }; }; const said = (o: object) => ({ onTrader: ['Guns'], whole: {}, alone: [], clash: [], follow: [], ...o }); const one = (name: string, way: string) => ({ name, ways: { [way]: ['Guns'] } }); const at = (name: string) => ({ name, on: ['Guns'] }); const into = async () => (await s.get('/api/prices')).body.categories[0].into;
    // the whole file
    const file = 'The new item is on sale at once: Guns offers everything in Rifles_Mods.json.';
    for (const mode of ['', ':0', ':1']) { expect(await now(trader(`Rifles_Mods${mode}`)), mode).toEqual([file]); expect(await into()).toEqual({ name: 'Rifles_Mods', there: false, offered: ['Guns'] }); }
    expect(await now(trader('Rifles_Mods:2'))).toEqual(['At Guns players can only sell what is in Rifles_Mods.json, so they can sell the new item there at once, but not buy it.']); expect(await into()).toEqual({ name: 'Rifles_Mods', there: false, offered: ['Guns'], ways: { sell: ['Guns'] } });
    expect(await now(trader('Rifles_Mods:3'), [LONG, MINE])).toEqual(['Guns lists Rifles_Mods.json for attachments only, so players can get the new items there at once, but only as attachments.']); expect((await into()).ways).toEqual({ part: ['Guns'] });
    expect(await now(trader('Rifles_Mods', 'rifles_mods:2'))).toEqual(['Guns lists Rifles_Mods.json in a way Studio does not know, so it does not know whether the new item is on sale at once.']); expect((await into()).ways).toEqual({ unsure: ['Guns'] });
    // the item by itself
    for (const mode of [0, 1]) { expect(await now(alone({ dg_rifle_long: mode }))).toEqual(["On a trader's own list already, so its price counts there at once: DG_Rifle_Long (Guns)."]); expect(await only({ dg_rifle_green: mode })).toEqual(said({ alone: [one('DG_Rifle_Green', 'buy')] })); }
    expect(await now(alone({ dg_rifle_long: 2 }))).toEqual(["On a trader's own list already, so players can sell it there at once, but not buy it: DG_Rifle_Long (Guns)."]); expect(await only({ dg_rifle_green: 2 })).toEqual(said({ alone: [one('DG_Rifle_Green', 'sell')] }));
    expect(await now(alone({ dg_rifle_long: 3, dg_rifle_tan: 3, dg_rifle_green: 0 }), [LONG, MINE])).toEqual(["On a trader's own list already, so its price counts there at once: DG_Rifle_Green (Guns).", "On a trader's own list already, so players can get them there at once, but only as attachments: DG_Rifle_Long (Guns); DG_Rifle_Tan (Guns)."]);
    expect(await only({ dg_rifle_tan: 3, dg_rifle_green: 0 })).toEqual(said({ alone: [one('DG_Rifle_Tan', 'part'), one('DG_Rifle_Green', 'buy')] })); expect(await only({ dg_rifle_tan: 9 })).toEqual(said({ alone: [one('DG_Rifle_Tan', 'unsure')] }));
    // both: the two can say different things
    const clash = "On a trader's own list in another way than the whole file, and Studio does not know which of the two counts: DG_Rifle_Long (Guns).";
    expect(await now(alone({ dg_rifle_long: 2 }, 'Rifles_Mods'))).toEqual([clash]); expect(await only({ dg_rifle_green: 2 }, 'Rifles_Mods')).toEqual(said({ whole: { buy: [{ on: ['Guns'], not: ['DG_Rifle_Green'] }] }, clash: [at('DG_Rifle_Green')] })); expect(await only({ dg_rifle_green: 2, dg_rifle_tan: 3 }, 'Rifles_Mods')).toEqual(said({ clash: [at('DG_Rifle_Tan'), at('DG_Rifle_Green')] })); expect(await only({ dg_rifle_green: 2, dg_rifle_tan: 1 }, 'Rifles_Mods')).toEqual(said({ whole: { buy: [{ on: ['Guns'], not: ['DG_Rifle_Green'] }] }, alone: [one('DG_Rifle_Tan', 'buy')], clash: [at('DG_Rifle_Green')] })); expect(await now(alone({ dg_rifle_long: 1 }, 'Rifles_Mods:3'))).toEqual([clash]);
    expect(await now(alone({ dg_rifle_long: 2 }, 'Rifles_Mods'), [LONG, MINE])).toEqual(['The new items except DG_Rifle_Long are on sale at once: Guns offers everything in Rifles_Mods.json.', clash]); expect(await now(alone({ dg_rifle_long: 0 }, 'Rifles_Mods'))).toEqual([file, "On a trader's own list already, so its price counts there at once: DG_Rifle_Long (Guns)."]);
    // two traders, each in its own way, and one that cannot be read
    s.repo.write(`${B}/Traders/Boats.json`, trader('Rifles_Mods')); s.repo.write(`${B}/Traders/Bad.json`, '{ "m_Version": 99 }');
    expect(await now(trader('Rifles_Mods:2'))).toEqual([file.replace('Guns', 'Boats'), 'At Guns players can only sell what is in Rifles_Mods.json, so they can sell the new item there at once, but not buy it.', 'Studio cannot read Bad.json, so it does not know whether that trader sells the new item at once.']);
  });
  it('of several new items only some can be certain: every sentence leaves the others out, and a colour goes no further than its item (F-660)', async () => {
    const LONG = { name: 'DG_Rifle_Long', colours: [], price: 9, from: 'typed' }; const MINE = { ...TAN, price: 5, from: 'own' }; const s = await studio(); const now = async (text: string, rows: object[] = [LONG, MINE]) => { s.repo.write(TRADER, text); return (await told(s, rows)).warnings; };
    const clash = (names: string) => `On a trader's own list in another way than the whole file, and Studio does not know which of the two counts: ${names}.`; const same = 'The same goes for this colour, which is not on that list by itself: DG_Rifle_Tan (Guns).';
    // for each number the whole file can have
    expect(await now(alone({ dg_rifle_long: 1 }, 'Rifles_Mods:2'))).toEqual(['At Guns players can only sell what is in Rifles_Mods.json, so they can sell the new items except DG_Rifle_Long there at once, but not buy them.', clash('DG_Rifle_Long (Guns)')]);
    expect(await now(alone({ dg_rifle_long: 1 }, 'Rifles_Mods:3'))).toEqual(['Guns lists Rifles_Mods.json for attachments only, so players can get the new items except DG_Rifle_Long there at once, but only as attachments.', clash('DG_Rifle_Long (Guns)')]);
    expect(await now(alone({ dg_rifle_long: 1 }, 'Rifles_Mods:9'))).toEqual(['Guns lists Rifles_Mods.json in a way Studio does not know, so it does not know whether the new items except DG_Rifle_Long are on sale at once.', clash('DG_Rifle_Long (Guns)')]);
    // an item listed in another way: its colour is not promised either, unless the trader lists that one by itself as well
    expect(await now(alone({ dg_rifle_green: 2 }, 'Rifles_Mods'))).toEqual(['The new items except DG_Rifle_Green, DG_Rifle_Tan are on sale at once: Guns offers everything in Rifles_Mods.json.', clash('DG_Rifle_Green (Guns)'), same]);
    expect(await now(alone({ dg_rifle_green: 2 }, 'Rifles_Mods'), [MINE])).toEqual([clash('DG_Rifle_Green (Guns)'), same]);
    expect(await now(alone({ dg_rifle_green: 2, dg_rifle_tan: 1 }, 'Rifles_Mods'), [MINE])).toEqual(['The new item and its colours except DG_Rifle_Green are on sale at once: Guns offers everything in Rifles_Mods.json.', "On a trader's own list already, so its price counts there at once: DG_Rifle_Tan (Guns).", clash('DG_Rifle_Green (Guns)')]);
    expect(await now(alone({ dg_rifle_tan: 2 }, 'Rifles_Mods'), [MINE])).toEqual(['The new item and its colours except DG_Rifle_Tan are on sale at once: Guns offers everything in Rifles_Mods.json.', clash('DG_Rifle_Tan (Guns)')]);
    // "Why?" speaks from the same answer
    s.repo.write(TRADER, alone({ dg_rifle_tan: 2 }, 'Rifles_Mods')); expect((await s.row('DG_Rifle_Tan')).offers).toEqual({ whole: {}, alone: [], clash: [{ name: 'DG_Rifle_Tan', on: ['Guns'] }], follow: [{ name: 'DG_Rifle_Green', on: ['Guns'] }] });
    // two traders: what is not certain at the one is certain at the other, and those that agree share a sentence
    s.repo.write(`${B}/Traders/Boats.json`, trader('Rifles_Mods')); s.repo.write(`${B}/Traders/Camp.json`, trader('Rifles_Mods'));
    expect(await now(alone({ dg_rifle_long: 2 }, 'Rifles_Mods'))).toEqual(['The new items are on sale at once: Boats, Camp offer everything in Rifles_Mods.json.', 'The new items except DG_Rifle_Long are on sale at once: Guns offers everything in Rifles_Mods.json.', clash('DG_Rifle_Long (Guns)')]);
    s.repo.write(`${M}/expansion/traders/traders.map`, 'Demo_Npc.Boats|1.0 2.0 3.0|0.0 0.0 0.0|\nDemo_Npc.Camp|1.0 2.0 3.0|0.0 0.0 0.0|\n'); expect((await now(alone({ dg_rifle_long: 2 }, 'Rifles_Mods'))).at(-1)).toBe('No line of traders.map places Guns, so this counts there only once that trader stands on the map.');
  });
  it('two traders whose files have the same name are two traders, and are told apart by the whole path (F-600)', async () => {
    const OTHER = 'server-copy/mods/Other/Traders/guns.json'; const s = await studio({ [TRADER]: trader('Rifles_Mods'), [OTHER]: trader('Rifles_Mods:2') }); const LONG = { name: 'DG_Rifle_Long', colours: [], price: 9, from: 'typed' };
    expect((await told(s, [LONG])).warnings).toEqual([`The new item is on sale at once: ${TRADER} offers everything in Rifles_Mods.json.`, `At ${OTHER} players can only sell what is in Rifles_Mods.json, so they can sell the new item there at once, but not buy it.`]);
    s.repo.write(OTHER, alone({ dg_rifle_long: 2 })); expect((await told(s, [LONG])).warnings).toEqual([`The new item is on sale at once: ${TRADER} offers everything in Rifles_Mods.json.`, `On a trader's own list already, so players can sell it there at once, but not buy it: DG_Rifle_Long (${OTHER}).`]);
  });
  it('of two trader files with one name the server reads one: what is said about either is said to hold only for that one (F-663)', async () => {
    const OTHER = 'server-copy/mods/Example/Traders/guns.json'; const LONG = [{ name: 'DG_Rifle_Long', colours: [], price: 9, from: 'typed' }]; const s = await studio({ [OTHER]: trader('Rifles', 'Rifles_Mods') }); const twins = [TRADER, OTHER]; const line = `Trader files with one name: ${TRADER}, ${OTHER}. Studio does not know which of them your server reads, so what is said here about them counts only for that one.`;
    // only the example offers the file: that is still no promise
    const r = await told(s, LONG); expect(r.warnings).toEqual([`The new item is on sale at once: ${OTHER} offers everything in Rifles_Mods.json.`]); expect(r.notes).toContain(line); expect(r.notes).not.toMatch(/until you add/); expect((await s.get('/api/prices')).body.twins).toEqual([twins]);
    // neither has anything to do with the item: nothing is said
    s.repo.write(OTHER, trader('Rifles')); expect((await told(s, LONG)).notes).not.toContain('one name'); s.repo.write(OTHER, alone({ dg_rifle_long: 2 })); expect((await told(s, LONG)).notes).toContain(line);
    // no two with one name
    s.repo.git('rm', '-qf', OTHER); s.repo.write(TRADER, trader('Rifles_Mods')); expect((await told(s, LONG)).notes).not.toContain('one name'); expect((await s.get('/api/prices')).body.twins).toBeUndefined();
  });
  it('an item without colours that a trader lists in another way than the whole file is not promised in "Why?" either (F-660)', async () => {
    const s = await studio({ 'server-copy/mods/Demo Guns/types.xml': types(type('DG_Rifle_Tan')), [TRADER]: alone({ dg_rifle_tan: 1 }, 'Rifles_Mods:3') });
    expect(await s.row('DG_Rifle_Tan')).toMatchObject({ colours: [], onTrader: ['Guns'], offers: { whole: {}, alone: [], clash: [{ name: 'DG_Rifle_Tan', on: ['Guns'] }], follow: [] } });
  });
  it('three traders, each in its own way: what is certain about one is not lost by the others, and a proposal is out of date when one of them changes its number', async () => {
    const s = await studio({ [TRADER]: trader('Rifles_Mods:0'), [`${B}/Traders/Boats.json`]: trader('Rifles_Mods:2'), [`${B}/Traders/Camp.json`]: alone({ dg_rifle_tan: 3 }) }); const rows = [{ ...TAN, price: 5, from: 'own' }];
    expect((await told(s, rows)).warnings).toEqual(['The new item is on sale at once: Guns offers everything in Rifles_Mods.json.', 'At Boats players can only sell what is in Rifles_Mods.json, so they can sell the new item there at once, but not buy it.', "On a trader's own list already, so players can get it there at once, but only as an attachment: DG_Rifle_Tan (Camp)."]);
    const p = (await s.send(rows)).body; s.repo.write(TRADER, trader('Rifles_Mods:2')); expect((await s.get(`/api/proposals/${p.id}`)).body.status).toBe('stale');
  });
  it('a trader that no line of traders.map places is said to stand nowhere, and nothing is said when that is not known (F-603)', async () => {
    const MAP = `${M}/expansion/traders/traders.map`, LONG = { name: 'DG_Rifle_Long', colours: [], price: 9, from: 'typed' }; const s = await studio({ [TRADER]: trader('Rifles_Mods'), [`${B}/Traders/Boats.json`]: alone({ dg_rifle_long: 2 }), [`${B}/Traders/Food.json`]: trader('Rifles') });
    const file = 'The new item is on sale at once: Guns offers everything in Rifles_Mods.json.', own = "On a trader's own list already, so players can sell it there at once, but not buy it: DG_Rifle_Long (Boats)."; const line = (name: string) => `Demo_Npc.${name}|1.0 2.0 3.0|0.0 0.0 0.0|\r\n`;
    const now = async (map: string) => { s.repo.write(MAP, map); return { warnings: (await told(s, [LONG])).warnings, nowhere: (await s.get('/api/prices')).body.nowhere }; }; expect((await told(s, [LONG])).warnings).toEqual([file, own]); expect((await s.get('/api/prices')).body.nowhere).toBeUndefined();
    expect(await now(line('GUNS') + line('Boats') + line('Food'))).toEqual({ warnings: [file, own], nowhere: undefined }); expect(await now(line('Guns'))).toEqual({ warnings: [file, own, 'No line of traders.map places Boats, so this counts there only once that trader stands on the map.'], nowhere: ['Boats', 'Food'] });
    expect((await now(line('Food'))).warnings).toEqual([file, own, 'No line of traders.map places Boats, Guns, so this counts there only once those traders stand on the map.']); expect(await now(`${line('Food')}not a line\r\n`)).toEqual({ warnings: [file, own], nowhere: undefined });
    s.repo.write(MAP, line('Food')); const more = `${M}/expansion/Traders/hill.map`; const before = (await s.send([LONG])).body; s.repo.write(more, line('Guns')); expect((await s.get(`/api/proposals/${before.id}`)).body.status).toBe('stale'); expect({ w: (await told(s, [LONG])).warnings, n: (await s.get('/api/prices')).body.nowhere }).toEqual({ w: [file, own], n: undefined }); // Expansion reads every .map file there (F-629)
    rmSync(join(s.repo.root, more)); const p = (await s.send([LONG])).body; s.repo.write(MAP, line('Food') + line('Guns')); expect((await s.get(`/api/proposals/${p.id}`)).body.status).toBe('stale');
  });
  it('a proposal is out of date when a trader starts to list its item', async () => {
    const s = await studio(); const p = (await s.send([{ ...TAN, price: 5, from: 'own' }])).body; s.repo.write(TRADER, alone({ dg_rifle_tan: 1 })); expect((await s.get(`/api/proposals/${p.id}`)).body.status).toBe('stale');
  });
  it('one proposal can hold both, and is out of date when its file changes', async () => {
    const s = await studio(); const p = await s.send([{ name: 'Rifle_One', price: 1000, from: 'own' }, { ...TAN, price: 1100, from: 'own' }]); expect(p.body.preview.list.change).toBe('2 prices, 1 new item'); s.repo.write(RIFLES, market('#STR_RIFLES', [entry('rifle_one', 1, 2)])); expect((await s.get(`/api/proposals/${p.body.id}`)).body.status).toBe('stale');
    const q = await s.send([{ ...TAN, price: 1100, from: 'own' }]); s.repo.write(NEW, market('Mine', [entry('x', 1, 1)])); expect((await s.get(`/api/proposals/${q.body.id}`)).body.status).toBe('stale'); // the file it would make is there now
  });
  it('two proposals that would make the same file, or price the same item, conflict', async () => {
    const s = await studio(); const a = (await s.send([{ ...TAN, price: 1, from: 'own' }])).body, b = (await s.send([{ name: 'DG_Rifle_Long', colours: [], price: 2, from: 'own' }])).body; expect(b.conflictsWith).toEqual([a.id]);
  });
  it('is refused, and nothing is stored, when a row is not what the files say', async () => {
    const s = await studio({ [`${B}/Market/Empty.json`]: market('Empty', []), [`${B}/Market/Pistols.json`]: market('Pistols', [entry('pistol', 1, 2)]) }); const one = { price: 5, from: 'own' }; const no = async (rows: unknown, file = RIFLES) => { const r = await s.send(rows, file); expect(r.status).toBeGreaterThanOrEqual(400); return `${r.status} ${r.body.error.message}`; };
    expect(await no([])).toMatch(/^400 Choose at least one/); expect(await no([{ name: 'rifle_one', price: '5', from: 'own' }])).toMatch(/^400/); expect(await no([{ name: 'rifle_one', price: 5, from: 'x' }])).toMatch(/^400/); expect(await no([{ name: 'rifle_one', ...one }, { name: 'Rifle_One', ...one }])).toMatch(/^400 .*twice/);
    expect(await no([{ name: 'rifle_one', price: 1.5, from: 'typed' }])).toMatch(/^422 .*whole number/); expect(await no([{ name: 'pistol', ...one }])).toMatch(/^422 .*not in Rifles/); expect(await no([{ name: 'rifle_two', price: 400, from: 'own' }])).toMatch(/^422 That would not change/);
    expect(await no([{ name: 'coin', ...one }], MONEY)).toMatch(/^422 .*money/); expect(await no([{ name: 'rifle_two_black', colours: [], ...one }])).toMatch(/^422 .*Market file already/); expect(await no([{ name: 'Nowhere', colours: [], ...one }])).toMatch(/^404 .*no loot file/);
    expect(await no([{ ...TAN, ...one }], `${B}/Market/Empty.json`)).toMatch(/^422 .*no item yet/); expect(await no([{ name: 'rifle_one', ...one }], TRADER)).toMatch(/^400/); expect(await no([{ name: 'rifle_one', ...one }], `${B}/Market/None.json`)).toMatch(/^404/); expect((await s.get('/api/proposals')).body.proposals).toEqual([]);
  });
  it('adds nothing while a Market file cannot be read: the item could be in it', async () => {
    const s = await studio({ [`${B}/Market/Bad.json`]: '{ "m_Version": 99 }' }); expect((await s.send([{ ...TAN, price: 5, from: 'own' }])).body.error.message).toMatch(/Bad\.json cannot be read/); expect((await s.send([{ name: 'rifle_one', price: 5, from: 'own' }])).status).toBe(201);
  });
});
