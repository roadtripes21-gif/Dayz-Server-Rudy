// A save or restore writes down what it is about to do BEFORE it touches anything, and takes that note away when it is over. When Studio is stopped dead in between (the window
// closed, a crash, a power cut) the note is still there at the next start, so "Fix this for me" (fix.ts) can undo exactly that run. Nothing is repaired by Studio itself: here it
// is only worked out, without changing anything, whether such a note still means something (owner, 18 Dec 2026: no repair at start-up).
import { randomUUID } from 'node:crypto';
import { lstat, readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { applyEdits, type ByteEdit } from '@studio/core';
import { git } from './git';
import { gitBlobOid } from './verify';
import { MISSING, OTHER, currentBranch, tagTarget, want, workingOid } from './fixstate';
import { PENDING_REF, DONE_REF } from './commit';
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

/** The note of a run that is about to start. */
export async function startNote(repoRoot: string, r: { id: string; kind: 'batch' | 'rollback'; preHead: string; tags: { before: string; after: string }; ledgerText: string; files: FailedFile[]; at: Date }): Promise<FailureRecord> {
  return { uid: randomUUID(), running: true, id: r.id, kind: r.kind, createdAt: r.at.toISOString(), plain: stoppedText(r.kind, r.id), preHead: r.preHead, made: '', tags: r.tags,
    // the "before" snapshot does not exist yet; it will point at exactly this commit
    tagOids: { before: r.preHead, after: null }, branch: await currentBranch(repoRoot), ledgerRel: ledgerPathOf(r.id), ledgerOid: gitBlobOid(Buffer.from(r.ledgerText)), ledgerText: r.ledgerText, files: r.files };
}
/** The same note, once the run's commit exists and before the branch moves to it. */
export const withCommit = (note: FailureRecord, made: string): FailureRecord => ({ ...note, made, tagOids: { ...note.tagOids, after: made } });
/** What a run records when it fails takes the place of its note, and keeps what the note knew: with that, a file it was in the middle of writing is still recognised (F-329). */
export const afterNote = (rec: FailureRecord, note: FailureRecord): FailureRecord => ({ ...rec, uid: note.uid, createdAt: note.createdAt, wasRunning: true, ledgerText: note.ledgerText, ledgerOid: rec.ledgerOid ?? note.ledgerOid, files: note.files });
/** Was this kept from the start of the run (and not only made when it failed)? */
export const fromStart = (rec: Pick<FailureRecord, 'running' | 'wasRunning'>): boolean => !!rec.running || !!rec.wasRunning;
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
/** Was the run stopped in the middle of writing this file? `wt`: what it is now (fixstate.ts). Git puts a file back by taking the old one away first, so in a restore it can be gone as well. */
export async function halfWritten(repoRoot: string, rec: Pick<FailureRecord, 'running' | 'wasRunning' | 'kind'>, f: FailedFile, wt: string, rel = f.path): Promise<boolean> {
  if (!fromStart(rec) || wt === want(f.snapshotOid) || wt === want(f.runOid) || f.runOid === null) return false;
  if (wt === MISSING) return rec.kind === 'rollback' && rel === f.path;
  if (wt === OTHER) return false;
  const have = await bytesOf(join(repoRoot, rel));
  const whole = have && (await runBytes(repoRoot, f));
  return !!have && !!whole && gitBlobOid(have) === wt && onlyPartOf(have, whole);
}
/** Studio's record of the run, or the file it is written through, that did not get all of its text. */
export async function halfRecord(repoRoot: string, rec: FailureRecord, rel: string): Promise<boolean> {
  if (!fromStart(rec)) return false;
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
 * Git's own lock files that this run left in the Git folder, because Git was stopped together with Studio. Git refuses every later save while one is there and never takes it away.
 * Only for the names a run writes, and only a file made after the run began and before `since`, when Studio was started again: any other one is of a program that is working now.
 */
export async function locksOf(repoRoot: string, rec: FailureRecord, since: number): Promise<string[]> {
  if (!fromStart(rec) || !(await lstat(join(repoRoot, '.git')).then((s) => s.isDirectory(), () => false))) return [];
  const out: string[] = [];
  for (const name of ['index', 'HEAD', 'packed-refs', ...(rec.branch ? [rec.branch] : []), PENDING_REF, DONE_REF, `refs/tags/${rec.tags.before}`, `refs/tags/${rec.tags.after}`]) {
    const st = await lstat(join(repoRoot, '.git', `${name}.lock`)).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null; throw e; });
    if (st?.isFile() && st.mtimeMs >= Date.parse(rec.createdAt) - 2000 && st.mtimeMs < since) out.push(`.git/${name}.lock`);
  }
  return out;
}

/**
 * Does a note that was left behind still mean something? Read only.
 * `over`: the run had not changed anything yet, or it was complete, with its commit, its files and both its snapshots (then it is saved: History has it), or Git's history has moved on since.
 * `unfinished`: something of that run is still on the disk; "Fix this for me" puts it right. Also when a file cannot be looked at just now: "over" is only said when it is certain,
 * because the note is dropped then.
 */
export async function stoppedState(repoRoot: string, rec: FailureRecord, since = Date.now()): Promise<'over' | 'unfinished'> {
  const head = (await git(repoRoot, ['rev-parse', 'HEAD'])).stdout.toString('utf8').trim();
  const saved = !!rec.made && head === rec.made;
  if ((head !== rec.preHead && !saved) || (await currentBranch(repoRoot)) !== rec.branch) return 'over';
  if ((await locksOf(repoRoot, rec, since)).length) return 'unfinished';
  for (const f of rec.files) {
    const wt = await workingOid(repoRoot, f.path);
    if (wt === OTHER) return 'unfinished';
    // before the commit: does it hold what the run wrote? After it: was it already put back, by a run that failed and was then stopped while it was cleaning up?
    if (f.snapshotOid !== f.runOid && wt === want(saved ? f.snapshotOid : f.runOid)) return 'unfinished';
    if (await halfWritten(repoRoot, rec, f, wt)) return 'unfinished';
    if ((await workingOid(repoRoot, tmpOf(f.path))) !== MISSING) return 'unfinished';
  }
  if (saved) return (await tagTarget(repoRoot, rec.tags.after)) === rec.made ? 'over' : 'unfinished';
  if ((await workingOid(repoRoot, rec.ledgerRel)) !== MISSING) return 'unfinished';
  // the file the record is written through may be somebody else's: then the run stopped at it and said so, and nothing of the run is left. One that cannot be read just now may be Studio's
  const through = `${rec.ledgerRel}.tmp`; const st = await lstat(join(repoRoot, through)).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
  if (st?.isFile() && onlyPartOf(await readFile(join(repoRoot, through)), Buffer.from(rec.ledgerText ?? ''))) return 'unfinished';
  return 'over';
}
