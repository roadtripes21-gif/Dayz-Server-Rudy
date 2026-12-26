// @vitest-environment jsdom
// G1-6 (docs/records/milestone-2/goal-1.md): three things about going from one types file to another on Economy that no test guarded. Written before Goal 3 changed the screen. SYNTHETIC data.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import './wait';
import { EconomyScreen } from '../src/economy/EconomyScreen';
import type { Proposal, StudioApi, TypesData } from '../src/api';
import { fakeEcoApi, typesData, FILE } from './eco-fixtures';

const MOD = 'server-copy/mods/X/x_types.xml';
/** Both files have an item of the same name, with other numbers. */
const other = (): TypesData => { const d = typesData(); d.path = MOD; d.entries = [{ ...d.entries[0]!, nominal: 50, min: 40 }, { ...d.entries[0]!, name: 'Mod_Thing' }]; return d; };
const files: StudioApi['listTypesFiles'] = async () => [FILE, MOD].map((path) => ({ path, kind: 'types' as const, ok: true, issues: [] }));
const settle = (ms = 20) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const nominal = () => screen.getByLabelText('Nominal for Demo_Rifle') as HTMLInputElement;
const min = () => screen.getByLabelText('Min for Demo_Rifle') as HTMLInputElement;
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const pick = (path: string) => type(screen.getByLabelText('Types file'), path);
const confirm = async (name: string) => fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name }));
const row = () => screen.getByTestId('item-Demo_Rifle');
const send = () => screen.getByRole('button', { name: /^Send .*to Proposals$/ }) as HTMLButtonElement;

beforeEach(() => { localStorage.clear(); localStorage.setItem('studio.economy.mode.v1', 'advanced'); });
afterEach(cleanup);

describe('G1-6: going from one types file to another', () => {
  /** Every question for a file's numbers waits until the test answers it. */
  const slow = () => {
    const asked: { path: string; ok: () => void; fail: () => void }[] = [];
    const api = fakeEcoApi({ listTypesFiles: files, getTypes: (path) => new Promise((ok, no) => { asked.push({ path, ok: () => ok(path === FILE ? typesData() : other()), fail: () => no(new Error('The first file could not be read.')) }); }) });
    return { api, asked, answer: async (at: number, how: 'ok' | 'fail') => { await act(async () => { asked[at]![how](); }); await settle(); } };
  };
  for (const how of ['ok', 'fail'] as const) it(`a late ${how === 'ok' ? 'answer' : 'failure'} for the file that was open before does not touch the one that is open now`, async () => {
    const { api, asked, answer } = slow();
    render(<EconomyScreen api={api} />);
    await waitFor(() => expect(asked.map((a) => a.path)).toEqual([FILE]));
    pick(MOD);
    await waitFor(() => expect(asked.map((a) => a.path)).toEqual([FILE, MOD]));
    await answer(1, 'ok'); expect(nominal().value).toBe('50');
    await answer(0, how);
    expect([nominal().value, min().value]).toEqual(['50', '40']);
    expect(screen.getByTestId('item-Mod_Thing')).toBeTruthy(); expect(screen.queryByTestId('item-Demo_Bread')).toBeNull(); expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a min that comes in late, after going to another file and back, is not put on the item', async () => {
    const waiting: (() => void)[] = []; const base = fakeEcoApi();
    const api = fakeEcoApi({ listTypesFiles: files, getTypes: async (path) => (path === FILE ? typesData() : other()), previewMin: (f, n, v) => new Promise((ok) => { waiting.push(() => ok(base.previewMin(f, n, v))); }) });
    render(<EconomyScreen api={api} />); await screen.findByTestId('item-Demo_Bread');
    type(nominal(), '40'); expect(waiting).toHaveLength(1);
    pick(MOD); await confirm('Discard the edits and switch'); await screen.findByTestId('item-Mod_Thing');
    pick(FILE); await screen.findByTestId('item-Demo_Bread');
    await act(async () => { waiting[0]!(); }); await settle();
    expect([nominal().value, min().value]).toEqual(['20', '12']);
    expect(row().className).not.toContain('pick'); expect(within(row()).queryByText(/computed min/i)).toBeNull(); expect(send().disabled).toBe(true);
  });

  it('proposals of the file a send was started for are not shown on the file that is open when it ends', async () => {
    const made: Proposal[] = []; const gates: (() => void)[] = []; const asked: number[] = [];
    const api = fakeEcoApi({ listTypesFiles: files, getTypes: async (path) => (path === FILE ? typesData() : other()),
      listProposals: async () => { asked.push(made.length); return [...made]; },
      createProposal: (request) => new Promise((ok) => { gates.push(() => { const p = { id: 'P-0001', kind: 'types', status: 'pending', summary: '', request, preview: { fields: [], bytes: [], notes: [], warnings: [] }, revision: 'r1', requiresConfirmation: false, confirmed: false, batch: null, conflictsWith: [], createdAt: '', updatedAt: '' } as Proposal; made.push(p); ok(p); }); }) });
    render(<EconomyScreen api={api} />); await screen.findByTestId('item-Demo_Bread');
    type(min(), '9'); fireEvent.click(send()); await waitFor(() => expect(gates).toHaveLength(1));
    pick(MOD); await confirm('Switch anyway'); await screen.findByTestId('item-Mod_Thing');
    await act(async () => { gates[0]!(); }); await settle(40);
    expect(made).toHaveLength(1); expect(row().textContent).not.toContain('In Proposals');
    // on its own file it is shown
    pick(FILE); await screen.findByTestId('item-Demo_Bread'); await waitFor(() => expect(row().textContent).toContain('In Proposals: P-0001'));
  });
});
