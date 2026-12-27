// @vitest-environment jsdom
// Milestone 2: a proposal about many items, as the stock and price suggestions make them, shows as a title, a short line, how many are new, and one row for each item. Made-up data.
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import './wait';
import { ProposalsScreen } from '../src/proposals/ProposalsScreen';
import { basisLabel, changeText, kindLabel, listOf, titleOf, type ProposalList } from '../src/proposals/model';
import type { Proposal } from '../src/api';
import { fakeQueue } from './m2-sorting-fixtures';

afterEach(cleanup);
const PATH = 'server-copy/profiles/ExpansionMod/Market/Demo_Mods.json';
const LIST: ProposalList = {
  title: 'Prices: Demo Guns', change: '2 prices, 1 item is new', suggested: true, added: 1, made: 'You ticked these on the prices screen.', writes: 'Only the prices in the list above.',
  rows: [{ item: 'DG_Rifle', before: '1,200', after: '900' }, { item: 'DG_Pistol', note: 'its 3 colours follow', before: null, after: '300' }],
};
const proposal = (o: Partial<ProposalList> = {}, more: object = {}): Proposal => ({
  id: 'P-0001', kind: 'prices-chosen', status: 'pending', summary: 'x', request: { kind: 'prices-chosen' }, revision: 'r1', requiresConfirmation: false, confirmed: false, batch: null, conflictsWith: [], createdAt: '', updatedAt: '',
  preview: { fields: [{ path: PATH, item: 'DG_Rifle', field: 'MaxPriceThreshold', before: 1200, after: 900 }], bytes: [], notes: [], warnings: [], list: { ...LIST, ...o }, ...more } as unknown as Proposal['preview'],
});
const text = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();
async function open(p: Proposal) { render(<ProposalsScreen api={fakeQueue({ waiting: [p] })} />); await screen.findByTestId('proposal-P-0001'); return text(document.body); }
const table = () => within(screen.getByTestId('listed-items')).getAllByRole('row').map((r) => [...within(r).queryAllByRole('columnheader'), ...within(r).queryAllByRole('cell')].map(text));

describe('a proposal about many items', () => {
  it('says in one line what it is, and whether Studio suggested it or the owner chose it', () => {
    const p = proposal(); expect([titleOf(p), changeText(p), kindLabel(p.kind), basisLabel(p), basisLabel(proposal({ suggested: false }))]).toEqual(['Prices: Demo Guns', '2 prices, 1 item is new', 'Pricing', 'Suggested', 'Manual']);
    expect(listOf({ ...p, preview: { ...p.preview, list: undefined } as unknown as Proposal['preview'] })).toBeUndefined();
  });
  it('gives each item one row with what it is now and what it becomes, and says how many are new', async () => {
    const all = await open(proposal());
    expect(table()).toEqual([['Item', 'Before', 'After'], ['DG_Rifle', '1,200', '900'], ['DG_Pistolits 3 colours follow', 'new', '300']]);
    expect(text(screen.getByTestId('listed-items'))).toContain('1 of them is new.');
    expect(within(screen.getByTestId('proposal-P-0001')).getByText('2 prices, 1 item is new')).toBeTruthy(); expect(all).not.toContain('MaxPriceThreshold');
  });
  it('says what the suggestion rests on, which file changes and what in it', async () => {
    await open(proposal()); expect(document.body.textContent).toContain('You ticked these on the prices screen.');
    expect(text(screen.getByTestId('exact-change'))).toBe(`Exact file change${PATH}Only the prices in the list above.`); expect(document.body.textContent).not.toContain('Made by hand');
  });
  it('can name its two columns itself, and says nothing of new items when there are none', async () => {
    await open(proposal({ columns: { before: 'Now', after: 'Its 100%' }, added: 0, rows: LIST.rows.slice(0, 1) }));
    expect(table()[0]).toEqual(['Item', 'Now', 'Its 100%']); expect(text(screen.getByTestId('listed-items'))).not.toContain('new');
  });
  it('counts more than one new item in the plural, and shows no list when only something Studio remembers changes', async () => {
    await open(proposal({ added: 1204 })); expect(text(screen.getByTestId('listed-items'))).toContain('1,204 of them are new.'); cleanup();
    await open(proposal({ rows: [], added: 0, writes: 'Nothing in a server file changes.' }, { fields: [] })); expect(screen.queryByTestId('listed-items')).toBeNull(); expect(text(screen.getByTestId('exact-change'))).toBe('Exact file changeNothing in a server file changes.');
  });
  it('shows its notes and warnings like every proposal', async () => {
    const all = await open(proposal({}, { notes: ['Left alone: DG_Knife.'], warnings: ['Look at this.'] })); expect(all).toContain('Left alone: DG_Knife.'); expect(all).toContain('Look at this.');
  });
});
