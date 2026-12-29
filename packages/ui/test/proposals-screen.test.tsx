// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import './wait';
import { ProposalsScreen } from '../src/proposals/ProposalsScreen';
import { getLeaveGuard } from '../src/shell/leaveGuard';
import { fakeProposalApi, openSet, typesProposal, priceProposal, sellProposal } from './proposal-fixtures';

afterEach(cleanup);
const show = (api = fakeProposalApi()) => { render(<ProposalsScreen api={api} />); return api; };
const row = (id: string) => screen.getByTestId(`proposal-${id}`);
const box = (id: string) => within(row(id)).getByRole('checkbox') as HTMLInputElement;
const approveBtn = () => screen.getByRole('button', { name: /^Approve \d+ selected$/ }) as HTMLButtonElement;
const focus = (id: string) => fireEvent.click(within(row(id)).getByTestId('focus-' + id));
const changeElsewhere = (api: ReturnType<typeof fakeProposalApi>, id: string, after: number) => { const p = api.list.find((x) => x.id === id)!; p.revision = 'other'; p.preview.fields[0]!.after = after; };
async function ready() { await screen.findByTestId('proposal-P-0001'); }

describe('S-03 Proposals: the list', () => {
  it('shows every open proposal (and no applied or rejected ones) with item, type, change, basis and status', async () => {
    show(); await ready();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Review proposals');
    const ids = screen.getAllByTestId(/^proposal-P/).map((n) => n.getAttribute('data-testid'));
    expect(ids).toEqual(['P-0001', 'P-0002', 'P-0003', 'P-0004', 'P-0005', 'P-0006', 'P-0007'].map((i) => `proposal-${i}`));
    const r = within(row('P-0001'));
    expect(r.getByText('Ratio')).toBeTruthy();
    expect(r.getByText('Economy')).toBeTruthy();
    expect(r.getByText('Nominal: 15 → 30, Min: 10 → 20')).toBeTruthy();
    expect(r.getByText('Arithmetic')).toBeTruthy();
    expect(r.getByText('Ready')).toBeTruthy();
    expect(within(row('P-0002')).getByText('Manual')).toBeTruthy();
  });
  it('filters with chips that show counts, and hides kinds with none', async () => {
    show(); await ready();
    const chips = screen.getByRole('group', { name: /Filter/ });
    expect(within(chips).getAllByRole('button').map((b) => b.textContent)).toEqual(['All7', 'Economy3', 'Pricing4', 'Needs attention4']);
    fireEvent.click(within(chips).getByRole('button', { name: /Pricing/ }));
    expect(screen.getAllByTestId(/^proposal-P/)).toHaveLength(4);
    fireEvent.click(within(chips).getByRole('button', { name: /Needs attention/ }));
    expect(screen.getAllByTestId(/^proposal-P/).map((n) => n.getAttribute('data-testid'))).toEqual(['proposal-P-0003', 'proposal-P-0004', 'proposal-P-0005', 'proposal-P-0006']);
  });
  it('says plainly when there is nothing to review, and when the service cannot be reached', async () => {
    show(fakeProposalApi([]));
    expect(await screen.findByText(/No open proposals/)).toBeTruthy();
    cleanup();
    show(fakeProposalApi(openSet(), { listProposals: async () => { throw new Error('Studio could not be reached.'); } }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not be reached/);
  });
  it('has no demo labels, no mock-up version stamp, no invented AI spend or confidence, and no placeholder sources', async () => {
    show(); await ready();
    const t = document.body.textContent ?? '';
    expect(t).not.toMatch(/DEMO DATA/i);
    expect(t).not.toMatch(/v0\.\d/);
    expect(t).not.toMatch(/£3\.20/);
    expect(t).not.toMatch(/Confidence/);
    expect(t).not.toMatch(/SOURCE LINK/);
    expect(t).toMatch(/£0\.00 of £20\.00/);
  });
});

describe('S-03 Proposals: selection and what can be approved', () => {
  it('selects ready and approved rows by default; conflict and stale rows cannot be selected at all', async () => {
    show(); await ready();
    expect(box('P-0001').checked).toBe(true);
    expect(box('P-0002').checked).toBe(true);
    expect(box('P-0007').checked).toBe(true);
    expect(box('P-0003').checked).toBe(false); // needs the owner's confirmation first
    for (const id of ['P-0004', 'P-0005', 'P-0006']) { expect(box(id).disabled).toBe(true); expect(box(id).checked).toBe(false); }
    expect(approveBtn().textContent).toBe('Approve 3 selected');
    expect(screen.getByTestId('selected-line').textContent).toMatch(/3 selected\. A backup is taken before anything is written\./);
  });
  it('the count follows the checkboxes and the button is off when nothing is selected', async () => {
    show(); await ready();
    fireEvent.click(box('P-0001')); fireEvent.click(box('P-0002')); fireEvent.click(box('P-0007'));
    expect(approveBtn().textContent).toBe('Approve 0 selected');
    expect(approveBtn().disabled).toBe(true);
    fireEvent.click(box('P-0001'));
    expect(approveBtn().disabled).toBe(false);
  });
  it('shows conflicts clearly: the other proposal is named, and the owner can reject one to resolve it', async () => {
    const api = show(); await ready();
    expect(within(row('P-0004')).getByText('Conflict')).toBeTruthy();
    focus('P-0004');
    const adv = screen.getByRole('complementary', { name: 'Advisor' });
    expect(adv.textContent).toMatch(/same value as P-0005/);
    expect(adv.textContent).toMatch(/Reject one before approving/);
    fireEvent.click(within(adv).getByRole('button', { name: 'Reject this proposal' }));
    await waitFor(() => expect(api.calls).toContain('reject P-0004'));
    await waitFor(() => expect(screen.queryByTestId('proposal-P-0004')).toBeNull());
    expect(within(row('P-0005')).queryByText('Conflict')).toBeNull(); // resolved
  });
  it('shows stale proposals clearly and lets the owner make them again or discard them', async () => {
    const api = show(); await ready();
    expect(within(row('P-0006')).getByText('Stale')).toBeTruthy();
    focus('P-0006');
    const adv = screen.getByRole('complementary', { name: 'Advisor' });
    expect(adv.textContent).toMatch(/made from has changed since/i);
    fireEvent.click(within(adv).getByRole('button', { name: 'Make it again' }));
    await waitFor(() => expect(api.calls).toContain('reject P-0006'));
    expect(api.calls.find((c) => c.startsWith('create '))).toContain('"className":"demo_smg_01"');
    expect(api.calls.indexOf(api.calls.find((c) => c.startsWith('create '))!)).toBeLessThan(api.calls.indexOf('reject P-0006')); // new one first, then the old one is dropped
  });
  it('F-685: a proposal that Studio cannot check just now is not "Stale": it says which file, once, and cannot be sent until Studio can look again', async () => {
    const unsure = 'Studio cannot tell just now whether this still fits, because it could not read server-copy/a.json.';
    const p = priceProposal('P-0010', 'demo_smg_02', 400, 520, { status: 'approved', unsure }); p.preview.warnings = ['Something else.', unsure];
    show(fakeProposalApi([...openSet(), p])); await ready(); const r = within(row('P-0010'));
    expect(r.getByText('Not known just now')).toBeTruthy(); for (const other of ['Stale', 'Approved', 'Ready']) expect(r.queryByText(other)).toBeNull();
    expect(box('P-0010').disabled).toBe(true); expect(box('P-0010').checked).toBe(false);
    focus('P-0010'); const adv = screen.getByRole('complementary', { name: 'Advisor' }); const said = adv.textContent!;
    expect(within(adv).getByTestId('unsure').textContent).toContain(`${unsure} Until Studio can tell, this cannot be approved or saved.`);
    expect(said.split(unsure)).toHaveLength(2); expect(said).toContain('Something else.'); expect(said).not.toMatch(/has changed since|Make it again/);
    expect(within(adv).getByRole('button', { name: 'Reject this proposal' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Needs attention/ })); expect(screen.queryByTestId('proposal-P-0010')).toBeTruthy();
  });
  it('FR7 (X-75): a proposal whose save is not confirmed says so, points to History, offers no "Make it again", and cannot be selected or sent', async () => {
    const api = show(fakeProposalApi([...openSet(), priceProposal('P-0010', 'demo_smg_02', 400, 520, { status: 'unconfirmed' })])); await ready();
    expect(within(row('P-0010')).getByText('Save not confirmed')).toBeTruthy();
    expect(within(row('P-0010')).queryByText('Stale')).toBeNull();
    focus('P-0010');
    const adv = screen.getByRole('complementary', { name: 'Advisor' });
    expect(adv.textContent).toMatch(/did not record that the save finished/i);
    expect(adv.textContent).toMatch(/History/);
    expect(within(adv).queryByRole('button', { name: 'Make it again' })).toBeNull();
    expect(within(adv).getByRole('button', { name: 'Discard' })).toBeTruthy();
    expect(box('P-0010').disabled).toBe(true);
    expect(api.calls.filter((c) => c.includes('P-0010'))).toEqual([]);
  });
  it('never sends a conflicting or stale proposal to approve or apply, whatever is clicked', async () => {
    const api = show(); await ready();
    for (const id of ['P-0004', 'P-0005', 'P-0006']) fireEvent.click(box(id));
    fireEvent.click(approveBtn());
    await screen.findByTestId('batch-banner');
    const sent = api.calls.filter((c) => c.startsWith('approve') || c.startsWith('apply')).join(' ');
    expect(sent).not.toMatch(/P-000[456]/);
  });
});

describe('S-03 Proposals: an approval is for the version on the screen (Codex X-5)', () => {
  it('a proposal changed in another window is not approved: the new version is shown, unticked, and nothing is applied until the owner ticks it again', async () => {
    const api = show(fakeProposalApi([typesProposal('P-0001', 'Ratio', [15, 30], [10, 20]), priceProposal('P-0002', 'demo_carbine_01', 900, 1150)])); await ready();
    changeElsewhere(api, 'P-0001', 99);
    fireEvent.click(approveBtn());
    expect((await screen.findByRole('alert')).textContent).toMatch(/P-0001 was changed after you looked at it, so it was not approved/);
    await waitFor(() => expect(within(row('P-0001')).getByText(/Nominal: 15 → 99/)).toBeTruthy());
    expect(box('P-0001').checked).toBe(false);
    expect(box('P-0002').checked).toBe(true);
    expect(within(row('P-0001')).getByText('Changed, look again')).toBeTruthy();
    expect(api.calls.filter((c) => c.startsWith('apply'))).toEqual([]);
    fireEvent.click(box('P-0001'));
    fireEvent.click(approveBtn());
    await screen.findByTestId('batch-banner');
    expect(api.calls.filter((c) => /^(approve|apply)/.test(c))).toEqual(['approve P-0001', 'approve P-0002', 'apply P-0001,P-0002']);
  });
  it('a tick to confirm a value counts only for the value it was given for', async () => {
    const api = show(fakeProposalApi([typesProposal('P-0001', 'Ratio', [15, 30], [10, 20]), sellProposal('P-0003', 'demo_carbine_02')])); await ready();
    const confirmBox = () => within(screen.getByRole('complementary', { name: 'Advisor' })).getByRole('checkbox', { name: /I confirm/ }) as HTMLInputElement;
    fireEvent.click(box('P-0003')); focus('P-0003'); fireEvent.click(confirmBox());
    changeElsewhere(api, 'P-0003', 300);
    fireEvent.click(approveBtn());
    await screen.findByRole('alert');
    await waitFor(() => expect(confirmBox().checked).toBe(false));
    fireEvent.click(box('P-0003'));
    expect(approveBtn().disabled).toBe(true);
    expect(api.calls.filter((c) => /P-0003/.test(c))).toEqual(['refused P-0003']);
  });
  it('a change from an old view is refused: the row and the box he did not type in then show the proposal as it is now, and his own number is kept (review S-5, S-6; Codex X-4)', async () => {
    const api = show(fakeProposalApi([typesProposal('P-0001', 'Ratio', [15, 30], [10, 20])])); await ready();
    const adv = () => within(screen.getByRole('complementary', { name: 'Advisor' }));
    const p = api.list[0]!; p.revision = 'other'; p.preview.fields[0]!.after = 99; p.preview.minInfo!.nominalAfter = 99;
    fireEvent.change(adv().getByLabelText('Min'), { target: { value: '12' } });
    fireEvent.click(adv().getByRole('button', { name: 'Save change' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/was changed after you looked at it, so this change was not made/);
    await waitFor(() => expect((adv().getByLabelText('Nominal') as HTMLInputElement).value).toBe('99'));
    expect((adv().getByLabelText('Min') as HTMLInputElement).value).toBe('12'); // was lost here until 25 Dec 2026 (X-4); the owner agreed: kept, shown, and looked at again
    expect(screen.getByTestId('changed-note').textContent).toContain('Changed in another window: nominal 30 to 99. Your min 12 is kept but not saved. Look again before you approve.');
    expect(api.calls.filter((c) => c.startsWith('change'))).toEqual([]);
    expect(box('P-0001').checked).toBe(false);
    fireEvent.click(box('P-0001'));
    expect(within(row('P-0001')).queryByText('Changed, look again')).toBeNull();
    expect(within(row('P-0001')).getByText('Ready')).toBeTruthy();
  });
  it('a number typed but not saved is never dropped by an approval: Approve waits and says so, and the text stays while another row is looked at (re-check W-1)', async () => {
    const api = fakeProposalApi([typesProposal('P-0001', 'Ratio', [15, 30], [10, 20]), typesProposal('P-0002', 'Big', [100, 200], [50, 100])]);
    show(api); await ready();
    const adv = () => within(screen.getByRole('complementary', { name: 'Advisor' }));
    const min = () => adv().getByLabelText('Min') as HTMLInputElement;
    const type = (v: string) => fireEvent.change(min(), { target: { value: v } });
    focus('P-0001'); type('25');
    expect(approveBtn().matches(':disabled')).toBe(true);
    expect(screen.getByTestId('selected-line').textContent).toContain('Ratio (P-0001) has a number you typed but did not save.');
    focus('P-0002'); expect(min().value).toBe('100');
    expect(approveBtn().matches(':disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Show it' })); expect(min().value).toBe('25');
    type('20'); // the number that is saved: nothing is waiting any more
    expect(approveBtn().matches(':disabled')).toBe(false);
    type('25');
    fireEvent.click(box('P-0001')); // not in this approval, so it does not hold it up
    expect(approveBtn().matches(':disabled')).toBe(false);
    fireEvent.click(box('P-0001'));
    fireEvent.click(adv().getByRole('button', { name: 'Save change' }));
    await screen.findByText(/You have set your own min, 25/);
    await waitFor(() => expect(approveBtn().matches(':disabled')).toBe(false));
    expect(screen.getByTestId('selected-line').textContent).not.toContain('did not save');
  });
  it.each([
    ['own min, then the computed min', [['Min', '25', 'Save change'], [null, '', 'Use the computed min']], '30', '20'],
    ['a nominal there and back', [['Nominal', '50', 'Save change'], ['Nominal', '30', 'Save change']], '30', '20'],
    ['the same number written another way', [['Nominal', '030', 'Save change']], '30', '20'],
  ] as const)('what was typed is forgotten once it is saved, also when the proposal is as it was before: %s (re-check Y-1)', async (_n, steps, nominal, min) => {
    const api = fakeProposalApi([typesProposal('P-0001', 'Ratio', [15, 30], [10, 20])]);
    show(api); await ready(); focus('P-0001');
    const adv = () => within(screen.getByRole('complementary', { name: 'Advisor' }));
    const value = (n: string) => (adv().getByLabelText(n) as HTMLInputElement).value;
    for (const [i, [label, text, button]] of steps.entries()) {
      if (label) fireEvent.change(adv().getByLabelText(label), { target: { value: text } });
      fireEvent.click(adv().getByRole('button', { name: button }));
      await waitFor(() => { expect(api.calls.filter((c) => c.startsWith('change'))).toHaveLength(i + 1); expect(adv().getByRole('button', { name: 'Save change' }).matches(':disabled')).toBe(false); });
    }
    expect([value('Nominal'), value('Min')]).toEqual([nominal, min]);
    expect(approveBtn().matches(':disabled')).toBe(false);
    expect(screen.getByTestId('selected-line').textContent).not.toContain('did not save');
  });
  it('a saved change stays on the screen when the list cannot be read right after it (re-check Z-1)', async () => {
    const api = fakeProposalApi([typesProposal('P-0001', 'Ratio', [15, 30], [10, 20])]);
    show(api); await ready(); focus('P-0001');
    const adv = () => within(screen.getByRole('complementary', { name: 'Advisor' }));
    const list = api.listProposals; let broken = 1;
    api.listProposals = async () => { if (broken-- > 0) throw new Error('Studio could not be reached.'); return list(); };
    fireEvent.change(adv().getByLabelText('Min'), { target: { value: '25' } });
    fireEvent.click(adv().getByRole('button', { name: 'Save change' }));
    await screen.findByText(/could not be reached/);
    await waitFor(() => expect(adv().getByRole('button', { name: 'Save change' }).matches(':disabled')).toBe(false));
    expect((adv().getByLabelText('Min') as HTMLInputElement).value).toBe('25');
  });
  it('a change that is refused keeps what was typed (re-check Y-1)', async () => {
    const api = fakeProposalApi([typesProposal('P-0001', 'Ratio', [15, 30], [10, 20])], { changeProposal: async () => { throw new Error('No room on the disk.'); } });
    show(api); await ready(); focus('P-0001');
    const adv = () => within(screen.getByRole('complementary', { name: 'Advisor' }));
    fireEvent.change(adv().getByLabelText('Min'), { target: { value: '25' } });
    fireEvent.click(adv().getByRole('button', { name: 'Save change' }));
    await screen.findByText(/No room on the disk/);
    await waitFor(() => expect(adv().getByRole('button', { name: 'Save change' }).matches(':disabled')).toBe(false));
    expect((adv().getByLabelText('Min') as HTMLInputElement).value).toBe('25');
    expect(approveBtn().matches(':disabled')).toBe(true);
  });
  it('when a filter hides the proposal with the typed number, "Show it" brings it back (re-check Y-2)', async () => {
    show(fakeProposalApi([typesProposal('P-0001', 'Ratio', [15, 30], [10, 20]), priceProposal('P-0002', 'AKM', 100, 200)])); await ready(); // P-0001 is on the right without a click
    const adv = () => within(screen.getByRole('complementary', { name: 'Advisor' }));
    fireEvent.change(adv().getByLabelText('Min'), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: /^Pricing/ }));
    expect(adv().queryByLabelText('Min')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show it' }));
    expect((adv().getByLabelText('Min') as HTMLInputElement).value).toBe('25');
  });
  it('"Use the computed min" keeps a nominal that was typed but not saved (re-check W-1)', async () => {
    const api = fakeProposalApi([typesProposal('P-0001', 'Ratio', [15, 30], [10, 20])]);
    show(api); await ready(); focus('P-0001');
    const adv = () => within(screen.getByRole('complementary', { name: 'Advisor' }));
    fireEvent.change(adv().getByLabelText('Min'), { target: { value: '25' } });
    fireEvent.click(adv().getByRole('button', { name: 'Save change' }));
    const computed = await adv().findByRole('button', { name: 'Use the computed min' });
    await waitFor(() => expect(computed.matches(':disabled')).toBe(false));
    fireEvent.change(adv().getByLabelText('Nominal'), { target: { value: '60' } });
    fireEvent.click(adv().getByRole('button', { name: 'Use the computed min' }));
    await waitFor(() => expect(adv().queryByRole('button', { name: 'Use the computed min' })).toBeNull());
    expect((adv().getByLabelText('Nominal') as HTMLInputElement).value).toBe('60'); // the saved number: this is a new version of the proposal
  });
  it('while an approval runs, nothing on the right can be pressed or typed in, so no click is lost without a sign; afterwards it works (re-check V-1)', async () => {
    let go = () => {}; const gate = new Promise<void>((r) => { go = r; });
    const api = fakeProposalApi([typesProposal('P-0001', 'Ratio', [15, 30], [10, 20]), typesProposal('P-0002', 'Big', [100, 200], [50, 100])]);
    const apply = api.applyBatch; api.applyBatch = async (ids) => { await gate; return apply(ids); };
    show(api); await ready();
    const adv = () => within(screen.getByRole('complementary', { name: 'Advisor' }));
    const off = () => (['Save change', 'Reject this proposal'] as const).map((n) => adv().getByRole('button', { name: n }).matches(':disabled')).concat(adv().getByLabelText('Min').matches(':disabled'));
    fireEvent.click(box('P-0002')); focus('P-0002');
    expect(off()).toEqual([false, false, false]);
    fireEvent.click(approveBtn());
    expect(off()).toEqual([true, true, true]);
    go(); await screen.findByTestId('batch-banner');
    await waitFor(() => expect(off()).toEqual([false, false, false]));
    fireEvent.change(adv().getByLabelText('Min'), { target: { value: '25' } });
    fireEvent.click(adv().getByRole('button', { name: 'Save change' }));
    expect(off()).toEqual([true, true, true]); // also while a change is being saved
    await screen.findByText(/You have set your own min, 25/);
    await waitFor(() => expect(off()).toEqual([false, false, false]));
  });
  it('a second click on "Save change" sends nothing more, so no false "was changed" appears (re-check T-2)', async () => {
    const api = show(fakeProposalApi([typesProposal('P-0001', 'Ratio', [15, 30], [10, 20])])); await ready();
    const adv = within(screen.getByRole('complementary', { name: 'Advisor' }));
    fireEvent.change(adv.getByLabelText('Min'), { target: { value: '25' } });
    fireEvent.click(adv.getByRole('button', { name: 'Save change' })); fireEvent.click(adv.getByRole('button', { name: 'Save change' }));
    await screen.findByText(/You have set your own min, 25/);
    await waitFor(() => expect(approveBtn().disabled).toBe(false));
    expect(api.calls.filter((c) => /^(change|refused)/.test(c))).toEqual(['change P-0001 {"min":25}']);
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('a change the owner makes here keeps the tick: it is on the screen', async () => {
    show(fakeProposalApi([typesProposal('P-0001', 'Ratio', [15, 30], [10, 20])])); await ready();
    const adv = within(screen.getByRole('complementary', { name: 'Advisor' }));
    fireEvent.change(adv.getByLabelText('Min'), { target: { value: '25' } });
    fireEvent.click(adv.getByRole('button', { name: 'Save change' }));
    await screen.findByText(/You have set your own min, 25/);
    expect(box('P-0001').checked).toBe(true);
    expect(within(row('P-0001')).queryByText('Changed, look again')).toBeNull();
  });
});

describe('S-03 Proposals: explicit confirmation for a sell percentage bfloat16 cannot hold', () => {
  it('needs a ticked confirmation before the proposal can be approved, and sends confirm only then', async () => {
    const api = show(); await ready();
    expect(within(row('P-0003')).getByText('Needs confirmation')).toBeTruthy();
    fireEvent.click(box('P-0003'));
    expect(approveBtn().disabled).toBe(true);
    expect(screen.getByTestId('selected-line').textContent).toMatch(/1 needs? your confirmation/i);
    focus('P-0003');
    const adv = screen.getByRole('complementary', { name: 'Advisor' });
    expect(adv.textContent).toMatch(/257 would become 256 in the game/);
    fireEvent.click(within(adv).getByRole('checkbox', { name: /I confirm/ }));
    expect(approveBtn().disabled).toBe(false);
    fireEvent.click(approveBtn());
    await screen.findByTestId('batch-banner');
    expect(api.calls).toContain('approve P-0003 confirm');
    expect(api.calls.filter((c) => c.startsWith('approve P-0001'))).toEqual(['approve P-0001']); // others do not get a confirmation they never gave
  });
  it('ticking the confirmation does not select the row by itself', async () => {
    show(); await ready();
    focus('P-0003');
    fireEvent.click(within(screen.getByRole('complementary', { name: 'Advisor' })).getByRole('checkbox', { name: /I confirm/ }));
    expect(box('P-0003').checked).toBe(false);
  });
});

describe('S-03 Proposals: the min that comes with a nominal change', () => {
  it('shows nominal and min, the computed min, and the rule in plain words', async () => {
    show(); await ready();
    focus('P-0001');
    const adv = screen.getByRole('complementary', { name: 'Advisor' });
    expect((within(adv).getByLabelText('Nominal') as HTMLInputElement).value).toBe('30');
    expect((within(adv).getByLabelText('Min') as HTMLInputElement).value).toBe('20');
    expect(adv.textContent).toMatch(/computed min is 20/i);
    expect(adv.textContent).toMatch(/same ratio.*rounded up/i);
    expect(adv.textContent).toMatch(/was 15/);
    expect(adv.textContent).toMatch(/was 10/);
  });
  it('lets the owner change the min; only the min is sent', async () => {
    const api = show(); await ready();
    focus('P-0001');
    const adv = screen.getByRole('complementary', { name: 'Advisor' });
    fireEvent.change(within(adv).getByLabelText('Min'), { target: { value: '25' } });
    fireEvent.click(within(adv).getByRole('button', { name: 'Save change' }));
    await waitFor(() => expect(api.calls).toContain('change P-0001 {"min":25}'));
    await waitFor(() => expect(screen.getByRole('complementary', { name: 'Advisor' }).textContent).toMatch(/your own min/i));
  });
  it('a new nominal alone asks the service to recompute the min; both changed sends both', async () => {
    const api = show(); await ready();
    focus('P-0001');
    let adv = screen.getByRole('complementary', { name: 'Advisor' });
    fireEvent.change(within(adv).getByLabelText('Nominal'), { target: { value: '40' } });
    fireEvent.click(within(adv).getByRole('button', { name: 'Save change' }));
    await waitFor(() => expect(api.calls).toContain('change P-0001 {"nominal":40}'));
    adv = screen.getByRole('complementary', { name: 'Advisor' });
    fireEvent.change(within(adv).getByLabelText('Nominal'), { target: { value: '50' } });
    fireEvent.change(within(adv).getByLabelText('Min'), { target: { value: '33' } });
    fireEvent.click(within(adv).getByRole('button', { name: 'Save change' }));
    await waitFor(() => expect(api.calls).toContain('change P-0001 {"nominal":50,"min":33}'));
  });
  it('"Use the computed min" resends the nominal alone', async () => {
    const api = show(fakeProposalApi([typesProposal('P-0001', 'Ratio', [15, 30], [10, 20], {})])); await ready();
    api.list[0]!.preview.minInfo = { ...api.list[0]!.preview.minInfo!, minProposed: 25, overridden: true };
    cleanup(); render(<ProposalsScreen api={api} />); await ready();
    focus('P-0001');
    fireEvent.click(screen.getByRole('button', { name: 'Use the computed min' }));
    await waitFor(() => expect(api.calls).toContain('change P-0001 {"nominal":30}'));
  });
  it('rejects values that are not whole numbers from 0 up, in plain words, without calling the service', async () => {
    const api = show(); await ready();
    focus('P-0001');
    const adv = screen.getByRole('complementary', { name: 'Advisor' });
    for (const bad of ['1.5', '-1', '', 'abc']) {
      fireEvent.change(within(adv).getByLabelText('Min'), { target: { value: bad } });
      fireEvent.click(within(adv).getByRole('button', { name: 'Save change' }));
      expect((await within(adv).findByRole('alert')).textContent).toMatch(/whole number from 0 up/);
    }
    expect(api.calls.some((c) => c.startsWith('change'))).toBe(false);
  });
  it('shows no min editor for proposals that are not nominal changes', async () => {
    show(); await ready();
    focus('P-0002');
    expect(within(screen.getByRole('complementary', { name: 'Advisor' })).queryByLabelText('Min')).toBeNull();
  });
});

describe('S-03 Proposals: the exact change', () => {
  it('shows the file, each field with old and new value, and the exact bytes with their surroundings', async () => {
    show(); await ready();
    focus('P-0001');
    const exact = screen.getByTestId('exact-change');
    expect(exact.textContent).toContain('server-copy/db/types.xml');
    expect(exact.textContent).toMatch(/nominal/);
    expect(exact.textContent).toMatch(/old: 15/);
    expect(exact.textContent).toMatch(/new: 30/);
    expect(exact.textContent).toContain('bytes 120 to 122');
    expect(exact.textContent).toContain('<nominal>[15 → 30]</nominal>');
  });
  it('shows notes such as how many variants follow a price', async () => {
    show(); await ready();
    focus('P-0002');
    expect(screen.getByRole('complementary', { name: 'Advisor' }).textContent).toMatch(/1 variant without an entry of their own follow this price/);
  });
  it('is honest about the basis: no AI in M1, no sources to show', async () => {
    show(); await ready();
    focus('P-0002');
    const adv = screen.getByRole('complementary', { name: 'Advisor' });
    expect(adv.textContent).toMatch(/Made by hand/i);
    expect(adv.textContent).toMatch(/no AI/i);
  });
});

describe('S-03 Proposals: approve and apply as one batch', () => {
  it('approves what is not yet approved, applies all selected in ONE batch, shows the batch id and a link to History', async () => {
    const api = show(); await ready();
    fireEvent.click(approveBtn());
    const banner = await screen.findByTestId('batch-banner');
    expect(api.calls.filter((c) => c.startsWith('apply'))).toEqual(['apply P-0001,P-0002,P-0007']);
    expect(api.calls).toContain('approve P-0001');
    expect(api.calls).toContain('approve P-0002');
    expect(api.calls.some((c) => c === 'approve P-0007')).toBe(false); // already approved
    expect(banner.textContent).toMatch(/Batch B-0004/);
    expect(banner.textContent).toMatch(/3 proposals applied/);
    expect(banner.textContent).toMatch(/backup taken and verified/i);
    const link = within(banner.parentElement!).getByRole('link', { name: 'See in history' });
    expect(link.getAttribute('href')).toBe('#/history');
    await waitFor(() => expect(screen.queryByTestId('proposal-P-0001')).toBeNull()); // applied proposals leave the open list
  });
  it('FR7 (X-78): when Studio could not finish updating Git\'s staging area, the banner says so in plain words', async () => {
    const api = fakeProposalApi(openSet(), { applyBatch: async () => ({ batch: 'B-0004', commit: 'abc', tags: { before: 'b', after: 'a' }, snapshotsVerified: true, stagingNote: 'Studio could not finish updating Git\'s staging area.' }) });
    show(api); await ready();
    fireEvent.click(approveBtn());
    expect((await screen.findByTestId('batch-banner')).textContent).toMatch(/could not finish updating Git's staging area/);
  });
  it('shows the service\'s plain message when applying fails, keeps the proposals, and shows no success banner', async () => {
    const api = fakeProposalApi(openSet(), { applyBatch: async () => { throw new Error('Files in the working copy were changed outside Studio and not committed.'); } });
    show(api); await ready();
    fireEvent.click(approveBtn());
    expect((await screen.findByRole('alert')).textContent).toMatch(/outside Studio/);
    expect(screen.queryByTestId('batch-banner')).toBeNull();
    expect(screen.getByTestId('proposal-P-0001')).toBeTruthy();
    expect(approveBtn().disabled).toBe(false); // can be tried again
  });
  it('stops before applying anything if an approval is refused', async () => {
    const base = fakeProposalApi();
    const api = fakeProposalApi(openSet(), { approveProposal: async (id, c, r) => { if (id === 'P-0002') throw new Error('P-0002 is stale.'); return base.approveProposal(id, c, r); } });
    show(api); await ready();
    fireEvent.click(approveBtn());
    expect((await screen.findByRole('alert')).textContent).toMatch(/P-0002 is stale/);
    expect(api.calls.some((c) => c.startsWith('apply'))).toBe(false);
  });
  it('cannot be double-submitted', async () => {
    const api = show(); await ready();
    fireEvent.click(approveBtn()); fireEvent.click(approveBtn());
    await screen.findByTestId('batch-banner');
    expect(api.calls.filter((c) => c.startsWith('apply'))).toHaveLength(1);
  });
});

describe('Codex review of 23 Dec 2026: numbers typed but not saved, and proposals that changed', () => {
  const adv = () => within(screen.getByRole('complementary', { name: 'Advisor' }));
  const value = (n: string) => (adv().getByLabelText(n) as HTMLInputElement).value;
  const type = (n: string, v: string) => fireEvent.change(adv().getByLabelText(n), { target: { value: v } });
  const idle = () => waitFor(() => expect(adv().getByRole('button', { name: 'Save change' }).matches(':disabled')).toBe(false));
  const reloadStopped = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
  const two = () => [typesProposal('P-0001', 'Ratio', [15, 30], [10, 20]), typesProposal('P-0002', 'Big', [100, 200], [50, 100])];

  it('X-2: leaving asks first while a typed number is not saved, ticked or not, and Cancel keeps it', async () => {
    show(fakeProposalApi(two())); await ready(); focus('P-0001');
    expect([getLeaveGuard()!.dirty(), reloadStopped()]).toEqual([false, false]);
    fireEvent.click(box('P-0001')); type('Min', '25');
    expect([getLeaveGuard()!.dirty(), reloadStopped()]).toEqual([true, true]);
    act(() => getLeaveGuard()!.ask('#/economy', 'push'));
    const d = within(screen.getByRole('dialog'));
    expect(screen.getByRole('dialog').textContent).toContain('You typed numbers for a proposal and did not save them. Leave and lose them? The proposal stays as saved.');
    fireEvent.click(d.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull(); expect(value('Min')).toBe('25');
    focus('P-0002'); type('Nominal', '250');
    act(() => getLeaveGuard()!.ask('#/economy', 'push'));
    expect(screen.getByRole('dialog').textContent).toContain('You typed numbers for 2 proposals and did not save them.');
  });
  it('X-2: a number that is saved, or put back, no longer asks; nor does one of a proposal that was discarded', async () => {
    show(fakeProposalApi(two())); await ready(); focus('P-0001');
    type('Min', '25'); type('Min', '20'); expect(getLeaveGuard()!.dirty()).toBe(false);
    type('Min', '25'); fireEvent.click(adv().getByRole('button', { name: 'Save change' }));
    await screen.findByText(/You have set your own min, 25/); await idle();
    expect(getLeaveGuard()!.dirty()).toBe(false);
    type('Min', '26'); expect(getLeaveGuard()!.dirty()).toBe(true);
    fireEvent.click(adv().getByRole('button', { name: 'Reject this proposal' }));
    await waitFor(() => expect(screen.queryByTestId('proposal-P-0001')).toBeNull());
    await waitFor(() => expect(getLeaveGuard()!.dirty()).toBe(false));
  });
  /** Ratio is typed on and left out; approving Big, in the same file, makes it stale, as the service does. */
  async function madeStale() {
    const api = fakeProposalApi(two());
    const apply = api.applyBatch; api.applyBatch = async (ids) => { const r = await apply(ids); for (const p of api.list) if (p.status === 'pending') p.status = 'stale'; return r; };
    api.createProposal = async (req) => { api.calls.push(`create ${JSON.stringify(req)}`); const p = typesProposal('P-0003', 'Ratio', [15, 30], [12, 24]); api.list.push(p); return structuredClone(p); };
    show(api); await ready(); focus('P-0001');
    type('Min', '25'); fireEvent.click(box('P-0001'));
    fireEvent.click(approveBtn());
    await screen.findByTestId('batch-banner');
    await waitFor(() => expect(within(row('P-0001')).getByText('Stale')).toBeTruthy());
    return api;
  }
  it('X-13: a number typed on an unticked proposal is still there when another approval makes it out of date, and goes along with "Make it again"', async () => {
    const api = await madeStale();
    expect(screen.getByTestId('typed-not-saved').textContent).toContain('You typed min 25 here and did not save it. It goes along when you press "Make it again"; then press "Save change".');
    const text = screen.getByRole('complementary', { name: 'Advisor' }).textContent!;
    expect(text).toContain('It is out of date, so it cannot be edited.'); expect(text).not.toContain('Approved proposals cannot be edited');
    expect(getLeaveGuard()!.dirty()).toBe(true);
    fireEvent.click(adv().getByRole('button', { name: 'Make it again' }));
    await waitFor(() => expect(api.calls).toContain('reject P-0001')); await idle();
    expect([value('Nominal'), value('Min')]).toEqual(['30', '25']); // on the new proposal; the box he did not touch has its own number
    expect(row('P-0003').className).toBe('pick'); expect(screen.queryByTestId('proposal-P-0001')).toBeNull();
    expect(screen.getByTestId('selected-line').textContent).toContain('Ratio (P-0003) has a number you typed but did not save.');
    expect(approveBtn().matches(':disabled')).toBe(true);
    fireEvent.click(adv().getByRole('button', { name: 'Save change' }));
    await waitFor(() => expect(api.calls).toContain('change P-0003 {"min":25}')); await idle();
    expect(getLeaveGuard()!.dirty()).toBe(false);
  });
  it('X-13: "Drop what I typed" forgets it, and a new proposal then starts with its own numbers', async () => {
    const api = await madeStale();
    fireEvent.click(adv().getByRole('button', { name: 'Drop what I typed' }));
    expect(screen.queryByTestId('typed-not-saved')).toBeNull(); expect(getLeaveGuard()!.dirty()).toBe(false);
    fireEvent.click(adv().getByRole('button', { name: 'Make it again' }));
    await waitFor(() => expect(api.calls).toContain('reject P-0001')); await idle();
    expect([value('Nominal'), value('Min')]).toEqual(['30', '24']); expect(getLeaveGuard()!.dirty()).toBe(false);
  });
  it('X-13: when it cannot be made again, what was typed stays', async () => {
    const api = await madeStale(); api.createProposal = async () => { throw new Error('No room on the disk.'); };
    fireEvent.click(adv().getByRole('button', { name: 'Make it again' }));
    await screen.findByText(/No room on the disk/);
    expect(screen.getByTestId('typed-not-saved').textContent).toContain('You typed min 25 here');
  });
  it('X-14: a proposal that changed is named below the list, also when a filter hides it, and "Show it" brings it back', async () => {
    const api = show(fakeProposalApi([typesProposal('P-0001', 'Ratio', [15, 30], [10, 20]), priceProposal('P-0002', 'AKM', 100, 200)])); await ready();
    fireEvent.click(screen.getByRole('button', { name: /^Pricing/ }));
    expect(screen.queryByTestId('look-again')).toBeNull();
    changeElsewhere(api, 'P-0001', 99);
    fireEvent.click(approveBtn());
    const note = await screen.findByTestId('look-again');
    expect(note.textContent).toContain('Ratio (P-0001) changed after you looked, so it is not ticked. Look again, then tick it.');
    expect(screen.queryByTestId('proposal-P-0001')).toBeNull(); // the filter still hides it
    fireEvent.click(within(note).getByRole('button', { name: 'Show it' }));
    expect(row('P-0001').className).toBe('pick'); expect(within(row('P-0001')).getByText('Changed, look again')).toBeTruthy();
    fireEvent.click(box('P-0001'));
    expect(screen.queryByTestId('look-again')).toBeNull();
  });
});
