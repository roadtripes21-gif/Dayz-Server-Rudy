// @vitest-environment jsdom
// Milestone 2, Goal 2: what the Sorting screen says of an item whose mod uses the tier numbers of an older version of the map (the owner's yes of 26 December 2026).
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, cleanup, waitFor } from '@testing-library/react';
import './wait';
import { SortScreen } from '../src/sorting/SortScreen';
import type { SortingData, Why } from '../src/sorting/api';
import { setLeaveGuard } from '../src/shell/leaveGuard';
import { fakeQueue, fakeSorting, GUNS, sortingData, whyOf } from './m2-sorting-fixtures';

beforeEach(() => { window.location.hash = '#/sorting'; });
afterEach(() => { setLeaveGuard(null); cleanup(); });
const text = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim(); const line = (name: string) => screen.getAllByTestId('family').find((r) => within(r).queryByRole('button', { name }))!;
const MAP = 'Demo Island of 2021'; const OLDER: NonNullable<Why['older']> = { map: MAP, tiers: [{ was: 'Tier3', now: ['Tier1', 'Tier2'] }, { was: 'Tier8', now: ['Tier3'] }] };
const data = (o: Partial<SortingData> = {}) => { const d = sortingData(o); Object.assign(d.families.find((f) => f.name === 'DG_Carbine')!, { how: 'older', based: null, note: MAP, tiers: ['Tier1', 'Tier2', 'Tier3'] }); return d; };
async function open(d = data(), why: Partial<Why> = { older: OLDER }) { const queue = fakeQueue(); render(<SortScreen api={queue} sorting={fakeSorting(d, { why: async (id) => whyOf({ item: id, ...why }) })} />); await screen.findByTestId('tiles'); return queue; }

describe('an item whose mod uses older tier numbers', () => {
  it('says so in its row, with which version of the map they are of, and is ticked and sent like any other', async () => {
    const queue = await open(); const cells = () => within(line('DG_Carbine')).getAllByRole('cell').map(text); expect(cells().slice(5)).toEqual([`Older tier numbersFrom ${MAP}`, 'Medium']);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tick DG_Carbine' })); fireEvent.click(screen.getByRole('button', { name: 'Send to Proposals' })); await waitFor(() => expect(queue.sent).toEqual([{ kind: 'sorting-items', file: GUNS, rows: [{ names: ['DG_Carbine'], category: 'weapons', group: 'rifles', tiers: ['Tier1', 'Tier2', 'Tier3'], own: false }] }]));
  });
  it('"Why?" shows each old number with what the place is called today, in place of what Studio tried, and what kind of item it is', async () => {
    await open(); fireEvent.click(screen.getByRole('button', { name: 'DG_Carbine' })); const panel = screen.getByRole('complementary', { name: 'Why?' }); const table = await within(panel).findByRole('table', { name: 'Older tier numbers' });
    expect(within(table).getAllByRole('row').map((r) => [...r.children].map(text))).toEqual([['Then', 'Today'], ['3', '12'], ['8', '3']]); expect(text(panel)).toContain(`Its loot file was made for ${MAP}, where these places had other numbers:`);
    for (const not of ['Ask the AI', 'Closest vanilla item']) expect(text(panel)).not.toContain(not); expect(text(panel)).toContain('What kind of item it is comes from its name and the published item list.');
  });
  it('gives that reason too when it is a second thought about what the owner approved', async () => {
    const d = data(); Object.assign(d.families.find((f) => f.name === 'DG_Carbine')!, { how: 'yours', approved: 'all', note: null, tiers: ['Tier3'], instead: { category: 'weapons', group: 'rifles', tiers: ['Tier1', 'Tier2', 'Tier3'], sure: 'medium' } }); await open(d); expect(text(line('DG_Carbine'))).toContain('You approved thisStudio would say something else now');
    fireEvent.click(screen.getByRole('button', { name: 'DG_Carbine' })); const panel = screen.getByRole('complementary', { name: 'Why?' }); await within(panel).findByRole('table', { name: 'Older tier numbers' }); expect(text(panel)).toContain('Studio would now say weapons › Rifles, Tier1, Tier2, Tier3. Use that'); for (const not of ['Ask the AI', 'Closest vanilla item']) expect(text(panel)).not.toContain(not);
  });
  it("names the owner's rule there too, where that says in which subcategory it goes", async () => { await open(data(), { older: OLDER, rule: { word: 'Carbine', group: 'rifles' } }); fireEvent.click(screen.getByRole('button', { name: 'DG_Carbine' })); await screen.findByText('Your rule: names with Carbine go to Rifles.'); });
  it('a file with those numbers that cannot be used is said above the table; one that is fine, or not there, is not mentioned', async () => {
    const sources = { facts: { ok: true }, list: { ok: true } }; const notes = () => screen.queryAllByRole('note').map(text);
    await open(data({ sources: { ...sources, older: { ok: false, message: 'The file with older tier numbers could not be used.' } } })); expect(notes()).toEqual(['The file with older tier numbers could not be used.']); cleanup();
    await open(data({ sources: { ...sources, older: { ok: true } } })); expect(notes()).toEqual([]); cleanup(); await open(data({ sources })); expect(notes()).toEqual([]);
  });
});
