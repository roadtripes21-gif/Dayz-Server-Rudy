// @vitest-environment jsdom
// Step T2 (DV-058, control-trace row 45): "Show filters / Hide filters" on Economy. Folded by default; remembers open or folded and the
// Group, Tier and Usage choice per types file (also after a reload); opens by itself when a filter is on; names that are gone are dropped.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, cleanup, act, waitFor } from '@testing-library/react';
import './wait';
import { EconomyScreen } from '../src/economy/EconomyScreen';
import { fakeEcoApi, typesData, FILE } from './eco-fixtures';
import { FILTER_MEMORY_KEY } from '../src/economy/filterMemory';

const MOD = 'server-copy/mods/X/x_types.xml';
beforeEach(() => { localStorage.clear(); localStorage.setItem('studio.economy.mode.v1', 'advanced'); }); // E1: these tests are about the item list, which is now the Advanced view
afterEach(cleanup);
const two = () => {
  const other = typesData(); other.path = MOD; other.entries = [{ ...other.entries[0]!, name: 'Mod_Thing' }];
  return fakeEcoApi({
    listTypesFiles: async () => [{ path: FILE, kind: 'types', ok: true, issues: [] }, { path: MOD, kind: 'types', ok: true, issues: [] }],
    getTypes: async (f) => (f === FILE ? typesData() : other),
  });
};
// the remembered choice is put back right after the items arrive: let React finish that before looking
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const show = async (api = two()) => { const r = render(<EconomyScreen api={api} />); await screen.findAllByTestId(/^item-/); await settle(); return r; };
const toggle = () => screen.getByRole('button', { name: /^(Show|Hide) filters$/ });
const groupRow = (name: string) => screen.queryByRole('group', { name });
const chip = (group: string, label: RegExp | string) => within(screen.getByRole('group', { name: group })).getByRole('button', { name: label });
const bar = () => screen.getByTestId('filter-summary');
const shown = () => screen.getAllByTestId(/^item-/).map((n) => n.getAttribute('data-testid')!.slice(5));
const reload = async (api = two()) => { cleanup(); return show(api); };

describe('Economy: Show filters / Hide filters (DV-058)', () => {
  it('is folded by default: the bar says Group All, Tier All, Usage All, the count line and Search stay visible, the chip rows are hidden', async () => {
    await show();
    expect(toggle().textContent).toBe('Show filters');
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    for (const g of ['Group', 'Tier', 'Usage']) expect(groupRow(g)).toBeNull();
    expect(bar().textContent).toContain('GroupAll');
    expect(bar().textContent).toContain('TierAll');
    expect(bar().textContent).toContain('UsageAll');
    expect(screen.getByText(/^Showing 13 of 13 items\./)).toBeTruthy();
    expect(screen.getByRole('searchbox', { name: 'Search items by name' })).toBeTruthy();
  });
  it('Show filters opens the three chip rows; Hide filters folds them again; no filter changes either way', async () => {
    await show();
    fireEvent.click(toggle());
    expect(toggle().textContent).toBe('Hide filters');
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    for (const g of ['Group', 'Tier', 'Usage']) expect(groupRow(g)).toBeTruthy();
    fireEvent.click(chip('Tier', /^Unique$/));
    const filtered = shown();
    fireEvent.click(toggle());
    expect(toggle().textContent).toBe('Show filters');
    expect(groupRow('Tier')).toBeNull();
    expect(shown()).toEqual(filtered); // folding changes nothing about the filter
    expect(bar().textContent).toContain('TierUnique');
  });
  it('the folded bar shows the chosen group by its label', async () => {
    await show();
    fireEvent.click(toggle());
    fireEvent.click(chip('Group', /^weapons/));
    fireEvent.click(toggle());
    expect(bar().textContent).toContain('Groupweapons');
  });
  it('remembers open or folded and the chosen filters after a reload, for that types file', async () => {
    await show();
    fireEvent.click(toggle());
    fireEvent.click(chip('Group', /^food/));
    fireEvent.click(chip('Usage', /^Town$/));
    const before = shown();
    await reload();
    expect(toggle().textContent).toBe('Hide filters');
    expect(chip('Group', /^food/).getAttribute('aria-pressed')).toBe('true');
    expect(chip('Usage', /^Town$/).getAttribute('aria-pressed')).toBe('true');
    expect(shown()).toEqual(before);
  });
  it('the remembered choice is already in place when the items first appear, so a click straight after loading is never undone', async () => {
    localStorage.setItem(FILTER_MEMORY_KEY, JSON.stringify({ files: { [FILE]: { open: true, group: 'All', tier: 'All', usage: 'All' } } }));
    let seen: string | null = null;
    const watch = new MutationObserver(() => {
      if (seen === null && document.querySelector('[data-testid^="item-"]')) seen = toggle().textContent;
    });
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    render(<EconomyScreen api={two()} />);
    await screen.findAllByTestId(/^item-/);
    watch.disconnect();
    expect(seen).toBe('Hide filters');
  });
  it('a folded choice is remembered too (no filter on)', async () => {
    await show();
    fireEvent.click(toggle());
    fireEvent.click(toggle());
    await reload();
    expect(toggle().textContent).toBe('Show filters');
  });
  it('opens by itself when a remembered filter is on, even if it was folded', async () => {
    await show();
    fireEvent.click(toggle());
    fireEvent.click(chip('Tier', /^Tier1$/));
    fireEvent.click(toggle()); // folded with a filter on
    await reload();
    expect(toggle().textContent).toBe('Hide filters');
    expect(chip('Tier', /^Tier1$/).getAttribute('aria-pressed')).toBe('true');
  });
  it('each types file keeps its own choice', async () => {
    await show();
    fireEvent.click(toggle());
    fireEvent.click(chip('Tier', /^Unique$/));
    fireEvent.change(screen.getByLabelText('Types file'), { target: { value: MOD } });
    await screen.findByTestId('item-Mod_Thing');
    await settle();
    expect(toggle().textContent).toBe('Show filters'); // the other file has nothing remembered
    expect(bar().textContent).toContain('TierAll');
    fireEvent.change(screen.getByLabelText('Types file'), { target: { value: FILE } });
    await screen.findAllByTestId(/^item-/);
    await settle();
    expect(toggle().textContent).toBe('Hide filters');
    expect(chip('Tier', /^Unique$/).getAttribute('aria-pressed')).toBe('true');
  });
  it('a remembered name that the file no longer has is dropped (All), the others are kept', async () => {
    localStorage.setItem(FILTER_MEMORY_KEY, JSON.stringify({ files: { [FILE]: { open: false, group: 'c:gone', tier: 'Tier9', usage: 'Farm' } } }));
    await show();
    expect(toggle().textContent).toBe('Hide filters'); // Usage Farm is still on, so it opens
    expect(chip('Group', /^All/).getAttribute('aria-pressed')).toBe('true');
    expect(chip('Tier', /^All$/).getAttribute('aria-pressed')).toBe('true');
    expect(chip('Usage', /^Farm$/).getAttribute('aria-pressed')).toBe('true');
  });
  it('corrupt stored data is ignored: folded, all filters All, no error shown', async () => {
    localStorage.setItem(FILTER_MEMORY_KEY, '{not json');
    await show();
    expect(toggle().textContent).toBe('Show filters');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(shown()).toHaveLength(13);
  });
  it('search text is not remembered', async () => {
    await show();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search items by name' }), { target: { value: 'Rifle' } });
    await reload();
    expect((screen.getByRole('searchbox', { name: 'Search items by name' }) as HTMLInputElement).value).toBe('');
    expect(localStorage.getItem(FILTER_MEMORY_KEY) ?? '').not.toContain('Rifle');
  });
});

describe('X-7 (Codex, block 1): a restored filter, an unsent edit and a filter that would hide it, then Send', () => {
  it('the edited row stays on screen with the note through fold and reopen, and Send sends exactly that edit for that file', async () => {
    await show();
    fireEvent.click(toggle());
    fireEvent.click(chip('Group', /^food/));
    const api = two();
    await reload(api); // the food filter comes back
    expect(chip('Group', /^food/).getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(within(screen.getByTestId('item-Demo_Bread')).getByLabelText('Min for Demo_Bread'), { target: { value: '25' } });
    fireEvent.click(chip('Group', /^weapons/));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search items by name' }), { target: { value: 'Rifle' } });
    fireEvent.click(toggle()); // fold
    fireEvent.click(toggle()); // reopen
    expect(shown()).toContain('Demo_Bread');
    expect(screen.getByTestId('kept-note').textContent).toBe('1 shown only because of unsent edits.');
    const send = screen.getByRole('button', { name: 'Send 1 change to Proposals' }) as HTMLButtonElement;
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    await waitFor(() => expect(api.made).toHaveLength(1));
    expect(api.made).toEqual([{ kind: 'types', file: FILE, name: 'Demo_Bread', min: 25 }]);
  });
});
