// @vitest-environment jsdom
// F-350 (Codex X-5 of 26 Dec 2026, the third time that one sentence on Export kept saying what an older answer had said): this file does not look for the sentences somebody thought of. It
// reads EVERY line of the screen while a request runs, in every kind of request, and each line has to be on the short list of what may stay. A new sentence that calls something right is not on
// it, so it fails here until it asks how old the answer is. SYNTHETIC data. The channel between the windows is a small fake, as in export-out-of-date.test.tsx.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import type { ExportState } from '../src/api';
import { checkSaid, checkText, listTitle, MAP_HELP, MORE_MAY, notListed, wantDeleted } from '../src/export/model';
import { fakeApi } from './fixtures';

class Channel { static open: Channel[] = []; onmessage: ((e: { data: unknown }) => void) | null = null; constructor() { Channel.open.push(this); } postMessage() {} close() { Channel.open = Channel.open.filter((c) => c !== this); } }
beforeEach(() => { Channel.open = []; vi.stubGlobal('BroadcastChannel', Channel); vi.useFakeTimers({ now: new Date(2026, 11, 26, 14, 3), toFake: ['Date'] }); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

type File = ExportState['files'][number]; type Check = ExportState['checks'][number];
const file = (name: string, o: Partial<File> = {}): File => ({ path: `server-copy/${name}`, name, change: 'replace', batches: ['B-0007'], undone: [], items: 3, ...o });
const LIST = [file('db/demo_types.xml'), file('zones/Demo_New.json', { change: 'new' }), file('zones/Demo_Old.json', { change: 'delete' }), file('db/same.xml', { again: 'same', batches: [], items: 0 }), file('db/unsure.xml', { again: 'unsure', batches: [], items: 0 })];
const IDS = ['outside', 'changed-readable', 'min-above-nominal', 'names', 'limits-untouched', 'duplicates', 'market-no-types', 'other-unreadable'];
const checks = (o: Record<string, Check['level']> = {}): Check[] => [...IDS, ...Object.keys(o).filter((k) => !IDS.includes(k))].map((id) => ({ id, level: o[id] ?? 'ok', items: o[id] ? [{ path: 'server-copy/zones/x.json', detail: 'a detail' }] : [] }));
const state = (o: Partial<ExportState> = {}): ExportState => ({ since: { kind: 'first' }, blocked: false, token: 'tok', latest: null, files: LIST, checks: checks(), ...o });
const folder = (o: Partial<NonNullable<ExportState['latest']>> = {}) => ({ id: 'E-0001', folder: 'X:\\Demo\\studio\\export\\E-0001', at: '2020-03-04T10:00:00', state: 'complete' as const, problems: [], current: true, files: 3, deletes: ['zones/Demo_Old.json'], ...o });
const COPIED = { kind: 'copied' as const, id: 'E-0000', at: '2020-03-04T10:00:00', after: 'B-0007' };
const LOOT = 'mpmissions/demo.island/mod_loot'; const loot = [file('mpmissions/demo.island/cfgeconomycore.xml'), file(`${LOOT}/Demo_Gear/types.xml`, { source: 'server-copy/mods/Demo Gear/types.xml', items: null }), file(`${LOOT}/Demo_Cars/types.xml`, { source: 'server-copy/mods/Demo Cars/types.xml', items: null, change: 'new' }), file(`${LOOT}/Demo_Old/types.xml`, { items: null, change: 'delete' })];
const IGNORED = 'Git was told to ignore this file, so Studio cannot compare it, save it or copy it.';
/** While the map is not right: one line, no list (service/src/api/one-map.ts). */
const mapLine = (): Check => ({ id: 'one-map', level: 'fix', items: [{ path: 'server-copy/zones/x.json', detail: 'a detail' }], waiting: [{ id: 'loot-lines', level: 'fix', items: [{ path: 'server-copy/other.xml', detail: 'Take the line out.' }] }] });
const STATES: Record<string, ExportState> = {
  "a folder with the mods' loot files": state({ files: loot, latest: folder({ files: 3, deletes: [`${LOOT}/Demo_Old/types.xml`] }) }), 'a line without its loot file': state({ files: loot, blocked: true, latest: folder({ current: false }), checks: checks({ 'loot-lines': 'fix' }) }),
  'everything copied, and a loot file of which it is not certain that it belongs at its place': state({ files: [], since: COPIED, blocked: true, checks: checks({ 'loot-lines': 'fix' }) }), 'nothing changed yet, and a file that Git was told to ignore': state({ files: [], since: { kind: 'none' }, blocked: true, checks: checks({ outside: 'fix' }).map((c) => (c.id === 'outside' ? { ...c, items: [{ path: 'server-copy/zones/x.json', detail: IGNORED }] } : c)) }),
  'a list that the last check does not trust': state({ blocked: true, latest: folder({ current: false }), checks: checks({ 'last-check': 'fix' }) }),
  'more than one map': state({ files: [], since: COPIED, blocked: true, latest: folder({ current: false }), checks: [mapLine()] }), 'more than one map, and nothing exported yet': state({ files: [], since: { kind: 'none' }, blocked: true, checks: [mapLine()] }),
  'a map without one of its files': state({ files: loot, blocked: true, latest: folder({ current: false }), checks: checks({ 'map-files': 'fix', names: 'look' }) }),
  'files of the running server in Git': state({ checks: checks({ 'server-own': 'look', 'server-like': 'look' }) }), 'everything copied, and files of the running server in Git': state({ files: [], since: COPIED, checks: checks({ 'server-own': 'look' }) }),
  'everything copied': state({ files: [], since: COPIED }), 'nothing changed yet': state({ files: [], since: { kind: 'none' } }), 'nothing changed since the start': state({ files: [], since: { kind: 'start' } }),
  'everything copied, and a file changed outside Studio': state({ files: [], since: COPIED, blocked: true, checks: checks({ outside: 'fix', 'limits-untouched': 'look' }) }), 'nothing changed yet, but for a file outside Studio': state({ files: [], since: { kind: 'none' }, blocked: true, checks: checks({ outside: 'fix' }) }),
  'a list and no folder': state(), 'a list since he last copied': state({ since: COPIED, files: LIST.slice(0, 2) }), 'one file, put back by a restore': state({ since: COPIED, files: [file('zones/Demo_Old.json', { change: 'delete', batches: [], undone: ['B-0008'] })] }),
  'a folder that is right': state({ latest: folder() }), 'a folder with only a deletion': state({ latest: folder({ files: 0 }) }), 'a folder of one file': state({ latest: folder({ files: 1, deletes: [] }) }), 'an older folder': state({ latest: folder({ current: false }) }),
  'a folder that is gone': state({ latest: folder({ state: 'gone', current: false }) }), 'everything copied, and a folder that was changed': state({ files: [], since: COPIED, latest: folder({ state: 'changed', current: false, problems: ['a.xml is missing'] }) }),
  'something to put right': state({ blocked: true, latest: folder({ current: false }), checks: checks({ outside: 'fix', 'not-gone': 'fix', 'other-bytes': 'fix' }) }), 'things to look at': state({ checks: checks({ names: 'look', 'market-no-types': 'look', 'changed-readable': 'look' }) }),
};

/** The words of every element of the screen itself, without what is inside its own elements. */
const lines = (): string[] => [...document.querySelectorAll('.pmain.exp *')].map((e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim()).filter(Boolean);
const said = (list: string[], what: RegExp) => list.filter((l) => what.test(l));
/** What may be on the screen while a request runs: names, what he can press, what he already did, what is wrong, and that Studio is looking. Nothing here says that something is right or how many files there are. */
const MAY_STAY: (string | RegExp)[] = [
  /^Checks your working copy, then puts /, /^[123]$/, 'Check', 'File', 'On the server', 'What changed', 'Make the folder to copy', 'The export folder',
  'Checking…', 'Checking which files changed…', 'Checking again whether a server file has changed…', 'Checking again whether this folder is still right…', 'Writing down that E-0001 was copied…', 'Making the folder…',
  'Files and History.', 'Changed files.', 'Nominal and min.', 'Names in the changed files.', 'Files on the list.', 'Nominal and min in the files on the list.', 'Names in the files on the list.', 'Tier and category list.', 'Item names.', 'Market items.', 'Other files.',
  'Check again', 'Show checks', 'Hide checks', 'Show', 'Hide', 'Make a new folder', 'Make the export folder', "I've copied them", 'List everything since the start', 'List only what changed since you last copied', 'Yes, all of it', 'No, or only part of it', 'Go back',
  /^(db|zones)\/\w+\.(xml|json)$/, /^mpmissions\/demo\.island\/[\w/]+\.xml$/, /^the whole file \(B-\d+\)$/, /^its line was taken out \(B-\d+\)$/, /^\d+ items? \(B-\d+\)$/, /^(made|deleted) in B-\d+$/, /^listed because /, /^put back by a restore \(/, 'Look first', /see the "Fix" line above$/,
  /^last copied .*\(after B-0007\)$/, /^Changes you saved in Git by hand before /, 'First the "Fix" lines above: they say what to do.', /^The last folder, E-0001, (is no longer on the disk|no longer holds what Studio put in it)/, /^If (you have not copied its files|you had already copied)/,
  /^(I had already |The server was stopped, and I )/, /^Did you copy E-0001 to your server\?$/, /^It was made .* Choose Yes only if /, 'Fix', 'Look', ': a detail', `: ${IGNORED}`, 'server-copy/zones/x.json', 'and more',
  MORE_MAY, 'What to do', ...MAP_HELP, 'These files would be deleted from your server.', /^If even one of these files should stay, leave the box empty\. Do not copy or delete anything\./, wantDeleted(2, false),
];
/** `counted`: he is in another program. While a request runs, a line about something wrong stays as well, but not how many (F-482). */
const mayStay = (l: string, s: ExportState, counted = false) => MAY_STAY.some((m) => (typeof m === 'string' ? m === l : m.test(l))) || s.checks.filter((c) => c.level !== 'ok').some((c) => (counted ? checkText(c, 3, notListed(s.checks)) : checkSaid(c, 3, 'checking', new Date(), notListed(s.checks))).some((t) => t.trim() === l));

function open(first: ExportState) {
  const asked: { answer: (s: ExportState) => Promise<void> }[] = []; const ask = () => new Promise<ExportState>((ok) => { asked.push({ answer: (s) => act(async () => { ok(s); }) }); });
  window.location.hash = '#/export'; render(<App api={fakeApi({ getExport: ask, makeExport: ask, markCopied: ask })} />); return { asked, first: () => asked[0]!.answer(first) };
}
const press = async (name: string) => { const b = screen.queryByRole('button', { name }) as HTMLButtonElement | null; if (!b || b.disabled) return false; await act(async () => { fireEvent.click(b); }); return true; };
/** He says that he wants the files deleted, where the screen asks him that (Codex, 30 Dec). False: it does not. */
const agree = (): boolean => { const box = document.querySelector<HTMLInputElement>('[data-testid="would-delete"] input'); if (!box) return false; expect(box.checked).toBe(false); fireEvent.click(box); return true; };
/** Everything that makes this screen ask Studio something. False: it cannot be done on this screen. */
const ASKS: Record<string, () => Promise<boolean>> = {
  'another window saved': async () => { act(() => { for (const c of Channel.open) c.onmessage?.({ data: { path: '/api/batches', from: 'another window' } }); }); return true; },
  'he comes back to the window': async () => { act(() => { window.dispatchEvent(new Event('blur')); }); act(() => { window.dispatchEvent(new Event('focus')); }); return true; },
  'he presses Check again': () => press('Check again'),
  'he asks for the other list': () => press('List everything since the start'),
  'he makes a folder': async () => { if (!(await press('Make the export folder')) && !(await press('Make a new folder'))) return false; if (screen.queryByTestId('did-you-copy')) await press('No, or only part of it'); return true; }, // asked first about a folder that waits
  'he says that he copied it': async () => { const t = document.querySelector('[data-testid="mark-E-0001"] input'); if (!t) return false; fireEvent.click(t); return press("I've copied them"); },
};

describe('while Studio looks again, nothing of the older answer is called right', () => {
  const did = new Set<string>();
  it.each(Object.keys(STATES))('%s', async (name) => {
    const s = STATES[name]!;
    for (const [why, ask] of Object.entries(ASKS)) for (const yes of [false, true]) for (const shown of [false, true]) {
      const { asked, first } = open(s); await first(); if (yes && !agree()) { cleanup(); continue; } if (shown && !(await press('Show checks'))) { cleanup(); continue; }
      const now = lines(); if (!(await ask())) { cleanup(); continue; }
      did.add(why); expect(asked.length, `${why}: Studio is asked`).toBe(2);
      expect(lines().filter((l) => !mayStay(l, s)), `${name}; ${why}: these lines are from the older answer`).toEqual([]);
      // answered: the same words as before are back
      await asked[1]!.answer(s); const after = lines().filter((l) => !/is marked as copied/.test(l)); if (!/makes|other list/.test(why)) expect(after, `${name}; ${why}`).toEqual(now); cleanup();
    }
  });
  it('each way to ask was really tried', () => { expect([...did].sort()).toEqual(Object.keys(ASKS).sort()); });
  it('the list of what may stay does not let a sentence through that calls something right', async () => {
    const right: string[] = []; for (const s of Object.values(STATES)) { const { first } = open(s); await first(); right.push(...lines().filter((l) => !mayStay(l, s))); if (agree()) right.push(...lines().filter((l) => !mayStay(l, s))); cleanup(); }
    for (const l of ['No server file has changed since you last copied.', 'No server file has changed. Approved changes show here.', 'Nothing to copy', 'nothing changed yet', '0 to fix, 0 to look at', 'OK', 'Files match History.', 'Nothing was changed outside Studio.', 'Changed files can be read.', 'Copy them across', 'Delete on the server', 'Replace', 'New file', 'Delete',
      'Made and checked: 3 files, each identical to your working copy.', 'Nothing to copy this time, only files to delete (listed below).', 'Stop the server first.', 'Start the server.', 'no change now: listed because an earlier export folder held it', '2 files changed since you last copied', '1 file would be deleted', 'Would delete', 'I want the file shown above deleted from my server.']) expect(right).toContain(l);
  });
});

/** While he is in another program he is copying: the steps and what to do with each file stay, under a heading that says when it was true. "OK" stands beside a line with that time. */
const COPYING: (string | RegExp)[] = [
  'OK', 'Replace', 'New file', 'Delete', 'Would delete', 'This file would be deleted from your server.', 'I want the file shown above deleted from my server.', 'Copy them across', 'Delete on the server', 'Stop the server first.', /^A running server can overwrite these files/, 'Stop the server.', 'Copy each file to the same place you took it from.', 'Copy each file to the same place you took it from. Only the files in a folder are different: they go into , as the list above shows. Make any folder your server does not have.', 'mod_loot', LOOT, 'Delete on the server:', 'Start the server.',
  'X:\\Demo\\studio\\export\\E-0001', 'nothing marked as copied yet', /^No server file had changed/, /^(The list above is not what this folder holds|Something in your working copy is not right|A file in the "Fix" line above was changed outside Studio)/, // these three say what is wrong
];
describe('a file changed outside Studio', () => {
  it('is in no list, so no line speaks of "the changed files" or says that nothing changed', async () => {
    for (const [name, s] of Object.entries(STATES)) { const { first } = open(s); await first(); if (!lines().includes('Hide checks')) await press('Show checks'); 
      const read = (when: string) => { const all = lines().join(' | '); if (notListed(s.checks)) { expect(all, `${name}, ${when}`).toContain('Names in the files on the list.'); expect(all, `${name}, ${when}`).not.toMatch(/in the changed files|Changed files can be read|\| Changed files\.|at 14:03\. \| Nominal and min\.|There are none to copy\.|nothing changed yet|No server file ha[sd] changed|files? changed since|Nothing to copy( \||$)/); } else expect(all, `${name}, ${when}`).not.toMatch(/files on the list/i); };
      read('fresh'); act(() => { window.dispatchEvent(new Event('blur')); }); if (s.checks.some((c) => c.level === 'ok')) expect(lines().join(' | '), name).toMatch(/OK when Studio checked/); else expect(lines().join(' | '), name).not.toMatch(/\bOK\b/); /* while the map is not right nothing else is said, so nothing is OK */ read('away'); act(() => { window.dispatchEvent(new Event('focus')); }); read('checking again'); cleanup();
    }
  });
});
describe('Export stops, and the list is empty', () => {
  it('no sentence says that no server file has changed or that there is nothing to copy (Codex X-2 of 28 December)', async () => {
    let n = 0; for (const [name, s] of Object.entries(STATES)) { if (!s.blocked || s.files.length) continue; n++; const { first } = open(s); await first(); const all = lines().join(' | '); if (s.checks[0]!.id === 'one-map') { expect(all, name).toContain(MAP_HELP[0]!); expect(all, name).not.toMatch(/No server file|nothing changed|Nothing to copy|since you last/); expect(document.querySelectorAll('.pmain.exp section')).toHaveLength(1); cleanup(); continue; } expect(all, name).toContain('Nothing to copy yet'); expect(all, name).not.toMatch(/No server file ha[sd] changed|nothing changed yet|Nothing to copy( \||$)/); expect(all, name).toMatch(/Something in your working copy is not right: see the "Fix" line above\.|A file in the "Fix" line above was changed outside Studio/); cleanup(); } expect(n).toBe(6);
  });
});
describe('while he is in another program, what was right is said with its time', () => {
  it.each(Object.keys(STATES).flatMap((name) => [[name, name, false], [`${name}, and he said yes to what would be deleted`, name, true]] as const))('%s', async (_, name, yes) => {
    const s = STATES[name]!; const { first } = open(s); await first(); if (yes && !agree()) return; await press('Show checks'); const now = lines(); act(() => { window.dispatchEvent(new Event('blur')); }); const away = lines();
    expect(away.filter((l) => !mayStay(l, s, true) && !/checked at 14:03|^Checked at 14:03: |^OK when Studio checked, at 14:03\.$/.test(l) && !COPYING.some((m) => (typeof m === 'string' ? m === l : m.test(l)))), 'these lines call something right without a time').toEqual([]);
    expect(said(away, /^OK when Studio checked/)).toHaveLength(said(away, /^OK$/).length);
    expect(said(away, /to fix, \d+ to look at/)).toEqual([expect.stringMatching(/ \(checked at 14:03\)$/)]);
    if (s.checks[0]!.id !== 'one-map') expect(away).toContain(`${listTitle(s.files, s.since.kind, false, undefined, notListed(s.checks) || (s.blocked && !s.files.length), yes && !!s.latest?.current && s.latest.state === 'complete' && !s.blocked)} (checked at 14:03)`);
    for (const l of said(away, /server file ha[sd]/)) expect(l).toMatch(/^No server file had changed.* Studio checks again when you come back to this window\.$/);
    for (const l of said(away, /each identical|, identical|only files to delete/)) expect(l).toMatch(/^Checked at 14:03: /);
    expect(away).not.toContain('nothing changed yet');
    act(() => { window.dispatchEvent(new Event('focus')); }); expect(lines().filter((l) => !mayStay(l, s))).toEqual([]); expect(now.length).toBeGreaterThan(10);
  });
});

describe('while Studio looks again it does not say how many things are wrong either (F-482, Codex X-15 of 27 Dec)', () => {
  const many = (id: Check['id'], level: Check['level'], n: number, o: Partial<Check> = {}): Check => ({ id, level, items: Array.from({ length: n }, () => ({ path: 'server-copy/zones/x.json', detail: 'a detail' })), ...o });
  it('a file that Git was told to ignore is not called changed outside Studio', () => {
    const some = (...details: string[]) => checkText({ id: 'outside', level: 'fix', items: details.map((detail) => ({ path: 'x', detail })) }, 0).join(' ');
    expect(some(IGNORED)).toBe('1 file is not in Git. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files. When they have finished, press "Check again".'); expect(some(IGNORED, IGNORED)).toMatch(/^2 files are not in Git\./); expect(some(IGNORED, 'x')).toMatch(/^2 files were changed outside Studio, or not in Git\. Studio cannot tell whether that was on purpose, .* Leave your files as they are/);
  });
  /** Every line that can say that something is wrong, for one thing and for several. */
  const WRONG = [1, 2, 7].flatMap((n) => [many('outside', 'fix', n), { ...many('outside', 'fix', n), items: many('outside', 'fix', n).items.map((i) => ({ ...i, detail: IGNORED })) }, many('not-gone', 'fix', n), many('other-bytes', 'fix', n), { ...many('other-bytes', 'fix', n), items: many('outside', 'fix', n).items.map((i) => ({ ...i, detail: 'Not compared: x' })) }, many('changed-readable', 'fix', n), many('changed-readable', 'look', n), many('changed-readable', 'look', n, { unchecked: n }), many('changed-readable', 'look', n + 2, { unchecked: n }),
    many('min-above-nominal', 'look', n), many('names', 'look', n), many('limits-untouched', 'look', n), many('duplicates', 'look', n), { ...many('duplicates', 'look', n), items: many('names', 'look', n).items.map((i) => ({ ...i, detail: 'not checked' })) }, many('market-no-types', 'look', n), many('other-unreadable', 'look', n), many('loot-lines', 'fix', n), many('server-own', 'look', n), { ...many('server-own', 'look', n), items: many('server-own', 'look', n).items.map((i) => ({ ...i, detail: 'not saved in Git' })) }, many('server-like', 'look', n), { ...many('server-like', 'look', n), items: many('server-like', 'look', n).items.map((i) => ({ ...i, detail: 'not saved in Git' })) }, many('map-files', 'fix', n)]);
  it('no line of a check has a number in it, or one word for one thing and another for more; it still says what is wrong', () => {
    for (const more of [false, true]) for (const c of WRONG) {
      const said = checkSaid(c, 3, 'checking', new Date(), more).join(' '); const which = `${c.id}, ${c.items.length}: ${said}`;
      expect(said, which).not.toMatch(/\d|\bOne\b|\bone\b/); expect(said.length, which).toBeGreaterThan(25); expect(said, which).toBe(checkSaid({ ...c, items: [...c.items, ...c.items], ...(c.unchecked ? { unchecked: c.unchecked + (c.unchecked === c.items.length ? c.items.length : 1) } : {}) }, 3, 'checking', new Date(), more).join(' '));
      expect(checkSaid(c, 3, 'now', new Date(), more)).toEqual(checkText(c, 3, more)); expect(checkSaid(c, 3, 'away', new Date(), more)).toEqual(checkText(c, 3, more));
    }
  });
  it('on the screen: a long list ends in "and more", and so does what is wrong with an older folder; the answer brings the numbers back', async () => {
    const s = state({ blocked: true, checks: [many('outside', 'fix', 1234), ...checks().slice(1)], latest: folder({ state: 'changed', current: false, problems: Array.from({ length: 9 }, (_, i) => `${'abcdefghi'[i]}.xml is missing`) }) });
    const { asked, first } = open(s); await first(); const now = lines(); expect(now).toContain('and 1,034 more'); expect(now).toContain('1,234 files were changed outside Studio.'); expect(now.join('\n')).toContain('e.xml is missing; and 4 more. Do not copy from it.');
    act(() => { window.dispatchEvent(new Event('blur')); }); act(() => { window.dispatchEvent(new Event('focus')); }); const during = lines(); expect(asked).toHaveLength(2);
    expect(during).toContain('Some files were changed outside Studio.'); expect(during).toContain('and more'); expect(during.join('\n')).toContain('e.xml is missing; and more. Do not copy from it.'); expect(during.join('\n')).not.toMatch(/1,034|1,234|and 4 more/);
    await asked[1]!.answer(s); expect(lines()).toEqual(now);
  });
});

describe('the heading of the list (Codex X-8 of 26 Dec)', () => {
  const back = (name: string, change: File['change']) => file(name, { change, batches: [], undone: ['B-0008'] });
  it('files to delete are not called files to copy', () => {
    const title = (...f: File[]) => listTitle(f, 'copied', false);
    expect(title(back('a', 'delete'))).toBe('1 file would be deleted'); expect(title(back('a', 'delete'), back('b', 'delete'))).toBe('2 files would be deleted');
    expect(title(back('a', 'replace'), back('b', 'delete'))).toBe('1 file to copy, 1 would be deleted'); expect(title(back('a', 'new'), file('b'), back('c', 'delete'), file('d', { change: 'delete' }))).toBe('2 files to copy, 2 would be deleted');
    expect(title(back('a', 'replace'))).toBe('1 file to copy'); expect(title(file('a', { change: 'delete' }))).toBe('1 file changed since you last copied');
  });
  it('nor "to delete" while that file has to be put right first', async () => {
    const { first } = open(state({ since: COPIED, blocked: true, files: [back('zones/Demo_Old.json', 'delete')], checks: [{ id: 'not-gone', level: 'fix', items: [{ path: 'server-copy/zones/demo_old.json', detail: 'x' }] }] })); await first();
    expect(lines()).toContain('1 file on the list'); expect(lines().join('\n')).not.toMatch(/to delete\n|be deleted/);
  });
  it('nor is the step after a list with only files to delete called "Make the folder to copy"', async () => {
    const { first } = open(STATES['one file, put back by a restore']!); await first(); expect(lines()).not.toContain('Make the folder to copy'); expect(said(lines(), /^Make the export folder$/)).toHaveLength(2); // the heading and the button
  });
  it('a folder with only files to delete is not headed "Copy them across"', async () => {
    const { first } = open(STATES['a folder with only a deletion']!); await first(); expect(lines()).not.toContain('Delete on the server'); expect(agree()).toBe(true); expect(lines()).toContain('Delete on the server'); expect(lines()).not.toContain('Copy them across');
  });
});

describe('while the map is not right (five reviews of pull request 111, and Codex on the plan of 30 December)', () => {
  it('the screen shows what is wrong, all of it, and one way on: no list, no folder of an earlier export, no name of a file to delete, and no other advice', async () => {
    const items = Array.from({ length: 240 }, (_, i) => ({ path: `server-copy/profile/deep/f${i}.json`, detail: 'a detail' })); const s = state({ since: COPIED, blocked: true, latest: folder(), checks: [{ ...mapLine(), items }] }); const { asked, first } = open(s); await first(); const now = lines();
    expect(document.querySelectorAll('[data-testid="map-help"] > ul > li')).toHaveLength(240); expect(now).toEqual(expect.arrayContaining(['Export has stopped. Your map is not ready.', MORE_MAY, ...MAP_HELP])); expect(document.querySelectorAll('.pmain.exp section')).toHaveLength(1); expect(document.querySelectorAll('input')).toHaveLength(0);
    expect(now.join('\n')).not.toMatch(/Take the line out|other\.xml|Demo_Old|E-0001|[Dd]elete on the server|Stop the server|I had already|Make the|Did you copy/); expect([...document.querySelectorAll('.pmain.exp button')].map((b) => b.textContent)).toEqual(['Check again']);
    act(() => { window.dispatchEvent(new Event('blur')); }); act(() => { window.dispatchEvent(new Event('focus')); }); expect(asked).toHaveLength(2); expect(lines().join('\n')).not.toMatch(/Demo_Old|E-0001|Make the/); await asked[1]!.answer(s); expect(lines()).toEqual(now);
  });
  it('the one way on: leave everything, do not go back in History, ask somebody, check again', () => {
    const text = MAP_HELP.join(' '); expect(text).toContain('Do not move, copy or delete anything, here or on your server. Do not go back in History.'); expect(text).toContain('Ask Claude, or someone who can help with your saved files.'); expect(text).not.toMatch(/put .* back|newest|unless|if you/i);
  });
});

describe('nothing is to be deleted before he said so (Codex, 30 December)', () => {
  const two = [file('a.xml', { change: 'delete' }), file('Old/B.json', { change: 'delete' }), file('old/b.json', { change: 'new' })]; const names = ['a.xml', 'Old/B.json'];
  const box = () => document.querySelector<HTMLInputElement>('[data-testid="would-delete"] input'); const steps = () => document.querySelector('.exp-steps')?.textContent ?? ''; const pills = () => [...document.querySelectorAll('.exp-files .pill')].map((e) => e.textContent);
  const button = (name: string) => screen.queryByRole('button', { name }) as HTMLButtonElement | null;
  function start(answers: ExportState[]) { const sent: unknown[][] = []; window.location.hash = '#/export'; render(<App api={fakeApi({ getExport: async () => answers[0]!, makeExport: async (...a) => { sent.push(a); answers.shift(); return answers[0]!; }, markCopied: async (id) => { sent.push([id]); answers.shift(); return answers[0]!; } })} />); return { sent, next: async (s: ExportState) => { answers[0] = s; await press('Check again'); } }; }
  it('every file by its full name above an empty box; no folder before the tick; the names go along; a rename of capitals only is said', async () => {
    const made = state({ files: two, token: 't2', latest: folder({ files: 1, deletes: names }) }); const { sent } = start([state({ files: two, token: 't1' }), made]); await screen.findByTestId('would-delete');
    expect([...document.querySelectorAll('[data-testid="would-delete"] li')].map((l) => l.textContent)).toEqual(['a.xml', 'Old/B.json only the capitals of its name change: it is copied back as old/b.json']); expect(box()!.checked).toBe(false); expect(lines()).toContain('I want all 2 files shown above deleted from my server.'); expect(pills()).toEqual(['Would delete', 'Would delete', 'New file']);
    expect(button('Make the export folder')!.disabled).toBe(true); expect(await press('Make the export folder')).toBe(false); fireEvent.click(box()!); expect(button('Make the export folder')!.disabled).toBe(false); expect(steps()).toBe(''); fireEvent.click(box()!); expect(button('Make the export folder')!.disabled).toBe(true); fireEvent.click(box()!); await press('Make the export folder');
    expect(sent).toEqual([['t1', false, names, undefined]]); expect(steps()).toContain('Delete on the server: a.xml, Old/B.json'); expect(pills()).toEqual(['Delete', 'Delete', 'New file']); expect(box()).toBeNull(); // his word was for exactly this folder
  });
  it('a folder from before, whole and as the list says: no step and no "Delete" until he says it now; that he had already done it he can still say', async () => {
    const s = state({ files: two, token: 't1', latest: folder({ files: 1, deletes: names }) }); start([s]); await screen.findByTestId('would-delete'); expect(steps()).toBe(''); expect(lines().join('\n')).not.toMatch(/Delete on the server|Stop the server|Copy them across|everything listed/); expect(pills()).toEqual(['Would delete', 'Would delete', 'New file']);
    expect(document.querySelector('[data-testid="mark-E-0001"]')!.textContent).toMatch(/^ ?I had already copied everything E-0001 held .* and deleted a\.xml, Old\/B\.json on the server/); expect(button("I've copied them")!.disabled).toBe(true); fireEvent.click(box()!); expect(button("I've copied them")!.disabled).toBe(true); // one tick is no answer to the other
    expect(steps()).toContain('Delete on the server: a.xml, Old/B.json'); expect(box()!.checked).toBe(true); fireEvent.click(box()!); expect(steps()).toBe('');
    fireEvent.click(box()!); cleanup(); start([s]); await screen.findByTestId('would-delete'); expect(box()!.checked).toBe(false); expect(steps()).toBe(''); // he left the screen and came back
  });
  it('the yes is for one list: another list takes it away, and it does not come back when the first one does', async () => {
    const one = state({ files: two, token: 't1', since: COPIED }); const { next } = start([one]); await screen.findByTestId('would-delete'); const same = async () => { await next({ ...one }); return box()!.checked; };
    fireEvent.click(box()!); expect(await same()).toBe(true); // looked again, and nothing is different
    for (const other of [state({ files: [...two.slice(1), file('c.xml', { change: 'delete' })], token: 't2' }), state({ files: two, token: 't3' }), state({ files: two, token: 't4', latest: folder({ files: 1, deletes: names }) }), state({ files: [], blocked: true, token: 't5', checks: [mapLine()] })]) { await next(other); expect(box()?.checked ?? false).toBe(false); await next({ ...one }); expect(box()!.checked).toBe(false); fireEvent.click(box()!); }
    await press('List everything since the start'); expect(box()!.checked).toBe(true); // the same list to the letter here; the service gives that one a token of its own (one-map and x1-export tests)
  });
  it('the question about the folder before does not carry the yes over, nor does "I had already copied it"', async () => {
    const before = state({ files: two, token: 't1', latest: folder({ files: 1, deletes: ['a.xml'], current: false }) }); const after = state({ files: two, token: 't2' }); const { sent, next } = start([before, after]); await screen.findByTestId('would-delete'); fireEvent.click(box()!); await press('Make a new folder'); expect(button('No, or only part of it')!.disabled).toBe(false);
    await next({ ...before, token: 't9' }); fireEvent.click(box()!); await press('Make a new folder'); fireEvent.click(box()!); expect(button('No, or only part of it')!.disabled).toBe(true); fireEvent.click(box()!); await press('Yes, all of it'); expect(sent).toEqual([['E-0001']]); expect(box()!.checked).toBe(false); expect(button('Make the export folder')!.disabled).toBe(true);
  });
  it('a folder that came back with other files to delete than he said yes to is not covered by it', async () => {
    start([state({ files: two, token: 't1' }), state({ files: [...two, file('c.xml', { change: 'delete' })], token: 't2', latest: folder({ files: 1, deletes: [...names, 'c.xml'] }) })]); await screen.findByTestId('would-delete'); fireEvent.click(box()!); await press('Make the export folder'); expect(box()!.checked).toBe(false); expect(steps()).toBe('');
  });
  it('more than 200 files: every one is there; without a deletion there is no box', async () => {
    const many = Array.from({ length: 230 }, (_, i) => file(`profile/f${i}.json`, { change: 'delete' })); start([state({ files: many })]); await screen.findByTestId('would-delete'); expect(document.querySelectorAll('[data-testid="would-delete"] li')).toHaveLength(230); expect(lines()).toContain('I want all 230 files shown above deleted from my server.'); cleanup();
    start([state({ files: [file('a.xml')] })]); expect((await screen.findByRole('button', { name: 'Make the export folder' }) as HTMLButtonElement).disabled).toBe(false); expect(box()).toBeNull();
  });
});
