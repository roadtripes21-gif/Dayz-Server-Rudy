// @vitest-environment jsdom
// The Proposals screen in random orders (approved by the owner, 24 Dec 2026). Each order clicks around at random: ticks, types, saves, rejects, makes again, filters and
// approves, while proposals change in another window and some answers fail. What is approved must be what the row showed, and a number typed must never disappear unless it
// was saved or dropped. Real screen, SYNTHETIC proposals, and a stand-in for the service that keeps to the service's own rules (revision, conflicts, out of date).
// More orders:  PROPERTY_SEED=<number> PROPERTY_RUNS=<orders> npx vitest run packages/ui/test/proposals-orders.test.tsx  (the same seed gives the same orders again; PowerShell: see the project-conventions skill).
import { describe, it, expect, afterEach } from 'vitest';
import fc from 'fast-check';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import './wait';
import { params } from '../../core/test/property-helpers';
import type { Proposal, StudioApi } from '../src/api';
import { ProposalsScreen } from '../src/proposals/ProposalsScreen';
import { getLeaveGuard } from '../src/shell/leaveGuard';
import { fakeApi } from './fixtures';
import { priceProposal, sellProposal, typesProposal } from './proposal-fixtures';

/**
 * KNOWN FAULT X-4 (Codex, 24 Dec 2026): a number typed and not saved is LOST when that proposal is changed somewhere else. That is wrong, and it is not what this screen should
 * do. Until it is fixed, this test expects the fault in exactly that case and no other. Once it is fixed this test fails and says so: then take this out, never put the fault back.
 */
const KNOWN_FAULT_X4 = true;
/**
 * KNOWN FAULT F-293 (found by this test and its review, 24 Dec 2026): a row that a filter hides can become ticked by itself, so "Approve" takes along a proposal he never saw
 * ticked. It happens when the last proposal it clashed with is rejected, or when it was made or approved in another window. That is wrong too, and the same rule goes for it.
 */
const KNOWN_FAULT_F293 = true;
/**
 * KNOWN FAULT F-296 (found by the second review, 24 Dec 2026; rare): "Make it again" worked but the list did not load, and the new proposal is changed in another window before
 * it does. The box he did not type in then shows an old number as if he had typed it. Wrong as well, and the same rule goes for it.
 */
const KNOWN_FAULT_F296 = true;
const X4 = 'KNOWN FAULT X-4: a typed number was lost', F293 = 'KNOWN FAULT F-293: approved, though never seen ticked', F296 = 'KNOWN FAULT F-296: an old number shown as typed';
const F293_WORST = 'KNOWN FAULT F-293 at its worst: approved with numbers that were never on the screen';
/** KNOWN FAULT F-294: rejected in another window. The row is gone and nothing tells him. What the screen should do then is not agreed yet, so this is only counted. */
const F294 = 'KNOWN FAULT F-294: a typed number went with a proposal that was rejected in another window';
const FIXED = (fault: string) => `If ${fault} no longer happens, it is FIXED: take its marking out of this test. Never put the fault back.`;

type Box = 'nominal' | 'min';
const BOXES: Box[] = ['nominal', 'min'];
type Call = 'list' | 'approve' | 'apply' | 'change' | 'create' | 'reject';
type Press = 'Save change' | 'Use the computed min' | 'Reject' | 'Make it again' | 'Drop what I typed' | 'Show it' | 'Approve';
type Step = { do: 'focus' | 'tick' | 'filter'; at: number } | { do: 'confirm' } | { do: 'type'; box: Box; text: string } | { do: 'press'; what: Press; twice: boolean }
  | { do: 'changed elsewhere'; at: number; nominal: number; min: number | null } | { do: 'approved elsewhere' | 'rejected elsewhere' | 'file changed elsewhere'; at: number } | { do: 'new elsewhere'; at: number; nominal: number }
  | { do: 'next answer fails'; call: Call; done: boolean };
const press = (what: Press) => fc.record({ do: fc.constant('press' as const), what: fc.constant(what), twice: fc.boolean() });
const at = <T extends string>(what: T) => fc.record({ do: fc.constant(what), at: fc.nat(30) });
const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 4, arbitrary: at('focus') }, { weight: 4, arbitrary: at('tick') }, { weight: 2, arbitrary: at('filter') }, { weight: 2, arbitrary: fc.record({ do: fc.constant('confirm' as const) }) },
  { weight: 7, arbitrary: fc.record({ do: fc.constant('type' as const), box: fc.constantFrom(...BOXES), text: fc.constantFrom('5', '25', '30', '45', '60', '', 'x') }) },
  { weight: 3, arbitrary: press('Save change') }, { weight: 1, arbitrary: press('Use the computed min') }, { weight: 1, arbitrary: press('Reject') }, { weight: 3, arbitrary: press('Make it again') },
  { weight: 1, arbitrary: press('Drop what I typed') }, { weight: 1, arbitrary: press('Show it') }, { weight: 5, arbitrary: press('Approve') },
  { weight: 3, arbitrary: fc.record({ do: fc.constant('changed elsewhere' as const), at: fc.nat(30), nominal: fc.constantFrom(30, 45, 60), min: fc.option(fc.constantFrom(5, 25), { nil: null }) }) },
  { weight: 1, arbitrary: at('approved elsewhere') }, { weight: 1, arbitrary: at('rejected elsewhere') }, { weight: 1, arbitrary: at('file changed elsewhere') },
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
  const no = (text: string): never => { throw new Error(text); };
  /** `done`: the service did it, and only the answer is lost. */
  const answer = async <T,>(call: Call, fn: () => T): Promise<T> => {
    const fail = fails.get(call); fails.delete(call);
    if (fail === false) no('Studio could not be reached.');
    const v = fn(); if (fail) no('Studio could not be reached.');
    return v;
  };
  const seen = (p: Held, r: string | undefined) => { if (p.status !== 'pending') no(`${p.id} is ${p.status}.`); if (r !== revision(p)) no(`${p.id} was changed after you looked at it.`); };
  /** Everything else that was made from this file is out of date. */
  const wrote = (types: boolean) => { for (const p of held) if (live(p) && (p.kind === 'types') === types) p.status = 'stale'; };
  const heard: { list: (l: Proposal[]) => void; asked: (id: string, body: Record<string, unknown>) => void; rejected: (id: string) => void; again: (r: Proposal['request']) => void; changed: (p: Proposal) => void; made: (p: Proposal) => void } = { list: () => {}, asked: () => {}, rejected: () => {}, again: () => {}, changed: () => {}, made: () => {} };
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
      for (const p of done) { log.push({ what: 'apply', id: p.id, confirm: p.confirmed, numbers: numbers(p) }); file.set(p.item, p.kind === 'types' ? [p.nominal, minOf(p)] : [p.nominal, p.nominal]); p.status = 'applied'; }
      for (const types of [true, false]) if (done.some((p) => (p.kind === 'types') === types)) wrote(types);
      const batch = `B-${String(++batches).padStart(4, '0')}`;
      return { batch, commit: 'abc', tags: { before: `studio/${batch}-before`, after: `studio/${batch}-after` }, snapshotsVerified: true };
    }),
  };
  return { api, held, log, fails, heard, add, wrote, file };
}

const all = <T extends Element>(css: string) => [...document.querySelectorAll<T>(css)];
const button = (name: RegExp, within = '') => all<HTMLButtonElement>(`${within} button`).find((b) => name.test(b.textContent ?? '') && !b.disabled);
const RIGHT = 'aside[aria-label="Advisor"]';
const PRESS: Record<Press, RegExp> = { 'Save change': /^Save change$/, 'Use the computed min': /^Use the computed min$/, Reject: /^(Reject this proposal|Discard)$/, 'Make it again': /^Make it again$/, 'Drop what I typed': /^Drop what I typed$/, 'Show it': /^Show it$/, Approve: /^Approve \d+ selected$/ };
/** One thing done on the screen, and then everything it set going. */
const doIt = (fn: () => void) => act(async () => { fn(); await new Promise((r) => setTimeout(r)); });

/** What the orders did together: a random test that never saves, or never meets the known fault, would prove nothing. */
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
  const tickBox = new Map<string, { on: boolean; grey: boolean }>(); // the tick box of each row when he saw it last
  const tookOff = new Set<string>(); // he took the tick away himself: never approved until he puts it back
  const elsewhere = new Set<string>(); // changed or rejected in another window, and the screen does not know yet. His own save counts as well when its answer was lost
  const approvedElsewhere = new Set<string>();
  const madeAs = new Map<string, Record<Box, string>>(); // both boxes of a proposal made again, until the screen is given it on the list
  const faults = new Map<string, string>(); // what a known fault did to the boxes of a proposal
  /** What the screen asks of the service wrongly. The screen shows any error from there as a red message, so it is kept here and thrown by the next check. */
  const wrong: string[] = [];
  let sending: Press | '' = '', pressedAt = '';
  const saved = (p: Proposal, b: Box) => String(b === 'nominal' ? p.preview.minInfo!.nominalAfter : p.preview.minInfo!.minProposed);
  const open = () => [...given.values()].filter((p) => ['pending', 'approved', 'stale'].includes(p.status));
  /** A box holds something that is not saved only while it differs from the saved number. */
  const unsaved = (id: string) => { const t = typed.get(id); const p = given.get(id); return p ? BOXES.filter((b) => t?.[b] !== undefined && t[b] !== saved(p, b)) : []; };
  const tidy = (id: string) => { const left = unsaved(id); typed.set(id, Object.fromEntries(left.map((b) => [b, typed.get(id)![b]!]))); };
  s.heard.list = (list) => {
    const before = given; given = new Map(list.map((p) => [p.id, p]));
    for (const p of list) {
      const other = before.has(p.id) && before.get(p.id)!.revision !== p.revision;
      if (other) lookAgain.add(p.id);
      if (!typed.has(p.id)) continue;
      const made = madeAs.get(p.id); madeAs.delete(p.id);
      if (KNOWN_FAULT_F296 && made && elsewhere.has(p.id)) { typed.set(p.id, made); faults.set(p.id, F296); count(F296); }
      tidy(p.id);
      const open = ['pending', 'approved', 'stale'].includes(p.status);
      if (!open && unsaved(p.id).length && elsewhere.has(p.id)) count(F294);
      if (other && elsewhere.has(p.id) && KNOWN_FAULT_X4 && open && unsaved(p.id).length) { typed.delete(p.id); faults.set(p.id, X4); count(X4); }
    }
    elsewhere.clear();
  };
  // what is sent is what he typed: the boxes he changed and nothing else, or for the computed min the nominal alone
  s.heard.asked = (id, body) => {
    if (s.fails.get('change')) elsewhere.add(id);
    const p = given.get(id)!; const left = sending === 'Use the computed min' ? (['nominal'] as Box[]) : unsaved(id);
    const should = Object.fromEntries(left.map((b) => [b, Number(unsaved(id).includes(b) ? typed.get(id)![b] : saved(p, b))]));
    if (left.some((b) => unsaved(id).includes(b) && !/^\d+$/.test(typed.get(id)![b]!))) wrong.push(`"${sending}" for ${id} sent a box that holds no whole number: ${JSON.stringify(typed.get(id))}`);
    if (id !== pressedAt || (sending !== 'Save change' && sending !== 'Use the computed min') || JSON.stringify(Object.entries(body).sort()) !== JSON.stringify(Object.entries(should).sort())) wrong.push(`"${sending}" for ${id} sent ${JSON.stringify(body)}, not ${JSON.stringify(should)}`);
  };
  s.heard.changed = (p) => { typed.delete(p.id); given.set(p.id, p); count('saved a typed number'); };
  s.heard.rejected = (id) => { if (id !== pressedAt || (sending !== 'Reject' && sending !== 'Make it again')) wrong.push(`"${sending}" at ${pressedAt} rejected ${id}`); };
  s.heard.again = (r) => { const was = given.get(pressedAt)!.request; if (sending !== 'Make it again' || JSON.stringify(r) !== JSON.stringify(was)) wrong.push(`"${sending}" at ${pressedAt} asked for ${JSON.stringify(r)}, not ${JSON.stringify(was)}`); };
  s.heard.made = (p) => {
    if (!unsaved(pressedAt).length) return;
    const t = typed.get(pressedAt)!; typed.set(p.id, { ...t }); madeAs.set(p.id, { nominal: t.nominal ?? saved(p, 'nominal'), min: t.min ?? saved(p, 'min') }); count('typed numbers went along with "Make it again"');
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
      const id = idOf(r); const tick = tickOf(r); item(id, r.cells[1]!); look(id, r.cells[3]!); tickBox.set(id, { on: tick.checked, grey: tick.disabled });
      if (lookAgain.has(id) || tookOff.has(id)) expect(tick.checked, `${at}: ${id} is ticked, though ${lookAgain.has(id) ? 'it changed after he looked' : 'he took the tick away'}`).toBe(false);
      expect(r.cells[5]!.textContent === 'Changed, look again', `${at}: the label of ${id}`).toBe(lookAgain.has(id) && !tick.disabled);
    }
    const on = rows().filter((r) => tickOf(r).checked).length;
    if (rows().length === open().length) expect(counted(), `${at}: the number on the button`).toBe(on); else expect(counted(), `${at}: the number on the button`).toBeGreaterThanOrEqual(on);
    const fixed = [...new Set(faults.values())].map((f) => `. ${FIXED(f)}`).join('');
    if (p?.kind === 'types') {
      const left = unsaved(p.id);
      if (p.status === 'pending') expect(boxes().map((b) => b.value), `${at}: the boxes of ${p.id}${fixed}`).toEqual(BOXES.map((b) => (left.includes(b) ? typed.get(p.id)![b]! : saved(p, b))));
      else {
        const note = document.querySelector('[data-testid="typed-not-saved"]')?.textContent ?? '';
        expect(!!note, `${at}: what he typed for ${p.id} is still there${fixed}`).toBe(left.length > 0);
        for (const b of left) expect(note, at).toContain(`${b} ${typed.get(p.id)![b] || '(empty)'}`);
      }
    }
    const tick = confirmTick();
    if (tick) expect(tick.checked, `${at}: the confirmation of ${p!.id}`).toBe(confirmedFor.get(p!.id) === shown(p!).join());
    // leaving asks first exactly while a typed number is not saved
    expect(getLeaveGuard()?.dirty() ?? false, `${at}: leaving asks first${fixed}`).toBe(open().some((o) => unsaved(o.id).length));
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
      await doIt(() => fireEvent.change(box, { target: { value: x.text } }));
      typed.set(id, { ...typed.get(id), [x.box]: x.text }); tidy(id); faults.delete(id); story.push(`type ${x.box} "${x.text}" for ${id}`); count('typed');
    } else if (x.do === 'press') {
      const b = button(PRESS[x.what], x.what === 'Approve' || x.what === 'Show it' ? '.foot' : RIGHT); if (!b) continue;
      if (x.what === 'Use the computed min' && s.fails.get('change')) continue; // the answer lost after a min he chose to give up: nothing here can tell that from a lost number
      const id = focus(); const seen = new Map(inRow); const from = s.log.length; const visible = new Map(rows().map((r) => [idOf(r), tickOf(r).checked]));
      const waiting = new Set(open().filter((p) => unsaved(p.id).length).map((p) => p.id)); const again = new Set(lookAgain); const known = new Map([...given].map(([i, p]) => [i, shown(p)])); const onButton = counted();
      pressedAt = id; sending = x.what; story.push(`${x.what}${x.twice ? ' (twice)' : ''} at ${id}`);
      await doIt(() => { fireEvent.click(b); if (x.twice) fireEvent.click(b); });
      sending = '';
      if (x.what === 'Drop what I typed') typed.delete(id);
      const at = story.join(' | ');
      if (x.what !== 'Approve') expect(s.log.length, `${at}: only Approve approves`).toBe(from);
      for (const l of s.log.slice(from)) {
        const what = `${at}: ${l.what} ${l.id}`;
        expect(known.get(l.id), `${what}, but that is not what this screen was told of it`).toEqual(l.numbers);
        expect(waiting.has(l.id), `${what}, with a number typed and not saved`).toBe(false);
        expect(again.has(l.id), `${what}, but it changed after he looked`).toBe(false);
        expect(tookOff.has(l.id), `${what}, but he took the tick away`).toBe(false);
        if (visible.has(l.id)) expect(visible.get(l.id), `${what}, but it was not ticked`).toBe(true);
        else {
          const box = tickBox.get(l.id); const byItself = !box || box.grey || approvedElsewhere.has(l.id); // it could not be ticked when he saw it last, or needed something else first
          if (KNOWN_FAULT_F293 && !box?.on && byItself) { count(F293); if (box && String(seen.get(l.id)) !== String(l.numbers)) count(F293_WORST); continue; }
          expect(box?.on, `${what}, hidden by the filter, and he never saw it ticked`).toBe(true);
        }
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
    else if (x.do === 'changed elsewhere' || x.do === 'approved elsewhere' || x.do === 'rejected elsewhere') {
      const p = pick(s.held.filter((h) => h.status === 'pending')); if (!p) continue;
      if (x.do === 'changed elsewhere') { p.nominal = x.nominal; p.min = p.kind === 'types' ? x.min : null; elsewhere.add(p.id); count('changed elsewhere'); } else if (x.do === 'rejected elsewhere') { p.status = 'rejected'; elsewhere.add(p.id); } else { p.status = 'approved'; p.confirmed = true; approvedElsewhere.add(p.id); }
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
  it('approves only what the rows showed, and never loses a typed number (known faults X-4, F-293, F-294 and F-296 are marked)', async () => {
    const p = params(ORDERS); const now = (what: Press): Step => ({ do: 'press', what, twice: false }); const type = (box: Box, text: string): Step => ({ do: 'type', box, text }), nominal = (text: string) => type('nominal', text);
    const fails = (call: Call, done: boolean): Step => ({ do: 'next answer fails', call, done });
    const focus = (at: number): Step => ({ do: 'focus', at }), filter = (at: number): Step => ({ do: 'filter', at }); // filters: All, Economy, Pricing, Needs attention
    const written: [Step[]][] = [
      // F-293 in one window: only what needs attention is shown, and one of the two proposals for Big is rejected
      [[filter(3), focus(0), now('Reject'), now('Approve')]],
      // F-293 at its worst: the other one for Big was rejected in another window, so his own save makes the row leave the list, ticked, with a min he never saw.
      // He did not click the row (it was open on the right by itself), or the right side would still show it
      [[{ do: 'rejected elsewhere', at: 4 }, filter(3), nominal('5'), now('Save change'), now('Approve')]],
      // X-4 in one window: his save went through, but neither its answer nor the list came back. What he types next is lost
      [[nominal('5'), fails('change', true), fails('list', false), now('Save change'), nominal('25'), now('Save change')]],
      // F-296
      [[nominal('5'), { do: 'file changed elsewhere', at: 0 }, focus(3), now('Reject'), focus(0), fails('list', false), now('Make it again'), { do: 'changed elsewhere', at: 1, nominal: 45, min: null }, now('Reject')]],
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
    expect([...did.keys()]).toEqual(expect.arrayContaining(['typed', 'saved a typed number', 'typed numbers went along with "Make it again"', 'approved', 'approved and saved', 'changed elsewhere']));
    if (KNOWN_FAULT_X4) expect(did.has(X4), FIXED(X4)).toBe(true);
    if (KNOWN_FAULT_F293) for (const f of [F293, F293_WORST]) expect(did.has(f), FIXED(f)).toBe(true);
    if (KNOWN_FAULT_F296) expect(did.has(F296), FIXED(F296)).toBe(true);
  }, 5_000 * (params(ORDERS).numRuns! + 10));
});
