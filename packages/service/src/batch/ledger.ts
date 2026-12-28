// Append-only ledger: one JSON file per batch (B-0001.json) and per rollback (R-0001.json) under studio/ledger/.
// Old files are never rewritten; statuses (in effect / replaced by / rolled back) are computed on read.
import { readdirSync, readFileSync, existsSync, mkdirSync, writeFileSync, renameSync, rmSync, openSync, closeSync, fsyncSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { gitTextSync, gitCodeSync } from './git';
import { BatchError } from './errors';
import { endedGroups, sortingRows } from './sorting-rows';
import { gitBlobOid } from './verify';
import { isListChange, type ListChange } from '@studio/core';

export const LEDGER_DIR = 'studio/ledger';
export const PUT_BACK = 'Ask for help to put it back from Git, then check again. Nothing was changed.';

export interface ProposedEntry {
  item: string; field: string; oldValue: string; newValue: string;
  proposal: string; source: 'arithmetic' | 'manual' | 'ai' | 'rule';
  /** With a line for the place of a mod's loot file: the file he approved for it, by its whole path in the working copy (loot/record.ts). */ file?: string;
}
export interface LedgerEntry extends ProposedEntry { batch: string; path: string }
export interface NamedCounts { name: string; nominal: number; min: number }
export interface Subcategory { id: string | null; said: string }
/** What the owner approved for one types file: a category percentage, or (without `percent`) an item he set himself. What is remembered is worked out from these notes of the batches in effect (batch/economy.ts), so a restore brings it back too. */
export interface EconomyNote {
  path: string;
  /** The proposal it comes from (GR-097). */
  proposal: string;
  category?: string | null; percent?: number;
  /** The percentage is for one subcategory of the category only: its number in the owner's own list (null: the items in none of them), and what it was called then. Never in a server file. */
  group?: Subcategory;
  /** The percentage it had until then. */
  was?: number;
  /** A percentage for a whole category takes the place of the ones its subcategories had: those, with what they were. */
  parts?: (Subcategory & { was: number })[];
  /** Items put back to stock, with the numbers they then have; `was`: who had set them until then. */
  follow?: (NamedCounts & { was?: 'hand' | 'outside' })[];
  /** Items the owner set himself, or chose to leave at the number they have: the numbers they then have. `was`: who decided them until then, when that is known. */
  keep?: (NamedCounts & { was?: 'percent' | 'outside' })[];
  /** Stock amounts the owner typed, and the ones they replace. */
  stock?: (NamedCounts & { was: { nominal: number; min: number } })[];
}
/** Items of one loot file that got the same answer on the Sorting screen. */
export interface SortedItems {
  names: string[]; category: string | null;
  /** The subcategory: Studio's own, never in a server file. */
  group: string | null;
  /** Null: left as they are. */
  tiers: string[] | null;
  /** What their entries in the file said until then. */
  was: { category: string | null; tiers: string[] };
  /** What he had approved for them before, where that is not what their entries say: they were sorted in Studio only. */
  held?: { category: string | null; tiers: string[] };
  /** The change went into the file. Absent: these items are sorted in Studio only. */
  wrote?: true;
  /** The names of the subcategory and of the one before, as they were called then, for History. */
  said: string; before: string;
}
type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;
/** One change to the owner's list of subcategories, and the same in words. */
export type SavedListChange = WithoutId<ListChange> & { said: string };
/** What the owner approved on the Sorting screen for one loot file, or for the list of subcategories (then `path` is the map's limits file, which names the categories they belong to). Like the notes for Economy, what counts now is worked out from the batches in effect (sorting/state.ts). */
export interface SortingNote { path: string; /** The proposal it comes from (GR-097). */ proposal: string; items?: SortedItems[]; list?: SavedListChange[] }
export interface BatchRecord {
  batch: string; createdAt: string; summary: string;
  /** `created` (T5): the batch made this file (it is not in the "before" snapshot; sha256Before is then the empty file's).
   *  `deleted` (T6): the batch deleted this file (it is not in the "after" snapshot; sha256After is then the empty file's). */
  files: { path: string; created?: true; deleted?: true; sha256Before: string; sha256After: string }[];
  entries: LedgerEntry[];
  /** What the owner decided about the Economy percentages with this batch; absent when nothing (and in records from before this was kept). */
  economy?: EconomyNote[];
  /** What he approved on the Sorting screen; absent when nothing. */
  sorting?: SortingNote[];
  tags: { before: string; after: string };
}
export interface RollbackRecord {
  id: string; createdAt: string; target: string; targetCommit: string; undone: string[];
  tags: { before: string; after: string };
}
export interface Ledger {
  batches: BatchRecord[]; rollbacks: RollbackRecord[];
  /** F-169: the batches whose changes are in the files right now, worked out from Git history when the ledger is read. Absent when Git could not be asked. */
  inEffect?: string[];
  /** F-204: set when a snapshot tag the ancestry needs is missing and its commit cannot be found again from history. Statuses are then "unavailable", never a guess. */
  unavailable?: string;
  /** Codex X-4, X-9 (23 Dec): which of the records above is gone or is not as Studio saved it. `unavailable` is then set too. */
  damaged?: string;
  /** The names of all record files, also of the ones that are no use: the next batch or restore never takes a number that has a file. */
  ids?: string[];
}

/** F-225: "no Git repository" is established only when there is no `.git` entry here or in any folder above (and no GIT_DIR): any other failure to ask Git is not an absence. */
function repositoryMayExist(dir: string): boolean {
  if (process.env.GIT_DIR) return true;
  for (let d = resolve(dir); ; ) {
    if (existsSync(join(d, '.git'))) return true;
    const up = dirname(d);
    if (up === d) return false;
    d = up;
  }
}

export const canonicalJson = (v: unknown): string => JSON.stringify(v, null, 2) + '\n';
const pad = (n: number) => String(n).padStart(4, '0');

/**
 * Codex X-7 of 24 Dec: is this built like a record Studio writes? One that is not is treated like one that cannot be read, so nothing works with it and History can still say what is wrong.
 * Only the build is looked at, not whether the numbers make sense (batch/economy.ts does that).
 */
function builtLikeARecord(v: any, id: string): boolean {
  const text = (x: unknown) => typeof x === 'string';
  const thing = (x: any) => !!x && typeof x === 'object';
  const list = (x: unknown, each: (i: any) => boolean) => Array.isArray(x) && x.every(each);
  const orNull = (x: unknown) => x === null || text(x);
  if (!thing(v) || !text(v.createdAt) || !thing(v.tags) || !text(v.tags.before) || !text(v.tags.after)) return false;
  if (id.startsWith('R-')) return v.id === id && text(v.target) && text(v.targetCommit) && list(v.undone, text);
  const counts = (c: any) => thing(c) && typeof c.nominal === 'number' && typeof c.min === 'number';
  const said = (w: any) => thing(w) && orNull(w.category) && list(w.tiers, text);
  const part = (g: any) => thing(g) && orNull(g.id) && text(g.said);
  const items = (x: unknown, more: (i: any) => boolean = () => true) => x === undefined || list(x, (i) => counts(i) && text(i.name) && more(i));
  return v.batch === id && text(v.summary) && list(v.files, (f) => thing(f) && text(f.path))
    && list(v.entries, (e) => thing(e) && [e.path, e.item, e.field, e.oldValue, e.newValue].every(text) && (e.file === undefined || text(e.file)))
    && (v.economy === undefined || list(v.economy, (n) => thing(n) && text(n.path) && (n.category === undefined || n.category === null || text(n.category))
      && (n.percent === undefined || typeof n.percent === 'number') && (n.group === undefined || part(n.group)) && (n.parts === undefined || list(n.parts, (g) => part(g) && typeof g.was === 'number')) && items(n.follow) && items(n.keep) && items(n.stock, (s) => counts(s.was))))
    && (v.sorting === undefined || list(v.sorting, (n) => thing(n) && text(n.path) && (n.list === undefined || list(n.list, (c) => isListChange(c) && text(c.said)))
      && (n.items === undefined || list(n.items, (i) => thing(i) && list(i.names, text) && orNull(i.category) && orNull(i.group) && (i.tiers === null || list(i.tiers, text)) && said(i.was) && (i.held === undefined || said(i.held)) && text(i.said) && text(i.before)))));
}

export const STRANGE = 'holds something Studio never writes';
export type RecordFault = 'cannot be read' | typeof STRANGE;
export const ownRecord = (ids: string[], fault: string) => `its own record of ${ids.join(', ')} in ${LEDGER_DIR} ${fault}`;

/** The ledger files only (no Git question). `each`: the bytes of every record as they are read, and what is wrong with one that is no use, which is then left out; without it nothing is looked at but whether it can be read. */
export function readLedgerRecords(repoRoot: string, each?: (id: string, bytes: Buffer, fault: RecordFault | null) => void): Ledger {
  const dir = join(repoRoot, LEDGER_DIR);
  const ids: string[] = [];
  const ledger: Ledger = { batches: [], rollbacks: [], ids };
  if (!existsSync(dir)) return ledger;
  for (const f of readdirSync(dir).sort()) {
    const m = /^([BR])-(\d{4,})\.json$/.exec(f);
    if (!m) continue;
    const id = f.slice(0, -'.json'.length);
    ids.push(id);
    let bytes: Buffer = Buffer.alloc(0); let rec: any = null; let fault: RecordFault | null = 'cannot be read';
    try { bytes = readFileSync(join(dir, f)); rec = JSON.parse(bytes.toString('utf8')); if (rec && typeof rec === 'object') fault = !each || builtLikeARecord(rec, id) ? null : STRANGE; if (fault) throw new Error(`${f} is not a record`); } catch (e) { if (!each) throw e; } // a power cut can leave an empty file, and another program can hold one (Windows pre-mortem; second review, 4)
    each?.(id, bytes, fault);
    if (!fault) (m[1] === 'B' ? ledger.batches : ledger.rollbacks).push(rec);
  }
  return ledger;
}

/**
 * F-198: the ledger and the Git ancestry read ONCE. `inEffectAt` answers for any commit from the same tag list and the same caches, so a caller that needs the batches
 * in effect at HEAD and at another commit (the rollback plan) does not ask Git for the same things again. The answer for a commit never changes within one reading.
 */
export function readLedgerWithHistory(repoRoot: string, at = 'HEAD'): { ledger: Ledger; inEffectAt: (commit: string) => Set<string> | null } {
  const read = new Map<string, Buffer>();
  const faulty = new Map<RecordFault, string[]>();
  const ledger = readLedgerRecords(repoRoot, (id, bytes, fault) => { read.set(id, bytes); if (fault) faulty.set(fault, [...(faulty.get(fault) ?? []), id]); });
  const useless = faulty.size ? [...faulty].map(([fault, ids]) => ownRecord(ids, fault)).join(', and ') : null;
  const inEffectAt = ancestryReader(repoRoot, ledger, at, { read, useless });
  try {
    const now = inEffectAt(at); // FR4 (X-37): a caller that has pinned HEAD to one commit asks for that commit, not for the moving name
    if (now) ledger.inEffect = [...now];
    // F-219: the old accumulated lists are for a ledger with no Git repository at all; an existing repository whose history cannot be read is "unavailable", never guessed
    else if (repositoryMayExist(repoRoot)) ledger.unavailable = 'The status of the changes is unavailable: Studio could not read the history of this Git repository.';
  } catch (e) {
    if (e instanceof BatchError && e.code === 'history-unavailable') { ledger.unavailable = e.message; ledger.damaged = (e as DamagedRecords).damaged; } else throw e;
  }
  if (useless && !ledger.unavailable) ledger.unavailable = `The status of the changes is unavailable: ${useless}.`; // no Git to ask
  return { ledger, inEffectAt };
}

export function readLedger(repoRoot: string): Ledger {
  return readLedgerWithHistory(repoRoot).ledger;
}

/**
 * F-169: which batches are in effect at `commit`, from Git ancestry instead of accumulated "undone" lists.
 * A rollback puts the files back exactly as they were at its target, so the state after a rollback is the state at its target;
 * batches made after the rollback are then added on top. Without any rollback behind `commit`, the batches are the ones whose "after" snapshot is behind it.
 * F-204: a snapshot whose tag has been deleted is found again from the commit that added its ledger record (every batch and rollback commit holds its own record);
 * when even that fails, this throws a "history-unavailable" error instead of guessing.
 * Returns null when Git cannot be asked (not a repository).
 */
export function batchesInEffectAt(repoRoot: string, ledger: Ledger, commit: string): Set<string> | null {
  return ancestryReader(repoRoot, ledger)(commit);
}

/** F-198: the body of `batchesInEffectAt`, kept as a reader so that several commits can be asked about with one tag list and shared caches. A commit's answer (a set, null or the error) is kept. */
function ancestryReader(repoRoot: string, ledger: Ledger, pinned = 'HEAD', files?: RecordFiles): (commit: string) => Set<string> | null {
  type Outcome = { set: Set<string> | null } | { error: unknown };
  const outcomes = new Map<string, Outcome>();
  let ctx: ((commit: string) => Set<string> | null) | null | undefined;
  return (commit) => {
    let o = outcomes.get(commit);
    if (!o) {
      try {
        if (ctx === undefined) ctx = ancestryContext(repoRoot, ledger, pinned, files);
        o = { set: ctx ? ctx(commit) : null };
      } catch (e) { o = { error: e }; }
      outcomes.set(commit, o);
    }
    if ('error' in o) throw o.error;
    return o.set;
  };
}

type DamagedRecords = BatchError & { damaged?: string };
/** The record files as they were read: the bytes of each, and what is wrong with the ones that make no sense at all, in words. */
interface RecordFiles { read: ReadonlyMap<string, Buffer>; useless: string | null }
/**
 * Codex X-4, X-9 (23 Dec): is every record of Studio's own still there, and still what Studio saved? With one gone, or changed, the others would tell a different story
 * and it would look whole. Asked of Git: the snapshot tags behind `at` name the records there must be, and the commit holds each record's bytes. Only line endings may differ
 * (a copy of the folder made by another Git program). Returns what is wrong, in words, or null.
 * Not a loss: the record of the newest save itself, when that save failed and only its commit could not be taken back. Its files, its record and its "after" tag are
 * gone again, so the other records tell what is on disk; "Fix this for me" takes the commit back.
 */
function damagedRecords(repoRoot: string, at: string, behind: Set<string>, known: ReadonlySet<string>, { read, useless }: RecordFiles): string | null {
  if (useless) return useless;
  const tree = gitTextSync(repoRoot, ['ls-tree', '-z', '--full-tree', at, '--', `${LEDGER_DIR}/`]);
  if (tree === null) { if (!read.size && !behind.size) return null; throw new Error('git'); } // no record and no tag either: a repository without a commit
  const saved = new Map(tree.split('\0').flatMap((line) => { const m = /^\d+ blob ([0-9a-f]+)\t.*\/([BR]-\d{4,})\.json$/.exec(line); return m ? [[m[2]!, m[1]!] as const] : []; }));
  const due = new Set([...saved.keys(), ...[...behind].flatMap((t) => /^studio\/([BR]-\d{4,})-after$/.exec(t)?.[1] ?? [])]);
  const takenBack = (id: string) => !known.has(`studio/${id}-after`) && gitTextSync(repoRoot, ['ls-tree', '-z', '--full-tree', `${at}^`, '--', `${LEDGER_DIR}/${id}.json`]) === '';
  const lost = [...due].filter((id) => !read.has(id) && !takenBack(id)).sort();
  if (lost.length) return `its own record of ${lost.join(', ')} is missing from ${LEDGER_DIR}`;
  const there = [...saved.keys()].filter((id) => read.has(id)).sort();
  const isIt = (id: string, oid: string | undefined) => sameRecord(read.get(id)!, oid);
  const changed = there.filter((id) => !isIt(id, saved.get(id)));
  if (changed.length) return ownRecord(changed, 'is not as Studio saved it');
  // Codex X-6 of 24 Dec: a record that was altered and then saved in Git is the same as Git's newest copy. So each is also the one in the save it belongs to
  const asked = there.filter((id) => !isIt(id, origins.get(originKey(repoRoot, id))));
  if (!asked.length) return null;
  const first = firstSaved(repoRoot, at, asked, known);
  const untraced = asked.filter((id) => !first.has(id));
  if (untraced.length) return ownRecord(untraced, 'cannot be checked, because the save it belongs to could not be found in Git');
  const altered = asked.filter((id) => !isIt(id, first.get(id)));
  if (altered.length) return ownRecord(altered, `${STRANGE}: it was changed after that save, and the change was saved in Git`);
  for (const id of asked) origins.set(originKey(repoRoot, id), first.get(id)!);
  return null;
}

/** Are these the bytes Git holds as `oid`? Only line endings may differ (a copy of the folder made by another Git program). */
const sameRecord = (b: Buffer, oid: string | undefined): boolean => gitBlobOid(b) === oid || gitBlobOid(Buffer.from(b.toString('latin1').replace(/\r\n/g, '\n'), 'latin1')) === oid;

/**
 * F-336: the record of one batch, for the check of its backup. That check compares the snapshots with what the record says, so it proves something only when the record is the one Studio
 * saved with that batch, byte for byte, and speaks of that batch's own two snapshots. The records of other batches do not matter here (F-306). Null: there is no record of it.
 */
export function recordToCheckBy(repoRoot: string, id: string): BatchRecord | null {
  const own: { bytes?: Buffer; fault?: RecordFault | null } = {};
  const record = readLedgerRecords(repoRoot, (x, bytes, fault) => { if (x === id) Object.assign(own, { bytes, fault }); }).batches.find((b) => b.batch === id);
  const cannot = (fault: string) => new BatchError('history-unavailable', `Studio cannot check the backup of ${id}: ${ownRecord([id], fault)}. ${PUT_BACK}`);
  if (own.fault) throw cannot(own.fault);
  if (!own.bytes || !record) return null;
  if (!sameRecord(own.bytes, origins.get(originKey(repoRoot, id)))) {
    let saved: string | undefined;
    try { saved = firstSaved(repoRoot, 'HEAD', [id], new Set([`studio/${id}-after`])).get(id); }
    catch { throw new BatchError('git-failed', `Studio cannot check the backup of ${id} just now, because Git gave no answer. Nothing was changed. Try again.`); }
    if (!saved) throw cannot('cannot be checked, because the save it belongs to could not be found in Git');
    if (!sameRecord(own.bytes, saved)) throw cannot('is not as Studio saved it');
  }
  if (record.tags.before !== `studio/${id}-before` || record.tags.after !== `studio/${id}-after`) throw cannot(STRANGE);
  return record;
}

/** The bytes of each record in the save it belongs to, as Git's object id. That save never changes, so a record this Studio wrote itself, or has looked up before, is not asked for again. */
const origins = new Map<string, string>();
const originKey = (repoRoot: string, id: string) => `${resolve(repoRoot)}\0${id}`;
/** Asked of Git: the record in the commit of its own "after" snapshot, or, without that tag, in the first commit that has it. */
function firstSaved(repoRoot: string, at: string, ids: string[], known: ReadonlySet<string>): Map<string, string> {
  const out = new Map<string, string>();
  const tagged = ids.filter((id) => known.has(`studio/${id}-after`));
  if (tagged.length) {
    const answer = gitTextSync(repoRoot, ['cat-file', '--batch-check=%(objecttype) %(objectname)'], tagged.map((id) => `refs/tags/studio/${id}-after:${LEDGER_DIR}/${id}.json\n`).join(''));
    if (answer === null) throw new Error('git');
    for (const [i, line] of answer.split('\n').entries()) { const m = /^blob ([0-9a-f]+)$/.exec(line); if (m && tagged[i]) out.set(tagged[i]!, m[1]!); }
  }
  const rest = ids.filter((id) => !out.has(id));
  if (rest.length) {
    const log = gitTextSync(repoRoot, ['log', '--topo-order', '--diff-filter=A', '--no-renames', '--raw', '--no-abbrev', '--format=', at, '--', `${LEDGER_DIR}/`]);
    if (log === null) throw new Error('git');
    // newest first, so the last word is the oldest commit's
    for (const line of log.split('\n')) { const m = /^:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) A\t.*\/([BR]-\d{4,})\.json$/.exec(line); if (m && rest.includes(m[2]!)) out.set(m[2]!, m[1]!); }
  }
  return out;
}

function ancestryContext(repoRoot: string, ledger: Ledger, pinned = 'HEAD', files?: RecordFiles): ((commit: string) => Set<string> | null) | null {
  const all = gitTextSync(repoRoot, ['tag', '--list', 'studio/*']);
  if (all === null) return null;
  const known = new Set(all.split('\n').map((t) => t.trim()).filter(Boolean));
  const mergedCache = new Map<string, Set<string>>();
  const merged = (c: string): Set<string> => {
    let m = mergedCache.get(c);
    if (!m) {
      const out = gitTextSync(repoRoot, ['tag', '--merged', c, '--list', 'studio/*']);
      if (out === null) throw new Error('git');
      m = new Set(out.split('\n').map((t) => t.trim()).filter(Boolean));
      mergedCache.set(c, m);
    }
    return m;
  };
  const unavailable = (what: string): never => {
    throw new BatchError('history-unavailable', `The status of the changes is unavailable: Studio cannot tell which changes are in effect, because the snapshot tag for ${what} is missing and its commit could not be found again in Git history.`);
  };
  /** The commit of a snapshot: its tag when the tag exists, otherwise the commit that added the record's ledger file. */
  const recovered = new Map<string, string>();
  const refOf = (id: string, tag: string): string => {
    if (known.has(tag)) return tag;
    let c = recovered.get(id);
    if (!c) {
      // F-216: in a shallow repository the commit that "added" a file may only be the edge of the history, not the real commit, so it is not trusted
      if (gitTextSync(repoRoot, ['rev-parse', '--is-shallow-repository'])?.trim() === 'true') return unavailable(`${id} (${tag}), and this repository's history is shallow`);
      const log = gitTextSync(repoRoot, ['log', '--diff-filter=A', '--format=%H', pinned, '--', `${LEDGER_DIR}/${id}.json`]); // FR5 (X-48): searched from the commit the caller pinned, not the moving name
      c = log?.split('\n').map((l) => l.trim()).filter(Boolean).pop();
      if (!c) return unavailable(`${id} (${tag})`);
      recovered.set(id, c);
    }
    return c;
  };
  /** Is the snapshot of `id` (tag `tag`) behind `c`? */
  const behindOf = (c: string, id: string, tag: string): boolean => {
    if (known.has(tag)) return merged(c).has(tag);
    const code = gitCodeSync(repoRoot, ['merge-base', '--is-ancestor', refOf(id, tag), c]);
    if (code === null) throw new Error('git');
    return code === 0;
  };
  let whole = !files;
  const cache = new Map<string, Set<string>>();
  const at = (c: string): Set<string> => {
    if (!whole) {
      const damaged = damagedRecords(repoRoot, pinned, known.size ? merged(pinned) : new Set(), known, files!);
      if (damaged) throw Object.assign(new BatchError('history-unavailable', `The status of the changes is unavailable. Studio cannot tell which of them are in effect: ${damaged}. ${PUT_BACK}`), { damaged });
      whole = true;
    }
    const hit = cache.get(c);
    if (hit) return hit;
    const behind = (b: BatchRecord, from = c) => behindOf(from, b.batch, b.tags.after);
    const last = ledger.rollbacks.filter((r) => behindOf(c, r.id, r.tags.after)).sort((a, b) => (a.id < b.id ? -1 : 1)).pop();
    let out: Set<string>;
    if (!last) out = new Set(ledger.batches.filter((b) => behind(b)).map((b) => b.batch));
    else {
      out = new Set(at(last.targetCommit));
      const rollbackRef = refOf(last.id, last.tags.after);
      for (const b of ledger.batches) if (behind(b) && !behind(b, rollbackRef)) out.add(b.batch);
    }
    cache.set(c, out);
    return out;
  };
  return (commit) => {
    try {
      return at(commit);
    } catch (e) {
      if (e instanceof BatchError) throw e;
      return null;
    }
  };
}
/**
 * The next number that is free among Studio's records AND among its snapshots in Git (`tags`: the names of the snapshots there are). A snapshot can be left without a record: by a save that
 * was stopped before it wrote anything, or by one made on another branch. Taking its number again made every later save fail (F-163). A number that is skipped does no harm.
 */
export const nextId = (ledger: Ledger, kind: 'B' | 'R', tags: string[] = []): string => {
  const named = tags.flatMap((t) => /^studio\/([BR]-\d{4,})-/.exec(t)?.[1] ?? []).filter((id) => id.startsWith(kind));
  const ids = [...(ledger.ids?.filter((id) => id.startsWith(kind)) ?? (kind === 'B' ? ledger.batches.map((b) => b.batch) : ledger.rollbacks.map((r) => r.id))), ...named].map((s) => Number(s.slice(2)));
  return `${kind}-${pad(Math.max(0, ...ids) + 1)}`;
};
/**
 * FR1 (X-7): the temp file is created exclusively (flag wx). A file that already has that name is not Studio's: it is never overwritten and never deleted, and the record is not written.
 * Only a temp file this call created is removed when the write fails.
 */
export function writeLedgerFile(repoRoot: string, id: string, rec: unknown): string {
  const rel = `${LEDGER_DIR}/${id}.json`;
  const full = join(repoRoot, rel);
  mkdirSync(join(repoRoot, LEDGER_DIR), { recursive: true });
  const tmp = full + '.tmp';
  let created = false;
  try {
    let fd: number;
    try { fd = openSync(tmp, 'wx'); } // the file counts as this call's own only once the exclusive create has succeeded; any create error leaves the name alone
    catch (e) {
      if ((e as { code?: string }).code === 'EEXIST') throw Object.assign(new BatchError('external-change', `A file named ${LEDGER_DIR}/${id}.json.tmp is already there and Studio cannot tell whose it is, so it did not write the record of ${id} and did not touch that file. What to do: move or delete ${LEDGER_DIR}/${id}.json.tmp yourself (look at it first if you are not sure what it is).`), { ledgerTmp: true });
      throw e;
    }
    created = true;
    const bytes = Buffer.from(canonicalJson(rec));
    try { writeFileSync(fd, bytes); fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(tmp, full);
    origins.set(originKey(repoRoot, id), gitBlobOid(bytes));
  } catch (e) {
    if (created) { try { rmSync(tmp, { force: true }); } catch { /* the real error is the one to show */ } }
    throw e;
  }
  return rel;
}

/** The batches whose changes are not in the files now. From Git ancestry when known (F-169); otherwise the union of the rollback records' lists. */
export const undoneBatches = (l: Ledger): Set<string> => {
  if (l.inEffect) { const on = new Set(l.inEffect); return new Set(l.batches.map((b) => b.batch).filter((id) => !on.has(id))); }
  return new Set(l.rollbacks.flatMap((r) => r.undone));
};

/** A row of History, and which value it is about: the same one in a later batch takes its place. */
interface Row { entry: LedgerEntry; key: string; /** The subcategory whose percentage it is. */ part?: string | null }
const valueKey = (e: { path: string; item: string; field: string }) => `${e.path}\0${e.item}\0${e.field}`;
/** The percentage of one subcategory. Known by its own number: it can get another name. */
const partKey = (n: EconomyNote, id: string | null) => `${valueKey({ path: n.path, item: n.category ?? '', field: 'percentOfStock' })}\0${id ?? ''}`;

/** GR-097 (Codex X-5 of 23 Dec): what a batch made Studio remember for Economy, as rows like its file changes: what it was, what it became, and by which proposal. For Sorting: sorting-rows.ts. */
function economyRows(b: BatchRecord): Row[] {
  return (b.economy ?? []).flatMap((n) => {
    const row = (item: string, field: string, oldValue: string | number, newValue: string | number): Row[] => {
      const entry: LedgerEntry = { batch: b.batch, path: n.path, item, field, oldValue: String(oldValue), newValue: String(newValue), proposal: n.proposal, source: 'manual' };
      return oldValue === newValue ? [] : [{ entry, key: valueKey(entry) }];
    };
    const by = { hand: 'you', percent: 'the percentage', outside: 'something outside Studio' };
    const part = (g: Subcategory, was: number | undefined) => row(`${n.category}, ${g.said}`, 'percentOfStock', `${was}%`, `${n.percent}%`).map((r): Row => ({ ...r, key: partKey(n, g.id), part: g.id }));
    return [
      ...(n.percent === undefined ? [] : n.group ? part(n.group, n.was) : [...row(n.category ?? 'Items without a category', 'percentOfStock', `${n.was}%`, `${n.percent}%`), ...(n.parts ?? []).flatMap((g) => part(g, g.was))]),
      ...(n.stock ?? []).flatMap((s) => [...row(s.name, 'stockNominal', s.was.nominal, s.nominal), ...row(s.name, 'stockMin', s.was.min, s.min)]),
      ...(n.follow ?? []).flatMap((f) => (f.was ? row(f.name, 'setBy', by[f.was], by.percent) : [])),
      ...(n.keep ?? []).flatMap((k) => (k.was ? row(k.name, 'setBy', by[k.was], by.hand) : [])),
    ];
  });
}
export interface StatusRow { entry: LedgerEntry; status: string }
/** Every change of every batch with its status now: what it made Studio remember first, then the numbers in the files. */
export function computeStatuses(l: Ledger): StatusRow[] {
  const all = new Map(l.batches.map((b) => [b, [...economyRows(b), ...b.entries.map((entry): Row => ({ entry, key: valueKey(entry) }))]])); const undone = l.unavailable ? new Set<string>() : undoneBatches(l); const sorting = sortingRows(l.batches, undone);
  if (l.unavailable) return l.batches.flatMap((b) => [...sorting.get(b.batch)!, ...all.get(b)!].map(({ entry }) => ({ entry, status: 'unavailable' })));
  const rows: StatusRow[] = [];
  // F-173: for each value (path, item, field) the batches that are in effect and set it, in ledger order; found once, not by searching every batch for every entry
  const setBy = new Map<string, string[]>();
  /** The subcategories of a category of a file that had a percentage until now. */ const partsOf = new Map<string, Set<string>>();
  for (const b of l.batches) {
    if (undone.has(b.batch)) continue;
    // a number the owner types for an item also decides who sets it from then on
    const typed = b.entries.filter((e) => e.source === 'manual' && (e.field === 'nominal' || e.field === 'min')).map((e) => valueKey({ ...e, field: 'setBy' }));
    // and a percentage for a whole category sets it for its subcategories, also for one that had the same percentage, or that is merged away: that is no row
    const parts = (b.economy ?? []).flatMap((n) => {
      if (n.percent === undefined) return [];
      const at = `${n.path}\0${n.category}`; const mine = partsOf.get(at) ?? new Set<string>(); partsOf.set(at, mine); if (n.group) { mine.add(partKey(n, n.group.id)); return []; } return [...mine];
    });
    for (const k of new Set([...all.get(b)!.map((r) => r.key), ...typed, ...parts])) { const list = setBy.get(k); if (list) list.push(b.batch); else setBy.set(k, [b.batch]); }
  }
  const gone = endedGroups(l.batches, undone);
  for (const b of l.batches) {
    for (const { entry, by } of sorting.get(b.batch)!) rows.push({ entry, status: undone.has(b.batch) ? 'rolled back' : by ? `replaced by ${by}` : 'in effect' });
    for (const { entry, key, part } of all.get(b)!) {
      if (undone.has(b.batch)) { rows.push({ entry, status: 'rolled back' }); continue; }
      // the first batch in ledger order that comes after this one, is in effect and sets the same value; or the one that merged the subcategory away or removed it
      const later = setBy.get(key)!.find((id) => id > b.batch) ?? (part ? gone.get(part) : undefined);
      rows.push({ entry, status: later ? `replaced by ${later}` : 'in effect' });
    }
  }
  return rows;
}
/** The value Studio last set and that is still in effect, or undefined when the file still holds its own value. */
export function effectiveValue(l: Ledger, path: string, item: string, field: string): string | undefined {
  if (l.unavailable) throw new BatchError('history-unavailable', l.unavailable);
  const undone = undoneBatches(l);
  let v: string | undefined;
  for (const b of l.batches) {
    if (undone.has(b.batch)) continue;
    for (const e of b.entries) if (e.path === path && e.item === item && e.field === field) v = e.newValue;
  }
  return v;
}
