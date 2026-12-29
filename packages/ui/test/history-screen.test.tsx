// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup } from '@testing-library/react';
import './wait';
import { HistoryScreen } from '../src/history/HistoryScreen';
import { fakeApi, history, preview } from './fixtures';

afterEach(cleanup);
const NOW = new Date(2026, 11, 9, 15, 0);
const show = (api = fakeApi()) => { render(<HistoryScreen api={api} now={() => NOW} />); return api; };
const listItem = (id: string) => screen.getByTestId(`batch-${id}`);

describe('S-06 History: the list', () => {
  it('shows approved batches newest first with their summary and time, the newest selected', async () => {
    show();
    await screen.findByTestId('batch-B-0003');
    const ids = screen.getAllByTestId(/^batch-/).map((n) => n.getAttribute('data-testid'));
    expect(ids).toEqual(['batch-B-0003', 'batch-B-0002', 'batch-B-0001']);
    expect(within(listItem('B-0003')).getByText('Raised Zero nominal')).toBeTruthy();
    expect(within(listItem('B-0003')).getByText('Today 14:02')).toBeTruthy();
    expect(within(listItem('B-0002')).getByText('Yesterday 17:40')).toBeTruthy();
    expect(listItem('B-0003').getAttribute('aria-current')).toBe('true');
  });
  it('a batch that only changed what Studio remembers does not say a file changed (SYNTHETIC)', async () => {
    const h = history(); const b = h.batches.find((x) => x.batch === 'B-0003')!;
    b.summary = 'alpha: 200% of stock (0 items)'; b.files[0]!.sha256After = b.files[0]!.sha256Before; h.entries = h.entries.filter((e) => e.batch !== 'B-0003');
    show(fakeApi({ getHistory: async () => h }));
    expect(within(await screen.findByTestId('batch-B-0003')).getByText('No file changed')).toBeTruthy();
    expect(within(listItem('B-0002')).getByText('1 file changed')).toBeTruthy();
    expect(screen.getByText(/^No file changed\. Studio only remembers what you chose/)).toBeTruthy();
  });
  it('what a batch made Studio remember is listed with its old and new value, in plain words (Codex X-5 of 23 Dec, SYNTHETIC)', async () => {
    const h = history(); const b = h.batches.find((x) => x.batch === 'B-0003')!; b.summary = 'Alpha: 160% of stock (0 items)'; b.files[0]!.sha256After = b.files[0]!.sha256Before;
    const m = { ...h.entries.find((e) => e.batch === 'B-0003')!, proposal: 'P-0009' };
    h.entries = [...h.entries.filter((e) => e.batch !== 'B-0003'), { ...m, item: 'Alpha', field: 'percentOfStock', oldValue: '150%', newValue: '160%' }, { ...m, item: 'Zero', field: 'setBy', oldValue: 'you', newValue: 'the percentage' }];
    show(fakeApi({ getHistory: async () => h }));
    await screen.findByTestId('batch-B-0003');
    const text = document.body.textContent!;
    expect(text).toContain('Percentage of stock'); expect(text).toContain('150%'); expect(text).toContain('160%');
    expect(text).toContain('Number set by'); expect(text).toContain('the percentage');
    expect(within(listItem('B-0003')).getByText('No file changed')).toBeTruthy();
    expect(screen.getByText(/^No file changed\. Studio only remembers what you chose/)).toBeTruthy();
  });
  it('says why when its own records cannot be trusted (Codex X-4 of 23 Dec)', async () => {
    show(fakeApi({ getHistory: async () => ({ ...history(), unavailable: 'Its own record of R-0001 is missing.' }) }));
    expect((await screen.findByRole('alert')).textContent).toBe('Its own record of R-0001 is missing.');
  });
  it('shows a rollback in the list too', async () => {
    const h = history();
    h.rollbacks = [{ id: 'R-0001', createdAt: '2026-12-09T14:30:00', target: 'studio/B-0003-before', targetCommit: 'c', undone: ['B-0003'], tags: { before: 'studio/R-0001-before', after: 'studio/R-0001-after' } }];
    show(fakeApi({ getHistory: async () => h }));
    const r = await screen.findByTestId('rollback-R-0001');
    expect(r.textContent).toMatch(/Restored to before B-0003/);
    expect(r.textContent).toMatch(/undid B-0003/);
  });
  it('says plainly when nothing has been applied yet', async () => {
    show(fakeApi({ getHistory: async () => ({ batches: [], rollbacks: [], entries: [], snapshots: [] }) }));
    expect(await screen.findByText(/No changes have been applied yet/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Review restore/ })).toBeNull();
  });
  it('shows a plain message when the service cannot be reached', async () => {
    show(fakeApi({ getHistory: async () => { throw new Error('Studio could not be reached.'); } }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toMatch(/could not be reached/);
  });
});

describe('S-06 History: what changed in a batch', () => {
  it('shows each field before (struck through) and after, with its status now', async () => {
    show();
    fireEvent.click(await screen.findByTestId('batch-B-0002'));
    const table = await screen.findByRole('table', { name: /B-0002/ });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    expect(within(rows[0]!).getByText('demo_carbine_01')).toBeTruthy();
    expect(within(rows[0]!).getByText('Max price')).toBeTruthy();
    expect(within(rows[0]!).getByText('1,050').className).toMatch(/old/);
    expect(within(rows[0]!).getByText('1,150')).toBeTruthy();
    expect(within(rows[0]!).getByText('In effect')).toBeTruthy();
    expect(within(rows[2]!).getByText('Replaced by B-0004')).toBeTruthy();
  });
  it('shows everything that happened to a field when its row is selected', async () => {
    show();
    fireEvent.click(await screen.findByTestId('batch-B-0002'));
    fireEvent.click(await screen.findByText('demo_carbine_01'));
    const card = await screen.findByTestId('field-history');
    expect(card.textContent).toMatch(/demo_carbine_01/);
    expect(card.textContent).toMatch(/Max price/);
    expect(card.textContent).toMatch(/900.*1,050.*B-0001.*replaced.*1,150.*B-0002.*in effect/i);
  });
  it('shows the snapshot tags and commits of the selected batch', async () => {
    show();
    fireEvent.click(await screen.findByTestId('batch-B-0002'));
    const box = await screen.findByTestId('snapshots');
    expect(box.textContent).toContain('studio/B-0002-before');
    expect(box.textContent).toContain('studio/B-0002-after');
    expect(box.textContent).toContain('bbbbbbb');
    expect(box.textContent).toContain('ccccccc');
  });
});

describe('S-06 History: backup check (nothing is claimed that was not checked)', () => {
  it('does not say "verified" until the check has run, then says it restores cleanly', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const api = fakeApi({ verifyBatch: async (b) => { await gate; return { batch: b, ok: true, before: { ok: true, files: 2, mismatches: [] }, after: { ok: true, files: 2, mismatches: [] } }; } });
    show(api);
    await screen.findByTestId('batch-B-0003');
    expect(screen.getByTestId('backup-status').textContent).toMatch(/Checking/);
    expect(document.body.textContent).not.toMatch(/restores cleanly/);
    release();
    await waitFor(() => expect(screen.getByTestId('backup-status').textContent).toMatch(/Backup checked: it restores cleanly/));
  });
  it('says so, in red, when a backup does not restore', async () => {
    show(fakeApi({ verifyBatch: async (b) => ({ batch: b, ok: false, before: { ok: false, files: 2, mismatches: ['server-copy/x.json'] }, after: { ok: true, files: 2, mismatches: [] } }) }));
    await waitFor(() => expect(screen.getByTestId('backup-status').textContent).toMatch(/does not restore cleanly/));
    expect(screen.getByTestId('backup-status').textContent).toMatch(/x\.json/);
  });
  it('checks again for the batch you select', async () => {
    const api = show();
    fireEvent.click(await screen.findByTestId('batch-B-0001'));
    await waitFor(() => expect(api.calls).toContain('verify B-0001'));
  });
});

describe('S-06 History: restore with a clear confirmation', () => {
  it('offers "Review restore (nothing changes yet)" and shows what would change before anything happens', async () => {
    const api = show();
    fireEvent.click(await screen.findByTestId('batch-B-0002'));
    expect(await screen.findByText(/Before B-0002/)).toBeTruthy();
    const btn = await screen.findByRole('button', { name: /Review restore \(nothing changes yet\)/ });
    await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(btn);
    const dlg = await screen.findByRole('dialog');
    expect(dlg.getAttribute('aria-modal')).toBe('true');
    expect(dlg.textContent).toMatch(/Restore to before B-0002/);
    expect(dlg.textContent).toMatch(/3 changes from B-0002 go back to their old values/);
    expect(dlg.textContent).toMatch(/2 changes in B-0003 are undone too/);
    expect(dlg.textContent).toMatch(/2 files/);
    expect(dlg.textContent).toMatch(/new backup/i);
    expect(dlg.textContent).toMatch(/Restoring undoes every later change/);
    expect(api.calls).toContain('preview studio/B-0002-before');
    expect(api.calls.some((c) => c.startsWith('rollback'))).toBe(false); // nothing happened yet
  });
  it('Cancel (and Escape) close the dialog and change nothing; Cancel is focused first', async () => {
    const api = show();
    fireEvent.click(await screen.findByRole('button', { name: /Review restore/ }));
    const dlg = await screen.findByRole('dialog');
    expect(document.activeElement).toBe(within(dlg).getByRole('button', { name: 'Cancel' }));
    fireEvent.keyDown(dlg, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: /Review restore/ }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.calls.some((c) => c.startsWith('rollback'))).toBe(false);
  });
  it('only the explicit "Restore now" button restores, once, then shows the result and refreshes the list', async () => {
    const api = show();
    fireEvent.click(await screen.findByTestId('batch-B-0002'));
    fireEvent.click(await screen.findByRole('button', { name: /Review restore/ }));
    const dlg = await screen.findByRole('dialog');
    const go = within(dlg).getByRole('button', { name: 'Restore now' });
    fireEvent.click(go); fireEvent.click(go);
    await waitFor(() => expect(api.calls.filter((c) => c.startsWith('rollback'))).toEqual(['rollback studio/B-0002-before']));
    const done = await screen.findByTestId('restore-result');
    expect(done.textContent).toMatch(/R-0001/);
    expect(done.textContent).toMatch(/restored and read back/i);
    expect(api.calls.filter((c) => c === 'history').length).toBeGreaterThanOrEqual(2);
  });
  it('F-695: says after a restore that a name has other capitals on the disk than in Git', async () => {
    const said = 'The capitals of a name are not as Git has them: server-copy/mods/Demo is called "DEMO" on the disk.';
    show(fakeApi({ rollback: async () => ({ id: 'R-0001', commit: 'c', undoneBatches: ['B-0002'], tags: { before: 'b', after: 'a' }, restoreVerified: true, capitals: said }) }));
    fireEvent.click(await screen.findByTestId('batch-B-0002')); fireEvent.click(await screen.findByRole('button', { name: /Review restore/ })); fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Restore now' }));
    expect((await screen.findByTestId('restore-result')).textContent).toMatch(new RegExp(`Undid B-0002\\. ${said}$`));
  });
  it('shows why a restore is blocked and disables the button', async () => {
    show(fakeApi({ previewRollback: async (t) => preview({ target: t, blocked: 'Files in the working copy were changed outside Studio and not committed (for example a.json). Commit or discard them first.' }) }));
    fireEvent.click(await screen.findByRole('button', { name: /Review restore/ }));
    const dlg = await screen.findByRole('dialog');
    expect(dlg.textContent).toMatch(/outside Studio/);
    expect((within(dlg).getByRole('button', { name: 'Restore now' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('disables the review button when the working copy is already at that point', async () => {
    show(fakeApi({ previewRollback: async (t) => preview({ target: t, nothingToDo: true, undone: [], files: [] }) }));
    const btn = await screen.findByRole('button', { name: /Already at this point|Review restore/ });
    await waitFor(() => expect(screen.getByRole('button', { name: /Already at this point/ })).toBeTruthy());
    expect((screen.getByRole('button', { name: /Already at this point/ }) as HTMLButtonElement).disabled).toBe(true);
    void btn;
  });
  it('shows a plain error when the restore fails, and keeps the dialog open', async () => {
    show(fakeApi({ rollback: async () => { throw new Error('Files in the working copy were changed outside Studio.'); } }));
    fireEvent.click(await screen.findByRole('button', { name: /Review restore/ }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Restore now' }));
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toMatch(/outside Studio/));
  });
});

describe('S-06 History: honesty about the data', () => {
  it('never shows demo labels, mock-up version stamps or invented snapshot expiry', async () => {
    show();
    await screen.findByTestId('batch-B-0003');
    const t = document.body.textContent ?? '';
    expect(t).not.toMatch(/DEMO DATA/);
    expect(t).not.toMatch(/v0\.2/);
    expect(t).not.toMatch(/expires/i);
    expect(t).toMatch(/Git history is the backup/);
  });
});

describe('S-06 History: a big batch (F-131)', () => {
  it('lists every change of a 2,000-price batch, under its short summary', async () => {
    const short = '2000 changes in 2 files: item_0000: fixed price 7; item_0001: fixed price 7; item_0002: fixed price 7; and 1997 more';
    const entries = Array.from({ length: 2000 }, (_, i) => ['MinPriceThreshold', 'MaxPriceThreshold'].map((field) => ({
      batch: 'B-0001', path: 'server-copy/mods/Test/Market/Big.json', item: `item_${String(i).padStart(4, '0')}`, field,
      oldValue: '5', newValue: '7', proposal: `P-${i + 1}`, source: 'manual' as const, status: 'in effect',
    }))).flat();
    const big = {
      batches: [{ batch: 'B-0001', createdAt: '2026-12-09T14:02:00', summary: short, files: [], entries, tags: { before: 'studio/B-0001-before', after: 'studio/B-0001-after' } }],
      rollbacks: [], entries, snapshots: [],
    };
    show(fakeApi({ getHistory: async () => big }));
    const table = await screen.findByRole('table', { name: 'B-0001 changes' });
    const rows = table.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(4000);
    expect(rows[0]!.textContent).toContain('item_0000');
    expect(rows[3999]!.textContent).toContain('item_1999');
    expect(within(listItem('B-0001')).getByText(short)).toBeTruthy();
  }, 60_000);
});

describe('F-174: the restore confirmation is the shared modal dialog and keeps its target', () => {
  const tabKey = (shift = false) => { const ev = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: shift, bubbles: true, cancelable: true }); (document.activeElement ?? document.body).dispatchEvent(ev); return ev; };
  it('everything behind it is inert, Tab stays inside it, and focus goes back to the button when it closes', async () => {
    show();
    fireEvent.click(await screen.findByTestId('batch-B-0002'));
    const open = await screen.findByRole('button', { name: /Review restore/ });
    await waitFor(() => expect((open as HTMLButtonElement).disabled).toBe(false));
    open.focus();
    fireEvent.click(open);
    const dlg = await screen.findByRole('dialog');
    const root = Array.from(document.body.children).find((el) => el.contains(open))!;
    expect(root.hasAttribute('inert')).toBe(true);
    const cancel = within(dlg).getByRole('button', { name: 'Cancel' });
    expect(document.activeElement).toBe(cancel);
    const go = within(dlg).getByRole('button', { name: 'Restore now' }) as HTMLButtonElement;
    await waitFor(() => expect(go.disabled).toBe(false));
    expect(tabKey().defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(go);
    tabKey();
    expect(document.activeElement).toBe(cancel); // wraps round: it never reaches the screen behind
    fireEvent.click(cancel);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(root.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(open);
  });
  it('the title, the text and the restore all use the batch the dialog was opened for, even if another row is chosen behind it', async () => {
    const api = show();
    fireEvent.click(await screen.findByTestId('batch-B-0002'));
    const open = await screen.findByRole('button', { name: /Review restore/ });
    await waitFor(() => expect((open as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(open);
    const dlg = await screen.findByRole('dialog');
    expect(dlg.textContent).toMatch(/Restore to before B-0002/);
    fireEvent.click(listItem('B-0003')); // a click that should be impossible while the dialog is open, forced here
    expect(screen.getByRole('dialog').textContent).toMatch(/Restore to before B-0002/);
    const go = within(screen.getByRole('dialog')).getByRole('button', { name: 'Restore now' }) as HTMLButtonElement;
    await waitFor(() => expect(go.disabled).toBe(false));
    fireEvent.click(go);
    await screen.findByTestId('restore-result');
    expect(api.calls.filter((c) => c.startsWith('rollback'))).toEqual(['rollback studio/B-0002-before']);
  });
  it('while the restore is running, Cancel and Escape do nothing', async () => {
    let release: () => void = () => {}; let started = 0;
    show(fakeApi({ rollback: (t) => new Promise((res) => { started += 1; release = () => res({ id: 'R-0001', target: t, undoneBatches: [], restoreVerified: true } as any); }) }));
    fireEvent.click(await screen.findByTestId('batch-B-0002'));
    const open = await screen.findByRole('button', { name: /Review restore/ });
    await waitFor(() => expect((open as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(open);
    const dlg = await screen.findByRole('dialog');
    const go = within(dlg).getByRole('button', { name: 'Restore now' }) as HTMLButtonElement;
    await waitFor(() => expect(go.disabled).toBe(false));
    fireEvent.click(go);
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Restoring…' })).toBeTruthy());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect((within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true);
    release();
    await screen.findByTestId('restore-result');
    expect(started).toBe(1);
  });
});
