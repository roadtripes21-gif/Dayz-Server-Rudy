// @vitest-environment jsdom
// The Proposals screen in random orders (approved by the owner, 24 Dec 2026). Each order clicks around at random: ticks, types, saves, rejects, makes again, filters and
// approves, while proposals change in another window and some answers fail. What is approved must be what the row showed, and a number typed must never disappear unless it
// was saved or dropped, or he was told that it could not be saved any more. Real screen, SYNTHETIC proposals, and a stand-in for the service that keeps to the service's own rules (revision, conflicts, out of date).
// More orders:  PROPERTY_SEED=<number> PROPERTY_RUNS=<orders> npx vitest run packages/ui/test/proposals-orders.test.tsx  (the same seed gives the same orders again; PowerShell: see the project-conventions skill).
import { describe, it, expect, afterEach } from 'vitest';
import fc from 'fast-check';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import './wait';
import { params } from '../../core/test/property-helpers';
import { ApiFailure, type Proposal, type StudioApi } from '../src/api';
import { ProposalsScreen } from '../src/proposals/ProposalsScreen';
import { getLeaveGuard } from '../src/shell/leaveGuard';
import { fakeApi } from './fixtures';
import { priceProposal, sellProposal, typesProposal } from './proposal-fixtures';

type Box = 'nominal' | 'min';
const BOXES: Box[] = ['nominal', 'min'];
type Call = 'list' | 'approve' | 'apply' | 'change' | 'create' | 'reject';
type Press = 'Save change' | 'Use the computed min' | 'Reject' | 'Make it again' | 'Drop what I typed' | 'Show it' | 'Approve' | 'Close';
type Step = { do: 'focus' | 'tick' | 'filter'; at: number } | { do: 'confirm' } | { do: 'type'; box: Box; text: string } | { do: 'press'; what: Press; twice: boolean }
  | { do: 'changed elsewhere'; at: number; nominal: number; min: number | null } | { do: 'approved elsewhere' | 'saved elsewhere' | 'rejected elsewhere' | 'file changed elsewhere'; at: number } | { do: 'new elsewhere'; at: number; nominal: number }
  | { do: 'next answer fails'; call: Call; done: boolean };
const press = (what: Press) => fc.record({ do: fc.constant('press' as const), what: fc.constant(what), twice: fc.boolean() });
const at = <T extends string>(what: T) => fc.record({ do: fc.constant(what), at: fc.nat(30) });
const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 4, arbitrary: at('focus') }, { weight: 4, arbitrary: at('tick') }, { weight: 2, arbitrary: at('filter') }, { weight: 2, arbitrary: fc.record({ do: fc.constant('confirm' as const) }) },
  { weight: 7, arbitrary: fc.record({ do: fc.constant('type' as const), box: fc.constantFrom(...BOXES), text: fc.constantFrom('5', '25', '30', '45', '60', '', 'x') }) },
  { weight: 3, arbitrary: press('Save change') }, { weight: 1, arbitrary: press('Use the computed min') }, { weight: 1, arbitrary: press('Reject') }, { weight: 3, arbitrary: press('Make it again') },
  { weight: 1, arbitrary: press('Drop what I typed') }, { weight: 1, arbitrary: press('Show it') }, { weight: 5, arbitrary: press('Approve') }, { weight: 1, arbitrary: press('Close') },
  { weight: 3, arbitrary: fc.record({ do: fc.constant('changed elsewhere' as const), at: fc.nat(30), nominal: fc.constantFrom(30, 45, 60), min: fc.option(fc.constantFrom(5, 25), { nil: null }) }) },
  { weight: 1, arbitrary: at('approved elsewhere') }, { weight: 1, arbitrary: at('saved elsewhere') }, { weight: 1, arbitrary: at('rejected elsewhere') }, { weight: 1, arbitrary: at('file changed elsewhere') },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('new elsewhere' as const), at: fc.nat(30), nominal: fc.constantFrom(30, 45, 60) }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('next answer fails' as const), call: fc.constantFrom<Call>('list', 'approve', 'apply', 'change', 'create', 'reject'), done: fc.boolean() }) },
);
const order = fc.array(step, { minLength: 30, maxLength: 30 });
const ORDERS = 150; // the ones written out at the end come on top

/** One proposal as the service holds it. `min` null: worked out from the nominal. */
interface Held { id: string; kind: 'types' | 'sell' | 'price'; item: string; was: [number, number]; nominal: number; min: number | null; status: Proposal['status']; confirmed: boolean }
const computed = (p: Held) => Math.min(p.nominal, Math.ceil((p.was[1] * p.nominal) / p.was[0]));
const minOf = (p: Held) => p.min ?? computed(p);
/** The new numbers of a proposal, as its row has to show them. */
const numbers = (p: Held): string[] => (p.kind === 'types' ? [p.nominal, minOf(p)] : p.kind === 'sell' ? [p.nominal] : [p.nominal, p.nominal]).map(String);
/** What the owner asked for, in the service's own form: enough to make the proposal again. */
const request = (p: Held): Proposal['request'] => (p.kind === 'types' ? { kind: 'types', file: 'server-copy/db/types.xml', name: p.item, nominal: p.nominal, ...(p.min === null ? {} : { min: p.min }) }
  : p.kind === 'sell' ? { kind: 'market-item-sell', className: p.item, value: p.nominal } : { kind: 'market-price', className: p.item, price: p.nominal });
const live = (p: Held) => p.status === 'pending' || p.status === 'approved';

/** The service's side. `api` is all the screen gets; the rest is what happens in another window. */
function service() {
  const file = new Map<string, [number, number]>([['Ratio', [15, 10]], ['Big', [100, 50]], ['demo_carbine_02', [1, 1]], ['demo_smg_01', [400, 400]]]);
  const held: Held[] = []; const log: { what: 'approve' | 'apply'; id: string; confirm: boolean; numbers: string[] }[] = [];
  const fails = new Map<Call, boolean>(); let batches = 0;
  const add = (kind: Held['kind'], item: string, nominal: number, min: number | null = null) => { const p: Held = { id: `P-${String(held.length + 1).padStart(4, '0')}`, kind, item, was: file.get(item)!, nominal, min, status: 'pending', confirmed: false }; held.push(p); return p; };
  const clash = (p: Held) => (live(p) ? held.filter((o) => o !== p && live(o) && o.kind === p.kind && o.item === p.item).map((o) => o.id) : []);
  /** Made from what the proposal would do, and nothing else, so an old one can come back. */
  const revision = (p: Held) => `r-${numbers(p).join('-')}-${p.min === null ? 'computed' : 'own'}`;
  const view = (p: Held): Proposal => {
    const o = { status: p.status, confirmed: p.confirmed, revision: revision(p), conflictsWith: clash(p), request: request(p) };
    if (p.kind === 'price') return priceProposal(p.id, p.item, p.was[0], p.nominal, o);
    if (p.kind === 'sell') { const v = sellProposal(p.id, p.item, o); v.preview.fields[0]!.after = p.nominal; return v; }
    const v = typesProposal(p.id, p.item, [p.was[0], p.nominal], [p.was[1], minOf(p)], o);
    Object.assign(v.preview.minInfo!, { minComputed: computed(p), overridden: p.min !== null && p.min !== computed(p) });
    return v;
  };
  const find = (id: string) => held.find((p) => p.id === id)!;
  const no = (text: string): never => { throw new ApiFailure(text, undefined, undefined, 'refused'); };
  const lost = (): never => { throw new Error('Studio could not be reached.'); };
  /** `done`: the service did it, and only the answer is lost. */
  const answer = async <T,>(call: Call, fn: () => T): Promise<T> => {
    const fail = fails.get(call); fails.delete(call);
    if (fail === false) lost();
    const v = fn(); if (fail) { heard.unheard(call, v); lost(); }
    return v;
  };
  const seen = (p: Held, r: string | undefined) => { if (p.status !== 'pending') no(`${p.id} is ${p.status}.`); if (r !== revision(p)) no(`${p.id} was changed after you looked at it.`); };
  /** Everything else that was made from this file is out of date. */
  const wrote = (types: boolean) => { for (const p of held) if (live(p) && (p.kind === 'types') === types) p.status = 'stale'; };
  const save = (done: Held[]) => {
    for (const p of done) { file.set(p.item, p.kind === 'types' ? [p.nominal, minOf(p)] : [p.nominal, p.nominal]); p.status = 'applied'; }
    for (const types of [true, false]) if (done.some((p) => (p.kind === 'types') === types)) wrote(types);
  };
  const heard: { list: (l: Proposal[]) => void; asked: (id: string, body: Record<string, unknown>) => void; rejected: (id: string) => void; again: (r: Proposal['request']) => void; changed: (p: Proposal) => void; made: (p: Proposal) => void; unheard: (call: Call, v: unknown) => void } = { list: () => {}, asked: () => {}, rejected: () => {}, again: () => {}, changed: () => {}, made: () => {}, unheard: () => {} };
  const api: StudioApi = {
    ...fakeApi(),
    listProposals: () => answer('list', () => held.map(view)).then((l) => { heard.list(structuredClone(l)); return l; }),
    getOpenProposalCount: async () => held.filter(live).length,
    approveProposal: (id, confirm, r) => answer('approve', () => {
      const p = find(id); seen(p, r);
      if (clash(p).length) no(`${id} changes the same value as ${clash(p).join(', ')}.`);
      if (p.kind === 'sell' && !confirm) no(`${id} needs your confirmation.`);
      p.status = 'approved'; p.confirmed = !!confirm; log.push({ what: 'approve', id, confirm: !!confirm, numbers: numbers(p) });
      return view(p);
    }),
    rejectProposal: (id) => { heard.rejected(id); return answer('reject', () => { const p = find(id); if (p.status === 'applied' || p.status === 'rejected') no(`${id} is ${p.status}.`); p.status = 'rejected'; return view(p); }); },
    changeProposal: (id, body, r) => { heard.asked(id, body); return answer('change', () => {
      const p = find(id); seen(p, r);
      const next = { ...p, nominal: (body.nominal as number | undefined) ?? p.nominal, min: 'min' in body ? (body.min as number) : 'nominal' in body ? null : p.min };
      if (next.nominal < 1 || minOf(next) > next.nominal) no('The min cannot be above the nominal.');
      Object.assign(p, next); return view(p);
    }).then((p) => { heard.changed(structuredClone(p)); return p; }); },
    createProposal: (r) => { heard.again(r); return answer('create', () => view(r.kind === 'types' ? add('types', r.name as string, r.nominal as number, (r.min as number | undefined) ?? null)
      : r.kind === 'market-item-sell' ? add('sell', r.className as string, r.value as number) : add('price', r.className as string, r.price as number)))
      .then((p) => { heard.made(structuredClone(p)); return p; }); },
    applyBatch: (ids) => answer('apply', () => {
      for (const id of ids) { const p = find(id); if (p.status !== 'approved') no(`${id} is ${p.status}; only approved proposals can be applied.`); if (clash(p).length) no(`${id} clashes.`); }
      const done = ids.map(find);
      for (const p of done) log.push({ what: 'apply', id: p.id, confirm: p.confirmed, numbers: numbers(p) });
      save(done);
      const batch = `B-${String(++batches).padStart(4, '0')}`;
      return { batch, commit: 'abc', tags: { before: `studio/${batch}-before`, after: `studio/${batch}-after` }, snapshotsVerified: true };
    }),
  };
  return { api, held, log, fails, heard, add, wrote, save, clash, file };
}

const all = <T extends Element>(css: string) => [...document.querySelectorAll<T>(css)];
const button = (name: RegExp, within = '') => all<HTMLButtonElement>(`${within} button`).find((b) => name.test(b.textContent ?? '') && !b.disabled);
const RIGHT = 'aside[aria-label="Advisor"]';
const PRESS: Record<Press, RegExp> = { 'Save change': /^Save change$/, 'Use the computed min': /^Use the computed min$/, Reject: /^(Reject this proposal|Discard)$/, 'Make it again': /^Make it again$/, 'Drop what I typed': /^Drop what I typed$/, 'Show it': /^Show it$/, Approve: /^Approve \d+ selected$/, Close: /^Close$/ };
/** One thing done on the screen, and then everything it set going. */
const doIt = (fn: () => void) => act(async () => { fn(); await new Promise((r) => setTimeout(r)); });

/** What the orders did together: a random test that never saves, or never has a second window, would prove nothing. */
const did = new Map<string, number>();
const count = (what: string) => did.set(what, (did.get(what) ?? 0) + 1);

async function play(steps: Step[]): Promise<void> {
  const s = service();
  s.add('types', 'Ratio', 30); s.add('types', 'Big', 60); s.add('sell', 'demo_carbine_02', 257); s.add('price', 'demo_smg_01', 520); s.add('types', 'Big', 45);
  const story: string[] = [];
  // --- what the owner knows: only what the screen was given, what he saw in the rows, and what he typed ---
  let given = new Map<string, Proposal>();
  const typed = new Map<string, Partial<Record<Box, string>>>();
  const inRow = new Map<string, string[]>(); // the numbers he saw last, in its row or on the right
  const confirmedFor = new Map<string, string>(); // the numbers his tick was for
  const lookAgain = new Set<string>(); // changed after he saw them: never approved until he ticks them himself
  const sawTicked = new Set<string>(); // ticked when he saw its row last, and it could be ticked ever since: the only hidden rows Approve may take along (F-293)
  const tookOff = new Set<string>(); // he took the tick away himself: never approved until he puts it back
  const knew = new Map<string, Record<Box, string>>(); // changed while he had a number typed: the numbers he knew before that (X-4)
  // since the last list: changed in another window; his own save, of which the answer was lost, whether the service did it or not; rejected by himself (false: he typed on after that)
  const elsewhere = new Set<string>(), lostSave = new Set<string>(), savedUnheard = new Set<string>(); const rejectedHere = new Map<string, boolean>();
  const cause = new Map<string, 'own' | 'other' | 'unclear'>(); // of the last change to a proposal he was typing in
  let told: { id: string; how: string[]; not: string; numbers: string[] }[] = []; // the messages about numbers that can no longer be saved (F-294), until he closes them
  /** What the screen asks of the service wrongly. The screen shows any error from there as a red message, so it is kept here and thrown by the next check. */
  const wrong: string[] = [];
  let sending: Press | '' = '', pressedAt = '';
  const saved = (p: Proposal, b: Box) => String(b === 'nominal' ? p.preview.minInfo!.nominalAfter : p.preview.minInfo!.minProposed);
  const open = () => [...given.values()].filter((p) => ['pending', 'approved', 'stale'].includes(p.status));
  /** A box holds something that is not saved only while it differs from the saved number. */
  const unsaved = (id: string) => { const t = typed.get(id); const p = given.get(id); return p ? BOXES.filter((b) => t?.[b] !== undefined && t[b] !== saved(p, b)) : []; };
  const tidy = (id: string) => { const left = unsaved(id); typed.set(id, Object.fromEntries(left.map((b) => [b, typed.get(id)![b]!]))); };
  const forget = (id: string) => { typed.delete(id); knew.delete(id); };
  s.heard.list = (list) => {
    const before = given; const waiting = new Map([...typed.keys()].map((id) => [id, unsaved(id)])); given = new Map(list.map((p) => [p.id, p]));
    for (const p of list) {
      const old = before.get(p.id); const other = !!old && old.revision !== p.revision; const again = lookAgain.has(p.id);
      if (other) lookAgain.add(p.id);
      if (!waiting.get(p.id)?.length) continue;
      if (['pending', 'approved', 'stale'].includes(p.status)) {
        tidy(p.id);
        if (!unsaved(p.id).length) { forget(p.id); continue; } // the very number he typed was saved
        if (other) {
          if (!again || !knew.has(p.id)) knew.set(p.id, { nominal: saved(old, 'nominal'), min: saved(old, 'min') });
          cause.set(p.id, !lostSave.has(p.id) ? 'other' : savedUnheard.has(p.id) && !elsewhere.has(p.id) ? 'own' : 'unclear');
          count('a typed number was kept while the proposal changed');
        }
        continue;
      }
      // it left the list. A box he only emptied holds no number, and what he rejected himself with the number in the box needs no message
      const t = typed.get(p.id)!; const numbers = waiting.get(p.id)!.filter((b) => t[b] && !(p.status === 'applied' && t[b] === saved(p, b))).map((b) => `${b} ${t[b]}`);
      if (numbers.length && !(p.status === 'rejected' && rejectedHere.get(p.id))) {
        const own = rejectedHere.has(p.id);
        told.push({ id: p.id, numbers, how: p.status === 'applied' ? ['approved and saved', `nominal ${saved(p, 'nominal')} and min ${saved(p, 'min')}`] : own ? ['was rejected'] : ['was rejected in another window'], not: p.status === 'applied' || own ? 'in another window' : 'approved' });
        count(`told that a typed number was not saved: ${p.status}`);
      }
      forget(p.id);
    }
    elsewhere.clear(); lostSave.clear(); savedUnheard.clear(); rejectedHere.clear();
  };
  s.heard.unheard = (call, v) => { if (call === 'change') savedUnheard.add((v as Proposal).id); };
  // what is sent is what he typed: the boxes he changed and nothing else, or for the computed min the nominal alone
  s.heard.asked = (id, body) => {
    if (s.fails.has('change')) lostSave.add(id);
    const p = given.get(id)!; const left = sending === 'Use the computed min' ? (['nominal'] as Box[]) : unsaved(id);
    const should = Object.fromEntries(left.map((b) => [b, Number(unsaved(id).includes(b) ? typed.get(id)![b] : saved(p, b))]));
    if (left.some((b) => unsaved(id).includes(b) && !/^\d+$/.test(typed.get(id)![b]!))) wrong.push(`"${sending}" for ${id} sent a box that holds no whole number: ${JSON.stringify(typed.get(id))}`);
    if (id !== pressedAt || (sending !== 'Save change' && sending !== 'Use the computed min') || JSON.stringify(Object.entries(body).sort()) !== JSON.stringify(Object.entries(should).sort())) wrong.push(`"${sending}" for ${id} sent ${JSON.stringify(body)}, not ${JSON.stringify(should)}`);
  };
  s.heard.changed = (p) => { forget(p.id); given.set(p.id, p); count('saved a typed number'); };
  s.heard.rejected = (id) => { rejectedHere.set(id, true); if (id !== pressedAt || (sending !== 'Reject' && sending !== 'Make it again')) wrong.push(`"${sending}" at ${pressedAt} rejected ${id}`); };
  s.heard.again = (r) => { const was = given.get(pressedAt)!.request; if (sending !== 'Make it again' || JSON.stringify(r) !== JSON.stringify(was)) wrong.push(`"${sending}" at ${pressedAt} asked for ${JSON.stringify(r)}, not ${JSON.stringify(was)}`); };
  s.heard.made = (p) => { // the new one is on the screen at once, and what he typed moves to it: the boxes he typed in and no other (F-296)
    const left = unsaved(pressedAt); const t = typed.get(pressedAt); given.set(p.id, p); forget(pressedAt);
    if (left.length) { typed.set(p.id, { ...t }); tidy(p.id); count('typed numbers went along with "Make it again"'); }
  };

  const idOf = (e: Element) => e.getAttribute('data-testid')!.replace('proposal-', '');
  const rows = () => all<HTMLTableRowElement>('[data-testid^="proposal-P"]');
  const tickOf = (row: Element) => row.querySelector<HTMLInputElement>('input[type=checkbox]')!;
  const focus = () => /^P-\d{4}/.exec(document.querySelector(`${RIGHT} .card .sub`)?.textContent ?? '')?.[0] ?? '';
  const boxes = () => all<HTMLInputElement>(`${RIGHT} .fields input`);
  const confirmTick = () => document.querySelector<HTMLInputElement>(`${RIGHT} label.confirm input`);
  const shown = (p: Proposal) => p.preview.fields.map((f) => String(f.after));
  const approve = () => all<HTMLButtonElement>('.foot button').find((b) => PRESS.Approve.test(b.textContent!))!;
  /** The number on the button. */
  const counted = () => Number(/\d+/.exec(approve().textContent!)![0]);

  /** What must be true after every step. */
  const check = () => {
    const at = story.join(' | ');
    expect(wrong, at).toEqual([]);
    const look = (id: string, text: Element) => {
      const now = [...text.textContent!.matchAll(/→ ([^,]+)/g)].map((m) => m[1]!.replace('%', '').trim());
      expect(now, `${at}: the numbers shown for ${id}`).toEqual(shown(given.get(id)!)); inRow.set(id, now);
    };
    const item = (id: string, text: Element) => expect(text.textContent, `${at}: the item shown for ${id}`).toBe(s.held.find((h) => h.id === id)!.item);
    const p = given.get(focus());
    if (p) {
      item(p.id, document.querySelector(`${RIGHT} .ptitle`)!);
      look(p.id, document.querySelector(`${RIGHT} .pchange`)!);
      expect([...document.querySelector(`${RIGHT} [data-testid="exact-change"]`)!.textContent!.matchAll(/new: (\d+)/g)].map((m) => m[1]), `${at}: the exact change of ${p.id}`).toEqual(shown(p));
    }
    for (const r of rows()) {
      const id = idOf(r); const tick = tickOf(r); item(id, r.cells[1]!); look(id, r.cells[3]!); if (tick.checked) sawTicked.add(id); else sawTicked.delete(id);
      if (lookAgain.has(id) || tookOff.has(id)) expect(tick.checked, `${at}: ${id} is ticked, though ${lookAgain.has(id) ? 'it changed after he looked' : 'he took the tick away'}`).toBe(false);
      expect(r.cells[5]!.textContent === 'Changed, look again', `${at}: the label of ${id}`).toBe(lookAgain.has(id) && !tick.disabled);
    }
    // the button counts what he saw ticked and nothing else, also behind a filter: a hidden row can lose its tick, but never get one (F-293)
    const canBeTicked = (o: Proposal) => (o.status === 'pending' || o.status === 'approved') && !o.conflictsWith.length && !lookAgain.has(o.id);
    for (const id of sawTicked) if (!canBeTicked(given.get(id)!)) sawTicked.delete(id);
    expect(counted(), `${at}: the number on the button`).toBe(sawTicked.size);
    // Approve waits for a typed number, also for one behind the filter, unless he took that row out himself or has to look at it again (both are said below the list)
    const waits = open().filter((o) => canBeTicked(o) && !tookOff.has(o.id) && unsaved(o.id).length); const toConfirm = [...sawTicked].map((id) => given.get(id)!).filter((o) => o.status === 'pending' && o.requiresConfirmation && confirmedFor.get(o.id) !== shown(o).join());
    expect(approve().disabled, `${at}: Approve cannot be pressed`).toBe(!sawTicked.size || waits.length > 0 || toConfirm.length > 0);
    expect(!!document.querySelector('.selected-line')!.textContent!.includes('has a number you typed but did not save'), `${at}: the line below the list names a typed number`).toBe(waits.length > 0);
    expect(!!document.querySelector('[data-testid="look-again"]'), `${at}: the line below the list says that something changed`).toBe(open().some((o) => lookAgain.has(o.id) && o.status !== 'stale' && !o.conflictsWith.length));
    const messages = all('[data-testid="typed-gone"]').map((m) => m.textContent!);
    expect(messages.length, `${at}: messages about numbers that cannot be saved any more: ${messages.join(' / ')}`).toBe(told.length);
    for (const [i, m] of told.entries()) { for (const part of [m.id, ...m.how, ...m.numbers]) expect(messages[i], at).toContain(part); expect(messages[i], at).not.toContain(m.not); }
    if (p?.kind === 'types') {
      const left = unsaved(p.id);
      if (p.status === 'pending') expect(boxes().map((b) => b.value), `${at}: the boxes of ${p.id}`).toEqual(BOXES.map((b) => (left.includes(b) ? typed.get(p.id)![b]! : saved(p, b))));
      else {
        const note = document.querySelector('[data-testid="typed-not-saved"]')?.textContent ?? '';
        expect(!!note, `${at}: what he typed for ${p.id} is still there`).toBe(left.length > 0);
        for (const b of left) expect(note, at).toContain(`${b} ${typed.get(p.id)![b] || '(empty)'}`);
      }
      // changed while he had a number typed: said next to the boxes, with what it was and what it is now, until the number is saved or dropped (X-4)
      const before = left.length ? knew.get(p.id) : undefined; const text = document.querySelector('[data-testid="changed-note"], [data-testid="typed-not-saved"]')?.textContent ?? '';
      if (p.status === 'pending') expect(!!text, `${at}: the note about the change of ${p.id}`).toBe(!!before);
      expect(/Changed in another window|Your earlier change/.test(text), `${at}: the note of ${p.id} names the change`).toBe(!!before);
      if (before) {
        const moved = BOXES.filter((b) => before[b] !== saved(p, b));
        for (const part of [...moved.map((b) => `${b} ${before[b]} to ${saved(p, b)}`), ...left.map((b) => `${b} ${typed.get(p.id)![b] || '(empty)'}`), ...(moved.length ? [] : ['the same as before'])]) expect(text, at).toContain(part);
        if (p.status === 'pending') expect(text.includes('Look again before you approve.'), `${at}: the note of ${p.id} asks him to look`).toBe(lookAgain.has(p.id));
        const why = cause.get(p.id); if (why !== 'unclear') expect(text, `${at}: who changed ${p.id}`).toContain(why === 'own' ? 'Your earlier change was saved after all' : 'Changed in another window');
      }
    }
    const tick = confirmTick();
    if (tick) expect(tick.checked, `${at}: the confirmation of ${p!.id}`).toBe(confirmedFor.get(p!.id) === shown(p!).join());
    // leaving asks first exactly while a typed number is not saved
    expect(getLeaveGuard()?.dirty() ?? false, `${at}: leaving asks first`).toBe(open().some((o) => unsaved(o.id).length));
  };

  render(<ProposalsScreen api={s.api} />);
  await doIt(() => {}); check();
  for (const x of steps) {
    const pick = <T,>(from: T[]): T | undefined => ('at' in x && from.length ? from[x.at % from.length] : undefined);
    if (x.do === 'focus' || x.do === 'tick') {
      const row = pick(rows()); if (!row) continue;
      if (x.do === 'focus') await doIt(() => fireEvent.click(row.querySelector('button')!));
      else { if (tickOf(row).disabled) continue; await doIt(() => fireEvent.click(tickOf(row))); lookAgain.delete(idOf(row)); if (tickOf(row).checked) tookOff.delete(idOf(row)); else tookOff.add(idOf(row)); }
      story.push(`${x.do} ${idOf(row)}`);
    } else if (x.do === 'filter') {
      const chip = pick(all('[aria-label="Filter proposals"] button')); if (!chip) continue;
      await doIt(() => fireEvent.click(chip)); story.push(`filter ${chip.textContent}`);
    } else if (x.do === 'confirm') {
      const tick = confirmTick(); const id = focus(); if (!tick) continue;
      const on = !tick.checked; await doIt(() => fireEvent.click(tick)); story.push(`confirm ${id} ${on}`);
      if (on) confirmedFor.set(id, shown(given.get(id)!).join()); else confirmedFor.delete(id);
    } else if (x.do === 'type') {
      const box = boxes()[BOXES.indexOf(x.box)]; const id = focus(); if (!box) continue;
      if (rejectedHere.has(id) && box.value !== x.text) rejectedHere.set(id, false);
      await doIt(() => fireEvent.change(box, { target: { value: x.text } }));
      typed.set(id, { ...typed.get(id), [x.box]: x.text }); tidy(id); if (!unsaved(id).length) forget(id); story.push(`type ${x.box} "${x.text}" for ${id}`); count('typed');
    } else if (x.do === 'press') {
      const b = button(PRESS[x.what], x.what === 'Approve' || x.what === 'Show it' ? '.foot' : x.what === 'Close' ? '[data-testid="typed-gone"]' : RIGHT); if (!b) continue;
      const id = focus(); const seen = new Map(inRow); const from = s.log.length; const ticked = new Set(sawTicked); const visible = new Map(rows().map((r) => [idOf(r), tickOf(r).checked]));
      const waiting = new Set(open().filter((p) => unsaved(p.id).length).map((p) => p.id)); const again = new Set(lookAgain); const known = new Map([...given].map(([i, p]) => [i, shown(p)])); const onButton = counted();
      pressedAt = id; sending = x.what; story.push(`${x.what}${x.twice ? ' (twice)' : ''} at ${id}`);
      await doIt(() => { fireEvent.click(b); if (x.twice) fireEvent.click(b); });
      sending = '';
      if (x.what === 'Drop what I typed') forget(id);
      if (x.what === 'Close') { told = told.slice(1); count('closed a message'); }
      const at = story.join(' | ');
      if (x.what !== 'Approve') expect(s.log.length, `${at}: only Approve approves`).toBe(from);
      for (const l of s.log.slice(from)) {
        const what = `${at}: ${l.what} ${l.id}`;
        expect(known.get(l.id), `${what}, but that is not what this screen was told of it`).toEqual(l.numbers);
        expect(waiting.has(l.id), `${what}, with a number typed and not saved`).toBe(false);
        expect(again.has(l.id), `${what}, but it changed after he looked`).toBe(false);
        expect(tookOff.has(l.id), `${what}, but he took the tick away`).toBe(false);
        if (visible.has(l.id)) expect(visible.get(l.id), `${what}, but it was not ticked`).toBe(true);
        else { expect(ticked.has(l.id), `${what}, hidden by the filter, and he never saw it ticked`).toBe(true); count('approved from behind the filter, seen ticked before'); }
        expect(seen.get(l.id), `${what}, but its row showed something else`).toEqual(l.numbers);
        if (l.what === 'approve' && l.confirm) expect(confirmedFor.get(l.id), `${what}, confirmed for another number`).toBe(l.numbers.join());
        count(l.what === 'apply' ? 'approved and saved' : 'approved');
      }
      const applied = s.log.slice(from).filter((l) => l.what === 'apply').map((l) => l.id);
      expect(new Set(applied).size, at).toBe(applied.length);
      if (applied.length) expect(applied.length, `${at}: as many as the button said`).toBe(onButton);
      if (applied.length) expect(applied, `${at}: everything ticked goes together`).toEqual(expect.arrayContaining([...visible].filter(([, on]) => on).map(([i]) => i)));
    } else if (x.do === 'next answer fails') { s.fails.set(x.call, x.done); story.push(`next ${x.call} fails${x.done ? ' after it was done' : ''}`); continue; }
    else if (x.do === 'file changed elsewhere') { const p = pick(s.held)!; s.file.set(p.item, [p.was[0] + 1, p.was[1]]); s.wrote(p.kind === 'types'); story.push(`the file of ${p.id} changed elsewhere`); continue; }
    else if (x.do === 'new elsewhere') { const [kind, item] = pick([['types', 'Ratio'], ['types', 'Big'], ['price', 'demo_smg_01'], ['sell', 'demo_carbine_02']] as const)!; story.push(`${s.add(kind, item, x.nominal).id} made elsewhere`); continue; }
    else if (x.do === 'changed elsewhere' || x.do === 'approved elsewhere' || x.do === 'saved elsewhere' || x.do === 'rejected elsewhere') {
      const p = pick(s.held.filter((h) => h.status === 'pending')); if (!p) continue;
      if (x.do === 'changed elsewhere') { p.nominal = x.nominal; p.min = p.kind === 'types' ? x.min : null; elsewhere.add(p.id); count('changed elsewhere'); } else if (x.do === 'rejected elsewhere') p.status = 'rejected'; else if (x.do === 'saved elsewhere') { if (s.clash(p).length) continue; s.save([p]); } else { p.status = 'approved'; p.confirmed = true; }
      story.push(`${p.id} ${x.do}${x.do === 'changed elsewhere' ? ` to ${numbers(p).join('/')}` : ''}`); continue; // the screen does not know yet
    }
    check();
  }
  // at the end the owner goes past every proposal: whatever he typed and did not save or drop is still there
  s.fails.clear();
  await doIt(() => fireEvent.click(button(/^All/, '[aria-label="Filter proposals"]')!));
  for (const r of rows()) { await doIt(() => fireEvent.click(r.querySelector('button')!)); story.push(`look at ${idOf(r)}`); expect(focus()).toBe(idOf(r)); check(); }
}

afterEach(cleanup);
describe('The Proposals screen in random orders', () => {
  it('approves only what the rows showed, and never loses a typed number without a word', async () => {
    const p = params(ORDERS); const now = (what: Press): Step => ({ do: 'press', what, twice: false }); const type = (box: Box, text: string): Step => ({ do: 'type', box, text }), nominal = (text: string) => type('nominal', text);
    const fails = (call: Call, done: boolean): Step => ({ do: 'next answer fails', call, done });
    const focus = (at: number): Step => ({ do: 'focus', at }), filter = (at: number): Step => ({ do: 'filter', at }); // filters: All, Economy, Pricing, Needs attention
    const changed = (at: number, nominal: number, min: number | null = null): Step => ({ do: 'changed elsewhere', at, nominal, min });
    const written: [Step[]][] = [
      // F-293 in one window: only what needs attention is shown, and one of the two proposals for Big is rejected. The other one leaves the list, and must not be ticked there
      [[filter(3), focus(0), now('Reject'), now('Approve')]],
      // F-293 at its worst: the other one for Big was rejected in another window, so his own save makes the row leave the list, with a min he never saw.
      // He did not click the row (it was open on the right by itself), or the right side would still show it
      [[{ do: 'rejected elsewhere', at: 4 }, filter(3), nominal('5'), now('Save change'), now('Approve')]],
      // X-4: he typed a number for Ratio, and it was changed in another window. He ticks it (Approve still waits), saves his number against the new version, and approves
      [[type('min', '25'), changed(0, 45, 30), focus(2), now('Reject'), focus(0), { do: 'tick', at: 0 }, now('Approve'), now('Save change'), now('Approve')]],
      // X-4 twice before he looks, and then he drops what he typed
      [[type('min', '25'), changed(0, 45, 30), now('Save change'), changed(0, 60, 5), now('Save change'), now('Drop what I typed')]],
      // F-296 (1), X-4 in one window: his save went through, but neither its answer nor the list came back. What he types next is kept
      [[nominal('5'), fails('change', true), fails('list', false), now('Save change'), nominal('25'), now('Save change'), now('Save change')]],
      // F-296 (2): made again, the list did not come, and the new one is changed in another window
      [[nominal('5'), { do: 'file changed elsewhere', at: 0 }, focus(3), now('Reject'), focus(0), fails('list', false), now('Make it again'), changed(1, 45), now('Reject')]],
      // the same, with a min typed: the nominal he did not touch follows the new proposal
      [[type('min', '25'), { do: 'file changed elsewhere', at: 0 }, focus(3), now('Reject'), focus(0), fails('list', false), now('Make it again'), changed(1, 45), now('Save change')]],
      // F-294: rejected, and approved and saved, in another window, with a number typed; the messages stay until he closes them
      [[type('min', '25'), { do: 'rejected elsewhere', at: 0 }, focus(3), now('Reject'), focus(0), nominal('45'), { do: 'saved elsewhere', at: 1 }, now('Reject'), now('Close'), now('Close')]],
      // two of them at once: the messages come in the order of the list, not in the order he typed (found by seed 31337)
      [[focus(1), nominal('25'), focus(0), { do: 'focus', at: 4 }, nominal('30'), focus(0), nominal('45'), { do: 'rejected elsewhere', at: 0 }, { do: 'rejected elsewhere', at: 3 }, focus(3), now('Reject')]],
      // rejected by himself, and neither that answer nor the list came: no message for the number he gave up, but one for a number he typed after that
      [[type('min', '25'), fails('reject', true), fails('list', false), now('Reject'), focus(1), now('Reject')]],
      [[type('min', '25'), fails('reject', true), fails('list', false), now('Reject'), type('min', '30'), now('Save change')]],
      // a price made and approved in another window, and the screen does not know of it yet: Approve must leave it alone
      [[focus(3), now('Reject'), { do: 'new elsewhere', at: 2, nominal: 45 }, { do: 'approved elsewhere', at: 4 }, now('Approve')]],
      // a sell percentage he confirmed on the right but did not tick, and then hid: Approve must leave it alone
      [[focus(2), { do: 'confirm' }, filter(1), now('Approve')]],
      // a price made again asks for the same price
      [[{ do: 'file changed elsewhere', at: 3 }, now('Reject'), focus(2), now('Make it again')]],
      // "Use the computed min" sends the nominal he typed, and nothing at all while that box is empty
      [[type('min', '5'), now('Save change'), nominal(''), now('Use the computed min'), nominal('25'), now('Use the computed min')]],
    ];
    await fc.assert(fc.asyncProperty(order, async (steps) => { try { await play(steps); } finally { cleanup(); } }), { seed: p.seed, numRuns: written.length + p.numRuns!, endOnFailure: p.endOnFailure, examples: written });
    if (process.env.PROPERTY_SEED || process.env.PROPERTY_RUNS) return;
    // with the fixed seed: the orders really did all of this
    expect([...did.keys()]).toEqual(expect.arrayContaining(['typed', 'saved a typed number', 'typed numbers went along with "Make it again"', 'approved', 'approved and saved', 'changed elsewhere', 'a typed number was kept while the proposal changed',
      'told that a typed number was not saved: rejected', 'told that a typed number was not saved: applied', 'closed a message', 'approved from behind the filter, seen ticked before']));
  }, 5_000 * (params(ORDERS).numRuns! + 10));
});
