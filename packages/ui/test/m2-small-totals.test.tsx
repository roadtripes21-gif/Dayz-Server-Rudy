// @vitest-environment jsdom
// Small totals and sentences that were not true while a file could not be read (F-698). SYNTHETIC data, in the shape the service sends.
import { afterEach, beforeEach, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import './wait';
import { EconomyScreen } from '../src/economy/EconomyScreen';
import { HistoryScreen } from '../src/history/HistoryScreen';
import type { ItemsData, LootData, LootFile, NewFamily } from '../src/loot/api';
import { FilesScreen } from '../src/loot/FilesScreen';
import { ItemsScreen } from '../src/loot/ItemsScreen';
import { PricesScreen } from '../src/prices/PricesScreen';
import { fakeEcoApi } from './eco-fixtures';
import { fakeApi, history } from './fixtures';
import { demoPrices, fakePrices } from './m2-prices-fixtures';
import { fakeQueue, sortingProposal } from './m2-sorting-fixtures';
import { fakeProposalApi } from './proposal-fixtures';

beforeEach(() => localStorage.clear()); afterEach(cleanup);
const text = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim(); const page = () => text(document.body); const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const tiles = () => [...screen.getByTestId('tiles').children].map(text); const never = async () => { throw new Error('not asked here'); }; const BAD = 'It cannot be read: a tag is not closed.';

// ---- (a), (b): Loot files
const file = (mod: string | null, status: LootFile['status'], o: Partial<LootFile> = {}): LootFile => ({ path: mod === null ? 'mpmissions/demo.island/db/types.xml' : `mods/${mod}/types.xml`, mod, status, items: 1, place: mod === null ? null : { folder: `mod_loot/${mod}`, file: 'types.xml' }, maybe: [], inPlace: mod === null, line: null, guess: false, why: null, strange: [], twice: [], inMap: [], clashes: [], stopped: false, ...o });
const openFiles = async (files: LootFile[], queue = fakeQueue()) => { cleanup(); const data: LootData = { core: { path: 'cfgeconomycore.xml', problem: null }, lines: [], own: { path: 'mpmissions/demo.island/mod_loot/Added_by_Studio/added_types.xml', there: false }, files }; render(<FilesScreen api={queue} loot={{ files: async () => data, items: never }} />); await screen.findByTestId('tiles'); await tick(); };
const row = (name: string) => within(screen.getAllByTestId('file').find((r) => within(r).queryByRole('button', { name }))!).getAllByRole('cell').slice(2).map(text); const bad = file('Bad', 'look', { items: 0, why: BAD });

it('F-698 a: a mod\'s loot file that cannot be read has items too, only nobody knows how many', async () => {
  await openFiles([file(null, 'base', { items: 9 }), file('Good', 'ready'), file('Fine', 'ready')]); expect(tiles().slice(2, 4)).toEqual(['Not read22 items in them', 'Look at first0nothing']);
  await openFiles([file(null, 'base', { items: 9 }), file('Good', 'ready'), bad]); expect(tiles().slice(2, 4)).toEqual(['Not read21+ items in them', 'Look at first1see the last column']); expect(row('Bad').at(-1)).toBe('Studio cannot read it');
  await openFiles([file(null, 'base', { items: 9 }), bad]); expect(tiles()[2]).toBe('Not read1how many items is not known just now');
});
it('F-698 a: one that also waits in Proposals still says what there is to look at', async () => {
  const waits = [bad, file('Good', 'ready')].map((f, i) => sortingProposal(`P-000${i + 7}`, { kind: 'loot-load', files: [f.path] })); await openFiles([file(null, 'base', { items: 9 }), file('Good', 'ready'), bad], fakeQueue({ waiting: waits }));
  expect(row('Bad').at(-1)).toBe('Studio cannot read it In Proposals'); expect(row('Good').at(-1)).toBe('In Proposals');
});
it("F-698 b: the map's own loot file that cannot be read is something to look at first, and its row says so", async () => {
  await openFiles([file(null, 'base', { items: 0, why: BAD }), file('Good', 'ready')]); expect(tiles()[3]).toBe('Look at first1see the last column'); expect(row('The map itself')).toEqual(['', 'db/types.xml', 'Studio cannot read it always read']); fireEvent.click(screen.getByRole('button', { name: 'The map itself' })); expect(text(screen.getByRole('complementary', { name: 'Why?' }))).toContain(BAD);
  await openFiles([file(null, 'base', { items: 9 }), file('Good', 'ready')]); expect(row('The map itself').at(-1)).toBe('always read'); expect(tiles()[3]).toBe('Look at first0nothing');
  await openFiles([file(null, 'base', { items: 9 }), file('Read', 'loaded', { items: 0, why: BAD })]); expect(tiles()[3]).toBe('Look at first1see the last column'); expect(row('Read').at(-1)).toContain('Studio cannot read it'); // a mod's file that the game reads
});

// ---- (f): Items without an entry
const fam = (name: string, o: Partial<NewFamily> = {}): NewFamily => ({ name, names: [name], like: null, sure: 'unknown', category: null, tiers: null, ...o });
const openItems = async (o: Partial<ItemsData>) => {
  cleanup(); const from = [{ from: '111', game: false, mod: 'Demo Mod', items: 2, families: [fam('M_Gun', { like: 'Rifle', sure: 'medium', category: 'weapons', tiers: ['Tier1'] }), fam('M_Hat')] }, { from: 'dta', game: true, mod: null, items: 1, families: [fam('G_Box')] }];
  const data: ItemsData = { facts: { ok: true }, unread: [], problem: null, own: 'mod_loot/Added_by_Studio/added_types.xml', ownRead: false, tiers: ['Tier1'], zones: ['Tier1'], map: [{ name: 'Rifle', category: 'weapons', tiers: ['Tier1'], usages: [], lifetime: 60, nominal: 1, marked: false }], from, ...o }; render(<ItemsScreen api={fakeQueue()} loot={{ items: async () => data, files: never }} />); await screen.findByTestId('tiles'); await tick(); return tiles().slice(0, 4);
};
it('F-698 f: a loot file that cannot be read can hold the entry, so the numbers are the most there can be', async () => {
  expect(await openItems({})).toEqual(['Without an entry3things a player can carry', 'From your mods2in 1 mod', 'From the game1your map leaves them out', 'Like an item of the map1nothing close for 2']); expect(page()).toContain('Nothing is close.'); expect(page()).not.toMatch(/up to|not known/);
  expect(await openItems({ unread: [{ path: 'mods/x/types.xml', message: BAD }] })).toEqual(['Without an entryup to 3things a player can carry', 'From your modsup to 2in 1 mod', 'From the gameup to 1your map leaves them out', 'Like an item of the mapup to 1nothing close for up to 2']);
  expect([...document.querySelectorAll('.filterbar .cnt')].map(text)).toEqual(['up to 3', 'up to 1', 'up to 2']); expect([...document.querySelectorAll('tr.sect .sub')].map(text)).toEqual(expect.arrayContaining(['up to 2 items in 2 families', 'up to 1 item in 1 family'])); expect(page()).toContain('Nothing is close.');
});
it("F-698 f: without the map's own file nobody knows what is close, and without the item facts nobody knows anything", async () => {
  const from = [{ from: '111', game: false, mod: 'Demo Mod', items: 1, families: [fam('M_Hat')] }]; const now = await openItems({ unread: [{ path: 'db/types.xml', message: BAD, own: true }], problem: 'db/types.xml cannot be read.', map: [], from });
  expect(now[3]).toBe('Like an item of the map?not known just now'); expect(page()).not.toMatch(/Nothing is close|Nothing on the map is close|Choose an item it should/); expect(page()).toContain("The map's own loot file could not be read, so what is close to it is not known just now, and no item can be chosen.");
  expect(await openItems({ facts: { ok: false, message: 'The item facts file could not be read.' }, from: [] })).toEqual(['Without an entry?things a player can carry', 'From your mods?not known just now', 'From the game?not known just now', 'Like an item of the map?not known just now']);
});

// ---- (c), (d): Trader prices
const openPrices = async (list: { ok: boolean; message?: string; unread?: true }, level: number | null) => { cleanup(); const d = demoPrices(); d.level = level; d.both = 0; d.sources = { ...d.sources, list }; for (const c of d.categories) for (const r of c.rows) r.theirs = null; render(<PricesScreen api={fakeProposalApi([])} list={{ now: async () => ({ kept: null, fetching: false, last: null }), fetchNewest: async () => ({}) } as never} prices={fakePrices(d)} />); await screen.findByTestId('tiles'); return d; };
it('F-698 c: with the list there and no item on both, nothing says that there is no list', async () => {
  const d = await openPrices({ ok: true }, null); expect(tiles()[1]).toBe(`On both lists0${d.items} only on yours`); expect(tiles()[2]).toBe("brazzblood's level–no item is on both lists"); await openPrices({ ok: false, message: 'x' }, null); expect(tiles()[1]).toBe("On both lists–without brazzblood's list"); expect(tiles()[2]).toBe("brazzblood's level–of yours");
});
it('F-698 d: "Why?" says that an item is not on their list only when the list could be read', async () => {
  for (const [list, says] of [[{ ok: true }, 'not on their list'], [{ ok: false, message: 'x', unread: true as const }, 'not known just now'], [{ ok: false, message: 'x' }, 'there is no list yet']] as const) {
    const d = await openPrices(list, null); const c = d.categories.find((x) => x.rows.length)!; if (!screen.queryByRole('button', { name: c.rows[0]!.name })) fireEvent.click(within(screen.getByTestId(`cat-${c.name}`)).getAllByRole('button')[0]!); await tick(); fireEvent.click(screen.getByRole('button', { name: c.rows[0]!.name })); await tick();
    expect(text(screen.getByTestId('why'))).toContain(`brazzblood's price${says}`);
  }
});

// ---- (e): History
it('F-698 e: "Nothing to restore yet" is only said when the history could be read', async () => {
  const card = () => text(screen.getByRole('complementary', { name: 'Restore' })); render(<HistoryScreen api={fakeApi({ getHistory: async () => { throw new Error('Git gave no answer.'); } })} />); expect(card()).toBe('Restore'); await tick(); expect(card()).toBe('RestoreWhat you can go back to is not known just now.'); expect(page()).toContain('Git gave no answer.');
  cleanup(); render(<HistoryScreen api={fakeApi({ getHistory: async () => ({ ...history(), batches: [], rollbacks: [], entries: [] }) })} />); await tick(); expect(card()).toBe('RestoreNothing to restore yet.'); expect(page()).toContain('No changes have been applied yet.');
  cleanup(); render(<HistoryScreen api={fakeApi({ getHistory: async () => ({ ...history(), batches: [], rollbacks: [], entries: [], unavailable: 'Its own record of B-0001 is damaged.' }) })} />); await tick(); expect(card()).toBe('RestoreWhat you can go back to is not known just now.'); expect(page()).toContain('What was saved before is not known just now.'); expect(page()).not.toContain('No changes have been applied yet.');
});
it('Economy says once that nothing was changed', async () => {
  render(<EconomyScreen api={fakeEcoApi({ getSubcategories: async () => { throw new Error('A record cannot be read. Nothing was changed.'); } })} />); await tick(); fireEvent.click(screen.getByRole('button', { name: /^Intermediate/ })); await tick(); expect(page()).toContain('Your subcategories could not be read: A record cannot be read. Nothing was changed. Categories');
});
