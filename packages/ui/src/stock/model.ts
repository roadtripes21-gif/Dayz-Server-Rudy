// Pure logic for the Suggestions screen for loot: what each family would get, what is ticked, the totals, and what is sent. The sums are core's (packages/core/src/stock), the same as the service's.
import { AMOUNT_MAX, amountFor, planStock, type Each, type StockPlan } from '@studio/core/src/stock';
import { START_LIST } from '@studio/core/src/sorting/start-list';
import type { Proposal } from '../api';
import type { StockData, StockFamily, StockMatch } from './api';
import type { Choices } from './memory';

export const count = (n: number): string => n.toLocaleString('en-GB');
export const items = (n: number): string => `${count(n)} item${n === 1 ? '' : 's'}`;
export const families = (n: number): string => `${count(n)} famil${n === 1 ? 'y' : 'ies'}`;
export const keyOf = (path: string, name: string): string => `${path}\0${name}`;
/** The name the map's own items go by among the mods. No mod can have it: it is no folder name. */
export const VANILLA = '/vanilla';
export const modOf = (f: StockFamily): string => f.mod ?? VANILLA;

/** What the owner did here and has not sent yet, by family. */
export interface Draft { /** Ticks he gave or took away himself. */ ticks: Readonly<Record<string, boolean>>; /** What he typed as the amount for each. */ typed: Readonly<Record<string, string>>; /** The closest item of vanilla families he looked at. */ likes: Readonly<Record<string, StockMatch | null>> }
export const EMPTY: Draft = { ticks: {}, typed: {}, likes: {} };
/** By item (its file and name): the open proposal that is about its amount, and the amount in it when it was made here. */
export type Waiting = ReadonlyMap<string, { id: string; amount: number | null }>;

const OPEN: readonly Proposal['status'][] = ['pending', 'approved', 'stale', 'unconfirmed'];
export function waitingIn(proposals: readonly Proposal[]): Waiting {
  const out = new Map<string, { id: string; amount: number | null }>();
  for (const p of proposals) {
    if (!OPEN.includes(p.status)) continue;
    for (const f of p.preview.fields) if (f.field === 'nominal' || f.field === 'min') out.set(keyOf(f.path, f.item), { id: p.id, amount: null });
    if (p.kind === 'stock-suggested') for (const r of rowsIn(p)) for (const name of r.names) out.set(keyOf(String(p.request.file), name), { id: p.id, amount: r.amount }); // also those whose number stays
  }
  return out;
}
export interface SentRow { names: string[]; amount: number; like: string | null; typed: boolean }
const rowsIn = (p: Proposal): SentRow[] => (Array.isArray(p.request.rows) ? (p.request.rows as SentRow[]) : []);

export const percentOf = (data: StockData, c: Choices, mod: string): number => c.percents[mod] ?? data.mods.find((m) => m.mod === mod)?.start.percent ?? 100;
/** His choice for the family, or else the switch. The map's own items do not share before he says so: each colour already has an amount of its own in the map's file, so sharing would take most of it away. */
export const sharesOf = (f: StockFamily, c: Choices): boolean => c.shares[f.id] ?? (f.mod !== null && c.share);

export type State = 'waits' | 'yours' | 'hand' | 'approved' | 'none' | 'open';
export interface Row {
  f: StockFamily; match: StockMatch | null; /** What Studio works out; null when nothing is close. */ each: Each | null;
  /** In the box, and what is in it when he does nothing: the suggestion, or the amount it has. */ text: string; suggested: string; typed: boolean; /** What each item's 100% becomes; null when what he typed is no amount. */ amount: number | null; plan: StockPlan | null;
  /** The open proposal it is in. */ waits: string | null; state: State; can: boolean; ticked: boolean;
}
/** The amount each has when nothing is done: what 100% stands for, or what the file says of one that cannot be edited or that he set himself. Empty when they differ. */
const standing = (f: StockFamily): string => { const all = new Set(f.items.map((i) => (i.own === 'hand' ? null : i.stock?.nominal) ?? i.nominal ?? 0)); return all.size === 1 ? String([...all][0]) : ''; };
const WHOLE = /^\d{1,4}$/;
export const amountIn = (text: string): number | null => { const t = text.trim(); return WHOLE.test(t) && Number(t) <= AMOUNT_MAX ? Number(t) : null; };

const plans = new WeakMap<StockFamily, Map<number, StockPlan>>(); // a family is a new object whenever the screen is read again, and so is what it was worked out from
function planOf(f: StockFamily, amount: number, percents: StockData['percents']): StockPlan {
  const known = plans.get(f) ?? plans.set(f, new Map()).get(f)!; const hit = known.get(amount); if (hit) return hit;
  const at = (category: string | null) => percents.find((p) => p.path === f.path && p.category === category)?.percent ?? 100;
  const p = planStock(f.items, new Map(f.items.map((i) => [i.name, amount])), at); known.set(amount, p); return p;
}

const known = new WeakMap<StockFamily, { by: unknown[]; row: Row }>(); // the same row as before while nothing about it changed, so the table draws only what did
export function rowOf(data: StockData, f: StockFamily, c: Choices, d: Draft, waiting: Waiting | null): Row {
  const match = f.mod === null ? d.likes[f.id] ?? null : f.match; const wait = waiting ? f.items.map((i) => waiting.get(keyOf(f.path, i.name))).find((w) => w) ?? null : null;
  const by = [data.percents, match, percentOf(data, c, modOf(f)), sharesOf(f, c), d.ticks[f.id], d.typed[f.id], wait?.id, wait?.amount]; const before = known.get(f); if (before && before.by.every((x, k) => x === by[k])) return before.row;
  const row = makeRow(data, f, c, d, match, wait); known.set(f, { by, row }); return row;
}
function makeRow(data: StockData, f: StockFamily, c: Choices, d: Draft, match: StockMatch | null, wait: { id: string; amount: number | null } | null): Row {
  const each = match ? amountFor(match.stock, percentOf(data, c, modOf(f)), sharesOf(f, c) ? f.items.length : 1) : null; const waits = wait?.id ?? null; const typed = d.typed[f.id] !== undefined;
  const hand = f.items.every((i) => i.own === 'hand'); const approved = f.items.some((i) => i.stock && i.first && (i.stock.nominal !== i.first.nominal || i.stock.min !== i.first.min));
  // what waits, what he set himself and what he approved stands there as it is, not what Studio would say today. For what he approved that comes back when he ticks it again
  const amount = waits ? wait!.amount : typed ? amountIn(d.typed[f.id]!) : each?.each ?? null; const next = amount === null ? null : planOf(f, amount, data.percents); const can = !waits && !!next?.ends.length;
  const done = approved && !typed && !(d.ticks[f.id] === true && can); const state: State = waits ? 'waits' : hand ? 'hand' : typed ? 'yours' : done ? 'approved' : each ? 'open' : 'none'; const stays = state === 'waits' || state === 'hand' || state === 'approved';
  const text = waits && amount !== null ? String(amount) : stays ? standing(f) : typed ? d.typed[f.id]! : each ? String(each.each) : standing(f);
  // sure enough to tick beforehand: he only has to look. Not what he decided about before, nor what something outside Studio changed
  const sure = f.mod !== null && !approved && state === 'open' && (match!.sure === 'high' || match!.sure === 'medium') && !f.items.some((i) => i.own);
  return { f, match, each, text, suggested: each && !approved ? String(each.each) : standing(f), typed, amount, plan: state === 'hand' || state === 'approved' ? null : next, waits, state, can, ticked: !waits && !hand && (d.ticks[f.id] ?? sure) && (can || (typed && amount === null)) };
}

/** What the family is together on the map, with its amount or as it is. */
export const onMap = (r: Row): { now: number; next: number; min: string } => together(r, r.plan);
/** The same if each had this amount. */
export const onMapWith = (data: StockData, r: Row, amount: number): number => together(r, planOf(r.f, amount, data.percents)).next;
function together(r: Row, plan: StockPlan | null): { now: number; next: number; min: string } {
  const ends = new Map(plan?.ends.map((e) => [e.name, e.next])); const now = r.f.items.reduce((n, i) => n + (i.nominal ?? 0), 0);
  const mins = r.f.items.map((i) => ends.get(i.name)?.min ?? i.min ?? 0);
  return { now, next: r.f.items.reduce((n, i) => n + (ends.get(i.name)?.nominal ?? i.nominal ?? 0), 0), min: span(mins) };
}
/** "3", or "1–3" when they differ. */
export const span = (of: readonly number[]): string => { const a = Math.min(...of), b = Math.max(...of); return a === b ? count(a) : `${count(a)}–${count(b)}`; };

const ORDER = { high: 0, medium: 1, low: 2 } as const;
/** The rows to look at first on top: the surest. The map's own by name: Studio looks at one of those when he ticks it, and it must not move away under his hand. */
export function inOrder(rows: readonly Row[]): Row[] {
  const at = (r: Row) => (r.f.mod === null || !r.match ? 3 : ORDER[r.match.sure]); return [...rows].sort((a, b) => at(a) - at(b) || (a.f.name.toLowerCase() < b.f.name.toLowerCase() ? -1 : 1));
}

export interface ModLine { mod: string; items: number; /** Everything it has is at 0. */ zero: boolean; on: boolean }
/** The mods for the list on the left: those with something on the map first, then the largest. */
export function modLines(data: StockData, c: Choices): ModLine[] {
  const some = new Set(data.families.filter((f) => f.items.some((i) => (i.stock?.nominal ?? i.nominal ?? 0) > 0)).map((f) => f.mod));
  return data.mods.map((m): ModLine => ({ mod: m.mod, items: m.items, zero: !some.has(m.mod), on: c.engine[m.mod] === true })).sort((a, b) => Number(a.zero) - Number(b.zero) || b.items - a.items || (a.mod < b.mod ? -1 : 1));
}

export interface Tile { category: string | null; now: number; next: number; own: number; /** More than half as much again: worth a warning. */ much: boolean; /** Every loot file could be read. If not, `now` is the least it can be, and nobody knows how much more `next` is (F-688). */ all: boolean }
const FIRST_ONES = [...new Set(START_LIST.map((g) => g.category))];
/** Each category's total before and after what is ticked: in the order of the agreed list of subcategories, then that of the map. Only categories that something has are here. */
export function tilesOf(data: StockData, rows: readonly Row[]): Tile[] {
  const add = new Map<string | null, number>(); for (const r of rows) if (r.ticked && r.plan) for (const e of r.plan.ends) add.set(e.category, (add.get(e.category) ?? 0) + e.next.nominal - e.now.nominal);
  const all = new Set([...data.totals.map((t) => t.category), ...add.keys()]); const order = [...FIRST_ONES, ...data.categories]; const at = (c: string | null) => { const i = c === null ? -1 : order.indexOf(c); return i < 0 ? order.length + (c === null ? 1 : 0) : i; };
  return [...all].map((category) => { const t = data.totals.find((x) => x.category === category) ?? { now: 0, own: 0 }; const next = t.now + (add.get(category) ?? 0); return { category, now: t.now, next, own: t.own, much: t.now > 0 && next * 2 > t.now * 3, all: !data.unread.length }; }).sort((a, b) => at(a.category) - at(b.category));
}
export const nameOf = (category: string | null): string => (category === null ? 'No category' : category.charAt(0).toUpperCase() + category.slice(1));
/** "13% more", or the number itself where that is less than 1%. */
export function changeOf({ now, next, all = true }: { now: number; next: number; all?: boolean }): string {
  const by = Math.abs(next - now); if (!by) return 'no change'; const word = next > now ? 'more' : 'less'; const pct = now && all ? Math.round((by * 100) / now) : 0;
  return pct >= 1 ? `${count(pct)}% ${word}` : `${count(by)} ${word}`;
}

export interface Request { ids: string[]; /** Open proposals for the same file that the new one takes the place of, as they are shown here: the service refuses it all when one of them is no longer like that. */ instead: { id: string; revision: string }[]; request: { kind: 'stock-suggested'; file: string; rows: SentRow[] } }
/** Two open proposals for one file can hold the same item, when they were made in two windows: the newest says what counts. */
function once(rows: readonly SentRow[]): SentRow[] {
  const last = new Map(rows.flatMap((r, k) => r.names.map((name) => [name, k] as const))); return rows.map((r, k) => ({ ...r, names: r.names.filter((name) => last.get(name) === k) })).filter((r) => r.names.length);
}
/**
 * One proposal for each loot file, so one mod at a time. When one for that file still waits, the new one holds its rows too and takes its place: two for one file could not both be
 * approved, because each counts on the file and the percentages as they are.
 */
export function requestsOf(rows: readonly Row[], proposals: readonly Proposal[]): Request[] {
  const by = new Map<string, Request>();
  for (const r of rows) {
    if (!r.ticked || r.amount === null || !r.plan?.ends.length) continue; const file = r.f.path; let q = by.get(file);
    if (!q) { const old = proposals.filter((p) => p.kind === 'stock-suggested' && p.status === 'pending' && p.request.file === file); by.set(file, (q = { ids: [], instead: old.map((p) => ({ id: p.id, revision: p.revision })), request: { kind: 'stock-suggested', file, rows: once(old.flatMap(rowsIn)) } })); }
    q.ids.push(r.f.id); q.request.rows.push({ names: r.plan.ends.map((e) => e.name), amount: r.amount, like: r.match?.to ?? null, typed: r.typed });
  }
  return [...by.values()];
}
export const without = <T,>(of: Readonly<Record<string, T>>, ids: ReadonlySet<string>): Record<string, T> => Object.fromEntries(Object.entries(of).filter(([id]) => !ids.has(id)));
