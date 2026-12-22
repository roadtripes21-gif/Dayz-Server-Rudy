// @vitest-environment jsdom
// E1 (mock-up 11): a category percentage on the Proposals screen. SYNTHETIC data.
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, within, cleanup } from '@testing-library/react';
import './wait';
import { ProposalsScreen } from '../src/proposals/ProposalsScreen';
import { basisLabel, changeText, groupNotes, kindLabel, titleOf } from '../src/proposals/model';
import type { Proposal } from '../src/api';
import { fakeApi } from './fixtures';

afterEach(cleanup);
const path = 'server-copy/x/db/types.xml';
const f = (item: string, field: string, before: number, after: number) => ({ path, item, field, before, after });
const p = (): Proposal => ({
  id: 'P-0003', kind: 'types-percent', status: 'pending', summary: 'demo: 125% (2 items)', request: { kind: 'types-percent', file: path, category: 'demo', percent: 125 },
  preview: { fields: [f('Demo_A', 'nominal', 20, 25), f('Demo_A', 'min', 10, 13), f('Demo_B', 'nominal', 1000, 1250)], bytes: [], notes: [], warnings: [],
    group: { category: 'demo', percent: 125, items: 2, before: 1020, after: 1275, zeros: 3, unchanged: 1, locked: ['Demo_L'], excepted: ['a', 'b', 'c', 'd', 'e', 'f'], overLimit: [{ name: 'Demo_H', wouldBe: 1125 }] } },
  revision: 'r1', requiresConfirmation: false, confirmed: false, batch: null, conflictsWith: [], createdAt: '', updatedAt: '',
});

describe('a category percentage on Proposals', () => {
  it('says what it is in one line', () => {
    expect([titleOf(p()), kindLabel('types-percent'), basisLabel(p()), changeText(p())]).toEqual(['demo: 125%', 'Economy', 'Arithmetic', '2 items, nominal total 1,020 → 1,275']);
    const none = p(); none.preview.group!.category = null;
    expect(titleOf(none)).toBe('No category: 125%');
  });
  it('names what it leaves alone, a long list cut to five', () => {
    expect(groupNotes(p().preview.group!)).toEqual([
      '1 too small to go lower (rounded up, they stay the same).', '3 at 0 stay 0.', 'Locked, so left alone: Demo_L.',
      'Left out when this was made (set by hand, or in another proposal): a, b, c, d, e and 1 more.', 'Left alone because they would go above 999: Demo_H (1,125).',
    ]);
  });
  it('lists every item it changes, and does not repeat hundreds of numbers under Exact file change', async () => {
    render(<ProposalsScreen api={fakeApi({ listProposals: async () => [p()] })} />);
    const list = within(await screen.findByTestId('group-items'));
    expect(list.getAllByRole('row').slice(1).map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent))).toEqual([['Demo_A', '20 → 25', '10 → 13'], ['Demo_B', '1000 → 1250', 'stays']]);
    expect(screen.getByTestId('exact-change').textContent).toContain('Only the 3 numbers in the list above. Nothing else in the file changes.');
    expect(screen.getByLabelText('Select demo: 125% (P-0003)')).toBeTruthy();
  });
});
