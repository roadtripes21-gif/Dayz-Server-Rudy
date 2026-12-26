// @vitest-environment jsdom
// Milestone 2, goal 6, line 4: what Claude suggested on the Sorting screen, its "Why?" with the sources, and the second opinion. The answers are made up.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import './wait';
import { SortScreen } from '../src/sorting/SortScreen';
import type { AiWhy, ClaudeAnswer, SortingApi } from '../src/sorting/api';
import { requestsOf, type Draft } from '../src/sorting/model';
import { setLeaveGuard } from '../src/shell/leaveGuard';
import { fakeQueue, fakeSorting, sortingData, whyOf } from './m2-sorting-fixtures';

beforeEach(() => { window.location.hash = '#/sorting'; }); afterEach(() => { setLeaveGuard(null); cleanup(); });
const text = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const answer = (o: Partial<ClaudeAnswer> = {}): ClaudeAnswer => ({ claude: 'Haiku 5.5', job: 'Sort leftover items', at: '2027-01-19T10:00:00.000Z', state: 'kept', used: true, category: 'weapons', subcategory: 'Rifles', tiers: ['Tier2'], like: 'GameRifle', sure: 'medium', why: 'It fires the same rounds.', sources: [{ what: 'ammunition' }, { what: 'A page', url: 'https://example.invalid/a' }, { what: 'own knowledge' }], but: null, sent: '{ "item": "DG_Odd" }', got: '{"tiers":["Tier2"]}', ...o });
const data = (o: object = {}) => { const d = sortingData(); Object.assign(d.families.find((f) => f.name === 'DG_Odd')!, { category: 'weapons', group: 'rifles', tiers: ['Tier2'], sure: 'medium', kindSure: 'medium', tiersSure: 'medium', how: 'ai', based: 'GameRifle', ai: { claude: 'Haiku 5.5', like: 'GameRifle' }, ...o }); return d; };
const line = (name: string) => screen.getAllByTestId('family').find((r) => within(r).queryByRole('button', { name }))!;
async function open(ai: AiWhy | null, d = data(), over: Partial<SortingApi> = {}) {
  render(<SortScreen api={fakeQueue()} sorting={fakeSorting(d, { why: async (id) => whyOf({ item: id, match: null, ai }), ...over })} />); await screen.findByTestId('tiles'); fireEvent.click(within(line('DG_Odd')).getByRole('button', { name: 'DG_Odd' }));
}
const side = () => screen.getByRole('complementary', { name: 'Why?' }); const said = () => within(side()).findByTestId('claude-said');

describe('what Claude suggested', () => {
  it('has its own words in the list, can be shown by itself, and says why with its sources', async () => {
    await open({ answers: [answer()], can: true, asked: false }); expect(text(within(line('DG_Odd')).getAllByRole('cell')[5]!)).toBe('Claude, Haiku 5.5Most like GameRifle');
    fireEvent.change(screen.getByRole('combobox', { name: 'How sure' }), { target: { value: 'ai' } }); expect(screen.getByRole('option', { name: 'Suggested by Claude (1)' })).toBeTruthy(); expect(screen.getAllByTestId('family')).toHaveLength(1);
    const c = await said(); expect(text(c)).toContain('It fires the same rounds.Most like GameRifle. It rests on ammunition, A page and what Claude knows itself.'); expect(text(c)).not.toContain('Unsure'); const page = within(c).getByRole('link', { name: 'A page' }); expect([page.getAttribute('href'), page.getAttribute('rel')]).toEqual(['https://example.invalid/a', 'noreferrer noopener']);
    expect(text(c)).toContain('{ "item": "DG_Odd" }'); expect(text(c)).toContain('{"tiers":["Tier2"]}'); expect(text(side())).toContain('4Ask the AIused this');
  });
  it('says so when it is unsure, and why', async () => { await open({ answers: [answer({ state: 'unsure', sure: 'low', sources: [], but: 'It names no fact from your files for it.' })], can: true, asked: false }, data({ sure: 'low' })); const c = text(await said()); expect(c).toContain('It names no source.'); expect(c).toContain('Unsure, so look at it yourself. It names no fact from your files for it.'); });
  it('a refused answer is named, and is not what the row goes by', async () => {
    await open({ answers: [answer({ state: 'refused', used: false, category: null, subcategory: null, tiers: [], like: null, sure: null, why: null, sources: [], but: 'It named Tier13, and the map has no place with that name.' })], can: true, asked: false }, sortingData());
    const c = text(await said()); expect(c).toContain('There is no answer Studio can use, so this is what Studio thinks itself.'); expect(c).toContain('Haiku 5.5, 19 January: It named Tier13, and the map has no place with that name.'); expect(text(side())).toContain('4Ask the AIno answer to use'); expect(screen.queryByRole('option', { name: /Suggested by Claude/ })).toBeNull();
  });
  it('where it was never asked there is no card, only the way to the AI settings', async () => {
    await open({ answers: [], can: false, asked: false }, sortingData()); await waitFor(() => expect(text(side())).toContain('4Ask the AInot asked yet')); expect(within(side()).queryByTestId('claude-said')).toBeNull(); expect(within(side()).getByRole('link', { name: 'not asked yet' }).getAttribute('href')).toBe('#/ai');
  });
  it('a second opinion is asked for and taken back, with the reason when that fails; nothing says it was done before it is', async () => {
    const wants: boolean[] = []; let fail = true; const first = { answers: [answer()], can: true, asked: false }; await open(first, data(), { second: async (_f, want) => { if (fail) throw new Error('The service does not answer.'); wants.push(want); return { ...first, can: !want, asked: want }; } });
    const c = await said(); const ask = () => within(c).getByRole('button', { name: 'Ask for a second opinion' }); fireEvent.click(ask()); expect(text(await within(c).findByRole('alert'))).toBe('The service does not answer.'); fail = false; fireEvent.click(ask()); await waitFor(() => expect(text(c)).toContain('A second opinion waits on AI settings, with its cost.')); expect(within(c).queryByRole('alert')).toBeNull();
    fireEvent.click(within(c).getByRole('button', { name: 'Never mind' })); await waitFor(() => expect(ask()).toBeTruthy()); expect(wants).toEqual([true, false]);
  });
  it('is sent as Claude\'s when it is ticked as it is, and as his own once he changed it', () => {
    const d = data(); const id = d.families.find((f) => f.name === 'DG_Odd')!.id; const rows = (picks: Draft['picks']) => requestsOf(d, { ticked: new Set([id]), picks }).flatMap((r) => (r.request as unknown as { rows: { own: boolean; ai?: true }[] }).rows);
    expect(rows({})).toEqual([expect.objectContaining({ own: false, ai: true })]); const mine = rows({ [id]: { category: 'weapons', group: null, tiers: ['Tier1'], was: false } })[0]!; expect(mine.own).toBe(true); expect(mine).not.toHaveProperty('ai');
  });
});
