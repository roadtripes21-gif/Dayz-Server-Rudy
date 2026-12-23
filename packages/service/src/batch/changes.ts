// X1: which server files differ from an earlier point, for copying by hand (D-026). Read only: it asks Git and the ledger, and writes nothing.
import { git, gitText, managedChanges, STARTING_POINT } from './git';
import { readLedgerWithHistory, type BatchRecord } from './ledger';
import { checkRoots } from './paths';
import { BatchError } from './errors';

export interface ChangedFile {
  path: string;
  /** What to do with it on the server. */
  change: 'replace' | 'new' | 'delete';
  /** The Git object id of the bytes to copy; null for a file to delete. */
  oid: string | null;
  /** Batches that changed this file since the point and are in effect; empty when only something else changed it. Null: the ledger could not say. */
  batches: string[] | null;
  /** Batches that were in effect at the point and have been rolled back since. */
  undone: string[] | null;
  /** How many items those batches changed in this file. */
  items: number | null;
  /** On the list only because an export folder held it. `same`: it is as it was at the start (only with `every`). `unsure`: Studio knows of no change, but the owner did not say that all of that folder was copied. */
  again?: 'same' | 'unsure';
  /** With `unsure`: the working copy's file is as it was at the start. */
  asAtStart?: true;
}
/** Bytes Studio cannot name, for example a file the owner changed after it was exported: never the same as any other. */
export const UNKNOWN = '?';
/** One state a file may be in on the server: its bytes (null = no such file, or `UNKNOWN`) and the commit they come from. */
export interface Version { oid: string | null; commit: string }
/** For each file that was ever in an export folder: every state it may be in on the server now. More than one = the owner did not say. A file that is not in here is as it was at the start. */
export type OnServer = ReadonlyMap<string, readonly Version[]>;
export interface ChangedFiles {
  /** The commit compared with; null when Studio has not changed anything yet. */
  since: string | null;
  /** What `since` is: the point asked for, the data folder's first save (every change since the owner copied the files in), or the moment before Studio's first batch (what was saved in Git by hand before it is then not in `files`). */
  from: 'asked' | 'start' | 'first-batch' | 'none';
  head: string;
  files: ChangedFile[];
  /** What was given, with a line for every file in `files`. */
  onServer: OnServer;
  /** Files changed in the working copy but not saved in Git: not Studio's, and not in `files`. */
  outside: string[];
}

/**
 * Every managed file whose bytes at HEAD are not surely the ones on the server. What the server has is known file by file (`onServer`); a file without an entry is
 * compared with `since` (default: the data folder's first save, else just before Studio's first change). One commit cannot stand for the whole server: a folder may
 * hold some files and not others (Codex X-1). Throws when the point cannot be found: that is never "nothing changed".
 */
export async function changedFilesSince(o: { repoRoot: string; managedRoots: string[]; since?: string; onServer?: OnServer; /** also what changed since `since`, and every file in `onServer` */ every?: boolean }): Promise<ChangedFiles> {
  const roots = checkRoots(o.managedRoots);
  const known = o.onServer ?? new Map<string, readonly Version[]>();
  const head = (await gitText(o.repoRoot, ['rev-parse', '--verify', 'HEAD^{commit}'])).trim();
  const outside = (await managedChanges(o.repoRoot, roots)).sort();
  const { ledger, inEffectAt } = await wholeRecords(o.repoRoot, head, 'list the changed files');
  const start = o.since === undefined ? await startingPoint(o.repoRoot, head) : null;
  const point = o.since ?? start ?? ledger.batches[0]?.tags.before;
  if (point === undefined) {
    if (known.size) throw new BatchError('history-unavailable', 'Studio cannot list the changed files: it has a record of files copied to the server, but none of its own changes. Nothing was changed.');
    return { since: null, from: 'none', head, files: [], onServer: known, outside };
  }
  const found = await git(o.repoRoot, ['rev-parse', '--verify', '--quiet', '--end-of-options', `${point}^{commit}`], { allowFail: true });
  if (found.code !== 0) throw new BatchError('history-unavailable', `Studio cannot list the changed files: the saved point ${point} to compare with could not be found in Git history.`);
  const since = found.stdout.toString('utf8').trim();

  const [now, then] = [await filesAt(o.repoRoot, head, roots), await filesAt(o.repoRoot, since, roots)];
  const effect = new Map<string, ReturnType<typeof batchesBetween>>(); // by the commit a file is compared with
  const files: ChangedFile[] = []; const onServer = new Map(known);
  for (const path of [...new Set([...now.keys(), ...then.keys(), ...known.keys()])].sort((a, b) => (a < b ? -1 : 1))) {
    const oid = now.get(path)?.oid ?? null;
    const first: Version = { oid: then.get(path)?.oid ?? null, commit: since };
    const may = known.get(path) ?? [first];
    const differs = (o.every ? [first, ...may] : may).find((v) => v.oid !== oid);
    if (!differs && !(o.every && known.has(path))) continue;
    if (oid !== null && !/^100(644|755)$/.test(now.get(path)!.mode)) throw new BatchError('external-change', `${path} is a link, not a file, so it cannot be copied to the server. Studio did not make it: replace it with the real file.`);
    onServer.set(path, may);
    const change = oid === null ? 'delete' : may.every((v) => v.oid === null) ? 'new' : 'replace';
    if (!differs || differs.oid === UNKNOWN) { files.push({ path, change, oid, batches: [], undone: [], items: 0, ...(!differs ? { again: 'same' } : { again: 'unsure', ...(oid === first.oid ? { asAtStart: true } : {}) }) }); continue; }
    if (!effect.has(differs.commit)) effect.set(differs.commit, batchesBetween(ledger.batches, () => [inEffectAt(differs.commit), inEffectAt(head)]));
    const between = effect.get(differs.commit);
    if (!between) { files.push({ path, change, oid, batches: null, undone: null, items: null }); continue; }
    const made = between.made.filter((b) => b.files.some((x) => x.path === path));
    const names = new Set(made.flatMap((b) => b.entries.filter((e) => e.path === path).map((e) => e.item)));
    files.push({ path, change, oid, batches: made.map((b) => b.batch), undone: between.undone.filter((b) => b.files.some((x) => x.path === path)).map((b) => b.batch), items: names.size });
  }
  return { since, from: o.since !== undefined ? 'asked' : start ? 'start' : 'first-batch', head, files, onServer, outside };
}

/** Every managed file Git holds at a commit. */
async function filesAt(repoRoot: string, commit: string, roots: string[]): Promise<Map<string, { mode: string; oid: string }>> {
  const out = await gitText(repoRoot, ['ls-tree', '-r', '-z', '--full-tree', commit, '--', ...roots.map((r) => `:(literal)${r}`)]);
  return new Map(out.split('\0').filter(Boolean).map((line) => {
    const m = /^(\d{6}) [a-z]+ ([0-9a-f]+)\t([^]+)$/.exec(line);
    if (!m) throw new BatchError('git-failed', 'Studio could not list the changed files: Git gave an answer it does not know.');
    return [m[3]!, { mode: m[1]!, oid: m[2]! }];
  }));
}

/** Studio's own records, only when they are whole: with a batch missing from them the list could start too late, or name too little (review R-7). */
export async function wholeRecords(repoRoot: string, head: string, task: string): Promise<ReturnType<typeof readLedgerWithHistory>> {
  const saved = (await gitText(repoRoot, ['tag', '--merged', head, '--list', 'studio/B-*-after'])).split('\n').flatMap((t) => /^studio\/(B-\d+)-after$/.exec(t.trim())?.[1] ?? []);
  let read: ReturnType<typeof readLedgerWithHistory>;
  try { read = readLedgerWithHistory(repoRoot, head); }
  catch (e) {
    if (e instanceof BatchError) throw e;
    throw new BatchError('history-unavailable', `Studio cannot ${task}: one of its own records in studio/ledger cannot be read (${(e as Error).message}). Nothing was changed.`);
  }
  const have = new Set(read.ledger.batches.map((b) => b.batch));
  const lost = saved.filter((id) => !have.has(id));
  if (lost.length) throw new BatchError('history-unavailable', `Studio cannot ${task}: its own record of ${lost.join(', ')} is missing from studio/ledger. Put the file back from Git (it is saved there), then check again. Nothing was changed.`);
  return read;
}

/** The first save of a data folder Studio set up: the server files exactly as the owner copied them in. Null when this history does not begin with one (review R-5). */
export async function startingPoint(repoRoot: string, head: string): Promise<string | null> {
  const roots = (await gitText(repoRoot, ['rev-list', '--max-parents=0', head])).split('\n').filter(Boolean);
  if (roots.length !== 1) return null;
  return (await gitText(repoRoot, ['log', '-1', '--format=%s', roots[0]!])).startsWith(STARTING_POINT) ? roots[0]! : null;
}

/** Null when the history cannot say which batches are in effect: the files are still listed, only their batches are "not known". */
function batchesBetween(all: BatchRecord[], effect: () => [Set<string> | null, Set<string> | null]): { made: BatchRecord[]; undone: BatchRecord[] } | null {
  try {
    const [then, now] = effect();
    if (!then || !now) return null;
    return { made: all.filter((b) => now.has(b.batch) && !then.has(b.batch)), undone: all.filter((b) => then.has(b.batch) && !now.has(b.batch)) };
  } catch (e) {
    if (e instanceof BatchError && e.code === 'history-unavailable') return null;
    throw e;
  }
}
