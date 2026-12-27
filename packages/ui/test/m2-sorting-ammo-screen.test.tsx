// @vitest-environment jsdom
// Milestone 2, Sorting, third tab: the owner's table of tiers by ammunition. Saving it changes no server file; until then nothing on it counts. Everything is made up.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, cleanup, waitFor } from '@testing-library/react';
import './wait';
import { aboutRow, ammoName, cameFrom, linesOf, whyDraft } from '../src/sorting/ammo';
import { AmmoScreen } from '../src/sorting/AmmoScreen';
import type { AmmoRow, AmmoTable, SortingData } from '../src/sorting/api';
import { SortScreen } from '../src/sorting/SortScreen';
import { sortingScreens } from '../src/sorting';
import { getLeaveGuard, setLeaveGuard } from '../src/shell/leaveGuard';
import { fakeQueue, fakeSorting, family, sortingData, whyOf } from './m2-sorting-fixtures';

beforeEach(() => { window.location.hash = '#/sorting/ammunition'; });
afterEach(() => { setLeaveGuard(null); cleanup(); });
const text = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim(); const wouldLose = () => getLeaveGuard()!.dirty();
const line = (ammo: string, o: Partial<AmmoRow> = {}): AmmoRow => ({ ammo, name: ammo, mods: [{ mod: 'Demo Guns', guns: 2, rest: 3 }], today: ['Tier1'], own: { guns: 4, rest: 1 }, near: null, draft: { guns: ['Tier1', 'Tier2'], rest: ['Tier2'] }, saved: null, ...o });
const LONG = line('ammo_7x40', { name: '7x40mm' }), SHOT = line('ammo_shot', { name: 'Shot', mods: [{ mod: 'Demo Guns', guns: 1, rest: 0 }, { mod: 'Demo Gear', guns: 0, rest: 1 }], today: null, own: { guns: 0, rest: 0 }, near: '7x40mm', draft: { guns: ['Tier3'], rest: ['Tier3'] } });
const withTable = (o: Partial<AmmoTable> = {}, more: Partial<SortingData> = {}) => sortingData({ ammo: { rows: [LONG, SHOT], unused: [], ...o }, ...more });
async function open(data = withTable(), queue = fakeQueue({ inFile: 0 })) { const sorting = fakeSorting(data); render(<AmmoScreen api={queue} sorting={sorting} />); await screen.findByTestId('ammo-line'); return { queue, sorting }; }
const rows = () => screen.queryAllByTestId('ammo').map((r) => [...r.querySelectorAll('td')].map((d) => { const on = d.querySelector('[role=group]'); return on ? within(on as HTMLElement).queryAllByRole('button', { pressed: true }).map((b) => b.textContent).join('') : text(d); }));
const click = (group: string, tier: string) => fireEvent.click(within(screen.getByRole('group', { name: `Tiers of ${group}` })).getByRole('button', { name: tier })); const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const panel = () => text(screen.getByRole('complementary', { name: 'The chosen ammunition' })); const foot = () => text(screen.getByTestId('ammo-line'));

describe('the table of tiers by ammunition', () => {
  it('is the third tab of Sorting', () => { expect(sortingScreens.map((s) => [s.href, s.button?.title])).toEqual([['#/sorting', 'Sort items'], ['#/sorting/categories', 'Categories'], ['#/sorting/ammunition', 'Tiers by ammunition']]); });
  it('starts as a draft: what each line is for, where the draft comes from, and nothing of it is lost by leaving', async () => {
    await open(); expect(rows()).toEqual([['7×40 mm', '5 2 guns', "follows the map's own 4 guns", '12', '2'], ['Shot', '2 1 gun', 'none on the map; nearest is 7×40 mm', '3', '3']]);
    expect(foot()).toBe('2 kinds of ammunition, 7 mod items. This is a draft, not saved yet. Saving changes no server file. The new tiers show in Sort items, for you to tick and approve.'); expect([button('Save the table').disabled, button('Back to the draft').disabled, wouldLose()]).toEqual([false, true, false]);
    expect(panel()).toContain("7×40 mm5 items of Demo Guns: 2 guns, 3 magazines and ammunition. Every one is in Tier1 today.The draft is the set of tiers that fits the map's own 4 guns for this ammunition best."); fireEvent.click(button('Shot'));
    expect(panel()).toContain('2 items: 1 gun, 1 magazine or box of ammunition. From Demo Guns (1), Demo Gear (1). They are not all in the same tiers today.The map has nothing for this ammunition. The draft is that of 7×40 mm, the nearest to it in damage and speed.');
  });
  it('a click changes a line, "Back to the draft" takes it back, and leaving would lose it', async () => {
    const { queue } = await open(); click('guns for Shot', 'Tier3'); click('guns for Shot', 'Tier1'); click('magazines and ammunition for Shot', 'Tier2'); expect(rows()[1]).toEqual(['Shot', '2 1 gun', 'changed, your own choice', '1', '23']);
    expect(foot()).toContain('You changed 1 line. Saving changes no server file.'); expect(panel()).toContain('You chose something else. The draft says Tier3 for the guns and Tier3 for the magazines and ammunition.'); expect(wouldLose()).toBe(true);
    fireEvent.click(button('Back to the draft')); expect(rows()[1]!.slice(2)).toEqual(['none on the map; nearest is 7×40 mm', '3', '3']); expect(wouldLose()).toBe(false); expect(queue.sent).toEqual([]);
  });
  it('saves every line of the draft at once, and says that no server file changed', async () => {
    const unused = ['5x45mm', 'Gone']; const { queue, sorting } = await open(withTable({ unused })); expect(document.body.textContent).toContain('Also in your table, for ammunition that no mod item takes now: 5×45 mm, Gone. Studio keeps those lines.');
    click('guns for 7×40 mm', 'Tier1'); const lines = [{ ammo: 'ammo_7x40', name: '7×40 mm', guns: ['Tier2'], rest: ['Tier2'] }, { ammo: 'ammo_shot', name: 'Shot', guns: ['Tier3'], rest: ['Tier3'], draft: true }]; const [a, b] = lines; const saved = (l: typeof a) => ({ guns: l!.guns, rest: l!.rest });
    sorting.data = withTable({ unused, rows: [{ ...LONG, saved: saved(a) }, { ...SHOT, saved: saved(b) }] }); fireEvent.click(button('Save the table')); await screen.findByText('Saved: a demo change. No server file was changed. You can undo it on the Categories tab.');
    expect(queue.sent).toEqual([{ kind: 'sorting-list', change: { do: 'ammo', lines } }]); expect(queue.calls.filter((c) => /approve|apply/.test(c))).toEqual(['approve P-0001', 'apply P-0001']);
    expect(rows().map((r) => r[2])).toEqual(['your own choice', 'none on the map; nearest is 7×40 mm']); expect(foot()).toBe('2 kinds of ammunition, 7 mod items. Your table is saved. Its tiers show in Sort items, for you to tick and approve.'); expect([button('Save the table').disabled, wouldLose()]).toEqual([true, false]);
  });
  it('later sends only the line he changed: one that was saved in another window in the meantime is not his to put back', async () => {
    const { queue } = await open(withTable({ rows: [{ ...LONG, saved: LONG.draft }, { ...SHOT, saved: SHOT.draft }] })); click('guns for Shot', 'Tier1'); fireEvent.click(button('Save the table')); await screen.findByText(/^Saved: /); expect(queue.sent[0]!.change).toEqual({ do: 'ammo', lines: [{ ammo: 'ammo_shot', name: 'Shot', guns: ['Tier1', 'Tier3'], rest: ['Tier3'] }] });
  });
  it('says it when a new mod brought a line that is not in the saved table yet', async () => {
    await open(withTable({ rows: [{ ...LONG, saved: LONG.draft }, SHOT] })); expect(rows().map((r) => r[2])).toEqual(["follows the map's own 4 guns", 'not saved yet, none on the map; nearest is 7×40 mm']); expect(button('Save the table').disabled).toBe(false); expect(wouldLose()).toBe(false); expect(foot()).not.toContain('This is a draft');
  });
  it('keeps what he clicked when saving fails; once it waits in Proposals it is no unsaved work, and the table is locked until he decides there', async () => {
    const queue = fakeQueue({ inFile: 0, conflict: ['P-0007'], fail: (n) => (queue.sent.length === 0 && n === 1 && tries++ === 0 ? 'The map has no tier "Tier9".' : null) }); let tries = 0; await open(undefined, queue); click('guns for Shot', 'Tier1'); fireEvent.click(button('Save the table'));
    expect(text(await screen.findByRole('alert'))).toBe('The map has no tier "Tier9".'); expect(rows()[1]![3]).toBe('13'); fireEvent.click(button('Save the table')); await screen.findByText(/^This waits in Proposals \(P-0001\)\. It cannot go together with P-0007/); expect(rows()[1]![3]).toBe('3'); expect(queue.calls.some((c) => /approve|apply/.test(c))).toBe(false); await waitFor(() => expect(wouldLose()).toBe(false));
    expect(button('Save the table').disabled).toBe(true); cleanup(); await open(undefined, queue); const line = 'A change to this table waits in Proposals (P-0001). It says there what changes. Approve or reject it there first.'; for (const status of ['approved', 'stale', 'unconfirmed', 'pending'] as const) { queue.list[0]!.status = status; fireEvent.focus(window); await screen.findByText(line); expect(button('Save the table').disabled, status).toBe(true); }
    queue.list[0]!.status = 'rejected'; fireEvent.focus(window); await waitFor(() => expect(button('Save the table').disabled).toBe(false)); expect(screen.queryByText(line)).toBeNull(); // decided in another window
  });
  it('saving that stops halfway is no unsaved work: it is in Proposals, and the screen says so', async () => {
    const queue = fakeQueue({ inFile: 0 }); queue.applyBatch = async () => { throw new Error('Git is busy.'); }; await open(withTable({ rows: [{ ...LONG, saved: LONG.draft }, { ...SHOT, saved: SHOT.draft }] }), queue); click('guns for Shot', 'Tier1'); fireEvent.click(button('Save the table'));
    expect(text(await screen.findByRole('alert'))).toBe('Git is busy. The change is not saved. It is in Proposals as P-0001.'); await screen.findByText(/^A change to this table waits in Proposals \(P-0001\)\..* Below is the table that counts now\.$/); expect(rows()[1]![3]).toBe('3'); expect(wouldLose()).toBe(false);
  });
  it('once it was decided in another window, it no longer says that nothing is changed yet', async () => {
    const queue = fakeQueue({ inFile: 0, conflict: ['P-0007'] }); const list = queue.listProposals; let reads = 0; queue.listProposals = async () => { const all = await list(); reads++; return all; }; await open(undefined, queue); fireEvent.click(button('Save the table')); await screen.findByText(/^This waits in Proposals \(P-0001\)\..* Nothing is changed yet\.$/); const before = reads; fireEvent.focus(window); await waitFor(() => expect(reads).toBe(before + 1)); await waitFor(() => expect(button('Save the table').disabled).toBe(true)); expect(screen.queryByText(/Nothing is changed yet/)).not.toBeNull();
    queue.list[0]!.status = 'applied'; fireEvent.focus(window); await waitFor(() => expect(button('Save the table').disabled).toBe(false)); expect(screen.queryByText(/waits in Proposals|Nothing is changed yet/)).toBeNull(); cleanup();
    const halfway = fakeQueue({ inFile: 0 }); halfway.applyBatch = async () => { throw new Error('Git is busy.'); }; await open(undefined, halfway); fireEvent.click(button('Save the table')); await screen.findByRole('alert'); halfway.list[0]!.status = 'applied'; fireEvent.focus(window); await waitFor(() => expect(screen.queryByRole('alert')).toBeNull()); expect(screen.queryByText(/waits in Proposals/)).toBeNull();
  });
  it('notices that he comes back to its window from the very moment it says that something waits', async () => { // F-439: not a moment later
    const queue = fakeQueue({ inFile: 0, conflict: ['P-0007'] }); await open(undefined, queue); fireEvent.click(button('Save the table')); await screen.findByText(/^This waits in Proposals/); cleanup();
    let back = 0; const seen = new MutationObserver(() => { if (back || !/waits in Proposals/.test(document.body.textContent ?? '')) return; back++; queue.list[0]!.status = 'applied'; window.dispatchEvent(new Event('focus')); }); seen.observe(document.body, { childList: true, subtree: true, characterData: true });
    try { await open(undefined, queue); await waitFor(() => expect(back).toBe(1)); await waitFor(() => expect(button('Save the table').disabled).toBe(false)); expect(screen.queryByText(/waits in Proposals/)).toBeNull(); } finally { seen.disconnect(); }
  });
  it('without guns in the mods there is nothing to save, and it says what is missing', async () => {
    await open(withTable({ rows: [] })); expect(document.body.textContent).toContain("Studio does not know yet which ammunition your mods' guns take, so there is nothing to choose."); expect(document.body.textContent).not.toContain('None of your mods has guns'); expect(document.body.textContent).toContain('There is no item facts file yet. Until then Studio knows the ammunition of fewer items.'); expect(button('Save the table').disabled).toBe(true); cleanup();
    await open(withTable({ rows: [] }, { sources: { facts: { ok: true }, list: { ok: true } } })); expect(document.body.textContent).toContain('None of your mods has guns or magazines in the working copy, so there is nothing to choose yet.'); expect(document.body.textContent).not.toContain('Studio does not know yet'); expect(button('Save the table').disabled).toBe(true);
  });
  it('the words for the other cases', () => {
    expect(['5.56x45mm', '7.62x54mmR', '.308 WIN', 'Box 4x4'].map(ammoName)).toEqual(['5.56×45 mm', '7.62×54 mmR', '.308 WIN', 'Box 4x4']); const only = line('a', { own: { guns: 0, rest: 6 } }), none = line('a', { own: { guns: 0, rest: 0 }, draft: { guns: [], rest: [] } });
    expect([only, none].map(cameFrom)).toEqual(["follows the map's own 6 for it; none is a gun", 'nothing on the map to go by']); expect(whyDraft(none)).toBe('The map has nothing for this ammunition, and nothing to compare it with. So there is no draft.');
    expect(aboutRow(line('a', { mods: [{ mod: 'M', guns: 1, rest: 0 }], today: [] }))).toBe('1 item of M: 1 gun. It is in no tier the map has today.'); expect(aboutRow(line('a', { today: [] }))).toMatch(/They are in no tier the map has today\.$/); expect(linesOf({ rows: [{ ...LONG, saved: LONG.draft }, SHOT], unused: ['Gone'] }, { ammo_7x40: { guns: [], rest: [] } })).toEqual([{ ammo: 'ammo_7x40', name: '7×40 mm', guns: [], rest: [] }, { ammo: 'ammo_shot', name: 'Shot', ...SHOT.draft, draft: true }]);
  });
});

describe('Sort items, with a saved table', () => {
  it('says that a suggestion comes from the table, and the panel says which line', async () => {
    const f = family('DG_Carbine', { how: 'ammo', based: null, note: '7x40mm', tiers: ['Tier2'] }); render(<SortScreen api={fakeQueue()} sorting={fakeSorting(sortingData({ families: [f] }), { why: async () => whyOf({ ammo: { name: '7x40mm', part: 'guns' } }) })} />);
    expect(text(await screen.findByTestId('family'))).toContain('Your tableFor 7×40 mm'); const why = await screen.findByText(/go in Tier2\./); expect(text(why)).toBe('Your table: guns for 7×40 mm go in Tier2.'); expect(within(why).getByRole('link', { name: 'table' }).getAttribute('href')).toBe('#/sorting/ammunition'); expect(text(why.parentElement)).toContain('Your own rulesused this');
  });
});
