// @vitest-environment jsdom
// Milestone 2, Goal 3: merging subcategories that are at different percentages in Economy (approved picture 2a). The box says what happens to the amounts first, and such a merge waits in Proposals.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, cleanup, waitFor } from '@testing-library/react';
import './wait';
import { CategoriesScreen } from '../src/sorting/CategoriesScreen';
import type { CheckedProposal, Proposal, ProposalPreview, StudioApi } from '../src/api';
import { changeText, groupNotes, titleOf } from '../src/proposals/model';
import { setLeaveGuard } from '../src/shell/leaveGuard';
import { fakeQueue, fakeSorting, sortingData, sortingProposal } from './m2-sorting-fixtures';

beforeEach(() => { window.location.hash = '#/sorting/categories'; });
afterEach(() => { setLeaveGuard(null); cleanup(); });
const text = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
type Move = { from: number; to: number; items: number };
/** What the service answers for a merge that changes amounts. */
const withAmounts = (moves: Move[], stays: string[] = []): ProposalPreview => ({ fields: [], bytes: [], notes: [], warnings: [], amounts: { moves, stays },
  list: { title: 'Subcategories', change: 'Vests merged into Hats and masks, and 2 items get other amounts', suggested: false, added: 0, made: 'm', writes: 'w', rows: [{ item: 'DV_Vest_Tan', before: '12, min 6', after: '15, min 8' }, { item: 'DV_Vest_Red', before: '9, min 9', after: '11, min 11' }] } }) as ProposalPreview;
const quiet = sortingProposal('P-1', { kind: 'sorting-list' }, 0).preview;
async function open(answer: (into: string) => Promise<ProposalPreview>, percents: Record<string, number[]> = { vests: [120], hats: [150] }) {
  const asked: Record<string, unknown>[] = []; const queue = fakeQueue({ inFile: 0 }) as ReturnType<typeof fakeQueue> & StudioApi;
  queue.checkProposal = async (r): Promise<CheckedProposal> => { asked.push(r); return { preview: await answer((r.change as { into: string }).into), summary: 's' }; }; queue.getPercentages = async () => ({ groups: percents });
  const real = queue.createProposal.bind(queue); queue.createProposal = async (r) => { const p = await real(r); const c = r.change as { into?: string } | undefined; return c?.into ? { ...p, preview: await answer(c.into) } : p; };
  render(<CategoriesScreen api={queue} sorting={fakeSorting(sortingData())} />); fireEvent.click(within(await screen.findByRole('region', { name: 'clothes' })).getByRole('button', { name: 'Vests' }));
  return { queue, asked };
}
const panel = () => screen.getByRole('complementary', { name: 'The chosen subcategory' }); const into = (id: string) => fireEvent.change(within(panel()).getByRole('combobox', { name: 'Merge into' }), { target: { value: id } });
const button = (name: string | RegExp) => within(panel()).getByRole<HTMLButtonElement>('button', { name }); const lines = () => within(panel()).getAllByRole('listitem').map(text);
const saves = (calls: string[]) => calls.filter((c) => /approve|apply/.test(c));

describe('merging two subcategories at different percentages', () => {
  it('says at which percentage it is, what the items go to, with the numbers, and that it goes to Proposals first', async () => {
    const { queue, asked } = await open(async () => withAmounts([{ from: 120, to: 150, items: 6 }])); await waitFor(() => expect(text(panel())).toContain('clothes, 6 items, at 120% in Economy'));
    into('hats'); expect(lines()[1]).toBe('Looking up the amounts in Economy…'); expect(button('Merge 6 items').disabled).toBe(true);
    await waitFor(() => expect(lines()).toEqual(['All 6 items move. Hats and masks then has 7.', 'Hats and masks is at 150%, so these items go from 120% to 150% too. Show the numbers', 'Traders and prices stay as they are.'])); expect(text(panel())).toContain('Because amounts change, this goes to Proposals first.'); expect(asked).toEqual([{ kind: 'sorting-list', change: { do: 'merge', group: 'vests', into: 'hats' } }]);
    expect(within(panel()).queryByRole('table')).toBeNull(); fireEvent.click(button('Show the numbers')); expect(within(panel()).getAllByRole('row').map(text)).toEqual(['ItemNominal nowNew nominal', 'DV_Vest_Tan12, min 615, min 8', 'DV_Vest_Red9, min 911, min 11']); fireEvent.click(button('Hide the numbers')); expect(within(panel()).queryByRole('table')).toBeNull();
    fireEvent.click(button('Merge 6 items')); await screen.findByText('This changes 2 items in your files, so it waits for your yes in Proposals (P-0001). Nothing is changed yet.'); expect(saves(queue.calls)).toEqual([]); expect(queue.sent).toEqual([{ kind: 'sorting-list', change: { do: 'merge', group: 'vests', into: 'hats' } }]);
    expect(text(panel())).toContain('Click a subcategory to rename it'); // it is not merged yet, so the other one is not shown as if it were
  });
  it('saves a merge that changes no amount at once, as before', async () => {
    const { queue } = await open(async () => quiet, { vests: [100], hats: [100] }); into('hats'); await waitFor(() => expect(lines()[1]).toBe('No amounts change and no server file changes.')); expect(text(panel())).not.toContain('Proposals first'); fireEvent.click(button('Merge 6 items')); await waitFor(() => expect(saves(queue.calls)).toHaveLength(2));
  });
  it('says it of some of them only, of files that differ, and what stays', async () => {
    let now = withAmounts([{ from: 120, to: 150, items: 4 }], ['Set by you, or changed outside Studio, so left alone: DV_Vest_Tan.']); await open(async () => now, { vests: [100, 120, 150] }); await waitFor(() => expect(text(panel())).toContain('6 items, at 100%, 120% and 150% in Economy')); into('hats');
    await waitFor(() => expect(lines()[1]).toContain('Hats and masks is at 150%, so 4 of these items go from 120% to 150% too.')); expect(lines()[2]).toBe('Set by you, or changed outside Studio, so left alone: DV_Vest_Tan.');
    now = withAmounts([{ from: 120, to: 150, items: 4 }, { from: 100, to: 90, items: 1 }]); into('own-1'); await waitFor(() => expect(lines()[1]).toContain('The amounts go with Chest rigs: 4 items from 120% to 150% and 1 item from 100% to 90%.'));
  });
  it('an answer for another choice is not taken for this one', async () => {
    let later: (p: ProposalPreview) => void = () => {}; const { asked } = await open((to) => (to === 'hats' ? new Promise((r) => { later = r; }) : Promise.resolve(quiet))); into('hats'); await waitFor(() => expect(asked).toHaveLength(1)); into('own-1'); await waitFor(() => expect(lines()[1]).toBe('No amounts change and no server file changes.')); later(withAmounts([{ from: 120, to: 150, items: 6 }])); await new Promise((r) => setTimeout(r, 10)); expect(lines()[1]).toBe('No amounts change and no server file changes.');
    into(''); expect(within(panel()).queryAllByRole('listitem')).toEqual([]);
  });
  it('going through the list with the arrow keys asks only about the one he stops at', async () => {
    const { asked } = await open(async () => quiet); for (const id of ['hats', 'own-1', 'hats', 'own-1']) into(id); expect(lines()[1]).toBe('Looking up the amounts in Economy…'); await waitFor(() => expect(lines()[1]).toBe('No amounts change and no server file changes.'));
    expect(asked).toEqual([{ kind: 'sorting-list', change: { do: 'merge', group: 'vests', into: 'own-1' } }]);
  });
  it('says it when it could not be looked up, and never says then that nothing changes', async () => {
    const { queue } = await open(async () => { throw new Error('Git is busy.'); }); into('hats'); await waitFor(() => expect(lines()[1]).toBe('Studio could not look up whether amounts change: Git is busy. If they do, this waits in Proposals first.')); expect(text(panel())).not.toContain('No amounts change'); expect(button('Merge 6 items').disabled).toBe(false); expect(queue.sent).toEqual([]);
  });
});

describe('a percentage for a subcategory in Proposals', () => {
  const group = (o: Record<string, unknown>) => ({ category: 'weapons', percent: 150, was: 100, items: 3, before: 31, after: 47, zeros: 0, unchanged: 0, locked: [], excepted: [], overLimit: [], ...o }) as unknown as NonNullable<ProposalPreview['group']>;
  const proposal = (g: ReturnType<typeof group>) => ({ id: 'P-1', preview: { fields: [], bytes: [], notes: [], warnings: [], group: g } }) as unknown as Proposal;
  it('is called by its category and its own name', () => { const p = proposal(group({ part: { id: 'x', name: 'Rifles' } })); expect(titleOf(p)).toBe('weapons, Rifles: 150%'); expect(changeText(p)).toBe('100% → 150% of stock, 3 items, nominal total 31 → 47'); expect(titleOf(proposal(group({})))).toBe('weapons: 150%'); });
  it('one for the whole category says whose percentages it takes the place of', () => {
    expect(groupNotes(group({ parts: [{ name: 'Rifles', was: 150 }, { name: 'Optics', was: 90 }] }))).toEqual(['It is for the whole category, so it takes the place of the percentages of Rifles (150%), Optics (90%).']); expect(groupNotes(group({ parts: [{ name: 'Rifles', was: 150 }] }))).toEqual(['It is for the whole category, so it takes the place of the percentage of Rifles (150%).']); expect(groupNotes(group({}))).toEqual([]);
  });
});
