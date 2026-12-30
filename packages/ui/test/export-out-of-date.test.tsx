// @vitest-environment jsdom
// Codex X-1 (and the screen's part of X-2) of 24 Dec 2026: an Export window that stays open must not go on saying "identical" after another window saved. SYNTHETIC data.
// jsdom has no real focus, so the browser's own events are sent by hand. The channel between the windows is a small fake that delivers later, like the real one (the real
// one is used in packages/ui/browser/export-out-of-date.browser.test.ts).
import { StrictMode } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import { httpApi, type ExportState, type StudioApi } from '../src/api';
import { fakeApi } from './fixtures';

class FakeChannel {
  static open: FakeChannel[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  constructor(public name: string) { FakeChannel.open.push(this); }
  postMessage(data: unknown) { for (const c of FakeChannel.open) if (c !== this && c.name === this.name) setTimeout(() => { if (FakeChannel.open.includes(c)) c.onmessage?.({ data: structuredClone(data) }); }, 0); }
  close() { FakeChannel.open = FakeChannel.open.filter((c) => c !== this); }
}
beforeEach(() => { FakeChannel.open = []; vi.stubGlobal('BroadcastChannel', FakeChannel); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const file = (name: string, o: Partial<ExportState['files'][number]> = {}) => ({ path: `server-copy/${name}`, name, change: 'replace' as const, batches: ['B-0007'], undone: [], items: 3, ...o });
const checks = (fix = false): ExportState['checks'] => [{ id: 'outside', level: fix ? 'fix' : 'ok', items: fix ? [{ path: 'server-copy/a.xml', detail: 'x' }] : [] }];
const state = (o: Partial<ExportState> = {}): ExportState => ({ since: { kind: 'first' }, blocked: false, token: 'tok', latest: null, files: [file('db/demo_types.xml'), file('zones/Demo_Old.json', { change: 'delete' })], checks: checks(), ...o });
const folder = (o: Partial<NonNullable<ExportState['latest']>> = {}) => ({ id: 'E-0001', folder: 'X:\\Demo\\studio\\export\\E-0001', at: '2020-03-04T10:00:00', state: 'complete' as const, problems: [], current: true, files: 3, deletes: ['zones/Demo_Old.json'], ...o });
const COPIED = { kind: 'copied' as const, id: 'E-0001', at: '2020-03-04T10:00:00', after: 'B-0007' };
const right = () => state({ latest: folder() }); const old = () => state({ latest: folder({ current: false }) });

const IDENTICAL = 'Made and checked: 3 files, each identical to your working copy.';
const CHECKING = 'Checking again whether this folder is still right…';
const COPY = 'Copy each file to the same place you took it from.';
const body = () => document.body.textContent ?? '';
const made = () => screen.queryByTestId('made')?.textContent ?? null;
const box = () => within(screen.getByTestId(/^mark-/)).getByRole('checkbox') as HTMLInputElement;
/** He says that he wants the file deleted: until then there is no step and no new folder (Codex, 30 Dec; export-assurances.test.tsx). */
const yes = () => { const b = within(screen.getByTestId('would-delete')).getByRole('checkbox') as HTMLInputElement; expect(b.checked).toBe(false); expect(body()).not.toContain(COPY); fireEvent.click(b); };
const btn = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const question = () => screen.queryByRole('group', { name: 'Did you copy E-0001 to your server?' });
/** What another window sends after a save. */
const otherWindow = (path = '/api/batches') => { const c = new FakeChannel('studio-changes'); c.postMessage({ path, from: 'another window' }); c.close(); };
const leave = () => act(() => { window.dispatchEvent(new Event('blur')); });
const visible = (v: 'visible' | 'hidden') => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); };
/** As the browser does it: visible, then the focus. */
const comeBack = () => act(() => { visible('visible'); window.dispatchEvent(new Event('focus')); });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });

/** A service whose answers to GET /api/export are given by hand, in any order. */
function byHand(over: Partial<StudioApi> = {}) {
  const asked: { all: boolean; answer: (s: ExportState) => Promise<void>; fail: (m: string) => Promise<void> }[] = [];
  const getExport = (all: boolean) => new Promise<ExportState>((ok, no) => { asked.push({ all, answer: (s) => act(async () => { ok(s); }), fail: (m) => act(async () => { no(new Error(m)); }) }); });
  window.location.hash = '#/export';
  const view = render(<App api={fakeApi({ getExport, ...over })} />);
  return { asked, view };
}
const later = <T,>() => { let answer!: (v: T) => Promise<void>; let fail!: (m: string) => Promise<void>; const promise = new Promise<T>((ok, no) => { answer = (v) => act(async () => { ok(v); }); fail = (m) => act(async () => { no(new Error(m)); }); }); return { promise, answer, fail }; };
/** Open, with a folder that is right. */
const opened = async (over: Partial<StudioApi> = {}) => { const h = byHand(over); await h.asked[0]!.answer(right()); yes(); expect(made()).toContain(IDENTICAL); expect(screen.getByText(COPY)).toBeTruthy(); return h; };

describe('another window saved a change', () => {
  it('this window checks by itself: meanwhile it neither says "identical" nor says to copy or delete, and then it says that the folder is not current', async () => {
    const { asked } = await opened();
    otherWindow(); await waitFor(() => expect(asked).toHaveLength(2));
    expect(screen.getByTestId('checking-again').textContent).toBe(CHECKING);
    for (const gone of ['identical', 'Stop the server first', 'Delete on the server', COPY]) expect(body()).not.toContain(gone);
    expect(made()).toBeNull(); expect(btn('Checking…').disabled).toBe(true);
    await asked[1]!.answer(old());
    expect(screen.queryByTestId('checking-again')).toBeNull();
    expect(screen.getByTestId('not-current')).toBeTruthy(); expect(body()).not.toContain('identical');
    await settle(); expect(asked).toHaveLength(2);
  });
  it('nothing really changed: the assurance and the steps come back', async () => {
    const { asked } = await opened();
    otherWindow('/api/export/copied'); await waitFor(() => expect(asked).toHaveLength(2));
    await asked[1]!.answer(right());
    expect(made()).toContain(IDENTICAL); expect(screen.getByText(COPY)).toBeTruthy();
  });
  it('told while a check is running: that answer can be from before the save, so it is never shown and one more check is made', async () => {
    const { asked } = await opened();
    fireEvent.click(btn('Check again')); expect(asked).toHaveLength(2);
    otherWindow(); otherWindow(); otherWindow('/api/rollbacks'); await settle();
    expect(asked).toHaveLength(2);
    await asked[1]!.answer(right());
    expect(asked).toHaveLength(3); expect(body()).not.toContain('identical'); expect(screen.getByTestId('checking-again')).toBeTruthy();
    await asked[2]!.answer(old());
    expect(screen.getByTestId('not-current')).toBeTruthy(); await settle(); expect(asked).toHaveLength(3);
  });
  it('told while "List everything since the start" is running: the list he asked for is the one that is checked again', async () => {
    const { asked } = byHand(); await asked[0]!.answer(state({ since: COPIED }));
    fireEvent.click(btn('List everything since the start'));
    otherWindow(); await settle();
    await asked[1]!.answer(right()); await asked[2]!.answer(old());
    expect(asked.map((a) => a.all)).toEqual([false, true, true]);
    expect(btn('List only what changed since you last copied')).toBeTruthy();
    otherWindow(); await waitFor(() => expect(asked).toHaveLength(4)); expect(asked[3]!.all).toBe(true);
  });
  it('leaving the Export screen stops the listening, and a save after that asks for nothing', async () => {
    const { asked, view } = await opened();
    expect(FakeChannel.open).toHaveLength(1);
    view.unmount(); expect(FakeChannel.open).toHaveLength(0);
    otherWindow(); comeBack(); await settle(); expect(asked).toHaveLength(1);
  });
  it('with every effect run twice (StrictMode) one window listens once, and only the newest answer counts', async () => {
    const asked: ((s: ExportState) => void)[] = []; window.location.hash = '#/export';
    render(<StrictMode><App api={fakeApi({ getExport: () => new Promise((ok) => asked.push(ok)) })} /></StrictMode>);
    expect(asked).toHaveLength(2); expect(FakeChannel.open).toHaveLength(1);
    await act(async () => { asked[1]!(old()); }); expect(screen.getByTestId('not-current')).toBeTruthy();
    otherWindow(); await settle(); expect(asked).toHaveLength(3);
    await act(async () => { asked[0]!(right()); }); expect(screen.getByTestId('checking-again')).toBeTruthy(); // the very first request, answered last
    await act(async () => { asked[2]!(old()); }); expect(screen.getByTestId('not-current')).toBeTruthy(); expect(body()).not.toContain('identical');
  });
  it('a browser without this channel, or one that refuses it, still opens the screen and still checks on coming back', async () => {
    for (const none of [undefined, class { constructor() { throw new Error('SecurityError'); } }]) {
      vi.stubGlobal('BroadcastChannel', none);
      const { asked } = await opened();
      leave(); comeBack(); expect(asked).toHaveLength(2); cleanup();
    }
  });
});

describe('coming back to the window', () => {
  it('while he works in another program the sentence says when it was true and the steps stay; coming back is one check, however many events the browser sends', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 24, 5, 12, 30), toFake: ['Date'] });
    const { asked } = await opened();
    leave();
    expect(made()).toBe('Checked at 05:12: 3 files, each identical to your working copy at that moment. Studio checks again when you come back to this window.X:\\Demo\\studio\\export\\E-0001');
    expect(screen.getByText('Stop the server first.')).toBeTruthy(); expect(screen.getByText(COPY)).toBeTruthy();
    expect(asked).toHaveLength(1);
    comeBack();
    expect(asked).toHaveLength(2); expect(screen.getByTestId('checking-again').textContent).toBe(CHECKING); expect(body()).not.toContain('identical'); expect(body()).not.toContain(COPY);
    await asked[1]!.answer(right());
    expect(made()).toContain(IDENTICAL); await settle(); expect(asked).toHaveLength(2);
  });
  it('one file, and a folder with only files to delete, say when that was true as well', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 24, 17, 5), toFake: ['Date'] });
    for (const [n, front, away] of [
      [1, 'Made and checked: 1 file, identical to your working copy.', 'Checked at 17:05: 1 file, identical to your working copy at that moment. Studio checks again when you come back to this window.'],
      [0, 'Nothing to copy this time, only files to delete (listed below).', 'Checked at 17:05: nothing to copy this time, only files to delete (listed below). Studio checks again when you come back to this window.'],
    ] as const) {
      const { asked } = byHand(); await asked[0]!.answer(state({ latest: folder({ files: n }) })); yes();
      const path = 'X:\\Demo\\studio\\export\\E-0001';
      expect(made()).toBe(front + path); leave(); expect(made()).toBe(away + path); cleanup();
    }
  });
  it('an answer that arrives while he is in another program is given its time too', async () => {
    const { asked } = await opened();
    leave(); otherWindow(); await waitFor(() => expect(asked).toHaveLength(2));
    await asked[1]!.answer(right());
    expect(made()).toMatch(/^Checked at \d\d:\d\d: 3 files, each identical to your working copy at that moment\./);
  });
  it('a window that is seen again without the focus checks, and clicking in it much later checks once more', async () => {
    const { asked } = await opened(); const now = vi.spyOn(performance, 'now'); let t = 100_000; now.mockImplementation(() => t);
    leave(); act(() => visible('hidden')); act(() => visible('visible'));
    expect(asked).toHaveLength(2); await asked[1]!.answer(right()); expect(made()).toMatch(/^Checked at/);
    t += 60_000; act(() => { window.dispatchEvent(new Event('focus')); });
    expect(asked).toHaveLength(3); await asked[2]!.answer(right()); expect(made()).toContain(IDENTICAL);
    now.mockRestore();
  });
  it('away and back at once is a new check, and going to and fro during a slow one asks for one more, not for one each time', async () => {
    const { asked } = await opened();
    for (let i = 0; i < 5; i++) { leave(); comeBack(); }
    expect(asked).toHaveLength(2);
    await asked[1]!.answer(right()); expect(asked).toHaveLength(3); expect(body()).not.toContain('identical');
    await asked[2]!.answer(right()); expect(made()).toContain(IDENTICAL); await settle(); expect(asked).toHaveLength(3);
  });
});

describe('what he already did stays', () => {
  it('the tick for this folder stays, also when the folder is not current any more; a newer folder starts without it', async () => {
    const { asked } = await opened();
    fireEvent.click(box()); leave(); comeBack(); await asked[1]!.answer(right()); expect(box().checked).toBe(true);
    otherWindow(); await waitFor(() => expect(asked).toHaveLength(3)); await asked[2]!.answer(old());
    expect(box().checked).toBe(true); expect(btn("I've copied them").disabled).toBe(false);
    otherWindow('/api/export'); await waitFor(() => expect(asked).toHaveLength(4)); await asked[3]!.answer(state({ latest: folder({ id: 'E-0002' }) }));
    expect(box().checked).toBe(false);
  });
  it('he comes back by clicking on the tick box or on "I\'ve copied them": the click counts, and the late answer of the check is not put over the newer one', async () => {
    const marked: string[] = []; const mark = later<ExportState>();
    const { asked } = await opened({ markCopied: (id) => { marked.push(id); return mark.promise; } });
    leave(); comeBack(); expect(screen.getByTestId('checking-again')).toBeTruthy();
    fireEvent.click(box()); expect(box().checked).toBe(true);
    fireEvent.click(btn("I've copied them")); expect(marked).toEqual(['E-0001']);
    await asked[1]!.answer(right()); expect(body()).not.toContain('is marked as copied');
    await mark.answer(state({ files: [], since: COPIED }));
    expect(screen.getByTestId('copied-banner').textContent).toContain('E-0001 is marked as copied.');
    expect(screen.getByText('Nothing to copy')).toBeTruthy(); expect(made()).toBeNull(); await settle(); expect(asked).toHaveLength(2);
  });
  it('the question "Did you copy E-0001 to your server?" stays when he looks in Windows Explorer and comes back, and goes when that folder is not waiting any more', async () => {
    const { asked } = byHand(); await asked[0]!.answer(old()); yes();
    fireEvent.click(btn('Make a new folder')); expect(question()).toBeTruthy();
    leave(); expect(question()).toBeTruthy(); comeBack(); expect(question()).toBeTruthy();
    await asked[1]!.answer(old()); expect(question()).toBeTruthy(); expect(btn('No, or only part of it').disabled).toBe(false);
    otherWindow('/api/export/copied'); await waitFor(() => expect(asked).toHaveLength(3));
    await asked[2]!.answer(state({ since: COPIED }));
    expect(question()).toBeNull(); expect(btn('Make the export folder').disabled).toBe(false);
  });
  it('the question open, and then something has to be put right first: "No" would be refused, so it cannot be pressed; "Yes" can', async () => {
    const { asked } = byHand(); await asked[0]!.answer(old()); yes();
    fireEvent.click(btn('Make a new folder')); leave(); comeBack();
    await asked[1]!.answer(state({ latest: folder({ current: false }), blocked: true, checks: checks(true) }));
    expect(within(question()!).getByRole('button', { name: 'Yes, all of it' })).toHaveProperty('disabled', false);
    expect(btn('No, or only part of it').disabled).toBe(true); expect(screen.getByText('First the "Fix" lines above: they say what to do.')).toBeTruthy();
  });
});

describe('the step between two things that each work (Codex X-1, X-5 and X-6 of 25 Dec)', () => {
  const NOTHING = ['identical', 'Delete on the server', COPY, 'Stop the server first', 'Stop the server.', 'Start the server.', 'only files to delete', 'everything listed', 'Copy them across'];
  const pills = () => [...document.querySelectorAll('td .pill')].map((p) => p.textContent);
  it.each([['files and a deletion', 3, /^E-0001, made .*: 3 files, as Studio made them\./], ['only a deletion', 0, /^E-0001, made .*: no files to copy\./]] as const)('a restore after the folder was made, the folder holds %s: no step of it is shown any more, and what he already did can still be said', async (_what, n, words) => {
    const { asked } = byHand(); await asked[0]!.answer(state({ files: [file('zones/Demo_Old.json', { change: 'new' })], latest: folder({ files: n, current: false }) }));
    expect(made()).toMatch(words); for (const gone of NOTHING) expect(body()).not.toContain(gone);
    expect(screen.getByTestId('not-current')).toBeTruthy(); expect(btn('Make a new folder').disabled).toBe(false);
    expect(box().parentElement!.textContent).toMatch(/^ I had already .*deleted zones\/Demo_Old\.json on the server, while the server was stopped$/);
  });
  it('"I\'ve copied them" while the screen checks again by itself: the old assurance and the old steps do not come back while that is written down, nor when it fails', async () => {
    const mark = later<ExportState>(); const { asked } = await opened({ markCopied: () => mark.promise }); fireEvent.click(box());
    otherWindow(); await waitFor(() => expect(asked).toHaveLength(2)); expect(pills()).toEqual(['Checking…', 'Checking…']);
    fireEvent.click(btn("I've copied them"));
    expect(screen.getByTestId('checking-again').textContent).toBe('Writing down that E-0001 was copied…'); for (const gone of NOTHING.filter((x) => x !== 'Copy them across' && x !== 'everything listed')) expect(body()).not.toContain(gone);
    await asked[1]!.answer(right()); expect(screen.getByTestId('checking-again')).toBeTruthy(); expect(pills()).toEqual(['Checking…', 'Checking…']); // the late answer of the check it overtook
    await mark.fail('Git gave no answer.'); expect(asked).toHaveLength(3); expect(screen.getByTestId('checking-again').textContent).toBe(CHECKING); expect(body()).not.toContain('identical');
    await asked[2]!.answer(right()); expect(made()).toContain(IDENTICAL); expect(pills()).toEqual(['Replace', 'Delete']); expect(box().checked).toBe(true);
  });
  it('making a newer folder: meanwhile the older one is not offered', async () => {
    const make = later<ExportState>(); const { asked } = byHand({ makeExport: () => make.promise }); await asked[0]!.answer(old()); yes();
    fireEvent.click(btn('Make a new folder')); fireEvent.click(btn('No, or only part of it'));
    expect(screen.getByTestId('checking-again').textContent).toBe('Making the folder…'); expect(made()).toBeNull();
    await make.answer(state({ latest: folder({ id: 'E-0002' }) })); expect(made()).toContain(IDENTICAL);
  });
  it('a file that a "Fix" line names is called "Look first", whatever has to be done with it; the other files keep their word', async () => {
    const { asked } = byHand(); const fix = (id: string, name: string) => ({ id, level: 'fix' as const, items: [{ path: `server-copy/${name}`, detail: 'x' }] });
    await asked[0]!.answer(state({ blocked: true, files: [file('zones/Back.json', { change: 'delete' }), file('db/types.xml'), file('mods/New.json', { change: 'new' }), file('zones/Gone.json', { change: 'delete' })],
      checks: [fix('outside', 'zones/BACK.json'), fix('other-bytes', 'db/types.xml'), fix('changed-readable', 'mods/New.json')] as ExportState['checks'] }));
    expect(pills()).toEqual(['Look first', 'Look first', 'Look first', 'Would delete']);
    const cells = [...document.querySelectorAll('td:last-child')].map((c) => c.textContent); expect(cells.slice(0, 3)).toEqual(['may still be in your working copy: see the "Fix" line above', 'see the "Fix" line above', 'see the "Fix" line above']);
  });
});

describe('a check that fails, and a step that is running', () => {
  it('no assurance and no steps, the error and "Check again"; the next good answer brings everything back, with the tick', async () => {
    const { asked } = await opened(); fireEvent.click(box());
    leave(); comeBack(); await asked[1]!.fail('Git gave no answer.');
    expect(screen.getByRole('alert').textContent).toBe('Git gave no answer.');
    for (const gone of ['identical', COPY, 'Stop the server first']) expect(body()).not.toContain(gone);
    expect(btn('Check again').disabled).toBe(false);
    leave(); comeBack(); expect(btn('Check again').disabled).toBe(true);
    await asked[2]!.answer(right());
    expect(screen.queryByRole('alert')).toBeNull(); expect(made()).toContain(IDENTICAL); expect(box().checked).toBe(true);
  });
  it('a check nobody asked for leaves the reason why the folder was not made, also when that check fails too', async () => {
    const make = later<ExportState>(); const { asked } = byHand({ makeExport: () => make.promise }); await asked[0]!.answer(state()); yes();
    fireEvent.click(btn('Make the export folder')); await make.fail('The files changed after this list was made.');
    await asked[1]!.answer(state()); leave(); comeBack(); await asked[2]!.answer(state());
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual(['The files changed after this list was made.']);
    leave(); comeBack(); await asked[3]!.fail('Git gave no answer.');
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual(['The files changed after this list was made.', 'Git gave no answer.']);
    fireEvent.click(btn('Check again')); expect(screen.queryByRole('alert')).toBeNull();
  });
  it('the reason why the folder was not made goes when the map turns out not to be ready: then only that is on the screen (D-053)', async () => {
    const make = later<ExportState>(); const { asked } = byHand({ makeExport: () => make.promise }); await asked[0]!.answer(state()); yes();
    fireEvent.click(btn('Make the export folder')); await make.fail('The files changed after this list was made.');
    await asked[1]!.answer(state({ files: [], since: { kind: 'none' }, blocked: true, latest: null, checks: [{ id: 'one-map', level: 'fix', items: [{ path: 'server-copy/mpmissions', detail: 'a detail' }] }] })); expect(body()).toContain('a detail'); expect(screen.queryByRole('alert')).toBeNull();
    leave(); comeBack(); await asked[2]!.answer(state()); expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual(['The files changed after this list was made.']);
  });
  it('a service that has stopped is said once, not twice', async () => {
    const down = 'Studio could not be reached. Is the Studio service running?';
    const { asked } = byHand({ makeExport: async () => { throw new Error(down); } }); await asked[0]!.answer(state()); yes();
    fireEvent.click(btn('Make the export folder')); await waitFor(() => expect(asked).toHaveLength(2)); await asked[1]!.fail(down);
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual([down]); expect(btn('Check again').disabled).toBe(false);
  });
  it('told while the folder is being made: nothing interrupts it, and the check comes right after it', async () => {
    const make = later<ExportState>(); const { asked } = byHand({ makeExport: () => make.promise }); await asked[0]!.answer(state()); yes();
    fireEvent.click(btn('Make the export folder')); otherWindow(); leave(); comeBack(); await settle();
    expect(asked).toHaveLength(1); expect(btn('Making the folder…')).toBeTruthy();
    await make.answer(right());
    expect(asked).toHaveLength(2); expect(body()).not.toContain('identical'); expect(screen.getByTestId('checking-again')).toBeTruthy();
    await asked[1]!.answer(old()); expect(screen.getByTestId('not-current')).toBeTruthy(); await settle(); expect(asked).toHaveLength(2);
  });
  it('told while "I\'ve copied them" is running: the check after it is of the new list, not of everything since the start', async () => {
    const mark = later<ExportState>(); const { asked } = byHand({ markCopied: () => mark.promise }); await asked[0]!.answer(state({ since: { ...COPIED, id: 'E-0000' }, latest: folder() }));
    fireEvent.click(btn('List everything since the start')); await asked[1]!.answer(right());
    fireEvent.click(box()); fireEvent.click(btn("I've copied them")); otherWindow(); await settle(); expect(asked).toHaveLength(2);
    await mark.answer(state({ files: [], since: COPIED }));
    expect(asked.map((a) => a.all)).toEqual([false, true, false]); expect(screen.getByTestId('copied-banner')).toBeTruthy();
    await asked[2]!.answer(state({ files: [], since: COPIED })); expect(screen.getByTestId('copied-banner')).toBeTruthy();
  });
});

describe('something has to be put right first (Codex X-2 of 24 Dec)', () => {
  it('the older folder\'s steps are gone: nothing tells him to copy or delete. That he had already done it can still be said', async () => {
    const marked: string[] = [];
    const { asked } = byHand({ markCopied: async (id) => { marked.push(id); return state(); } });
    await asked[0]!.answer(state({ latest: folder(), blocked: true, checks: checks(true) }));
    expect(made()).toMatch(/^E-0001, made .*: 3 files, as Studio made them\./); expect(screen.getByTestId('not-current')).toBeTruthy();
    for (const gone of ['Delete on the server', COPY, 'Stop the server first', 'Start the server.', 'everything listed']) expect(body()).not.toContain(gone);
    fireEvent.click(screen.getByRole('checkbox', { name: 'I had already copied everything E-0001 held (3 files, as Studio made them) and deleted zones/Demo_Old.json on the server, while the server was stopped' }));
    fireEvent.click(btn("I've copied them")); await screen.findByTestId('copied-banner'); expect(marked).toEqual(['E-0001']);
  });
  it('a file to delete that may still be there is not called "Delete" in the list either (fresh review, R-3)', async () => {
    const { asked } = byHand();
    await asked[0]!.answer(state({ blocked: true, files: [file('zones/Demo_Old.json', { change: 'delete' }), file('zones/Demo_Gone.json', { change: 'delete' })], checks: [{ id: 'not-gone', level: 'fix', items: [{ path: 'server-copy/zones/Demo_Old.json', detail: 'x' }] }] }));
    const row = (name: string) => screen.getByRole('table', { name: 'Changed files' }).querySelector(`tr:has(td)`)!.parentElement!.querySelectorAll('tr')[name === 'Old' ? 0 : 1]!.textContent!;
    expect(row('Old')).toBe('zones/Demo_Old.jsonLook firstmay still be in your working copy: see the "Fix" line above');
    expect(row('Gone')).toBe('zones/Demo_Gone.jsonWould deletedeleted in B-0007');
  });
  it('a folder with only files to delete does not point at a list that is hidden', async () => {
    const { asked } = byHand(); await asked[0]!.answer(state({ latest: folder({ files: 0 }), blocked: true, checks: checks(true) }));
    expect(made()).toMatch(/^E-0001, made .*: no files to copy\./); expect(body()).not.toContain('listed below');
    expect(screen.getByRole('checkbox', { name: 'I had already deleted zones/Demo_Old.json on the server, while the server was stopped' })).toBeTruthy();
  });
});

describe('the real client tells the other windows', () => {
  const heard: { path: string }[] = [];
  const listen = () => { heard.length = 0; const c = new FakeChannel('studio-changes'); c.onmessage = (e) => heard.push(e.data as { path: string }); };
  const SAVES: [string, () => Promise<unknown>][] = [
    ['/api/batches', () => httpApi.applyBatch(['P-0001'])], ['/api/rollbacks', () => httpApi.rollback('studio/B-0001-before', 't')], ['/api/fixes', () => httpApi.fix('uid', 't')],
    ['/api/export', () => httpApi.makeExport('t', false, [])], ['/api/export/copied', () => httpApi.markCopied('E-0001')],
  ];
  it('after every request that changes the server files or what is marked as copied, and only when its answer is in', async () => {
    listen();
    for (const [path, send] of SAVES) {
      const answer = later<Response>(); vi.stubGlobal('fetch', () => answer.promise);
      const sent = send(); await settle(); expect(heard).toEqual([]);
      await answer.answer(new Response('{}', { status: 200 })); await sent; await settle();
      expect(heard.splice(0).map((h) => h.path)).toEqual([path]);
    }
    expect(FakeChannel.open).toHaveLength(1); // only the listener of this test: no channel is left open
  });
  it('also when it failed: a lost answer can still have saved, and a save that could not be put back says so with a refusal', async () => {
    listen();
    for (const [path, send] of SAVES) for (const answer of [
      async () => { throw new TypeError('Failed to fetch'); },
      async () => ({ ok: true, status: 200, text: async () => { throw new TypeError('network error'); } }),
      async () => new Response(JSON.stringify({ error: { code: 'restore-failed', message: 'stuck' } }), { status: 409 }),
      async () => new Response('gone', { status: 500 }),
    ]) {
      vi.stubGlobal('fetch', answer);
      await expect(send()).rejects.toThrow(); await settle();
      expect(heard.splice(0).map((h) => h.path)).toEqual([path]);
    }
  });
  it('not after a request that changes no server file', async () => {
    listen(); vi.stubGlobal('fetch', async () => new Response('{"proposals":[],"failures":[],"files":[],"traders":[],"zones":[]}', { status: 200 }));
    const quiet = Object.entries(httpApi).filter(([name]) => !['applyBatch', 'rollback', 'fix', 'makeExport', 'markCopied'].includes(name));
    expect(quiet.length).toBeGreaterThan(20);
    for (const [, fn] of quiet) await (fn as (...a: unknown[]) => Promise<unknown>)('x', {}, 'r');
    await settle(); expect(heard).toEqual([]);
  });
  it('the Export window\'s own "make" and "I\'ve copied them" cause no second check; two Export windows do not keep each other busy; a save from another screen of this same window is heard', async () => {
    const gets: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (url.startsWith('/api/export') && init.method === 'GET') gets.push(url);
      const s = url === '/api/export/copied' ? state({ files: [], since: { kind: 'copied', id: 'E-0001', at: '2020-03-04T10:00:00', after: null } }) : url === '/api/export' && init.method === 'POST' ? right() : url.startsWith('/api/export') ? state() : { proposals: [], spent: 0, cap: 20 };
      return new Response(JSON.stringify(s), { status: 200 });
    });
    window.location.hash = '#/export'; render(<App api={httpApi} />);
    await screen.findByTestId('would-delete'); yes(); fireEvent.click(await screen.findByRole('button', { name: 'Make the export folder' })); await screen.findByTestId('made'); await settle();
    expect(made()).toContain(IDENTICAL); expect(gets).toHaveLength(1);
    fireEvent.click(box()); fireEvent.click(btn("I've copied them")); await screen.findByTestId('copied-banner'); await settle(); expect(gets).toHaveLength(1);
    listen(); otherWindow('/api/export'); await waitFor(() => expect(gets).toHaveLength(2)); await settle(); expect(gets).toHaveLength(2);
    expect(heard.map((h) => h.path)).toEqual(['/api/export']); // the check it caused told nobody
    await act(async () => { await httpApi.applyBatch(['P-0001']); }); // he pressed Approve on Proposals and went to Export before the save was sent
    await waitFor(() => expect(gets).toHaveLength(3));
  });
});
