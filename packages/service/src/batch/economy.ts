// What Studio remembers for the Economy percentages: each item's stock amount, each category's percentage and which items the owner set himself.
// Nothing is stored on its own. It is worked out from Git and from the batches in effect, so it always goes with the files, also after a restore.
import { parseTypes, type TypesDoc } from '@studio/core';
import { git, gitText } from './git';
import { undoneBatches, type BatchRecord, type NamedCounts } from './ledger';
import { startingPoint, wholeRecords } from './changes';
import { BatchError } from './errors';

type Counts = { nominal: number; min: number };
export interface RememberedItem {
  /** 100% of this item: the amount Studio first saw, or the one the owner typed. */
  stock: Counts;
  /** The amount Studio first saw. */
  first: Counts;
  /** The percentage leaves it alone: the owner set it in Studio (`hand`), or its number was changed outside Studio (`outside`). */
  own: 'hand' | 'outside' | null;
}
export interface Remembered { items: Map<string, RememberedItem>; percents: Map<string | null, number> }

export interface EconomyHistory { head: string; base: string; batches: BatchRecord[] }
const TASK = 'work out the stock amounts';

/** Studio's records and where they begin: the first save of the data folder, else the moment before Studio's first batch, else now. */
export async function economyHistory(repoRoot: string): Promise<EconomyHistory> {
  const head = (await gitText(repoRoot, ['rev-parse', '--verify', 'HEAD^{commit}'])).trim();
  const { ledger } = await wholeRecords(repoRoot, head, TASK);
  if (ledger.unavailable) throw new BatchError('history-unavailable', ledger.unavailable);
  const undone = undoneBatches(ledger);
  const at = `${repoRoot}\0${head}`; let begin = starts.get(at);
  if (begin === undefined) begin = keepIn(starts, at, await startingPoint(repoRoot, head), 20);
  const point = begin ?? ledger.batches[0]?.tags.before ?? head;
  const found = await git(repoRoot, ['rev-parse', '--verify', '--quiet', '--end-of-options', `${point}^{commit}`], { allowFail: true });
  if (found.code !== 0) throw new BatchError('history-unavailable', `Studio cannot ${TASK}: the saved point ${point} could not be found in Git history.`);
  return { head, base: found.stdout.toString('utf8').trim(), batches: ledger.batches.filter((b) => !undone.has(b.batch)) };
}

const countsOf = (doc: TypesDoc): Map<string, Counts> => new Map(doc.entries.flatMap((e) => (e.locked || !e.nominal || !e.min ? [] : [[e.name, { nominal: e.nominal.value, min: e.min.value }] as const])));

/** What is saved in Git never changes, so what was read of it is kept: parsed files by blob, first numbers by file and commit. Approving ten categories then reads the first save once, not some hundred times. */
const parsed = new Map<string, Map<string, Counts>>();
const starts = new Map<string, string | null>();
const firsts = new Map<string, { counts: Map<string, Counts>; all: boolean }>();
const keepIn = <V>(m: Map<string, V>, key: string, v: V, max: number): V => { m.delete(key); m.set(key, v); while (m.size > max) m.delete(m.keys().next().value!); return v; };

/** Each item's numbers in the first saved version of the file that has it (from the base on). */
async function firstCounts(repoRoot: string, h: EconomyHistory, path: string, wanted: ReadonlySet<string>): Promise<Map<string, Counts>> {
  const key = [repoRoot, h.base, h.head, path].join('\0');
  const hit = firsts.get(key);
  if (hit && (hit.all || [...wanted].every((n) => hit.counts.has(n)))) return hit.counts;
  const out = new Map<string, Counts>();
  const done = (all: boolean) => keepIn(firsts, key, { counts: out, all }, 20).counts;
  const take = async (commit: string) => {
    const at = (await gitText(repoRoot, ['ls-tree', '-z', '--full-tree', commit, '--', `:(literal)${path}`])).split('\0')[0];
    const oid = at ? /^\d+ blob ([0-9a-f]+)\t/.exec(at)?.[1] : undefined;
    if (!oid) return;
    let counts = parsed.get(oid);
    if (!counts) { const doc = parseTypes(new Uint8Array((await git(repoRoot, ['cat-file', 'blob', oid])).stdout)); counts = keepIn(parsed, oid, doc.ok ? countsOf(doc) : new Map<string, Counts>(), 40); }
    for (const [name, c] of counts) if (!out.has(name)) out.set(name, c);
  };
  const missing = () => [...wanted].some((n) => !out.has(n));
  await take(h.base);
  if (!missing() || h.base === h.head) return done(h.base === h.head);
  // items that came later: a mod's file, or a new item in it, saved in Git by hand. Studio's own batches and restores never add an item, so those versions are not read
  const own = new Set((await gitText(repoRoot, ['for-each-ref', '--format=%(objectname) %(*objectname)', 'refs/tags/studio/*-after'])).split(/\s+/).filter(Boolean));
  const later = (await gitText(repoRoot, ['rev-list', '--reverse', '--topo-order', `${h.base}..${h.head}`, '--', `:(literal)${path}`])).split('\n').filter(Boolean);
  for (const c of later) if (!own.has(c)) { await take(c); if (!missing()) return done(false); }
  return done(true);
}

/** For the editable items of `doc`, which is the file at `path` as it is on disk now. */
export async function remembered(repoRoot: string, h: EconomyHistory, path: string, doc: TypesDoc): Promise<Remembered> {
  const now = countsOf(doc);
  const first = await firstCounts(repoRoot, h, path, new Set(now.keys()));
  const stock = new Map<string, Counts>(); const last = new Map<string, Partial<Counts>>(); const hand = new Set<string>(); const percents = new Map<string | null, number>();
  const plain = ({ nominal, min }: NamedCounts): Counts => ({ nominal, min });
  for (const b of h.batches) {
    for (const e of b.entries) {
      if (e.path !== path || (e.field !== 'nominal' && e.field !== 'min')) continue;
      last.set(e.item, { ...last.get(e.item), [e.field]: Number(e.newValue) });
      if (e.source === 'manual') hand.add(e.item); // a nominal or min typed for this one item; a percentage's numbers are 'arithmetic'
    }
    for (const n of b.economy ?? []) {
      if (n.path !== path) continue;
      if (n.percent !== undefined) percents.set(n.category ?? null, n.percent);
      for (const s of n.stock ?? []) stock.set(s.name, plain(s));
      for (const f of n.follow ?? []) { hand.delete(f.name); last.set(f.name, plain(f)); }
      for (const k of n.keep ?? []) { hand.add(k.name); last.set(k.name, plain(k)); }
    }
  }
  const items = new Map<string, RememberedItem>();
  for (const [name, c] of now) {
    const f = first.get(name) ?? c; const written = { ...f, ...last.get(name) };
    items.set(name, { stock: stock.get(name) ?? f, first: f, own: written.nominal !== c.nominal || written.min !== c.min ? 'outside' : hand.has(name) ? 'hand' : null }); // a number that is not the one the owner set is not "set by you"
  }
  return { items, percents };
}
