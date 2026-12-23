// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, within, cleanup } from '@testing-library/react';
import './wait';
import { Shell } from '../src/shell/Shell';
import { fakeApi } from './fixtures';

afterEach(cleanup);
describe('app shell (v0.8 navigation and header)', () => {
  it('shows the navigation, marks History active, and the open-proposal count', async () => {
    render(<Shell api={fakeApi()} title="History and backups"><div>body</div></Shell>);
    const nav = screen.getByRole('navigation');
    const names = within(nav).getAllByRole('listitem').map((li) => li.textContent?.replace(/\d+$/, '').trim());
    expect(names).toEqual(['Home', 'Mods', 'Mod settings', 'Proposals', 'Economy', 'Traders', 'History and backups', 'Export and Validate']);
    expect(within(nav).getByText('History and backups').closest('li')!.getAttribute('aria-current')).toBe('page');
    expect((await within(nav).findByTestId('proposal-badge')).textContent).toBe('2');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('History and backups');
  });
  it('only the built screens (Mods, Proposals, Economy, Traders, History, Export) are links; the rest are shown but not clickable', () => {
    render(<Shell api={fakeApi()} title="History and backups"><div /></Shell>);
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['#/mods', '#/proposals', '#/economy', '#/traders', '#/history', '#/export']);
    expect(screen.getByText('Mod settings').closest('li')!.getAttribute('aria-disabled')).toBe('true');
  });
  it('shows the AI spend widget from the service (no AI in M1: 0.00 of 20.00)', async () => {
    render(<Shell api={fakeApi()} title="x"><div /></Shell>);
    expect(await screen.findByText('£0.00 of £20.00')).toBeTruthy();
  });
});
