// A save or restore writes down what it is about to do BEFORE it touches anything, and takes that note away when it is over. When Studio is stopped dead in between (the window
// closed, a crash, a power cut) the note is still there at the next start, so "Fix this for me" (fix.ts) can undo exactly that run. Nothing is repaired by Studio itself: here it
// is only worked out, without changing anything, whether such a note still means something (owner, 18 Dec 2026: no repair at start-up).
import { randomUUID } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { applyEdits, type ByteEdit } from '@studio/core';
import { git } from './git';
import { gitBlobOid } from './verify';
import { MISSING, OTHER, currentBranch, tagTarget, want, workingOid } from './fixstate';
import { PENDING_REF, DONE_REF, pendingStaging } from './commit';
import { ledgerPathOf, type FailedFile, type FailureRecord } from './failure';

/** Called with the note before the run touches anything, and once more with the run's own commit, just before the branch moves to it. */
export type KeepNote = (note: FailureRecord) => void;
/** Called once the run is complete: its commit and both its snapshots are made. Whatever goes wrong after that, it is saved, and nothing takes it back any more (F-328). */
export type Complete = () => void;

export const stoppedText = (kind: 'batch' | 'rollback', id: string): string => (kind === 'batch'
  ? `Studio was stopped while it was saving ${id}, so that save is not finished. Nothing is lost: the files can be put back as they were before it. After that you can make the change again.`
  : `Studio was stopped while it was restoring an earlier state (${id}), so that restore is not finished. Nothing is lost: the files can be put back as they were before it. After that you can restore again.`);

/** The same box after a save or restore that failed while Studio was running, when no other words say what is left. */
export const failedText = (kind: 'batch' | 'rollback', id: string): string => (kind === 'batch'
  ? `Saving ${id} failed, and something of it is still on the disk. Nothing is lost: the files can be put back as they were before it. After that you can make the change again.`
  : `Restoring an earlier state (${id}) failed, and something of it is still on the disk. Nothing is lost: the files can be put back as they were before it. After that you can restore again.`);

/** The box when the run itself was complete, and Studio was stopped while Git's staging area was brought up to date (F-334). */
export const savedText = (kind: 'batch' | 'rollback', id: string): string =>
  `${kind === 'batch' ? `${id} is saved` : `The restore ${id} is done`}, and nothing of it has to be put back. But Git was not finished with it when Studio was stopped, and a lock file of Git is still there. Until that is gone, Studio cannot save or restore anything.`;

/** The box when a run failed and was put back completely, but Git left a lock file behind (F-334). */
export const lockText = (kind: 'batch' | 'rollback', id: string): string =>
  `${kind === 'batch' ? `Saving ${id}` : `Restoring an earlier state (${id})`} failed, and your files are as they were before it. But Git left a lock file behind. Until that is gone, Studio cannot save or restore anything.`;

/** The same box once he has saved or restored something else since: then his files are not "as they were before it" any more (F-480). */
export const lockSinceText = (kind: 'batch' | 'rollback', id: string): string =>
  `${kind === 'batch' ? `Saving ${id}` : `Restoring an earlier state (${id})`} failed, and everything of it was put back. What you saved or restored after that stays. But Git left a lock file behind. Until that is gone, Studio cannot save or restore anything.`;

/** The note of a run that is about to start. The very last thing it does is look which lock names are taken: right after that Studio's own Git starts. */
export async function startNote(repoRoot: string, r: { id: string; kind: 'batch' | 'rollback'; preHead: string; tags: { before: string; after: string }; ledgerText: string; files: FailedFile[]; at: Date }): Promise<FailureRecord> {
  const branch = await currentBranch(repoRoot); const createdAt = r.at.toISOString();
  return { uid: randomUUID(), running: true, id: r.id, kind: r.kind, createdAt, plain: stoppedText(r.kind, r.id), preHead: r.preHead, made: '', tags: r.tags,
    // the "before" snapshot does not exist yet; it will point at exactly this commit
    tagOids: { before: r.preHead, after: null }, branch, ledgerRel: ledgerPathOf(r.id), ledgerOid: gitBlobOid(Buffer.from(r.ledgerText)), ledgerText: r.ledgerText, files: r.files,
    locks: { there: await taken(repoRoot, lockNames(branch, r.tags)), from: createdAt } };
}
/** The same note, once the run is complete. */
export const asSaved = (note: FailureRecord): FailureRecord => ({ ...note, saved: true, plain: savedText(note.kind, note.id) });
/** The same note, once the run failed and everything of it was put back, while a lock file is still there. */
export const asPutBack = (note: FailureRecord): FailureRecord => ({ ...note, putBack: true, plain: lockText(note.kind, note.id) });
/**
 * F-480 (Codex X-7 of 27 Dec 2026): the next run's note takes the place of this one, and looks for the lock files under the names that run writes under. The names of this run's own two
 * snapshots are not among them. So when it is one of those that Git left (`own`: the lock files that are this run's), this note stays, for exactly those files and nothing else. `null`: nothing is left for it.
 * When they cannot be looked at just now (`own` is null) the note stays for both those names: if nothing is there after all, it is dropped at the next look.
 * Not of a run that is complete: both its snapshots are made then, so Git has let go of their names.
 */
export function stillOwn(rec: FailureRecord, own: string[] | null, next: FailureRecord): FailureRecord | null {
  const covered = new Set(watched(next)); const only = (own ?? watched(rec)).filter((f) => !covered.has(f));
  return !only.length || !rec.locks || rec.saved ? null : { ...rec, putBack: true, plain: lockSinceText(rec.kind, rec.id), locks: { ...rec.locks, only } };
}
/** The same note, once the run's commit exists and before the branch moves to it. */
export const withCommit = (note: FailureRecord, made: string): FailureRecord => ({ ...note, made, tagOids: { ...note.tagOids, after: made } });
export const storedEdits = (edits: ByteEdit[]): FailedFile['edits'] => edits.map((e) => ({ start: e.start, end: e.end, text: Buffer.from(e.replacement).toString('base64') }));
/** The bytes the run was writing into this file, or null when it was deleting it. */
async function runBytes(repoRoot: string, f: FailedFile): Promise<Buffer | null> {
  if (f.runOid === null) return null;
  const blob = async (oid: string) => (await git(repoRoot, ['cat-file', 'blob', oid])).stdout;
  if (!f.edits) return blob(f.runOid); // a restore: they are in Git
  const before = f.snapshotOid === null ? Buffer.alloc(0) : await blob(f.snapshotOid);
  const out = Buffer.from(applyEdits(new Uint8Array(before), f.edits.map((e) => ({ start: e.start, end: e.end, replacement: new Uint8Array(Buffer.from(e.text, 'base64')) }))));
  return gitBlobOid(out) === f.runOid ? out : null;
}
/**
 * Holds `have` nothing but a part of `whole`: its beginning, or its beginning with the rest still empty (Windows can leave zeros there after a power cut)? Then nothing in it is
 * anybody's work. None of the files Studio writes has a zero byte in it.
 */
export function onlyPartOf(have: Uint8Array, whole: Uint8Array): boolean {
  if (have.length > whole.length) return false;
  for (let i = 0; i < have.length; i++) if (have[i] !== whole[i] && have[i] !== 0) return false;
  return true;
}
const bytesOf = async (full: string): Promise<Buffer | null> => { try { return (await lstat(full)).isFile() ? await readFile(full) : null; } catch { return null; } };
/**
 * Was the run stopped in the middle of writing this file? `wt`: what it is now (fixstate.ts). Git puts a file back by taking the old one away first, so in a restore it can be gone as well.
 * When Studio itself was not stopped (F-329), only a file that is still exactly as the failed restore left it: anything that is done to it after that is his.
 */
export async function halfWritten(repoRoot: string, rec: Pick<FailureRecord, 'running' | 'kind'>, f: FailedFile, wt: string, rel = f.path): Promise<boolean> {
  if ((!rec.running && (rel !== f.path || wt !== f.left)) || wt === want(f.snapshotOid) || wt === want(f.runOid) || f.runOid === null) return false;
  if (wt === MISSING) return rec.kind === 'rollback' && rel === f.path;
  if (wt === OTHER) return false;
  const have = await bytesOf(join(repoRoot, rel));
  const whole = have && (await runBytes(repoRoot, f));
  return !!have && !!whole && gitBlobOid(have) === wt && onlyPartOf(have, whole);
}
/** Studio's record of the run, or the file it is written through, that did not get all of its text. */
export async function halfRecord(repoRoot: string, rec: FailureRecord, rel: string): Promise<boolean> {
  if (!rec.running) return false;
  const have = await bytesOf(join(repoRoot, rel));
  return !!have && onlyPartOf(have, Buffer.from(rec.ledgerText ?? '\0'.repeat(have.length)));
}
/** The file "Fix this for me" itself was writing the old text through when Studio was stopped once more: the next press replaces it (fix.ts, writeBytes). */
export async function halfFix(repoRoot: string, f: FailedFile, rel: string): Promise<boolean> {
  if (f.snapshotOid === null) return false;
  const have = await bytesOf(join(repoRoot, rel));
  return !!have && onlyPartOf(have, (await git(repoRoot, ['cat-file', 'blob', f.snapshotOid])).stdout);
}
export const tmpOf = (path: string): string => join(dirname(path), `.${basename(path)}.studio-tmp`).split('\\').join('/');

/**
 * Git's own lock files that this run left in the Git folder, because Git was stopped together with Studio, or alone. Git refuses every later save while one is there and never takes it away.
 * Studio has to be able to show that a file is its own (F-349). It is, when all of this is so: a run writes under that name; the name was free when Studio's Git was about to start; and
 * the file was there when Studio's Git had stopped (`own`), or, while that has not been looked at yet, it is there now. What Studio cannot show this of is only ever named (locksInTheWay).
 * `since`: only a file that was made before that moment, when Studio was started again: a newer one is of a program that is working now. With `since` = Infinity also those.
 */
export async function locksOf(repoRoot: string, rec: FailureRecord, since: number): Promise<string[]> {
  const w = rec.locks; if (!rec.running || !w) return [];
  const there = new Set(w.there); const from = Date.parse(w.from);
  const mine = (await locksAmong(repoRoot, watched(rec).filter((n) => !there.has(n)))).filter((l) => l.at >= from && l.at < since);
  if (!w.own) return mine.map((l) => l.rel);
  const own = new Set(w.own); return mine.filter((l) => own.has(lockId(l))).map((l) => l.rel);
}
/** Studio's Git is about to work once more for a run whose note was kept: what is there now and was not that run's is somebody else's from here on. */
export async function watchLocks(repoRoot: string, rec: FailureRecord): Promise<FailureRecord> {
  if (!rec.running || !rec.locks) return rec;
  const mine = new Set(await locksOf(repoRoot, rec, Infinity));
  return { ...rec, locks: { there: (await taken(repoRoot, watched(rec))).filter((n) => !mine.has(n)), from: rec.locks.from, ...(rec.locks.only ? { only: rec.locks.only } : {}) } };
}
/** Studio's Git has stopped working for this run: exactly the lock files that came meanwhile are its own. When they cannot be looked at, none is. */
export async function closeLocks(repoRoot: string, rec: FailureRecord): Promise<FailureRecord> {
  if (!rec.running || !rec.locks || rec.locks.own) return rec;
  const own: string[] = [];
  try { const mine = new Set(await locksOf(repoRoot, rec, Infinity)); for (const l of await locksAmong(repoRoot, [...mine])) own.push(lockId(l)); } catch { own.length = 0; }
  return { ...rec, locks: { ...rec.locks, own } };
}
/** Is there another file now under the name of a lock file that was this run's own? */
export async function lockReplaced(repoRoot: string, rec: FailureRecord): Promise<boolean> {
  const mine = new Set(await locksOf(repoRoot, rec, Infinity)); const were = (rec.locks?.own ?? []).map((id) => id.split('|')[0]!).filter((rel) => !mine.has(rel));
  return (await locksAmong(repoRoot, were)).length > 0;
}
/** Every lock file that would stop a save or restore now, whoever made it and whenever (F-345). Only to be named, never to be deleted. */
export async function locksInTheWay(repoRoot: string): Promise<string[]> {
  const tags = (await readdir(join(repoRoot, '.git/refs/tags/studio')).catch(() => [])).filter((n) => n.endsWith('.lock')).map((n) => `.git/refs/tags/studio/${n}`);
  return (await locksAmong(repoRoot, [...lockNames(await currentBranch(repoRoot)), ...tags])).map((l) => l.rel);
}
const lockNames = (branch: string, tags?: FailureRecord['tags']): string[] => ['index', 'HEAD', 'packed-refs', ...(branch ? [branch] : []), PENDING_REF, DONE_REF, ...(tags ? [`refs/tags/${tags.before}`, `refs/tags/${tags.after}`] : [])].map((n) => `.git/${n}.lock`);
/** The names this note looks for lock files under. */
const watched = (rec: FailureRecord): string[] => rec.locks?.only ?? lockNames(rec.branch, rec.tags);
interface Lock { rel: string; at: number; size: number }
const NOT_THERE = ['ENOENT', 'ENOTDIR'];
async function locksAmong(repoRoot: string, list: string[]): Promise<Lock[]> {
  if (!(await lstat(join(repoRoot, '.git')).then((s) => s.isDirectory(), () => false))) return [];
  const out: Lock[] = [];
  for (const rel of list) {
    const st = await lstat(join(repoRoot, rel)).catch((e: NodeJS.ErrnoException) => { if (NOT_THERE.includes(e.code ?? '')) return null; throw e; });
    if (st?.isFile()) out.push({ rel, at: st.mtimeMs, size: st.size });
  }
  return out;
}
/** Of these names the ones that are not certainly free: something is there, or it cannot be looked at. */
async function taken(repoRoot: string, list: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const rel of list) if (await lstat(join(repoRoot, rel)).then(() => true, (e: NodeJS.ErrnoException) => !NOT_THERE.includes(e.code ?? ''))) out.push(rel);
  return out;
}
/**
 * Tells one lock file from a later one under the same name: that one is newer. In whole milliseconds, because a copy of the data folder keeps no finer time. Its content is not read: antivirus
 * can hold it for a moment, and then Studio's own would not be known again.
 */
const lockId = (l: Lock): string => `${l.rel}|${l.size}|${Math.round(l.at)}`;

/** What a note that was left behind means now. */
export type StoppedState = 'over' | 'unfinished' | 'staging' | 'ending' | 'locked' | 'later';
/**
 * Does a note that was left behind still mean something? Read only.
 * `over`: the run had not changed anything yet, or it was complete, with its commit, its files and both its snapshots (then it is saved: History has it), or Git's history has moved on since.
 * `unfinished`: something of that run is still on the disk; "Fix this for me" puts it right. Also when a file cannot be looked at just now: "over" is only said when it is certain,
 * because the note is dropped then.
 * `staging` (F-334): the run is complete, and only a lock file that Git left keeps its staging area from being brought up to date. "Fix this for me" takes that file away and finishes; it puts nothing back.
 * `ending`: the run is complete too, but there is nothing for the owner to do now. The next save or restore brings the staging area up to date by itself, or the lock file is not older than
 * this start of Studio, so that a program may be using it. The note is kept.
 * `locked`: the run failed and everything of it was put back; only such a lock file is left. "Fix this for me" takes it away and touches no other file, whatever the files hold by now (F-344).
 * `later`: the same, or a run that had not changed anything yet, with a lock file that a program may be using. The note is kept.
 */
export async function stoppedState(repoRoot: string, rec: FailureRecord, since = Date.now()): Promise<StoppedState> {
  const look = async () => { const here = await locksOf(repoRoot, rec, Infinity); return { here, left: here.length ? await locksOf(repoRoot, rec, since) : [] }; };
  // before anything is asked about Git's history: that can have moved on since, and the lock file is still there (F-480)
  if (rec.putBack) { const { here, left } = await look(); return left.length ? 'locked' : here.length ? 'later' : 'over'; }
  const head = (await git(repoRoot, ['rev-parse', 'HEAD'])).stdout.toString('utf8').trim();
  const committed = !!rec.made && head === rec.made;
  if ((head !== rec.preHead && !committed) || (rec.saved && !committed) || (await currentBranch(repoRoot)) !== rec.branch) return 'over';
  const { here, left } = await look();
  // F-334: known from the note, or, when the note could not be kept up to date, from Git and the files. What the files hold after that is the owner's business
  if (rec.saved || (committed && (await tagTarget(repoRoot, rec.tags.after)) === rec.made && !(await filesLeft(repoRoot, rec, true)))) {
    return left.length ? 'staging' : here.length || (await pendingStaging(repoRoot)) === rec.made ? 'ending' : 'over';
  }
  if (left.length || committed || (await filesLeft(repoRoot, rec, false)) || (await recordLeft(repoRoot, rec))) return 'unfinished';
  return here.length ? 'later' : 'over';
}
/** Does a file still hold what the run wrote, or half of it? After the commit: was it already put back, by a run that failed and was then stopped while it was cleaning up? */
async function filesLeft(repoRoot: string, rec: FailureRecord, committed: boolean): Promise<boolean> {
  for (const f of rec.files) {
    const wt = await workingOid(repoRoot, f.path);
    if (wt === OTHER) return true;
    if (f.snapshotOid !== f.runOid && wt === want(committed ? f.snapshotOid : f.runOid)) return true;
    if (await halfWritten(repoRoot, rec, f, wt)) return true;
    if ((await workingOid(repoRoot, tmpOf(f.path))) !== MISSING) return true;
  }
  return false;
}
/** The run's own record, in a run that has no commit. */
async function recordLeft(repoRoot: string, rec: FailureRecord): Promise<boolean> {
  if ((await workingOid(repoRoot, rec.ledgerRel)) !== MISSING) return true;
  // the file the record is written through may be somebody else's: then the run stopped at it and said so, and nothing of the run is left. One that cannot be read just now may be Studio's
  const through = `${rec.ledgerRel}.tmp`; const st = await lstat(join(repoRoot, through)).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
  return !!st?.isFile() && onlyPartOf(await readFile(join(repoRoot, through)), Buffer.from(rec.ledgerText ?? ''));
}
