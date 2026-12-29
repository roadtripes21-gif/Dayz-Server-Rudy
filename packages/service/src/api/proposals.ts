// Builds proposals from requests using the core planners. Nothing here writes to the working copy.
import {
  proposeNominal, planTypesChanges, planCategoryPercent, planFixedPrice, planItemSellPercent, planGlobalSellPercent,
  PERCENT_MAX, planZoneEdits, planTraderPosition, isExchangeCategory, sha256Hex, planTraderOffers, offerLine, MODE_WORDS, type Aside, type TraderChange, type OfferPlan, type MarketIndex, type ByteEdit, type TypesDoc, type TypesEntry, type TypesChange, type FixedPricePlan,
} from '@studio/core';
import type { EconomyNote, ProposedEntry, SortingNote } from '../batch/ledger';
import { economyHistory, partsOf, percentOf, remembered, type Remembered } from '../batch/economy';
import { bad, conflict, notFound, unprocessable } from './errors';
import { asMade, NOT_SORTED, subcategories } from './subcategories';
import type { Workspace } from './workspace';
import { buildZoneNew, buildTraderPlace, buildZoneDelete, buildTraderRemove, lineMarks, lineNow, whichOnes, zoneChanged, zoneLook, zonePlace, zoneSeen } from './places';

export interface StoredEdit { start: number; end: number; text: string }
/**
 * `create` (T5): the file does not exist yet and the change makes it (its base is the empty file). `remove` (T6): the change deletes the file (no edits).
 * `removesLines` (T6): the traders.map lines (0-based) the change takes out, so that two proposals taking out lines of one traders.map can be applied together.
 */
export interface FileChangeData { path: string; baseSha256: string; edits: StoredEdit[]; entries: ProposedEntry[]; create?: true; remove?: true; removesLines?: number[]; economy?: EconomyNote[]; sorting?: SortingNote[] }
export interface PreviewField { path: string; item: string; field: string; before: number | string | null; after: number | string; overridden?: boolean }
export interface Preview {
  fields: PreviewField[];
  bytes: { path: string; start: number; end: number; before: string; after: string; contextBefore: string; contextAfter: string }[];
  notes: string[]; warnings: string[];
  /** Types proposals only: the min that goes with the nominal, always shown so the owner can change it (owner rules, 8 Dec 2026). */
  minInfo?: { nominalBefore: number; nominalAfter: number; minBefore: number; minComputed: number | null; minProposed: number; rule: string | null; overridden: boolean };
  /** E1, types-percent proposals only: the whole category at a glance. `before` and `after` are the nominal totals of its editable items, without the ones left out. */
  group?: { category: string | null; /** Only this subcategory of it (`id` null: the items in none). */ part?: { id: string | null; name: string }; /** The subcategories that had a percentage of their own, which this one takes the place of. */ parts?: { name: string; was: number }[]; percent: number; items: number; before: number; after: number; zeros: number; unchanged: number; locked: string[]; excepted: string[]; overLimit: { name: string; wouldBe: number }[];
    /** The percentage remembered until now. */
    was: number;
    /** Left alone because the owner set them himself; because their number was changed outside Studio; put back to stock with this proposal; kept at their number with it; stock amounts typed with it. */
    own: string[]; outside: string[]; follow: string[]; keep: string[]; stock: { name: string; from: number; to: number }[] };
  /** Proposals of the Sorting screen only: how many families were ticked (0: a change to the list of subcategories), and how many items change in the file and in Studio only. */
  sorting?: { title: string; change: string; rows: number; inFile: number; inStudio: number; suggested: boolean; /** So many of the rows began as a suggestion of Claude, and so many of those he changed. */ byAi?: number; changedAi?: number };
  /** With it: what the owner decides for each item, also where no file changes. Everything he approves is in here (Codex X-3 of 26 December 2026). */
  sorted?: SortedRow[];
  /** A change to the list of subcategories that gives items another percentage of their stock: from which to which, for how many, and what stays as it is and why. */
  amounts?: { moves: { from: number; to: number; items: number }[]; stays: string[] };
  /** A proposal about many items, for any part of Studio that makes one (stock and price suggestions). Then this is what the Proposals screen shows, and `fields` only says which files change. */
  list?: ProposalList;
}
/** Items of one loot file for which the owner decides the same, and for which the same counted until now. `after` null: he leaves it as it is. A subcategory is given by its name, '' for none. */
export interface SortedRow {
  path: string; names: string[]; category: { before: string | null; after: string | null }; group: { before: string; after: string }; tiers: { before: string[]; after: string[] | null };
  /** Why nothing changes in the file, and it is kept in Studio only ('the same': the file says it already). Null: it goes into the file. */ only: Aside | 'the same' | null;
}
export interface ProposalList {
  /** What it is about, and what it changes, each in one line. */ title: string; change: string;
  /** Every row is as Studio suggested it, as for sorting. */ suggested: boolean; /** How many of the items are new in their file. */ added: number;
  /** Under "Why": where the owner chose this, and what the numbers rest on. */ made: string; /** Under "Exact file change": what in the files changes, and that nothing else does. */ writes: string;
  /** What the two columns are called when that is not Before and After. */ columns?: { before: string; after: string };
  /** In words, as they are shown. `before` is null for an item that is new. */ rows: { item: string; note?: string; before: string | null; after: string }[];
}
/** Writes the proposal's id with everything it will record: each changed field, and what is remembered for Economy and Sorting (GR-097). */
export function named(b: Built, id: string): Built {
  for (const f of b.files) { for (const e of f.entries) e.proposal = id; for (const n of [...(f.economy ?? []), ...(f.sorting ?? [])]) n.proposal = id; }
  return b;
}
export interface Built { files: FileChangeData[]; preview: Preview; requiresConfirmation: boolean; summary: string; /** The request as it was carried out, where that is kept in the place of what was asked: a placed trader can be on another line by now. */ request?: Req }

const dec = new TextDecoder();
const enc = new TextEncoder();
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const num = (v: unknown, what: string): number => { if (typeof v !== 'number' || !Number.isFinite(v)) throw bad(`${what} must be a number.`); return v; };
const whole = (v: unknown, what: string): number => { if (!isInt(v)) throw bad(`${what} must be a whole number from 0 up.`); return v; };
/** Nominal and min: whole numbers 0 to 999 only (R-039, interim limit from the owner; the real limit is to be confirmed against the game files). */
export const COUNT_MAX = 999;
// Plain warnings carried in a proposal's notes (F-119, F-120). Never a block, never a limit, nothing written changes.
const CURRENCY_NOTE = 'Currency item: its price sets what the money is worth against every other price';
const ABOVE_100_NOTE = 'Above 100 pays players more than they paid';
const count = (v: unknown, what: string): number => { if (!isInt(v) || v > COUNT_MAX) throw bad(`${what} must be a whole number from 0 to ${COUNT_MAX}.`); return v; };
/** F-177 caps (owner, 16 Dec 2026), checked here so the message is plain; the real files show far smaller values. */
export const CAPS = { sellMin: 0, sellMax: 100, buyMax: 200, radiusMin: 1, radiusMax: 2000, xzMax: 16384, yMax: 1000 };
const within = (v: number, lo: number, hi: number, what: string, off?: number): number => {
  if (!(v >= lo && v <= hi) && v !== off) throw unprocessable('invalid', `${what} must be ${off !== undefined ? `${off} (off) or ` : ''}from ${lo} to ${hi}.`);
  return v;
};
/**
 * X-13 (FR2): a coordinate must be within the caps, unless it is exactly the value the file has now. A position the owner is not changing (for example an old y above the
 * new cap) must not stop an edit of another coordinate; a new value outside the caps is still refused.
 */
const position = (p: [number, number, number], current?: readonly number[]): [number, number, number] => {
  const keep = (i: number) => current !== undefined && p[i] === current[i];
  if (!keep(0)) within(p[0], 0, CAPS.xzMax, 'Position x');
  if (!keep(1)) within(p[1], 0, CAPS.yMax, 'Position y');
  if (!keep(2)) within(p[2], 0, CAPS.xzMax, 'Position z');
  return p;
};
const str = (v: unknown, what: string): string => { if (typeof v !== 'string' || !v) throw bad(`${what} is needed.`); return v; };

const LOCK_TEXT: Record<string, string> = {
  'duplicate-name': 'appears twice in this file, so it is not edited (it is not known which entry the game uses)',
  'partial-entry': 'has only some of its fields in this file, so it is not edited',
  'unparseable-value': 'has a value Studio cannot read safely, so it is not edited',
  'duplicate-field': 'has a repeated field, so it is not edited',
  'odd-structure': 'has an unusual layout, so it is not edited',
};
const lockText = (name: string, lock: string) => `"${name}" ${LOCK_TEXT[lock] ?? 'is locked and is not edited'}.`;

/**
 * THE rule the owner asked to be proven: whenever nominal changes, the min that goes to the planner is the computed one
 * (proposeNominal / proposeMin), or the owner's override of it. A nominal change without a min cannot be built.
 */
export function buildTypesChange(entry: TypesEntry, req: { nominal?: number; min?: number }): TypesChange {
  if (entry.locked) throw unprocessable('locked-entry', lockText(entry.name, entry.locked));
  if (!entry.nominal || !entry.min) throw unprocessable('locked-entry', `"${entry.name}" has no nominal or min to change.`);
  if (req.nominal === undefined) return { name: entry.name, ...(req.min !== undefined ? { min: req.min } : {}) };
  const computed = proposeNominal(entry, req.nominal).newMin;
  const change: TypesChange = { name: entry.name, nominal: req.nominal, min: req.min ?? computed };
  if (!Number.isInteger(change.min)) throw new Error('A nominal change must always carry a min.');
  return change;
}

export const toStored = (edits: ByteEdit[]): StoredEdit[] => edits.map((e) => ({ start: e.start, end: e.end, text: dec.decode(e.replacement) }));
export const fromStored = (edits: StoredEdit[]): ByteEdit[] => edits.map((e) => ({ start: e.start, end: e.end, replacement: enc.encode(e.text) }));

function previewBytes(path: string, buf: Uint8Array, edits: ByteEdit[]): Preview['bytes'] {
  return [...edits].sort((a, b) => a.start - b.start).map((e) => {
    const lineStart = (() => { let i = e.start; while (i > 0 && buf[i - 1] !== 10) i--; return i; })();
    const lineEnd = (() => { let i = e.end; while (i < buf.length && buf[i] !== 13 && buf[i] !== 10) i++; return i; })();
    return {
      path, start: e.start, end: e.end, before: dec.decode(buf.subarray(e.start, e.end)), after: dec.decode(e.replacement),
      contextBefore: dec.decode(buf.subarray(lineStart, e.start)).trimStart(), contextAfter: dec.decode(buf.subarray(e.end, lineEnd)),
    };
  });
}

type Req = Record<string, unknown>;

/** What a percentage is worked out from. One request reads it once for all its proposals. */
export interface TypesReads { types(path: string): Promise<{ buf: Uint8Array; doc: TypesDoc }>; remembered(path: string, doc: TypesDoc): Promise<Remembered> }
export async function build(ws: Workspace, req: Req, from: TypesReads = { types: (p) => ws.types(p), remembered: async (p, doc) => remembered(ws.repoRoot, await economyHistory(ws.repoRoot), p, doc) }): Promise<Built> {
  switch (req.kind) {
    case 'types': return buildTypes(ws, req);
    case 'types-percent': return buildTypesPercent(ws, req, from);
    case 'market-price': return buildPrice(ws, req);
    case 'market-item-sell': return buildItemSell(ws, req);
    case 'market-global-sell': return buildGlobalSell(ws, req);
    case 'zone': return buildZone(ws, req);
    case 'trader-position': return buildTraderPosition(ws, req);
    case 'trader-offer': return buildTraderOffer(ws, req);
    case 'zone-new': return buildZoneNew(ws, req);
    case 'trader-place': return buildTraderPlace(ws, req);
    case 'zone-delete': return buildZoneDelete(ws, req);
    case 'trader-remove': return buildTraderRemove(ws, req);
    default: throw bad('Unknown proposal kind.', 'unknown-kind');
  }
}

/** The min the owner rules give for a new nominal. Read only: nothing is stored or written (used by S-04 before a proposal is made). */
export async function previewMin(ws: Workspace, req: Req) {
  const path = ws.path(req.file, 'types');
  const name = str(req.name, 'The item name');
  const nominal = count(req.nominal, 'Nominal');
  const { doc } = await ws.types(path);
  if (!doc.ok) throw unprocessable('read-only-file', `${path} is read-only: ${doc.issues.map((i) => i.message).join(' ')}`);
  const entry = doc.entries.find((e) => e.name === name);
  if (!entry) throw notFound(`"${name}" is not in ${path}.`);
  const change = buildTypesChange(entry, { nominal });
  const rule = proposeNominal(entry, nominal);
  return { name, nominalBefore: entry.nominal!.value, minBefore: entry.min!.value, nominalAfter: nominal, minComputed: change.min!, rule: rule.rule };
}

async function buildTypes(ws: Workspace, req: Req): Promise<Built> {
  const path = ws.path(req.file, 'types');
  const name = str(req.name, 'The item name');
  if (req.nominal === undefined && req.min === undefined) throw bad('Give a new nominal, a new min, or both.');
  const nominal = req.nominal === undefined ? undefined : count(req.nominal, 'Nominal');
  const min = req.min === undefined ? undefined : count(req.min, 'Min');
  const { buf, doc } = await ws.types(path);
  if (!doc.ok) throw unprocessable('read-only-file', `${path} is read-only: ${doc.issues.map((i) => i.message).join(' ')}`);
  const entries = doc.entries.filter((e) => e.name === name);
  if (!entries.length) throw notFound(`"${name}" is not in ${path}.`);
  const entry = entries[0]!;
  const change = buildTypesChange(entry, { nominal, min });
  const plan = planTypesChanges(doc, [change]);
  if (plan.errors.length) throw unprocessable('invalid', plan.errors.join(' '));
  const locked = plan.items.find((i) => i.status === 'locked');
  if (locked) throw unprocessable('locked-entry', lockText(name, locked.reason!));
  const planned = plan.items.filter((i) => i.status === 'planned');
  if (!planned.length) throw unprocessable('no-change', 'That would not change anything.');
  const rule = nominal !== undefined ? proposeNominal(entry, nominal) : undefined;
  const overridden = nominal !== undefined && min !== undefined && min !== rule!.newMin;
  const sourceOf = (field: string): ProposedEntry['source'] => (field === 'min' && nominal !== undefined && !overridden ? 'arithmetic' : 'manual');
  const notes: string[] = [];
  if (rule) notes.push(`Min rule: ${rule.rule} (computed min ${rule.newMin}${overridden ? `, you set ${min}` : ''}).`);
  return {
    files: [{ path, baseSha256: sha256Hex(buf), edits: toStored(plan.edits),
      entries: planned.map((i) => ({ item: i.name, field: i.field, oldValue: String(i.before), newValue: String(i.after), proposal: '', source: sourceOf(i.field) })),
      // both numbers belong to what he set: the one that stays is not in the entries, so it is noted (batch/economy.ts)
      ...(planned.length < 2 ? { economy: [{ path, proposal: '', keep: [{ name, nominal: change.nominal ?? entry.nominal!.value, min: change.min ?? entry.min!.value }] }] } : {}) }],
    preview: {
      fields: planned.map((i) => ({ path, item: i.name, field: i.field, before: i.before, after: i.after!, ...(i.field === 'min' && overridden ? { overridden: true } : {}) })),
      bytes: previewBytes(path, buf, plan.edits), notes, warnings: plan.warnings,
      minInfo: { nominalBefore: entry.nominal!.value, nominalAfter: nominal ?? entry.nominal!.value, minBefore: entry.min!.value, minComputed: rule?.newMin ?? null, minProposed: change.min ?? entry.min!.value, rule: rule?.rule ?? null, overridden },
    },
    requiresConfirmation: false,
    summary: `${name}: ${planned.map((i) => `${i.field} ${i.before} -> ${i.after}`).join(', ')}`,
  };
}

/** E1 (D-009): one percentage for one category, or for one of its subcategories (`group`), 100% = the stock amounts (batch/economy.ts), remembered with the batch. The owner approves it as one proposal; every item is listed and recorded on its own. */
const nameList = (v: unknown, what: string): string[] => {
  if (v === undefined) return [];
  if (!Array.isArray(v) || !v.every((n) => typeof n === 'string')) throw bad(`${what} must be a list of names.`);
  return [...new Set(v as string[])];
};
async function buildTypesPercent(ws: Workspace, req: Req, from: TypesReads): Promise<Built> {
  const path = ws.path(req.file, 'types');
  const { category, percent, group } = req;
  if (category !== null && (typeof category !== 'string' || !category)) throw bad('The category is needed (null for the items without one).');
  if (group !== undefined && group !== null && (typeof group !== 'string' || !group)) throw bad('The subcategory must be one of your list (null for the items in none).');
  if (group !== undefined && category === null) throw bad('Items without a category are in no subcategory.');
  if (!isInt(percent) || percent > PERCENT_MAX) throw bad(`The percentage must be a whole number from 0 to ${PERCENT_MAX}.`);
  const except = nameList(req.except, 'The items to leave out');
  const keep = nameList(req.keep, 'The items to keep as they are');
  const follow = nameList(req.follow, 'The items to put back to stock');
  const typed = req.stock ?? {};
  if (typeof typed !== 'object' || Array.isArray(typed)) throw bad('The stock amounts must be given by item name.');
  const stock = Object.fromEntries(Object.entries(typed as Record<string, unknown>).map(([n, v]) => [n, count(v, `The stock amount of "${n}"`)]));
  const released = [...new Set([...follow, ...Object.keys(stock)])];
  const twice = released.find((n) => except.includes(n) || keep.includes(n)); // a stock amount may go with `follow`, and does not put an item back by itself (Codex X-6 of 23 Dec)
  if (twice !== undefined) throw bad(`"${twice}" cannot be put back to stock and left out at the same time.`);
  const { buf, doc } = await from.types(path);
  if (!doc.ok) throw unprocessable('read-only-file', `${path} is read-only: ${doc.issues.map((i) => i.message).join(' ')}`);
  const subs = group === undefined ? null : await subcategories(ws, path, from);
  const called = group === null ? NOT_SORTED : subs?.list.groups.find((g) => g.id === group && g.category === category)?.name;
  if (subs && called === undefined) throw unprocessable('invalid', `That subcategory of ${category} is not in your list any more.`);
  const part = subs ? { id: group as string | null, said: called! } : undefined; const groupOf = (name: string) => subs?.of.get(name) ?? null;
  const known = await from.remembered(path, doc);
  const entries = doc.entries.map((e) => { const k = known.items.get(e.name); return { name: e.name, category: e.category, group: groupOf(e.name), locked: e.locked, nominal: e.nominal, min: e.min, ...(k ? { stock: k.stock, first: k.first, own: !!k.own } : {}) }; });
  const plan = planCategoryPercent({ ok: true, entries }, { category, ...(part ? { group: part.id } : {}), percent, except: [...except, ...keep], follow, stock, limit: COUNT_MAX });
  if (plan.errors.length) throw unprocessable('invalid', plan.errors.join(' '));
  const mine = doc.entries.filter((e) => e.category === category && (!part || groupOf(e.name) === part.id));
  const where = part ? `"${part.said}" of the category "${category}"` : category === null ? 'the items without a category' : `the category "${category}"`;
  const unknown = [...except, ...keep].find((n) => !mine.some((e) => e.name === n));
  if (unknown !== undefined) throw unprocessable('invalid', `"${unknown}" is not in ${where}, so it cannot be left out.`);
  const notMine = released.find((n) => !mine.some((e) => e.name === n));
  if (notMine !== undefined) throw unprocessable('invalid', `"${notMine}" is not in ${where}, so it cannot be put back to stock here.`);
  const shut = mine.find((e) => e.locked && (released.includes(e.name) || keep.includes(e.name)));
  if (shut) throw unprocessable('locked-entry', lockText(shut.name, shut.locked!));
  const was = percentOf(known, category, part?.id);
  const parts = part || category === null ? [] : partsOf(known, category).map((p) => ({ id: p.id, said: p.said, was: p.percent }));
  const freed = plan.follow.filter((f) => known.items.get(f.name)?.own);
  const kept = mine.filter((e) => keep.includes(e.name) && known.items.get(e.name)?.own !== 'hand').map((e) => ({ name: e.name, nominal: e.nominal!.value, min: e.min!.value, was: known.items.get(e.name)?.own ? 'outside' as const : 'percent' as const }));
  const ownBy = (who: 'hand' | 'outside') => plan.own.filter((n) => known.items.get(n)?.own === who);
  if (!plan.changed.length && percent === was && parts.every((p) => p.was === percent) && !freed.length && !kept.length && !plan.stock.length) throw unprocessable('no-change', 'That would not change anything.');
  const note: EconomyNote = {
    path, proposal: '', category, ...(part ? { group: part } : {}), percent, was, ...(parts.length ? { parts } : {}),
    ...(plan.follow.length ? { follow: plan.follow.map((f) => { const by = known.items.get(f.name)?.own; return by ? { ...f, was: by } : f; }) } : {}), ...(kept.length ? { keep: kept } : {}),
    ...(plan.stock.length ? { stock: plan.stock } : {}),
  };
  const edits = planTypesChanges(doc, plan.changed.map((c) => ({ name: c.name, nominal: c.newNominal, min: c.newMin })));
  if (edits.errors.length || edits.items.some((i) => i.status !== 'planned' && i.status !== 'unchanged')) throw new Error('A percentage must only change items Studio can edit.');
  const planned = edits.items.filter((i) => i.status === 'planned');
  const aside = new Set([...plan.excepted, ...plan.own]);
  const leftOut = mine.reduce((n, e) => n + (aside.has(e.name) && !e.locked ? e.nominal?.value ?? 0 : 0), 0);
  const n = plan.changed.length;
  return {
    files: [{ path, baseSha256: sha256Hex(buf), edits: toStored(edits.edits),
      entries: planned.map((i) => ({ item: i.name, field: i.field, oldValue: String(i.before), newValue: String(i.after), proposal: '', source: 'arithmetic' })), economy: [note] }],
    preview: {
      fields: planned.map((i) => ({ path, item: i.name, field: i.field, before: i.before, after: i.after! })),
      bytes: [], notes: [], warnings: [...edits.warnings, ...asMade(subs?.unsure ?? [])], // no byte lines: hundreds of them, each saying what its row in the item list says
      group: {
        category, ...(part ? { part: { id: part.id, name: part.said } } : {}), ...(parts.length ? { parts: parts.map((p) => ({ name: p.said, was: p.was })) } : {}), percent, items: n, before: plan.totals.before - leftOut, after: plan.totals.after - leftOut, zeros: plan.zeros.length, unchanged: plan.unchanged.length,
        locked: [...new Set(plan.locked.map((l) => l.name))], excepted: except, overLimit: plan.overLimit,
        was, own: ownBy('hand'), outside: ownBy('outside'), follow: plan.follow.map((f) => f.name), keep: kept.map((k) => k.name), stock: plan.stock.map((s) => ({ name: s.name, from: s.was.nominal, to: s.nominal })),
      },
    },
    requiresConfirmation: false,
    summary: `${category ?? 'No category'}${part ? `, ${part.said}` : ''}: ${percent}% of stock (${n} item${n === 1 ? '' : 's'})`,
  };
}

async function marketPlanFiles(ws: Workspace, plan: { edits: { docIndex: number; edits: ByteEdit[] }[] }, m: Awaited<ReturnType<Workspace['marketDocs']>>) {
  return plan.edits.map((d) => ({ path: m.paths[d.docIndex]!, buf: m.bufs[d.docIndex]!, edits: d.edits, sha: sha256Hex(m.bufs[d.docIndex]!) }));
}

/** A variant follows the price of its item unless it has an entry of its own, and that can be in a Market file that cannot be read (F-574). */
export const followUnsure = (following: number, unread: readonly string[]): string[] =>
  (following && unread.length ? [`Studio cannot read ${unread.map((p) => p.split('/').pop()).join(', ')}. If a variant or colour has its own entry there, it keeps its own price.`] : []);

async function buildPrice(ws: Workspace, req: Req): Promise<Built> {
  const className = str(req.className, 'The class name');
  const price = whole(req.price, 'The price');
  const m = await ws.marketDocs();
  const plan: FixedPricePlan = planFixedPrice(m.docs, className, price);
  if (plan.errors.length) throw unprocessable('invalid', plan.errors.join(' '));
  if (!plan.edits.length) throw unprocessable('no-change', 'That would not change anything.');
  const files = await marketPlanFiles(ws, plan, m);
  const it = plan.item!;
  const fields: PreviewField[] = [];
  const entries: ProposedEntry[] = [];
  const f = files[0]!;
  for (const [field, b, a] of [['MinPriceThreshold', it.before.min, it.after.min], ['MaxPriceThreshold', it.before.max, it.after.max]] as const) {
    if (b === a) continue;
    fields.push({ path: f.path, item: it.className, field, before: b, after: a });
    entries.push({ item: it.className, field, oldValue: String(b), newValue: String(a), proposal: '', source: 'manual' });
  }
  const v = plan.variants!;
  const notes = [`${v.following} variant${v.following === 1 ? '' : 's'} without an entry of their own follow this price; ${v.own} ${v.own === 1 ? 'has its' : 'have their'} own entry and ${v.own === 1 ? 'does' : 'do'} not.`];
  if (files.some((x) => isExchangeCategory(x.buf))) notes.push(CURRENCY_NOTE);
  const warnings = followUnsure(v.following, m.paths.filter((_, i) => !m.docs[i]!.ok));
  return {
    files: files.map((x) => ({ path: x.path, baseSha256: x.sha, edits: toStored(x.edits), entries })),
    preview: { fields, bytes: files.flatMap((x) => previewBytes(x.path, x.buf, x.edits)), notes, warnings },
    requiresConfirmation: false, summary: `${it.className}: fixed price ${price}`,
  };
}

async function buildItemSell(ws: Workspace, req: Req): Promise<Built> {
  const className = str(req.className, 'The class name');
  const value = within(num(req.value, 'The sell percentage'), CAPS.sellMin, CAPS.sellMax, 'The sell percentage', -1);
  const m = await ws.marketDocs();
  const plan = planItemSellPercent(m.docs, className, value);
  if (plan.errors.length) throw unprocessable('invalid', plan.errors.join(' '));
  if (!plan.edits.length) throw unprocessable('no-change', 'That would not change anything.');
  const files = await marketPlanFiles(ws, plan, m);
  const f = files[0]!;
  const item = m.docs[plan.edits[0]!.docIndex]!.items.find((i) => i.className.toLowerCase() === className.toLowerCase())!;
  const notes: string[] = [];
  if (plan.requiresConfirmation) notes.push(`The game stores an item's own sell percentage with limited precision (bfloat16): ${value} would become ${plan.gameValue} in the game. Confirm to use it.`);
  return {
    files: [{ path: f.path, baseSha256: f.sha, edits: toStored(f.edits), entries: [{ item: item.className, field: 'SellPricePercent', oldValue: String(item.sellPercent!.value), newValue: String(value), proposal: '', source: 'manual' }] }],
    preview: { fields: [{ path: f.path, item: item.className, field: 'SellPricePercent', before: item.sellPercent!.value, after: value }], bytes: previewBytes(f.path, f.buf, f.edits), notes, warnings: [] },
    requiresConfirmation: plan.requiresConfirmation, summary: `${item.className}: item sell percentage ${value}`,
  };
}

/** What is said instead of a percentage when nobody knows which MarketSettings.json the server reads. */
export const settingsUnsure = (paths: readonly string[]): string => (paths.length === 1
  ? `The only MarketSettings.json in the working copy is ${paths[0]}. A server keeps its own in the settings folder beside the traders and traderzones folders, so this one can be an example that came with a mod. Studio does not change it. Put your server's own file in that folder.`
  : `MarketSettings.json is in the working copy ${paths.length === 2 ? 'twice' : `${paths.length} times`} (${paths.join(', ')}). Studio does not know which one your server reads, so it changes none of them. Take the one that is only an example out of the working copy.`);
async function buildGlobalSell(ws: Workspace, req: Req): Promise<Built> {
  const value = within(num(req.value, 'The global sell percentage'), CAPS.sellMin, CAPS.sellMax, 'The global sell percentage');
  const s = await ws.settings();
  if (!s) throw notFound('MarketSettings.json was not found in the working copy.');
  if (s.unsure) throw unprocessable('settings-unsure', settingsUnsure(s.unsure));
  // the screen says which file its percentage came from; when that one is gone and another lies in its place, nothing is made for the other (F-623)
  if (req.file !== undefined && String(req.file).toLowerCase() !== s.path.toLowerCase()) throw conflict('settings-changed', `The percentage you saw came from ${String(req.file)}, and Studio now reads ${s.path}, so no proposal was made. Open Traders again to see how it is now.`);
  const plan = planGlobalSellPercent(s.doc, value);
  if (plan.errors.length) throw unprocessable('invalid', plan.errors.join(' '));
  if (!plan.edits.length) throw unprocessable('no-change', 'That would not change anything.');
  const before = s.doc.sellPercent!.value;
  const notes = ['Global sell percentage: used when neither the item nor the zone sets its own.', ...(value > 100 ? [ABOVE_100_NOTE] : [])];
  return {
    files: [{ path: s.path, baseSha256: sha256Hex(s.buf), edits: toStored(plan.edits), entries: [{ item: 'MarketSettings', field: 'SellPricePercent', oldValue: String(before), newValue: String(value), proposal: '', source: 'manual' }] }],
    preview: { fields: [{ path: s.path, item: 'MarketSettings', field: 'SellPricePercent', before, after: value }], bytes: previewBytes(s.path, s.buf, plan.edits), notes, warnings: [] },
    requiresConfirmation: false, summary: `Global sell percentage ${before} -> ${value}`, request: { ...req, file: s.path },
  };
}

const triple = (v: unknown, what: string): [number, number, number] => {
  if (!Array.isArray(v) || v.length !== 3) throw bad(`${what} needs three numbers.`);
  return [num(v[0], what), num(v[1], what), num(v[2], what)];
};

async function buildZone(ws: Workspace, req: Req): Promise<Built> {
  const path = ws.path(req.file, 'trader-zone');
  const change: { position?: [number, number, number]; radius?: number; buyPercent?: number } = {};
  let wanted = req.position !== undefined ? triple(req.position, 'Position') : undefined; // the range is checked below, against the position the file has now (X-13)
  if (req.radius !== undefined) change.radius = within(num(req.radius, 'Radius'), CAPS.radiusMin, CAPS.radiusMax, 'Radius');
  if (req.buyPercent !== undefined) change.buyPercent = within(num(req.buyPercent, 'Buy percentage'), 0, CAPS.buyMax, 'Buy percentage');
  if (!Object.keys(change).length && !wanted) throw bad('Give a position, radius or buy percentage.');
  const { buf, doc } = await ws.zone(path);
  if (!doc.ok) throw unprocessable('read-only-file', `${path} is read-only: ${doc.issues.map((i) => i.message).join(' ')}`);
  // all three numbers come along when he changed one. `was`: what the screen showed. A number that is the same as that he did not touch, so it stays as the file has it now (F-434)
  const now = doc.position!.map((c) => c.value) as [number, number, number]; const seen = wanted && req.was !== undefined ? triple((req.was as { position?: unknown } | null)?.position, 'The position the screen showed') : undefined;
  const look = zoneLook(buf, doc); const saw = zoneSeen(req.seen); const zone = path.split('/').pop()!.replace(/\.json$/i, ''); const notes: string[] = [];
  if (saw && saw.sha256 !== look.sha256) { // changed since he saw it, or another zone has its file name by now: each number he changes must still be the one he saw (F-461)
    if (saw.name !== look.name || wanted?.some((v, i) => v !== saw.position?.[i] && saw.position?.[i] !== now[i]) || (change.radius !== undefined && saw.radius !== look.radius)) throw zoneChanged(look.name ?? zone, 'change it');
    notes.push(`The file of this zone has changed since you saw it. You saw the zone ${zonePlace(saw)}. Now it stands ${zonePlace(look)}.`);
  }
  // from pull request 60 until this check: only the place he saw goes along
  if (!saw && wanted && seen && wanted.some((v, i) => v !== seen[i] && seen[i] !== now[i])) throw zoneChanged(look.name ?? zone, 'change it');
  if (wanted && seen) wanted = wanted.map((v, i) => (v === seen[i] ? now[i]! : v)) as [number, number, number];
  if (wanted) change.position = position(wanted, now);
  const plan = planZoneEdits(doc, change);
  if (plan.errors.length) throw unprocessable('invalid', plan.errors.join(' '));
  if (!plan.edits.length) throw unprocessable('no-change', 'That would not change anything.');
  const fields: PreviewField[] = [];
  const add = (field: string, b: number, a: number) => { if (b !== a) fields.push({ path, item: zone, field, before: b, after: a }); };
  change.position?.forEach((v, i) => add(`Position[${i}]`, doc.position![i]!.value, v));
  if (change.radius !== undefined) add('Radius', doc.radius!.value, change.radius);
  if (change.buyPercent !== undefined) add('BuyPricePercent', doc.buyPercent!.value, change.buyPercent);
  return {
    files: [{ path, baseSha256: sha256Hex(buf), edits: toStored(plan.edits), entries: fields.map((f) => ({ item: zone, field: f.field, oldValue: String(f.before), newValue: String(f.after), proposal: '', source: 'manual' as const })) }],
    preview: { fields, bytes: previewBytes(path, buf, plan.edits), notes, warnings: [] },
    requiresConfirmation: false, summary: `Zone ${zone}: ${fields.map((f) => f.field).join(', ')}`, ...(seen || saw ? { request: { ...req, ...(seen ? { position: wanted, was: { position: now } } : {}), ...(saw ? { seen: look } : {}) } } : {}),
  };
}

async function buildTraderPosition(ws: Workspace, req: Req): Promise<Built> {
  const path = ws.path(req.file, 'traders-map');
  const asked = whole(req.index, 'The trader line');
  const wanted = triple(req.position, 'Position');
  const { buf, doc } = await ws.tradersMap(path); const index = lineNow(doc.entries, lineMarks(buf), asked, req.was);
  const pos = position(wanted, doc.entries[index]?.position); // X-13: a coordinate the file already has is not re-checked against the caps
  const plan = planTraderPosition(doc, index, pos);
  if (plan.errors.length) throw unprocessable('invalid', plan.errors.join(' '));
  if (!plan.edits.length) throw unprocessable('no-change', 'That would not change anything.');
  const e = doc.entries[index]!;
  const fields: PreviewField[] = [];
  pos.forEach((v, i) => { if (v !== e.position[i]) fields.push({ path, item: e.name, field: `Position[${i}]`, before: e.position[i]!, after: v }); });
  return {
    files: [{ path, baseSha256: sha256Hex(buf), edits: toStored(plan.edits), entries: fields.map((f) => ({ item: e.name, field: f.field, oldValue: String(f.before), newValue: String(f.after), proposal: '', source: 'manual' as const })) }],
    preview: { fields, bytes: previewBytes(path, buf, plan.edits), notes: whichOnes(buf, doc.entries, [index]), warnings: [] },
    requiresConfirmation: false, summary: `Trader ${e.name}: new position`, request: { ...req, index },
  };
}

/** The most changes one trader-offer proposal may list (a trader file lists a few dozen at most; this only stops absurd requests). */
export const MAX_OFFER_CHANGES = 1000;
const ABSENT = 'not on this trader';
const modeText = (m: number | null) => (m === null ? 'no number' : MODE_WORDS[m] ?? String(m));
const stemOf = (path: string) => path.split('/').pop()!.replace(/\.json$/i, '');

/** Plans changes to one trader file. Read only: used by the proposal builder and by the screen's live check. */
export async function planOffer(ws: Workspace, req: Req, market?: MarketIndex): Promise<{ path: string; buf: Uint8Array; plan: OfferPlan; changes: TraderChange[] }> {
  const path = ws.path(req.file, 'trader');
  if (!Array.isArray(req.changes) || !req.changes.length) throw bad('Give the changes to make to what this trader sells.');
  if (req.changes.length > MAX_OFFER_CHANGES) throw bad(`At most ${MAX_OFFER_CHANGES} changes can be sent at once.`);
  const changes = req.changes as TraderChange[];
  const buf = await ws.read(path);
  return { path, buf, plan: planTraderOffers(buf, changes, market ?? await ws.marketIndex()), changes };
}

async function buildTraderOffer(ws: Workspace, req: Req): Promise<Built> {
  const { path, buf, plan } = await planOffer(ws, req);
  if (!plan.ok) throw unprocessable(plan.errors[0]?.startsWith('This trader file is read-only') ? 'read-only-file' : 'invalid', plan.errors.join(' '));
  if (!plan.edits.length) throw unprocessable('no-change', 'That would not change anything.');
  const stem = stemOf(path);
  const name = `${stem}.json`;
  const fields: PreviewField[] = plan.planned.map((c) => ({
    path, item: stem, field: `${c.kind === 'item' ? 'Item' : 'Category'} ${c.name}`,
    before: c.action === 'add' ? ABSENT : c.kind === 'item' ? modeText(c.before) : `${modeText(c.before)}`,
    after: c.action === 'remove' ? 'removed' : modeText(c.after),
  }));
  return {
    files: [{ path, baseSha256: sha256Hex(buf), edits: toStored(plan.edits), entries: fields.map((f) => ({ item: stem, field: f.field, oldValue: String(f.before), newValue: String(f.after), proposal: '', source: 'manual' as const })) }],
    preview: { fields, bytes: previewBytes(path, buf, plan.previewEdits), notes: plan.planned.map((c) => offerLine(name, c)), warnings: plan.warnings },
    requiresConfirmation: false, summary: plan.planned.map((c) => offerLine(name, c)).join('; '),
  };
}
