// @vitest-environment jsdom
// Codex X-3 and X-6 of 26 December 2026, on the screens. Proposals says each thing the owner decides, also where no file changes; an item with a tier that is no place on the map asks for its tiers. Made-up data.
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import './wait';
import { ProposalsScreen } from '../src/proposals/ProposalsScreen';
import type { Proposal } from '../src/api';
import type { SortedRow } from '../src/sorting/api';
import { effect } from '../src/sorting/model';
import { SortScreen } from '../src/sorting/SortScreen';
import { fakeQueue, fakeSorting, family, GEAR, GUNS, row, sortingData, whyOf } from './m2-sorting-fixtures';

afterEach(cleanup);
const text = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();
const line = (names: string[], o: Partial<SortedRow> = {}): SortedRow => ({ path: GUNS, names, category: { before: 'tools', after: 'weapons' }, group: { before: '', after: 'Rifles' }, tiers: { before: ['Tier1'], after: ['Tier1', 'Tier2'] }, only: null, ...o });
const proposal = (sorted: SortedRow[], inFile = 0): Proposal => ({
  id: 'P-0001', kind: 'sorting-items', status: 'pending', summary: 'x', request: { kind: 'sorting-items' }, revision: 'r1', requiresConfirmation: false, confirmed: false, batch: null, conflictsWith: [], createdAt: '', updatedAt: '',
  preview: { fields: Array.from({ length: inFile }, (_, k) => ({ path: GUNS, item: `x${k}`, field: 'tiers', before: '', after: '' })), bytes: [], notes: [], warnings: [], sorting: { title: 'Sorting: Demo Guns', change: 'x', suggested: true, rows: 1, inFile, inStudio: 1 }, sorted } as unknown as Proposal['preview'],
});
async function open(p: Proposal) { render(<ProposalsScreen api={fakeQueue({ waiting: [p] })} />); await screen.findByTestId('proposal-P-0001'); return text(document.body); }
/** The rows of a table: each cell with the small lines in it. */
const table = (id: string) => within(screen.getByTestId(id)).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map(text));

describe('a sorting proposal says each thing it decides', () => {
  it('an item in Studio only is there with its category, subcategory and tiers, and why its file stays as it is', async () => {
    const all = await open(proposal([line(['DG_Boots'], { only: 'no stock', tiers: { before: ['Tier2'], after: ['Tier3'] } }), line(['DG_Cap'], { only: 'not a place', category: { before: null, after: 'clothes' }, tiers: { before: ['Unique'], after: ['Tier1'] } }), line(['DG_Odd'], { only: 'layout' }), line(['DG_Same_A', 'DG_Same_B'], { only: 'the same', category: { before: 'weapons', after: 'weapons' }, group: { before: 'Optics', after: '' }, tiers: { before: ['Tier2', 'Tier1'], after: ['Tier1', 'Tier2'] } })]));
    expect(table('sorted-in-studio')).toEqual([
      ['DG_BootsNo stock yet', 'tools → weaponsSubcategory: none → Rifles', 'Tier2 → Tier3'], ['DG_CapIts tier in the file is no place on the map', 'none → clothesSubcategory: none → Rifles', 'Unique → Tier1'], ['DG_OddIts entry has an unusual layout', 'tools → weaponsSubcategory: none → Rifles', 'Tier1 → Tier1 Tier2'],
      ['DG_Same_AIts file says this already', 'weapons (as now)Subcategory: Optics → none', 'Tier1 Tier2 (as now)'], ['DG_Same_BIts file says this already', 'weapons (as now)Subcategory: Optics → none', 'Tier1 Tier2 (as now)'],
    ]);
    expect(screen.queryByTestId('sorted-items')).toBeNull(); expect(all).toContain('Items sorted in Studio only'); expect(all).toContain('Nothing in a server file changes. Studio only remembers what you chose.');
  });
  it('what goes into the file and what stays in Studio are two lists, and it says which of them changes the file', async () => {
    const all = await open(proposal([line(['DG_Rifle']), line(['DG_Vest'], { path: GEAR, category: { before: 'clothes', after: null }, group: { before: 'Vests', after: 'Vests' } }), line(['DG_Boots'], { only: 'no stock', tiers: { before: ['Tier2'], after: null } })], 2));
    expect(table('sorted-items')).toEqual([[`DG_Rifle${GUNS}`, 'tools → weaponsSubcategory: none → Rifles', 'Tier1 → Tier1 Tier2'], [`DG_Vest${GEAR}`, 'left as it is', 'Tier1 → Tier1 Tier2']]); expect(table('sorted-in-studio')).toEqual([['DG_BootsNo stock yet', 'tools → weaponsSubcategory: none → Rifles', 'left as it is']]);
    expect(all).toContain('Only the category and tier lines of the items under "Items it changes in the file". Nothing else in the file changes.');
  });
  it('with only changes in the file it says so as before', async () => { expect(await open(proposal([line(['DG_Rifle'])], 1))).toContain('Only the category and tier lines of the items in the list above.'); expect(screen.queryByTestId('sorted-in-studio')).toBeNull(); expect(table('sorted-items')[0]![0]).toBe('DG_Rifle'); });
});

describe('an item with a tier that is no place on the map', () => {
  const special = (o = {}) => family('DV_Rare', { path: GEAR, mod: 'Demo Gear', category: 'clothes', group: 'vests', tiers: null, tiersSure: 'unknown', sure: 'unknown', how: 'special', based: null, note: 'Unique', now: [row(['DV_Rare'], { category: 'clothes', tiers: ['Unique'], aside: 'not a place', ...o })] });
  it('counts for the file only when it has stock and the owner picked its tiers himself', () => {
    const c = { category: 'clothes', group: 'vests', tiers: ['Tier1'] }; const of = (o: object, choice = c, own = true) => effect(special(o), choice, own).inFile;
    expect([of({}), of({}, c, false), of({}, { ...c, tiers: null as never }), of({}, { ...c, tiers: [] }), of({ spawns: false }), of({ aside: 'layout' }), of({ aside: 'no stock', spawns: false })]).toEqual([1, 0, 0, 0, 0, 0, 0]);
  });
  it('says in "Why?" that Studio used neither its parent nor the closest item, and asks for the tiers until some are chosen, also when he approved the rest', async () => {
    const why = async () => whyOf({ item: 'DV_Rare', parent: { name: 'GameVest', used: false, note: 'used this' } }); render(<SortScreen api={fakeQueue()} sorting={fakeSorting(sortingData({ families: [special({}), { ...special({}), id: 'x|DV_Other', name: 'DV_Other', how: 'yours', approved: 'all', note: null }] }), { why })} />);
    await screen.findByText('What Studio tried'); const panel = text(screen.getByRole('complementary', { name: 'Why?' })); expect(panel).not.toContain('used this'); expect(panel).toContain('Unique is no place on the map, so Studio suggests no tiers. You say where it goes.'); expect(screen.getAllByText('pick them')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'DV_Other' })); await waitFor(() => expect(text(screen.getByRole('complementary', { name: 'Why?' }))).toContain('DV_Other')); expect(text(screen.getByRole('complementary', { name: 'Why?' }))).not.toContain('used this');
  });
  it('asks for its tiers on the screen, and says it goes into the file once they are picked', async () => {
    render(<SortScreen api={fakeQueue()} sorting={fakeSorting(sortingData({ families: [special()] }))} />); const tr = await screen.findByTestId('family');
    expect(text(tr)).toContain('pick them'); expect(text(tr)).toContain('Unique is no place on the mapIt has stock, so you say where it goes'); fireEvent.click(within(tr).getByRole('button', { name: 'Tier2' }));
    expect(text(screen.getByTestId('ticked-line'))).toContain('1 in your files, 0 only in Studio'); expect(text(screen.getByTestId('family'))).not.toContain('pick them');
  });
});
