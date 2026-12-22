// @vitest-environment jsdom
// Step 7c follow-up. Fix 1 and 2 (F-001, F-002, M-12, P-01): while a send runs everything is locked and leaving asks first.
// Fix 4 (F-004, M-13): an existing value above 999 never blocks the screen. Fix 5 (F-007): a late price preview is ignored after a file change.
// Also the two breaks no test caught before (F-008): sending while a preview is pending, and a second send while one runs.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import { sameEditText } from '../src/economy/ItemRow';
import { fakeEcoApi, typesData, FILE, type EcoApi } from './eco-fixtures';
import type { TypesData } from '../src/api';

const MOD = 'server-copy/mods/X/x_types.xml';
const tick = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const minBox = (n: string) => screen.getByLabelText(`Min for ${n}`) as HTMLInputElement;
const nomBox = (n: string) => screen.getByLabelText(`Nominal for ${n}`) as HTMLInputElement;
const select = () => screen.getByLabelText('Types file') as HTMLSelectElement;
const link = (name: string) => within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: new RegExp(`^${name}`) });
const sendBtn = () => screen.getByRole('button', { name: /^Send (\d+ changes? |changes )?to Proposals$/ }) as HTMLButtonElement;
const unload = () => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; };
const set = (el: HTMLInputElement, v: string) => fireEvent.change(el, { target: { value: v } });

function twoFiles(otherData?: (d: TypesData) => void, mainData?: TypesData): EcoApi {
  const main = mainData ?? typesData();
  const other = typesData(); other.path = MOD; other.entries = [{ ...other.entries[0]!, name: 'Mod_Thing' }];
  otherData?.(other);
  return fakeEcoApi({
    listTypesFiles: async () => [{ path: MOD, kind: 'types', ok: true, issues: [] }, { path: FILE, kind: 'types', ok: true, issues: [] }],
    getTypes: async (f) => (f === FILE ? main : other),
  }, main);
}
/** Proposals that only answer when the test lets them (a slow send). */
function slowSend(api: EcoApi) {
  const orig = api.createProposal; const started: Record<string, unknown>[] = []; const gates: (() => void)[] = [];
  api.createProposal = (req) => { started.push(req); return new Promise((res) => gates.push(() => res(orig(req)))); };
  const release = async (n = 1) => { for (let i = 0; i < n; i++) { await waitFor(() => expect(gates.length).toBeGreaterThan(0)); gates.shift()!(); await tick(5); } };
  return { started, release };
}
/** Price previews that only answer when the test lets them. */
function slowPreview(api: EcoApi) {
  const orig = api.previewMin; const waiting: (() => void)[] = [];
  api.previewMin = (f, n, nom) => new Promise((res) => waiting.push(() => res(orig(f, n, nom))));
  return { waiting, answerAll: async () => { while (waiting.length) waiting.shift()!(); await tick(5); } };
}
async function open(api: EcoApi) {
  window.location.hash = '#/economy';
  render(<App api={api} />);
  await screen.findByTestId('item-Demo_Rifle');
}
const editTwo = () => { set(minBox('Demo_Bread'), '25'); set(minBox('Demo_Hammer'), '3'); };

beforeEach(() => { window.location.hash = '#/economy'; localStorage.clear(); localStorage.setItem('studio.economy.mode.v1', 'advanced'); }); // T2: no remembered Economy filters between tests
afterEach(() => { cleanup(); window.location.hash = ''; });

describe('fixes 1 and 2: while a send runs, everything is locked', () => {
  it('the Types file box and every Nominal and Min box are disabled, then free again when it ends', async () => {
    const api = twoFiles(); const s = slowSend(api);
    await open(api); editTwo();
    fireEvent.click(sendBtn());
    await waitFor(() => expect(s.started).toHaveLength(1));
    expect(select().disabled).toBe(true);
    const boxes = screen.getAllByLabelText(/^(Nominal|Min) for /) as HTMLInputElement[];
    expect(boxes.length).toBeGreaterThan(20);
    expect(boxes.filter((b) => !b.disabled)).toEqual([]);
    expect(sendBtn().disabled).toBe(true);
    await s.release(2);
    await screen.findByTestId('sent-banner');
    expect(select().disabled).toBe(false);
    expect(minBox('Demo_Rifle').disabled).toBe(false);
  });
  it('nothing can be typed during a send, and the proposals hold the values the send started with', async () => {
    const api = twoFiles(); const s = slowSend(api);
    await open(api); editTwo();
    fireEvent.click(sendBtn());
    await waitFor(() => expect(s.started).toHaveLength(1));
    set(minBox('Demo_Hammer'), '999'); set(nomBox('Demo_Hammer'), '500'); set(minBox('Demo_Rifle'), '1');
    expect(minBox('Demo_Hammer').value).toBe('3');
    expect(nomBox('Demo_Hammer').value).toBe('10');
    expect(minBox('Demo_Rifle').value).toBe('12');
    await s.release(2);
    await screen.findByTestId('sent-banner');
    expect(api.made).toEqual([{ kind: 'types', file: FILE, name: 'Demo_Bread', min: 25 }, { kind: 'types', file: FILE, name: 'Demo_Hammer', min: 3 }]);
  });
  it('the sidebar, the Back button and a file switch show a leave dialog that says a send is in progress and does not say nothing was proposed', async () => {
    const api = twoFiles(); const s = slowSend(api);
    await open(api); editTwo();
    fireEvent.click(sendBtn());
    await waitFor(() => expect(s.started).toHaveLength(1));
    // sidebar
    expect(fireEvent.click(link('History and backups'))).toBe(false);
    let d = await screen.findByRole('dialog');
    expect(d.textContent).toMatch(/send is still in progress/i);
    expect(d.textContent).toMatch(/some proposals may already exist/i);
    expect(d.textContent).not.toMatch(/Nothing has been written or proposed/);
    expect(document.activeElement).toBe(within(d).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(within(d).getByRole('button', { name: 'Cancel' }));
    expect(window.location.hash).toBe('#/economy');
    // Back button
    window.location.hash = '#/history';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    d = await screen.findByRole('dialog');
    expect(d.textContent).toMatch(/send is still in progress/i);
    fireEvent.click(within(d).getByRole('button', { name: 'Cancel' }));
    await tick();
    expect(window.location.hash).toBe('#/economy');
    // a file switch (the box is disabled, so this is only reachable by a program)
    fireEvent.change(select(), { target: { value: MOD } });
    d = await screen.findByRole('dialog');
    expect(d.textContent).toMatch(/send is still in progress/i);
    expect(d.textContent).not.toMatch(/Nothing has been written or proposed/);
    fireEvent.click(within(d).getByRole('button', { name: 'Cancel' }));
    expect(select().value).toBe(FILE);
    await s.release(2);
    await screen.findByTestId('sent-banner');
  });
  it('the browser leave prompt is set while a send runs', async () => {
    const api = twoFiles(); const s = slowSend(api);
    await open(api); editTwo();
    fireEvent.click(sendBtn());
    await waitFor(() => expect(s.started).toHaveLength(1));
    expect(unload()).toBe(true);
    await s.release(2);
    await screen.findByTestId('sent-banner');
    await waitFor(() => expect(unload()).toBe(false)); // the leave prompt is removed in an effect that can run just after the banner is drawn (CI timing)
  });
  it('if the file is switched anyway, no proposal is made for another file and the banner is not shown on the wrong file', async () => {
    const api = twoFiles(); const s = slowSend(api);
    await open(api); editTwo();
    fireEvent.click(sendBtn());
    await waitFor(() => expect(s.started).toHaveLength(1));
    fireEvent.change(select(), { target: { value: MOD } });
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Switch anyway/ }));
    await screen.findByTestId('item-Mod_Thing');
    await s.release(2);
    await tick(60);
    expect(s.started.map((r) => r.file)).toEqual([FILE, FILE]);
    expect(api.made.map((r) => r.file)).toEqual([FILE, FILE]);
    expect(screen.queryByTestId('sent-banner')).toBeNull();
    expect(select().value).toBe(MOD);
  });
  it('the banner shows on the file the send was made for', async () => {
    const api = twoFiles(); const s = slowSend(api);
    await open(api); editTwo();
    fireEvent.click(sendBtn());
    await s.release(2);
    expect((await screen.findByTestId('sent-banner')).textContent).toMatch(/2 proposals made/);
    expect(select().value).toBe(FILE);
    expect(api.made.every((r) => r.file === FILE)).toBe(true);
  });
  it('a second send while one is running makes no second set of proposals', async () => {
    const api = twoFiles(); const s = slowSend(api);
    await open(api); editTwo();
    fireEvent.click(sendBtn());
    await waitFor(() => expect(s.started).toHaveLength(1));
    expect(sendBtn().disabled).toBe(true); // a second send is impossible, not just ignored
    fireEvent.click(sendBtn()); fireEvent.click(sendBtn());
    await s.release(2);
    await screen.findByTestId('sent-banner');
    await tick(40);
    expect(s.started).toHaveLength(2);
    expect(api.made).toHaveLength(2);
  });
  it('two clicks in the same instant start one send (the guard does not rely on the button having redrawn)', async () => {
    const api = twoFiles(); const s = slowSend(api);
    await open(api); editTwo();
    const b = sendBtn();
    act(() => { b.click(); b.click(); b.click(); });
    await s.release(2);
    await screen.findByTestId('sent-banner');
    await tick(40);
    expect(s.started).toHaveLength(2);
    expect(api.made).toHaveLength(2);
  });
  it('until the list of open proposals is refreshed the send still counts as unsent work, even with no edits left', async () => {
    const api = twoFiles(); const s = slowSend(api);
    let answer!: () => void; const orig = api.listProposals; let calls = 0;
    api.listProposals = (...a) => (++calls > 1 ? new Promise((r) => { answer = () => r(orig(...a)); }) : orig(...a)); // the first call is the screen opening
    await open(api); set(minBox('Demo_Bread'), '25');
    fireEvent.click(sendBtn());
    await s.release(1);
    await waitFor(() => expect(answer).toBeTypeOf('function'));
    await waitFor(() => expect(screen.getByTestId('item-Demo_Bread').className).not.toContain('pick')); // no unsent edit is left
    expect(unload()).toBe(true);
    expect(fireEvent.click(link('History and backups'))).toBe(false);
    const d = await screen.findByRole('dialog');
    expect(d.textContent).toMatch(/send is still in progress/i);
    fireEvent.click(within(d).getByRole('button', { name: 'Cancel' }));
    answer();
    await screen.findByTestId('sent-banner');
    await waitFor(() => expect(unload()).toBe(false)); // the leave prompt is removed in an effect that can run just after the banner is drawn (CI timing)
  });
  it('a send cannot start while a price preview is pending', async () => {
    const api = twoFiles(); const p = slowPreview(api);
    await open(api);
    set(nomBox('Demo_Rifle'), '25');
    await waitFor(() => expect(p.waiting).toHaveLength(1));
    expect(sendBtn().disabled).toBe(true);
    fireEvent.click(sendBtn());
    expect(api.made).toEqual([]);
    await p.answerAll();
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    expect(minBox('Demo_Rifle').value).toBe('15');
  });
  it('"Send N changes" matches what is on screen while previews answer late', async () => {
    const api = twoFiles(); const p = slowPreview(api);
    await open(api);
    set(nomBox('Demo_Rifle'), '25'); set(nomBox('Demo_Bread'), '40'); set(minBox('Demo_Hammer'), '3');
    fireEvent.click(screen.getByRole('button', { name: 'Show filters' })); // T2 (DV-058): the filter rows are folded by default
    fireEvent.click(within(screen.getByRole('group', { name: 'Group' })).getByRole('button', { name: /^weapons/ }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Tier' })).getByRole('button', { name: /^Unique$/ }));
    const onScreen = () => screen.getAllByTestId(/^item-/).filter((r) => r.className.includes('pick')).map((r) => r.getAttribute('data-testid'));
    expect(onScreen()).toEqual(['item-Demo_Rifle', 'item-Demo_Bread', 'item-Demo_Hammer']);
    expect(sendBtn().textContent).toBe('Send 3 changes to Proposals');
    expect(sendBtn().disabled).toBe(true); // two previews are still out
    await p.answerAll();
    expect(onScreen()).toHaveLength(3);
    expect(sendBtn().textContent).toBe('Send 3 changes to Proposals');
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    expect(screen.getByTestId('kept-note').textContent).toMatch(/3 shown only because of unsent edits/);
  });
});

describe('fix 2: an edit is removed only if its text has not changed since the send began', () => {
  const e = (nominal: string, min: string) => ({ nominal, min, minTouched: false, hint: null, pending: false });
  it('same text: removable; different text or gone: kept', () => {
    expect(sameEditText(e('25', '15'), e('25', '15'))).toBe(true);
    expect(sameEditText(e('25', '15'), e('25', '16'))).toBe(false);
    expect(sameEditText(e('25', '15'), e('26', '15'))).toBe(false);
    expect(sameEditText(e('25', '15'), undefined)).toBe(false);
  });
});

describe('fix 4: an existing value above 999 never blocks editing', () => {
  const planted = () => { const d = typesData(); const x = d.entries.find((r) => r.name === 'Demo_Hammer')!; x.nominal = 1200; x.min = 900; const y = d.entries.find((r) => r.name === 'Demo_Bread')!; y.min = 1500; y.nominal = 2000; return d; };
  const show = (api = fakeEcoApi(undefined, planted())) => { window.location.hash = '#/economy'; render(<App api={api} />); return api; };
  it('shows a small note on the row, and the row is still listed', async () => {
    show(); await screen.findByTestId('item-Demo_Hammer');
    expect(within(screen.getByTestId('item-Demo_Hammer')).getByText(/existing nominal \(1200\) is above the 0 to 999 limit/i)).toBeTruthy();
    expect(within(screen.getByTestId('item-Demo_Bread')).getByText(/existing min \(1500\) is above the 0 to 999 limit/i)).toBeTruthy();
    expect(within(screen.getByTestId('item-Demo_Rifle')).queryByText(/above the 0 to 999 limit/)).toBeNull();
    expect(nomBox('Demo_Hammer').value).toBe('1200');
  });
  it('editing only the min leaves the screen working: no refusal, send enabled, only the min is sent', async () => {
    const api = show(); await screen.findByTestId('item-Demo_Hammer');
    set(minBox('Demo_Hammer'), '7');
    expect(within(screen.getByTestId('item-Demo_Hammer')).queryByText(/Use a whole number/)).toBeNull();
    expect(sendBtn().disabled).toBe(false);
    fireEvent.click(sendBtn());
    await screen.findByTestId('sent-banner');
    expect(api.made).toEqual([{ kind: 'types', file: FILE, name: 'Demo_Hammer', min: 7 }]);
  });
  it('editing only the nominal of a row whose min is above 999 works too', async () => {
    const api = show(); await screen.findByTestId('item-Demo_Bread');
    set(nomBox('Demo_Bread'), '40');
    await waitFor(() => expect(within(screen.getByTestId('item-Demo_Bread')).getByText(/computed min/i)).toBeTruthy());
    expect(within(screen.getByTestId('item-Demo_Bread')).queryByText(/Use a whole number/)).toBeNull();
    expect(sendBtn().disabled).toBe(false);
    fireEvent.click(sendBtn()); await screen.findByTestId('sent-banner');
    expect(api.made[0]).toMatchObject({ name: 'Demo_Bread', nominal: 40 });
    expect(Number((api.made[0] as { min: number }).min)).toBeLessThanOrEqual(40);
  });
  it('other rows are not blocked, and a value the owner types is still held to 0 to 999', async () => {
    show(); await screen.findByTestId('item-Demo_Hammer');
    set(minBox('Demo_Rifle'), '13');
    expect(sendBtn().disabled).toBe(false);
    set(minBox('Demo_Hammer'), '1100');
    expect(within(screen.getByTestId('item-Demo_Hammer')).getByText('Use a whole number from 0 to 999 in both boxes.')).toBeTruthy();
    expect(sendBtn().disabled).toBe(true);
    set(minBox('Demo_Hammer'), '900'); // back to the original text: not an edit, not an error
    expect(sendBtn().disabled).toBe(false);
    set(nomBox('Demo_Hammer'), '1201');
    expect(within(screen.getByTestId('item-Demo_Hammer')).getByText(/from 0 to 999/)).toBeTruthy();
    expect(sendBtn().disabled).toBe(true);
  });
});

describe('fix 5: a price preview that answers after the file changed is ignored', () => {
  it('even when the owner has typed the same number in the same-named item of the new file (the late answer must not be used for it)', async () => {
    const api = twoFiles((o) => { o.entries = [{ ...o.entries[0]!, name: 'Demo_Bread', nominal: 50, min: 40 }]; });
    const p = slowPreview(api);
    await open(api);
    set(nomBox('Demo_Bread'), '40');
    await waitFor(() => expect(p.waiting).toHaveLength(1));
    fireEvent.change(select(), { target: { value: MOD } });
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Discard the edits and switch/ }));
    await waitFor(() => expect(nomBox('Demo_Bread').value).toBe('50'));
    set(nomBox('Demo_Bread'), '40'); // the same text, in the other file
    await waitFor(() => expect(p.waiting).toHaveLength(2));
    p.waiting.shift()!(); // only the OLD file's answer arrives (min 27 by its own numbers)
    await tick(40);
    expect(minBox('Demo_Bread').value).toBe('40'); // still the new file's own number, not 27
    expect(within(screen.getByTestId('item-Demo_Bread')).queryByText(/computed min/i)).toBeNull();
    expect(sendBtn().disabled).toBe(true); // still waiting for its own answer
  });
  it('does not touch the same-named item in the other file', async () => {
    const api = twoFiles((o) => { o.entries = [{ ...o.entries[0]!, name: 'Demo_Bread', nominal: 50, min: 40 }]; });
    const p = slowPreview(api);
    await open(api);
    set(nomBox('Demo_Bread'), '40'); // the preview for FILE is still out
    await waitFor(() => expect(p.waiting).toHaveLength(1));
    fireEvent.change(select(), { target: { value: MOD } });
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Discard the edits and switch/ }));
    await waitFor(() => expect(nomBox('Demo_Bread').value).toBe('50'));
    await p.answerAll(); // the late answer arrives now
    await tick(40);
    expect(nomBox('Demo_Bread').value).toBe('50');
    expect(minBox('Demo_Bread').value).toBe('40');
    expect(screen.getByTestId('item-Demo_Bread').className).not.toContain('pick');
    expect(within(screen.getByTestId('item-Demo_Bread')).queryByText(/computed min/i)).toBeNull();
    expect(sendBtn().disabled).toBe(true);
    expect(unload()).toBe(false);
  });
});
