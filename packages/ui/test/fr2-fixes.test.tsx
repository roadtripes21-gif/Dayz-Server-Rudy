// @vitest-environment jsdom
// Step FR2 (Codex FR review of 17 Dec 2026): X-5 (the restore carries the token of the preview it confirms), X-6 (a cancelled preview's late answer never reaches another dialog),
// X-10 (the fallback alert never shows terminal commands).
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup } from '@testing-library/react';
import './wait';
import { HistoryScreen } from '../src/history/HistoryScreen';
import { ProposalsScreen } from '../src/proposals/ProposalsScreen';
import { ApiFailure, httpApi, type RollbackPreview } from '../src/api';
import { fakeApi, preview } from './fixtures';
import { fakeProposalApi, openSet } from './proposal-fixtures';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const NOW = new Date(2026, 11, 9, 15, 0);
const show = (api = fakeApi()) => { render(<HistoryScreen api={api} now={() => NOW} />); return api; };
async function open(id: string) {
  fireEvent.click(await screen.findByTestId(`batch-${id}`));
  const b = await screen.findByRole('button', { name: /Review restore/ });
  await waitFor(() => expect((b as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(b);
  return screen.findByRole('dialog');
}

describe('X-6: a cancelled restore preview cannot enable another batch\'s dialog', () => {
  it('the late answer for the cancelled dialog is ignored; the new dialog stays loading with Restore now disabled', async () => {
    const waiting: ((p: RollbackPreview) => void)[] = [];
    let n = 0;
    // the first two calls are the screen's own side panel (one per selected batch); the dialog's calls are the later ones, and they are held
    show(fakeApi({ previewRollback: (t) => (++n <= 2 ? Promise.resolve(preview({ target: t })) : new Promise<RollbackPreview>((r) => waiting.push(r))) }));
    const a = await open('B-0002');
    fireEvent.click(within(a).getByText('Cancel'));
    const b = await open('B-0001');
    // calls held, in order: [0] the cancelled dialog, [1] the side panel when B-0001 is selected, [2] the new dialog
    waiting[0]!(preview({ files: [{ path: 'OLD_FILE', change: 'modified' }], token: 'old-token' })); // the cancelled dialog's answer arrives now
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText(/OLD_FILE/)).toBeNull();
    expect((within(b).getByText('Restore now') as HTMLButtonElement).disabled).toBe(true);
    // the right answer for the open dialog enables it
    waiting[2]!(preview({ files: [{ path: 'NEW_FILE', change: 'modified' }], token: 'new-token' }));
    await within(b).findByText(/NEW_FILE/);
    expect((within(b).getByText('Restore now') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('X-6: the same batch opened again', () => {
  it('the first (cancelled) dialog\'s answer does not fill the second dialog of the same batch', async () => {
    const waiting: ((p: RollbackPreview) => void)[] = [];
    let n = 0;
    show(fakeApi({ previewRollback: (t) => (++n <= 2 ? Promise.resolve(preview({ target: t })) : new Promise<RollbackPreview>((r) => waiting.push(r))) }));
    const a = await open('B-0002');
    fireEvent.click(within(a).getByText('Cancel'));
    const b = await open('B-0002'); // the same batch: same snapshot name
    waiting[0]!(preview({ files: [{ path: 'OLD_FILE', change: 'modified' }], token: 'old-token' }));
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText(/OLD_FILE/)).toBeNull();
    expect((within(b).getByText('Restore now') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('X-5: the restore carries the preview\'s token', () => {
  it('Restore now sends the token of the preview that is on screen', async () => {
    const rollback = vi.fn(async () => ({ id: 'R-0001', commit: 'e', undoneBatches: ['B-0002'], tags: { before: 'b', after: 'a' }, restoreVerified: true }));
    let k = 0;
    show(fakeApi({ rollback, previewRollback: async (t) => preview({ target: t, token: `tok-${++k}` }) }));
    const d = await open('B-0002');
    await within(d).findByText(/files? change/);
    const shown = k; // the dialog's own preview is the latest call
    fireEvent.click(within(d).getByText('Restore now'));
    await waitFor(() => expect(rollback).toHaveBeenCalled());
    expect(rollback).toHaveBeenCalledWith('studio/B-0002-before', `tok-${shown}`);
  });
  it('when the service says the plan changed, the dialog shows the message, asks for the new preview and uses its new token the second time', async () => {
    const rollback = vi.fn()
      .mockRejectedValueOnce(Object.assign(new ApiFailure('The history changed after you looked at this restore.', undefined, undefined, 'plan-changed')))
      .mockResolvedValueOnce({ id: 'R-0001', commit: 'e', undoneBatches: ['B-0002'], tags: { before: 'b', after: 'a' }, restoreVerified: true });
    let k = 0;
    show(fakeApi({ rollback, previewRollback: async (t) => preview({ target: t, token: `tok-${++k}`, files: [{ path: k > 3 ? 'SECOND_LIST' : 'FIRST_LIST', change: 'modified' }] }) }));
    const d = await open('B-0002');
    await within(d).findByText(/FIRST_LIST/);
    fireEvent.click(within(d).getByText('Restore now'));
    await within(d).findByText(/SECOND_LIST/);
    expect(within(d).getByRole('alert').textContent).toContain('The history changed');
    expect(rollback).toHaveBeenCalledTimes(1); // nothing is retried by itself
    fireEvent.click(within(d).getByText('Restore now'));
    await waitFor(() => expect(rollback).toHaveBeenCalledTimes(2));
    const first = rollback.mock.calls[0]![1] as string, second = rollback.mock.calls[1]![1] as string;
    expect(second).not.toBe(first);
  });
});

describe('X-10: the fallback alert shows the plain text, never terminal commands', () => {
  const FULL = 'Batch B-0001 failed (stop) and Studio could not put everything back as it was. What to do: close it. Then in a terminal run:\n  git restore --source=x -- "a"';
  const PLAIN = 'Batch B-0001 failed (stop) and Studio could not put everything back as it was.';
  it('when the failure list cannot be loaded, the alert for a failed apply uses the plain text sent with the fixId', async () => {
    const api = fakeProposalApi(openSet(), {
      applyBatch: async () => { throw new ApiFailure(FULL, 'uid-1', PLAIN); },
      listFailures: async () => { throw new Error('down'); },
    } as never);
    render(<ProposalsScreen api={api} />);
    await screen.findByTestId('proposal-P-0001'); fireEvent.click(screen.getByRole('button', { name: /^Approve \d+ selected$/ }));
    const f = await screen.findByTestId('failure-uid-1');
    expect(f.textContent).toContain(PLAIN);
    expect(f.textContent).not.toMatch(/terminal|git restore/);
    expect(within(f).getByRole('button', { name: 'Fix this for me' })).toBeTruthy();
  });
  it('the real client carries plain and the error code from the service answer', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 'restore-failed', message: FULL, fixId: 'uid-1', plain: PLAIN } }), { status: 500 })));
    const e = await httpApi.rollback('studio/B-0001-before', 't').catch((x) => x);
    expect(e.fixId).toBe('uid-1'); expect(e.plain).toBe(PLAIN); expect(e.code).toBe('restore-failed');
    vi.unstubAllGlobals();
  });
  it('the real client names the version seen when it approves or changes a proposal, and the folder that was not copied (Codex X-5, X-7)', async () => {
    const sent: unknown[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => { sent.push([init.method, url, JSON.parse(String(init.body))]); return new Response('{}', { status: 200 }); }));
    await httpApi.approveProposal('P-0001', true, 'rev'); await httpApi.approveProposal('P-0001', false, 'rev'); await httpApi.changeProposal('P-0001', { min: 3 }, 'rev');
    await httpApi.makeExport('tok', false, []); await httpApi.makeExport('tok', true, ['db/a.xml'], 'E-0002');
    vi.unstubAllGlobals();
    expect(sent.map((x) => (x as unknown[]).slice(-1)[0])).toEqual([{ revision: 'rev', confirm: true }, { revision: 'rev' }, { min: 3, revision: 'rev' }, { token: 'tok', all: false, deletes: [] }, { token: 'tok', all: true, deletes: ['db/a.xml'], notCopied: 'E-0002' }]);
  });
});
