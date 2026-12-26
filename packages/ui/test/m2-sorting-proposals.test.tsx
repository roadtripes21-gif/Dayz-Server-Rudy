// @vitest-environment jsdom
// Goal 2 of milestone 2: how a proposal of the Sorting screen reads on Proposals, and what History says before a restore that takes sorting back. Made-up data.
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import './wait';
import { ProposalsScreen } from '../src/proposals/ProposalsScreen';
import { basisLabel, changeText, kindLabel, sortedItems, titleOf } from '../src/proposals/model';
import { restoreSentence } from '../src/history/model';
import type { Proposal } from '../src/api';
import { preview } from './fixtures';
import { fakeQueue, GEAR, GUNS } from './m2-sorting-fixtures';

afterEach(cleanup);
const field = (path: string, item: string, name: string, before: string, after: string) => ({ path, item, field: name, before, after });
const sorting = (o: object, fields: ReturnType<typeof field>[] = []): Proposal => ({
  id: 'P-0001', kind: 'sorting-items', status: 'pending', summary: 'Sorting Demo Guns: x', request: { kind: 'sorting-items' }, revision: 'r1', requiresConfirmation: false, confirmed: false, batch: null, conflictsWith: [], createdAt: '', updatedAt: '',
  preview: { fields, bytes: [], notes: [], warnings: [], sorting: { title: 'Sorting: Demo Guns', change: '2 items in the file, 1 item in Studio only', suggested: true, rows: 2, inFile: 2, inStudio: 1, ...o } } as unknown as Proposal['preview'],
});
const FIELDS = [field(GUNS, 'DG_Rifle', 'category', 'tools', 'weapons'), field(GUNS, 'DG_Rifle', 'tiers', 'tier1', 'Tier1 Tier2'), field(GEAR, 'DG_Rifle', 'tiers', '', 'Tier3')];
const text = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();
async function open(p: Proposal) { render(<ProposalsScreen api={fakeQueue({ waiting: [p] })} />); await screen.findByTestId('proposal-P-0001'); return text(document.body); }

describe('a proposal of the Sorting screen', () => {
  it('says what it is in one line, and whether Studio suggested it or the owner chose it', () => {
    expect([titleOf(sorting({})), kindLabel('sorting-items'), basisLabel(sorting({})), basisLabel(sorting({ suggested: false })), changeText(sorting({}))]).toEqual(['Sorting: Demo Guns', 'Economy', 'Suggested', 'Manual', '2 items in the file, 1 item in Studio only']);
  });
  it('gives each item of each file one row: what the file says now, then what it will say', () => {
    expect(sortedItems(sorting({}, FIELDS))).toEqual([{ item: 'DG_Rifle', category: 'tools → weapons', tiers: 'tier1 → Tier1 Tier2' }, { item: 'DG_Rifle', category: null, tiers: '(none) → Tier3' }]);
  });
  it('shows those rows, that nothing else changes in the file, and what each suggestion rests on', async () => {
    const all = await open(sorting({}, FIELDS)); const table = within(screen.getByTestId('sorted-items')).getAllByRole('row').map((r) => within(r).queryAllByRole('cell').map(text));
    expect(table).toEqual([[], ['DG_Rifle', 'tools → weapons', 'tier1 → Tier1 Tier2'], ['DG_Rifle', 'stays', '(none) → Tier3']]);
    expect(all).toContain('Only the category and tier lines of the items in the list above. Nothing else in the file changes.'); expect(all).toContain('You ticked these on the Sorting screen, as Studio suggested them.');
  });
  it('says how many Claude suggested, and how many of those he changed', async () => {
    expect(await open(sorting({ byAi: 2, changedAi: 0 }))).toContain('Claude suggested 2 of the 2 families, with its sources there.'); expect(text(document.body)).not.toContain('You changed'); cleanup();
    expect(await open(sorting({ byAi: 2, changedAi: 1 }))).toContain('with its sources there. You changed 1 of those.'); cleanup(); expect(await open(sorting({ suggested: false, rows: 1, byAi: 1, changedAi: 1 }))).toContain('You chose this on the Sorting screen. Claude suggested 1 of the 1 family, with its sources there. You changed what it said.');
  });
  it('says so when it changes no file, and when the owner chose it himself', async () => {
    const all = await open(sorting({ suggested: false, inFile: 0 })); expect(screen.queryByTestId('sorted-items')).toBeNull(); expect(all).toContain('Nothing in a server file changes. Studio only remembers what you chose.'); expect(all).toContain('You chose this on the Sorting screen. No AI was used.');
  });
});

describe('before a restore', () => {
  it('says that what is sorted in Studio only goes back too, also when no file changes', () => {
    const back = 'What you sorted in Studio only (subcategories, and items whose entry in the file stays as it is) goes back to how it was then.'; const none = [{ batch: 'B-0002', summary: 'x', entryCount: 0 }];
    expect(restoreSentence(preview({ sorting: true, undone: none } as object), 'B-0002')).toBe(back); expect(restoreSentence(preview({ undone: none }), 'B-0002')).toBe('');
  });
});
