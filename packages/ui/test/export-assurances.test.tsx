// @vitest-environment jsdom
// F-350 (Codex X-5 of 26 Dec 2026, the third time that one sentence on Export kept saying what an older answer had said): this file does not look for the sentences somebody thought of. It
// reads EVERY line of the screen while a request runs, in every kind of request, and each line has to be on the short list of what may stay. A new sentence that calls something right is not on
// it, so it fails here until it asks how old the answer is. SYNTHETIC data. The channel between the windows is a small fake, as in export-out-of-date.test.tsx.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import './wait';
import { App } from '../src/App';
import type { ExportState } from '../src/api';
import { checkSaid, checkText, listTitle, mapSteps, MISSING, missingTitle, notListed } from '../src/export/model';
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
const mapLine = (o: Partial<NonNullable<Check['map']>> = {}): Check => ({ id: 'one-map', level: 'fix', items: [{ path: 'server-copy/zones/x.json', detail: 'a detail' }], map: { missing: [{ path: 'server-copy/zones/a.json', known: 'server' }, { path: 'server-copy/zones/b.json', known: 'newer' }, { path: 'server-copy/db/c.xml', known: 'saved' }], atStart: false, never: [], further: true, unsaved: ['server-copy/zones/x.json'], waiting: [{ id: 'loot-lines', level: 'fix', items: [{ path: 'x', detail: 'Take the line out.' }] }], ...o } });
const STATES: Record<string, ExportState> = {
  "a folder with the mods' loot files": state({ files: loot, latest: folder({ files: 3, deletes: [`${LOOT}/Demo_Old/types.xml`] }) }), 'a line without its loot file': state({ files: loot, blocked: true, latest: folder({ current: false }), checks: checks({ 'loot-lines': 'fix' }) }),
  'everything copied, and a loot file of which it is not certain that it belongs at its place': state({ files: [], since: COPIED, blocked: true, checks: checks({ 'loot-lines': 'fix' }) }), 'nothing changed yet, and a file that Git was told to ignore': state({ files: [], since: { kind: 'none' }, blocked: true, checks: checks({ outside: 'fix' }).map((c) => (c.id === 'outside' ? { ...c, items: [{ path: 'server-copy/zones/x.json', detail: IGNORED }] } : c)) }),
  'a list that the last check does not trust': state({ blocked: true, latest: folder({ current: false }), checks: checks({ 'last-check': 'fix' }) }),
  'more than one map': state({ files: [], blocked: true, latest: folder({ current: false }), checks: [mapLine()] }), 'more than one map, and nothing exported yet': state({ files: [], since: { kind: 'none' }, blocked: true, checks: [mapLine({ missing: [], waiting: [] })] }),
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
  /^last copied .*\(after B-0007\)$/, /^Changes you saved in Git by hand before /, 'Put the "Fix" lines above right first.', /^The last folder, E-0001, (is no longer on the disk|no longer holds what Studio put in it)/, /^If (you have not copied its files|you had already copied)/,
  /^(I had already |The server was stopped, and I )/, /^Did you copy E-0001 to your server\?$/, /^It was made .* Choose Yes only if /, 'Fix', 'Look', ': a detail', `: ${IGNORED}`, 'server-copy/zones/x.json', 'and more',
  /^server-copy\/(zones|db)$/, /^[abc]\.(json|xml)$/, ...Object.values(MISSING).filter(Boolean), 'Files are missing from their usual places.', 'Not saved in Git yet, so Studio does not count it here:', 'What to do', ...mapSteps(mapLine().map!), ...mapSteps(mapLine({ missing: [] }).map!), 'Studio also found other things to put right. It shows them when your map is right.', /^Something in your working copy has to be put right first: see the "Fix" line above\. Until your map is right, Studio lists nothing/,
];
/** `counted`: he is in another program. While a request runs, a line about something wrong stays as well, but not how many (F-482). */
const mayStay = (l: string, s: ExportState, counted = false) => MAY_STAY.some((m) => (typeof m === 'string' ? m === l : m.test(l))) || s.checks.filter((c) => c.level !== 'ok').some((c) => (counted ? checkText(c, 3, notListed(s.checks)) : checkSaid(c, 3, 'checking', new Date(), notListed(s.checks))).some((t) => t.trim() === l));

function open(first: ExportState) {
  const asked: { answer: (s: ExportState) => Promise<void> }[] = []; const ask = () => new Promise<ExportState>((ok) => { asked.push({ answer: (s) => act(async () => { ok(s); }) }); });
  window.location.hash = '#/export'; render(<App api={fakeApi({ getExport: ask, makeExport: ask, markCopied: ask })} />); return { asked, first: () => asked[0]!.answer(first) };
}
const press = async (name: string) => { const b = screen.queryByRole('button', { name }) as HTMLButtonElement | null; if (!b || b.disabled) return false; await act(async () => { fireEvent.click(b); }); return true; };
/** Everything that makes this screen ask Studio something. False: it cannot be done on this screen. */
const ASKS: Record<string, () => Promise<boolean>> = {
  'another window saved': async () => { act(() => { for (const c of Channel.open) c.onmessage?.({ data: { path: '/api/batches', from: 'another window' } }); }); return true; },
  'he comes back to the window': async () => { act(() => { window.dispatchEvent(new Event('blur')); }); act(() => { window.dispatchEvent(new Event('focus')); }); return true; },
  'he presses Check again': () => press('Check again'),
  'he asks for the other list': () => press('List everything since the start'),
  'he makes a folder': async () => { if (!(await press('Make the export folder')) && !(await press('Make a new folder'))) return false; if (screen.queryByRole('group')) await press('No, or only part of it'); return true; }, // asked first about a folder that waits
  'he says that he copied it': async () => { const t = screen.queryByRole('checkbox'); if (!t) return false; fireEvent.click(t); return press("I've copied them"); },
};

describe('while Studio looks again, nothing of the older answer is called right', () => {
  const did = new Set<string>();
  it.each(Object.keys(STATES))('%s', async (name) => {
    const s = STATES[name]!;
    for (const [why, ask] of Object.entries(ASKS)) for (const shown of [false, true]) {
      const { asked, first } = open(s); await first(); if (shown && !(await press('Show checks'))) { cleanup(); continue; }
      const now = lines(); if (!(await ask())) { cleanup(); continue; }
      did.add(why); expect(asked.length, `${why}: Studio is asked`).toBe(2);
      expect(lines().filter((l) => !mayStay(l, s)), `${name}; ${why}: these lines are from the older answer`).toEqual([]);
      // answered: the same words as before are back
      await asked[1]!.answer(s); const after = lines().filter((l) => !/is marked as copied/.test(l)); if (!/makes|other list/.test(why)) expect(after, `${name}; ${why}`).toEqual(now); cleanup();
    }
  });
  it('each way to ask was really tried', () => { expect([...did].sort()).toEqual(Object.keys(ASKS).sort()); });
  it('the list of what may stay does not let a sentence through that calls something right', async () => {
    const right: string[] = []; for (const s of Object.values(STATES)) { const { first } = open(s); await first(); right.push(...lines().filter((l) => !mayStay(l, s))); cleanup(); }
    for (const l of ['No server file has changed since you last copied.', 'No server file has changed. Approved changes show here.', 'Nothing to copy', 'nothing changed yet', '0 to fix, 0 to look at', 'OK', 'Files match History.', 'Nothing was changed outside Studio.', 'Changed files can be read.', 'Copy them across', 'Delete on the server', 'Replace', 'New file', 'Delete',
      'Made and checked: 3 files, each identical to your working copy.', 'Nothing to copy this time, only files to delete (listed below).', 'Stop the server first.', 'Start the server.', 'no change now: listed because an earlier export folder held it', '2 files changed since you last copied', '1 file to delete']) expect(right).toContain(l);
  });
});

/** While he is in another program he is copying: the steps and what to do with each file stay, under a heading that says when it was true. "OK" stands beside a line with that time. */
const COPYING: (string | RegExp)[] = [
  'OK', 'Replace', 'New file', 'Delete', 'Copy them across', 'Delete on the server', 'Stop the server first.', /^A running server can overwrite these files/, 'Stop the server.', 'Copy each file to the same place you took it from.', 'Copy each file to the same place you took it from. Only the files in a folder are different: they go into , as the list above shows. Make any folder your server does not have.', 'mod_loot', LOOT, 'Delete on the server:', 'Start the server.',
  'X:\\Demo\\studio\\export\\E-0001', 'nothing marked as copied yet', /^No server file had changed/, /^(The list above is not what this folder holds|Something in your working copy has to be put right first|A file in the "Fix" line above was changed outside Studio)/, /^\d+ files are missing from their usual places\./, // these four say what is wrong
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
    let n = 0; for (const [name, s] of Object.entries(STATES)) { if (!s.blocked || s.files.length) continue; n++; const { first } = open(s); await first(); const all = lines().join(' | '); expect(all, name).toContain('Nothing to copy yet'); expect(all, name).not.toMatch(/No server file ha[sd] changed|nothing changed yet|Nothing to copy( \||$)/); expect(all, name).toMatch(/Something in your working copy has to be put right first: see the "Fix" line above\.|A file in the "Fix" line above was changed outside Studio/); cleanup(); } expect(n).toBe(6);
  });
});
describe('while he is in another program, what was right is said with its time', () => {
  it.each(Object.keys(STATES))('%s', async (name) => {
    const s = STATES[name]!; const { first } = open(s); await first(); await press('Show checks'); const now = lines(); act(() => { window.dispatchEvent(new Event('blur')); }); const away = lines();
    expect(away.filter((l) => !mayStay(l, s, true) && !/checked at 14:03|^Checked at 14:03: |^OK when Studio checked, at 14:03\.$/.test(l) && !COPYING.some((m) => (typeof m === 'string' ? m === l : m.test(l)))), 'these lines call something right without a time').toEqual([]);
    expect(said(away, /^OK when Studio checked/)).toHaveLength(said(away, /^OK$/).length);
    expect(said(away, /to fix, \d+ to look at/)).toEqual([expect.stringMatching(/ \(checked at 14:03\)$/)]);
    expect(away).toContain(`${listTitle(s.files, s.since.kind, false, undefined, notListed(s.checks) || (s.blocked && !s.files.length))} (checked at 14:03)`);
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
    expect(some(IGNORED)).toBe('1 file is not in Git. What to do stands below. Then check again.'); expect(some(IGNORED, IGNORED)).toMatch(/^2 files are not in Git\./); expect(some(IGNORED, 'x')).toMatch(/^2 files were changed outside Studio, or not in Git\. Put them back/);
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
    expect(title(back('a', 'delete'))).toBe('1 file to delete'); expect(title(back('a', 'delete'), back('b', 'delete'))).toBe('2 files to delete');
    expect(title(back('a', 'replace'), back('b', 'delete'))).toBe('1 file to copy, 1 to delete'); expect(title(back('a', 'new'), file('b'), back('c', 'delete'), file('d', { change: 'delete' }))).toBe('2 files to copy, 2 to delete');
    expect(title(back('a', 'replace'))).toBe('1 file to copy'); expect(title(file('a', { change: 'delete' }))).toBe('1 file changed since you last copied');
  });
  it('nor "to delete" while that file has to be put right first', async () => {
    const { first } = open(state({ since: COPIED, blocked: true, files: [back('zones/Demo_Old.json', 'delete')], checks: [{ id: 'not-gone', level: 'fix', items: [{ path: 'server-copy/zones/demo_old.json', detail: 'x' }] }] })); await first();
    expect(lines()).toContain('1 file on the list'); expect(lines().join('\n')).not.toContain('to delete\n');
  });
  it('nor is the step after a list with only files to delete called "Make the folder to copy"', async () => {
    const { first } = open(STATES['one file, put back by a restore']!); await first(); expect(lines()).not.toContain('Make the folder to copy'); expect(said(lines(), /^Make the export folder$/)).toHaveLength(2); // the heading and the button
  });
  it('a folder with only files to delete is not headed "Copy them across"', async () => {
    const { first } = open(STATES['a folder with only a deletion']!); await first(); expect(lines()).toContain('Delete on the server'); expect(lines()).not.toContain('Copy them across');
  });
});

describe('while the map is not right (four reviews of pull request 111, and Codex on the plan of 30 December)', () => {
  const all = (o: Partial<NonNullable<Check['map']>> = {}) => mapSteps(mapLine(o).map!);
  it('the screen shows what is wrong, every missing file with what Studio knows of it, and one set of steps; no list for the server, and no other advice', async () => {
    const many = Array.from({ length: 240 }, (_, i) => ({ path: `server-copy/profile/deep/f${i}.json`, known: 'server' as const })); const s = state({ files: [], blocked: true, checks: [mapLine({ missing: many })] }); const { first } = open(s); await first(); const now = lines();
    expect(document.querySelectorAll('[data-testid="missing"] li')).toHaveLength(240); expect(now).toContain('240 files are missing from their usual places. Your server may still have them. Here are all 240.'); expect(now.filter((l) => l === 'server-copy/profile/deep')).toHaveLength(1); // each folder once, each file in it
    expect(document.querySelectorAll('.exp-files')).toHaveLength(0); expect(now.join('\n')).not.toMatch(/Take the line out|Delete|Stop the server/); expect(now).toContain('Something in your working copy has to be put right first: see the "Fix" line above. Until your map is right, Studio lists nothing for your server.'); for (const t of all({ missing: many })) expect(now).toContain(t);
    expect(now).toContain('Studio also found other things to put right. It shows them when your map is right.');
  });
  it('no step says that something can go, but for a backup he put there himself, and then only when the server cannot have it; none sends him to History; each set ends with someone to ask', () => {
    const one = [{ path: 'server-copy/profile/a.json', known: 'server' as const }]; for (const missing of [[], one, [...one, { path: 'server-copy/b', known: 'newer' as const }]]) for (const never of [[], ['server-copy/mpmissions/a.map/db/types.xml'], ['x/y/z/a', 'x/y/z/b']]) for (const further of [false, true]) for (const atStart of [false, true]) {
      const steps = all({ missing, never, further, atStart }), text = steps.join(' '); expect(text).toMatch(/ask for help/i); expect(text).not.toMatch(/\b(delete|move .* out|take .* (out|away)|remove (it|them|this))\b/i); if (/History/.test(text)) expect(text).toContain('Do not go back in History for this: that also undoes changes you approved.');
      expect(text.includes('outside server-copy')).toBe(further && !atStart); expect(text.includes('Use the newest version: an older copy would undo changes you approved.')).toBe(missing.length > 0 && !atStart); expect(text.includes('First make sure that no missing file is in it.')).toBe(further && missing.length > 0 && !atStart); if (atStart) expect(steps).toHaveLength(2);
    }
  });
  it('one missing file and several', () => { const f = (n: number) => missingTitle(mapLine({ missing: Array.from({ length: n }, (_, i) => ({ path: `x/${i}`, known: 'server' as const })) }).map!); expect(f(1)).toBe('1 file is missing from its usual place. Your server may still have it.'); expect(f(2)).toBe('2 files are missing from their usual places. Your server may still have them. Here are all 2.'); });
});
