// @vitest-environment jsdom
// Step R1 (rebuilt after the Codex review, X-9 to X-12): the "Fix this for me" button after a failed apply or restore that could not put the files back.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup } from '@testing-library/react';
import './wait';
import { ProposalsScreen } from '../src/proposals/ProposalsScreen';
import { FixPanel, fixedText } from '../src/shell/FixThisForMe';
import { HistoryScreen } from '../src/history/HistoryScreen';
import { ApiFailure, httpApi, type FixOpen, type FixPreview, type FixResult } from '../src/api';
import { fakeProposalApi, openSet } from './proposal-fixtures';
import { fakeApi } from './fixtures';

afterEach(cleanup);
const FULL = 'Batch B-0001 failed (stop) and Studio could not put everything back as it was. What to do: close it. Then in a terminal run: git restore ...';
const OPEN: FixOpen = { id: 'B-0001', uid: 'uid-1', kind: 'batch', plain: 'Batch B-0001 failed (stop What to do: earlier) and Studio could not put everything back as it was. What is left: types.xml.', createdAt: 'x' };
const PREVIEW: FixPreview = { id: 'B-0001', uid: 'uid-1', kind: 'batch', snapshot: 'studio/B-0001-before', restore: ['server-copy/db/types.xml'], remove: [], takesBackCommit: null, conflicts: [], cleanup: [], willLeave: [], token: 'tok-1' };
const FIXED: FixResult = { id: 'B-0001', uid: 'uid-1', kind: 'batch', restored: ['server-copy/db/types.xml'], removed: [], commitTakenBack: false, untracked: [], leftovers: [], staged: [] };

/** A fake service that keeps the failure list the way the real one does: a failed apply adds one; a good fix removes it. */
function stateful(over: Record<string, unknown> = {}, opts: { startOpen?: boolean; failApply?: boolean } = {}) {
  let list: FixOpen[] = opts.startOpen ? [OPEN] : [];
  const fix = vi.fn(async (_id: string, _t: string) => { list = []; return FIXED; });
  const previewFix = vi.fn(async (_id: string) => PREVIEW);
  const api = fakeProposalApi(openSet(), {
    applyBatch: async () => { if (opts.failApply === false) throw new Error('Something else failed.'); list = [OPEN]; throw new ApiFailure(FULL, 'uid-1'); },
    listFailures: async () => list, previewFix, fix, ...over,
  } as never);
  return { api, fix, previewFix };
}
const approve = async () => { await screen.findByTestId('proposal-P-0001'); fireEvent.click(screen.getByRole('button', { name: /^Approve \d+ selected$/ })); };

describe('R1: the button', () => {
  it('after a failed apply the panel shows the recorded plain message (not the commands) and the button', async () => {
    const { api } = stateful(); render(<ProposalsScreen api={api} />); await approve();
    const f = await screen.findByTestId('failure-B-0001');
    expect(f.textContent).toContain('What is left: types.xml.');
    expect(f.textContent).toContain('stop What to do: earlier'); // X-12: nothing is cut out of the message
    expect(document.body.textContent).not.toMatch(/terminal|git restore/);
    expect(within(f).getByRole('button', { name: 'Fix this for me' })).toBeTruthy();
  });
  it('X-9: the button is there after a reload, with no failure on this screen at all', async () => {
    const { api } = stateful({}, { startOpen: true }); render(<ProposalsScreen api={api} />);
    expect(await screen.findByTestId('failure-B-0001')).toBeTruthy();
  });
  it('a failure without a record shows its message as before and no button', async () => {
    const { api } = stateful({}, { failApply: false }); render(<ProposalsScreen api={api} />); await approve();
    expect((await screen.findByRole('alert')).textContent).toContain('Something else failed.');
    expect(screen.queryByRole('button', { name: 'Fix this for me' })).toBeNull();
  });
  it('the confirmation lists the files; Cancel and Escape fix nothing', async () => {
    const { api, fix, previewFix } = stateful({}, { startOpen: true }); render(<ProposalsScreen api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Fix this for me' }));
    const dlg = await screen.findByRole('dialog');
    await within(dlg).findByText(/server-copy\/db\/types\.xml/);
    expect(previewFix).toHaveBeenCalledWith('uid-1');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Fix this for me' })); await screen.findByRole('dialog');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(fix).not.toHaveBeenCalled();
  });
  it('X-2: files somebody changed after the failure are named, and "Fix now" stays off', async () => {
    const { api, fix } = stateful({ previewFix: vi.fn(async () => ({ ...PREVIEW, conflicts: [{ path: 'server-copy/db/types.xml', why: 'it was changed after the failure' }] })) }, { startOpen: true });
    render(<ProposalsScreen api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Fix this for me' }));
    const dlg = await screen.findByRole('dialog');
    expect((await within(dlg).findByRole('alert')).textContent).toMatch(/changed after the failure.*Nothing was changed/);
    expect(within(dlg).getByRole('button', { name: 'Fix now' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(within(dlg).getByRole('button', { name: 'Fix now' }));
    expect(fix).not.toHaveBeenCalled();
  });
  it('"Fix now" sends the preview\'s token once (a second press does nothing), is busy while it runs, then says fixed and the alert is gone', async () => {
    let release: (v: FixResult) => void = () => {};
    let done = false;
    const fix = vi.fn((_id: string, _t: string) => new Promise<FixResult>((r) => { release = (v) => { done = true; r(v); }; }));
    const { api } = stateful({ fix, listFailures: async () => (done ? [] : [OPEN]) }, { startOpen: true }); render(<ProposalsScreen api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Fix this for me' }));
    const dlg = await screen.findByRole('dialog'); await within(dlg).findByText(/types\.xml/);
    const go = within(dlg).getByRole('button', { name: 'Fix now' });
    fireEvent.click(go); fireEvent.click(go);
    await waitFor(() => expect(fix).toHaveBeenCalledTimes(1));
    expect(fix).toHaveBeenCalledWith('uid-1', 'tok-1');
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }).hasAttribute('disabled')).toBe(true);
    release(FIXED);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByTestId('fix-result').textContent).toMatch(/Fixed\. 1 file was put back.*Studio can work again/);
    expect(screen.queryByRole('button', { name: 'Fix this for me' })).toBeNull();
  });
  it('X-10: leftover files that are not Studio\'s are named, and it does not say Studio can work again', async () => {
    const { api } = stateful({ fix: vi.fn(async () => ({ ...FIXED, untracked: ['server-copy/mine'], leftovers: ['server-copy/.types.xml.studio-tmp'] })) }, { startOpen: true });
    render(<ProposalsScreen api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Fix this for me' }));
    const dlg = await screen.findByRole('dialog'); await within(dlg).findByText(/types\.xml/);
    fireEvent.click(within(dlg).getByRole('button', { name: 'Fix now' }));
    const note = await screen.findByTestId('fix-result');
    expect(note.textContent).toContain('server-copy/mine');
    expect(note.textContent).toMatch(/next change is refused while (it is|they are) there\. Ask Claude, or someone who can help with your saved files, before you move or delete/);
    expect(note.textContent).not.toMatch(/can work again/);
  });
  it('if the fix itself fails, its message shows in the dialog and the button can be pressed again', async () => {
    const fix = vi.fn().mockRejectedValueOnce(new ApiFailure('The files could not be put back (Git is busy).', 'uid-1')).mockResolvedValue(FIXED);
    const { api } = stateful({ fix }, { startOpen: true }); render(<ProposalsScreen api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Fix this for me' }));
    const dlg = await screen.findByRole('dialog'); await within(dlg).findByText(/types\.xml/);
    fireEvent.click(within(dlg).getByRole('button', { name: 'Fix now' }));
    expect((await within(screen.getByRole('dialog')).findByRole('alert')).textContent).toContain('Git is busy');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fix now' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(fix).toHaveBeenCalledTimes(2);
  });
  it('when the preview cannot be made, the dialog says so and "Fix now" stays off', async () => {
    const { api } = stateful({ previewFix: vi.fn(async () => { throw new Error('There is nothing to fix.'); }) }, { startOpen: true }); render(<ProposalsScreen api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Fix this for me' }));
    const dlg = await screen.findByRole('dialog');
    expect((await within(dlg).findByRole('alert')).textContent).toContain('nothing to fix');
    expect(within(dlg).getByRole('button', { name: 'Fix now' }).hasAttribute('disabled')).toBe(true);
  });
});

describe('R1: after a restore that could not put the files back', () => {
  it('the restore dialog closes, the recorded failure shows with the button, and fixing reloads History', async () => {
    let list: FixOpen[] = [];
    const fix = vi.fn(async () => { list = []; return { ...FIXED, id: 'R-0001', uid: 'uid-2', kind: 'rollback' as const }; });
    const api = fakeApi({
      rollback: async () => { list = [{ ...OPEN, id: 'R-0001', uid: 'uid-2', kind: 'rollback' }]; throw new ApiFailure(FULL, 'uid-2'); },
      listFailures: async () => list, previewFix: vi.fn(async () => ({ ...PREVIEW, id: 'R-0001', uid: 'uid-2', kind: 'rollback' as const })), fix,
    } as never);
    render(<HistoryScreen api={api} now={() => new Date(2026, 11, 9, 15, 0)} />);
    await screen.findByTestId('batch-B-0003');
    fireEvent.click(await screen.findByRole('button', { name: /Review restore/ }));
    const dlg = await screen.findByRole('dialog'); await within(dlg).findByText(/files? change/);
    fireEvent.click(within(dlg).getByRole('button', { name: 'Restore now' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const f = await screen.findByTestId('failure-R-0001');
    expect(document.body.textContent).not.toMatch(/terminal|git restore/);
    const before = api.calls.filter((c) => c === 'history').length;
    fireEvent.click(within(f).getByRole('button', { name: 'Fix this for me' }));
    const d2 = await screen.findByRole('dialog'); await within(d2).findByText(/types\.xml/);
    fireEvent.click(within(d2).getByRole('button', { name: 'Fix now' }));
    await waitFor(() => expect(fix).toHaveBeenCalledWith('uid-2', 'tok-1'));
    await waitFor(() => expect(api.calls.filter((c) => c === 'history').length).toBeGreaterThan(before));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Fix this for me' })).toBeNull());
  });
  it('a restore failure without a record stays in the restore dialog as before', async () => {
    const api = fakeApi({ rollback: async () => { throw new Error('Something else failed.'); } });
    render(<HistoryScreen api={api} now={() => new Date(2026, 11, 9, 15, 0)} />);
    await screen.findByTestId('batch-B-0003');
    fireEvent.click(await screen.findByRole('button', { name: /Review restore/ }));
    const dlg = await screen.findByRole('dialog'); await within(dlg).findByText(/files? change/);
    fireEvent.click(within(dlg).getByRole('button', { name: 'Restore now' }));
    expect((await within(await screen.findByRole('dialog')).findByRole('alert')).textContent).toContain('Something else failed');
    expect(screen.queryByRole('button', { name: 'Fix this for me' })).toBeNull();
  });
});

describe('R1 hardening: the button stays, the lists are complete, a retry is on what is true now', () => {
  const open = async (api: unknown) => { render(<ProposalsScreen api={api as never} />); fireEvent.click(await screen.findByRole('button', { name: 'Fix this for me' })); return screen.findByRole('dialog'); };
  it('X-24: a failed apply whose list request then fails still shows the message and the button, and says the check failed', async () => {
    const { api } = stateful({ listFailures: async () => { throw new Error('Studio could not be reached.'); } }); render(<ProposalsScreen api={api} />); await approve();
    const f = await screen.findByTestId('failure-B-0001'.replace('B-0001', 'uid-1'));
    expect(within(f).getByRole('button', { name: 'Fix this for me' })).toBeTruthy();
    expect((await screen.findByTestId('fix-list-error')).textContent).toMatch(/could not check.*Studio could not be reached/);
  });
  it('X-24: "Check again" asks again and the warning goes when the list comes back', async () => {
    let fail = true;
    const { api } = stateful({ listFailures: async () => { if (fail) throw new Error('down'); return [OPEN]; } }); render(<ProposalsScreen api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Check again' }));
    fail = false; fireEvent.click(await screen.findByRole('button', { name: 'Check again' }));
    expect(await screen.findByTestId('failure-B-0001')).toBeTruthy();
    expect(screen.queryByTestId('fix-list-error')).toBeNull();
  });
  it('X-24: a late answer from an older list request never replaces a newer one', async () => {
    const answers: ((l: FixOpen[]) => void)[] = [];
    const api = { listFailures: () => new Promise<FixOpen[]>((r) => answers.push(r)) } as never;
    const { rerender } = render(<FixPanel api={api} refresh={0} onFixed={() => {}} />);
    await waitFor(() => expect(answers.length).toBe(1));
    rerender(<FixPanel api={api} refresh={1} onFixed={() => {}} />);
    await waitFor(() => expect(answers.length).toBe(2));
    answers[1]!([]);                 // the newer request: nothing is waiting
    answers[0]!([OPEN]);             // the older request answers late
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('failure-B-0001')).toBeNull();
  });
  it('X-24: once the service says it has no such failure (retired), the fallback button goes and is not shown again', async () => {
    let asked = 0;
    const { api } = stateful({ listFailures: async () => { asked += 1; return []; } });
    render(<ProposalsScreen api={api} />); await approve();
    await waitFor(() => expect(asked).toBeGreaterThanOrEqual(2)); // the list was asked again after the failure, and it knows nothing of it
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole('button', { name: 'Fix this for me' })).toBeNull();
    expect(screen.queryByTestId('failure-uid-1')).toBeNull();
  });
  it('when nothing of the failure is left to put back after all, what went wrong stays on the screen, without the button (F-330)', async () => {
    const TAIL = ' The "Fix this for me" button can check everything again and finish only what it can prove is Studio\'s; it refuses and names any file that is yours.';
    const LEFT = 'types.xml was changed by something else, so Studio did not replace it. Studio has looked again since, and nothing of it is left to put back.';
    const refused = (uid: string) => Object.assign(new ApiFailure('long', uid), { plain: `types.xml was changed by something else, so Studio did not replace it.${TAIL}` });
    const { api } = stateful({ applyBatch: async () => { throw refused('uid-1'); }, listFailures: async () => [] }); render(<ProposalsScreen api={api} />); await approve();
    expect((await screen.findByText(LEFT)).getAttribute('role')).toBe('alert'); expect(screen.queryByRole('button', { name: 'Fix this for me' })).toBeNull(); cleanup();
    render(<HistoryScreen api={fakeApi({ rollback: async () => { throw refused('uid-2'); }, listFailures: async () => [] } as never)} now={() => new Date(2026, 11, 9, 15, 0)} />);
    fireEvent.click(await screen.findByRole('button', { name: /Review restore/ })); const dlg = await screen.findByRole('dialog'); await within(dlg).findByText(/files? change/); fireEvent.click(within(dlg).getByRole('button', { name: 'Restore now' }));
    expect((await screen.findByText(LEFT)).getAttribute('role')).toBe('alert'); expect(screen.queryByRole('button', { name: 'Fix this for me' })).toBeNull();
  });
  it('a restore that is saved but could not be checked: the dialog closes, the list is read again, and what was said stays on the screen (F-328)', async () => {
    const said = 'The rollback R-0001 is saved, but Studio could not check it just now.'; const api = fakeApi({ rollback: async () => { throw Object.assign(new ApiFailure(said), { code: 'snapshot-verify-failed' }); }, listFailures: async () => [] } as never);
    render(<HistoryScreen api={api} now={() => new Date(2026, 11, 9, 15, 0)} />); fireEvent.click(await screen.findByRole('button', { name: /Review restore/ })); const dlg = await screen.findByRole('dialog'); await within(dlg).findByText(/files? change/);
    const asked = () => api.calls.filter((c) => c === 'history').length; const before = asked(); fireEvent.click(within(dlg).getByRole('button', { name: 'Restore now' }));
    expect((await screen.findByText(said)).getAttribute('role')).toBe('alert'); expect(screen.queryByRole('dialog')).toBeNull(); expect(asked()).toBe(before + 1); await new Promise((r) => setTimeout(r, 30)); expect(screen.queryByText(said)).toBeTruthy();
  });
  it('the same when the list cannot be read again just then: it is said that it is the old one (fourth review, 1)', async () => {
    const said = 'The rollback R-0001 is saved, but Studio could not check it just now.'; let down = false; const api = fakeApi({ rollback: async () => { down = true; throw Object.assign(new ApiFailure(said), { code: 'snapshot-verify-failed' }); }, listFailures: async () => [] } as never);
    const real = api.getHistory; api.getHistory = async () => { if (down) throw new ApiFailure('git tag --list failed: Git could not start'); return real(); };
    render(<HistoryScreen api={api} now={() => new Date(2026, 11, 9, 15, 0)} />); fireEvent.click(await screen.findByRole('button', { name: /Review restore/ })); const dlg = await screen.findByRole('dialog'); await within(dlg).findByText(/files? change/); fireEvent.click(within(dlg).getByRole('button', { name: 'Restore now' }));
    expect((await screen.findByText(`${said} The list below could not be read again just now, so it is still the old one. Go to another screen and come back here to see how it is.`)).getAttribute('role')).toBe('alert'); expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('a failure that the button has just put right is not said to have been looked at again (F-330)', async () => {
    const { api } = stateful(); render(<ProposalsScreen api={api} />); await approve(); const f = await screen.findByTestId('failure-B-0001');
    fireEvent.click(within(f).getByRole('button', { name: 'Fix this for me' })); const dlg = await screen.findByRole('dialog'); await within(dlg).findByText(/types\.xml/); fireEvent.click(within(dlg).getByRole('button', { name: 'Fix now' }));
    await screen.findByTestId('fix-result'); await new Promise((r) => setTimeout(r, 30)); expect(document.body.textContent).not.toContain('looked again since'); expect(screen.queryByTestId('failure-B-0001')).toBeNull();
  });
  it('X-19, X-25: the confirmation names the snapshot, Studio\'s own leftovers it deletes, and the ones it leaves', async () => {
    const { api } = stateful({ previewFix: vi.fn(async () => ({ ...PREVIEW, cleanup: ['studio/ledger/B-0001.json'], willLeave: ['server-copy/db/.types.xml.studio-tmp'] })) }, { startOpen: true });
    const dlg = await open(api);
    await within(dlg).findByText(/studio\/B-0001-before/);
    expect(dlg.textContent).toContain('studio/ledger/B-0001.json');
    expect(dlg.textContent).toMatch(/not provably Studio's.*\.types\.xml\.studio-tmp/s);
  });
  it('lock files that Git left are named apart from Studio\'s own leftovers, and each line is there only when there is something to name (F-319)', async () => {
    const shown = async (files: string[]) => {
      const { api } = stateful({ previewFix: vi.fn(async () => ({ ...PREVIEW, cleanup: files })) }, { startOpen: true }); const dlg = await open(api); await within(dlg).findByText(/studio\/B-0001-before/);
      const lists = [...dlg.querySelectorAll('p.what')].slice(1).map((p) => [p.textContent!.slice(0, 26), [...p.nextElementSibling!.querySelectorAll('li')].map((li) => li.textContent)]); cleanup(); return lists;
    };
    const own = ['Studio\'s own leftovers that', ['studio/ledger/B-0001.json']]; const git = ['Lock files that Git left wh', ['.git/HEAD.lock', '.git/refs/heads/main.lock']];
    expect(await shown(['.git/HEAD.lock', 'studio/ledger/B-0001.json', '.git/refs/heads/main.lock'])).toEqual([own, git].map(([t, l]) => [(t as string).slice(0, 26), l]));
    expect(await shown(['studio/ledger/B-0001.json'])).toHaveLength(1); expect(await shown(['.git/HEAD.lock'])).toHaveLength(1); expect(await shown([])).toEqual([]);
  });
  it('a save that is complete and stays: nowhere is it said that files are put back, only the lock file is named, and it says that the save stands (F-334)', async () => {
    const saved: FixOpen = { ...OPEN, saved: true, plain: 'B-0001 is saved, and nothing of it has to be put back. Git left a lock file behind.' }; let list = [saved];
    const fix = vi.fn(async () => { list = []; return { ...FIXED, restored: [], saved: true } as FixResult; });
    const api = await open(fakeProposalApi(openSet(), { listFailures: async () => list, previewFix: async () => ({ ...PREVIEW, restore: [], saved: true, cleanup: ['.git/index.lock'] }), fix } as never)).then((d) => d);
    expect(screen.getByTestId('failure-B-0001').textContent).toContain('B-0001 stays saved.'); expect(within(api).getByRole('heading').textContent).toBe('Finish saving B-0001?');
    await waitFor(() => expect(api.textContent).toContain('B-0001 stays saved, and none of your files is changed.')); expect(api.textContent).toContain('.git/index.lock');
    expect(document.body.textContent).not.toMatch(/put back as|can be put back|kept snapshot/);
    fireEvent.click(within(api).getByRole('button', { name: 'Fix now' })); const r = await screen.findByTestId('fix-result');
    expect(r.textContent).toBe('Fixed. B-0001 stays saved, none of your files was changed, and Git is up to date again. Studio can work again.'); expect(fix).toHaveBeenCalledWith('uid-1', 'tok-1');
  });
  it('one that failed and was put back already: only the lock files are named, and nothing is said of a kept snapshot or of files that are put back (F-344)', async () => {
    const back: FixOpen = { ...OPEN, putBack: true, plain: 'Saving B-0001 failed, and your files are as they were before it. But Git left a lock file behind.' }; let list = [back];
    const fix = vi.fn(async () => { list = []; return { ...FIXED, restored: [], putBack: true } as FixResult; });
    const d = await open(fakeProposalApi(openSet(), { listFailures: async () => list, previewFix: async () => ({ ...PREVIEW, restore: [], putBack: true, cleanup: ['.git/HEAD.lock', '.git/refs/heads/main.lock'] }), fix } as never));
    const box = screen.getByTestId('failure-B-0001').textContent!; expect(box).toContain('Studio can take that lock file away.'); await waitFor(() => expect(within(d).getByRole('heading').textContent).toBe('Delete the lock files that Git left?'));
    expect(d.textContent).toContain('None of your files is changed. Studio only deletes these lock files of Git'); expect(d.textContent).toContain('.git/HEAD.lock'); fireEvent.click(within(d).getByRole('button', { name: 'Fix now' }));
    const r = await screen.findByTestId('fix-result'); expect(r.textContent).toBe('Fixed. What Git had left behind is gone, and none of your files was changed. Studio can work again.'); expect(`${box}${d.textContent}${r.textContent}`).not.toMatch(/snapshot|put back/);
  });
  it('another lock file is still in the way: it is named, with what to do, and it is not said that Studio can work again (F-345)', () => {
    const next = fixedText({ ...FIXED, restored: [], putBack: true, more: true } as FixResult); expect(next).toEqual({ text: 'Fixed. What Git had left behind is gone, and none of your files was changed. There is one more thing to put right: press "Fix this for me" in the other box too.', warn: false });
    expect(fixedText({ ...FIXED, restored: [], putBack: true, waits: true } as FixResult)).toEqual({ text: 'Fixed. What Git had left behind is gone, and none of your files was changed.', warn: false });
    expect(fixedText({ ...FIXED, more: true, locked: ['/data/.git/index.lock'] } as FixResult).text).toMatch(/still in the way: .*There is one more thing to put right/);
    expect(fixedText({ ...FIXED, kind: 'rollback', capitals: 'The capitals of a name are not as Git has them.' })).toEqual({ text: 'Fixed. 1 file was put back as they were before B-0001, and the kept snapshot was deleted. The capitals of a name are not as Git has them.', warn: true }); // F-695
    const t = fixedText({ ...FIXED, restored: [], putBack: true, locked: ['/data/.git/index.lock'] } as FixResult); expect(t.warn).toBe(true); expect(t.text).not.toContain('Studio can work again');
    expect(t.text).toContain('But a lock file of Git is still in the way: /data/.git/index.lock. Another program that uses Git is busy'); expect(t.text).toContain('close Studio, delete only that lock file, and start Studio again.');
    expect(fixedText({ ...FIXED, locked: ['/data/.git/index.lock', '/data/.git/HEAD.lock'] } as FixResult).text).toContain('lock files of Git are still in the way: /data/.git/index.lock, /data/.git/HEAD.lock.');
  });
  it('the button did not finish and named a lock file: that stays in the window, also when nothing more is left to put back (F-345)', async () => {
    const coded = (code: string, text: string) => Object.assign(new ApiFailure(text), { code }); const why = 'Studio could not yet remove its own note. A lock file of Git is in the way (/data/.git/packed-refs.lock).'; let pressed = false;
    const d = await open(fakeProposalApi(openSet(), { listFailures: async () => (pressed ? [] : [OPEN]), previewFix: async () => { if (pressed) throw coded('nothing-to-fix', 'Studio has looked again, and nothing of B-0001 is left to put back, so it changed nothing.'); return PREVIEW; }, fix: async () => { pressed = true; throw coded('restore-failed', why); } } as never));
    await waitFor(() => expect((within(d).getByRole('button', { name: 'Fix now' }) as HTMLButtonElement).disabled).toBe(false)); fireEvent.click(within(d).getByRole('button', { name: 'Fix now' })); const all = `${why} Studio has looked again since, and nothing of it is left to put back.`;
    await waitFor(() => expect(within(d).getByRole('alert').textContent).toBe(all)); expect((within(d).getByRole('button', { name: 'Fix now' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('nothing is left when the window opens: it says so, and does not go on working it out', async () => {
    const said = 'Studio has looked again, and nothing of B-0001 is left to put back, so it changed nothing.'; const d = await open(fakeProposalApi(openSet(), { listFailures: async () => [OPEN], previewFix: async () => { throw Object.assign(new ApiFailure(said), { code: 'nothing-to-fix' }); } } as never));
    await waitFor(() => expect(within(d).getByRole('alert').textContent).toBe(said)); expect(within(d).queryByText('Working out what would change…')).toBeNull();
  });
  it('but when looking again finds something else, that is what the window says', async () => {
    let pressed = false; const d = await open(fakeProposalApi(openSet(), { listFailures: async () => [OPEN], previewFix: async () => { if (pressed) throw new ApiFailure('Studio could not look at the files.'); return PREVIEW; }, fix: async () => { pressed = true; throw new ApiFailure('These files changed just now.'); } } as never));
    await waitFor(() => expect((within(d).getByRole('button', { name: 'Fix now' }) as HTMLButtonElement).disabled).toBe(false)); fireEvent.click(within(d).getByRole('button', { name: 'Fix now' })); await waitFor(() => expect(within(d).getByRole('alert').textContent).toBe('Studio could not look at the files.'));
  });
  it('the same for a restore, also when the lock file is gone already (F-334)', async () => {
    const saved: FixOpen = { ...OPEN, id: 'R-0002', kind: 'rollback', saved: true, plain: 'The restore R-0002 is done.' };
    const d = await open(fakeProposalApi(openSet(), { listFailures: async () => [saved], previewFix: async () => ({ ...PREVIEW, id: 'R-0002', kind: 'rollback', restore: [], saved: true }) } as never));
    expect(within(d).getByRole('heading').textContent).toBe('Finish the restore R-0002?');
    await waitFor(() => expect(d.textContent).toContain('The restore R-0002 stays as it is, and none of your files is changed. The lock file that was in the way is gone already'));
  });
  it('X-25: after a fix every leftover and every staged file is named, none cut off, and Studio is not said to be usable', async () => {
    const many = Array.from({ length: 9 }, (_, i) => `server-copy/extra-${i}.txt`);
    const { api } = stateful({ fix: vi.fn(async () => ({ ...FIXED, untracked: many.slice(0, 4), leftovers: many.slice(4), staged: ['server-copy/staged-1.xml'], noteKept: true })) }, { startOpen: true });
    const dlg = await open(api); await within(dlg).findByText(/types\.xml/);
    fireEvent.click(within(dlg).getByRole('button', { name: 'Fix now' }));
    const note = (await screen.findByTestId('fix-result')).textContent!;
    for (const f of [...many, 'server-copy/staged-1.xml']) expect(note).toContain(f);
    expect(note).not.toMatch(/and \d+ more/); expect(note).not.toMatch(/can work again/);
    expect(note).toMatch(/could not clear its own note/);
  });
  it('X-26: after a fix that only partly worked the list is looked at again and the next "Fix now" sends the NEW token', async () => {
    const previewFix = vi.fn().mockResolvedValueOnce(PREVIEW).mockResolvedValue({ ...PREVIEW, restore: [], token: 'tok-2' });
    const fix = vi.fn().mockRejectedValueOnce(new ApiFailure('Studio could not put everything back. These files are still not as they were: a.', 'uid-1')).mockResolvedValue(FIXED);
    const { api } = stateful({ previewFix, fix }, { startOpen: true });
    const dlg = await open(api); await within(dlg).findByText(/types\.xml/);
    fireEvent.click(within(dlg).getByRole('button', { name: 'Fix now' }));
    await waitFor(() => expect(previewFix).toHaveBeenCalledTimes(2));
    await within(screen.getByRole('dialog')).findByText(/No file needs changing/);
    expect(screen.getByRole('dialog').textContent).toContain('still not as they were'); // the reason stays visible
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fix now' }));
    await waitFor(() => expect(fix).toHaveBeenLastCalledWith('uid-1', 'tok-2'));
  });
  it('X-26: while the new preview is not there yet, "Fix now" is off (no press on the old list)', async () => {
    let release: (p: FixPreview) => void = () => {};
    const previewFix = vi.fn().mockResolvedValueOnce(PREVIEW).mockImplementationOnce(() => new Promise<FixPreview>((r) => { release = r; }));
    const fix = vi.fn().mockRejectedValue(new ApiFailure('stopped', 'uid-1'));
    const { api } = stateful({ previewFix, fix }, { startOpen: true });
    const dlg = await open(api); await within(dlg).findByText(/types\.xml/);
    fireEvent.click(within(dlg).getByRole('button', { name: 'Fix now' }));
    await waitFor(() => expect(previewFix).toHaveBeenCalledTimes(2));
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fix now' }).hasAttribute('disabled')).toBe(true);
    release({ ...PREVIEW, token: 'tok-3' });
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fix now' }).hasAttribute('disabled')).toBe(false));
  });
});

describe('R1 hardening: the real HTTP adapter (not a fake)', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });
  it('X-11: an error answer with fixId becomes an ApiFailure carrying it; preview and fix send the failure\'s uid', async () => {
    const sent: { url: string; body: unknown }[] = [];
    globalThis.fetch = (async (url: string, init?: { body?: string }) => {
      sent.push({ url, body: init?.body ? JSON.parse(init.body) : undefined });
      if (url === '/api/batches') return new Response(JSON.stringify({ error: { code: 'restore-failed', message: 'stuck', fixId: 'uid-9' } }), { status: 409 });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as never;
    const e = await httpApi.applyBatch(['P-1']).catch((x: unknown) => x) as ApiFailure;
    expect(e).toBeInstanceOf(ApiFailure); expect(e.fixId).toBe('uid-9');
    await httpApi.previewFix('uid-9'); await httpApi.fix('uid-9', 'tok');
    expect(sent.slice(1)).toEqual([{ url: '/api/fixes/preview', body: { uid: 'uid-9' } }, { url: '/api/fixes', body: { uid: 'uid-9', token: 'tok' } }]);
  });
});
