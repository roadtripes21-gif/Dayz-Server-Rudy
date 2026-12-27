// Pure logic for the History screen: plain-language labels and the shapes the screen draws.
import type { HistoryData, RollbackPreview, RollbackRecord, BatchRecord } from '../api';
import { restoresSorting } from '../sorting/api';

const FIELDS: Record<string, string> = {
  nominal: 'Nominal', min: 'Min', MinPriceThreshold: 'Min price', MaxPriceThreshold: 'Max price',
  SellPricePercent: 'Sell percentage', BuyPricePercent: 'Buy percentage', Radius: 'Radius',
  percentOfStock: 'Percentage of stock', stockNominal: 'Stock nominal', stockMin: 'Stock min', setBy: 'Number set by', // what a batch made Studio remember for Economy
  category: 'Category', tiers: 'Tiers', subcategory: 'Subcategory', categoryInStudio: 'Category, in Studio only', tiersInStudio: 'Tiers, in Studio only', subcategoryList: 'Your list', ammoTable: 'Your table', // the Sorting screen
};
export function fieldLabel(field: string): string {
  const pos = /^Position\[(\d)\]$/.exec(field);
  if (pos) return `Position ${'XYZ'[Number(pos[1])] ?? pos[1]}`;
  return FIELDS[field] ?? field;
}

export function formatValue(v: string): string {
  const m = /^(-?)(\d+)(\.\d+)?$/.exec(v);
  if (!m) return v;
  return `${m[1]}${m[2]!.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${m[3] ?? ''}`;
}

export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'mute';
export function statusView(status: string): { label: string; tone: Tone } {
  if (status === 'in effect') return { label: 'In effect', tone: 'ok' };
  if (status === 'rolled back') return { label: 'Rolled back', tone: 'bad' };
  if (status.startsWith('replaced by ')) return { label: `Replaced by ${status.slice('replaced by '.length)}`, tone: 'warn' };
  if (status === 'unavailable') return { label: 'Unavailable', tone: 'warn' }; // F-213: Studio could not read the Git history, so it does not guess
  return { label: status, tone: 'mute' };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n: number) => String(n).padStart(2, '0');
export function formatWhen(iso: string, now: Date): string {
  const d = new Date(iso);
  const hm = `${two(d.getHours())}:${two(d.getMinutes())}`;
  if (now.getTime() - d.getTime() < 60_000 && now.getTime() >= d.getTime()) return 'Just now';
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((day(now) - day(d)) / 86_400_000);
  if (diffDays === 0) return `Today ${hm}`;
  if (diffDays === 1) return `Yesterday ${hm}`;
  const date = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? `${date} ${hm}` : `${date} ${d.getFullYear()} ${hm}`;
}
export const shortCommit = (c: string) => c.slice(0, 7);

export type TimelineItem =
  | { kind: 'batch'; id: string; createdAt: string; batch: BatchRecord }
  | { kind: 'rollback'; id: string; createdAt: string; rollback: RollbackRecord };
export function timeline(h: HistoryData): TimelineItem[] {
  const items: TimelineItem[] = [
    ...h.batches.map((batch) => ({ kind: 'batch' as const, id: batch.batch, createdAt: batch.createdAt, batch })),
    ...h.rollbacks.map((rollback) => ({ kind: 'rollback' as const, id: rollback.id, createdAt: rollback.createdAt, rollback })),
  ];
  return items.sort((a, b) => (a.createdAt === b.createdAt ? (a.id < b.id ? 1 : -1) : a.createdAt < b.createdAt ? 1 : -1));
}

/** A batch that only made Studio remember something (an Economy percentage that changes no number) lists its file, but the file is the same before and after. */
const filesChanged = (b: BatchRecord): number => b.files.filter((f) => f.sha256Before !== f.sha256After).length;
export const onlyRemembers = (b: BatchRecord): boolean => !filesChanged(b);
export function filesText(b: BatchRecord): string {
  const n = filesChanged(b);
  return n ? `${n} ${n === 1 ? 'file' : 'files'} changed` : 'No file changed';
}

/** A value that was not there before is said to be so, never left out. */
const shown = (v: string): string => (v === '' ? '(none)' : formatValue(v));
export interface Row { path: string; item: string; field: string; fieldLabel: string; before: string; after: string; status: { label: string; tone: Tone } }
export function batchRows(h: HistoryData, batch: string): Row[] {
  return h.entries.filter((e) => e.batch === batch).map((e) => ({
    path: e.path, item: e.item, field: e.field, fieldLabel: fieldLabel(e.field),
    before: shown(e.oldValue), after: shown(e.newValue), status: statusView(e.status),
  }));
}

export function fieldHistory(h: HistoryData, path: string, item: string, field: string) {
  const es = h.entries.filter((e) => e.path === path && e.item === item && e.field === field).sort((a, b) => (a.batch < b.batch ? -1 : 1));
  return {
    start: es.length ? shown(es[0]!.oldValue) : '',
    steps: es.map((e) => ({ batch: e.batch, value: shown(e.newValue), status: statusView(e.status) })),
  };
}

export function snapshotsOf(h: HistoryData, batch: string) {
  const b = h.batches.find((x) => x.batch === batch);
  if (!b) return null;
  const at = (tag: string) => ({ tag, commit: h.snapshots.find((s) => s.tag === tag)?.commit ?? '' });
  return { before: at(b.tags.before), after: at(b.tags.after) };
}

export function restoreSentence(p: RollbackPreview, selected: string): string {
  const parts: string[] = [];
  const mine = p.undone.find((u) => u.batch === selected);
  if (mine) {
    const n = mine.entryCount;
    if (n) parts.push(n === 1 ? `1 change from ${selected} goes back to its old value.` : `${n} changes from ${selected} go back to their old values.`);
  }
  for (const u of p.undone.filter((x) => x.batch !== selected && x.entryCount)) {
    parts.push(u.entryCount === 1 ? `The 1 change in ${u.batch} is undone too, because it came later.` : `The ${u.entryCount} changes in ${u.batch} are undone too, because they came later.`);
  }
  // an Economy percentage is also remembered; a batch may hold nothing else
  if (p.economy) parts.push(`What Studio remembers for Economy (percentages, stock amounts and "set by you") goes back to how it was then.`);
  if (restoresSorting(p)) parts.push('What you sorted in Studio only (subcategories, and items whose entry in the file stays as it is) goes back to how it was then.');
  return parts.join(' ');
}
