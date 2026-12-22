// Pure logic for the Proposals screen (S-03): plain-language labels, row state and filters.
import type { Proposal } from '../api';
import { fieldLabel, formatValue, type Tone } from '../history/model';

export const OPEN: Proposal['status'][] = ['pending', 'approved', 'stale', 'unconfirmed'];
export const openProposals = (all: Proposal[]) => all.filter((p) => OPEN.includes(p.status));

export type Kind = 'Economy' | 'Pricing' | 'Traders';
export function kindLabel(kind: string): Kind {
  if (kind === 'types') return 'Economy';
  if (kind === 'zone' || kind === 'trader-position' || kind === 'trader-offer' || kind === 'zone-new' || kind === 'trader-place' || kind === 'zone-delete' || kind === 'trader-remove') return 'Traders';
  return 'Pricing';
}

/** M1 has no AI, so there is no confidence. The column says what the proposal rests on. */
export const basisLabel = (p: Proposal): 'Arithmetic' | 'Manual' => (p.kind === 'types' && p.request.nominal !== undefined ? 'Arithmetic' : 'Manual');

export interface RowState { label: string; tone: Tone; selectable: boolean; attention: boolean; needsConfirm: boolean }
export function rowState(p: Proposal): RowState {
  if (p.status === 'unconfirmed') return { label: 'Save not confirmed', tone: 'warn', selectable: false, attention: true, needsConfirm: false };
  if (p.status === 'stale') return { label: 'Stale', tone: 'warn', selectable: false, attention: true, needsConfirm: false };
  if (p.conflictsWith.length) return { label: 'Conflict', tone: 'bad', selectable: false, attention: true, needsConfirm: false };
  if (p.status === 'pending' && p.requiresConfirmation && !p.confirmed) return { label: 'Needs confirmation', tone: 'warn', selectable: true, attention: true, needsConfirm: true };
  if (p.status === 'approved') return { label: 'Approved', tone: 'info', selectable: true, attention: false, needsConfirm: false };
  return { label: 'Ready', tone: 'ok', selectable: true, attention: false, needsConfirm: false };
}

export function changeText(p: Proposal): string {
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
