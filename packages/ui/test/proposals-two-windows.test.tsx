// @vitest-environment jsdom
// Proposals with a second Studio window open, or with an answer that never came: Codex X-4 (24 Dec 2026), F-293, F-294 and F-296. SYNTHETIC proposals.
import { StrictMode } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import './wait';
import { ApiFailure, type Proposal } from '../src/api';
import { ProposalsScreen } from '../src/proposals/ProposalsScreen';
import { getLeaveGuard } from '../src/shell/leaveGuard';
import { fakeProposalApi, priceProposal, sellProposal, typesProposal, type ProposalApi } from './proposal-fixtures';

afterEach(cleanup);
const row = (id: string) => screen.getByTestId(`proposal-${id}`);
const box = (id: string) => within(row(id)).getByRole('checkbox') as HTMLInputElement;
const adv = () => within(screen.getByRole('complementary', { name: 'Advisor' }));
const button = (name: string) => adv().getByRole('button', { name });
const input = (n: string) => adv().getByLabelText(n) as HTMLInputElement;
const numbers = () => [input('Nominal').value, input('Min').value];
const type = (n: string, v: string) => fireEvent.change(input(n), { target: { value: v } });
const focus = (id: string) => fireEvent.click(screen.getByTestId(`focus-${id}`));
const filter = (name: RegExp) => fireEvent.click(within(screen.getByRole('group', { name: 'Filter proposals' })).getByRole('button', { name }));
const approveBtn = () => screen.getByRole('button', { name: /^Approve \d+ selected$/ }) as HTMLButtonElement;
const note = () => screen.queryByTestId('changed-note')?.textContent ?? '';
const gone = () => screen.queryAllByTestId('typed-gone').map((n) => n.textContent);
const dirty = () => getLeaveGuard()!.dirty();
/** Everything the last click set going is done. */
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
const press = async (b: HTMLElement) => { fireEvent.click(b); await settle(); };
const calls = (api: ProposalApi, what: RegExp) => api.calls.filter((c) => what.test(c));

const ratio = (o: Partial<Proposal> = {}) => typesProposal('P-0001', 'Ratio', [15, 30], [10, 20], o);
const akm = (o: Partial<Proposal> = {}) => priceProposal('P-0002', 'AKM', 100, 200, o);
async function show(list: Proposal[], over: Parameters<typeof fakeProposalApi>[1] = {}) {
  const api = fakeProposalApi(list, over);
  render(<ProposalsScreen api={api} />); await screen.findByTestId(`proposal-${list[0]!.id}`);
  return api;
}
/** The numbers of a proposal as another window saved them. */
function changeElsewhere(api: ProposalApi, id: string, nominal: number, min: number) {
  const p = api.list.find((x) => x.id === id)!;
  Object.assign(p.preview.minInfo!, { nominalAfter: nominal, minProposed: min }); p.preview.fields[0]!.after = nominal; p.preview.fields[1]!.after = min; p.revision = `other-${nominal}-${min}`;
}
const statusElsewhere = (api: ProposalApi, id: string, status: Proposal['status']) => {
  const p = api.list.find((x) => x.id === id)!; p.status = status;
  if (status === 'rejected') for (const o of api.list) o.conflictsWith = o.conflictsWith.filter((c) => c !== id);
};
const LOST = 'Studio could not be reached. Is the Studio service running?';
/** The next answer of this call never comes. `done`: the service did it all the same. */
function lose(api: ProposalApi, call: 'listProposals' | 'changeProposal' | 'rejectProposal' | 'applyBatch', done: boolean) {
  const real = api[call] as (...a: unknown[]) => Promise<unknown>;
  (api as unknown as Record<string, unknown>)[call] = async (...a: unknown[]) => { (api as unknown as Record<string, unknown>)[call] = real; if (done) await real(...a); throw new Error(LOST); };
}
/** Any other action: the screen only hears of the other window when it asks for the list again. */
const approveOther = async () => { await press(approveBtn()); await screen.findByTestId('batch-banner'); };

describe('X-4: a proposal is changed in another window while a number for it is typed and not saved', () => {
  async function changedWhileTyping(nominal = 45, min = 30) {
    const api = await show([ratio(), akm()]); focus('P-0001');
    fireEvent.click(box('P-0001')); type('Min', '25'); expect(dirty()).toBe(true);
    changeElsewhere(api, 'P-0001', nominal, min);
    await approveOther();
    return api;
  }
  it('his number stays, the other box follows, the note says what changed, the row is not ticked, and leaving still asks', async () => {
    await changedWhileTyping();
    expect(numbers()).toEqual(['45', '25']);
    expect(note()).toContain('Changed in another window: nominal 30 to 45, min 20 to 30. Your min 25 is kept but not saved. Look again before you approve.');
    expect(box('P-0001').checked).toBe(false); expect(within(row('P-0001')).getByText('Changed, look again')).toBeTruthy();
    expect(screen.getByTestId('look-again').textContent).toContain('Ratio (P-0001) changed after you looked');
    expect(approveBtn().textContent).toBe('Approve 0 selected');
    expect(dirty()).toBe(true);
    act(() => getLeaveGuard()!.ask('#/economy', 'push'));
    expect(screen.getByRole('dialog').textContent).toContain('You typed numbers for a proposal and did not save them.');
  });
  it('the same when the row was ticked and he pressed "Save change": the change is refused, his number stays', async () => {
    const api = await show([ratio(), akm()]); type('Min', '25');
    changeElsewhere(api, 'P-0001', 30, 30);
    await press(button('Save change'));
    expect(screen.getByRole('alert').textContent).toContain('so this change was not made');
    expect(numbers()).toEqual(['30', '25']); expect(box('P-0001').checked).toBe(false);
    expect(note()).toContain('Changed in another window: min 20 to 30. Your min 25 is kept but not saved. Look again before you approve.');
    expect(approveBtn().textContent).toBe('Approve 1 selected'); // the other one can go, this one cannot
  });
  it('he saves his number against the new version: only the box he typed in is sent, and the row waits for his tick', async () => {
    const api = await changedWhileTyping();
    await press(button('Save change'));
    expect(calls(api, /^(change|refused)/)).toEqual(['change P-0001 {"min":25}']);
    expect(numbers()).toEqual(['45', '25']); expect(note()).toBe(''); expect(dirty()).toBe(false);
    expect(box('P-0001').checked).toBe(false);
    fireEvent.click(box('P-0001')); expect(within(row('P-0001')).getByText('Ready')).toBeTruthy(); expect(approveBtn().disabled).toBe(false);
  });
  it('he drops his number on purpose: the boxes show the new version, and the row still waits for his tick', async () => {
    await changedWhileTyping();
    await press(button('Drop what I typed'));
    expect(numbers()).toEqual(['45', '30']); expect(note()).toBe(''); expect(dirty()).toBe(false);
    expect(box('P-0001').checked).toBe(false); expect(within(row('P-0001')).getByText('Changed, look again')).toBeTruthy();
  });
  it('he ticks the row himself: Approve still waits for the number that is not saved, and the note stays until he saves or drops it', async () => {
    const api = await changedWhileTyping();
    fireEvent.click(box('P-0001'));
    expect(approveBtn().textContent).toBe('Approve 1 selected'); expect(approveBtn().disabled).toBe(true);
    expect(screen.getByTestId('selected-line').textContent).toContain('Ratio (P-0001) has a number you typed but did not save.');
    expect(note()).toContain('Your min 25 is kept but not saved.'); expect(note()).not.toContain('Look again');
    await press(button('Drop what I typed')); expect(approveBtn().disabled).toBe(false);
    await approveOther();
    expect(calls(api, /^(approve|apply) P-0001/)).toEqual(['approve P-0001', 'apply P-0001']);
  });
  it('changed twice before he looked: the note goes from the number he knew to the one it is now', async () => {
    const api = await changedWhileTyping(30, 28);
    changeElsewhere(api, 'P-0001', 30, 30); type('Min', '26'); await press(button('Save change'));
    expect(note()).toContain('Changed in another window: min 20 to 30. Your min 26 is kept but not saved.');
    changeElsewhere(api, 'P-0001', 30, 20); await press(button('Save change'));
    expect(note()).toContain('Changed in another window, but its numbers are the same as before. Your min 26 is kept but not saved. Look again before you approve.');
    fireEvent.click(box('P-0001')); // he looked at 20
    changeElsewhere(api, 'P-0001', 30, 22); await press(button('Save change'));
    expect(note()).toContain('Changed in another window: min 20 to 22.');
  });
  it('both boxes typed, one of them emptied: both are named, and both stay', async () => {
    const api = await show([ratio(), akm()]); type('Nominal', '60'); type('Min', '');
    changeElsewhere(api, 'P-0001', 45, 30); await press(button('Save change')); // refused here already: an empty box is no number
    fireEvent.click(box('P-0001')); await approveOther();
    expect(numbers()).toEqual(['60', '']);
    expect(note()).toContain('Your nominal 60 and min (empty) are kept but not saved.');
  });
  it('the other window saved the very number he typed: nothing is left to save, and nothing says so', async () => {
    await changedWhileTyping(30, 25);
    expect(numbers()).toEqual(['30', '25']); expect(note()).toBe(''); expect(dirty()).toBe(false);
    expect(box('P-0001').checked).toBe(false); expect(within(row('P-0001')).getByText('Changed, look again')).toBeTruthy();
  });
  it('changed, and out of date as well: the note under the numbers says both, and the number goes along with "Make it again"', async () => {
    const api = await show([ratio(), akm()]); type('Min', '25'); fireEvent.click(box('P-0001'));
    changeElsewhere(api, 'P-0001', 45, 30); statusElsewhere(api, 'P-0001', 'stale');
    await approveOther();
    expect(screen.getByTestId('typed-not-saved').textContent).toContain('Changed in another window: nominal 30 to 45, min 20 to 30. You typed min 25 here and did not save it.');
    expect(dirty()).toBe(true);
  });
});

describe('F-296: an answer that never came', () => {
  it('(1) "Save change" worked, but neither its answer nor the list came: what he types and saves next is kept, and the note says that the first one was saved', async () => {
    const api = await show([ratio(), akm()]); fireEvent.click(box('P-0002')); type('Nominal', '50');
    lose(api, 'changeProposal', true); lose(api, 'listProposals', false);
    await press(button('Save change'));
    expect(screen.getByRole('alert').textContent).toContain('could not be reached'); expect(numbers()).toEqual(['50', '20']);
    type('Nominal', '60');
    api.changeProposal = ((real) => async (id, body, r) => { try { return await real(id, body, r); } catch (e) { throw new ApiFailure((e as Error).message, undefined, undefined, 'proposal-changed'); } })(api.changeProposal);
    await press(button('Save change'));
    expect(calls(api, /^(change|refused)/)).toEqual(['change P-0001 {"nominal":50}', 'refused P-0001']);
    expect(numbers()).toEqual(['60', '20']); expect(dirty()).toBe(true); expect(box('P-0001').checked).toBe(false);
    expect(note()).toContain('Your earlier change was saved after all: nominal 30 to 50. Your nominal 60 is kept but not saved. Look again before you approve.');
    await press(button('Save change'));
    expect(calls(api, /^change/)).toEqual(['change P-0001 {"nominal":50}', 'change P-0001 {"nominal":60}']); expect(dirty()).toBe(false);
  });
  it('(2) "Make it again" worked but the list did not come, and the new proposal is changed in another window: only the box he typed in is his', async () => {
    const api = await show([ratio({ status: 'stale' }), akm()].map((p) => ({ ...p, status: 'pending' as const })));
    type('Min', '25'); fireEvent.click(box('P-0001')); statusElsewhere(api, 'P-0001', 'stale');
    api.createProposal = async (r) => { api.calls.push(`create ${JSON.stringify(r)}`); const p = typesProposal('P-0003', 'Ratio', [16, 30], [10, 19]); api.list.push(p); return structuredClone(p); };
    await approveOther();
    lose(api, 'listProposals', false);
    await press(button('Make it again'));
    // the new one is on the screen, although the list did not come
    expect(row('P-0003').className).toBe('pick'); expect(numbers()).toEqual(['30', '25']);
    changeElsewhere(api, 'P-0003', 45, 28);
    await press(button('Save change'));
    expect(numbers()).toEqual(['45', '25']);
    expect(note()).toContain('Changed in another window: nominal 30 to 45, min 19 to 28. Your min 25 is kept but not saved.');
    expect(box('P-0003').checked).toBe(false);
    await press(button('Save change')); expect(calls(api, /^change/)).toEqual(['change P-0003 {"min":25}']);
  });
});

describe('F-293: a row the filter hides is never ticked by itself', () => {
  it('a hidden row that is not ticked for that reason still holds Approve up while it has a number typed and not saved, and is named', async () => {
    const api = await show([ratio(), akm(), sellProposal('P-0003', 'demo_carbine_02')]);
    fireEvent.click(box('P-0001')); type('Min', '25'); statusElsewhere(api, 'P-0001', 'stale'); await approveOther();
    api.createProposal = async () => { const p = typesProposal('P-0004', 'Ratio', [15, 30], [10, 20]); api.list.push(p); return structuredClone(p); };
    filter(/^Needs attention/); fireEvent.click(box('P-0003')); focus('P-0003'); fireEvent.click(adv().getByRole('checkbox', { name: /I confirm/ })); focus('P-0001');
    await press(button('Make it again'));
    expect(screen.queryByTestId('proposal-P-0004')).toBeNull(); expect(numbers()).toEqual(['30', '25']);
    expect(approveBtn().textContent).toBe('Approve 1 selected'); expect(approveBtn().disabled).toBe(true);
    const line = screen.getByTestId('selected-line'); expect(line.textContent).toContain('Ratio (P-0004) has a number you typed but did not save.');
    fireEvent.click(within(line).getByRole('button', { name: 'Show it' })); expect(row('P-0004').className).toBe('pick');
  });
  const big = (id: string, nominal: number, other: string) => typesProposal(id, 'Big', [100, nominal], [50, nominal / 2], { conflictsWith: [other] });
  it('(1) he rejects one of two that clash while only "Needs attention" is shown: the other leaves the list unticked, and is ticked in sight once he shows it', async () => {
    const api = await show([big('P-0001', 200, 'P-0002'), big('P-0002', 300, 'P-0001')]);
    filter(/^Needs attention/); focus('P-0001');
    await press(button('Reject this proposal'));
    expect(screen.queryByTestId('proposal-P-0002')).toBeNull();
    expect(approveBtn().textContent).toBe('Approve 0 selected'); expect(approveBtn().disabled).toBe(true);
    fireEvent.click(approveBtn()); expect(calls(api, /^(approve|apply)/)).toEqual([]);
    filter(/^All/);
    expect(box('P-0002').checked).toBe(true); expect(approveBtn().textContent).toBe('Approve 1 selected');
  });
  it.each(['made', 'approved'] as const)('(2) a proposal %s in another window while the filter hides its row is not taken along', async (how) => {
    const api = await show([ratio(), akm(), sellProposal('P-0003', 'demo_carbine_02')]);
    filter(/^Economy/);
    if (how === 'made') api.list.push(priceProposal('P-0004', 'M4', 100, 300)); else Object.assign(api.list[2]!, { status: 'approved', confirmed: true });
    type('Min', '25'); await press(button('Save change')); // the screen hears of it
    expect(approveBtn().textContent).toBe('Approve 2 selected'); // Ratio, and AKM that he saw ticked before the filter hid it
    await approveOther(); expect(calls(api, /^apply/)).toEqual(['apply P-0001,P-0002']);
  });
  it('(3) the other one was rejected in another window: his own save makes the row leave the list, and the new min he never saw is not approved', async () => {
    const api = await show([big('P-0001', 200, 'P-0002'), big('P-0002', 300, 'P-0001'), sellProposal('P-0003', 'demo_carbine_02')]);
    filter(/^Needs attention/);
    statusElsewhere(api, 'P-0002', 'rejected');
    type('Nominal', '40'); await press(button('Save change'));
    expect(screen.queryByTestId('proposal-P-0001')).toBeNull();
    expect(approveBtn().textContent).toBe('Approve 0 selected');
  });
  it('a hidden row that he saw ticked, and that could not be ticked for a while, does not get its tick back out of his sight', async () => {
    const api = await show([ratio(), akm(), typesProposal('P-0003', 'Big', [100, 200], [50, 100])]);
    filter(/^Pricing/); expect(approveBtn().textContent).toBe('Approve 3 selected');
    const clash = (on: boolean) => { api.list[0]!.conflictsWith = on ? ['P-0009'] : []; };
    focus('P-0002'); lose(api, 'rejectProposal', false); clash(true); await press(button('Reject this proposal'));
    expect(approveBtn().textContent).toBe('Approve 2 selected');
    lose(api, 'rejectProposal', false); clash(false); await press(button('Reject this proposal'));
    expect(approveBtn().textContent).toBe('Approve 2 selected');
  });
});

describe('F-294: a proposal he was typing in leaves the open list in another window', () => {
  it('rejected: a message names it and the number that was not saved, and stays until he closes it', async () => {
    const api = await show([ratio(), akm()]); type('Min', '25'); fireEvent.click(box('P-0001'));
    statusElsewhere(api, 'P-0001', 'rejected');
    await approveOther();
    expect(screen.queryByTestId('proposal-P-0001')).toBeNull();
    expect(gone()).toEqual(['Ratio (P-0001) was rejected in another window. The min 25 you typed for it was not saved.Close']);
    expect(dirty()).toBe(false); // nothing is left that could be saved
    fireEvent.click(within(screen.getByTestId('typed-gone')).getByRole('button', { name: 'Close' }));
    expect(gone()).toEqual([]);
  });
  it('the message is still there after other work, and a second one comes next to it', async () => {
    const api = await show([ratio(), typesProposal('P-0002', 'Big', [100, 200], [50, 100]), akm({ id: 'P-0003' })]);
    type('Min', '25'); focus('P-0002'); type('Nominal', '250'); type('Min', '');
    statusElsewhere(api, 'P-0001', 'rejected');
    focus('P-0003'); lose(api, 'rejectProposal', false); await press(button('Reject this proposal')); expect(gone()).toHaveLength(1);
    statusElsewhere(api, 'P-0002', 'rejected');
    await press(button('Reject this proposal'));
    expect(gone()).toEqual(['Ratio (P-0001) was rejected in another window. The min 25 you typed for it was not saved.Close', 'Big (P-0002) was rejected in another window. The nominal 250 you typed for it was not saved.Close']);
  });
  it('approved and saved: the message says with which numbers', async () => {
    const api = await show([ratio(), akm()]); type('Nominal', '45'); type('Min', '25'); fireEvent.click(box('P-0001'));
    changeElsewhere(api, 'P-0001', 45, 30); statusElsewhere(api, 'P-0001', 'applied');
    await approveOther();
    expect(gone()).toEqual(['Ratio (P-0001) has been approved and saved, with nominal 45 and min 30. The min 25 you typed for it was not saved.Close']);
  });
  it('gone from the list altogether, or its id now belongs to something else', async () => {
    const api = await show([ratio(), akm()]); type('Min', '25'); fireEvent.click(box('P-0001'));
    api.list[0] = typesProposal('P-0001', 'Other', [5, 10], [2, 4], { revision: 'r9' });
    await approveOther();
    expect(gone()).toEqual(['Ratio (P-0001) is no longer in the list. The min 25 you typed for it was not saved.Close']);
    expect(numbers()).toEqual(['10', '4']); expect(dirty()).toBe(false);
  });
  it('approved in another window but not saved yet: it is still in the list, so the number is too', async () => {
    const api = await show([ratio(), akm()]); type('Min', '25'); fireEvent.click(box('P-0001'));
    statusElsewhere(api, 'P-0001', 'approved'); await approveOther();
    expect(gone()).toEqual([]); expect(screen.getByTestId('typed-not-saved').textContent).toContain('You typed min 25 here and did not save it.'); expect(dirty()).toBe(true);
  });
  it('no message when he rejected it himself, also when that answer was lost; but a number typed after that is named', async () => {
    let api = await show([ratio(), akm()]); type('Min', '25'); lose(api, 'rejectProposal', true);
    await press(button('Reject this proposal'));
    expect(screen.queryByTestId('proposal-P-0001')).toBeNull(); expect(gone()).toEqual([]);
    cleanup();
    api = await show([ratio(), akm()]); type('Min', '25'); lose(api, 'rejectProposal', true); lose(api, 'listProposals', false);
    await press(button('Reject this proposal')); expect(row('P-0001')).toBeTruthy(); // the screen could not learn that it worked
    api.changeProposal = async () => { throw new ApiFailure('P-0001 is rejected and can no longer be changed.', undefined, undefined, 'not-pending'); };
    type('Min', '26'); await press(button('Save change'));
    expect(gone()).toEqual(['Ratio (P-0001) was rejected. The min 26 you typed for it was not saved.Close']);
  });
});

describe('Answers out of order', () => {
  it('a list that was asked for earlier and comes later changes nothing: his own save is not called a change in another window', async () => {
    const api = fakeProposalApi([ratio(), akm()]); const go: (() => void)[] = [];
    const real = api.listProposals; api.listProposals = async () => { const l = await real(); if (go.length < 2) await new Promise<void>((r) => { go.push(r); }); return l; };
    render(<StrictMode><ProposalsScreen api={api} /></StrictMode>); await settle(); expect(go).toHaveLength(2); // the double start of React's strict mode
    await act(async () => { go[1]!(); }); await screen.findByTestId('proposal-P-0001');
    type('Min', '25'); await press(button('Save change')); expect(numbers()).toEqual(['30', '25']);
    type('Min', '26');
    await act(async () => { go[0]!(); }); await settle();
    expect(numbers()).toEqual(['30', '26']); expect(note()).toBe(''); expect(box('P-0001').checked).toBe(true); expect(within(row('P-0001')).getByText('Ready')).toBeTruthy();
    await press(button('Save change')); expect(calls(api, /^(change|refused)/)).toEqual(['change P-0001 {"min":25}', 'change P-0001 {"min":26}']);
  });
  it('nor does a list that "Fix this for me" asked for and that was still under way when he pressed "Save change"', async () => {
    let open = [{ id: 'B-0001', uid: 'uid-1', kind: 'batch' as const, plain: 'Batch B-0001 failed.', createdAt: '2026-12-13T10:00:00' }];
    const api = await show([ratio(), akm()], {
      listFailures: async () => open,
      previewFix: async () => ({ id: 'B-0001', uid: 'uid-1', kind: 'batch', snapshot: 'studio/B-0001-before', restore: [], remove: [], takesBackCommit: null, conflicts: [], cleanup: [], willLeave: [], token: 't' }),
      fix: async () => { open = []; return { id: 'B-0001', uid: 'uid-1', kind: 'batch', restored: [], removed: [], commitTakenBack: false, untracked: [], leftovers: [], staged: [] }; },
    });
    const list = api.listProposals; let go = () => {}; const slow = new Promise<void>((r) => { go = r; });
    api.listProposals = async () => { api.listProposals = list; await slow; return list(); };
    await press(await screen.findByRole('button', { name: 'Fix this for me' })); await press(screen.getByRole('button', { name: 'Fix now' }));
    let saved = () => {}; const real = api.changeProposal; api.changeProposal = async (...a) => { const p = await real(...a); await new Promise<void>((r) => { saved = r; }); return p; };
    type('Min', '25'); await press(button('Save change')); // the service has saved it, and its answer is still under way
    await act(async () => { go(); }); await settle(); // the list already has it
    await act(async () => { saved(); }); await settle();
    expect(numbers()).toEqual(['30', '25']); expect(box('P-0001').checked).toBe(true); expect(screen.queryByText('Changed, look again')).toBeNull();
  });
  it('leaving while a save runs: the answer comes to a screen that is gone, and nothing breaks', async () => {
    let go = () => {}; const wait = new Promise<void>((r) => { go = r; });
    const api = await show([ratio(), akm()]); const real = api.changeProposal; api.changeProposal = async (...a) => { await wait; return real(...a); };
    type('Min', '25'); fireEvent.click(button('Save change')); expect(dirty()).toBe(true); // leaving would ask
    cleanup(); go(); await settle();
    await waitFor(() => expect(calls(api, /^change/)).toHaveLength(1)); expect(getLeaveGuard()).toBeNull();
  });
});
