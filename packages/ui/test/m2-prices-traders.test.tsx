// @vitest-environment jsdom
// Milestone 2, Goal 5: both prices also stand on the Traders screen, in the column "Suggested" of the approved picture. MADE-UP prices.
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import './wait';
import { TradersScreen } from '../src/traders/TradersScreen';
import type { Proposal } from '../src/api';
import type { PricesApi } from '../src/prices/api';
import { category, newRow, priceRow, pricesData } from './m2-prices-fixtures';
import { priceProposal } from './proposal-fixtures';
import { fakeTradersApi } from './traders-fixtures';

afterEach(cleanup);
const show = async (get: PricesApi['get']) => {
  let asked = 0; render(<TradersScreen api={fakeTradersApi()} prices={{ get: () => { asked++; return get(); } }} />); await screen.findByTestId('trader-title'); expect(asked).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Open Demo_Rifles' })); return () => asked;
};
const first = () => screen.getAllByTestId(/^price-/)[0]!; const cell = () => first().lastElementChild!; const name = () => first().dataset.testid!.replace('price-', '');

describe('the column "Suggested" on Traders', () => {
  it('shows both prices once an item is on the screen, asks for them once, and marks more than three times apart', async () => {
    let answer!: () => void; const asked = await show(() => new Promise((r) => { answer = () => r(pricesData([category('Demo_Rifles', [priceRow(name().toUpperCase(), { theirs: 900, far: true })])])); }));
    expect(cell().textContent).toBe('…'); answer(); await waitFor(() => expect(cell().textContent).toBe("200 Studio's own900 brazzblood")); expect(cell().querySelector('.warntext')!.getAttribute('title')).toBe("4.5× Studio's own");
    expect(screen.getAllByTestId(/^price-/)[1]!.lastElementChild!.textContent).toBe('–'); // not in the answer
    for (const b of ['Close Demo_Rifles', 'Open Demo_Rifles']) fireEvent.click(screen.getByRole('button', { name: b })); expect(asked()).toBe(1); expect(cell().textContent).toContain('900');
  });
  it('an item that waits in a proposal of the page Trader prices is marked, so that it is not priced twice', async () => {
    const api = fakeTradersApi(); const waits: Proposal = { ...priceProposal('P-0077', 'x', 1, 2), kind: 'prices-chosen', request: { rows: [{ name: 'DEMO_FIXED', price: 5 }, { name: 'New_One', colours: ['Demo_Range'], price: 5 }] } };
    render(<TradersScreen api={{ ...api, listProposals: async () => [waits] }} prices={{ get: async () => pricesData([]) }} />); await screen.findByTestId('trader-title'); fireEvent.click(screen.getByRole('button', { name: 'Open Demo_Rifles' }));
    await screen.findAllByText('In Proposals: P-0077'); expect(screen.getAllByTestId(/^price-/).filter((r) => r.textContent!.includes('P-0077')).map((r) => r.dataset.testid)).toEqual(['price-demo_fixed', 'price-demo_range']);
  });
  it('a single item, which has more columns, has both under its price box', async () => {
    const api = fakeTradersApi(); const get = api.getTraders; api.getTraders = async () => (await get()).map((t) => ({ ...t, items: t.items.flatMap((i) => [i, { ...i, name: 'demo_orphan', raw: 'demo_orphan' }]) }));
    render(<TradersScreen api={api} prices={{ get: async () => pricesData([category('Demo_Rifles', ['demo_orphan'].map((n) => priceRow(n)))]) }} />); await screen.findByTestId('trader-title'); fireEvent.click(screen.getByRole('button', { name: 'Open Single items' }));
    const priced = await screen.findAllByText('brazzblood'); const cell = priced[0]!.closest('td')!; expect(cell.querySelector('input')).toBeTruthy(); expect(cell.textContent).toContain("200 Studio's own300 brazzblood");
    const table = screen.getByRole('table', { name: /^Single items/ }); const head = table.querySelectorAll('thead th').length; for (const tr of table.querySelectorAll('tbody tr:not(.subnote)')) expect(tr.children).toHaveLength(head);
  });
  it('only one price where only one side has it', async () => {
    await show(async () => pricesData([category('Demo_Rifles', [priceRow(name(), { theirs: null }), newRow('Not_Sold', 5)])])); await waitFor(() => expect(cell().textContent).toBe("200 Studio's own"));
  });
  it('when they cannot be worked out the screen says so and goes on working', async () => {
    await show(async () => { throw new Error('The list is broken.'); }); await waitFor(() => expect(cell().textContent).toBe('–')); expect(screen.getByRole('complementary', { name: 'Advisor' }).textContent).toContain('They could not be worked out: The list is broken. Prices can still be typed here.');
    expect((screen.getByLabelText(`New price for ${name()}`) as HTMLInputElement).disabled).toBe(false);
  });
});
