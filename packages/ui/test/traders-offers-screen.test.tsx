// @vitest-environment jsdom
// Step 8b behaviour on the T3 screen: choosing what players may do with each category and single item, Remove and Undo
// remove, the service's live check (F-145) and the one-open-proposal-per-trader-file rule. Ported from PR 48's screen tests
// (old repo, cff9c5e) to the blend v2 layout: the rows are on the trader's card, single items open from their own row.
// SYNTHETIC data throughout (GR-033).
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import { App } from '../src/App';
import type { OfferCheck, Proposal } from '../src/api';
import { fakeTradersApi, traders, type TradersApi } from './traders-fixtures';

const ARM = 'server-copy/mods/Demo/traders/Armourer.json';
const MED = 'server-copy/mods/Demo/traders/Medic.json';
const tick = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const sel = (label: string) => screen.getByLabelText(label) as HTMLSelectElement;
const pick = (label: string, v: string) => fireEvent.change(sel(label), { target: { value: v } });
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
const sendBtn = () => screen.getByRole('button', { name: /^Send (\d+ changes? |changes )?to Proposals$/ }) as HTMLButtonElement;
const nav = () => screen.getByRole('navigation', { name: 'Main' });
const unload = () => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; };

const places = () => screen.getByRole('navigation', { name: 'Places' });
const toTrader = (name: string) => fireEvent.click(within(places()).getByRole('button', { name: new RegExp(`^${name}`) }));
const head = () => screen.getByTestId('trader-title').closest('.trader-card')!;
async function open(api: TradersApi, trader = 'Armourer') {
  window.location.hash = '#/traders';
  render(<App api={api} />);
  await screen.findByTestId('trader-title');
  if (trader !== 'Armourer') toTrader(trader);
  if (screen.queryByRole('button', { name: 'Open Single items' })) click('Open Single items');
}
const ok = (file: string, issues: OfferCheck['issues'] = []): OfferCheck => ({ file, ok: !issues.some((i) => i.level === 'error'), issues, lines: [] });
const proposal = (o: Partial<Proposal>): Proposal => ({ id: 'P-0003', kind: 'trader-offer', status: 'pending', summary: '', request: { kind: 'trader-offer', file: ARM, changes: [{ op: 'set-item-mode', name: 'demo_key', mode: 2 }] },
  preview: { fields: [], bytes: [], notes: [], warnings: [] }, revision: 'r1', requiresConfirmation: false, confirmed: false, batch: null, conflictsWith: [], createdAt: '', updatedAt: '', ...o });

beforeEach(() => { window.location.hash = '#/traders'; });
afterEach(() => { cleanup(); window.location.hash = ''; });

describe('choosing, removing, undoing', () => {
  it('a choice becomes one trader-offer proposal for that file, then the banner and the marker on the row', async () => {
    const api = fakeTradersApi();
    await open(api);
    pick('Players may, category Demo_Rifles', '1');
    pick('Players may, item demo_key', '2');
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    expect(screen.getByText('2 changes ready.')).toBeTruthy();
    expect(sendBtn().textContent).toBe('Send 2 changes to Proposals');
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.sent).toEqual([{ kind: 'trader-offer', file: ARM, changes: [{ op: 'set-category-mode', name: 'Demo_Rifles', mode: 1 }, { op: 'set-item-mode', name: 'demo_key', mode: 2 }] }]);
    expect(screen.getByTestId('sent-banner').textContent).toContain('1 proposal made');
    expect(sel('Players may, category Demo_Rifles').value).toBe('none'); // the sent edits are gone from the screen
    expect(sendBtn().disabled).toBe(true);
    await waitFor(() => expect(head().textContent).toContain('In Proposals: P-0101'));
    expect(sel('Players may, item demo_key').value).toBe('0'); // the file is not changed until approved: the row shows what the file says
  });
  it('putting a row back where it was is no change at all', async () => {
    const api = fakeTradersApi();
    await open(api);
    pick('Players may, item demo_key', '3');
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    pick('Players may, item demo_key', '0');
    expect(screen.getByText('No changes yet.')).toBeTruthy();
    expect(sendBtn().disabled).toBe(true);
  });
  it('a category can be set to "no number written" and to 0, which is a real choice', async () => {
    const api = fakeTradersApi();
    await open(api);
    pick('Players may, category Demo_Medical', 'none');
    pick('Players may, category Demo_Rifles', '0');
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect((api.sent[0]!.changes as unknown[])).toEqual([{ op: 'set-category-mode', name: 'Demo_Rifles', mode: 0 }, { op: 'set-category-mode', name: 'Demo_Medical', mode: null }]);
  });
  it('Remove strikes the row through and can be undone before sending; the removal is what is sent', async () => {
    const api = fakeTradersApi();
    await open(api);
    click('Remove item demo_key');
    const row = screen.getByTestId('single-demo_key');
    expect(row.className).toContain('going');
    expect(within(row).getByText('Going')).toBeTruthy();
    expect(sel('Players may, item demo_key').disabled).toBe(true);
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    click('Undo remove item demo_key');
    expect(screen.getByTestId('single-demo_key').className).not.toContain('going');
    expect(screen.getByText('No changes yet.')).toBeTruthy();
    click('Remove category Demo_Missing');
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.sent).toEqual([{ kind: 'trader-offer', file: ARM, changes: [{ op: 'remove-category', name: 'Demo_Missing' }] }]);
  });
  it('Remove then Undo remove on a row that already has an unsent mode edit gives the mode edit back, with its count, warning and notes (F-144)', async () => {
    const api = fakeTradersApi({ checkTraderOffer: async (file, changes) => ok(file, changes[0]?.op === 'set-item-mode' ? [{ change: 0, level: 'warning', message: 'A note about the new mode.' }] : []) });
    await open(api);
    pick('Players may, item demo_key', '2');
    const row = () => screen.getByTestId('single-demo_key');
    await within(row()).findByText('A note about the new mode.');
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    expect(unload()).toBe(true);
    click('Remove item demo_key');
    expect(within(row()).queryByText('A note about the new mode.')).toBeNull(); // a removal has its own check
    expect(screen.getByTestId('single-demo_key').className).toContain('going');
    expect(unload()).toBe(true);
    click('Undo remove item demo_key');
    expect(screen.getByTestId('single-demo_key').className).not.toContain('going');
    expect(sel('Players may, item demo_key').value).toBe('2'); // the earlier mode edit is back
    expect(screen.getByText('1 change ready.')).toBeTruthy();
    await within(row()).findByText('A note about the new mode.'); // the note is back under the row
    expect(unload()).toBe(true); // the leave warning is still on
    await waitFor(() => expect(sendBtn().disabled).toBe(false)); // the screen asks the service again about the restored change
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.sent).toEqual([{ kind: 'trader-offer', file: ARM, changes: [{ op: 'set-item-mode', name: 'demo_key', mode: 2 }] }]);
  });
  it('changes to two traders are two proposals, one per file, and both rows keep their marker', async () => {
    const api = fakeTradersApi();
    await open(api);
    click('Remove item demo_key');
    toTrader('Medic');
    pick('Players may, category Demo_Medical', '1');
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    expect(sendBtn().textContent).toBe('Send 2 changes to Proposals');
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.sent.map((r) => r.file)).toEqual([ARM, MED]);
    expect(screen.getByTestId('sent-banner').textContent).toContain('2 proposals made');
  });
});

// "Add an item" and "Add a category" of PR 48's screen are replaced by the blend v2 Add items flow (T4, its own tests).

describe("the service's checks show under the row, and only an error blocks", () => {
  it('asks the service about exactly the changes, and an error shows under its row and keeps Send off', async () => {
    const asked: unknown[] = [];
    const api = fakeTradersApi({ checkTraderOffer: async (file, changes) => { asked.push(changes); return ok(file, [{ change: 0, level: 'error', message: 'Because of a rule.' }]); } });
    await open(api);
    click('Remove item demo_key');
    const row = screen.getByTestId('single-demo_key');
    await within(row).findByText('Because of a rule.');
    expect(asked).toEqual([[{ op: 'remove-item', name: 'demo_key' }]]);
    expect(sendBtn().disabled).toBe(true);
  });
  it('a warning shows and does not block', async () => {
    const api = fakeTradersApi({ checkTraderOffer: async (file) => ok(file, [{ change: 0, level: 'warning', message: 'Its Min price 5 and Max price 9 differ.' }, { change: null, level: 'warning', message: 'This would leave an empty trader.' }]) });
    await open(api);
    click('Remove item demo_key');
    await screen.findByText('Its Min price 5 and Max price 9 differ.');
    expect(screen.getByText('This would leave an empty trader.')).toBeTruthy();
    expect(sendBtn().disabled).toBe(false);
  });
  it('Send stays off until the service has answered for the current changes, and a late answer for older changes is ignored', async () => {
    const gates: { sig: string; release: () => void }[] = [];
    const api = fakeTradersApi({ checkTraderOffer: (file, changes) => new Promise<OfferCheck>((res) => gates.push({ sig: JSON.stringify(changes), release: () => res(ok(file)) })) });
    await open(api);
    click('Remove item demo_key');
    await waitFor(() => expect(gates).toHaveLength(1));
    expect(sendBtn().disabled).toBe(true);
    click('Remove category Demo_Missing');
    await waitFor(() => expect(gates).toHaveLength(2));
    await act(async () => { gates[0]!.release(); await Promise.resolve(); });
    await tick(5);
    expect(sendBtn().disabled).toBe(true); // the answer was for the first change only
    await act(async () => { gates[1]!.release(); await Promise.resolve(); });
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
  });
  it('an older answer to an identical earlier request is never taken for the answer to the newer one (F-145 round 2, Codex X-2)', async () => {
    const gates: { release: (c: OfferCheck) => void }[] = [];
    const api = fakeTradersApi({ checkTraderOffer: () => new Promise<OfferCheck>((res) => gates.push({ release: res })) });
    await open(api);
    click('Remove item demo_key');
    await waitFor(() => expect(gates).toHaveLength(1));
    click('Undo remove item demo_key');
    click('Remove item demo_key'); // the very same changes again: a second, identical request
    await waitFor(() => expect(gates).toHaveLength(2));
    expect(sendBtn().disabled).toBe(true);
    await act(async () => { gates[0]!.release(ok(ARM)); await Promise.resolve(); }); // the first answers "fine" ...
    await tick(5);
    expect(sendBtn().disabled).toBe(true); // ... but it is not the answer to the request now outstanding
    await act(async () => { gates[1]!.release(ok(ARM, [{ change: 0, level: 'error', message: 'REFUSED: not for this trader.' }])); await Promise.resolve(); });
    await screen.findByText('REFUSED: not for this trader.');
    expect(sendBtn().disabled).toBe(true);
  });
  it('if the check itself fails, the screen says so and does not send', async () => {
    const api = fakeTradersApi({ checkTraderOffer: async () => { throw new Error('Studio could not be reached.'); } });
    await open(api);
    click('Remove item demo_key');
    await screen.findByText('Studio could not be reached.');
    expect(sendBtn().disabled).toBe(true);
  });
});

describe('a failed live check is never remembered (F-145)', () => {
  it('the plain error shows under the rows, Send stays off, and Try again asks again and clears it when the service answers', async () => {
    let calls = 0;
    const api = fakeTradersApi({ checkTraderOffer: async (file) => { calls++; if (calls === 1) throw new Error('Studio could not be reached.'); return ok(file); } });
    await open(api);
    click('Remove item demo_key');
    const failed = await screen.findByTestId('check-failed');
    expect(failed.textContent).toContain('Studio could not be reached.');
    expect(sendBtn().disabled).toBe(true);
    await tick(60);
    expect(calls).toBe(1); // not asked again in a loop
    click('Try again');
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    expect(calls).toBe(2);
    expect(screen.queryByTestId('check-failed')).toBeNull();
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.sent).toEqual([{ kind: 'trader-offer', file: ARM, changes: [{ op: 'remove-item', name: 'demo_key' }] }]);
  });
  it('the same edit made again after a failure asks the service again', async () => {
    let calls = 0;
    const api = fakeTradersApi({ checkTraderOffer: async (file) => { calls++; if (calls === 1) throw new Error('offline'); return ok(file); } });
    await open(api);
    pick('Players may, item demo_key', '3');
    await screen.findByTestId('check-failed');
    expect(sendBtn().disabled).toBe(true);
    pick('Players may, item demo_key', '0'); // back to what the file says: no change
    expect(screen.getByText('No changes yet.')).toBeTruthy();
    pick('Players may, item demo_key', '3'); // the very same edit again
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    expect(calls).toBe(2);
    expect(screen.queryByTestId('check-failed')).toBeNull();
  });
  it('any other trader edit made after a failure also asks again', async () => {
    let calls = 0;
    const api = fakeTradersApi({ checkTraderOffer: async (file) => { calls++; if (calls === 1) throw new Error('offline'); return ok(file); } });
    await open(api);
    pick('Players may, item demo_key', '3');
    await screen.findByTestId('check-failed');
    pick('Players may, category Demo_Rifles', '1');
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    expect(calls).toBe(2);
  });
  it('a failed Try again shows the error again and still keeps Send off', async () => {
    const api = fakeTradersApi({ checkTraderOffer: async () => { throw new Error('still offline'); } });
    await open(api);
    click('Remove item demo_key');
    await screen.findByText(/still offline/);
    click('Try again');
    await screen.findByText(/still offline/);
    expect(sendBtn().disabled).toBe(true);
  });
});

describe('files and rows that cannot be edited', () => {
  it('a locked row shows its reason and has no controls; a read-only trader file shows why and has none either', async () => {
    const t = traders();
    t[0]!.categories.push({ raw: 'Odd:9', name: 'Odd:9', mode: null, locked: true, reason: 'This category entry is not "Name" or "Name:0" to "Name:3".' });
    t[1] = { ...t[1]!, ok: false, issues: ['Trader: m_Version 14 is not the verified version 13; the file is read-only.'], categories: [], items: [] };
    await open(fakeTradersApi({ getTraders: async () => t }));
    const row = screen.getByTestId('cat-Odd:9');
    expect(row.textContent).toContain('This category entry is not "Name" or "Name:0" to "Name:3".');
    expect(within(row).queryAllByRole('button')).toEqual([]);
    expect(within(row).queryAllByRole('combobox')).toEqual([]);
    toTrader('Medic');
    const panel = screen.getByRole('region', { name: 'Chosen place' });
    expect(panel.textContent).toContain('m_Version 14 is not the verified version 13');
    expect(within(panel).queryAllByRole('combobox')).toEqual([]);
    expect(within(panel).queryByRole('button', { name: /^Remove/ })).toBeNull();
  });
});

describe('open proposals and unsent work', () => {
  it('an open proposal on the trader file is said plainly and blocks sending; a stale one is only marked', async () => {
    const api = fakeTradersApi({ listProposals: async () => [proposal({})] });
    await open(api);
    await waitFor(() => expect(head().textContent).toContain('In Proposals: P-0003'));
    expect(screen.getByTestId('single-demo_key').textContent).toContain('In Proposals: P-0003');
    pick('Players may, item demo_key', '1');
    expect((await screen.findByTestId('offer-blocked')).textContent).toBe('P-0003 is already open on this trader file. Approve and apply it, or reject it, before sending more changes to this file.');
    expect(sendBtn().disabled).toBe(true);
    cleanup();
    const stale = fakeTradersApi({ listProposals: async () => [proposal({ status: 'stale' })] });
    await open(stale);
    await waitFor(() => expect(head().textContent).toContain('In Proposals: P-0003'));
    pick('Players may, item demo_key', '1');
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    expect(screen.queryByTestId('offer-blocked')).toBeNull();
  });
  it('an unsent offer edit counts as unsent work: the sidebar asks first and the browser warns on reload', async () => {
    await open(fakeTradersApi());
    expect(unload()).toBe(false);
    click('Remove item demo_key');
    fireEvent.click(within(nav()).getByRole('link', { name: /^Economy/ }));
    const dlg = await screen.findByRole('dialog');
    expect(dlg.textContent).toContain('You have 1 unsent change');
    expect(unload()).toBe(true);
    fireEvent.click(within(dlg).getByRole('button', { name: /Cancel|Stay/ }));
    expect(window.location.hash).toBe('#/traders');
  });
  it('while a send runs every choice and button on the tab is locked, and a second send does nothing', async () => {
    const api = fakeTradersApi();
    const orig = api.createProposal; const gates: (() => void)[] = [];
    api.createProposal = (req) => new Promise((res) => gates.push(() => res(orig(req))));
    await open(api);
    click('Remove item demo_key');
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    fireEvent.click(sendBtn());
    await waitFor(() => expect(gates).toHaveLength(1));
    expect(sel('Players may, category Demo_Rifles').disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Undo remove item demo_key' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Remove category Demo_Rifles' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(sel('Players may, category Demo_Rifles'), { target: { value: '2' } });
    expect(sel('Players may, category Demo_Rifles').value).not.toBe('2');
    gates[0]!();
    await screen.findByTestId('sent-banner');
  });
  it('an error from the service keeps every unsent edit', async () => {
    const api = fakeTradersApi({ createProposal: async () => { throw new Error('P-0005 is already open on Armourer.json.'); } });
    await open(api);
    click('Remove item demo_key');
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    fireEvent.click(sendBtn());
    await screen.findByText('P-0005 is already open on Armourer.json.');
    expect(screen.getByTestId('single-demo_key').className).toContain('going');
    expect(screen.getByText('1 change ready.')).toBeTruthy();
  });
  it('edits to prices and offers are sent together by the one footer button', async () => {
    const api = fakeTradersApi();
    await open(api);
    click('Remove item demo_key');
    click('Open Demo_Rifles');
    fireEvent.change(screen.getByLabelText('New price for demo_fixed'), { target: { value: '700' } });
    await waitFor(() => expect(sendBtn().textContent).toBe('Send 2 changes to Proposals'));
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.sent.map((r) => r.kind)).toEqual(['market-price', 'trader-offer']);
  });
});
