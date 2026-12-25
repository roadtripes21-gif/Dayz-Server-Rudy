// @vitest-environment jsdom
// Milestone 2, Goal 1: a later goal adds its screen from its own folder: the menu, the address and the leave warning then work without a change to App.tsx or Shell.tsx. And the drawing of the tier zones.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, cleanup, waitFor } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import type { StudioApi } from '../src/api';
import { kindLabel } from '../src/proposals/model';
import { SCREENS } from '../src/screens';
import type { PartScreen } from '../src/shell/partScreens';
import { ScreenButtons } from '../src/shell/ScreenButtons';
import { Shell } from '../src/shell/Shell';
import { setLeaveGuard } from '../src/shell/leaveGuard';
import { TierMap, tierColour, tierLabel, type TierGrid } from '../src/tier-map/TierMap';
import { fakeProposalApi } from './proposal-fixtures';

beforeEach(() => { window.location.hash = ''; });
afterEach(() => { setLeaveGuard(null); cleanup(); });

const made = (menu: PartScreen['menu'], href: PartScreen['href'], title: string, button?: PartScreen['button']): PartScreen =>
  ({ menu, href, button, Screen: ({ api }: { api: StudioApi }) => <Shell api={api} title={title} current={menu}><ScreenButtons menu={menu} href={href} /></Shell> });
const stock = made('Suggestions', '#/suggestions', 'Demo stock', { title: 'Loot on the map', about: 'How many' });
const prices = made('Suggestions', '#/suggestions/prices', 'Demo prices', { title: 'Trader prices', about: 'What they ask' });
const menu = () => within(screen.getByRole('navigation')).getAllByRole('listitem').map((li) => li.textContent?.replace(/\d+$/, '').trim());
const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const press = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('a screen of a later goal', () => {
  it('is in the menu at its own place once it exists, and only then', async () => {
    render(<App api={fakeProposalApi()} screens={[made('AI settings', '#/ai', 'x'), stock, made('Sorting', '#/sorting', 'x')]} />);
    expect(menu()).toEqual(['Home', 'Mods', 'Mod settings', 'Sorting', 'Suggestions', 'Proposals', 'Economy', 'Traders', 'History and backups', 'Export and Validate', 'AI settings']);
    cleanup(); render(<App api={fakeProposalApi()} screens={[stock]} />);
    expect(menu()).toEqual(['Home', 'Mods', 'Mod settings', 'Suggestions', 'Proposals', 'Economy', 'Traders', 'History and backups', 'Export and Validate']);
  });
  it('opens from the menu and at its own address, and is marked in the menu', async () => {
    render(<App api={fakeProposalApi()} screens={[stock]} />);
    fireEvent.click(within(screen.getByRole('navigation')).getByRole('link', { name: 'Suggestions' }));
    await waitFor(() => expect(title()).toBe('Demo stock'));
    expect(within(screen.getByRole('navigation')).getByText('Suggestions').closest('li')!.getAttribute('aria-current')).toBe('page');
    cleanup(); window.location.hash = '#/suggestions/prices'; render(<App api={fakeProposalApi()} screens={[stock, prices]} />);
    expect(title()).toBe('Demo prices');
    expect(within(screen.getByRole('navigation')).getByRole('link', { name: 'Suggestions' }).getAttribute('href')).toBe('#/suggestions');
  });
  it('two screens under one entry: the buttons go from one to the other', async () => {
    window.location.hash = '#/suggestions'; render(<App api={fakeProposalApi()} screens={[stock, prices]} />);
    expect(screen.getByRole('button', { name: /Loot on the map/ }).getAttribute('aria-pressed')).toBe('true');
    press(/Trader prices/);
    await waitFor(() => expect(title()).toBe('Demo prices'));
    expect(screen.getByRole('button', { name: /Trader prices/ }).getAttribute('aria-pressed')).toBe('true');
  });
  it('unsent work is asked about first, as everywhere', () => {
    const asked: string[] = [];
    window.location.hash = '#/suggestions'; render(<App api={fakeProposalApi()} screens={[stock, prices]} />);
    setLeaveGuard({ dirty: () => true, ask: (to) => { asked.push(to); } });
    press(/Loot on the map/); press(/Trader prices/);
    expect(asked).toEqual(['#/suggestions/prices']); expect(title()).toBe('Demo stock');
  });
  it('the menu has nothing that is not built, and no two screens have the same address', () => {
    expect(SCREENS.every((s) => typeof s.Screen === 'function')).toBe(true);
    expect(new Set(SCREENS.map((s) => s.href)).size).toBe(SCREENS.length);
  });
  it('its proposals stand under the filter they belong to', () => {
    expect(['sorting-tiers', 'stock-suggested', 'prices-chosen', 'types', 'types-percent', 'market-price', 'zone'].map(kindLabel)).toEqual(['Economy', 'Economy', 'Pricing', 'Economy', 'Economy', 'Pricing', 'Traders']);
  });
});

describe('the drawing of the tier zones', () => {
  const zones = [{ name: 'Tier1', index: 0, cells: 1, km2: 1 }, { name: 'Coast', index: 2, cells: 1, km2: 1 }];
  const grid: TierGrid = { columns: 4, rows: 2, runs: [[0, 1, -1, 1, 2, 2], [0, 4]], labels: [{ index: 0, column: 1, row: 1 }, { index: 2, column: 3, row: 0 }] };
  const part = (name: string) => document.querySelector(`path[data-zone="${name}"]`)!;
  it('draws each zone in its own colour from the rows of the grid, with its number or its name on it', () => {
    render(<TierMap zones={zones} grid={grid} size={200} />);
    expect(part('Tier1').getAttribute('d')).toBe('M0 0h1v1h-1zM0 1h4v1h-4z'); expect(part('Coast').getAttribute('d')).toBe('M2 0h2v1h-2z');
    expect(part('Tier1').getAttribute('fill')).toBe(tierColour(0)); expect(part('Coast').getAttribute('fill')).toBe(tierColour(2)); expect(tierColour(0)).not.toBe(tierColour(2));
    expect([...document.querySelectorAll('text')].map((t) => [t.textContent, t.getAttribute('x'), t.getAttribute('y')])).toEqual([['1', '1', '1'], ['Coast', '3', '0']]);
    const map = screen.getByRole('img', { name: 'The tier zones of the map' }); expect([map.getAttribute('width'), map.getAttribute('height')]).toEqual(['200', '100']);
  });
  it("lets an item's own zones stand out and dims the others", () => {
    render(<TierMap zones={zones} grid={grid} size={200} bright={new Set(['Coast'])} />);
    expect(part('Tier1').getAttribute('class')).toBe('dim'); expect(part('Coast').getAttribute('class')).toBeNull();
  });
  it('a map with more zones than colours starts again at the first colour', () => { expect(tierColour(9)).toBe(tierColour(0)); expect([tierLabel('Tier12'), tierLabel('Unique')]).toEqual(['12', 'Unique']); });
});
