// The proposal of the Suggestions screen: the amounts the owner ticked for items of one loot file, so one mod at a time. It writes nothing; approving and saving go the way of every proposal.
// The request holds the amounts as he saw them. They are not worked out again: another vanilla item or a new file with item facts does not change what he ticked.
import { posix } from 'node:path';
import { AMOUNT_MAX, planStock, planTypesChanges, sha256Hex, zonesOf, type Counts } from '@studio/core';
import type { ProposalMaker } from '../api/features';
import { bad, notFound, unprocessable } from '../api/errors';
import { toStored, type TypesReads } from '../api/proposals';
import { asMade, subcategories } from '../api/subcategories';
import { classify, type Workspace } from '../api/workspace';
import type { EconomyNote } from '../batch/ledger';
import { modOfFile, namesOf } from '../sorting/read';
import { percentIn, stockItems } from './items';

/** Items that get the same amount. */
export interface AmountRow { names: string[]; /** Each of them. */ amount: number; /** The vanilla item it was matched to; null when nothing was close. */ like: string | null; /** The owner typed the amount. */ typed: boolean }

const text = (v: unknown): v is string => typeof v === 'string' && v !== '';
function rowOf(v: any): AmountRow {
  if (!v || !Array.isArray(v.names) || !v.names.length || !v.names.every(text) || !(v.like === null || text(v.like))) throw bad('Each row needs its items and the vanilla item it is like, if any.');
  if (!Number.isInteger(v.amount) || v.amount < 0 || v.amount > AMOUNT_MAX) throw bad(`The amount for ${v.names[0]} must be a whole number from 0 to ${AMOUNT_MAX}.`);
  return { names: v.names, amount: v.amount, like: v.like, typed: v.typed === true };
}
const n = (v: number) => v.toLocaleString('en-GB');
const items = (v: number) => `${n(v)} item${v === 1 ? '' : 's'}`;
const some = (names: readonly string[]) => `${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${n(names.length - 5)} more` : ''}`;
const both = (c: Counts) => `${n(c.nominal)} (min ${n(c.min)})`;

/** The tiers that are places on the map, as Sorting counts them: those that an item of the map's own with a stock has. */
async function placesOf(ws: Workspace, from: TypesReads): Promise<ReadonlySet<string>> {
  const names = await namesOf(ws); const mission = posix.dirname(names.path);
  const own = await Promise.all((await ws.list()).filter((p) => classify(p) === 'types' && modOfFile(p, mission) === null).map((p) => from.types(p)));
  if (own.some((o) => !o.doc.ok)) return new Set(); // F-688: then nobody knows which are, and nothing is said of it
  return zonesOf(own.flatMap((o) => o.doc.entries), names.tiers);
}

const suggested: ProposalMaker = async (ws, request, from) => {
  const path = ws.path(request.file, 'types'); if (!Array.isArray(request.rows) || !request.rows.length) throw bad('Tick at least one item first.');
  const rows = request.rows.map(rowOf); const rowFor = new Map<string, AmountRow>();
  for (const r of rows) for (const name of r.names) { if (rowFor.has(name)) throw bad(`"${name}" is listed twice.`); rowFor.set(name, r); }
  const { buf, doc } = await from.types(path); if (!doc.ok) throw unprocessable('read-only-file', `${path} is read-only: ${doc.issues.map((i) => i.message).join(' ')}`);
  const known = await from.remembered(path, doc); const subs = known.parts.size ? await subcategories(ws, path, from) : null; const there = stockItems(doc, known, subs); const percentOf = percentIn(known);
  const unknown = [...rowFor.keys()].find((name) => !there.has(name)); if (unknown !== undefined) throw notFound(`"${unknown}" is not in ${path}.`);
  const plan = planStock([...there.values()], new Map([...rowFor].map(([name, r]) => [name, r.amount])), percentOf);
  const left = [
    ...(plan.hand.length ? [`Set by you before, so left alone: ${some(plan.hand)}.`] : []), ...(plan.locked.length ? [`Locked, so left alone: ${some(plan.locked)}.`] : []),
    ...(plan.over.length ? [`Left alone because the percentage of their category${plan.over.some((o) => there.get(o.name)!.part) ? ' or subcategory' : ''} would take them above ${AMOUNT_MAX}: ${some(plan.over.map((o) => `${o.name} (${n(o.wouldBe)})`))}.`] : []),
  ];
  if (!plan.ends.length) throw unprocessable('no-change', ['That would not change anything.', ...left].join(' '));
  const moved = plan.ends.filter((e) => e.next.nominal !== e.now.nominal || e.next.min !== e.now.min);
  const edits = planTypesChanges(doc, moved.map((e) => ({ name: e.name, ...e.next })));
  if (edits.errors.length || edits.items.some((i) => i.status !== 'planned' && i.status !== 'unchanged')) throw new Error('A stock amount must only change items Studio can edit.');
  const planned = edits.items.filter((i) => i.status === 'planned');
  // the percentage is named although it stays: these numbers were worked out with it, so this and a proposal for another percentage cannot both be saved
  // and it is that of the subcategory where those have their own: one for the whole category would take the place of them all
  const unit = (e: { name: string; category: string | null }) => JSON.stringify([e.category, there.get(e.name)!.part?.id]);
  const economy = [...new Set(plan.ends.map(unit))].map((of): EconomyNote => {
    const mine = plan.ends.filter((e) => unit(e) === of); const { category, percent } = mine[0]!; const part = there.get(mine[0]!.name)!.part; const typed = mine.filter((e) => e.stock.nominal !== e.was.nominal || e.stock.min !== e.was.min);
    return { path, proposal: '', category, ...(part ? { group: { id: part.id, said: part.said } } : {}), percent, was: percent, follow: mine.map((e) => ({ name: e.name, ...e.next, ...(e.own ? { was: e.own } : {}) })), ...(typed.length ? { stock: typed.map((e) => ({ name: e.name, ...e.stock, was: e.was })) } : {}) };
  });
  // F-387: with a stock, and still nowhere to be: every tier in its entry is one that is no place on the map
  const zones = await placesOf(ws, from); const tiersOf = new Map(doc.entries.map((e) => [e.name, e.tiers])); const lost = !zones.size ? [] : plan.ends.filter((e) => e.next.nominal > 0 && tiersOf.get(e.name)!.length > 0 && !tiersOf.get(e.name)!.some((t) => zones.has(t)));
  const lostIn = [...new Set(lost.flatMap((e) => tiersOf.get(e.name)!))]; const nowhere = lost.length ? [`${items(lost.length)} of these ${lost.length === 1 ? 'has' : 'have'} no tier that is a place on the map (${some(lostIn)}), so do not expect ${lost.length === 1 ? 'it' : 'them'} on the map yet. Give ${lost.length === 1 ? 'it' : 'them'} tiers on Sorting, Sort items.`] : [];
  const own = plan.ends.filter((e) => rowFor.get(e.name)!.typed).length; const total = (of: 'now' | 'next') => n(moved.reduce((sum, e) => sum + e[of].nominal, 0));
  const title = `Stock: ${modOfFile(path, posix.dirname((await namesOf(ws)).path)) ?? 'vanilla items'}`;
  return {
    files: [{ path, baseSha256: sha256Hex(buf), edits: toStored(edits.edits), economy,
      // not 'manual': that is what a number set by hand in Economy is, one the percentages pass over. These count from their 100%, which is what `follow` above says as well
      entries: planned.map((i) => ({ item: i.name, field: i.field, oldValue: String(i.before), newValue: String(i.after), proposal: '', source: rowFor.get(i.name)!.typed ? 'arithmetic' : 'rule' })) }],
    preview: {
      fields: planned.map((i) => ({ path, item: i.name, field: i.field, before: i.before, after: i.after! })), bytes: [], warnings: [...edits.warnings, ...asMade(subs?.unsure ?? [])],
      notes: [...nowhere, ...left, ...(plan.same.length ? [`${items(plan.same.length)} already ${plan.same.length === 1 ? 'has' : 'have'} that amount.`] : [])],
      list: {
        title, added: 0, suggested: !own, change: moved.length ? `${items(plan.ends.length)}, ${total('now')} → ${total('next')} on the map` : `${items(plan.ends.length)}: no number changes now, only what 100% stands for`,
        made: `You ticked these on the Suggestions screen${own === plan.ends.length ? ' and typed the amounts yourself' : own ? `, and typed ${n(own)} of the amounts yourself` : ''}. ${own === plan.ends.length ? 'Each amount' : 'Studio takes an amount from the vanilla item each one is like. Each amount'} becomes the item's 100% in Economy, so the percentages count from there. No AI was used.`,
        writes: moved.length ? 'Only the nominal and min of the items in the list above. Nothing else in the file changes.' : 'Nothing in the file changes. Studio only remembers the new amounts.',
        rows: plan.ends.map((e) => {
          const r = rowFor.get(e.name)!; const note = [r.typed ? 'typed by you' : '', r.like ? `like ${r.like}` : '', e.percent === 100 ? '' : `its 100% is ${n(e.stock.nominal)}, and ${e.category ? `${[e.category, there.get(e.name)!.part?.said].filter(Boolean).join(', ')} is` : 'items without a category are'} at ${e.percent}%`, e.own ? 'its number was changed outside Studio' : ''].filter(Boolean).join('; ');
          return { item: e.name, ...(note ? { note } : {}), before: both(e.now), after: both(e.next) };
        }),
      },
    },
    requiresConfirmation: false, summary: `${title} (${items(plan.ends.length)})`,
  };
};

export const kinds: Record<string, ProposalMaker> = { 'stock-suggested': suggested };
