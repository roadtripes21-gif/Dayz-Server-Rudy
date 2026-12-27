// @vitest-environment jsdom
// Goal 4 of milestone 2, the screen "Suggestions: loot on the map": the owner chooses mod by mod, sees what each item would get and why, and sends what he ticked. Made-up data.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import './wait';
import { StockScreen } from '../src/stock/StockScreen';
import { SCREENS } from '../src/screens';
import type { StockApi, StockData, StockFamily } from '../src/stock/api';
import type { Proposal } from '../src/api';
import { getLeaveGuard } from '../src/shell/leaveGuard';
import { STOCK_MEMORY_KEY } from '../src/stock/memory';
import { CARS, family, fakeQueue, fakeStock, GEAR, GUNS, item, match, stockData, stockProposal, vanilla, type FakeStock } from './m2-stock-fixtures';

beforeEach(() => localStorage.clear()); afterEach(cleanup);
const text = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
async function open(o: { data?: Partial<StockData>; on?: string[]; waiting?: Proposal[]; stock?: FakeStock; queue?: ReturnType<typeof fakeQueue> } = {}) {
  const stock = o.stock ?? fakeStock(stockData(o.data)); const queue = o.queue ?? fakeQueue({ waiting: o.waiting }); render(<StockScreen api={queue} stock={stock} />); await screen.findByTestId('tiles'); for (const mod of o.on ?? []) use(mod, 'engine'); return { stock, queue };
}
const use = (mod: string, value: 'engine' | 'keep') => fireEvent.change(screen.getByLabelText(`Numbers for ${mod}`), { target: { value } });
const row = (name: string) => screen.getByRole('button', { name }).closest('tr')!; const cells = (name: string) => within(row(name)).getAllByRole('cell').map(text);
const tick = (name: string) => screen.getByLabelText(`Tick ${name}`) as HTMLInputElement; const box = (name: string) => screen.getByLabelText(`Amount for each ${name}`) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(box(name), { target: { value } }); const line = () => text(screen.getByTestId('ticked-line')); const tiles = () => [...screen.getByTestId('tiles').children].map(text); const panel = () => text(screen.getByLabelText('Why?'));
const send = () => screen.getByRole('button', { name: 'Send to Proposals' }) as HTMLButtonElement;

describe('choosing mod by mod', () => {
  it('suggests nothing before he chooses: every mod keeps its values, and one with nothing on the map stays at 0', async () => {
    await open(); expect(['Demo Guns', 'Demo Gear', 'Demo Cars'].map((m) => { const s = screen.getByLabelText(`Numbers for ${m}`) as HTMLSelectElement; return [...s.options].map((x) => x.textContent + (x.selected ? '*' : '')); })).toEqual([['Current values*', 'Engine'], ['Off, stays at 0*', 'Engine'], ['Off, stays at 0*', 'Engine']]);
    expect(screen.queryByRole('table')).toBeNull(); expect(document.body.textContent).toContain('Choose "Engine" for a mod on the left, and Studio suggests an amount for each of its items. Until then they keep the amounts they have now.'); expect(send().disabled).toBe(true); expect(tiles()).toEqual(['Weapons on the map6,379no change. 4,910 of it is vanilla', 'Clothes on the map10,000no change', 'Containers on the map986no change', 'Tools on the map8,261no change. 6,567 of it is vanilla', 'Ticked0 families0 items']);
  });
  it('says plainly what these numbers are, and that they are not what traders hold', async () => { await open(); expect(document.body.textContent).toContain('How many of each item the game keeps on the map for you to find. This is not what traders hold.'); });
  it('through the engine each family shows what it has, what it is matched to and what is suggested, surest first', async () => {
    await open({ on: ['Demo Guns'] }); expect(screen.getAllByTestId('family').map((r) => text(within(r).getAllByRole('button')[0]!))).toEqual(['DG_Shotgun', 'DG_Carbine', 'DG_Rail', 'DG_Odd']);
    expect(cells('DG_Carbine')).toEqual(['', 'DG_Carbine', '1', 'GameRiflestock 8', '', '2', '', 'Medium']); expect(box('DG_Carbine').value).toBe('2'); expect(cells('DG_Shotgun').slice(4)).toEqual(['7.5 rounded up', '8', '', 'High']); expect(box('DG_Shotgun').value).toBe('8');
    expect(cells('DG_Rail')).toEqual(['', 'DG_Rail3 colours', '1', 'GameRailstock 20, middle of 3', '5 shared by 3', '2', '6', 'Low']); expect(cells('DG_Odd')).toEqual(['', 'DG_Odd', '1', 'nothing closekeeps the 1 it has', '', '1', '', 'Unknown']);
    expect(text(screen.getByTestId('mod-Demo Guns')).startsWith('Demo Guns 4 familiesGive them')).toBe(true);
  });
  it('the names of the columns stand directly above the rows of each mod, under the line with its percentage, and nowhere else', async () => {
    await open({ on: ['Demo Guns', 'Demo Gear'] }); fireEvent.click(screen.getByRole('button', { name: 'Tick some' })); await screen.findByTestId('vanilla'); expect(document.querySelector('thead')).toBeNull();
    const names = ['Tick', 'Itemand its colours', 'Nowof each', 'Based onclosest vanilla item', 'New amountof each', 'Minimumof each', 'Togetherall colours', 'How sureStudio is'];
    for (const [id, first] of [['vanilla', /^Vanilla 3 families/], ['mod-Demo Gear', /^Demo Gear 3 familiesGive them/], ['mod-Demo Guns', /^Demo Guns 4 familiesGive them/]] as const) {
      const rows = within(screen.getByTestId(id)).getAllByRole('row'); expect(text(rows[0]!)).toMatch(first); expect(within(rows[1]!).getAllByRole('columnheader').map(text)).toEqual(names); expect(rows[2]!.getAttribute('data-testid')).toBe('family'); expect(within(rows[2]!).getAllByRole('cell')).toHaveLength(names.length); expect(within(screen.getByTestId(id)).getAllByRole('columnheader')).toHaveLength(names.length);
    }
    fireEvent.change(screen.getByLabelText('Search vanilla items'), { target: { value: 'no such thing' } }); expect(within(screen.getByTestId('vanilla')).queryAllByRole('columnheader')).toEqual([]); // no names above nothing
  });
  it('"Together" is only there for more than one colour: for one item it would say the new amount again', async () => { await open({ on: ['Demo Guns'] }); expect(cells('DG_Rail').slice(5, 7)).toEqual(['2', '6']); expect(cells('DG_Carbine').slice(5, 7)).toEqual(['2', '']); type('DG_Carbine', '9'); expect(cells('DG_Carbine')[6]).toBe(''); type('DG_Rail', '9'); expect(cells('DG_Rail')[6]).toBe('27'); });
  it('says what the minimum does and how it is chosen', async () => { await open({ on: ['Demo Guns'] }); expect(panel()).toContain('What the minimum doesWhen fewer than this are left, the game puts new ones on the map. From 0 it is 60% of the new amount, rounded up: 20 gives 12. Otherwise it keeps its share of the amount.'); });
  it('High and Medium are ticked beforehand, Low and Unknown are not', async () => { await open({ on: ['Demo Guns'] }); expect(['DG_Shotgun', 'DG_Carbine', 'DG_Rail', 'DG_Odd'].map((n) => tick(n).checked)).toEqual([true, true, false, false]); expect(tick('DG_Rail').disabled).toBe(false); expect(tick('DG_Odd').disabled).toBe(true); expect(line()).toBe("2 families ticked, 2 items. What you approve becomes each item's 100% in Economy."); });
  it('a mod at 0 is switched on by him and goes back to nothing when he switches it off', async () => {
    await open({ on: ['Demo Gear'] }); expect(document.body.textContent).toContain('18 items, switched on by you'); expect(tick('DV_Hat').checked).toBe(true); expect(cells('DV_Patch')[3]).toBe('nothing closestays at 0'); expect(tiles()[1]).toBe('Clothes on the map10,000 → 10,03636 more'); use('Demo Gear', 'keep'); expect(screen.queryByRole('table')).toBeNull(); expect(tiles()[1]).toBe('Clothes on the map10,000no change');
  });
  it('remembers his choices for each mod in this browser, and passes over anything stored that makes no sense', async () => {
    await open({ on: ['Demo Guns'] }); fireEvent.change(screen.getByLabelText(/Percentage .* for Demo Guns/), { target: { value: '50' } }); fireEvent.click(screen.getByRole('switch')); cleanup(); await open(); expect(box('DG_Carbine').value).toBe('4'); expect((screen.getByRole('switch') as HTMLInputElement).checked).toBe(false); cleanup();
    for (const bad of ['{', '[]', '"x"', JSON.stringify({ engine: 'x', percents: { 'Demo Guns': 1e9 }, shares: [1] })]) { localStorage.setItem(STOCK_MEMORY_KEY, bad); await open(); expect(screen.queryByRole('table')).toBeNull(); use('Demo Guns', 'engine'); expect(box('DG_Carbine').value).toBe('2'); cleanup(); }
  });
});

describe('percentages and colours', () => {
  it('a mod that would make a category grow by more than half starts at 25%, with the reason; the others at 100%', async () => {
    await open({ on: ['Demo Guns', 'Demo Gear'] }); expect((screen.getByLabelText(/Percentage .* for Demo Guns/) as HTMLInputElement).value).toBe('25'); expect((screen.getByLabelText(/Percentage .* for Demo Gear/) as HTMLInputElement).value).toBe('100');
    fireEvent.click(screen.getByRole('button', { name: 'DG_Carbine' })); expect(panel()).toContain('Weapons: why Demo Guns is at 25%At 100%, with the colours sharing, everything in it that is like a vanilla item would add 3,226 to the 4,910 the map has by itself. That is 66% more, and Studio warns you when a category grows by more than half.');
    fireEvent.click(screen.getByRole('button', { name: 'DV_Hat' })); expect(panel()).not.toContain('why Demo');
  });
  it('his own percentage counts at once; one that cannot be is said, and the last good one stays', async () => {
    await open({ on: ['Demo Guns'] }); const pct = screen.getByLabelText(/Percentage .* for Demo Guns/) as HTMLInputElement; pct.focus(); fireEvent.change(pct, { target: { value: '100' } }); expect(box('DG_Carbine').value).toBe('8'); expect(document.activeElement).toBe(pct);
    for (const bad of ['', '0', '301', '12.5', '-4', 'x']) { fireEvent.change(pct, { target: { value: bad } }); expect(document.body.textContent).toContain('A whole number from 1 to 300'); expect(box('DG_Carbine').value).toBe('8'); } fireEvent.blur(pct); expect(pct.value).toBe('100'); expect(document.body.textContent).not.toContain('A whole number from 1 to 300');
  });
  it('16 vest colours get 1 each when they share one stock, and 15 each when they do not: for all, or for one family', async () => {
    await open({ on: ['Demo Gear', 'Demo Guns'] }); fireEvent.click(screen.getByRole('button', { name: 'DV_Vest' })); expect(box('DV_Vest').value).toBe('1'); expect(cells('DV_Vest').slice(3)).toEqual(['GameVeststock 15, the higher of 2', '15 shared by 16', '1', '16', 'Medium']);
    expect(panel()).toContain('Amount taken fromGameVestIts stock15Colours1615 shared by 160.94, rounded up to 1 each'); expect(panel()).toContain('The closest that have a stock are GamePlate (3) and GameVest (15). None is really close, so Studio takes the higher of the two amounts.');
    const full = screen.getByRole('button', { name: /Full stock each/ }); expect(text(full)).toBe('Full stock each240 on the map15 of each colour'); fireEvent.click(full); expect(box('DV_Vest').value).toBe('15'); expect(box('DG_Rail').value).toBe('2'); // the others still share
    fireEvent.click(screen.getByRole('button', { name: /Share the stock/ })); expect(box('DV_Vest').value).toBe('1'); fireEvent.click(full); fireEvent.click(screen.getByRole('switch')); expect([box('DG_Rail').value, box('DV_Vest').value]).toEqual(['5', '15']);
    fireEvent.click(screen.getByRole('switch')); expect([box('DG_Rail').value, box('DV_Vest').value]).toEqual(['2', '1']); // the switch is for everything, also for what he chose by itself
  });
});

describe('what he does himself', () => {
  it('a typed amount ticks the family, is his own, and is suggested again when he puts it back', async () => {
    await open({ on: ['Demo Guns'] }); type('DG_Odd', '7'); expect(tick('DG_Odd').checked).toBe(true); expect(cells('DG_Odd').slice(5)).toEqual(['7', '', 'yours']); type('DG_Shotgun', '20'); expect(cells('DG_Shotgun')[4]).toBe('Studio says 8'); type('DG_Shotgun', '8'); expect(cells('DG_Shotgun').slice(4)).toEqual(['7.5 rounded up', '8', '', 'High']);
    type('DG_Odd', '1'); expect(tick('DG_Odd').checked).toBe(false);
  });
  it('an amount that cannot be stops the send and says which', async () => { await open({ on: ['Demo Guns'] }); for (const bad of ['1000', '', '2.5', '-1', 'ten']) { type('DG_Odd', bad); expect(line()).toBe('DG_Odd needs a whole number from 0 to 999.'); expect(send().disabled).toBe(true); } type('DG_Odd', '999'); expect(send().disabled).toBe(false); });
  it('what it says of one that nothing is close to stays true after he typed an amount, and one Studio cannot edit takes none', async () => {
    const shut = family('DG_Shut', { items: [item('DG_Shut', 1, 1, { locked: 'duplicate-name', stock: null, first: null })], match: null }); await open({ on: ['Demo Guns'], data: { families: [...stockData().families, shut] } }); fireEvent.click(screen.getByRole('button', { name: 'DG_Odd' })); expect(panel()).toContain('No vanilla item is close enough to go by, so it stays as it is. You can type an amount yourself.');
    type('DG_Odd', '7'); expect(cells('DG_Odd')[3]).toBe('nothing close'); expect(panel()).toContain('No vanilla item is close enough to go by. The amount is the one you typed.'); expect(panel()).not.toContain('stays as it is');
    type('DG_Odd', ''); expect(cells('DG_Odd')[3]).toBe('nothing closekeeps the 1 it has'); expect(panel()).toContain('so it stays as it is'); type('DG_Odd', '7'); // no amount, nothing changes
    fireEvent.click(screen.getByRole('button', { name: 'DG_Shut' })); expect(box('DG_Shut').disabled).toBe(true); expect(panel()).toContain('Studio cannot edit this in its file, so it stays as it is.'); expect(panel()).not.toContain('You can type'); fireEvent.click(screen.getByRole('button', { name: 'DG_Shotgun' })); expect(panel()).toContain('Next closest: GamePump (35), GameDouble (20).'); fireEvent.click(screen.getByRole('button', { name: 'DG_Carbine' })); expect(panel()).not.toContain('Next closest'); /* there is no other */ expect(panel()).toContain("What the game readsThe game only uses the loot file of a mod when the server's cfgeconomycore.xml names it. This page does not look at that yet.");
    fireEvent.click(send()); await waitFor(() => expect(cells('DG_Odd').slice(3)).toEqual(['nothing close', '', '7', '', 'In Proposals'])); expect(box('DG_Odd').value).toBe('7');
  });
  it('Untick all clears every tick, also those Studio gave', async () => { await open({ on: ['Demo Guns'] }); type('DG_Odd', '5'); fireEvent.click(screen.getByRole('button', { name: 'Untick all' })); expect(screen.getAllByRole('checkbox').every((c) => !(c as HTMLInputElement).checked)).toBe(true); expect(send().disabled).toBe(true); expect([box('DG_Odd').value, getLeaveGuard()!.dirty()]).toEqual(['5', true]); /* what he typed is still there */ fireEvent.click(tick('DG_Carbine')); expect(line()).toContain('1 family ticked, 1 item.'); });
  it('the card on what the game reads leads to the screen that looks at it', async () => { await open({ on: ['Demo Guns'] }); const card = screen.getByText('What the game reads').closest('.card')!; expect(text(card)).toBe("What the game readsThe game only uses the loot file of a mod when the server's cfgeconomycore.xml names it. This page does not look at that yet. Open Loot files"); expect(SCREENS.some((s) => s.href === within(card as HTMLElement).getByRole('link', { name: 'Open Loot files' }).getAttribute('href') && s.button?.title === 'Loot files')).toBe(true); });
  it('leaving asks first once he did something here himself, not for what Studio ticked', async () => { await open({ on: ['Demo Guns'] }); expect(getLeaveGuard()!.dirty()).toBe(false); fireEvent.click(tick('DG_Rail')); expect(getLeaveGuard()!.dirty()).toBe(true); fireEvent.click(tick('DG_Rail')); type('DG_Odd', '4'); expect(getLeaveGuard()!.dirty()).toBe(true); });
  it('leaving also asks about what he typed for a mod he put back on its current values: it is there again when he puts that one on', async () => {
    await open({ on: ['Demo Guns'] }); type('DG_Odd', '4'); use('Demo Guns', 'keep'); expect(screen.queryByRole('table')).toBeNull(); expect(getLeaveGuard()!.dirty()).toBe(true); use('Demo Guns', 'engine'); expect(box('DG_Odd').value).toBe('4'); type('DG_Odd', '1'); use('Demo Guns', 'keep'); expect(getLeaveGuard()!.dirty()).toBe(false);
  });
});

describe('totals and warnings', () => {
  it('each category shows its total before and after, with how much of it is vanilla; one that is not among the first four is named in the bar at the bottom', async () => {
    const odd = family('DG_Lamp', { items: [item('DG_Lamp', 0, 0, { category: 'odd' })], match: match('GameLamp', 20) }); await open({ data: { families: [...stockData().families, odd] }, on: ['Demo Guns'] });
    expect(tiles()[0]).toBe('Weapons on the map6,379 → 6,3878 more. 4,910 of it is vanilla'); expect(text(screen.getByTestId('rest'))).toBe('Also on the map: odd 10 → 15 (50% more).'); expect(screen.getByTestId('rest').closest('.ecofoot')).not.toBeNull(); /* it comes and goes: above the table it would push the rows away from under his mouse */ type('DG_Carbine', '700'); expect(tiles()[0]).toBe('Weapons on the map6,379 → 7,08511% more. 4,910 of it is vanilla');
  });
  it('warns when a category grows by more than half', async () => {
    await open({ data: { totals: [{ category: 'weapons', now: 14, own: 10 }] }, on: ['Demo Guns'] }); expect(tiles()[0]).toContain('14 → 22'); expect(panel()).toContain('Weapons: more than half as much againWhat is ticked takes this category from 14 to 22 on the map. That is 57% more.'); expect(panel()).not.toContain('why Demo Guns');
    fireEvent.click(tick('DG_Carbine')); expect(tiles()[0]).toContain('14 → 21'); expect(panel()).not.toContain('more than half as much again'); // exactly half is not more than half
  });
  it('the percentage of the category still counts: 10 at 120% is written as 12', async () => {
    await open({ data: { percents: [{ path: GUNS, category: 'weapons', percent: 120 }] }, on: ['Demo Guns'] }); type('DG_Odd', '10'); expect(cells('DG_Odd').slice(4)).toEqual(['written as 12: weapons is at 120%', '12', '', 'yours']);
    type('DG_Odd', '900'); expect(text(row('DG_Odd'))).toContain('1 item would go above 999, so it stays'); expect(tick('DG_Odd').checked).toBe(false);
  });
});

describe('items that do not move', () => {
  it('"Set by you" cannot be ticked or typed in, one of several is left out, and what was approved or changed outside Studio is not ticked beforehand', async () => {
    const own = { own: 'hand' as const }; await open({ on: ['Demo Guns'], data: { families: [
      family('DG_Mine', { items: [item('DG_Mine', 4, 2, { ...own, stock: { nominal: 3, min: 2 } })] }), family('DG_Some', { differ: 'colours', items: [item('DG_Some_Tan', 4, 2, own), item('DG_Some_Red', 1, 1)], match: match('GameRifle', 40) }), family('DG_Done', { items: [item('DG_Done', 5, 5, { first: { nominal: 1, min: 1 } })] }),
      family('DG_Else', { items: [item('DG_Else', 9, 1, { own: 'outside', stock: { nominal: 1, min: 1 } })] }), family('DG_Shut', { items: [item('DG_Shut', 1, 1, { locked: 'duplicate-name', stock: null, first: null })] }), family('DG_Same', { items: [item('DG_Same', 2, 2)] }), family('DG_Wrong', { differ: 'all', items: [item('DG_W1', 1, 1), item('DG_W2', 1, 1)], match: null }),
    ] } });
    expect([tick('DG_Mine').disabled, box('DG_Mine').disabled, cells('DG_Mine')[7]]).toEqual([true, true, 'Set by you']); expect(cells('DG_Some')).toEqual(['', 'DG_Some2 colours, 1 set by you', '1–4', 'GameRiflestock 40', '10 shared by 2', '2–5', '9', 'Medium']);
    expect([box('DG_Mine').value, cells('DG_Mine').slice(4, 7)]).toEqual(['4', ['Studio says 2', '2', '']]); expect([tick('DG_Done').checked, tick('DG_Done').disabled, cells('DG_Done')[7]]).toEqual([false, false, 'Approved']); expect([tick('DG_Else').checked, tick('DG_Else').disabled]).toEqual([false, false]); expect([tick('DG_Shut').disabled, cells('DG_Shut')[1]]).toEqual([true, 'DG_Shutcannot be edited']); expect(tick('DG_Same').disabled).toBe(true);
    expect([box('DG_Wrong').disabled, cells('DG_Wrong')[3]]).toEqual([true, 'not alikecorrect their tiers on Sorting first']); expect([tick('DG_Some').checked, line()]).toEqual([false, "Tick what you agree with. What you approve becomes each item's 100% in Economy."]); fireEvent.click(tick('DG_Some')); expect(line()).toContain('1 family ticked, 1 item.'); // only the one that is not his
  });
  it('a row he approved shows what he approved, whatever Studio would say now; ticked again it shows the suggestion', async () => {
    const done = family('DG_Done', { items: [item('DG_Done', 20, 20, { first: { nominal: 1, min: 1 } })] }); await open({ on: ['Demo Guns'], data: { families: [done] } }); const shown = () => [box('DG_Done').value, ...cells('DG_Done').slice(4)]; const approved = ['20', 'Studio says 2', '20', '', 'Approved'];
    expect(shown()).toEqual(approved); fireEvent.change(screen.getByLabelText(/Percentage .* for Demo Guns/), { target: { value: '100' } }); expect(shown()).toEqual(['20', 'Studio says 8', '20', '', 'Approved']); fireEvent.click(tick('DG_Done')); expect(shown()).toEqual(['8', '', '8', '', 'Medium']); expect(tiles()[0]).toContain('6,379 → 6,367'); fireEvent.click(tick('DG_Done')); expect(box('DG_Done').value).toBe('20');
    for (const t of ['2', '8', '80']) { type('DG_Done', t); expect([box('DG_Done').value, tick('DG_Done').checked]).toEqual([t, true]); } type('DG_Done', '20'); expect(shown()).toEqual(['20', 'Studio says 8', '20', '', 'Approved']);
    fireEvent.click(tick('DG_Done')); type('DG_Done', '20'); expect([shown()[0], tick('DG_Done').checked]).toEqual(['20', false]); // pasted over the suggestion
  });
  const vest = (nominal: number, o: object = {}) => family('DG_Vest', { differ: 'colours', items: ['Tan', 'Red', 'Green'].map((c) => item(`DG_Vest_${c}`, nominal, Math.ceil(nominal * 0.6), { first: { nominal: 0, min: 0 }, ...o })), match: match('GameVest', 15) }); const full = { mods: stockData().mods.map((m) => ({ ...m, start: { percent: 100, because: null } })) };
  const two = () => ['Share the stock', 'Full stock each'].map((n) => screen.getByRole('button', { name: new RegExp(n) })).map((b) => b.getAttribute('aria-pressed') === 'true'); const press = (n: 'Share the stock' | 'Full stock each') => fireEvent.click(screen.getByRole('button', { name: new RegExp(n) })); const state = () => [box('DG_Vest').value, tick('DG_Vest').checked, ...two()];
  it('beside an amount he approved the box is about what Studio suggests: a click changes that, and never the amount or a tick', async () => {
    await open({ on: ['Demo Guns'], data: { families: [vest(5)], ...full } }); fireEvent.click(screen.getByRole('button', { name: 'DG_Vest' })); const says = () => cells('DG_Vest')[4]; expect([...state(), says()]).toEqual(['5', false, true, false, 'Studio says 5']);
    expect(panel()).toContain('What Studio suggests for its colours'); expect(panel()).toContain('The amount you approved stays until you tick the family with another one. Click one to change only this family. The switch at the top is for everything.');
    press('Full stock each'); expect([...state(), says()]).toEqual(['5', false, false, true, 'Studio says 15']); fireEvent.click(tick('DG_Vest')); expect([...state(), panel().includes('What Studio suggests')]).toEqual(['15', true, false, true, false]); fireEvent.click(tick('DG_Vest'));
    press('Share the stock'); for (const v of ['50', '25', '200', '100']) { fireEvent.change(screen.getByLabelText(/Percentage .* for Demo Guns/), { target: { value: v } }); expect(state()).toEqual(['5', false, true, false]); } expect(getLeaveGuard()!.dirty()).toBe(false); expect(send().disabled).toBe(true);
  });
  it('a tick of his that shows nothing any more is gone with "Untick all"', async () => {
    await open({ on: ['Demo Guns'], data: { families: [vest(5), family('DG_Carbine')], ...full } }); const pct = screen.getByLabelText(/Percentage .* for Demo Guns/); fireEvent.change(pct, { target: { value: '50' } }); fireEvent.click(tick('DG_Vest')); fireEvent.change(pct, { target: { value: '100' } }); expect(tick('DG_Vest').checked).toBe(false); fireEvent.click(screen.getByRole('button', { name: 'Untick all' })); fireEvent.change(pct, { target: { value: '50' } }); expect(tick('DG_Vest').checked).toBe(false);
  });
  it('the same beside an amount he typed; an open family he unticked stays unticked', async () => {
    await open({ on: ['Demo Guns'], data: { families: [vest(0)], ...full } }); fireEvent.click(tick('DG_Vest')); expect(state()).toEqual(['5', false, true, false]); press('Full stock each'); expect(state()).toEqual(['15', false, false, true]);
    type('DG_Vest', '7'); expect([...state(), cells('DG_Vest')[4]]).toEqual(['7', true, false, true, 'Studio says 15']); expect(panel()).toContain('The amount you typed stays. Click one to change only this family.'); press('Share the stock'); expect([...state(), cells('DG_Vest')[4]]).toEqual(['7', true, true, false, 'Studio says 5']);
  });
  it('the two say what the map would really have: with the percentage of the category, and without what does not move', async () => {
    const f = vest(5); f.items[0] = item('DG_Vest_Tan', 9, 5, { own: 'hand', first: { nominal: 0, min: 0 } }); f.items[1] = item('DG_Vest_Red', 2, 2, { locked: 'duplicate-name', stock: null, first: null }); f.items[2]!.nominal = 6; await open({ on: ['Demo Guns'], data: { families: [f], percents: [{ path: GUNS, category: 'weapons', percent: 120 }], ...full } }); fireEvent.click(screen.getByRole('button', { name: 'DG_Vest' }));
    expect(cells('DG_Vest')[6]).toBe('17'); expect(panel()).toContain('Share the stock17 on the map5 of each colour'); expect(panel()).toContain('Full stock each29 on the map15 of each colour'); // 9 + 2 + 15 at 120%
  });
  it('there is nothing to choose for a family that cannot move or that waits', async () => {
    const stuck = [family('DG_A', { differ: 'colours', items: [item('DG_A1', 4, 2, { own: 'hand' }), item('DG_A2', 1, 1, { locked: 'duplicate-name', stock: null, first: null })] }), family('DG_B', { differ: 'colours', items: [item('DG_B1', 1, 1), item('DG_B2', 1, 1)] })]; await open({ on: ['Demo Guns'], data: { families: stuck }, waiting: [stockProposal('P-0001', { kind: 'stock-suggested', file: GUNS, rows: [{ names: ['DG_B1', 'DG_B2'], amount: 3, like: null, typed: true }] })] });
    for (const n of ['DG_A', 'DG_B']) { fireEvent.click(screen.getByRole('button', { name: n })); expect(panel()).toContain(n); expect(screen.queryByRole('button', { name: /Share the stock/ })).toBeNull(); }
  });
  it('does not call an item the closest when the closest has no stock', async () => {
    await open({ on: ['Demo Guns'], data: { families: [family('DG_Carbine', { match: match('GameRifle', 8, { by: 'middle', sure: 'low' }) })] } }); expect(cells('DG_Carbine')[3]).toBe('GameRiflestock 8, not the closest'); expect(panel()).toContain('Amount taken fromGameRifle'); expect(panel()).toContain('The closest vanilla item has no stock. Of the next closest only GameRifle has one.');
  });
  it('an approved amount in a category at 120% says what is written', async () => {
    await open({ on: ['Demo Guns'], data: { percents: [{ path: GUNS, category: 'weapons', percent: 120 }], families: [family('DG_Done', { items: [item('DG_Done', 12, 12, { stock: { nominal: 10, min: 10 }, first: { nominal: 1, min: 1 } })] })] } }); expect([box('DG_Done').value, ...cells('DG_Done').slice(4)]).toEqual(['10', 'Studio says 2written as 12: weapons is at 120%', '12', '', 'Approved']); cleanup();
    // the same for one that has the suggested amount already, and nothing of the kind for one he set himself
    await open({ on: ['Demo Guns'], data: { percents: [{ path: GUNS, category: 'weapons', percent: 120 }], families: [family('DG_Has', { items: [item('DG_Has', 3, 3, { stock: { nominal: 2, min: 2 }, first: { nominal: 2, min: 2 } })] }), family('DG_Mine', { items: [item('DG_Mine', 9, 3, { own: 'hand', stock: { nominal: 2, min: 2 } })] })] } }); expect([box('DG_Has').value, cells('DG_Has')[4], cells('DG_Has')[7]]).toEqual(['2', 'written as 3: weapons is at 120%', 'Medium']); type('DG_Has', 'x'); expect(cells('DG_Has')[4]).toBe('Studio says 2'); expect(cells('DG_Mine')[4]).toBe('Studio says 2');
  });
  it('where subcategories have percentages of their own, the one of the item\'s subcategory counts, and is named', async () => {
    const part = { id: 'r', said: 'Rifles', percent: 150 }; await open({ on: ['Demo Guns'], data: { percents: [{ path: GUNS, category: 'weapons', percent: 120 }], families: [family('DG_New', { items: [item('DG_New', 1, 1, { part })] }), family('DG_Done', { items: [item('DG_Done', 15, 15, { part, stock: { nominal: 10, min: 10 }, first: { nominal: 1, min: 1 } })] })] } });
    type('DG_New', '10'); expect(cells('DG_New').slice(4, 7)).toEqual(['Studio says 2written as 15: weapons, Rifles is at 150%', '15', '']); expect([box('DG_Done').value, cells('DG_Done')[4]]).toEqual(['10', 'Studio says 2written as 15: weapons, Rifles is at 150%']); cleanup();
    // put in Rifles after he approved it at the 120% of where it was: its number stays until "Bring along" in Economy, so 150% is not why it is 12
    await open({ on: ['Demo Guns'], data: { families: [family('DG_Moved', { items: [item('DG_Moved', 12, 12, { part, stock: { nominal: 10, min: 10 }, first: { nominal: 1, min: 1 } })] })] } }); expect(cells('DG_Moved')[4]).toBe('Studio says 2written as 12: not at the 150% of weapons, Rifles');
  });
  it('what waits in Proposals cannot be sent twice, whatever kind of proposal it is in', async () => {
    const hand = stockProposal('P-0001', { kind: 'types', file: GUNS, name: 'DG_Carbine' }, { preview: { fields: [{ path: GUNS, item: 'DG_Carbine', field: 'nominal', before: 1, after: 2 }], bytes: [], notes: [], warnings: [] } as Proposal['preview'] });
    const mine = stockProposal('P-0002', { kind: 'stock-suggested', file: GUNS, rows: [{ names: ['DG_Shotgun'], amount: 8, like: 'GameShotgun', typed: false }] }); await open({ on: ['Demo Guns'], waiting: [hand, mine, stockProposal('P-0003', { kind: 'stock-suggested', file: GUNS, rows: [{ names: ['DG_Rail_Tan'], amount: 8, like: null, typed: true }] }, { status: 'rejected' })] });
    for (const n of ['DG_Carbine', 'DG_Shotgun']) expect([tick(n).disabled, tick(n).checked, box(n).disabled, cells(n)[7]]).toEqual([true, false, true, 'In Proposals']); expect(tick('DG_Rail').disabled).toBe(false); expect(cells('DG_Shotgun').slice(5, 7)).toEqual(['8', '']);
  });
  it('what waits shows the amount that is in the proposal', async () => { await open({ on: ['Demo Guns'], waiting: [stockProposal('P-0002', { kind: 'stock-suggested', file: GUNS, rows: [{ names: ['DG_Shotgun'], amount: 21, like: null, typed: true }] })] }); expect([box('DG_Shotgun').value, ...cells('DG_Shotgun').slice(4)]).toEqual(['21', 'Studio says 8', '21', '', 'In Proposals']); });
});

describe('sending', () => {
  it('makes one proposal for each loot file, with the items that change, their amount, what they are like and whether he typed it', async () => {
    const { queue } = await open({ on: ['Demo Guns', 'Demo Gear'] }); fireEvent.click(tick('DV_Vest')); type('DG_Odd', '7'); fireEvent.click(send()); await screen.findByTestId('sent-banner');
    expect(queue.sent).toEqual([{ kind: 'stock-suggested', file: GUNS, rows: [{ names: ['DG_Carbine'], amount: 2, like: 'GameRifle', typed: false }, { names: ['DG_Shotgun'], amount: 8, like: 'GameShotgun', typed: false }, { names: ['DG_Odd'], amount: 7, like: null, typed: true }] }, { kind: 'stock-suggested', file: GEAR, rows: [{ names: ['DV_Hat'], amount: 20, like: 'GameHat', typed: false }] }]);
    expect(text(screen.getByTestId('sent-banner'))).toContain('2 proposals made.'); await waitFor(() => expect(cells('DG_Odd')[7]).toBe('In Proposals')); expect(tick('DV_Vest').checked).toBe(false); expect(getLeaveGuard()!.dirty()).toBe(true); fireEvent.click(tick('DV_Vest')); expect(getLeaveGuard()!.dirty()).toBe(true);
  });
  it('one that still waits for the same file is taken along in the new one, and then rejected: two for one file could not both be approved', async () => {
    const rows = [{ names: ['DG_Shotgun'], amount: 6, like: 'GameShotgun', typed: true }]; const { queue } = await open({ on: ['Demo Guns'], waiting: [stockProposal('P-0001', { kind: 'stock-suggested', file: GUNS, rows })] }); fireEvent.click(send()); await screen.findByTestId('sent-banner');
    expect(queue.sent[0].rows).toEqual([...rows, { names: ['DG_Carbine'], amount: 2, like: 'GameRifle', typed: false }]); expect(queue.log).toEqual(['made P-0002', 'rejected P-0001']); expect(document.body.textContent).toContain('P-0001 is rejected: the new proposal holds its items too.'); expect(text(screen.getByTestId('sent-banner'))).not.toContain('conflicts');
  });
  it('two that wait for one file, as two windows can make them, go together without an item twice: the newest amount counts', async () => {
    const at = (id: string, names: string[], amount: number) => stockProposal(id, { kind: 'stock-suggested', file: GUNS, rows: [{ names, amount, like: null, typed: true }] }); const { queue } = await open({ on: ['Demo Guns'], waiting: [at('P-0001', ['DG_Shotgun', 'DG_Rail_Tan'], 6), at('P-0002', ['DG_Shotgun'], 7)] }); fireEvent.click(send()); await screen.findByTestId('sent-banner');
    expect(queue.sent[0].rows.map((r: any) => [r.names, r.amount])).toEqual([[['DG_Rail_Tan'], 6], [['DG_Shotgun'], 7], [['DG_Carbine'], 2]]); expect(queue.log).toEqual(['made P-0003', 'rejected P-0001', 'rejected P-0002']);
  });
  it('when the old one was approved, rejected or changed after this screen read it, it stays as it is and nothing is made: he sees what is there now, keeps what he did here, and can send again', async () => {
    for (const [now, says] of [[{ status: 'approved' }, 'P-0001 has been approved in the meantime.'], [{ status: 'rejected' }, 'P-0001 has been rejected in the meantime.'], [{ revision: 'r2' }, 'P-0001 has been changed in the meantime.']] as const) {
      const { queue } = await open({ on: ['Demo Guns'], waiting: [stockProposal('P-0001', { kind: 'stock-suggested', file: GUNS, rows: [{ names: ['DG_Shotgun'], amount: 6, like: null, typed: true }] })] }); type('DG_Odd', '7'); Object.assign(queue.list[0]!, now); fireEvent.click(send()); // in another window
      expect(text(await screen.findByRole('alert'))).toBe(says); await waitFor(() => expect(send().disabled).toBe(false)); expect([queue.log, queue.list.map((p) => p.status)]).toEqual([[], ['status' in now ? now.status : 'pending']]); expect(screen.queryByTestId('sent-banner')).toBeNull(); expect([tick('DG_Carbine').checked, box('DG_Odd').value, tick('DG_Odd').checked]).toEqual([true, '7', true]);
      expect(cells('DG_Shotgun')[7]).toBe('status' in now && now.status === 'rejected' ? 'High' : 'In Proposals'); fireEvent.click(send()); await screen.findByTestId('sent-banner'); expect(screen.queryByRole('alert')).toBeNull(); const names = queue.sent[0].rows.map((r: any) => [r.names[0], r.amount]);
      expect([names, queue.log]).toEqual('revision' in now ? [[['DG_Shotgun', 6], ['DG_Carbine', 2], ['DG_Odd', 7]], ['made P-0002', 'rejected P-0001']] : [now.status === 'rejected' ? [['DG_Carbine', 2], ['DG_Shotgun', 8], ['DG_Odd', 7]] : [['DG_Carbine', 2], ['DG_Odd', 7]], ['made P-0002']]); cleanup(); localStorage.clear();
    }
  });
  it('when a later file of the same send is refused, the bar says what was made and what is still ticked, each in few words', async () => {
    const at = (id: string, file: string, name: string) => stockProposal(id, { kind: 'stock-suggested', file, rows: [{ names: [name], amount: 6, like: null, typed: true }] }); const { queue } = await open({ on: ['Demo Guns', 'Demo Gear'], waiting: [at('P-0001', GUNS, 'DG_Shotgun'), at('P-0002', GEAR, 'DV_Patch')] }); queue.list[1]!.status = 'approved'; fireEvent.click(send()); await screen.findByTestId('sent-banner');
    expect([queue.log, text(screen.getByRole('alert')), line()]).toEqual([['made P-0003', 'rejected P-0001'], 'P-0002 has been approved in the meantime.', '2 families ticked, 17 items.']); expect(tick('DV_Hat').checked).toBe(true); fireEvent.click(send()); await waitFor(() => expect(queue.log.at(-1)).toBe('made P-0004')); expect(queue.sent[1].rows.map((r: any) => r.names.length)).toEqual([16, 1]);
  });
  it('an amount he typed is sent as he typed it, and only for the items it is written to', async () => {
    const mixed = family('DG_Mix', { differ: 'colours', items: [item('DG_Mix_Tan', 1, 1), item('DG_Mix_Red', 4, 2, { own: 'hand' })] }); const { queue } = await open({ data: { families: [family('DG_Carbine', { match: match('GameRifle', 8) }), mixed] }, on: ['Demo Guns'] }); type('DG_Carbine', '5'); type('DG_Mix', '7'); fireEvent.click(send()); await screen.findByTestId('sent-banner');
    expect(queue.sent[0].rows.map((r: any) => [r.names, r.amount, r.typed])).toEqual([[['DG_Carbine'], 5, true], [['DG_Mix_Tan'], 7, true]]);
  });
  it('what it says after a send goes as soon as he goes on, so that the bar keeps its height while he works', async () => {
    const sent = () => screen.queryByTestId('sent-banner') !== null; const again = async () => { fireEvent.click(send()); await screen.findByTestId('sent-banner'); expect(screen.queryByTestId('ticked-line')).toBeNull(); };
    await open({ on: ['Demo Guns'], data: { families: ['A', 'B', 'C', 'D'].map((n) => family(`DG_${n}`, { match: match('GameRifle', 8, { sure: 'low' }) })).concat(stockData().families.filter((f) => f.mod === 'Demo Gear')) } }); fireEvent.click(tick('DG_A')); await again(); fireEvent.click(screen.getByRole('button', { name: 'DG_B' })); expect(sent()).toBe(true); // only looking
    fireEvent.click(tick('DG_B')); expect([sent(), line().startsWith('1 family ticked, 1 item.')]).toEqual([false, true]); await again(); type('DG_C', '5'); expect([sent(), line().startsWith('1 family ticked, 1 item.')]).toEqual([false, true]); await again(); use('Demo Gear', 'engine'); expect([sent(), line().startsWith('2 families ticked')]).toEqual([false, true]);
  });
  it('it goes with every other choice too: a percentage, the switch and the two buttons can tick families by themselves', async () => {
    for (const go of [() => fireEvent.change(screen.getByLabelText("Percentage of the vanilla item's stock for Demo Gear"), { target: { value: '50' } }), () => fireEvent.click(screen.getByRole('switch')), () => fireEvent.click(screen.getByRole('button', { name: /Full stock each/ }))]) {
      await open({ on: ['Demo Guns', 'Demo Gear'] }); fireEvent.click(screen.getByRole('button', { name: 'DV_Vest' })); fireEvent.click(tick('DV_Vest')); expect(tick('DV_Vest').checked).toBe(false); fireEvent.click(send()); await screen.findByTestId('sent-banner'); go(); expect(screen.queryByTestId('sent-banner')).toBeNull(); expect(line()).not.toBe(''); cleanup(); localStorage.clear();
    }
  });
  it('a send that fails half way keeps what was not sent', async () => {
    const queue = fakeQueue({ fail: (n) => (n === 2 ? 'The file changed.' : null) }); await open({ on: ['Demo Guns', 'Demo Gear'], queue }); type('DG_Odd', '7'); type('DV_Patch', '3'); fireEvent.click(send()); expect(text(await screen.findByRole('alert'))).toBe('The file changed.'); await waitFor(() => expect(cells('DG_Odd')[7]).toBe('In Proposals')); expect(tick('DV_Patch').checked).toBe(true); expect(box('DV_Patch').value).toBe('3');
  });
  it('what was sent waits, also when the amounts cannot be read again after it', async () => {
    let asked = 0; const stock = fakeStock(); const get = stock.get; stock.get = async () => { if (++asked > 1) throw new Error('No answer.'); return get(); }; await open({ on: ['Demo Guns'], stock }); fireEvent.click(send()); await screen.findByTestId('sent-banner'); await waitFor(() => expect(cells('DG_Carbine')[7]).toBe('In Proposals')); expect(tick('DG_Carbine').checked).toBe(false);
  });
  it('nothing can be sent while it is not known what waits, and Try again reads both', async () => {
    const queue = fakeQueue(); const list = queue.listProposals; queue.listProposals = async () => { throw new Error('No answer.'); }; const { stock } = await open({ on: ['Demo Guns'], queue }); expect(send().disabled).toBe(true); expect(tick('DG_Carbine').disabled).toBe(true); queue.listProposals = list; fireEvent.click(screen.getByRole('button', { name: 'Try again' })); await waitFor(() => expect(send().disabled).toBe(false)); expect(stock.asked).toEqual(['get', 'get']);
  });
});

describe("the map's own items", () => {
  it('are left alone until he opens them; one he ticks is compared with the others and sent like the rest', async () => {
    const { stock, queue } = await open(); expect(document.body.textContent).toContain('2,083 items, changed only if ticked'); fireEvent.click(screen.getByRole('button', { name: 'Tick some' })); await screen.findByTestId('vanilla'); expect(stock.asked).toEqual(['get', 'own']); expect(cells('GameRifle').slice(2)).toEqual(['8', 'not looked for yet', '', '4', '', '']);
    fireEvent.click(tick('GameRifle')); await waitFor(() => expect(cells('GameRifle')[3]).toBe('GameOtherstock 12')); expect([tick('GameRifle').checked, box('GameRifle').value]).toEqual([true, '12']); expect(tiles()[0]).toContain('6,379 → 6,383');
    fireEvent.click(tick('GameRail')); await waitFor(() => expect(cells('GameRail')[3]).toBe('nothing closekeeps the 20 it has')); expect(tick('GameRail').checked).toBe(false); fireEvent.click(send()); await screen.findByTestId('sent-banner'); expect(queue.sent).toEqual([{ kind: 'stock-suggested', file: 'db/types.xml', rows: [{ names: ['GameRifle'], amount: 12, like: 'GameOther', typed: false }] }]);
  });
  it('hidden again, what he ticked there is still named wherever it counts, until it is sent or unticked', async () => {
    const left = () => text(document.querySelector('.stk-own')); const { queue } = await open({ on: ['Demo Guns'] }); expect(left()).toBe('Vanilla2,083 items, changed only if tickedTick some'); fireEvent.click(screen.getByRole('button', { name: 'Tick some' })); await screen.findByTestId('vanilla'); fireEvent.click(screen.getByRole('button', { name: 'Hide them' })); expect(left()).toBe('Vanilla2,083 items, changed only if tickedTick some');
    fireEvent.click(screen.getByRole('button', { name: 'Tick some' })); fireEvent.click(tick('GameRifle')); await waitFor(() => expect(cells('GameRifle')[3]).toBe('GameOtherstock 12')); expect([left(), line()]).toEqual(['Vanilla2,083 items, 1 family ticked by youHide them', "3 families ticked, 3 items. What you approve becomes each item's 100% in Economy."]);
    fireEvent.click(screen.getByRole('button', { name: 'Hide them' })); expect([left(), line()]).toEqual(['Vanilla2,083 items, 1 family ticked by youShow them', '3 families ticked, 3 items. That includes 1 vanilla family you hid.']);
    fireEvent.click(screen.getByRole('button', { name: 'Show them' })); type('GameRifle', '1000'); fireEvent.click(screen.getByRole('button', { name: 'Hide them' })); expect([line(), send().disabled]).toEqual(['GameRifle needs a whole number from 0 to 999. It is a vanilla one you hid.', true]); fireEvent.click(screen.getByRole('button', { name: 'Show them' })); type('GameRifle', '9'); fireEvent.click(screen.getByRole('button', { name: 'Hide them' }));
    fireEvent.click(send()); await screen.findByTestId('sent-banner'); expect(queue.sent.map((s) => [s.file, s.rows[0].amount])).toEqual([[GUNS, 2], ['db/types.xml', 9]]); expect(left()).toBe('Vanilla2,083 items, changed only if tickedTick some');
  });
  describe('the search', () => {
    const names = () => within(screen.getByTestId('vanilla')).queryAllByTestId('family').map((r) => text(within(r).getAllByRole('button')[0]!)); const head = () => text(screen.getByTestId('vanilla').querySelector('tr')!);
    const search = (value: string) => fireEvent.change(screen.getByLabelText('Search vanilla items'), { target: { value } }); const click = (name: string) => fireEvent.click(screen.getByRole('button', { name })); const found = (name: string) => waitFor(() => expect(cells(name)[3]).toBe('GameOtherstock 12'));
    const bag = { ...vanilla('GameBag', 10), items: [item('GameSack_Red', 10, 5), item('GameSack_Tan', 10, 5)] }; const all = [vanilla('GameAxe', 10), bag, vanilla('GameCap', 10), vanilla('GameDrum', 10), vanilla('GameShotgun', 10)];
    const start = async (o: { drum?: boolean; like?: StockApi['like']; families?: StockFamily[] } = {}) => {
      await open({ waiting: o.drum ? [stockProposal('P-0001', { kind: 'stock-suggested', file: 'db/types.xml', rows: [{ names: ['GameDrum'], amount: 6, like: null, typed: true }] })] : [], stock: fakeStock(stockData(), { own: async () => o.families ?? all, like: o.like ?? (async () => match('GameOther', 12, { sure: 'high' })) }) }); fireEvent.click(screen.getByRole('button', { name: 'Tick some' })); await screen.findByTestId('vanilla');
    };
    it('finds them by name or colour, says how many, and shows all of them again without it', async () => {
      await start(); expect(head()).toBe('Vanilla 5 families'); for (const [t, hits, says] of [[' SHOT ', ['GameShotgun'], '1 family'], ['tan', ['GameBag'], '1 family'], ['bag', ['GameBag'], '1 family'], ['a', all.map((f) => f.name), '5 families'], ['cap', ['GameCap'], '1 family'], ['no such thing', [], 'nothing found']] as const) { search(t); expect([names(), head()]).toEqual([hits, `Vanilla ${says}`]); }
      search(''); expect(names()).toEqual(all.map((f) => f.name));
    });
    it('keeps under them, and counts apart, what he ticked or typed and what waits, but not what he only looked at', async () => {
      await start({ drum: true }); fireEvent.click(tick('GameAxe')); await found('GameAxe'); type('GameCap', '7'); click('GameBag'); await found('GameBag'); search('shot'); expect([names(), head()]).toEqual([['GameShotgun', 'GameAxe', 'GameCap', 'GameDrum'], 'Vanilla 1 familyStill here: 3 you ticked, typed or sent']); expect(line()).toContain('2 families ticked');
      search('no such thing'); expect([names(), head()]).toEqual([['GameAxe', 'GameCap', 'GameDrum'], 'Vanilla nothing foundStill here: 3 you ticked, typed or sent']); type('GameCap', 'x'); fireEvent.click(tick('GameCap')); click('GameAxe'); search('drum'); expect([names(), head()]).toEqual([['GameDrum', 'GameAxe', 'GameCap'], 'Vanilla 1 familyStill here: 2 you ticked, typed or sent']);
    });
    it('no row goes away at a click, or the one under it would come under his mouse: only when he searches for something else', async () => {
      await start(); fireEvent.click(tick('GameAxe')); await found('GameAxe'); type('GameCap', '7'); search('shot'); const now = ['GameShotgun', 'GameAxe', 'GameCap']; expect(names()).toEqual(now);
      fireEvent.click(tick('GameAxe')); type('GameCap', ''); type('GameCap', '10'); expect([tick('GameAxe').checked, tick('GameCap').checked]).toEqual([false, false]); click('GameShotgun'); await found('GameShotgun'); expect(names()).toEqual(now); search('shot '); expect(names()).toEqual(now); search('sho'); expect(names()).toEqual(['GameShotgun']);
    });
    it('one he ticked stays while Studio still looks for its closest item; when there is none, it goes with the next search', async () => {
      let answer = (_: null) => {}; await start({ like: () => new Promise((r) => { answer = r; }) }); fireEvent.click(tick('GameAxe')); expect(cells('GameAxe')[3]).toBe('Looking…'); search('shot'); expect(names()).toEqual(['GameShotgun', 'GameAxe']); answer(null); await waitFor(() => expect(cells('GameAxe')[3]).toBe('nothing closekeeps the 10 it has')); expect(names()).toEqual(['GameShotgun', 'GameAxe']);
      search('drum'); expect([names(), head()]).toEqual([['GameDrum'], 'Vanilla 1 family']); // it cannot be ticked, so there is nothing of his to keep in sight
    });
    it('one that could not be compared is no longer his after the next search; an amount he typed for it is', async () => {
      await start({ like: async () => { throw new Error('No answer.'); } }); fireEvent.click(tick('GameAxe')); await screen.findByRole('alert'); type('GameCap', '7'); fireEvent.click(screen.getByRole('button', { name: 'GameCap' })); await waitFor(() => expect(cells('GameCap')[3]).toBe('not looked for yet')); expect(tick('GameCap').checked).toBe(true); search('shot'); expect(names()).toEqual(['GameShotgun', 'GameCap']);
    });
    it('of many found only the first 40 stand there, and what he works on under them', async () => {
      await start({ families: [vanilla('Other', 10), ...Array.from({ length: 45 }, (_, k) => vanilla(`Game_${String(k).padStart(2, '0')}`, 10))] }); search('other'); type('Other', '7'); search('game'); expect([names().length, names().at(-1), head()]).toEqual([41, 'Other', 'Vanilla 45 familiesShow all 45Still here: 1 you ticked, typed or sent']);
      type('Other', '10'); click('Game_03'); await found('Game_03'); expect(names().at(-1)).toBe('Other'); type('Other', '8'); click('Show all 45'); expect([names().length, head()]).toEqual([46, 'Vanilla 45 familiesShow fewerStill here: 1 you ticked, typed or sent']);
    });
  });
  it('under "Show fewer" too no row goes away at a click, nor one Studio still looks for', async () => {
    const many = Array.from({ length: 45 }, (_, k) => vanilla(`Game_${String(k).padStart(2, '0')}`, 10)); let slow = false; await open({ stock: fakeStock(stockData(), { own: async () => many, like: () => (slow ? new Promise(() => {}) : Promise.resolve(null)) }) }); fireEvent.click(screen.getByRole('button', { name: 'Tick some' })); await screen.findByTestId('vanilla'); const rows = () => within(screen.getByTestId('vanilla')).getAllByTestId('family').length;
    fireEvent.click(screen.getByRole('button', { name: 'Show all 45' })); fireEvent.click(screen.getByRole('button', { name: 'Game_43' })); await waitFor(() => expect(cells('Game_43')[3]).toContain('nothing close')); fireEvent.click(screen.getByRole('button', { name: 'Show fewer' })); expect(rows()).toBe(41); fireEvent.click(screen.getByRole('button', { name: 'Game_01' })); await waitFor(() => expect(cells('Game_01')[3]).toContain('nothing close')); expect(rows()).toBe(41);
    slow = true; fireEvent.click(screen.getByRole('button', { name: 'Show all 45' })); for (const n of ['Game_42', 'Game_44', 'Game_02']) fireEvent.click(tick(n)); fireEvent.click(screen.getByRole('button', { name: 'Show fewer' })); expect(rows()).toBe(42); expect(['Game_42', 'Game_44'].map((n) => tick(n).checked)).toEqual([true, true]);
  });
  it('for a mod "Show fewer" keeps what he typed and the one he is at; the others he only clicked go when he switches another mod', async () => {
    const guns = Array.from({ length: 12 }, (_, k) => family(`DG_${String(k).padStart(2, '0')}`)); await open({ on: ['Demo Guns', 'Demo Gear'], data: { families: [...stockData().families.filter((f) => f.mod !== 'Demo Guns'), ...guns] } }); const rows = () => within(screen.getByTestId('mod-Demo Guns')).getAllByTestId('family').map((r) => text(within(r).getAllByRole('button')[0]!)); const first = guns.slice(0, 8).map((f) => f.name);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 12' })); type('DG_09', '7'); fireEvent.click(screen.getByRole('button', { name: 'DG_11' })); fireEvent.click(screen.getByRole('button', { name: 'Show fewer' })); expect(rows()).toEqual([...first, 'DG_09', 'DG_11']); fireEvent.click(screen.getByRole('button', { name: 'DG_01' })); expect(rows()).toEqual([...first, 'DG_09', 'DG_11']); use('Demo Cars', 'engine'); expect(rows()).toEqual([...first, 'DG_09']);
  });
  it('one that waits in Proposals stays in sight too, and the panel says what it found for one he looked at', async () => {
    const many = Array.from({ length: 45 }, (_, k) => vanilla(`Game_${String(k).padStart(2, '0')}`, 10)); await open({ waiting: [stockProposal('P-0001', { kind: 'stock-suggested', file: 'db/types.xml', rows: [{ names: ['Game_42'], amount: 6, like: null, typed: true }] })], stock: fakeStock(stockData(), { own: async () => many, like: async () => null }) }); fireEvent.click(screen.getByRole('button', { name: 'Tick some' })); await screen.findByTestId('vanilla');
    expect(cells('Game_42')[7]).toBe('In Proposals'); expect(within(screen.getByTestId('vanilla')).getAllByTestId('family')).toHaveLength(41); fireEvent.click(tick('Game_05')); await waitFor(() => expect(cells('Game_05')[3]).toBe('nothing closekeeps the 10 it has')); expect(panel()).toContain('No other vanilla item is close enough to go by, so it stays as it is.');
  });
  it('keep an amount for each colour: they share nothing unless he says so for that family, and the switch for the mods leaves them alone', async () => {
    const hood = { ...vanilla('GameHood', 40), differ: 'colours' as const, items: ['Red', 'Blue', 'Black', 'Grey'].map((c) => item(`GameHood_${c}`, 40, 20, { category: 'clothes' })) }; await open({ stock: fakeStock(stockData(), { own: async () => [hood], like: async () => match('GameShirt', 35) }) }); fireEvent.click(screen.getByRole('button', { name: 'Tick some' })); await screen.findByTestId('vanilla');
    fireEvent.click(tick('GameHood')); await waitFor(() => expect(cells('GameHood')[3]).toBe('GameShirtstock 35')); expect([box('GameHood').value, cells('GameHood')[6]]).toEqual(['35', '140']); expect(panel()).toContain('The switch at the top is for the mods: the map has an amount for each colour of its own items.');
    fireEvent.click(screen.getByRole('button', { name: /Share the stock/ })); expect(box('GameHood').value).toBe('9'); fireEvent.click(screen.getByRole('switch')); expect(box('GameHood').value).toBe('9'); fireEvent.click(screen.getByRole('button', { name: /Full stock each/ })); fireEvent.click(screen.getByRole('switch')); expect(box('GameHood').value).toBe('35');
  });
  it('stay in their place when he ticks one, and what is ticked stays in sight when only the first few are shown', async () => {
    const many = Array.from({ length: 45 }, (_, k) => vanilla(`Game_${String(k).padStart(2, '0')}`, 10)); const names = () => within(screen.getByTestId('vanilla')).getAllByTestId('family').map((r) => text(within(r).getAllByRole('button')[0]!)); const first = many.slice(0, 40).map((f) => f.name);
    await open({ stock: fakeStock(stockData(), { own: async () => [...many].reverse(), like: async () => match('GameOther', 12, { sure: 'high' }) }) }); fireEvent.click(screen.getByRole('button', { name: 'Tick some' })); await screen.findByTestId('vanilla'); expect(names()).toEqual(first); expect(text(screen.getByTestId('vanilla')).startsWith('Vanilla 45 familiesShow all 45')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 45' })); fireEvent.click(screen.getByRole('button', { name: 'Game_20' })); expect(cells('Game_20')[3]).toBe('Looking…'); expect(tick('Game_20').checked).toBe(false); fireEvent.click(tick('Game_43')); expect(tick('Game_43').checked).toBe(true); await waitFor(() => expect(cells('Game_43')[3]).toBe('GameOtherstock 12')); expect(names()).toEqual(many.map((f) => f.name));
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer' })); expect(names()).toEqual([...first, 'Game_43']); type('Game_01', '7'); fireEvent.click(tick('Game_43')); type('Game_01', '10'); expect(names()).toEqual([...first, 'Game_43']); /* not at a click: it goes with the next "Show fewer" */ type('Game_01', '7'); fireEvent.click(screen.getByRole('button', { name: 'Show all 45' })); type('Game_44', '7'); fireEvent.click(tick('Game_44')); fireEvent.click(screen.getByRole('button', { name: 'Show fewer' })); expect(names()).toEqual([...first, 'Game_44']); expect(screen.queryByLabelText(/Percentage .* for Vanilla/)).toBeNull(); fireEvent.click(screen.getByRole('button', { name: 'Hide them' })); expect(screen.queryByTestId('vanilla')).toBeNull(); expect(line()).toContain('1 family ticked');
  });
});

describe('what he should know first', () => {
  it('a loot file that could not be read, a doubtful one, and a source that is missing', async () => {
    await open({ data: { unread: [{ path: CARS, message: 'It is not well formed.' }], doubts: ['db/types.xml is not saved in Git yet.'], sources: { facts: { ok: false, message: 'There is no item facts file yet.' }, list: { ok: true } } } });
    expect(screen.getAllByRole('note').map(text).slice(0, 3)).toEqual([`${CARS} could not be read, so its items are not here: It is not well formed.`, 'db/types.xml is not saved in Git yet.', 'There is no item facts file yet. Studio finds fewer close vanilla items without it.']);
  });
  it('many families show a few at first, and all of them when only one mod is on', async () => {
    const many = Array.from({ length: 30 }, (_, k) => family(`DG_Gun${k}`)); await open({ data: { families: [...many, ...stockData().families.filter((f) => f.mod !== 'Demo Guns')] }, on: ['Demo Guns'] }); expect(within(screen.getByTestId('mod-Demo Guns')).getAllByTestId('family')).toHaveLength(30); use('Demo Gear', 'engine'); expect(within(screen.getByTestId('mod-Demo Guns')).getAllByTestId('family')).toHaveLength(8);
    expect(line()).toContain('32 families ticked'); fireEvent.click(screen.getByRole('button', { name: 'Show all 30' })); expect(within(screen.getByTestId('mod-Demo Guns')).getAllByTestId('family')).toHaveLength(30); type('DG_Gun29', '5'); fireEvent.click(screen.getByRole('button', { name: 'Show fewer' })); expect(within(screen.getByTestId('mod-Demo Guns')).getAllByTestId('family')).toHaveLength(9); /* what he typed stays in sight, */ type('DG_Gun29', '2'); expect(box('DG_Gun29').value).toBe('2'); /* also while he types on, from what Studio said */
  });
});
