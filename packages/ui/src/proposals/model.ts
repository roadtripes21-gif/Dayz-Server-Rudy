// Pure logic for the Proposals screen (S-03): plain-language labels, row state and filters.
import type { Proposal } from '../api';
import { fieldLabel, formatValue, type Tone } from '../history/model';

export const OPEN: Proposal['status'][] = ['pending', 'approved', 'stale', 'unconfirmed'];
export const openProposals = (all: Proposal[]) => all.filter((p) => OPEN.includes(p.status));

export type Kind = 'Economy' | 'Pricing' | 'Traders';
export function kindLabel(kind: string): Kind {
  if (kind === 'types' || kind === 'types-percent') return 'Economy';
  if (kind === 'zone' || kind === 'trader-position' || kind === 'trader-offer' || kind === 'zone-new' || kind === 'trader-place' || kind === 'zone-delete' || kind === 'trader-remove') return 'Traders';
  return 'Pricing';
}

/** M1 has no AI, so there is no confidence. The column says what the proposal rests on. */
export const basisLabel = (p: Proposal): 'Arithmetic' | 'Manual' => (p.kind === 'types-percent' || (p.kind === 'types' && p.request.nominal !== undefined) ? 'Arithmetic' : 'Manual');

export interface RowState { label: string; tone: Tone; selectable: boolean; attention: boolean; needsConfirm: boolean }
export function rowState(p: Proposal): RowState {
  if (p.status === 'unconfirmed') return { label: 'Save not confirmed', tone: 'warn', selectable: false, attention: true, needsConfirm: false };
  if (p.status === 'stale') return { label: 'Stale', tone: 'warn', selectable: false, attention: true, needsConfirm: false };
  if (p.conflictsWith.length) return { label: 'Conflict', tone: 'bad', selectable: false, attention: true, needsConfirm: false };
  if (p.status === 'pending' && p.requiresConfirmation && !p.confirmed) return { label: 'Needs confirmation', tone: 'warn', selectable: true, attention: true, needsConfirm: true };
  if (p.status === 'approved') return { label: 'Approved', tone: 'info', selectable: true, attention: false, needsConfirm: false };
  return { label: 'Ready', tone: 'ok', selectable: true, attention: false, needsConfirm: false };
}

/** What the proposal is about: the item, or for a category percentage the category (E1). */
export function titleOf(p: Proposal): string {
  const g = p.preview.group;
  return g ? `${g.category ?? 'No category'}: ${g.percent}%` : p.preview.fields[0]?.item ?? p.id;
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
/** E1: what the percentage leaves alone, one sentence each. */
export function groupNotes(g: NonNullable<Proposal['preview']['group']>): string[] {
  const list = (names: string[]) => `${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${n(names.length - 5)} more` : ''}`;
  const back = (g.follow ?? []).filter((x) => !g.stock?.some((s) => s.name === x)); // a typed stock amount says it already
  return [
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
