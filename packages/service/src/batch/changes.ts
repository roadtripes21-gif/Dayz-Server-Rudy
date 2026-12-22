// X1: which server files differ from an earlier point, for copying by hand (D-026). Read only: it asks Git and the ledger, and writes nothing.
import { git, gitText, managedChanges } from './git';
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
}
export interface ChangedFiles {
  /** The commit compared with; null when Studio has not changed anything yet. */
  since: string | null;
  head: string;
  files: ChangedFile[];
  /** Files changed in the working copy but not saved in Git: not Studio's, and not in `files`. */
  outside: string[];
}

/** Every managed file that differs between `since` (default: just before Studio's first change) and `until` (default: HEAD). Throws when the point cannot be found: that is never "nothing changed". */
export async function changedFilesSince(o: { repoRoot: string; managedRoots: string[]; since?: string; until?: string }): Promise<ChangedFiles> {
  const roots = checkRoots(o.managedRoots);
  const head = (await gitText(o.repoRoot, ['rev-parse', '--verify', `${o.until ?? 'HEAD'}^{commit}`])).trim();
  const outside = (await managedChanges(o.repoRoot, roots)).sort();
  const { ledger, inEffectAt } = readLedgerWithHistory(o.repoRoot, head);
  const point = o.since ?? ledger.batches[0]?.tags.before;
  if (point === undefined) return { since: null, head, files: [], outside };
  const found = await git(o.repoRoot, ['rev-parse', '--verify', '--quiet', '--end-of-options', `${point}^{commit}`], { allowFail: true });
  if (found.code !== 0) throw new BatchError('history-unavailable', `Studio cannot list the changed files: the saved point ${point} to compare with could not be found in Git history.`);
  const since = found.stdout.toString('utf8').trim();

  const files = parseRawDiff(await gitText(o.repoRoot, ['diff', '--raw', '--no-abbrev', '--no-renames', '-z', since, head, '--', ...roots.map((r) => `:(literal)${r}`)]));
  const known = batchesBetween(ledger.batches, () => [inEffectAt(since), inEffectAt(head)]);
  return {
    since, head, outside,
    files: files.map((f) => {
      if (!known) return { ...f, batches: null, undone: null, items: null };
      const made = known.made.filter((b) => b.files.some((x) => x.path === f.path));
      const names = new Set(made.flatMap((b) => b.entries.filter((e) => e.path === f.path).map((e) => e.item)));
      return { ...f, batches: made.map((b) => b.batch), undone: known.undone.filter((b) => b.files.some((x) => x.path === f.path)).map((b) => b.batch), items: names.size };
    }),
  };
}

/** `git diff --raw -z`: ":oldmode newmode oldoid newoid STATUS", then the path. */
function parseRawDiff(raw: string): Pick<ChangedFile, 'path' | 'change' | 'oid'>[] {
  const parts = raw.split('\0');
  const out: Pick<ChangedFile, 'path' | 'change' | 'oid'>[] = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const m = /^:\d{6} (\d{6}) [0-9a-f]+ ([0-9a-f]+) ([A-Z])$/.exec(parts[i]!);
    const path = parts[i + 1]!;
    if (!m) throw new BatchError('git-failed', 'Studio could not list the changed files: Git gave an answer it does not know.');
    const [, mode, oid, status] = m;
    if (status === 'D') { out.push({ path, change: 'delete', oid: null }); continue; }
    if (mode !== '100644' && mode !== '100755') throw new BatchError('external-change', `${path} is a link, not a file, so it cannot be copied to the server. Studio did not make it: replace it with the real file.`);
    out.push({ path, change: status === 'A' ? 'new' : 'replace', oid: oid! });
  }
  return out;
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
