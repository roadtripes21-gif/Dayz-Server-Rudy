// @vitest-environment jsdom
// Milestone 2 as a whole (goal 7): what the last review found on the screens. Made-up data.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import './wait';
import { httpApi, type BatchResult, type HistoryData, type Proposal, type TradersMapData } from '../src/api';
import { EconomyScreen } from '../src/economy/EconomyScreen';
import { HistoryScreen } from '../src/history/HistoryScreen';
import { FilesScreen } from '../src/loot/FilesScreen';
import type { LootData, LootFile } from '../src/loot/api';
import { ProposalsScreen } from '../src/proposals/ProposalsScreen';
import { getLeaveGuard, setLeaveGuard } from '../src/shell/leaveGuard';
import { onChangeHere, tellHere } from '../src/shell/otherWindows';
import { Shell } from '../src/shell/Shell';
import { PricesScreen } from '../src/prices/PricesScreen';
import { SortScreen } from '../src/sorting/SortScreen';
import { StockScreen } from '../src/stock/StockScreen';
import { carryOver, lineDelKey, posKey, zoneDelKey, zoneKey } from '../src/traders/carryOver';
import { TradersScreen } from '../src/traders/TradersScreen';
import { FILE, fakeEcoApi, typesData } from './eco-fixtures';
import { fakeApi, history } from './fixtures';
import { demoPrices } from './m2-prices-fixtures';
import { fakeSorting, sortingData } from './m2-sorting-fixtures';
import { family, fakeQueue, fakeStock, item, stockData } from './m2-stock-fixtures';
import { fakeProposalApi } from './proposal-fixtures';
import { fakeTradersApi, market, tradersMap, zoneRow } from './traders-fixtures';

beforeEach(() => { localStorage.clear(); window.location.hash = ''; });
afterEach(() => { cleanup(); setLeaveGuard(null); vi.unstubAllGlobals(); });
const text = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const later = <T,>() => { let answer!: (v: T) => void, refuse!: (e: Error) => void; const promise = new Promise<T>((a, b) => { answer = a; refuse = b; }); return { promise, answer, refuse }; };
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
const file = (o: Partial<LootFile>): LootFile => ({ path: 'mods/Odd/types.xml', mod: 'Odd', status: 'look', items: 10, place: { folder: 'mod_loot/Odd', file: 'types.xml' }, maybe: [], inPlace: false, line: null, guess: false, why: null, strange: [], twice: [], inMap: [], clashes: [], stopped: false, ...o });

describe('approving many proposals takes a while (F-390)', () => {
  async function saving() {
    const kept = later<BatchResult>(); const api = fakeProposalApi(); const real = api.applyBatch; api.applyBatch = async (ids) => { await kept.promise; return real(ids); };
    render(<ProposalsScreen api={api} />); await screen.findByTestId('proposal-P-0001'); for (const id of ['P-0001', 'P-0002']) { const box = within(screen.getByTestId(`proposal-${id}`)).getByRole<HTMLInputElement>('checkbox'); if (!box.checked) fireEvent.click(box); }
    const line = () => text(screen.getByTestId('selected-line')); return { api, kept, line };
  }
  it('says so while it runs, and no longer when it is done', async () => {
    const { kept, line } = await saving(); const ticked = line(); expect(ticked).toMatch(/^\d+ selected\. A backup is taken before anything is written\.$/); const n = Number(ticked.split(' ')[0]); expect(n).toBeGreaterThan(1);
    fireEvent.click(screen.getByRole('button', { name: /^Approve \d+ selected$/ })); expect(line()).toBe(`Saving ${n} proposals, with a backup before and after. Many at once can take a minute or more.`);
    kept.answer({} as BatchResult); await screen.findByTestId('batch-banner'); expect(line()).toMatch(/^0 selected\. A backup/);
  });
  it('no longer says so when it failed', async () => {
    const { kept, line } = await saving(); fireEvent.click(screen.getByRole('button', { name: /^Approve \d+ selected$/ })); expect(line()).toMatch(/^Saving/); kept.refuse(new Error('Git is busy.')); expect(text(await screen.findByRole('alert'))).toContain('Git is busy.'); await waitFor(() => expect(line()).toMatch(/selected\. A backup/));
  });
  it('leaving meanwhile asks first, says what then happens, and does not stop it', async () => {
    const { kept } = await saving(); fireEvent.click(screen.getByRole('button', { name: /^Approve \d+ selected$/ })); expect(getLeaveGuard()!.dirty()).toBe(true); act(() => getLeaveGuard()!.ask('#/history', 'push'));
    const dialog = screen.getByRole('dialog'); expect(text(dialog)).toContain('A save is still running'); expect(text(dialog)).toContain('Leaving does not stop it. History shows the batch as soon as it is saved. If it could not be saved, the proposals are still in Proposals, and it says there why.'); expect(within(dialog).getByRole('button', { name: 'Leave anyway' })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' })); kept.answer({} as BatchResult); await screen.findByTestId('batch-banner'); expect(getLeaveGuard()!.dirty()).toBe(false);
  });
  it('a number he typed and did not save is named too, because leaving loses it', async () => {
    const { kept } = await saving(); const four = within(screen.getByTestId('proposal-P-0004')).getByRole<HTMLInputElement>('checkbox'); if (four.checked) fireEvent.click(four); fireEvent.click(screen.getByTestId('focus-P-0004')); fireEvent.change(within(screen.getByRole('complementary', { name: 'Advisor' })).getByLabelText('Nominal'), { target: { value: '150' } });
    fireEvent.click(screen.getByRole('button', { name: /^Approve \d+ selected$/ })); act(() => getLeaveGuard()!.ask('#/history', 'push')); const dialog = () => screen.getByRole('dialog');
    expect(text(dialog())).toContain('A save is still running'); expect(text(dialog())).toContain('You typed numbers for a proposal and did not save them. Leave and lose them? The proposal stays as saved.'); expect(within(dialog()).getByRole('button', { name: 'Leave and discard the edits' })).toBeTruthy(); expect(within(dialog()).queryByRole('button', { name: 'Leave anyway' })).toBeNull();
    kept.answer({} as BatchResult); await screen.findByTestId('batch-banner'); expect(text(dialog())).toContain('Leave this screen and lose your edits?'); expect(text(dialog())).toContain('You typed numbers for a proposal'); expect(text(dialog())).not.toContain('save is still running');
  });
  it('when the save ends while he is being asked, the question says so and speaks of no edits', async () => {
    const { kept } = await saving(); fireEvent.click(screen.getByRole('button', { name: /^Approve \d+ selected$/ })); act(() => getLeaveGuard()!.ask('#/history', 'push')); kept.answer({} as BatchResult); await screen.findByTestId('batch-banner'); const dialog = screen.getByRole('dialog');
    expect(text(dialog)).toContain('The save has ended'); expect(text(dialog)).toContain('nothing is left to lose'); expect(text(dialog)).not.toMatch(/edits|send/i); expect(within(dialog).getByRole('button', { name: 'Leave' })).toBeTruthy();
  });
});

describe('coming back to Proposals while the save still runs (F-390)', () => {
  /** Approves, leaves for another page and comes back, all while the save runs. */
  async function backAgain() {
    const kept = later<BatchResult>(); const api = fakeProposalApi(); const real = api.applyBatch; api.applyBatch = async (ids) => { await kept.promise; return real(ids); };
    const first = render(<ProposalsScreen api={api} />); await screen.findByTestId('proposal-P-0001'); const button = () => screen.getByRole<HTMLButtonElement>('button', { name: /^Approve \d+ selected$/ }); const n = Number(button().textContent!.match(/\d+/)![0]); fireEvent.click(button()); first.unmount();
    return { api, kept, n, button, come: async () => { render(<ProposalsScreen api={api} />); await screen.findByTestId('proposal-P-0001'); } };
  }
  const saves = (api: { calls: string[] }) => api.calls.filter((c) => c.startsWith('apply')).length;
  it('it says that it runs, does not offer to start another, and then shows how it ended', async () => {
    const { api, kept, n, button, come } = await backAgain(); await come(); expect(text(screen.getByTestId('selected-line'))).toContain(`Saving ${n} proposals, with a backup before and after.`); expect(button().disabled).toBe(true); expect(getLeaveGuard()!.dirty()).toBe(true); for (const box of screen.getAllByRole<HTMLInputElement>('checkbox')) expect(box.disabled).toBe(true);
    kept.answer({} as BatchResult); expect(text(await screen.findByTestId('batch-banner'))).toContain(`Batch B-0004 applied. Backup taken and verified, ${n} proposals applied`); await waitFor(() => expect(screen.queryByTestId('proposal-P-0001')).toBeNull()); expect(getLeaveGuard()!.dirty()).toBe(false); expect(saves(api)).toBe(1);
    await waitFor(() => expect(screen.getAllByRole<HTMLInputElement>('checkbox').some((b) => !b.disabled)).toBe(true)); // and he can go on
  });
  it('a failure is said there, whether he came back before or after it, and only once', async () => {
    const { kept, come } = await backAgain(); await come(); kept.refuse(new Error('Git is busy.')); expect(text(await screen.findByRole('alert'))).toContain('Git is busy.'); cleanup(); await come(); await settle(); expect(screen.queryByRole('alert')).toBeNull(); cleanup();
    const later_ = await backAgain(); later_.kept.refuse(new Error('The disk is full.')); await settle(); await later_.come(); expect(text(await screen.findByRole('alert'))).toContain('The disk is full.'); await waitFor(() => expect(text(screen.getByTestId('selected-line'))).toMatch(/selected\. A backup/)); cleanup(); await later_.come(); await settle(); expect(screen.queryByRole('alert')).toBeNull();
  });
  it('one that went well while he was away is not brought up later: the list and History show it', async () => { const { api, kept } = await backAgain(); kept.answer({} as BatchResult); await settle(); render(<ProposalsScreen api={api} />); await screen.findByTestId('proposal-P-0004'); await settle(); expect(screen.queryByTestId('proposal-P-0001')).toBeNull(); expect(screen.queryByTestId('batch-banner')).toBeNull(); expect(text(screen.getByTestId('selected-line'))).toMatch(/selected\. A backup/); });
});

describe('a save that ends after he went to another screen (F-390)', () => {
  it('Proposals and History then read their lists again, and the number beside Proposals follows', async () => {
    const api = fakeProposalApi(); render(<ProposalsScreen api={api} />); await screen.findByTestId('proposal-P-0001'); api.list.find((p) => p.id === 'P-0001')!.status = 'applied'; act(() => tellHere('/api/batches')); await waitFor(() => expect(screen.queryByTestId('proposal-P-0001')).toBeNull()); cleanup();
    let h = history(); const newest = h.batches.find((b) => b.batch === 'B-0003')!; h = { ...h, batches: h.batches.filter((b) => b !== newest), entries: h.entries.filter((e) => e.batch !== 'B-0003') }; let open = 2;
    render(<HistoryScreen api={fakeApi({ getHistory: async () => h, getOpenProposalCount: async () => open })} />); await screen.findByTestId('batch-B-0002'); expect(screen.queryByTestId('batch-B-0003')).toBeNull(); expect(text(await screen.findByTestId('proposal-badge'))).toBe('2');
    h = history(); open = 1; act(() => tellHere('/api/batches')); await screen.findByTestId('batch-B-0003'); await waitFor(() => expect(text(screen.getByTestId('proposal-badge'))).toBe('1'));
  });
  it('History also looks again whether that save left something to put right', async () => {
    let asked = 0; render(<HistoryScreen api={fakeApi({ getHistory: async () => history(), listFailures: async () => { asked++; return []; } })} />); await screen.findByTestId('batch-B-0003'); const before = asked; act(() => tellHere('/api/batches')); await waitFor(() => expect(asked).toBe(before + 1));
  });
  it('Economy reads the numbers again and keeps what he typed', async () => {
    const at = (nominal: number) => { const d = typesData(); return { ...d, entries: d.entries.map((e) => (e.name === 'Demo_Rifle' ? { ...e, nominal } : e)) }; }; localStorage.setItem('studio.economy.mode.v1', 'advanced'); let now = at(7); const api = fakeEcoApi({ getTypes: async () => now }); render(<EconomyScreen api={api} />); const row = await screen.findByTestId('item-Demo_Rifle'); const box = () => within(screen.getByTestId('item-Demo_Rifle')).getAllByRole<HTMLInputElement>('textbox')[0]!; expect(row).toBeTruthy(); expect(box().value).toBe('7');
    now = at(9); act(() => tellHere('/api/batches')); await waitFor(() => expect(box().value).toBe('9')); fireEvent.change(box(), { target: { value: '30' } }); now = at(11); act(() => tellHere('/api/batches')); await settle(); expect(box().value).toBe('30'); expect(getLeaveGuard()!.dirty()).toBe(true);
  });
  it('an answer of Economy from before the save that arrives last does not bring the old numbers back', async () => {
    const at = (nominal: number) => { const d = typesData(); return { ...d, entries: d.entries.map((e) => (e.name === 'Demo_Rifle' ? { ...e, nominal } : e)) }; }; localStorage.setItem('studio.economy.mode.v1', 'advanced'); const first = later<ReturnType<typeof at>>(); const answers = [first.promise, Promise.resolve(at(9))]; let asked = 0;
    render(<EconomyScreen api={fakeEcoApi({ getTypes: () => { asked++; return answers.shift()!; } })} />); await waitFor(() => expect(asked).toBe(1)); act(() => tellHere('/api/batches')); await screen.findByTestId('item-Demo_Rifle'); const box = () => within(screen.getByTestId('item-Demo_Rifle')).getAllByRole<HTMLInputElement>('textbox')[0]!; expect(box().value).toBe('9'); first.answer(at(7)); await settle(); expect(box().value).toBe('9');
  });
  /** Traders on files that a save can change: `now` is what the service reads next. */
  async function atTraders() {
    const now = { price: 900, map: tradersMap(), next: null as Promise<TradersMapData> | null, fail: false, reads: 0 };
    const api = fakeTradersApi({ getMarket: async () => { now.reads++; if (now.fail) throw new Error('Studio could not be reached.'); const m = market(); return { ...m, items: m.items.map((i) => (i.className === 'demo_fixed' ? { ...i, minPrice: now.price, maxPrice: now.price } : i)) }; }, getTradersMap: async () => { const { next } = now; now.next = null; return next ?? now.map; } });
    render(<TradersScreen api={api} />); fireEvent.click(await screen.findByRole('button', { name: 'Open Demo_Rifles' }));
    const box = () => screen.getByLabelText<HTMLInputElement>('New price for demo_fixed'), foot = () => text(document.querySelector('.trd-foot .selected-line')), sendIt = () => screen.getByRole<HTMLButtonElement>('button', { name: /^Send .*to Proposals$/ }); return { api, now, box, foot, sendIt, saved: () => act(() => tellHere('/api/batches')) };
  }
  it('Traders reads its files again, and keeps what he typed', async () => {
    const { now, box, foot, sendIt, saved } = await atTraders(); expect(box().placeholder).toBe('900'); now.price = 950; saved(); await waitFor(() => expect(box().placeholder).toBe('950'));
    fireEvent.change(box(), { target: { value: '1000' } }); now.price = 970; saved(); await waitFor(() => expect(box().placeholder).toBe('970')); expect(box().value).toBe('1000'); expect(foot()).toBe('1 change ready.'); expect(sendIt().disabled).toBe(false); expect(now.reads).toBe(3);
    fireEvent.click(screen.getByRole('button', { name: 'Undo last' })); expect(box().value).toBe(''); expect(foot()).toBe('No changes yet.');
  });
  const line2 = 'Remove ExpansionTraderDemo.Medic, line 2'; const without = (map: TradersMapData, gone: number): TradersMapData => ({ ...map, entries: map.entries.filter((e) => e.index !== gone).map((e, index) => ({ ...e, index })) });
  it('a placed trader he marked stays the one he marked when its line gets another number, and what he typed for it goes along', async () => {
    const { api, now, foot, sendIt, saved } = await atTraders(); const baker = { ...now.map.entries[1]!, index: 2, name: 'ExpansionTraderDemo.Baker', position: [100, 2, 100] as [number, number, number] }; now.map = { ...now.map, entries: [...now.map.entries, baker] }; saved(); await waitFor(() => expect(now.reads).toBe(2)); await settle();
    fireEvent.click(screen.getByRole('button', { name: 'traders.map lines not in a zone' })); fireEvent.click(await screen.findByRole('button', { name: line2 })); fireEvent.change(screen.getByLabelText('x for line 3, ExpansionTraderDemo.Baker'), { target: { value: '105' } }); expect(foot()).toBe('2 changes ready.');
    now.map = without(now.map, 0); saved(); await screen.findByRole('button', { name: 'Undo remove ExpansionTraderDemo.Medic, line 1' }); expect(screen.getByLabelText<HTMLInputElement>('x for line 2, ExpansionTraderDemo.Baker').value).toBe('105'); expect(foot()).toBe('2 changes ready.'); expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo last' }).disabled).toBe(true);
    fireEvent.click(sendIt()); await waitFor(() => expect(api.sent).toEqual([{ kind: 'trader-position', file: now.map.path, index: 1, position: [105, 2, 100], was: { name: baker.name, position: [100, 2, 100] } }, { kind: 'trader-remove', file: now.map.path, lines: [0], was: [{ name: 'ExpansionTraderDemo.Medic', position: [9000, 2, 9000] }] }]));
  });
  it('when the save took that trader away, his mark goes with it and the page says so; the rest stays', async () => {
    const { api, now, box, foot, sendIt, saved } = await atTraders(); fireEvent.change(box(), { target: { value: '1000' } }); fireEvent.click(screen.getByRole('button', { name: 'traders.map lines not in a zone' })); fireEvent.click(await screen.findByRole('button', { name: line2 })); expect(foot()).toBe('2 changes ready.');
    now.map = without(now.map, 1); saved(); await waitFor(() => expect(foot()).toBe('1 change ready. ExpansionTraderDemo.Medic is not in the files any more as you saw it here, so what you changed about it was taken out.')); saved(); await waitFor(() => expect(now.reads).toBe(3)); await settle(); expect(foot()).toContain('was taken out.'); // also after one more save
    fireEvent.click(sendIt()); await waitFor(() => expect(api.sent.map((r) => r.kind)).toEqual(['market-price'])); await screen.findByTestId('sent-banner'); expect(document.body.textContent).not.toContain('was taken out');
  });
  it('the mark "In Proposals" stands beside the trader it is about, wherever its line is now (F-435)', async () => {
    const ask = (id: string, kind: string, o: object) => ({ id, kind, status: 'stale', summary: '', request: { kind, file: tradersMap().path, ...o }, preview: { fields: [], bytes: [], notes: [], warnings: [] }, revision: 'r1', requiresConfirmation: false, confirmed: false, batch: null, conflictsWith: [], createdAt: '', updatedAt: '' }) as Proposal; const medic = { name: 'ExpansionTraderDemo.Medic', position: [9000, 2, 9000] }; const gone = { name: 'ExpansionTraderDemo.Boats', position: [1, 2, 3] };
    const all = [ask('P-0101', 'trader-remove', { lines: [0, 2], was: [gone, medic] }), ask('P-0102', 'trader-position', { index: 0, position: [1, 2, 3], was: medic }), ask('P-0103', 'trader-position', { index: 0, position: [1, 2, 3] })]; render(<TradersScreen api={fakeTradersApi({ listProposals: async () => all })} />); await screen.findByRole('button', { name: 'Open Demo_Rifles' });
    fireEvent.click(screen.getByRole('button', { name: 'traders.map lines not in a zone' })); expect(text(await screen.findByTestId('pos-1'))).toContain('In Proposals: P-0101, P-0102'); fireEvent.click(screen.getByRole('button', { name: /^Zone settings, / })); expect(text(await screen.findByTestId('pos-0'))).toContain('In Proposals: P-0103'); // of an older Studio, which only noted the number
  });
  it('nothing is sent from the numbers of before while the page reads again', async () => {
    const { api, now, box, foot, sendIt, saved } = await atTraders(); fireEvent.change(box(), { target: { value: '1000' } }); const slow = later<TradersMapData>(); now.next = slow.promise; saved(); await settle(); expect(sendIt().disabled).toBe(true); fireEvent.click(sendIt()); expect(api.sent).toEqual([]); slow.answer(now.map); await waitFor(() => expect(sendIt().disabled).toBe(false)); expect(foot()).toBe('1 change ready.');
  });
  it('the column of suggested prices is asked for again too', async () => {
    let asked = 0; render(<TradersScreen api={fakeTradersApi()} prices={{ get: async () => { asked++; return demoPrices(); } }} />); fireEvent.click(await screen.findByRole('button', { name: 'Open Demo_Rifles' })); await waitFor(() => expect(asked).toBe(1)); act(() => tellHere('/api/batches')); await waitFor(() => expect(asked).toBe(2));
  });
  it('when the files cannot be read again, it says so and sends nothing', async () => {
    const { now, box, sendIt, saved } = await atTraders(); fireEvent.change(box(), { target: { value: '1000' } }); expect(sendIt().disabled).toBe(false); now.fail = true; saved(); expect(text(await screen.findByRole('alert'))).toBe('Studio could not be reached. Files were saved after this page was read, so open it again before you send anything.'); expect(sendIt().disabled).toBe(true); expect(box().value).toBe('1000');
  });
  it('a tick on Loot files stays the tick he set or took off, also when Studio now suggests the other', async () => {
    const at = (a: LootFile['status'], b: LootFile['status']): LootData => ({ core: { path: 'cfgeconomycore.xml', problem: null }, lines: [], own: { path: 'x', there: false }, files: [file({ status: a }), file({ path: 'mods/Two/types.xml', mod: 'Two', status: b, place: { folder: 'mod_loot/Two', file: 'types.xml' } })] }); let now = at('look', 'look'); const queue = fakeQueue();
    render(<FilesScreen api={queue} loot={{ files: async () => now, items: async () => { throw new Error('not asked here'); } }} />); await screen.findByTestId('tiles'); const boxes = () => screen.getAllByRole<HTMLInputElement>('checkbox'); expect(boxes().map((b) => b.checked)).toEqual([false, false]); fireEvent.click(boxes()[0]!); expect(boxes().map((b) => b.checked)).toEqual([true, false]);
    const saved = async (a: LootFile['status'], b: LootFile['status']) => { now = at(a, b); act(() => tellHere('/api/batches')); await settle(); return boxes().map((x) => x.checked); };
    expect(await saved('ready', 'ready')).toEqual([true, true]); expect(await saved('ready', 'look')).toEqual([true, false]); fireEvent.click(screen.getByRole('button', { name: 'Untick all' })); expect(boxes().map((b) => b.checked)).toEqual([false, false]); // also the one Studio had not ticked at that moment
    expect(await saved('look', 'ready')).toEqual([false, false]); expect(await saved('ready', 'ready')).toEqual([false, false]); fireEvent.click(boxes()[1]!); expect(await saved('ready', 'look')).toEqual([false, true]);
  });
  it('Sorting, both loot tabs, stock and prices read theirs again too', async () => {
    const counted = <T,>(value: T) => { const c = { n: 0, get: async () => { c.n++; return value; } }; return c; }; const again = async (c: { n: number }) => { await waitFor(() => expect(c.n).toBe(1)); act(() => tellHere('/api/batches')); await waitFor(() => expect(c.n).toBe(2)); cleanup(); };
    const sort = counted(sortingData()); render(<SortScreen api={fakeQueue()} sorting={{ ...fakeSorting(), get: sort.get }} />); await again(sort);
    const files = counted<LootData>({ core: { path: 'cfgeconomycore.xml', problem: null }, lines: [], own: { path: 'x', there: false }, files: [] }); render(<FilesScreen api={fakeQueue()} loot={{ files: files.get, items: async () => { throw new Error('not asked here'); } }} />); await again(files);
    const stock = counted(stockData()); render(<StockScreen api={fakeQueue()} stock={{ ...fakeStock(), get: stock.get }} />); await again(stock);
    const prices = counted(demoPrices()); render(<PricesScreen api={fakeQueue()} prices={{ get: prices.get }} list={{ now: async () => ({ kept: { ok: true, madeBy: 'Made-up list', date: '2026-12-18', days: 7, fetchedAt: '2026-12-20T09:05:00', items: 9, priced: 9 }, fetching: false, last: null }), fetchNewest: async () => { throw new Error('never pressed'); } }} />); await again(prices);
  });
  it('an older answer that arrives last does not bring the older list back', async () => {
    const first = later<HistoryData>(); const answers = [first.promise, Promise.resolve(history())]; render(<HistoryScreen api={fakeApi({ getHistory: () => answers.shift()! })} />); act(() => tellHere('/api/rollbacks')); await screen.findByTestId('batch-B-0003');
    first.answer({ ...history(), batches: [], entries: [] }); await settle(); expect(screen.getByTestId('batch-B-0003')).toBeTruthy(); cleanup();
    const failing = later<HistoryData>(); const two = [failing.promise, Promise.resolve(history())]; render(<HistoryScreen api={fakeApi({ getHistory: () => two.shift()! })} />); act(() => tellHere('/api/batches')); await screen.findByTestId('batch-B-0003'); failing.refuse(new Error('too late')); await settle(); expect(document.body.textContent).not.toContain('too late');
  });
  it('the real requests tell it, also when the answer was lost; reading or sending a proposal tells nothing', async () => {
    const heard: string[] = []; const stop = onChangeHere(() => heard.push('x')); vi.stubGlobal('fetch', async () => new Response('{"proposals":[]}', { status: 200 })); await httpApi.listProposals(); await httpApi.createProposal({}); await httpApi.rejectProposal('P-0001'); expect(heard).toHaveLength(0);
    await httpApi.applyBatch(['P-0001']); await httpApi.rollback('B-0001', 't'); await httpApi.fix('u', 't'); expect(heard).toHaveLength(3); vi.stubGlobal('fetch', async () => { throw new TypeError('gone'); }); await expect(httpApi.applyBatch(['P-0001'])).rejects.toThrow(); expect(heard).toHaveLength(4); stop(); tellHere('/api/batches'); expect(heard).toHaveLength(4);
  });
  it('an older count that arrives last does not come back beside Proposals either', async () => {
    const first = later<number>(); const answers = [first.promise, Promise.resolve(3)]; render(<Shell api={fakeApi({ getOpenProposalCount: () => answers.shift()! })} title="x"><div /></Shell>); act(() => tellHere('/api/fixes')); await waitFor(() => expect(text(screen.getByTestId('proposal-badge'))).toBe('3')); first.answer(9); await settle(); expect(text(screen.getByTestId('proposal-badge'))).toBe('3');
  });
});

describe('loot files: where a name that the map lacks is put right (F-388)', () => {
  const told = async (strange: LootFile['strange']) => {
    const data: LootData = { core: { path: 'cfgeconomycore.xml', problem: null }, lines: [], own: { path: 'x', there: false }, files: [file({ strange })] }; render(<FilesScreen api={fakeQueue()} loot={{ files: async () => data, items: async () => { throw new Error('not asked here'); } }} />); await screen.findByTestId('tiles'); fireEvent.click(screen.getByRole('button', { name: 'Odd' }));
    const card = [...screen.getByRole('complementary', { name: 'Why?' }).querySelectorAll('div')].filter((d) => /Names your map does not have/.test(text(d))).at(-1)!.parentElement!; const said = text(card).replace(/^.*So this file is not ticked for you\. /, ''); const links = [...card.querySelectorAll('a')].map((a) => [text(a), a.getAttribute('href')]); cleanup(); return { said, links };
  };
  const SORT = ['Put them right in Sort items', '#/sorting'], STOCK = ['Suggestions', '#/suggestions'];
  it('items with a stock: in Sort items', async () => { expect(await told([{ name: 'spares', items: 4, idle: 0 }])).toEqual({ said: 'Put them right in Sort items', links: [SORT] }); });
  it('items without: an amount first, because Studio changes the file only of items that have some', async () => {
    expect(await told([{ name: 'spares', items: 4, idle: 4 }])).toEqual({ said: 'None of these has stock now, and Studio changes the names in the file only of items that have some. Give them an amount in Suggestions first, then sort them.', links: [STOCK] });
    expect(await told([{ name: 'spares', items: 4, idle: 1 }, { name: 'Tier13', items: 2, idle: 0 }])).toEqual({ said: 'Put them right in Sort items. 1 of them has no stock, and Studio changes the names in the file only of items that have some. Give it an amount in Suggestions first, then sort it.', links: [SORT, STOCK] });
    expect((await told([{ name: 'spares', items: 4, idle: 3 }])).said).toContain('3 of them have no stock,');
  });
  it('items Studio cannot change at all are not sent round either', async () => {
    expect(await told([{ name: 'spares', items: 1, idle: 0, stuck: 1 }])).toEqual({ said: 'Studio cannot change it: leave it as it is, or ask Claude, or someone who can help with your saved files, to put it right in the file.', links: [] }); expect((await told([{ name: 'spares', items: 2, idle: 0, stuck: 2 }])).said).toBe('Studio cannot change these: leave them as they are, or ask Claude, or someone who can help with your saved files, to put them right in the file.');
    expect(await told([{ name: 'spares', items: 9, idle: 2, stuck: 1 }])).toEqual({ said: 'Put them right in Sort items. 2 of them have no stock, and Studio changes the names in the file only of items that have some. Give them an amount in Suggestions first, then sort them. Studio cannot change 1 of them: leave it as it is, or ask Claude, or someone who can help with your saved files, to put it right in the file.', links: [SORT, STOCK] });
    expect(await told([{ name: 'spares', items: 9, idle: 0, stuck: 2 }])).toEqual({ said: 'Put them right in Sort items. Studio cannot change 2 of them: leave them as they are, or ask Claude, or someone who can help with your saved files, to put them right in the file.', links: [SORT] });
  });
});

describe('two sentences that a new part made necessary', () => {
  it('Suggestions says under "Why?" that an item has no place on the map, with the way to give it one', async () => {
    const three = [item('DG_Some_A', 0, 0), item('DG_Some_B', 0, 0), item('DG_Some_C', 0, 0)]; const nowhere = (items: number, ...tiers: string[]) => ({ items, tiers });
    render(<StockScreen api={fakeQueue()} stock={fakeStock(stockData({ families: [family('DG_Lost', { nowhere: nowhere(1, 'Unique') }), family('DG_Found'), family('DG_One', { items: three, nowhere: nowhere(1, 'Unique') }), family('DG_Two', { items: three, nowhere: nowhere(2, 'Unique', 'Quest') }), family('DG_All', { items: three, nowhere: nowhere(3, 'Unique') })] }))} />); await screen.findByTestId('tiles'); fireEvent.change(screen.getByLabelText('Numbers for Demo Guns'), { target: { value: 'engine' } });
    const why = (name: string) => { fireEvent.click(screen.getByRole('button', { name })); return screen.getByLabelText('Why?'); }; expect(text(why('DG_Lost'))).toContain('Unique in the file is no place on the map. Give it tiers in Sort items too, or do not expect it on the map.'); expect(text(why('DG_Lost'))).not.toContain('of its'); expect(within(why('DG_Lost')).getByRole('link', { name: 'Sort items' }).getAttribute('href')).toBe('#/sorting');
    expect(text(why('DG_Found'))).not.toContain('no place on the map'); expect(text(why('DG_One'))).toContain('For 1 of its 3 items, Unique in the file is no place on the map. Give it tiers in Sort items too, or do not expect it on the map.');
    expect(text(why('DG_Two'))).toContain('For 2 of its 3 items, Unique, Quest in the file is no place on the map. Give them tiers in Sort items too, or do not expect them on the map.'); expect(text(why('DG_All'))).toContain('Unique in the file is no place on the map. Give them tiers'); expect(text(why('DG_All'))).not.toContain('For 3 of');
  });
  it("Economy does not call Studio's own loot file a mod's file", async () => {
    localStorage.setItem('studio.economy.mode.v1', 'advanced'); const own = 'server-copy/mpmissions/demo.island/mod_loot/Added_by_Studio/added_types.xml'; const other = { ...typesData(), path: own }; const files = [FILE, own, 'server-copy/mods/Added_by_Studio/added_types.xml'];
    render(<EconomyScreen api={fakeEcoApi({ listTypesFiles: async () => files.map((path) => ({ path, kind: 'types', ok: true, issues: [] })), getTypes: async (f) => (f === FILE ? typesData() : { ...other, path: f }) })} />); await screen.findByTestId('item-Demo_Rifle'); expect(screen.queryByTestId('own-file-notice')).toBeNull(); const choose = (value: string) => fireEvent.change(screen.getByLabelText('Types file'), { target: { value } });
    choose(own); expect(text(await screen.findByTestId('own-file-notice'))).toBe("This is Studio's own loot file, with the items you gave an entry on Sorting, Items without an entry. No mod update changes it."); expect(screen.queryByTestId('mod-notice')).toBeNull();
    choose(files[2]!); await screen.findByTestId('mod-notice'); expect(screen.queryByTestId('own-file-notice')).toBeNull();
  });
});

describe('what goes along when Traders reads the files again (F-390, F-432)', () => {
  const MAP = 'x/traders.map'; const at = (name: string, x: number, index: number, o: object = {}) => ({ index, name, position: [x, 0, 0] as [number, number, number], locked: null, ...o }); const map = (...entries: TradersMapData['entries']): TradersMapData[] => [{ path: MAP, ok: true, issues: [], entries }];
  const port = (o: object = {}) => zoneRow({ path: 'z/Port.json', name: 'Port', position: [0, 0, 0], radius: 10, ...o }); const was = { zones: [port()], maps: map(at('C.Boats', 5, 0), at('C.Guns', 200, 1), at('C.Guns', 300, 2)) };
  it('a zone goes by its file: a box he did not touch follows the file, and a zone that is gone takes its change with it', () => {
    const edits = { [zoneKey('z/Port.json')]: ['0', '0', '0', '25'], 'price|a': ['7'], sell: ['60'] };
    expect(carryOver(edits, was, { ...was, zones: [port({ position: [8, 0, 0] })] })).toEqual({ edits: { [zoneKey('z/Port.json')]: ['8', '0', '0', '25'], 'price|a': ['7'], sell: ['60'] }, gone: [] }); expect(carryOver(edits, was, { ...was, zones: [] })).toEqual({ edits: { 'price|a': ['7'], sell: ['60'] }, gone: ['Port'] });
  });
  it('"delete the zone with its traders" is about the traders he saw in it; "keep them" is about the zone alone', () => {
    const more = { ...was, maps: map(...was.maps[0]!.entries, at('C.Cars', 6, 3)) }; const elsewhere = { ...was, maps: map(at('C.Cars', 900, 0), ...was.maps[0]!.entries.map((e) => ({ ...e, index: e.index + 1 }))) }; const del = (how: string) => ({ [zoneDelKey('z/Port.json')]: [how] });
    expect(carryOver(del('remove'), was, more)).toEqual({ edits: {}, gone: ['Port'] }); expect(carryOver(del('remove'), was, elsewhere)).toEqual({ edits: del('remove'), gone: [] }); expect(carryOver(del('keep'), was, more)).toEqual({ edits: del('keep'), gone: [] }); expect(carryOver(del('keep'), was, { ...was, zones: [] })).toEqual({ edits: {}, gone: ['Port'] });
  });
  it('two traders with one name are told apart by their place, and a box that says what the file said is no change', () => {
    const next = { ...was, maps: map(at('C.Guns', 200, 0), at('C.Guns', 300, 1)) }; expect(carryOver({ [lineDelKey(MAP, 2)]: ['remove'], [posKey(MAP, 1)]: ['201', '0', '0'] }, was, next)).toEqual({ edits: { [lineDelKey(MAP, 1)]: ['remove'], [posKey(MAP, 0)]: ['201', '0', '0'] }, gone: [] });
    expect(carryOver({ [posKey(MAP, 0)]: ['5', '0', '0'] }, was, next)).toEqual({ edits: {}, gone: [] }); expect(carryOver({ [posKey(MAP, 0)]: ['6', '0', '0'] }, was, next)).toEqual({ edits: {}, gone: ['C.Boats'] });
  });
  it('of two equal lines the one with the same number is it; when that is gone and there are two, it is not guessed', () => {
    const twins = { ...was, maps: map(at('C.Guns', 200, 0), at('C.Guns', 200, 1), at('C.Guns', 200, 2)) }; const mark = { [lineDelKey(MAP, 2)]: ['remove'] }; expect(carryOver(mark, twins, twins).edits).toEqual(mark); expect(carryOver(mark, twins, { ...was, maps: map(at('C.Guns', 200, 0), at('C.Guns', 200, 1)) })).toEqual({ edits: {}, gone: ['C.Guns'] });
    expect(carryOver(mark, twins, { ...was, maps: map(at('C.Guns', 200, 0, { locked: 'odd' }), at('C.Guns', 200, 1)) }).edits).toEqual({ [lineDelKey(MAP, 1)]: ['remove'] }); expect(carryOver(mark, twins, { ...was, maps: [] })).toEqual({ edits: {}, gone: ['C.Guns'] });
  });
});
