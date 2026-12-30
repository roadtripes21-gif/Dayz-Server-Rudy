// @vitest-environment jsdom
// X1 (mock-ups 12 and 13): Export and Validate. SYNTHETIC data in the shape of GET /api/export.
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, cleanup } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import type { ExportState, StudioApi } from '../src/api';
import { checkText, listTitle, notListed, whatChanged } from '../src/export/model';
import { fakeApi } from './fixtures';

afterEach(cleanup);
const IDS = ['outside', 'changed-readable', 'min-above-nominal', 'names', 'limits-untouched', 'duplicates', 'market-no-types', 'other-unreadable'];
const file = (name: string, o: Partial<ExportState['files'][number]> = {}) => ({ path: `server-copy/${name}`, name, change: 'replace' as const, batches: ['B-0007'], undone: [], items: 824, ...o });
const state = (o: Partial<ExportState> = {}): ExportState => ({
  since: { kind: 'first' }, blocked: false, token: 'tok', latest: null,
  files: [file('db/demo_types.xml'), file('zones/Demo_New.json', { change: 'new', batches: ['B-0005'] }), file('zones/Demo_Old.json', { change: 'delete', batches: ['B-0006'] })],
  checks: IDS.map((id) => ({ id, level: id === 'duplicates' ? 'look' : 'ok', items: id === 'duplicates' ? [{ path: 'server-copy/db/demo_types.xml', detail: 'Demo_Twin' }] : [] })), ...o,
});
const folder = (o = {}) => ({ id: 'E-0002', folder: 'X:\\Demo\\studio\\export\\E-0002', at: '2026-12-22T10:00:00Z', state: 'complete' as const, problems: [], current: true, files: 2, deletes: ['zones/Demo_Old.json'], ...o });
const show = (over: Partial<StudioApi>) => { window.location.hash = '#/export'; render(<App api={fakeApi(over)} />); };
const makeBtn = () => screen.getByRole('button', { name: 'Make the export folder' }) as HTMLButtonElement;
/** He says that he wants the file deleted: without that no folder is made and no step is shown (Codex, 30 Dec; export-assurances.test.tsx). */
const yes = async () => { const b = within(await screen.findByTestId('would-delete')).getByRole('checkbox') as HTMLInputElement; expect(b.checked).toBe(false); fireEvent.click(b); };
const doneBox = () => within(screen.getByTestId(/^mark-/)).getByRole('checkbox');
const doneBtn = () => screen.getByRole('button', { name: "I've copied them" }) as HTMLButtonElement;

describe('Export and Validate: the list', () => {
  it('opens from the sidebar, shows every check and every changed file with what to do on the server', async () => {
    show({ getExport: async () => state() });
    await screen.findByText("3 files changed since Studio's first change");
    expect(screen.getByRole('link', { name: 'Export and Validate' }).getAttribute('href')).toBe('#/export');
    expect(screen.getAllByTestId(/^check-/)).toHaveLength(8);
    expect(screen.getByText('0 to fix, 1 to look at')).toBeTruthy();
    expect(screen.getAllByRole('row').slice(1).map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent))).toEqual([
      ['db/demo_types.xml', 'Replace', '824 items (B-0007)'], ['zones/Demo_New.json', 'New file', 'made in B-0005'], ['zones/Demo_Old.json', 'Would delete', 'deleted in B-0006'],
    ]);
    const dup = within(screen.getByTestId('check-duplicates'));
    expect(dup.queryByText(/Demo_Twin/)).toBeNull();
    fireEvent.click(dup.getByRole('button', { name: 'Show' }));
    expect(dup.getByText(/Demo_Twin/)).toBeTruthy();
  });
  it('Codex X-8: a changed file with a fault is said on the changed-files line, and the folder can still be made', async () => {
    const checks = state().checks.map((c) => (c.id === 'changed-readable' ? { ...c, level: 'look' as const, items: [{ path: 'server-copy/a.xml', detail: 'x' }] } : c));
    show({ getExport: async () => state({ checks }) });
    const line = await screen.findByTestId('check-changed-readable');
    expect(line.textContent).toMatch(/1 changed file has a fault/);
    expect(line.textContent).not.toMatch(/cleanly/); expect(makeBtn().disabled).toBe(true); await yes();
    expect(makeBtn().disabled).toBe(false);
  });
  it('a check to fix stops the folder and shows its files straight away', async () => {
    const checks = state().checks.map((c) => (c.id === 'outside' ? { ...c, level: 'fix' as const, items: [{ path: 'server-copy/a.xml', detail: 'x' }] } : c));
    show({ getExport: async () => state({ blocked: true, checks }) });
    await screen.findByText('1 to fix, 1 to look at');
    expect(screen.getByText('server-copy/a.xml')).toBeTruthy();
    expect(makeBtn().disabled).toBe(true);
  });
  it('files that Git keeps with other bytes stop the folder and are named (Codex X-1 of 23 Dec)', async () => {
    const checks = [...state().checks, { id: 'other-bytes' as const, level: 'fix' as const, items: [{ path: 'server-copy/a.xml', detail: 'Git keeps other line endings.' }] }];
    show({ getExport: async () => state({ blocked: true, checks }) });
    const line = await screen.findByTestId('check-other-bytes');
    expect(line.textContent).toMatch(/1 changed file is not the same in Git\..*its copy would not be identical to your working copy/);
    expect(screen.getByText('server-copy/a.xml')).toBeTruthy(); expect(makeBtn().disabled).toBe(true);
  });
  it('a file that only could not be read just now is not called different', async () => {
    const checks = [...state().checks, { id: 'other-bytes' as const, level: 'fix' as const, items: [{ path: 'server-copy/a.xml', detail: 'Not compared: Studio could not read this file just now (EBUSY).' }] }];
    show({ getExport: async () => state({ blocked: true, checks }) });
    expect((await screen.findByTestId('check-other-bytes')).textContent).toMatch(/1 changed file could not be compared with Git\. Another program may have it open/);
  });
  it('a check that turns to "Fix" on a later check opens its list by itself', async () => {
    let n = 0; const bad = state().checks.map((c) => (c.id === 'outside' ? { ...c, level: 'fix' as const, items: [{ path: 'server-copy/a.xml', detail: 'x' }] } : c));
    show({ getExport: async () => (n++ ? state({ blocked: true, checks: bad }) : state()) });
    fireEvent.click(await screen.findByRole('button', { name: 'Check again' }));
    expect(await screen.findByText('server-copy/a.xml')).toBeTruthy();
  });
  it('nothing to copy: no folder is offered; when the list cannot be made it says why, never "nothing to copy"', async () => {
    show({ getExport: async () => state({ files: [], since: { kind: 'none' } }) });
    await screen.findByText('Nothing to copy');
    expect(screen.queryByRole('button', { name: /folder/ })).toBeNull();
    cleanup();
    show({ getExport: async () => { throw new Error('History cannot be read.'); } });
    expect((await screen.findByRole('alert')).textContent).toBe('History cannot be read.');
    expect(screen.queryByText('Nothing to copy')).toBeNull();
    expect(screen.getByRole('button', { name: 'Check again' })).toBeTruthy();
  });
  it('can list everything since the start again, and makes the folder from that list', async () => {
    const asked: unknown[] = [];
    show({ getExport: async (all) => { asked.push(all); return state(all ? {} : { files: [], since: { kind: 'copied', id: 'E-0001', at: '2020-03-04T10:00:00', after: 'B-0004' } }); },
      makeExport: async (t, all) => { asked.push([t, all]); return state({ latest: folder() }); } });
    expect(await screen.findByText('last copied 4 Mar 2020 10:00 (after B-0004)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'List everything since the start' }));
    await screen.findByText('3 files: everything since the start');
    await waitFor(() => expect(screen.getByRole('button', { name: 'List only what changed since you last copied' })).toBeTruthy());
    await yes(); fireEvent.click(makeBtn());
    await screen.findByTestId('made');
    expect(asked).toEqual([false, true, ['tok', true]]);
  });
});

describe('Export and Validate: the folder and the copy', () => {
  it('the heading does not call a mod\'s loot file changed, and an empty list does not say that nothing changed while a file was changed outside Studio', async () => {
    const sent = file('a', { items: null }), out = [{ id: 'outside' as const, level: 'fix' as const, items: [{ path: 'server-copy/db/x.xml', detail: 'x' }] }];
    expect(listTitle([file('b')], 'copied', false)).toBe('1 file changed since you last copied'); expect(listTitle([file('b'), sent, file('c', { change: 'delete', items: null })], 'copied', false)).toBe('2 files to copy, 1 would be deleted'); expect([listTitle([file('b'), sent, file('c', { change: 'delete', items: null })], 'copied', false, undefined, false, true), listTitle([file('c', { change: 'delete', items: null })], 'copied', false, undefined, false, true)]).toEqual(['2 files to copy, 1 to delete', '1 file to delete']); expect(listTitle([file('b', { batches: null, undone: null, items: null })], 'copied', false)).toBe('1 file changed since you last copied');
    expect(notListed([])).toBe(false); expect(listTitle([], 'copied', false, undefined, true)).toBe('Nothing to copy yet'); for (const all of [false, true]) expect(listTitle([file('b')], 'copied', all, undefined, true)).toBe('1 file on the list');
    show({ getExport: async () => state({ files: [], since: { kind: 'none' }, blocked: true, checks: out }) }); expect((await screen.findByTestId('no-files')).textContent).toBe('A file in the "Fix" line above was changed outside Studio, so it is not on this list yet. See that line first.'); expect(screen.getByText('Nothing to copy yet')).toBeTruthy(); expect(document.body.textContent).not.toMatch(/nothing changed yet|No server file/);
  });
  it('three lines look at the files on the list only: while a file was changed outside Studio they say so', () => {
    const ok = (id: 'changed-readable' | 'min-above-nominal' | 'names', n: number, more?: boolean) => checkText({ id, level: 'ok', items: [] }, n, more).join(' '), look = (id: 'min-above-nominal' | 'names') => checkText({ id, level: 'look', items: [{ path: 'a', detail: 'b' }] }, 2, true).join(' ');
    expect([ok('changed-readable', 0), ok('changed-readable', 0, true), ok('changed-readable', 2, true)]).toEqual(['Changed files can be read. There are none to copy.', 'Files on the list can be read. There are none to copy yet.', 'Files on the list can be read. All 2 open cleanly.']);
    expect([ok('min-above-nominal', 2), ok('min-above-nominal', 2, true), ok('names', 2, true)]).toEqual(['Nominal and min. No min above its nominal in the changed files.', 'Nominal and min. No min above its nominal in the files on the list.', 'Names in the files on the list. Every category, usage and tier is one the server defines.']);
    expect([look('min-above-nominal'), look('names')]).toEqual([expect.stringContaining('in the files on the list:'), expect.stringContaining('in the files on the list:')]);
  });
  it('says where the files in mod_loot go, whoever made them, and leaves the step as it was for every other list', async () => {
    const at = 'mpmissions/demo.island/mod_loot', old = 'Copy each file to the same place you took it from.'; const more = (...places: string[]) => `${old} Only the files in a folder mod_loot are different: they go into ${places.join(' and ')}, as the list above shows. Make any folder your server does not have.`;
    const loot = file(`${at}/Demo_Gear/g_types.xml`, { source: 'server-copy/mods/Demo Gear/g_types.xml', items: null }), unread = file('mods/Demo Cars/types.xml'), own = file(`${at}/Added_by_Studio/added_types.xml`, { items: 1 }), second = file('mpmissions/two.map/Mod_Loot/Demo_Gear/g_types.xml', { change: 'new' });
    const step = async (...files: ExportState['files']) => { cleanup(); show({ getExport: async () => state({ files, latest: folder({ deletes: [] }) }) }); await screen.findByTestId('made'); if (files.some((f) => f.change === 'delete')) await yes(); return screen.getAllByRole('listitem').map((l) => l.textContent).slice(-2)[0]; };
    expect(await step(unread, loot)).toBe(more(at)); expect(await step(own)).toBe(more(at)); expect(await step(loot, own, second)).toBe(more(at, 'mpmissions/two.map/Mod_Loot'));
    expect(await step(unread)).toBe(old); expect(await step(file('mods/Odd/mod_loot/types.xml'), { ...loot, change: 'delete' })).toBe(old);
  });
  it('makes the folder, then always shows the stop-the-server reminder and the steps: delete first, then copy (on Windows a new name that differs only in capitals is the same file)', async () => {
    show({ getExport: async () => state(), makeExport: async () => state({ latest: folder() }) });
    await yes(); fireEvent.click(await screen.findByRole('button', { name: 'Make the export folder' }));
    expect((await screen.findByTestId('made')).textContent).toBe('Made and checked: 2 files, each identical to your working copy.X:\\Demo\\studio\\export\\E-0002');
    expect(screen.getByText('Stop the server first.')).toBeTruthy();
    expect(screen.getAllByRole('listitem').map((l) => l.textContent).slice(-4)).toEqual(['Stop the server.', 'Delete on the server: zones/Demo_Old.json', 'Copy each file to the same place you took it from.', 'Start the server.']);
    expect(screen.queryAllByTestId(/^check-/)).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Show checks' }));
    expect(screen.getAllByTestId(/^check-/)).toHaveLength(8);
  });
  it('"I\'ve copied them" needs the tick, and then the next list starts from there', async () => {
    const marked: string[] = [];
    show({ getExport: async () => state({ latest: folder() }), markCopied: async (id) => { marked.push(id); return state({ files: [], since: { kind: 'copied', id, at: new Date().toISOString(), after: 'B-0007' } }); } });
    await screen.findByTestId('made');
    expect(doneBtn().disabled).toBe(true);
    fireEvent.click(doneBtn());
    fireEvent.click(doneBox());
    fireEvent.click(doneBtn());
    expect((await screen.findByTestId('copied-banner')).textContent).toContain('E-0002 is marked as copied.');
    expect(marked).toEqual(['E-0002']);
    expect(screen.getByText('Nothing to copy')).toBeTruthy();
    expect(screen.queryByTestId('made')).toBeNull();
  });
  it('a folder older than the list says so and offers a new one; the tick does not carry over to it', async () => {
    show({ getExport: async () => state({ latest: folder({ current: false }) }), makeExport: async () => state({ latest: folder({ id: 'E-0003' }) }) });
    await screen.findByTestId('not-current');
    fireEvent.click(doneBox()); await yes();
    expect(doneBtn().disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Make a new folder' }));
    fireEvent.click(screen.getByRole('button', { name: 'No, or only part of it' }));
    await waitFor(() => expect(screen.queryByTestId('not-current')).toBeNull());
    expect(doneBtn().disabled).toBe(true);
  });
  it('asks "Did you copy it?" before it makes another folder; "No, or only part of it" makes it, and says so to the service (Codex X-7)', async () => {
    for (const latest of [folder({ current: false }), folder({ state: 'gone', current: false }), folder({ state: 'changed', problems: ['x is missing'] })]) {
      const asked: unknown[] = [];
      show({ getExport: async () => state({ latest }), makeExport: async (...a) => { asked.push(a); return state({ latest: folder({ id: 'E-0003' }) }); }, markCopied: async () => { throw new Error('not asked for'); } });
      await yes(); fireEvent.click(await screen.findByRole('button', { name: /^Make (a new|the export) folder$/ }));
      const q = within(screen.getByRole('group', { name: 'Did you copy E-0002 to your server?' }));
      expect(q.getByText(/2 files to copy and 1 to delete/)).toBeTruthy();
      expect(q.getByText(/Choose Yes only if you did all of it while the server was stopped, with the files exactly as Studio made them\. If you are not sure, or you changed a file in that folder, choose No/)).toBeTruthy();
      expect(asked).toEqual([]);
      fireEvent.click(q.getByRole('button', { name: 'Go back' }));
      expect(screen.queryByRole('group', { name: /^Did you copy/ })).toBeNull();
      expect(asked).toEqual([]);
      fireEvent.click(screen.getByRole('button', { name: /^Make (a new|the export) folder$/ }));
      fireEvent.click(screen.getByRole('button', { name: 'No, or only part of it' }));
      await waitFor(() => expect(asked).toEqual([['tok', false, ['zones/Demo_Old.json'], 'E-0002']]));
      await waitFor(() => expect(screen.queryByRole('group', { name: /^Did you copy/ })).toBeNull());
      cleanup();
    }
  });
  it('the answer "Yes, all of it" marks that folder as copied and makes nothing: the list is then what is still to copy (Codex X-7)', async () => {
    const marked: string[] = [];
    show({ getExport: async () => state({ latest: folder({ current: false }) }), makeExport: async () => { throw new Error('not asked for'); },
      markCopied: async (id) => { marked.push(id); return state({ files: [file('db/later.xml')], since: { kind: 'copied', id, at: '2020-03-04T10:00:00', after: 'B-0007' } }); } });
    await yes(); fireEvent.click(await screen.findByRole('button', { name: 'Make a new folder' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, all of it' }));
    expect((await screen.findByTestId('copied-banner')).textContent).toContain('E-0002 is marked as copied.');
    expect(marked).toEqual(['E-0002']);
    expect(screen.getByText('1 file changed since you last copied')).toBeTruthy();
    expect(screen.queryByRole('group', { name: /^Did you copy/ })).toBeNull();
    expect(makeBtn().disabled).toBe(false);
  });
  it('a folder that is gone, was changed or cannot be looked at is never offered for copying, and says why (R-1)', async () => {
    for (const [o, words] of [
      [{ state: 'gone' }, /E-0002, is no longer on the disk/],
      [{ state: 'changed', problems: ['db/demo_types.xml is missing'] }, /E-0002, no longer holds what Studio put in it: db\/demo_types.xml is missing/],
      [{ state: 'unknown', problems: ['EBUSY'] }, /could not look in the last folder, E-0002 \(EBUSY\)/],
    ] as const) {
      show({ getExport: async () => state({ latest: folder(o) }) });
      expect(await screen.findByText(words)).toBeTruthy();
      expect(screen.queryByTestId('made')).toBeNull();
      expect(screen.queryByText('Copy each file to the same place you took it from.')).toBeNull();
      await yes(); expect(makeBtn().disabled).toBe(false);
      cleanup();
    }
  });
  it('files already moved out of a folder can still be marked as copied, for exactly what THAT folder held; never by way of a new folder with later changes in it (R-8, R-9)', async () => {
    for (const s of ['gone', 'changed', 'unknown'] as const) for (const list of [state().files, []]) {
      const marked: string[] = [];
      show({ getExport: async () => state({ files: list, latest: folder({ state: s, current: false, problems: ['db/demo_types.xml is missing'] }) }), markCopied: async (id) => { marked.push(id); return state(); } });
      const box = await screen.findByRole('checkbox', { name: 'I had already copied everything E-0002 held (2 files, as Studio made them) and deleted zones/Demo_Old.json on the server, while the server was stopped' });
      expect(document.body.textContent).not.toMatch(/make (it again|a new one) and then press/);
      expect(doneBtn().disabled).toBe(true);
      fireEvent.click(box); fireEvent.click(doneBtn());
      await screen.findByTestId('copied-banner');
      expect(marked).toEqual(['E-0002']);
      cleanup();
    }
  });
  it('when a later check fails, what an earlier check said is not left on the screen (R-10)', async () => {
    let n = 0;
    show({ getExport: async () => { if (n++) throw new Error('Git gave no answer.'); return state({ latest: folder() }); } });
    await screen.findByTestId('made');
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Git gave no answer.');
    expect(screen.queryByTestId('made')).toBeNull();
    expect(screen.getByRole('button', { name: 'Check again' })).toBeTruthy();
  });
  it('"identical to your working copy" is said only while it is true: not after a later save, nor when files were changed outside Studio (R-1)', async () => {
    const bad = state().checks.map((c) => (c.id === 'outside' ? { ...c, level: 'fix' as const, items: [{ path: 'server-copy/a.xml', detail: 'x' }] } : c));
    for (const s of [state({ latest: folder({ current: false }) }), state({ latest: folder(), blocked: true, checks: bad })]) {
      show({ getExport: async () => s });
      expect((await screen.findByTestId('made')).textContent).toMatch(/^E-0002, made .*: 2 files, as Studio made them\./);
      expect(screen.getByTestId('not-current')).toBeTruthy();
      expect(document.body.textContent).not.toContain('identical');
      cleanup();
    }
  });
  it('says where the list starts, and that changes saved by hand before that are not on it (R-5)', async () => {
    show({ getExport: async () => state({ since: { kind: 'start' } }) });
    expect(await screen.findByText('3 files changed since Studio was set up')).toBeTruthy();
    expect(screen.queryByText(/saved in Git by hand/)).toBeNull();
    cleanup();
    for (const s of [state(), state({ since: { kind: 'none' }, files: [] })]) {
      show({ getExport: async () => s });
      expect(await screen.findByText(/Changes you saved in Git by hand before Studio's first change are not on this list/)).toBeTruthy();
      cleanup();
    }
  });
  it('when the folder cannot be made the reason stays on the screen with the new list', async () => {
    let n = 0;
    show({ getExport: async () => (n++ ? state({ files: [file('only.json')] }) : state()), makeExport: async () => { throw new Error('The files changed after this list was made.'); } });
    await yes(); fireEvent.click(await screen.findByRole('button', { name: 'Make the export folder' }));
    expect((await screen.findByRole('alert')).textContent).toBe('The files changed after this list was made.');
    expect(await screen.findByText("1 file changed since Studio's first change")).toBeTruthy();
    expect(screen.queryByTestId('made')).toBeNull();
  });
});

describe('the words', () => {
  it('every check has its own words for OK and for not OK', () => {
    for (const id of IDS) {
      const ok = checkText({ id, level: 'ok', items: [] }, 2).join(' '); const no = checkText({ id, level: 'look', items: [{ path: 'a', detail: 'b' }] }, 2).join(' ');
      expect(ok).not.toBe(no); expect(ok.startsWith(id)).toBe(false);
    }
  });
  it('files changed outside Studio: beside "delete it" it says not to delete the only copy, nor to take an older one from the server (D-053)', () => {
    for (const n of [1, 2]) expect(checkText({ id: 'outside', level: 'fix', items: ['a.xml', 'b.xml'].slice(0, n).map((path) => ({ path, detail: 'Changed outside Studio and not saved in History.' })) }, 2).join(' ')).toMatch(/changed outside Studio\. Studio cannot tell whether that was on purpose, such as a mod update, or by accident\. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History\. Ask Claude, or someone who can help with your saved files\. Tell them what you did\. When they have finished, press "Check again"\.$/);
  });
  it('a changed file Studio does not check, or cannot read, is never covered by an "every one" sentence (S6-2)', () => {
    const item = (path: string) => ({ path, detail: 'x' });
    const say = (names: string[], unchecked?: number) => checkText({ id: 'changed-readable', level: 'look', items: names.map(item), unchecked }, 5).join(' ');
    expect(say(['init.c'], 1)).toBe('1 changed file was not checked. Studio does not check this kind of file. This does not stop you.');
    expect(say(['a.c', 'b.cfg'], 2)).toBe('2 changed files were not checked. Studio does not check these kinds of file. This does not stop you.');
    expect(say(['a.xml', 'b.c'], 1)).toBe('1 changed file has a fault. This does not stop you, but the server may refuse a file with a fault. Before you copy it, show it to Claude, or someone who can help with your saved files. 1 more was not checked: Studio does not check that kind of file.');
    expect(say(['a.xml'])).toBe('1 changed file has a fault. This does not stop you, but the server may refuse a file with a fault. Before you copy it, show it to Claude, or someone who can help with your saved files.');
    expect(checkText({ id: 'other-unreadable', level: 'ok', items: [] }, 2).join(' ')).toBe('Other files. No fault found in the kinds of file Studio checks.');
  });
  it('says where a change came from, also when it is not Studio or not known', () => {
    expect(whatChanged(file('a', { items: 1 }))).toBe('1 item (B-0007)');
    expect(whatChanged(file('a', { items: null }))).toBe('the whole file (B-0007)'); expect(whatChanged(file('a', { change: 'new', items: null }))).toBe('the whole file (B-0007)'); expect(whatChanged(file('a', { change: 'delete', items: null }))).toBe('its line was taken out (B-0007)'); // a mod's loot file that a line sent along: Studio neither made nor deleted it
    expect(whatChanged(file('a', { change: 'new' }))).toBe('made in B-0007'); expect(whatChanged(file('a', { change: 'delete' }))).toBe('deleted in B-0007'); // one of Studio's own
    expect(whatChanged(file('a', { batches: ['B-0001', 'B-0002', 'B-0003', 'B-0004'] }))).toBe('824 items (B-0001 to B-0004, 4 changes)');
    expect(whatChanged(file('a', { batches: [], undone: ['B-0002'] }))).toBe('put back by a restore (B-0002 undone)');
    expect(whatChanged(file('a', { batches: [] }))).toBe('not changed by Studio (saved in Git by hand)');
    expect(whatChanged(file('a', { batches: null, undone: null, items: null }))).toBe('Studio cannot tell which change this came from');
    const back = file('b', { batches: [], undone: ['B-0001'], items: 0 });
    expect([listTitle([file('a')], 'copied', false), listTitle([back], 'copied', false), listTitle([file('a'), back], 'first', false), listTitle([back], 'start', true), listTitle([], 'copied', true)])
      .toEqual(['1 file changed since you last copied', '1 file to copy', '2 files to copy', '1 file: everything since the start', 'Nothing to copy']);
    const unsure = file('c', { batches: [], undone: [], items: 0, again: 'unsure' });
    expect(listTitle([file('a'), unsure], 'copied', false)).toBe('2 files to copy');
    expect(whatChanged(unsure)).toBe('no change Studio knows of: listed because you have not said that all of its export folder was copied');
    expect(whatChanged(file('a', { batches: [], undone: [], items: 0, again: 'same' }))).toBe('no change now: listed because an earlier export folder held it');
  });
});
