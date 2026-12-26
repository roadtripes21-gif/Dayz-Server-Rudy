// @vitest-environment jsdom
// Milestone 2, Goal 2: a plain item and the family of its colours can have one name ("Crate_02", and "Crate_02" in two colours). They are two rows, and a tick is for one of them.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, cleanup, waitFor } from '@testing-library/react';
import './wait';
import { CategoriesScreen } from '../src/sorting/CategoriesScreen';
import { bunches } from '../src/sorting/model';
import { setLeaveGuard } from '../src/shell/leaveGuard';
import { fakeQueue, fakeSorting, OWN, sortingData } from './m2-sorting-fixtures';

beforeEach(() => { window.location.hash = '#/sorting/categories'; });
afterEach(() => { setLeaveGuard(null); cleanup(); });
const twin = (items: string[]) => ({ path: OWN, name: 'Crate_02', differ: items.length > 1 ? 'colours' as const : null, category: 'clothes', group: 'hats', items }); const data = () => sortingData({ families: [], own: [twin(['Crate_02']), twin(['Crate_02_Black', 'Crate_02_Blue'])] });

describe('two of the map\'s own families with one name', () => {
  it('are told apart, in whatever order they come', () => { const keys = (d = data()) => bunches(d).map((b) => b.key); expect(new Set(keys()).size).toBe(2); const turned = data(); turned.own.reverse(); expect(keys(turned)).toEqual(keys().reverse()); });
  it('are ticked and moved one at a time', async () => {
    const queue = fakeQueue({ inFile: 0 }); render(<CategoriesScreen api={queue} sorting={fakeSorting(data())} />); fireEvent.click(within(await screen.findByRole('region', { name: 'clothes' })).getByRole('button', { name: 'Hats and masks' })); const panel = within(screen.getByRole('complementary', { name: 'The chosen subcategory' }));
    fireEvent.click(panel.getByRole('button', { name: 'Pick items' })); const boxes = () => panel.getAllByRole<HTMLInputElement>('checkbox'); expect(boxes()).toHaveLength(2); fireEvent.click(boxes()[0]!); expect(boxes().map((b) => b.checked)).toEqual([true, false]);
    fireEvent.change(panel.getByRole('combobox', { name: 'Where they go' }), { target: { value: 'vests' } }); fireEvent.click(panel.getByRole('button', { name: 'Move 1 item' })); await waitFor(() => expect(queue.sent).toHaveLength(1)); expect(queue.sent[0]).toMatchObject({ items: [{ file: OWN, names: ['Crate_02'] }] });
  });
});
