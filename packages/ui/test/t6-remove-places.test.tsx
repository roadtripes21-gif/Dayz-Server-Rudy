// @vitest-environment jsdom
// Step T6 (owner-approved mock-ups 7 and 8, 21 Dec 2026): "Delete zone" and "Remove" on the Traders screen. Each marks an unsent change shown as
// "Going" with an Undo; Send makes one 'zone-delete' proposal per zone and one 'trader-remove' proposal per traders.map. SYNTHETIC data (GR-033).
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import { fakeTradersApi, zones, zoneRow, MAP, type TradersApi } from './traders-fixtures';

const tick = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
const btn = (name: RegExp | string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const places = () => screen.getByRole('navigation', { name: 'Places' });
const sendBtn = () => screen.getByRole('button', { name: /^Send (\d+ changes? |changes )?to Proposals$/ }) as HTMLButtonElement;
const tile = (id: string) => screen.getByTestId(`tile-${id}`);
const ZONE = zones()[0]!.path;
async function open(api: TradersApi) {
  window.location.hash = '#/traders';
  render(<App api={api} />);
  await screen.findByTestId('trader-title');
  await tick();
  click('Zone settings, Demo Harbour');
}
beforeEach(() => { window.location.hash = '#/traders'; });
afterEach(() => cleanup());

describe('T6: delete a zone', () => {
  it('asks each time, with "keep them in traders.map" chosen; Cancel changes nothing', async () => {
    const api = fakeTradersApi(); await open(api);
    click('Delete zone');
    const q = screen.getByTestId('delete-zone-question');
    expect(q.textContent).toContain('Delete the zone Demo Harbour?');
    expect(q.textContent).toContain('Harbour.json');
    expect(q.textContent).toContain('1 placed trader stands inside it (ExpansionTraderDemo.Armourer)');
    expect((within(q).getByRole('radio', { name: /Keep it in traders\.map/ }) as HTMLInputElement).checked).toBe(true);
    expect((within(q).getByRole('radio', { name: /Remove it from traders\.map too/ }) as HTMLInputElement).checked).toBe(false);
    fireEvent.click(within(q).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('delete-zone-question')).toBeNull();
    expect(within(tile('unsent')).getByText('0')).toBeTruthy();
  });

  it('kept traders: one change; the zone shows Going with Undo delete; Send makes one zone-delete proposal that keeps them', async () => {
    const api = fakeTradersApi(); await open(api);
    click('Delete zone');
    fireEvent.click(within(screen.getByTestId('delete-zone-question')).getByRole('button', { name: 'Delete zone' }));
    expect(screen.getByTestId('zone-going').textContent).toMatch(/Harbour\.json will be deleted .* keep its trader in traders\.map/);
    expect(within(places()).getByText('Going')).toBeTruthy();
    expect(btn('Undo delete')).toBeTruthy();
    expect((screen.getByLabelText('Zone radius') as HTMLInputElement).disabled).toBe(true);
    expect(within(tile('unsent')).getByText('1')).toBeTruthy();
    // the trader stays: its row is not going
    expect(screen.getByTestId('pos-0').className).not.toContain('going');
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.sent).toEqual([{ kind: 'zone-delete', path: ZONE, removeTraders: false }]));
  });

  it('removed traders: zone and trader both Going, counted as two changes, sent as one proposal', async () => {
    const api = fakeTradersApi(); await open(api);
    click('Delete zone');
    const q = screen.getByTestId('delete-zone-question');
    fireEvent.click(within(q).getByRole('radio', { name: /Remove it from traders\.map too/ }));
    fireEvent.click(within(q).getByRole('button', { name: 'Delete zone' }));
    expect(screen.getByTestId('zone-going').textContent).toMatch(/remove its trader from traders\.map too/);
    expect(screen.getByTestId('pos-0').className).toContain('going');
    expect(within(places()).getAllByText('Going')).toHaveLength(2); // the zone and the Armourer under it
    expect(within(tile('unsent')).getByText('2')).toBeTruthy();
    expect(sendBtn().textContent).toBe('Send 2 changes to Proposals');
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.sent).toEqual([{ kind: 'zone-delete', path: ZONE, removeTraders: true, was: [{ name: 'ExpansionTraderDemo.Armourer', position: [110.5, 2, 310] }] }]));
  });

  it('Undo delete, and Undo last, put the zone back; an unsent zone edit is not sent with a delete', async () => {
    const api = fakeTradersApi(); await open(api);
    fireEvent.change(screen.getByLabelText('Zone radius'), { target: { value: '200' } });
    click('Delete zone');
    fireEvent.click(within(screen.getByTestId('delete-zone-question')).getByRole('button', { name: 'Delete zone' }));
    expect(within(tile('unsent')).getByText('1')).toBeTruthy(); // the delete only
    click('Undo delete');
    expect(screen.queryByTestId('zone-going')).toBeNull();
    expect(within(tile('unsent')).getByText('1')).toBeTruthy(); // the radius edit is back
    click('Delete zone');
    fireEvent.click(within(screen.getByTestId('delete-zone-question')).getByRole('button', { name: 'Delete zone' }));
    click('Undo last');
    expect(screen.queryByTestId('zone-going')).toBeNull();
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.sent).toEqual([expect.objectContaining({ kind: 'zone', file: ZONE, radius: 200 })]));
  });

  it('the World zone has no Delete button (it is not listed as a trading zone)', async () => {
    const api = fakeTradersApi(); await open(api);
    expect(screen.getAllByRole('button', { name: 'Delete zone' })).toHaveLength(1);
    expect(within(places()).queryByRole('button', { name: /World/ })).toBeNull();
  });

  it('with no trader inside, the question says so and has no choice', async () => {
    const api = fakeTradersApi({ getZones: async () => [zoneRow({ position: [5000, 0, 5000] })] }); await open(api);
    click('Delete zone');
    const q = screen.getByTestId('delete-zone-question');
    expect(q.textContent).toContain('No placed trader stands inside it.');
    expect(within(q).queryAllByRole('radio')).toHaveLength(0);
    fireEvent.click(within(q).getByRole('button', { name: 'Delete zone' }));
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.sent).toEqual([{ kind: 'zone-delete', path: ZONE, removeTraders: false }]));
  });
});

describe('T6: remove a placed trader', () => {
  it('Remove marks the line Going with Undo remove; Send makes one trader-remove proposal; the boxes are locked', async () => {
    const api = fakeTradersApi(); await open(api);
    click('Remove ExpansionTraderDemo.Armourer, line 1');
    const row = screen.getByTestId('pos-0');
    expect(row.className).toContain('going');
    expect(within(row).getByText('Going')).toBeTruthy();
    expect((within(row).getByLabelText(/^x for line 1/) as HTMLInputElement).disabled).toBe(true);
    expect(btn('Undo remove ExpansionTraderDemo.Armourer, line 1')).toBeTruthy();
    expect(within(places()).getByText('Going')).toBeTruthy(); // the Armourer under Demo Harbour
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.sent).toEqual([{ kind: 'trader-remove', file: MAP, lines: [0], was: [{ name: 'ExpansionTraderDemo.Armourer', position: [110.5, 2, 310] }] }]));
  });

  it('Undo remove takes the mark off; a position typed before Remove is not sent with it', async () => {
    const api = fakeTradersApi(); await open(api);
    fireEvent.change(screen.getByLabelText(/^x for line 1/), { target: { value: '111' } });
    click('Remove ExpansionTraderDemo.Armourer, line 1');
    expect(within(tile('unsent')).getByText('1')).toBeTruthy();
    click('Undo remove ExpansionTraderDemo.Armourer, line 1');
    expect(screen.getByTestId('pos-0').className).not.toContain('going');
    expect(within(tile('unsent')).getByText('1')).toBeTruthy(); // the position edit
  });

  it('two lines removed on their own (one not in a zone) go in one proposal', async () => {
    const api = fakeTradersApi(); await open(api);
    click('Remove ExpansionTraderDemo.Armourer, line 1');
    click('traders.map lines not in a zone');
    click('Remove ExpansionTraderDemo.Medic, line 2');
    expect(within(tile('unsent')).getByText('2')).toBeTruthy();
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.sent).toEqual([{ kind: 'trader-remove', file: MAP, lines: [0, 1], was: [{ name: 'ExpansionTraderDemo.Armourer', position: [110.5, 2, 310] }, { name: 'ExpansionTraderDemo.Medic', position: [9000, 2, 9000] }] }]));
  });

  it('a line going with its zone has no Remove button of its own, and is sent once (with the zone)', async () => {
    const api = fakeTradersApi(); await open(api);
    click('Remove ExpansionTraderDemo.Armourer, line 1');
    click('Delete zone');
    const q = screen.getByTestId('delete-zone-question');
    fireEvent.click(within(q).getByRole('radio', { name: /Remove it from traders\.map too/ }));
    fireEvent.click(within(q).getByRole('button', { name: 'Delete zone' }));
    const row = screen.getByTestId('pos-0');
    expect(within(row).queryByRole('button')).toBeNull();
    expect(row.textContent).toMatch(/Going with its zone/);
    expect(within(tile('unsent')).getByText('2')).toBeTruthy();
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.sent).toEqual([{ kind: 'zone-delete', path: ZONE, removeTraders: true, was: [{ name: 'ExpansionTraderDemo.Armourer', position: [110.5, 2, 310] }] }]));
    await tick();
    // the line's own mark went with the zone proposal: nothing is left to send
    expect(within(tile('unsent')).getByText('0')).toBeTruthy();
  });

  it('a line already in Proposals for removal shows it', async () => {
    const api = fakeTradersApi({ listProposals: async () => [{ id: 'P-0042', kind: 'trader-remove', status: 'pending', summary: '', request: { kind: 'trader-remove', file: MAP, lines: [0] },
      preview: { fields: [], bytes: [], notes: [], warnings: [] }, revision: 'r1', requiresConfirmation: false, confirmed: false, batch: null, conflictsWith: [], createdAt: '', updatedAt: '' }] });
    await open(api);
    expect(within(screen.getByTestId('pos-0')).getByText('In Proposals: P-0042')).toBeTruthy();
  });
});

