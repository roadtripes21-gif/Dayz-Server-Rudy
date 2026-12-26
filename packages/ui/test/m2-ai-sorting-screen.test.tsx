// @vitest-environment jsdom
// Milestone 2, goal 6, line 4: what Claude suggested on the Sorting screen, its "Why?" with the sources, and the second opinion. The answers are made up.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import './wait';
import { SortScreen } from '../src/sorting/SortScreen';
import type { AiWhy, ClaudeAnswer, SortingApi } from '../src/sorting/api';
import { choose, requestsOf, withClaude, type Draft } from '../src/sorting/model';
import { setLeaveGuard } from '../src/shell/leaveGuard';
import { fakeQueue, fakeSorting, row, sortingData, whyOf } from './m2-sorting-fixtures';

beforeEach(() => { window.location.hash = '#/sorting'; }); afterEach(() => { setLeaveGuard(null); cleanup(); });
const text = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const answer = (o: Partial<ClaudeAnswer> = {}): ClaudeAnswer => ({ id: 7, old: false, claude: 'Haiku 5.5', job: 'Sort leftover items', at: '2027-01-19T10:00:00.000Z', state: 'kept', used: true, category: 'weapons', subcategory: 'Rifles', tiers: ['Tier2'], like: 'GameRifle', sure: 'medium', why: 'It fires the same rounds.', sources: [{ what: 'ammunition' }, { what: 'A page', url: 'https://example.invalid/a' }, { what: 'own knowledge' }], but: null, sent: '{ "item": "DG_Odd" }', got: '{"tiers":["Tier2"]}', ...o });
const ai = (o: Partial<AiWhy> = {}): AiWhy => ({ answers: [answer()], can: true, asked: false, row: 7, left: null, over: null, ...o });
const data = (o: object = {}) => { const d = sortingData(); const { id } = d.families.find((f) => f.name === 'DG_Odd')!; d.claude = { [id]: { id: 7, claude: 'Haiku 5.5', like: 'GameRifle', category: 'weapons', group: 'rifles', tiers: ['Tier2'], sure: 'medium', kindSure: 'medium', tiersSure: 'medium', ...o } }; return d; };
const line = (name: string) => screen.getAllByTestId('family').find((r) => within(r).queryByRole('button', { name }))!;
async function open(why: AiWhy | null, d = data(), over: Partial<SortingApi> = {}) {
  render(<SortScreen api={fakeQueue()} sorting={fakeSorting(d, { why: async (id) => whyOf({ item: id, match: null, ai: why }), ...over })} />); await screen.findByTestId('tiles'); fireEvent.click(within(line('DG_Odd')).getByRole('button', { name: 'DG_Odd' }));
}
const side = () => screen.getByRole('complementary', { name: 'Why?' }); const said = () => within(side()).findByTestId('claude-said');

describe('what Claude suggested', () => {
  it('has its own words in the list, can be shown by itself, and says why with its sources', async () => {
    await open(ai()); expect(text(within(line('DG_Odd')).getAllByRole('cell')[5]!)).toBe('Claude, Haiku 5.5Most like GameRifle');
    fireEvent.change(screen.getByRole('combobox', { name: 'How sure' }), { target: { value: 'ai' } }); expect(screen.getByRole('option', { name: 'Suggested by Claude (1)' })).toBeTruthy(); expect(screen.getAllByTestId('family')).toHaveLength(1);
    const c = await said(); expect(text(c)).toContain('weapons › Rifles, Tier2It fires the same rounds.Most like GameRifle. It rests on ammunition, A page and what Claude knows itself.'); expect(text(c)).not.toContain('Unsure'); const page = within(c).getByRole('link', { name: 'A page' }); expect([page.getAttribute('href'), page.getAttribute('rel')]).toEqual(['https://example.invalid/a', 'noreferrer noopener']);
    expect(text(c)).toContain('{ "item": "DG_Odd" }'); expect(text(c)).toContain('{"tiers":["Tier2"]}'); expect(text(side())).toContain('4Ask the AIused this');
  });
  it('says so when it is unsure, and why', async () => { await open(ai({ answers: [answer({ state: 'unsure', sure: 'low', sources: [], but: 'It names no fact from your files for it.' })] }), data({ sure: 'low' })); const c = text(await said()); expect(c).toContain('It names no source.'); expect(c).toContain('Unsure, so look at it yourself. It names no fact from your files for it.'); });
  it('a refused answer is named, and is not what the row goes by', async () => {
    await open(ai({ row: null, answers: [answer({ state: 'refused', used: false, category: null, subcategory: null, tiers: [], like: null, sure: null, why: null, sources: [], but: 'It named Tier13, and the map has no place with that name.' })] }), sortingData());
    const c = text(await said()); expect(c).toContain('There is no answer Studio can use, so this is what Studio thinks itself.'); expect(c).toContain('Haiku 5.5, 19 January: It named Tier13, and the map has no place with that name.'); expect(text(side())).toContain('4Ask the AIno answer to use'); expect(screen.queryByRole('option', { name: /Suggested by Claude/ })).toBeNull();
  });
  it('where it was never asked there is no card, only the way to the AI settings', async () => {
    await open(ai({ row: null, answers: [], can: false }), sortingData()); await waitFor(() => expect(text(side())).toContain('4Ask the AInot asked yet')); expect(within(side()).queryByTestId('claude-said')).toBeNull(); expect(within(side()).getByRole('link', { name: 'not asked yet' }).getAttribute('href')).toBe('#/ai');
  });
  it('a second opinion is asked for and taken back, with the reason when that fails; nothing says it was done before it is', async () => {
    const wants: boolean[] = []; let fail = true; const first = ai(); await open(first, data(), { second: async (_f, want) => { if (fail) throw new Error('The service does not answer.'); wants.push(want); return { ...first, can: !want, asked: want }; } });
    const c = await said(); const ask = () => within(c).getByRole('button', { name: 'Ask for a second opinion' }); fireEvent.click(ask()); expect(text(await within(c).findByRole('alert'))).toBe('The service does not answer.'); fail = false; fireEvent.click(ask()); await waitFor(() => expect(text(c)).toContain('A second opinion waits on AI settings, with its cost.')); expect(within(c).queryByRole('alert')).toBeNull();
    fireEvent.click(within(c).getByRole('button', { name: 'Never mind' })); await waitFor(() => expect(ask()).toBeTruthy()); expect(wants).toEqual([true, false]);
  });
  it('is sent as Claude\'s when it is ticked as it is, and as his own that began with Claude once he changed it', () => {
    const d = withClaude(data()); const id = d.families.find((f) => f.name === 'DG_Odd')!.id; const c = { category: 'weapons', group: null, tiers: ['Tier1'] }; const rows = (picks: Draft['picks'], from = d) => requestsOf(from, { ticked: new Set([id]), picks }).flatMap((r) => (r.request as unknown as { rows: { own: boolean; ai?: true }[] }).rows);
    expect(rows({})).toEqual([expect.objectContaining({ own: false, ai: true })]); const over = (from: typeof d) => rows(choose({ ticked: new Set(), picks: {} }, from.families.find((f) => f.id === id)!, c).picks)[0]!; expect(over(d)).toMatchObject({ own: true, ai: true });
    // chosen before Claude had answered: that did not begin with Claude, also when the answer is on the table by the time he sends it
    const early = over(data()); expect(early.own).toBe(true); expect(early).not.toHaveProperty('ai');
  });
  it('what the table leaves out of an answer is said, with the reason', async () => {
    const left = 'Studio left it in weapons, because Claude is not sure. So the table shows nothing of this answer.'; await open(ai({ row: null, left, answers: [answer({ state: 'unsure', sure: 'low', category: 'clothes', subcategory: 'Vests', tiers: ['Tier3'] })] }), sortingData());
    const c = text(await said()); expect(c).toContain('clothes › Vests, Tier3'); expect(c).toContain(left); expect(c).not.toContain('The table was read'); expect(text(side())).toContain('4Ask the AInot used'); expect(text(within(line('DG_Odd')).getAllByRole('cell')[5]!)).not.toContain('Claude');
  });
  it('an answer that came in after the table was read says so, and the table is read again with one click', async () => {
    const d = sortingData(); const get = async () => structuredClone(d); await open(ai(), d, { get }); const c = await said(); expect(text(c)).toContain('The table was read before this answer changed.'); expect(text(side())).toContain('4Ask the AInot used'); Object.assign(d, data());
    fireEvent.click(within(c).getByRole('button', { name: 'Read it again' })); await waitFor(() => expect(text(line('DG_Odd'))).toContain('Claude, Haiku 5.5')); await waitFor(() => expect(text(side())).not.toContain('The table was read')); expect(text(side())).toContain('4Ask the AIused this');
  });
  it('reading the table again takes off a tick that would now stand for something he never saw, and says so; his own choice stays', async () => {
    const d = sortingData(); d.families.push({ ...d.families.find((f) => f.name === 'DG_Odd')!, id: 'x|DG_Even', name: 'DG_Even', now: [row(['DG_Even'])] }); const odd = d.families.find((f) => f.name === 'DG_Odd')!; for (const f of [odd, d.families.at(-1)!]) Object.assign(f, { category: 'weapons', group: null, tiers: ['Tier1'], sure: 'low' }); const get = async () => structuredClone(d); await open(ai(), d, { get });
    const box = (n: string) => screen.getByRole<HTMLInputElement>('checkbox', { name: `Tick ${n}` }); fireEvent.click(box('DG_Odd')); fireEvent.click(within(line('DG_Even')).getByRole('button', { name: 'Tier3' })); expect([box('DG_Odd').checked, box('DG_Even').checked]).toEqual([true, true]); fireEvent.click(within(line('DG_Odd')).getByRole('button', { name: 'DG_Odd' }));
    const says = data().claude![odd.id]!; d.claude = { [odd.id]: says, 'x|DG_Even': says }; fireEvent.click(within(await said()).getByRole('button', { name: 'Read it again' })); await waitFor(() => expect(box('DG_Odd').checked).toBe(false)); expect(box('DG_Even').checked).toBe(true);
    expect(screen.getAllByRole('note').map(text)).toContain('1 tick was taken off, because something else is suggested there now. Look at that family again.'); fireEvent.click(box('DG_Odd')); expect(screen.queryAllByRole('note').map(text).join()).not.toContain('taken off');
  });
  it('after he approved it, or its file changed, what was said can still be read', async () => {
    const old = [answer({ used: false, old: true })]; const approved = sortingData(); approved.families.find((f) => f.name === 'DG_Odd')!.approved = 'all'; await open(ai({ answers: old, can: false, row: null, over: 'approved' }), approved); let c = text(await said()); expect(c).toContain('You approved this family. This is what Claude said about it before.'); expect(c).toContain('weapons › Rifles, Tier2. It fires the same rounds.'); expect(c).toContain('{ "item": "DG_Odd" }'); expect(c).not.toContain('second opinion'); expect(text(side())).toContain('4Ask the AIasked before'); cleanup();
    await open(ai({ answers: old, can: false, row: null }), sortingData()); c = text(await said()); expect(c).toContain("The mod's file or the map has changed since, so what Claude said does not count any more."); expect(within(side()).getByRole('link', { name: 'ask again' }).getAttribute('href')).toBe('#/ai');
  });
  it('the other tabs keep to what Studio says itself', () => { const d = data(); const own = d.families.find((f) => f.name === 'DG_Odd')!; expect(own.how).not.toBe('ai'); expect(withClaude(d).families.find((f) => f.name === 'DG_Odd')).toMatchObject({ id: own.id, how: 'ai', group: 'rifles', ai: { id: 7, claude: 'Haiku 5.5' } }); expect(d.families.find((f) => f.name === 'DG_Odd')).toBe(own); });
});
