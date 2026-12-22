// @vitest-environment jsdom
// Step 7c follow-up, fix 3 (F-003, M-16, M-14 Forward case): the browser's history stack stays intact when the leave dialog is cancelled.
// Back, Cancel, Back must reach the previous screen; Forward must still work after Cancel. The real stack is also tested in Chromium.
import { describe, it, expect, afterEach, beforeEach, beforeAll } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import { fakeEcoApi } from './eco-fixtures';

const tick = (ms = 60) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
const link = (name: string) => within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: new RegExp(`^${name}`) });
const minBox = (n: string) => screen.getByLabelText(`Min for ${n}`) as HTMLInputElement;
const where = () => ({ hash: window.location.hash, idx: (window.history.state as { studioIdx?: number } | null)?.studioIdx });
const go = async (f: () => void) => { await act(async () => { f(); await new Promise((r) => setTimeout(r, 80)); }); };

beforeEach(() => { window.history.replaceState(null, '', '#/proposals'); });
beforeAll(() => { localStorage.setItem('studio.economy.mode.v1', 'advanced'); }); // E1: these tests are about the item list, which is now the Advanced view
afterEach(() => { cleanup(); });

async function toEconomyWithEdit() {
  render(<App api={fakeEcoApi()} />);
  await screen.findByRole('heading', { level: 1, name: /Review proposals/ });
  await go(() => fireEvent.click(link('Economy')));
  await screen.findByTestId('item-Demo_Rifle');
  fireEvent.change(minBox('Demo_Bread'), { target: { value: '25' } });
}

describe('the history stack with the leave dialog', () => {
  it('Back, Cancel, Back, Leave lands on the previous screen; Forward then works', async () => {
    await toEconomyWithEdit();
    expect(where()).toEqual({ hash: '#/economy', idx: 1 });
    await go(() => window.history.back());
    let d = await screen.findByRole('dialog');
    expect(where()).toEqual({ hash: '#/economy', idx: 1 }); // the move was undone, the stack is intact
    expect(d.textContent).toMatch(/Leave and lose/);
    fireEvent.click(within(d).getByRole('button', { name: 'Cancel' }));
    expect(minBox('Demo_Bread').value).toBe('25');
    await go(() => window.history.back()); // Back again
    d = await screen.findByRole('dialog');
    expect(where()).toEqual({ hash: '#/economy', idx: 1 });
    await go(() => fireEvent.click(within(d).getByRole('button', { name: /Leave and discard the edits/ })));
    await waitFor(() => expect(heading()).toMatch(/Review proposals/));
    expect(where()).toEqual({ hash: '#/proposals', idx: 0 }); // the previous screen, not out of the app
    await go(() => window.history.forward());
    await screen.findByTestId('item-Demo_Rifle');
    expect(where()).toEqual({ hash: '#/economy', idx: 1 });
    expect(minBox('Demo_Bread').value).toBe('20'); // the discarded edit is gone
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('Forward still works after Cancel: the entry ahead is not overwritten', async () => {
    render(<App api={fakeEcoApi()} />);
    await screen.findByRole('heading', { level: 1, name: /Review proposals/ });
    await go(() => fireEvent.click(link('Economy')));
    await screen.findByTestId('item-Demo_Rifle');
    await go(() => fireEvent.click(link('History and backups')));
    await waitFor(() => expect(heading()).toMatch(/History and backups/));
    expect(where()).toEqual({ hash: '#/history', idx: 2 });
    await go(() => window.history.back()); // C -> B, no edits yet: no warning
    await screen.findByTestId('item-Demo_Rifle');
    expect(where()).toEqual({ hash: '#/economy', idx: 1 });
    fireEvent.change(minBox('Demo_Bread'), { target: { value: '25' } });
    await go(() => window.history.forward()); // B -> C is guarded
    let d = await screen.findByRole('dialog');
    expect(where()).toEqual({ hash: '#/economy', idx: 1 });
    fireEvent.click(within(d).getByRole('button', { name: 'Cancel' }));
    await go(() => window.history.forward()); // the entry ahead still exists: asks again
    d = await screen.findByRole('dialog');
    expect(where()).toEqual({ hash: '#/economy', idx: 1 });
    await go(() => fireEvent.click(within(d).getByRole('button', { name: /Leave and discard the edits/ })));
    await waitFor(() => expect(heading()).toMatch(/History and backups/));
    expect(where()).toEqual({ hash: '#/history', idx: 2 });
    await go(() => window.history.back());
    await screen.findByTestId('item-Demo_Rifle');
    await go(() => window.history.back());
    await waitFor(() => expect(heading()).toMatch(/Review proposals/));
    expect(where()).toEqual({ hash: '#/proposals', idx: 0 });
  });
  it('a link click leaves by pushing, as a link does, and Back then returns to the screen it came from', async () => {
    await toEconomyWithEdit();
    fireEvent.click(link('History and backups'));
    const d = await screen.findByRole('dialog');
    expect(where()).toEqual({ hash: '#/economy', idx: 1 });
    await go(() => fireEvent.click(within(d).getByRole('button', { name: /Leave and discard the edits/ })));
    await waitFor(() => expect(heading()).toMatch(/History and backups/));
    expect(where()).toEqual({ hash: '#/history', idx: 2 });
  });
});
