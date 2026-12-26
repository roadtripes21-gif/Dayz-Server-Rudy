// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, beforeAll } from 'vitest';
import { render, screen, within, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import { fakeProposalApi } from './proposal-fixtures';
import { fakeEcoApi } from './eco-fixtures';

beforeEach(() => { window.location.hash = ''; });
beforeAll(() => { localStorage.setItem('studio.economy.mode.v1', 'advanced'); }); // E1: these tests are about the item list, which is now the Advanced view
afterEach(cleanup);

describe('navigation between the built screens', () => {
  it('opens Economy at #/economy and the Economy link in the navigation gets there', async () => {
    window.location.hash = '#/proposals';
    render(<App api={fakeEcoApi()} />);
    await screen.findByRole('heading', { level: 1, name: 'Review proposals' });
    fireEvent.click(within(screen.getByRole('navigation')).getByRole('link', { name: /Economy/ }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Economy: how much spawns'));
    await screen.findByTestId('item-Demo_Rifle');
    expect(within(screen.getByRole('navigation')).getByText('Economy').closest('li')!.getAttribute('aria-current')).toBe('page');
    expect(window.location.hash).toBe('#/economy');
  });
  it('opens Proposals at #/proposals and History at #/history, and falls back to Proposals', async () => {
    window.location.hash = '#/history';
    render(<App api={fakeProposalApi()} />);
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('History and backups');
    cleanup(); window.location.hash = '#/proposals';
    render(<App api={fakeProposalApi()} />);
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Review proposals');
    cleanup(); window.location.hash = '';
    render(<App api={fakeProposalApi()} />);
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Review proposals');
  });
  it('the Mods, Sorting, Suggestions, Proposals, Economy, Traders, History, Export and AI settings links in the navigation work; the rest are not links', async () => {
    window.location.hash = '#/proposals';
    render(<App api={fakeProposalApi()} />);
    await screen.findByTestId('proposal-P-0001');
    const nav = screen.getByRole('navigation');
    expect(within(nav).getAllByRole('link').map((a) => [a.textContent?.replace(/\d+$/, '').trim(), a.getAttribute('href')])).toEqual([['Mods', '#/mods'], ['Sorting', '#/sorting'], ['Suggestions', '#/suggestions/prices'], ['Proposals', '#/proposals'], ['Economy', '#/economy'], ['Traders', '#/traders'], ['History and backups', '#/history'], ['Export and Validate', '#/export'], ['AI settings', '#/ai']]);
    expect(within(nav).getByText('Proposals').closest('li')!.getAttribute('aria-current')).toBe('page');
    fireEvent.click(within(nav).getByRole('link', { name: /History and backups/ }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('History and backups'));
    expect(within(screen.getByRole('navigation')).getByText('History and backups').closest('li')!.getAttribute('aria-current')).toBe('page');
    await act(async () => { window.location.hash = '#/proposals'; window.dispatchEvent(new HashChangeEvent('hashchange')); });
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Review proposals'));
  });
  it('the Proposals badge counts open proposals (pending and approved) and follows the screen', async () => {
    window.location.hash = '#/proposals';
    render(<App api={fakeProposalApi()} />);
    await screen.findByTestId('proposal-P-0001');
    expect(screen.getByTestId('proposal-badge').textContent).toBe('6'); // 5 pending-like + 1 approved; stale is not counted
  });
});
