// @vitest-environment jsdom
// A file that could not be read is not "none", "0" or "no" on any screen, in the tiles, the headings, the rows and the panels alike (F-686 to F-692, Codex's plan of 29 December 2026, part 4). Made-up data.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import { EconomyScreen } from '../src/economy/EconomyScreen';
import { PricesScreen } from '../src/prices/PricesScreen';
import { least, leastItems } from '../src/shell/notKnown';
import { AmmoScreen } from '../src/sorting/AmmoScreen';
import { CategoriesScreen } from '../src/sorting/CategoriesScreen';
import { MergeCard } from '../src/sorting/MergeCard';
import { SortScreen } from '../src/sorting/SortScreen';
import type { SortingData } from '../src/sorting/api';
import { StockScreen } from '../src/stock/StockScreen';
import type { StockData } from '../src/stock/api';
import { fakeEcoApi, typesData } from './eco-fixtures';
import { demoPrices, fakePrices } from './m2-prices-fixtures';
import * as sort from './m2-sorting-fixtures';
import * as stock from './m2-stock-fixtures';
import { fakeProposalApi } from './proposal-fixtures';
import { TradersScreen } from '../src/traders/TradersScreen';
import { fakeTradersApi, market, tradersMap, traders, zones } from './traders-fixtures';

beforeEach(() => localStorage.clear()); afterEach(cleanup);
const text = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim(); const page = () => text(document.body);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name })); const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const MAP = { path: 'db/types.xml', message: 'a tag is not closed', own: true as const }, MOD = { path: 'mods/x/types.xml', message: 'a tag is not closed' };
const tilesOf = () => [...screen.getByTestId('tiles').children].map(text);

it('a number of which a part could not be read', () => {
  expect([least(1200, true), least(0, true), least(1200, false), least(0, false)]).toEqual(['1,200', '0', '1,200+', '?']);
  expect([leastItems(1, true), leastItems(0, true), leastItems(1, false), leastItems(0, false)]).toEqual(['1 item', '0 items', '1+ items', 'items not known just now']);
});

describe('Sorting', () => {
  const open = async (o: Partial<SortingData>, ai?: object) => { const d = sort.sortingData(o); render(<SortScreen api={sort.fakeQueue()} sorting={sort.fakeSorting(d, { why: async (id) => sort.whyOf({ item: id.split('|')[1]!, match: null, ...(ai ? { ai } : {}) } as never) })} />); await screen.findByTestId('tiles'); };
  const line = (name: string) => screen.getAllByTestId('family').find((r) => within(r).queryByRole('button', { name }))!; const based = (name: string) => text(within(line(name)).getAllByRole('cell')[5]!);
  const panel = async (name: string) => { fireEvent.click(within(line(name)).getByRole('button', { name })); await screen.findByText('What Studio tried'); return text(screen.getByRole('complementary', { name: 'Why?' })); };
  const families = [sort.family('DG_Odd', { sure: 'unknown', category: null, group: null, tiers: null, how: 'none', based: null, note: 'no evidence yet' }), sort.family('DG_Up', { tiers: null, how: 'special', based: null, note: 'Tier1', now: [sort.row(['DG_Up'], { aside: 'not a place' })] })];

  it('F-686: what Claude said could not be read, so nothing says that it was not asked', async () => {
    await open({ families }); expect(based('DG_Odd')).toBe('No evidence yet'); expect(page()).not.toContain('could not be read'); cleanup();
    await open({ families, claudeUnread: true }, { unread: true, answers: [], can: false, asked: false, row: null, left: null, over: null });
    expect(screen.getAllByRole('note').map(text)[0]).toBe("The file with Claude's answers could not be read just now, so here is only what Studio says itself. Load this screen again in a moment. If it stays, look at AI settings.");
    expect(based('DG_Odd')).toBe('Not known just nowWhat Claude said could not be read'); const said = await panel('DG_Odd');
    expect(said).toContain("The file with Claude's answers could not be read just now, so Studio does not know what Claude said about this, or whether it was asked."); expect(said).toContain('Ask the AInot known just now'); expect(page()).not.toMatch(/No evidence yet|not asked yet/);
  });
  it("F-688: the map's own file could not be read, so nothing says that a tier is no place, or that no vanilla item is close", async () => {
    await open({ families }); expect(based('DG_Up')).toBe('Tier1 is no place on the mapIt has stock, so you say where it goes'); expect(await panel('DG_Up')).toContain('Tier1 is no place on the map, so Studio suggests no tiers.'); cleanup();
    await open({ families, unread: [MAP], counts: { ...sort.sortingData().counts, own: 0, noTier: 5 }, zones: [] });
    expect(tilesOf().slice(0, 4)).toEqual(['Mod items11in 2 loot files', 'Set to appear5stock above 0', "Without a usable tier?The map's own loot file could not be read", 'Vanilla items?used as the examples']);
    expect(based('DG_Odd')).toBe("Not known just nowThe map's own loot file could not be read"); expect(based('DG_Up')).toBe("Not known just nowThe map's own loot file could not be read, so Studio does not know whether Tier1 is a place on the map");
    expect(text(within(line('DG_Up')).getAllByRole('cell')[4]!)).toBe('not known just now');
    const said = await panel('DG_Up'); expect(said).toContain("The map's own loot file could not be read, so Studio does not know whether Tier1 is a place on the map, and suggests no tiers just now."); expect(said).toContain('Copy its parent itemnot known just now'); expect(said).toContain('Match the closest vanilla itemnot known just now');
    expect(page()).not.toMatch(/is no place on the map|none is close|no entry|No vanilla item is close|No evidence yet|Nothing is known about this item/);
  });
  it("F-688: an answer of Claude's is not said to be out of date when the map's own file is what is missing", async () => {
    const old = { id: 1, claude: 'Claude', job: 'Sort', at: '2026-12-26T10:00:00', state: 'kept', used: false, old: true, category: 'weapons', subcategory: null, tiers: ['Tier1'], like: null, sure: 'medium', why: 'x', sources: [], but: null, sent: 's', got: 'g' };
    const ai = { answers: [old], can: false, asked: false, row: null, left: null, over: null }; await open({ families }, ai); expect(await panel('DG_Odd')).toContain('does not count any more'); cleanup();
    await open({ families, unread: [MAP] }, ai); const said = await panel('DG_Odd'); expect(said).toContain("The map's own loot file could not be read, so Studio cannot tell whether what Claude said still counts."); expect(said).not.toMatch(/does not count any more|ask again/);
  });
  it('a mod file could not be read: the numbers are the least there are, and an empty table is not "no loot files yet"', async () => {
    await open({ families: [], unread: [MOD], counts: { items: 0, files: 0, spawning: 0, noTier: 0, misspelt: 0, own: 3 } });
    expect(tilesOf().slice(0, 4)).toEqual(['Mod items?in 0 loot files', 'Set to appear?stock above 0', 'Without a usable tier?of those set to appear', 'Vanilla items3used as the examples']); expect(page()).toContain('No loot file of a mod could be read, so there is nothing to sort just now.'); expect(page()).not.toContain('There are no mod loot files');
  });
  it('F-687: a mod of which one file could not be read has the least there are, on its button and above its items; another mod has what it had', async () => {
    const bar = () => [...document.querySelectorAll('.srt-filters .chp')].map(text); const heads = () => [...document.querySelectorAll('tr.sect')].map(text); await open({}); const was = { bar: bar(), heads: heads() }; expect(was.heads.length).toBeGreaterThan(1); expect(was.bar.join()).not.toContain('+'); cleanup();
    const bad = sort.sortingData().families.find((f) => f.mod)!.mod!; await open({ unread: [MOD], unreadMods: [bad] });
    expect(bar().filter((b, k) => b !== was.bar[k]).map((b) => b.replace(/[\d,]+\+$/, ''))).toEqual(['All', bad]); expect(heads().filter((h) => !was.heads.includes(h))).toEqual([expect.stringMatching(new RegExp(`^${bad} [\\d,]+\\+ items$`))]);
  });
  it('F-687: Categories names the file, and no count says 0 for what could not be read', async () => {
    const go = async (o: Partial<SortingData>) => { cleanup(); const queue = { ...sort.fakeQueue(), getPercentages: async () => ({ groups: { hats: [50] } }) } as unknown as ReturnType<typeof sort.fakeQueue>; render(<CategoriesScreen api={queue} sorting={sort.fakeSorting(sort.sortingData(o))} />); await screen.findByRole('region', { name: 'weapons' }); await tick(); };
    const heads = () => screen.getAllByRole('heading', { level: 2 }).map(text); const hats = async () => { fireEvent.click(within(screen.getByRole('region', { name: 'clothes' })).getByRole('button', { name: 'Hats and masks' })); await tick(); return text(screen.getByRole('complementary', { name: 'The chosen subcategory' })); };
    const families = sort.sortingData().families.filter((f) => f.group !== 'hats'); await go({ families }); const all = heads(); expect(all.join()).not.toMatch(/\+|not known/); expect(await hats()).toMatch(/clothes, 0 items, at 50% in Economy(?!,)/);
    await go({ families, unread: [MOD] }); expect(screen.getAllByRole('note').map(text)).toEqual(['mods/x/types.xml could not be read, so its items are not here: a tag is not closed', 'A number with a + can be higher, and a ? is not known, until every file can be read.']);
    expect(heads().filter((h) => /\d/.test(h) && !/\d\+ items$/.test(h))).toEqual([]); expect(await hats()).toContain('clothes, items not known just now, at 50% in Economy, as far as Studio can read'); expect(page()).not.toMatch(/\b0 items/);
    fireEvent.change(screen.getByLabelText('Merge into'), { target: { value: (screen.getByLabelText('Merge into') as HTMLSelectElement).options[1]!.value } }); await tick(); const merge = text(screen.getByRole('complementary', { name: 'The chosen subcategory' }));
    expect(merge).toContain('All its items move, also those in a file that could not be read.'); expect(merge).toMatch(/(\. How many \S.* then has is not known just now| then has [\d,]+\+ items)\./); expect(screen.getAllByRole('button', { name: 'Merge' }).map((b) => b.className)).toContain('btn pri'); expect(merge).not.toMatch(/\b0 items/);
    expect([...document.querySelectorAll('.srt-line .q')].map(text).filter((q) => !/^(\?|[\d,]+\+)$/.test(q))).toEqual([]);
  });
});

describe('Tiers by ammunition', () => {
  const row = { ammo: 'a', name: '7x40mm', mods: [{ mod: 'Demo Guns', guns: 0, rest: 3 }], today: ['Tier1'], own: { guns: 0, rest: 0 }, near: null, draft: { guns: ['Tier1'], rest: ['Tier1'] }, saved: null };
  const open = async (o: Partial<SortingData>, rows = [row]) => { cleanup(); render(<AmmoScreen api={sort.fakeQueue()} sorting={sort.fakeSorting(sort.sortingData({ ammo: { rows, unused: ['5x45mm'] }, ...o }))} />); await screen.findByTestId('ammo-line'); return page(); };
  it('F-687: a mod file could not be read, so the counts are the least there are', async () => {
    expect(await open({})).toMatch(/3 no guns.*1 kind of ammunition, 3 mod items\./); const now = await open({ unread: [MOD] }); expect(now).toMatch(/3\+ \? guns.*that no mod item takes now, as far as Studio can read: .*1\+ kinds of ammunition, 3\+ mod items\./); expect(now).toContain('A number with a + can be higher'); expect(now).toContain('3+ items of your mods take this ammunition or are for it, as far as Studio can read.'); expect(now).not.toContain('no guns');
    expect(await open({ unread: [MOD] }, [])).toContain('No loot file that could be read has guns or magazines of a mod');
  });
  it("F-688: the map's own file could not be read, so a draft may change, and nothing says that the map has none", async () => {
    expect(await open({})).toContain('The map has nothing for this ammunition'); const now = await open({ unread: [MAP] }); expect(now).toContain("the map's own loot file could not be read, so this may change"); expect(now).toContain('so Studio does not know what the map has for this ammunition'); expect(now).not.toMatch(/map has nothing|nothing on the map/); expect(now).toContain('3 mod items.');
  });
});

describe('Suggestions, stock', () => {
  const open = async (o: Partial<StockData>, own = [] as Awaited<ReturnType<ReturnType<typeof stock.fakeStock>['own']>>) => { render(<StockScreen api={stock.fakeQueue()} stock={stock.fakeStock(stock.stockData(o), { own: async () => own })} />); await screen.findByTestId('tiles'); };
  const on = (mod: string) => fireEvent.change(screen.getByLabelText(`Numbers for ${mod}`), { target: { value: 'engine' } }); const cell = (name: string) => text(within(screen.getByRole('button', { name }).closest('tr')!).getAllByRole('cell')[3]!);
  const why = () => text(screen.getByTestId('why-family')); const totals = [{ category: 'weapons', now: 10, own: 0 }];
  it('F-688: the mod that has a file that could not be read has at least so many items, and the others what they had', async () => {
    const list = () => [...document.querySelectorAll('.stk-list .stk-mod .stk-cut')].map(text); await open({}); const was = list(); cleanup(); localStorage.clear(); const bad = stock.stockData().mods[0]!.mod;
    await open({ unread: [MOD], unreadMods: [bad] }); const now = list(); expect(now.filter((x) => !was.includes(x))).toEqual([expect.stringMatching(new RegExp(`^${bad}[\\d,]+\\+ items`))]); on(bad); expect([...document.querySelectorAll('.stk-sect')].map(text).join()).toMatch(new RegExp(`${bad} \\d+\\+ families`));
  });
  it("F-688: the map's own file could not be read, so nothing says 0 vanilla, or that nothing is close", async () => {
    const none = { families: [stock.family('DG_Odd', { match: null })], totals, own: 0 }; await open(none); on('Demo Guns'); press('DG_Odd');
    expect(tilesOf()[0]).toBe('Weapons on the map10no change. 0 of it is vanilla'); expect(page()).toContain('Vanilla0 items'); expect(cell('DG_Odd')).toBe('nothing closekeeps the 1 it has'); expect(why()).toContain('No vanilla item is close enough to go by'); cleanup(); localStorage.clear();
    await open({ ...none, unread: [stock.stockData().unread[0] ?? MAP] }); on('Demo Guns'); press('DG_Odd');
    expect(tilesOf()[0]).toBe('Weapons on the map10+no change. How much of it is vanilla is not known just now'); expect(page()).toContain('Vanillaitems not known just now, changed only if ticked'); expect(cell('DG_Odd')).toBe('not known just nowkeeps the 1 it has');
    expect(why()).toContain("The map's own loot file could not be read, so Studio does not know which vanilla item is close just now, and it stays as it is. You can type an amount yourself."); press('Tick some'); expect(text(await screen.findByTestId('vanilla'))).toMatch(/^Vanilla not known just now/);
    expect(page()).not.toMatch(/\b0 of it is vanilla|nothing close|close enough|\b0 items|\b0 families|why Demo Guns is at/);
  });
  it('a category that grows: how much more is not known, and the warning says so', async () => {
    const one = { families: [stock.family('DG_Carbine', { match: stock.match('GameRifle', 100) })], totals, mods: [{ mod: 'Demo Guns', items: 1, start: { percent: 100, because: null } }] }; const go = async (o: Partial<StockData>) => { cleanup(); localStorage.clear(); await open({ ...one, ...o }); on('Demo Guns'); const box = screen.getByLabelText<HTMLInputElement>('Tick DG_Carbine'); if (!box.checked) fireEvent.click(box); };
    await go({}); expect(tilesOf()[0]).toContain('10 → 109990% more'); await go({ unread: [MOD] }); expect(tilesOf()[0]).toContain('10+ → 109+99 more'); expect(page()).toContain('from 10+ to 109+ on the map. That is 99 more. A loot file could not be read, so there can be more already, and this can be less than half as much again.');
  });
  it('no mod file could be read: that is not "there are none"', async () => { await open({ families: [], mods: [], unread: [MOD] }); expect(page()).toContain('No loot file of a mod could be read, so there is nothing to suggest just now.'); });
});

describe('Traders', () => {
  const open = async (over: object) => { window.location.hash = '#/traders'; render(<App api={fakeTradersApi(over as never)} />); await screen.findByTestId('trader-title'); await tick(); };
  const tile = (id: string) => text(screen.getByTestId(`tile-${id}`)); const places = () => screen.getByRole('navigation', { name: 'Places' }); const armourer = () => text(within(places()).getAllByRole('button').find((b) => text(b).startsWith('Armourer'))!);
  it('F-689: a Market file or the trader file could not be read, so what is offered is at least that', async () => {
    await open({}); expect([tile('items'), armourer()]).toEqual(['Items offered here5Armourer', 'Armourer5']); cleanup();
    const medical = market().categoryFiles.filter((f) => f.includes('Rifles')); const m = market(); m.items = m.items.filter((i) => !medical.some((p) => (i as { path?: string }).path === p));
    await open({ getMarket: async () => ({ ...m, unread: { market: medical, types: [] } }) }); expect(tile('items')).toMatch(/^Items offered here(\d+\+|\?)Armourer$/); expect(armourer()).toMatch(/^Armourer(\d+\+|\?)$/);
    press('+ Add items'); await tick(); const add = text(screen.getByTestId('add-items')); expect(add).toMatch(/Armourer(\d+\+|\?)/); expect(text(screen.getByTestId('review-Armourer'))).toMatch(/^Armourer (\d+\+|\?) → (\d+\+|\?)$/); const mods = within(screen.getByTestId('add-items')).getByRole('group', { name: 'Mods' }); expect(within(mods).getAllByRole('button').filter((b) => !/\d\+$/.test(text(b)))).toEqual([]); cleanup();
    const bad = (await traders()).map((t, k) => (k ? t : { ...t, ok: false, categories: [], items: [], issues: ['x'], today: { currencies: null, minReputation: null, maxReputation: null, faction: null, questId: null } })); await open({ getTraders: async () => bad });
    expect(tile('items')).toBe('Items offered here?Armourer'); expect(text(screen.getByTestId('today'))).toBe('This trader todayNot known, because its file could not be read.');
  });
  it('F-690: where a zone is could not be read, so nobody is said to stand nowhere, and none is said to stand in it', async () => {
    const bad = zones().map((z) => (z.name === 'Demo Harbour' ? { ...z, ok: false, issues: ['The file is not valid JSON.'], position: null, radius: null } : z)); await open({ getZones: async () => bad });
    expect(tile('traders')).toBe('Traders2? placed by traders.map'); expect(text(document.querySelector('.place-none'))).toBe('Where this zone is could not be read, so who stands in it is not known'); expect(within(places()).getByRole('group', { name: 'Not in a zone, as far as Studio can read' })).toBeTruthy();
    expect(text(screen.getByTestId('trader-title').parentElement)).toContain('Not in a zone, as far as Studio can read · file'); expect(page()).not.toContain('No traders yet');
    press(/^Zone settings, /); press('Delete zone'); const ask = screen.getByTestId('delete-zone-question'); expect(text(ask)).toContain('Where this zone is could not be read, so who stands in it is not known. Studio deletes it only when it can read that.'); expect(text(ask)).not.toContain('No placed trader');
    expect((within(ask).getByRole('button', { name: 'Delete zone' }) as HTMLButtonElement).disabled).toBe(true); expect(text(document.querySelector('.pos-table tbody'))).toBe('Where this zone is could not be read, so who stands in it is not known.');
    press(/^Armourer/); press('+ Add items'); await tick(); const add = text(screen.getByTestId('add-items')); expect(add).toContain('so who stands in it is not known'); expect(add).not.toContain('No traders yet');
  });
  it('F-690: a line of traders.map could not be read: at least so many are placed, and a list without lines is not "None."', async () => {
    const lines = tradersMap(); lines.entries = [{ ...lines.entries[0]!, locked: 'x' }]; await open({ getTradersMap: async () => lines }); expect(tile('traders')).toBe('Traders2? placed by traders.map'); press(/^Zone settings, /); expect(text(document.querySelector('.pos-table tbody'))).toBe('None that Studio can read.');
  });
  it("F-692: brazzblood's list could not be read: the column and the text beside it say so", async () => {
    const go = async (list: object) => { cleanup(); const d = demoPrices(); d.sources = { ...d.sources, list: list as never }; const c = d.categories[0]!; c.rows = market().items.map((i) => ({ ...c.rows[0]!, name: i.className, theirs: null, far: false })); window.location.hash = '#/traders'; render(<TradersScreen api={fakeTradersApi()} prices={fakePrices(d)} />); await screen.findByTestId('trader-title'); press('Open Demo_Rifles'); await tick(); return { cell: text(document.querySelector('td.prc-sug')), side: text(screen.getByRole('complementary', { name: 'Advisor' })) }; };
    const none = await go({ ok: false, message: 'x' }); expect(none.cell).toBe("200 Studio's own"); expect(none.side).toContain("Studio's own price. There is no list of brazzblood's on this PC yet. Get it on Suggestions"); expect(none.side).not.toContain('side by side');
    const bad = await go({ ok: false, message: 'x', unread: true }); expect(bad.cell).toBe("200 Studio's own? brazzblood"); expect(bad.side).toContain("Studio's own price. brazzblood's list could not be read, so its prices are not known just now."); expect(bad.side).not.toContain('side by side');
    expect((await go({ ok: true })).side).toContain('side by side');
  });
});

it("F-692, Prices: the button is not grey because no item has that price, and the column is not empty", async () => {
  const go = async (list: object) => { cleanup(); const d = demoPrices(); d.level = null; d.sources = { ...d.sources, list: list as never }; for (const c of d.categories) { c.theirs = null; for (const r of c.rows) r.theirs = null; } render(<PricesScreen api={fakeProposalApi([])} list={{ now: async () => ({ kept: null, fetching: false, last: null }), fetchNewest: async () => ({}) } as never} prices={fakePrices(d)} />); await screen.findByTestId('tiles'); const c = within(screen.getByTestId('cat-Demo_Guns')); return { hint: c.getByRole('button', { name: 'brazzblood' }).title, cell: text(c.getAllByRole('cell')[4]!) }; };
  expect(await go({ ok: true })).toEqual({ hint: 'No item here has that price', cell: '–' }); expect(await go({ ok: false, message: 'x' })).toEqual({ hint: "There is no list of brazzblood's on this PC yet", cell: '–' });
  expect(await go({ ok: false, message: 'x', unread: true })).toEqual({ hint: "brazzblood's list could not be read, so its prices are not known just now", cell: '?' });
});

it('F-691: Economy names each types file that could not be read, and says when it is the map\'s own', async () => {
  const f = (path: string, ok = true) => ({ path, kind: 'types', ok, issues: ok ? [] : ['a tag is not closed'] }); const go = async (...files: ReturnType<typeof f>[]) => { cleanup(); render(<EconomyScreen api={fakeEcoApi({ listTypesFiles: async () => files, getTypes: async (path) => ({ ...typesData(), path }) })} />); await tick(); return screen.queryAllByTestId('types-unread').map(text); };
  expect(await go(f('server-copy/db/types.xml'), f('server-copy/mods/X/types.xml'))).toEqual([]);
  expect(await go(f('server-copy/db/types.xml'), f('server-copy/mods/X/types.xml', false))).toEqual(['server-copy/mods/X/types.xml could not be read, so it is not in the list of types files. a tag is not closed']);
  const own = "server-copy/db/types.xml could not be read, so it is not in the list of types files. It is the map's own file: its amounts are not known just now";
  expect(await go(f('server-copy/db/types.xml', false), f('server-copy/mods/X/types.xml'))).toEqual([`${own}, and what you see here is another file. a tag is not closed`]); expect(await go(f('server-copy/db/types.xml', false))).toEqual([`${own}. a tag is not closed`]);
  // an example in a mod's folder is not the map's own, broken or not
  expect(await go(f('server-copy/db/types.xml', false), f('server-copy/mods/X/db/types.xml'))).toEqual([`${own}, and what you see here is another file. a tag is not closed`]); expect((await go(f('server-copy/db/types.xml'), f('server-copy/mods/X/db/types.xml', false)))[0]).not.toContain("map's own");
});
it('F-696, F-693: a file that says what an item is could not be read: each screen that shows subcategories says so', async () => {
  const said = 'mods/x/Market/Hats.json could not be read, so an item can be in another subcategory here than usual, or in none: it stops half way'; const notes = () => screen.queryAllByRole('note').map(text);
  for (const [elsewhere, sees] of [[[said], 1], [undefined, 0]] as const) {
    const o = elsewhere ? { elsewhere: [...elsewhere] } : {}; const d = sort.sortingData(o); const seen = async () => { await tick(); const n = notes().filter((t) => t === said).length; cleanup(); localStorage.clear(); return n; };
    render(<SortScreen api={sort.fakeQueue()} sorting={sort.fakeSorting(d)} />); expect(await seen(), 'Sort items').toBe(sees); render(<CategoriesScreen api={sort.fakeQueue()} sorting={sort.fakeSorting(d)} />); expect(await seen(), 'Categories').toBe(sees);
    render(<AmmoScreen api={sort.fakeQueue()} sorting={sort.fakeSorting(d)} />); expect(await seen(), 'Ammunition').toBe(sees); render(<StockScreen api={stock.fakeQueue()} stock={stock.fakeStock(stock.stockData(o))} />); expect(await seen(), 'Stock').toBe(sees);
    render(<EconomyScreen api={fakeEcoApi({ getSubcategories: async () => ({ groups: [], of: {}, zones: [], ...(elsewhere ? { unsure: [...elsewhere] } : {}) }) })} />); await tick(); press(/^Intermediate/); expect(await seen(), 'Economy').toBe(sees);
  }
const without = ['The item facts file could not be read. Until then an item can be in another subcategory here than usual, or in none.'];
  for (const has of [true, false]) {
    const d = sort.sortingData({ sources: { facts: { ok: false, message: 'The item facts file could not be read.' }, list: { ok: true } }, ...(has ? { without } : {}) }); cleanup(); render(<CategoriesScreen api={sort.fakeQueue()} sorting={sort.fakeSorting(d)} />); await tick(); expect(notes().includes(without[0]!)).toBe(has);
    cleanup(); render(<SortScreen api={sort.fakeQueue()} sorting={sort.fakeSorting(d)} />); await tick(); expect(notes().filter((t) => t.startsWith('The item facts file'))).toEqual([`The item facts file could not be read. Until then hardly any tiers can be High.${has ? ' Until then an item can also be in another subcategory here than usual, or in none.' : ''}`]);
  }
});
it('the merge box says how many there then are, and that no amounts change, only as far as Studio can read', async () => {
  const g = (id: string, name: string) => ({ ...sort.sortingData().groups[0]!, id, name, tiers: [] }); const check = (async () => ({ preview: {} })) as unknown as NonNullable<Parameters<typeof MergeCard>[0]['check']>;
  const says = async (all: boolean, there: number) => { cleanup(); render(<MergeCard group={g('a', 'Hats')} total={0} all={all} other={[g('b', 'Caps')]} totalOf={() => there} into="b" locked={false} box={{ current: null }} check={check} onInto={() => {}} onMerge={() => {}} />); await screen.findByText(/^No amounts change/); return page(); };
  const sure = await says(true, 4); expect(sure).toContain('Caps then has 4.'); expect(sure).toContain('No amounts change and no server file changes.');
  const some = await says(false, 4); expect(some).toContain('Caps then has 4+ items.'); expect(some).toContain('No amounts change in the files that Studio can read, and no server file changes.');
  expect(await says(false, 0)).toContain('How many Caps then has is not known just now.');
});
