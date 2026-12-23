// @vitest-environment jsdom
// E1 (mock-ups 10 and 11): the Economy "Simple" view, a percentage per category. SYNTHETIC data (eco-fixtures).
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import './wait';
import { EconomyScreen } from '../src/economy/EconomyScreen';
import type { Proposal } from '../src/api';
import { getLeaveGuard } from '../src/shell/leaveGuard';
import { fakeEcoApi, typesData, FILE } from './eco-fixtures';

afterEach(cleanup);
beforeEach(() => { localStorage.clear(); });
const data = () => { const d = typesData(); d.entries.push({ ...d.entries[0]!, name: 'Demo_Rare', nominal: 1, min: 1 }, { ...d.entries[0]!, name: 'Demo_Many', nominal: 900, min: 100 }); return d; };
const show = async (api = fakeEcoApi(undefined, data())) => { render(<EconomyScreen api={api} />); await screen.findByTestId('category-weapons'); return api; };
const cat = (l: string) => within(screen.getByTestId(`category-${l}`));
const pct = (l: string) => cat(l).getByLabelText(`Percentage for ${l}`) as HTMLInputElement;
const slider = (l: string) => cat(l).getByLabelText(`Slider for ${l}`) as HTMLInputElement;
const type = (el: HTMLElement, v: string) => fireEvent.change(el, { target: { value: v } });
const row = (n: string) => within(screen.getByTestId(`simple-${n}`));
const nom = (n: string) => row(n).getByLabelText(`New nominal for ${n}`) as HTMLInputElement;
const min = (n: string) => row(n).getByLabelText(`New min for ${n}`) as HTMLInputElement;
const line = (l: string) => screen.getByTestId(`category-${l}`).textContent!;
const sendBtn = () => screen.getByRole('button', { name: /^Send .*to Proposals$/ }) as HTMLButtonElement;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const proposal = (o: Partial<Proposal>): Proposal => ({ id: 'P-0007', kind: 'types', status: 'pending', summary: '', request: { file: FILE }, preview: { fields: [], bytes: [], notes: [], warnings: [] }, revision: 'r1', requiresConfirmation: false, confirmed: false, batch: null, conflictsWith: [], createdAt: '', updatedAt: '', ...o });

describe('Economy Simple: categories', () => {
  it('opens first, with one row for every category in the file, the undefined ones by name, and nothing to send', async () => {
    await show();
    expect(screen.getAllByTestId(/^category-/).map((e) => e.getAttribute('data-testid'))).toEqual(['category-weapons', 'category-food', 'category-tools', 'category-vehiclesparts', 'category-No category']);
    expect(pct('weapons').value).toBe('100');
    expect(line('weapons')).toContain('921');
    expect(line('weapons')).toContain('unchanged');
    expect(sendBtn().disabled).toBe(true);
    expect((screen.getByRole('button', { name: /^Intermediate/ }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('after switching to another types file the same percentage is worked out on THAT file\'s numbers (Codex X-3)', async () => {
    const other = typesData(); other.path = 'server-copy/mods/X/types.xml'; other.entries = [{ ...other.entries[0]!, nominal: 40 }];
    await show(fakeEcoApi({ listTypesFiles: async () => [{ path: FILE }, { path: other.path }] as any, getTypes: async (f: string) => (f === FILE ? typesData() : other) }));
    type(pct('weapons'), '125'); type(pct('weapons'), '100');
    type(screen.getByLabelText('Types file'), other.path); await settle();
    type(pct('weapons'), '125');
    expect(nom('Demo_Rifle').value).toBe('50');
  });
  it('a percentage moves only its own category; the slider and the box are one number', async () => {
    await show();
    type(pct('weapons'), '110');
    expect(slider('weapons').value).toBe('110');
    expect(line('weapons')).toContain('921 → 1,014');
    expect(line('weapons')).toContain('3 items change, 1 at 0 stay 0');
    expect(line('food')).toContain('unchanged');
    fireEvent.change(slider('food'), { target: { value: '50' } });
    expect(pct('food').value).toBe('50');
    expect(pct('weapons').value).toBe('110');
    expect(screen.getByTestId('tile-unsent').textContent).toContain('5 items');
    expect(screen.getByTestId('tile-unsent').textContent).toContain('in 2 categories');
  });
  it('shows each item of the chosen category: rounded up, doubled, at 0, too high', async () => {
    await show();
    type(pct('weapons'), '125');
    await settle();
    expect([nom('Demo_Rifle').value, min('Demo_Rifle').value]).toEqual(['25', '15']);
    expect([nom('Demo_Rare').value, min('Demo_Rare').value]).toEqual(['2', '2']);
    expect(row('Demo_Rare').getByText('1.25 rounded up: doubles')).toBeTruthy();
    expect(screen.getByTestId('doubled-note').textContent).toMatch(/^1 rare item doubles from 1 to 2/);
    expect(row('Demo_Pistol').getByText('At 0, stays 0')).toBeTruthy();
    expect(nom('Demo_Many').value).toBe('900');
    expect(row('Demo_Many').getByText(/Would be 1,125, above the 999 limit/)).toBeTruthy();
    expect(line('weapons')).toContain('1 left alone (above 999)');
  });
  it('text that is not 0 to 300 is refused beside the box, and nothing can be sent', async () => {
    await show();
    type(pct('food'), '80');
    for (const bad of ['301', '', '1.5', '-1', 'x']) {
      type(pct('weapons'), bad);
      expect(line('weapons')).toContain('Use a whole number from 0 to 300.');
      expect(sendBtn().disabled).toBe(true);
    }
    type(pct('weapons'), '0');
    expect(sendBtn().disabled).toBe(false);
  });
  it('"Set every category to" fills the boxes and never stacks', async () => {
    await show();
    type(pct('weapons'), '200');
    type(screen.getByLabelText('Percentage for every category'), '150');
    fireEvent.click(screen.getByRole('button', { name: 'Fill' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fill' }));
    expect(['weapons', 'food', 'tools', 'vehiclesparts', 'No category'].map((l) => pct(l).value)).toEqual(['150', '150', '150', '150', '150']);
    await settle();
    expect(nom('Demo_Rifle').value).toBe('30');
  });
});

describe('Economy Simple: items set by hand', () => {
  it('a typed number stays put when the percentage moves, and Undo gives it back', async () => {
    await show();
    type(pct('weapons'), '125'); await settle();
    type(nom('Demo_Rifle'), '33');
    await waitFor(() => expect(min('Demo_Rifle').value).toBe('20'));
    type(pct('weapons'), '200'); await settle();
    expect(nom('Demo_Rifle').value).toBe('33');
    expect(row('Demo_Rifle').getByText('Set by you')).toBeTruthy();
    expect(line('weapons')).toContain('1 set by you');
    fireEvent.click(row('Demo_Rifle').getByRole('button', { name: 'Undo' }));
    await settle();
    expect(nom('Demo_Rifle').value).toBe('40');
  });
  it("typing today's number back keeps the item out of the percentage", async () => {
    const api = await show();
    type(pct('weapons'), '125'); await settle();
    type(nom('Demo_Rifle'), '20'); await settle();
    expect(nom('Demo_Rifle').value).toBe('20');
    expect(min('Demo_Rifle').value).toBe('12');
    expect(row('Demo_Rifle').getByText('Kept as it is')).toBeTruthy();
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', percent: 125, except: [], keep: ['Demo_Rifle'] }]));
  });
  it('typing only a new min on an item the percentage changes keeps the new nominal it showed', async () => {
    const api = await show();
    type(pct('weapons'), '125'); await settle();
    type(min('Demo_Rifle'), '9'); await settle();
    expect(nom('Demo_Rifle').value).toBe('25');
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made).toHaveLength(2));
    expect(api.made[0]).toEqual({ kind: 'types', file: FILE, name: 'Demo_Rifle', nominal: 25, min: 9 });
    expect(api.made[1]).toMatchObject({ kind: 'types-percent', except: ['Demo_Rifle'] });
  });
  it('an old edit put back to its original before any percentage does not hold the percentage off', async () => {
    await show();
    type(nom('Demo_Rifle'), '21'); type(nom('Demo_Rifle'), '20');
    type(pct('weapons'), '125'); await settle();
    expect(nom('Demo_Rifle').value).toBe('25');
  });
});

describe('Economy Simple: sending', () => {
  it('makes one proposal per category and one per typed item, then clears what was sent', async () => {
    const api = await show();
    type(pct('weapons'), '125'); type(pct('No category'), '50'); await settle();
    fireEvent.click(screen.getByRole('button', { name: 'food' })); await settle();
    type(nom('Demo_Bread'), '31');
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.made).toEqual([
      { kind: 'types', file: FILE, name: 'Demo_Bread', nominal: 31, min: 21 },
      { kind: 'types-percent', file: FILE, category: 'weapons', percent: 125, except: [] },
      { kind: 'types-percent', file: FILE, category: null, percent: 50, except: [] },
    ]);
    expect(pct('weapons').value).toBe('100');
    expect(sendBtn().disabled).toBe(true);
  });
  it('a refused proposal keeps what was not sent', async () => {
    let n = 0;
    await show(fakeEcoApi({ createProposal: async (request) => { if (++n === 2) throw new Error('no'); return proposal({ request }); } }, data()));
    type(pct('weapons'), '125'); type(pct('food'), '50'); await settle();
    fireEvent.click(sendBtn());
    await screen.findByRole('alert');
    expect([pct('weapons').value, pct('food').value]).toEqual(['100', '50']);
  });
  it('a category waiting in Proposals cannot be changed again, and its items show it', async () => {
    const open = [proposal({ kind: 'types-percent', request: { file: FILE, category: 'weapons', percent: 125 }, preview: { fields: [{ path: FILE, item: 'Demo_Rifle', field: 'nominal', before: 20, after: 25 }], bytes: [], notes: [], warnings: [] } })];
    await show(fakeEcoApi(undefined, data(), open));
    await waitFor(() => expect(pct('weapons').disabled).toBe(true));
    expect(line('weapons')).toContain('In Proposals: P-0007');
    type(screen.getByLabelText('Percentage for every category'), '150');
    fireEvent.click(screen.getByRole('button', { name: 'Fill' })); await settle();
    expect(pct('weapons').value).toBe('100');
    expect(row('Demo_Rifle').getByText('In Proposals: P-0007')).toBeTruthy();
    expect(nom('Demo_Rifle').value).toBe('20');
  });
  it('an item with its own open proposal is left out of the percentage', async () => {
    const api = await show(fakeEcoApi(undefined, data(), [proposal({ request: { file: FILE, name: 'Demo_Rifle' } })]));
    await waitFor(() => expect(line('weapons')).toContain('1 already in Proposals'));
    type(pct('weapons'), '125'); await settle();
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.made).toEqual([{ kind: 'types-percent', file: FILE, category: 'weapons', percent: 125, except: ['Demo_Rifle'] }]));
  });
  it('an unsent percentage counts as unsent work when leaving', async () => {
    await show();
    expect(getLeaveGuard()!.dirty()).toBe(false);
    type(pct('weapons'), '125');
    expect(getLeaveGuard()!.dirty()).toBe(true);
    type(pct('weapons'), '100');
    expect(getLeaveGuard()!.dirty()).toBe(false);
  });
});

describe('Economy: Simple and Advanced share the changes', () => {
  it('Advanced shows what the percentage does, Simple shows what was typed in Advanced, and the view is remembered', async () => {
    await show();
    type(pct('weapons'), '125');
    fireEvent.click(screen.getByRole('button', { name: /^Advanced/ }));
    const adv = within(await screen.findByTestId('item-Demo_Rifle'));
    expect((adv.getByLabelText('Nominal for Demo_Rifle') as HTMLInputElement).value).toBe('25');
    expect(adv.getByText('weapons at 125% of stock 20: nominal 20 → 25, min 12 → 15')).toBeTruthy();
    fireEvent.change(adv.getByLabelText('Nominal for Demo_Rifle'), { target: { value: '30' } });
    await settle();
    expect(adv.queryByText(/weapons at 125%/)).toBeNull();
    cleanup();
    localStorage.setItem('studio.economy.mode.v1', 'advanced');
    render(<EconomyScreen api={fakeEcoApi(undefined, data())} />);
    await screen.findByTestId('item-Demo_Rifle');
    fireEvent.change(screen.getByLabelText('Nominal for Demo_Rifle'), { target: { value: '30' } });
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /^Simple/ })); await settle();
    expect(nom('Demo_Rifle').value).toBe('30');
    expect(localStorage.getItem('studio.economy.mode.v1')).toBe('simple');
  });
});
