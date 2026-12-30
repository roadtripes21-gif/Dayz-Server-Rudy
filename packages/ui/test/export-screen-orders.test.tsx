// @vitest-environment jsdom
// The Export screen in random orders (Codex X-1, X-5 and X-6 of 25 Dec 2026: every request worked by itself, and the fault was in the step between two of them). A PRETEND STUDIO holds the
// truth: what the working copy is like, which folder waits, and whether a file was changed outside Studio. It handles requests in turn, and its answers arrive in any order, late or not at all.
// After every step: what the screen calls right, or tells him to do on the server, is from an answer that is newer than the last sign that something changed, and that answer said so.
// More orders:  PROPERTY_SEED=<number> PROPERTY_RUNS=<orders> npx vitest run packages/ui/test/export-screen-orders.test.tsx  (the same seed gives the same orders again). SYNTHETIC data.
import { it, expect, beforeEach, afterEach, vi } from 'vitest';
import fc from 'fast-check';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { params } from '../../core/test/property-helpers';
import { App } from '../src/App';
import type { ExportState } from '../src/api';
import { fakeApi } from './fixtures';

/** The channel between the windows; the test decides when a word arrives. */
class Channel { static open: Channel[] = []; onmessage: ((e: { data: unknown }) => void) | null = null; constructor() { Channel.open.push(this); } postMessage() {} close() { Channel.open = Channel.open.filter((c) => c !== this); } }
beforeEach(() => { Channel.open = []; vi.stubGlobal('BroadcastChannel', Channel); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const COPY = 'Copy each file to the same place you took it from.'; const ZONE = 'zones/Demo_Old.json';
type Folder = { id: number; content: number };
interface Asked { what: string; work: () => ExportState; answer?: ExportState; fault?: string; ok: (s: ExportState) => void; no: (e: Error) => void }
type Step = { do: 'save'; content: number; told: boolean } | { do: 'by hand'; there: boolean } | { do: 'other window copied' } | { do: 'told' } | { do: 'away' } | { do: 'back' } | { do: 'work' } | { do: 'arrive'; which: number; lost: boolean } | { do: 'press'; which: number };
const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ do: fc.constant('save' as const), content: fc.constantFrom(0, 1), told: fc.boolean() }) }, // two contents only: a restore often brings back what a folder was made from
  { weight: 2, arbitrary: fc.record({ do: fc.constant('by hand' as const), there: fc.boolean() }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constantFrom('other window copied' as const, 'told' as const, 'away' as const) }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('back' as const) }) },
  { weight: 7, arbitrary: fc.record({ do: fc.constant('work' as const) }) },
  { weight: 7, arbitrary: fc.record({ do: fc.constant('arrive' as const), which: fc.nat(), lost: fc.integer({ min: 0, max: 9 }).map((n) => n === 0) }) },
  { weight: 7, arbitrary: fc.record({ do: fc.constant('press' as const), which: fc.nat() }) },
);
const did = new Map<string, number>(); const count = (what: string) => did.set(what, (did.get(what) ?? 0) + 1);

async function play(steps: Step[]): Promise<void> {
  // the truth; `at` goes up by one with everything that happens to it, and every answer says at which moment it was made
  let at = 0; let content = 0; let outside = false; let onServer: number | null = null; let folder: Folder | null = null; let folders = 0; const answers = new Map<number, ExportState>();
  const yes = new Set<string>(); // the lists that he said yes to: what may be deleted (Codex, 30 Dec)
  let known = 0; // everything up to here was told to this window, or can have happened while he was in another program
  const now = (): ExportState => {
    const made = folder; const s: ExportState = {
      since: { kind: 'copied', id: 'E-0', at: '2020-03-04T10:00:00', after: `B-${at}` }, token: `${content} ${outside} ${made?.id}`, blocked: outside,
      files: onServer === content ? [] : [{ path: `server-copy/at-${at}.xml`, name: `at-${at}.xml`, change: 'replace', batches: ['B-0007'], undone: [], items: 1 }, { path: `server-copy/${ZONE}`, name: ZONE, change: 'delete', batches: ['B-0008'], undone: [], items: 1 }],
      checks: [{ id: 'outside', level: outside ? 'fix' : 'ok', items: outside ? [{ path: `server-copy/${ZONE}`, detail: 'x' }] : [] }],
      latest: made ? { id: `E-${made.id}`, folder: `X:\\${made.id}`, at: '2020-03-04T10:00:00', state: 'complete', problems: [], current: made.content === content, files: 1, deletes: [ZONE] } : null,
    };
    answers.set(at, s); return s;
  };
  const queue: Asked[] = [];
  const ask = (what: string, work: () => ExportState) => new Promise<ExportState>((ok, no) => { queue.push({ what, work, ok, no }); });
  window.location.hash = '#/export';
  const view = render(<App api={fakeApi({
    getExport: () => ask('check', now),
    makeExport: (token, _all, deletes, notCopied) => ask('make', () => { expect(deletes).toEqual([ZONE]); expect(yes.has(token), 'a folder that he did not say yes to').toBe(true); if (token !== now().token || outside || (folder && notCopied !== `E-${folder.id}`)) throw new Error('refused'); folder = { id: ++folders, content }; at++; count('made'); const s = now(); yes.add(s.token); return s; }),
    markCopied: (id) => ask('mark', () => { if (!folder || id !== `E-${folder.id}`) throw new Error('refused'); onServer = folder.content; folder = null; at++; count('marked'); return now(); }),
  })} />);
  const told = () => act(() => { known = at; for (const c of Channel.open) c.onmessage?.({ data: { path: '/api/batches', from: 'another window' } }); });
  const work = () => { const r = queue.find((q) => !q.answer && !q.fault); if (r) try { r.answer = r.work(); } catch (e) { r.fault = (e as Error).message; } };
  const arrive = (r: Asked, lost: boolean) => act(async () => { queue.splice(queue.indexOf(r), 1); if (r.answer && !lost) r.ok(r.answer); else r.no(new Error(r.fault ?? 'no answer')); });
  const story: string[] = [];

  /** He ticked, or unticked, what may be deleted: it is for the list on the screen. */
  const wish = () => document.querySelector<HTMLInputElement>('[data-testid="would-delete"] input');
  const said = (b: Element) => { if (b !== wish()) return; const n = /\(after B-(\d+)\)/.exec(document.body.textContent ?? ''); if (!n) return; const { token } = answers.get(Number(n[1]))!; if (wish()!.checked) { yes.add(token); count('said yes'); } else yes.delete(token); };

  const holds = () => {
    const where = story.join(' | '); const body = document.body.textContent ?? '';
    const shown = /\(after B-(\d+)\)/.exec(body); const pills = [...document.querySelectorAll('td .pill')].map((p) => p.textContent);
    const steps = ['Stop the server first', 'Stop the server.', 'Delete on the server', COPY].some((t) => body.includes(t)); const right = /identical to your working copy\./.test(body); const rightThen = body.includes('identical to your working copy at that moment');
    // F-350: the all-clear of an empty list, and what the checks and the headings sum up
    const heads = [...document.querySelectorAll('.exp h2')].map((h) => h.textContent ?? ''); const empty = /No server file ha[sd] changed/.test(body) || heads.some((h) => h.includes('Nothing to copy'));
    const sums = /\d to fix|Files match History|Nothing was changed outside/.test(body) || heads.some((h) => /\d files?\b/.test(h)) || [...document.querySelectorAll('.exp-check .pill')].some((p) => p.textContent === 'OK');
    const tells = empty || sums || steps || right || rightThen || pills.some((p) => ['Replace', 'New file', 'Delete'].includes(p!));
    if (!shown) { expect(tells, where).toBe(false); return; }
    const a = answers.get(Number(shown[1]))!;
    if (tells) expect(Number(shown[1]), `${where}: it tells him what is right or what to do, from an answer that is older than the last word that something changed`).toBeGreaterThanOrEqual(known);
    if (steps || right || rightThen) { expect([a.latest?.current, a.blocked], `${where}: steps of a folder that is not right`).toEqual([true, false]); count('told what to do'); }
    if (steps || pills.includes('Delete')) expect(yes.has(a.token), `${where}: it tells him to delete a file, and he did not say that he wants that`).toBe(true);
    if (empty) { expect(a.files, `${where}: it says that nothing changed`).toEqual([]); count('told that nothing changed'); }
    if (a.blocked) expect(pills, where).not.toContain('Delete'); // the file that has to be put right first is the one on the list to delete
  };

  holds();
  for (const s of steps) {
    if (s.do === 'save') { if (content !== s.content) { content = s.content; at++; } story.push(`saved ${content}${s.told ? ', told' : ''}`); if (s.told) told(); }
    else if (s.do === 'by hand') { if (outside !== s.there) { outside = s.there; at++; } story.push(`${s.there ? 'a file put' : 'no file'} outside Studio`); }
    else if (s.do === 'other window copied') { if (folder) { onServer = (folder as Folder).content; folder = null; at++; told(); story.push('another window marked the folder'); } }
    else if (s.do === 'told') { story.push('told'); told(); }
    else if (s.do === 'away') { story.push('away'); act(() => { window.dispatchEvent(new Event('blur')); }); }
    else if (s.do === 'back') { story.push('away and back'); act(() => { window.dispatchEvent(new Event('blur')); }); known = at; act(() => { window.dispatchEvent(new Event('focus')); }); }
    else if (s.do === 'work') { work(); story.push('Studio works'); }
    else if (s.do === 'arrive') { const done = queue.filter((q) => q.answer || q.fault); if (done.length) { const r = done[s.which % done.length]!; story.push(`${s.lost ? 'no answer to' : 'answer to'} ${r.what}`); await arrive(r, s.lost); } }
    else {
      const can = [...screen.queryAllByRole('checkbox'), ...screen.queryAllByRole('button', { name: /^(Check again|Make a new folder|Make the export folder|I've copied them|Yes, all of it|No, or only part of it|Go back|List everything since the start)$/ })].filter((b) => !(b as HTMLButtonElement).disabled);
      if (can.length) { const b = can[s.which % can.length]!; story.push(`pressed ${b.textContent || 'the tick'}`); if (/^I've|^Yes/.test(b.textContent!) && screen.queryByTestId('checking-again')) count('marked during a check'); await act(async () => { fireEvent.click(b); }); said(b); }
    }
    holds();
  }
  // everything answered: the screen is never left waiting, and shows the truth
  for (let i = 0; queue.length && i < 20; i++) { work(); await arrive(queue[0]!, false); holds(); }
  expect(queue, story.join(' | ')).toEqual([]); expect(screen.queryByTestId('checking-again'), story.join(' | ')).toBeNull(); expect(document.body.textContent).not.toContain('Checking…');
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Check again' })); }); work(); await arrive(queue[0]!, false); known = at; holds();
  if (wish() && !wish()!.checked) { expect(document.body.textContent, story.join(' | ')).not.toContain(COPY); await act(async () => { fireEvent.click(wish()!); }); said(wish()!); holds(); }
  expect(document.body.textContent!.includes(COPY), story.join(' | ')).toBe(!!folder && (folder as Folder).content === content && !outside);
  expect(/No server file ha[sd] changed since you last copied\./.test(document.body.textContent!), story.join(' | ')).toBe(onServer === content && !outside);
  expect(/was changed outside Studio, so it is not on this list yet\./.test(document.body.textContent!), story.join(' | ')).toBe(onServer === content && outside);
  view.unmount();
}

const mark: Step[] = [{ do: 'work' }, { do: 'arrive', which: 0, lost: false }, { do: 'press', which: 0 }, { do: 'press', which: 3 }, { do: 'work' }, { do: 'arrive', which: 0, lost: false }];
it('in any order of saves, checks, answers and his own clicks, nothing old is called right and nothing old tells him to copy or delete', { timeout: 120_000 }, async () => {
  await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 10, maxLength: 30 }), async (steps) => { try { await play([...mark, ...steps]); } finally { cleanup(); Channel.open = []; } }), params(60));
  // the orders really met what they are for
  for (const what of ['said yes', 'made', 'marked', 'told what to do', 'told that nothing changed', 'marked during a check']) expect(did.get(what) ?? 0, what).toBeGreaterThan(0);
});
