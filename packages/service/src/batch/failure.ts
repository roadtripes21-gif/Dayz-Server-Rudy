// R1: what Studio records when a run fails and cannot put everything back. "Fix this for me" works only from this record: it touches exactly these files,
// and only while each is still in a state Studio left it in (the snapshot's bytes or the run's bytes, compared by Git object id). Anything else is
// someone else's work and stops the fix. The record is kept by the service (its SQLite file) until the fix succeeds.
import { randomUUID } from 'node:crypto';
import { lstat, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { git } from './git';
import { BatchError } from './errors';
import { LEDGER_DIR } from './ledger';
import { tagTarget, currentBranch } from './fixstate';

export interface FailedFile {
  path: string;
  /** Git blob id of the file in the snapshot (the commit the run started from), or null when the snapshot has no such file. */
  snapshotOid: string | null;
  /** Git blob id of the bytes the run wrote, or null when the run deleted the file. */
  runOid: string | null;
  /** A save's own edits (text in base64), kept in the note of a run that is going on: from them the bytes it was writing can be made again. Absent for a restore: those bytes are in Git. */
  edits?: { start: number; end: number; text: string }[];
  /** F-329: what this file was when a restore failed, when that was neither version although Git had been told to write it (fixstate.ts, workingOid): perhaps half of it, or nothing. */
  left?: string;
  /** F-695: a restore gives this file another name that differs in capitals only, on a disk where the two are one file (Windows). `path` is the name it has before, this the name it gets, and `runOid` the bytes it then has. */
  alsoCalled?: string;
}
/**
 * F-349 (Codex X-2 of 26 Dec 2026): what Studio saw of Git's lock files, so that it can show which ones are its own. Never judged by how old a file is: one that another program made just
 * before a save looks as new as Studio's own.
 */
export interface LockWatch {
  /** Lock names that were taken already when Studio's Git was about to start: somebody else's, whatever happens under that name later on. */
  there: string[];
  /** When Studio began: a lock file that says it is older than this is not claimed either. */
  from: string;
  /** Written once Studio's Git is no longer at work for this run: exactly the lock files that had come in the meantime (name, size and time). Nothing that comes later is claimed. */
  own?: string[];
  /** Only these names are looked at any more: a later run looks after the others (stopped.ts, stillOwn, F-480). */
  only?: string[];
}
export interface FailureRecord {
  /** X-16: this failure's own identity. Batch ids can be used again; this never is. The fix and the stored note are addressed by it. */
  uid: string;
  id: string; kind: 'batch' | 'rollback'; createdAt: string;
  /** The failure message without terminal commands. */
  plain: string;
  /** The commit the run started from (the "before" snapshot). */
  preHead: string;
  /** The commit the run itself made and could not take back, or ''. */
  made: string;
  tags: { before: string; after: string };
  /** X-16: what the two snapshot tags pointed at when the failure was recorded (null: no such tag). The fix deletes a tag only while it still points there. */
  tagOids: { before: string | null; after: string | null };
  /** X-21: the branch HEAD was on (full ref name, or '' when detached). The fix moves only this branch. */
  branch: string;
  ledgerRel: string;
  /** Git blob id of the ledger record the run wrote, or null when none was written. */
  ledgerOid: string | null;
  /** The text of that record, kept in the note of a run that is going on, so that a half-written one is recognised. */
  ledgerText?: string;
  files: FailedFile[];
  /** This is the note of a run that had only just begun (stopped.ts), not of one that failed. Found at a later start it means that Studio was stopped in the middle. */
  running?: true;
  /** The run is complete: its commit and both its snapshots are made, and nothing takes it back any more. Only Git's staging area may still have to follow (stopped.ts, F-334). */
  saved?: true;
  /** The run failed, and everything of it was put back. Only a lock file that Git left may still be there (stopped.ts, F-334): the files are the owner's again. */
  putBack?: true;
  /** Which lock files of Git are this run's (stopped.ts, F-349). A note without this, from an older Studio, can show of none that it is its own. */
  locks?: LockWatch;
}

const ZERO = /^0+$/;

/** A rollback touches every managed file that differs between where it started and the chosen point. */
export async function rollbackFiles(repoRoot: string, preHead: string, target: string, roots: string[]): Promise<FailedFile[]> {
  const out = (await git(repoRoot, ['diff', '--raw', '--no-abbrev', '--no-renames', '-z', preHead, target, '--', ...roots])).stdout.toString('utf8').split('\0').filter(Boolean);
  const files: FailedFile[] = [];
  for (let i = 0; i + 1 < out.length; i += 2) {
    const f = out[i]!.replace(/^:/, '').split(' '); // mode mode oldOid newOid status
    files.push({ path: out[i + 1]!, snapshotOid: ZERO.test(f[2]!) ? null : f[2]!, runOid: ZERO.test(f[3]!) ? null : f[3]! });
  }
  return files;
}

/** Are these two names one file on this disk? */
async function oneFile(repoRoot: string, a: string, b: string): Promise<boolean> {
  const look = (rel: string) => lstat(join(repoRoot, rel), { bigint: true }).catch(() => null); const [x, y] = [await look(a), await look(b)];
  return !!x && !!y && x.isFile() && x.ino === y.ino && x.dev === y.dev;
}
/**
 * F-695: Git lists a file that got other capitals as two: the old name goes, the new one comes. On Windows' disk they are one file, so it is there under both names, and looking at each apart takes the
 * one that is still to come for somebody else's. Here such a file stands once: under the name it has now, with the bytes the restore gives it. Where capitals make two files, nothing changes.
 */
export async function asOnDisk(repoRoot: string, files: FailedFile[]): Promise<FailedFile[]> {
  const goes = new Map(files.filter((f) => f.runOid === null).map((f) => [f.path.toLowerCase(), f.path])); const comes = new Map<string, FailedFile>();
  for (const f of files) { const now = f.snapshotOid === null ? goes.get(f.path.toLowerCase()) : undefined; if (now !== undefined && !comes.has(now) && (await oneFile(repoRoot, now, f.path))) comes.set(now, f); }
  const again = new Set(comes.values());
  return files.filter((f) => !again.has(f)).map((f) => { const to = comes.get(f.path); return to ? { ...f, runOid: to.runOid, alsoCalled: to.path } : f; });
}

/**
 * F-695: Studio never renames a folder, so on Windows one can keep other capitals than Git has: after a restore that was put back, or one that could not empty the folder. What is in the files is right,
 * but a save refuses such a name (git.ts, assertCaseMatches), so it is said here, with what to do. `paths`: files that are on the disk now, as Git has them. '' when all are called so.
 */
export async function capitalsNote(repoRoot: string, roots: string[], paths: string[]): Promise<string> {
  const other = new Map<string, string>(); const seen = new Map<string, string[]>();
  for (const path of paths) {
    let at = roots.find((r) => path.startsWith(`${r}/`)) ?? '';
    for (const name of path.slice(at ? at.length + 1 : 0).split('/')) {
      if (!seen.has(at)) seen.set(at, await readdir(join(repoRoot, at)).catch(() => [])); const there = seen.get(at)!; const full = at ? `${at}/${name}` : name;
      const now = there.includes(name) ? undefined : there.find((n) => n.toLowerCase() === name.toLowerCase()); if (now !== undefined) other.set(full, now); at = full;
    }
  }
  const list = [...other]; if (!list.length) return ''; const one = list.length === 1;
  return `The capitals of ${one ? 'a name' : 'some names'} are not as Git has them: ${list.slice(0, 5).map(([git, now]) => `${git} is called "${now}" on the disk`).join(', ')}${list.length > 5 ? `, and ${list.length - 5} more` : ''}. To Windows that is the same name, and what is in the files is right. Rename ${one ? 'it' : 'them'} to the capitals Git has before you save a change there.`;
}

export const FIX_TAIL = ' The "Fix this for me" button can check everything again and finish only what it can prove is Studio\'s; it refuses and names any file that is yours.';
export const NO_FIX_TAIL = ' Studio could not make a note for the "Fix this for me" button, so the button is not available for this failure. Keep the snapshot and ask for help.';

/**
 * Called inside a run's failure handler: when the error is one the fix can answer, the run's record is attached to it. `build` may fail; then there is
 * simply no button, and the message says so (FR6, X-60: the button is promised only when its record exists).
 */
export async function withRecovery(err: unknown, repoRoot: string, build: () => Promise<Omit<FailureRecord, 'plain' | 'createdAt' | 'uid' | 'tagOids' | 'branch'>>): Promise<unknown> {
  if (!(err instanceof BatchError) || err.noFix || err.plain === undefined || (err.code !== 'restore-failed' && err.code !== 'git-failed')) return err;
  try {
    const b = await build();
    // FR6 (X-54): every planned file is recorded, touched or not: a file that is not in a state Studio left is a conflict the fix reports, never a path it silently skips
    err.recovery = { ...b, files: b.files, uid: randomUUID(), branch: await currentBranch(repoRoot),
      tagOids: { before: await tagTarget(repoRoot, b.tags.before), after: await tagTarget(repoRoot, b.tags.after) }, plain: err.plain ?? err.message, createdAt: new Date().toISOString() };
    // FR7 (X-74): the promise of the button is NOT added here: the record is only a record until the database has stored it. The service adds FIX_TAIL once it has, and NO_FIX_TAIL when it could not.
  } catch {
    err.message += NO_FIX_TAIL; err.plain = (err.plain ?? '') + NO_FIX_TAIL;
  }
  return err;
}
export const ledgerPathOf = (id: string) => `${LEDGER_DIR}/${id}.json`;
