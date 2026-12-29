// Pure logic for the Proposals screen (S-03): plain-language labels, row state and filters.
import type { Proposal } from '../api';
import { fieldLabel, formatValue, type Tone } from '../history/model';
import { sortedOf, sortingOf, type SortedRow } from '../sorting/api';
import { sameTiers } from '../sorting/model';

export const OPEN: Proposal['status'][] = ['pending', 'approved', 'stale', 'unconfirmed'];
export const openProposals = (all: Proposal[]) => all.filter((p) => OPEN.includes(p.status));

export type Kind = 'Economy' | 'Pricing' | 'Traders';
export function kindLabel(kind: string): Kind {
  if (kind === 'types' || kind === 'types-percent' || /^(sorting|stock|loot)-/.test(kind)) return 'Economy'; // the kinds of milestone 2 start with the name of their part
  if (kind === 'zone' || kind === 'trader-position' || kind === 'trader-offer' || kind === 'zone-new' || kind === 'trader-place' || kind === 'zone-delete' || kind === 'trader-remove') return 'Traders';
  return 'Pricing';
}

/** A proposal about many items (service: api/proposals.ts, ProposalList): its own words for the title, the change and the reason, and one row for each item. */
export interface ProposalList {
  title: string; change: string; suggested: boolean; added: number; made: string; writes: string; columns?: { before: string; after: string };
  rows: { item: string; note?: string; /** Null: the item is new in its file. */ before: string | null; after: string }[];
}
export const listOf = (p: Proposal): ProposalList | undefined => (p.preview as { list?: ProposalList }).list;

/** The column says what the proposal rests on. What Claude suggested for the sorting is said beside it, under "Why". */
export const basisLabel = (p: Proposal): 'Arithmetic' | 'Manual' | 'Suggested' => ((listOf(p) ?? sortingOf(p))?.suggested ? 'Suggested' : p.kind === 'types-percent' || (p.kind === 'types' && p.request.nominal !== undefined) ? 'Arithmetic' : 'Manual');

export interface RowState { label: string; tone: Tone; selectable: boolean; attention: boolean; needsConfirm: boolean }
export function rowState(p: Proposal): RowState {
  if (p.status === 'unconfirmed') return { label: 'Save not confirmed', tone: 'warn', selectable: false, attention: true, needsConfirm: false };
  if (p.status === 'stale') return { label: 'Stale', tone: 'warn', selectable: false, attention: true, needsConfirm: false };
  if (p.unsure) return { label: 'Not known just now', tone: 'warn', selectable: false, attention: true, needsConfirm: false };
  if (p.conflictsWith.length) return { label: 'Conflict', tone: 'bad', selectable: false, attention: true, needsConfirm: false };
  if (p.status === 'pending' && p.requiresConfirmation && !p.confirmed) return { label: 'Needs confirmation', tone: 'warn', selectable: true, attention: true, needsConfirm: true };
  if (p.status === 'approved') return { label: 'Approved', tone: 'info', selectable: true, attention: false, needsConfirm: false };
  return { label: 'Ready', tone: 'ok', selectable: true, attention: false, needsConfirm: false };
}

/** What the proposal is about: the item, or for a category percentage the category (E1). */
export function titleOf(p: Proposal): string {
  const g = p.preview.group;
  return listOf(p)?.title ?? sortingOf(p)?.title ?? (g ? `${g.category ?? 'No category'}${g.part ? `, ${g.part.name}` : ''}: ${g.percent}%` : p.preview.fields[0]?.item ?? p.id);
}

const n = (v: number) => v.toLocaleString('en-GB');
/** E1: a category percentage's items, one row each, in file order. A number that stays is `null`. */
export interface GroupItem { item: string; nominal: string | null; min: string | null }
export function groupItems(p: Proposal): GroupItem[] {
  const by = new Map<string, GroupItem>();
  for (const f of p.preview.fields) {
    const row = by.get(f.item) ?? by.set(f.item, { item: f.item, nominal: null, min: null }).get(f.item)!;
    if (f.field === 'nominal' || f.field === 'min') row[f.field] = `${f.before} → ${f.after}`;
  }
  return [...by.values()];
}
/** A sorting proposal's items that change in their file, one row each. What stays is `null`. */
export interface SortedItem { item: string; category: string | null; tiers: string | null }
export function sortedItems(p: Proposal): SortedItem[] {
  const by = new Map<string, SortedItem>();
  for (const f of p.preview.fields) {
    const key = `${f.path} ${f.item}`; const row = by.get(key) ?? by.set(key, { item: f.item, category: null, tiers: null }).get(key)!;
    if (f.field === 'category' || f.field === 'tiers') row[f.field] = `${f.before || '(none)'} → ${f.after}`;
  }
  return [...by.values()];
}
const WHY_IN_STUDIO: Record<NonNullable<SortedRow['only']>, string> = { 'no stock': 'No stock yet', 'not a place': 'Its tier in the file is no place on the map', layout: 'Its entry has an unusual layout', 'the same': 'Its file says this already' };
/** What the owner decides for one item, in words. `group` null: nothing about its subcategory. `why`: what keeps it out of the file. */
export interface Decided { item: string; path: string; category: string; group: string | null; tiers: string; why: string | null }
/** Everything a sorting proposal decides, item by item: what goes into a file, and what only Studio remembers (Codex X-3 of 26 December 2026). Null: the proposal is not of that kind. */
export function decidedItems(p: Proposal): { inFile: Decided[]; inStudio: Decided[] } | null {
  const rows = sortedOf(p); if (!rows) return null;
  const words = (before: string, after: string | null) => (after === null ? 'left as it is' : after === before ? `${after} (as now)` : `${before || 'none'} → ${after || 'none'}`); const out = { inFile: [] as Decided[], inStudio: [] as Decided[] };
  for (const { path, names, category, group, tiers, only } of rows) {
    const said = { path, category: words(category.before ?? '', category.after), group: category.after === null ? null : group.after === group.before ? group.after || 'none' : `${group.before || 'none'} → ${group.after || 'none'}`, tiers: words(tiers.after && sameTiers(tiers.after, tiers.before) ? tiers.after.join(' ') : tiers.before.join(' '), tiers.after && tiers.after.join(' ')), why: only && WHY_IN_STUDIO[only] };
    (only ? out.inStudio : out.inFile).push(...names.map((item) => ({ item, ...said })));
  }
  return out;
}
/** E1: what the percentage leaves alone, one sentence each. */
export function groupNotes(g: NonNullable<Proposal['preview']['group']>): string[] {
  const list = (names: string[]) => `${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${n(names.length - 5)} more` : ''}`;
  const back = (g.follow ?? []).filter((x) => !g.stock?.some((s) => s.name === x)); // a typed stock amount says it already
  return [
    ...(g.parts?.length ? [`It is for the whole category, so it takes the place of ${g.parts.length === 1 ? 'the percentage' : 'the percentages'} of ${list(g.parts.map((x) => `${x.name} (${x.was}%)`))}.`] : []),
    ...(g.stock?.length ? [`Stock amounts you typed: ${list(g.stock.map((s) => `${s.name} (${n(s.from)} → ${n(s.to)})`))}.`] : []),
    ...(back.length ? [`Back to stock, so the percentage decides again: ${list(back)}.`] : []),
    ...(g.own?.length ? [`Set by you before, so left alone: ${list(g.own)}.`] : []),
    ...(g.outside?.length ? [`Changed outside Studio, so left alone: ${list(g.outside)}.`] : []),
    ...(g.keep?.length ? [`Kept at the number they have: ${list(g.keep)}.`] : []),
    ...(g.unchanged ? [`${n(g.unchanged)} already ${g.unchanged === 1 ? 'has' : 'have'} the number this gives (always rounded up).`] : []),
    ...(g.zeros ? [`${n(g.zeros)} at 0 stay 0.`] : []),
    ...(g.locked.length ? [`Locked, so left alone: ${list(g.locked)}.`] : []),
    ...(g.excepted.length ? [`Left out when this was made (set by hand, or in another proposal): ${list(g.excepted)}.`] : []),
    ...(g.overLimit.length ? [`Left alone because they would go above 999: ${list(g.overLimit.map((o) => `${o.name} (${n(o.wouldBe)})`))}.`] : []),
  ];
}

export function changeText(p: Proposal): string {
  const s = listOf(p) ?? sortingOf(p); if (s) return s.change;
  const g = p.preview.group;
  if (g && !g.items) return `No number changes now, only what Studio remembers${g.was === undefined ? '' : `: ${g.was}% → ${g.percent}%`}`;
  if (g) return `${g.was !== undefined && g.was !== g.percent ? `${g.was}% → ${g.percent}% of stock, ` : ''}${n(g.items)} item${g.items === 1 ? '' : 's'}, nominal total ${n(g.before)} → ${n(g.after)}`;
  const parts = p.preview.fields.map((f) => `${fieldLabel(f.field)}: ${f.before === null ? '(none)' : formatValue(String(f.before))} → ${formatValue(String(f.after))}`);
  const mi = p.preview.minInfo;
  if (mi && !p.preview.fields.some((f) => f.field === 'min')) parts.push(`Min: stays ${formatValue(String(mi.minBefore))}`);
  return parts.join(', ');
}

const RULES: Record<string, string> = {
  zero: 'The new nominal is 0, so the min is 0.',
  'raise-from-zero-60pct': 'Nominal rises from 0, so the min is 60% of the new nominal, rounded up.',
  'keep-ratio': 'The min keeps the same ratio to nominal as before, rounded up.',
  'keep-ratio-clipped': 'The min keeps the same ratio to nominal as before, rounded up, but never above nominal.',
};
export const ruleText = (rule: string | null): string => (rule ? RULES[rule] ?? '' : '');

export type Filter = 'All' | Kind | 'Needs attention';
export function filterRows(rows: Proposal[], f: Filter): Proposal[] {
  if (f === 'All') return rows;
  if (f === 'Needs attention') return rows.filter((p) => rowState(p).attention);
  return rows.filter((p) => kindLabel(p.kind) === f);
}
export function countsByFilter(rows: Proposal[]): [Filter, number][] {
  const order: Filter[] = ['All', 'Economy', 'Pricing', 'Traders', 'Needs attention'];
  return order.map((f) => [f, filterRows(rows, f).length] as [Filter, number]).filter(([f, n]) => f === 'All' || n > 0);
}

export function bytesLines(p: Proposal) {
  return p.preview.bytes.map((b) => ({
    path: b.path, range: `bytes ${b.start} to ${b.end}`, before: b.before, after: b.after,
    around: `${b.contextBefore}[${b.before} → ${b.after}]${b.contextAfter}`,
  }));
}

// ---- What the owner typed on the right, kept while the list changes under it (Codex X-4 of 24 Dec, F-294, F-296)
export type Box = 'nominal' | 'min';
const BOXES: Box[] = ['nominal', 'min'];
/** Only the boxes he typed in: the other one is not his and follows the proposal. */
export type Typed = Partial<Record<Box, string>>;
export const savedNumbers = (p: Proposal): Record<Box, string> => ({ nominal: String(p.preview.minInfo?.nominalAfter ?? ''), min: String(p.preview.minInfo?.minProposed ?? '') });
/** What he typed that is not the saved number. */
export function unsavedNumbers(p: Proposal, typed: Typed | undefined): Typed {
  const saved = savedNumbers(p);
  return Object.fromEntries(BOXES.filter((b) => typed?.[b] !== undefined && typed[b] !== saved[b]).map((b) => [b, typed![b]]));
}
const some = (t: Typed) => Object.keys(t).length > 0;
export const typedWords = (t: Typed) => BOXES.filter((b) => t[b] !== undefined).map((b) => `${b} ${t[b] || '(empty)'}`).join(' and ');

/** The list, and everything the owner did to it that is not saved. One object, so that a new list is weighed against exactly what is typed at that moment. */
export interface Desk {
  /** As the owner has seen it here: from the service, or as his own change made it. */
  all: Proposal[] | null;
  /** Numbers typed on the right and not saved yet, by proposal: kept while the owner looks at another row, and never approved over (W-1). */
  typed: Record<string, Typed>;
  choice: Record<string, boolean>;
  /** Changed in another window while it was on this screen: unticked until the owner has looked. */
  changed: Record<string, boolean>;
  /** The numbers he knew when that happened to a proposal he was typing in. `own`: it was his own save, of which the answer was lost. */
  was: Record<string, { numbers: Record<Box, string>; own: boolean }>;
  /** Until the next list, which tells how it ended: changes sent from here that got no answer, and what was typed for a proposal when he rejected it himself. */
  sent: Record<string, Record<string, unknown>[]>; rejected: Record<string, Typed | undefined>;
  /** F-294: numbers that can no longer be saved, said until he closes the message. */
  gone: { key: number; text: string }[];
}
export const EMPTY_DESK: Desk = { all: null, typed: {}, choice: {}, changed: {}, was: {}, sent: {}, rejected: {}, gone: [] };
const without = <T,>(r: Record<string, T>, id: string): Record<string, T> => Object.fromEntries(Object.entries(r).filter(([k]) => k !== id));

export const drop = (d: Desk, id: string): Desk => ({ ...d, typed: without(d.typed, id), was: without(d.was, id) });
export function typeIn(d: Desk, p: Proposal, box: Box, text: string): Desk {
  const left = unsavedNumbers(p, { ...d.typed[p.id], [box]: text });
  return some(left) ? { ...d, typed: { ...d.typed, [p.id]: left } } : drop(d, p.id);
}
/** His own change is saved. The revision is made from the content, so an old one can come back: what was typed must go with it (Y-1). */
export const saved = (d: Desk, p: Proposal): Desk => ({ ...drop(d, p.id), all: d.all && d.all.map((x) => (x.id === p.id ? p : x)) });
/** "Make it again" worked: the new one is on the screen at once, also when the list then does not come (F-296), and what was typed goes along, still to be saved (Codex X-13 of 23 Dec). */
export function remade(d: Desk, old: Proposal, next: Proposal): Desk {
  const left = unsavedNumbers(next, d.typed[old.id]); const rest = drop(d, old.id);
  return { ...rest, all: d.all && [...d.all.filter((x) => x.id !== next.id), next], typed: some(left) ? { ...rest.typed, [next.id]: left } : rest.typed };
}

/** A new list from the service, weighed against the one on the screen. */
export function listArrived(d: Desk, all: Proposal[]): Desk {
  const before = new Map((d.all ?? []).map((p) => [p.id, p])); const now = new Map(all.map((p) => [p.id, p]));
  const other = all.filter((p) => before.has(p.id) && before.get(p.id)!.revision !== p.revision).map((p) => p.id);
  const each = (v: boolean) => Object.fromEntries(other.map((id) => [id, v]));
  const next: Desk = { ...d, all, typed: {}, was: {}, sent: {}, rejected: {}, choice: { ...d.choice, ...each(false) }, changed: { ...d.changed, ...each(true) } };
  for (const old of d.all ?? []) {
    const { id } = old; const typed = d.typed[id]; const p = now.get(id);
    if (!typed) continue;
    if (p && OPEN.includes(p.status) && titleOf(p) === titleOf(old)) {
      const left = unsavedNumbers(p, typed);
      if (!some(left)) continue; // saved in the meantime, by whoever
      next.typed[id] = left;
      if (!other.includes(id)) { if (d.was[id]) next.was[id] = d.was[id]; continue; }
      const own = (d.sent[id] ?? []).some((change) => Object.entries(change).every(([b, v]) => savedNumbers(p)[b as Box] === String(v)));
      next.was[id] = { numbers: d.changed[id] && d.was[id] ? d.was[id].numbers : savedNumbers(old), own }; // two changes before he looked are one change to him
    } else {
      const text = goneText(old, p && titleOf(p) === titleOf(old) ? p : undefined, typed, id in d.rejected, d.rejected[id] === typed);
      if (text) next.gone = [...next.gone, { key: (next.gone.at(-1)?.key ?? 0) + 1, text }];
    }
  }
  return next;
}
/** What to say about a number whose proposal has left the open list. Nothing when he rejected it himself with that number in the box, and nothing for a box he only emptied. */
function goneText(old: Proposal, p: Proposal | undefined, typed: Typed, rejectedHere: boolean, knowing: boolean): string | null {
  if (rejectedHere && knowing && p?.status !== 'applied') return null;
  const left = unsavedNumbers(p?.status === 'applied' ? p : old, typed);
  const lost = Object.fromEntries(Object.entries(left).filter(([, v]) => v)) as Typed;
  if (!some(lost)) return null;
  const how = p?.status === 'applied' ? `has been approved and saved, with nominal ${savedNumbers(p).nominal} and min ${savedNumbers(p).min}` : p ? `was rejected${rejectedHere ? '' : ' in another window'}` : 'is no longer in the list';
  return `${titleOf(old)} (${old.id}) ${how}. The ${typedWords(lost)} you typed for it ${Object.keys(lost).length > 1 ? 'were' : 'was'} not saved.`;
}
/** "Changed in another window: min 20 to 30." Empty when the proposal did not change under what he typed. */
export function changedText(p: Proposal, was: Desk['was'][string] | undefined): string {
  if (!was) return '';
  const now = savedNumbers(p); const moved = BOXES.filter((b) => was.numbers[b] !== now[b]).map((b) => `${b} ${was.numbers[b]} to ${now[b]}`).join(', ');
  return `${was.own ? 'Your earlier change was saved after all' : 'Changed in another window'}${moved ? `: ${moved}` : ', but its numbers are the same as before'}.`;
}
