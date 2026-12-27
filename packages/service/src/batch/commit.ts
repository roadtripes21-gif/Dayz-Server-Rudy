// FR6: Studio never writes the owner's own Git index (.git/index) while it saves or restores. It builds the commit in a PRIVATE index file of its own
// (GIT_INDEX_FILE), made from the starting commit, so every failure path leaves the owner's index byte for byte as it was. Only after a save is fully verified
// is the owner's index brought up to date, entry by entry, and only for an entry that still equals the starting commit's (anything else is the owner's and stays).
// That last step is idempotent, so a run that was interrupted before it is finished by the next save or restore (healIndex).
// FR8 (X-90): every check that can fail a run (files on disk, the record file) runs BEFORE that last step. The one exception: a restore reads its record file once more at the very end (X-91);
// a failure found there leaves the commit kept and the owner's index matching that kept commit, and says the restore is not verified.
import { existsSync } from 'node:fs';
import { rm, readdir, stat, readFile, lstat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { ENGLISH, git, noAnswer, saidYes } from './git';
import { BatchError } from './errors';
import { chunks, lit } from './fixstate';

const names = (b: Buffer) => b.toString('utf8').split('\0').filter(Boolean);

/** Studio's own index file, kept inside the Git folder. Every Git call made with `pi.git` uses it and never the owner's index. */
export class PrivateIndex {
  private constructor(readonly repoRoot: string, readonly file: string) {}
  static async create(repoRoot: string, base: string): Promise<PrivateIndex> {
    const gitDir = (await git(repoRoot, ['rev-parse', '--absolute-git-dir'])).stdout.toString('utf8').trim();
    await sweepStale(gitDir);
    const pi = new PrivateIndex(repoRoot, join(gitDir, `studio-index-${process.pid}-${randomBytes(4).toString('hex')}`));
    try { await pi.git(['read-tree', base]); } catch (e) { await pi.dispose(); throw e; }
    return pi;
  }
  git(args: string[], opts: { allowFail?: boolean } = {}) { return git(this.repoRoot, args, { ...opts, env: { GIT_INDEX_FILE: this.file } }); }
  /** Paths whose entry differs from `base` in this private index. */
  async changed(base: string): Promise<string[]> { return names((await this.git(['diff', '--cached', '--name-only', '--no-renames', '-z', base])).stdout); }
  async dispose(): Promise<void> { // antivirus or an indexer may hold a new file for a moment on Windows: a few retries
    const o = { force: true, maxRetries: 5, retryDelay: 50 };
    await rm(this.file, o).catch(() => {}); await rm(`${this.file}.lock`, o).catch(() => {});
  }
}
/** A private index left by a run that was killed: removed once it is clearly old (never one that may belong to a run in progress). */
async function sweepStale(gitDir: string): Promise<void> {
  try {
    for (const n of await readdir(gitDir)) {
      if (!n.startsWith('studio-index-')) continue;
      const st = await stat(join(gitDir, n)).catch(() => null);
      if (st && Date.now() - st.mtimeMs > 10 * 60 * 1000) await rm(join(gitDir, n), { force: true }).catch(() => {});
    }
  } catch { /* nothing to sweep */ }
}

/** FR7 (X-69, X-70, X-78): the note that says "Studio's update of the owner's staging area for this commit is not finished": one Git ref pointing at the commit. It is the only thing healIndex acts on. */
export const PENDING_REF = 'refs/studio/pending-staging';
/**
 * The noted commit, or null when there is no note. FR8 (pre-mortem): a Git that gives no answer throws.
 * FR9 (X-96): Git also answers "exit 1, nothing printed" for a note it cannot read or that is broken, so that answer is "no note" only when the absence is
 * proven separately: no loose ref file, no line for it in packed-refs (or, for the newer reftable store, a clean second listing). Anything else throws, so a note
 * that is there but unreadable is never taken as "nothing to finish".
 */
export async function pendingStaging(repoRoot: string): Promise<string | null> {
  return readStudioRef(repoRoot, PENDING_REF, 'staging note');
}
async function readStudioRef(repoRoot: string, ref: string, what: string): Promise<string | null> {
  const r = await git(repoRoot, ['rev-parse', '-q', '--verify', ref], { allowFail: true });
  const oid = r.stdout.toString('utf8').trim();
  if (r.code === 0 && oid) return oid;
  if (r.code === 1 && !oid && (await refAbsent(repoRoot, ref))) return null;
  throw new BatchError('git-failed', `Git could not read Studio's ${what} (exit ${r.code}). ${r.stderr.trim()}`.trim());
}
async function commonDir(repoRoot: string): Promise<string | null> {
  const d = await git(repoRoot, ['rev-parse', '--git-common-dir'], { allowFail: true }); // relative to the repository folder when it is not absolute (any Git version)
  const dir = d.stdout.toString('utf8').trim();
  return d.code === 0 && dir ? resolve(repoRoot, dir) : null;
}
/**
 * FR9 follow-up (X-96): whether a path is there, answered only when the answer is certain: true = there, false = proven missing (ENOENT), null = it could not be
 * looked at (for example a folder that may not be opened, EACCES). existsSync answers false for all three, so it is never used to prove a note absent.
 */
async function present(p: string): Promise<boolean | null> {
  try { await lstat(p); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'ENOENT' ? false : null; }
}
async function refAbsent(repoRoot: string, ref: string): Promise<boolean> {
  const dir = await commonDir(repoRoot);
  if (!dir) return false;
  const reftable = await present(join(dir, 'reftable'));
  if (reftable === null) return false;
  if (reftable) {
    const l = await git(repoRoot, ['for-each-ref', '--format=%(refname)', ref], { allowFail: true });
    return l.code === 0 && !l.stderr.trim() && !l.stdout.toString('utf8').split(/\r?\n/).includes(ref);
  }
  if ((await present(join(dir, ...ref.split('/')))) !== false) return false; // a loose ref file is there (whatever Git could read of it), or it could not be looked at
  let packed: string;
  try { packed = await readFile(join(dir, 'packed-refs'), 'utf8'); } catch (e) { return (e as NodeJS.ErrnoException).code === 'ENOENT'; }
  return !packed.split(/\r?\n/).some((line) => line.endsWith(` ${ref}`));
}
/** The commit of a saved point, or null when there is no such point. One of Studio's own snapshots is called missing only when that is proven (F-521). */
export async function savedPoint(repoRoot: string, name: string): Promise<string | null> {
  const args = ['rev-parse', '--verify', '--quiet', '--end-of-options', `${name}^{commit}`]; const r = await git(repoRoot, args, { allowFail: true, env: ENGLISH });
  if (saidYes(args, r)) return r.stdout.toString('utf8').trim();
  if (/^studio\/[\w-]+$/.test(name) && !(await refAbsent(repoRoot, `refs/tags/${name}`))) throw noAnswer(args, r, `Git could not read the snapshot ${name} just now. Try again; if it keeps failing, ask for help.`);
  return null;
}

/**
 * FR9 (X-86): "the staging update for this commit IS finished, only its note could not be removed". A second Studio ref (its own lock file, not the note's),
 * written only after the owner's index was brought in line. healIndex then only tidies the note away and never replays the update over what the owner staged since.
 */
export const DONE_REF = 'refs/studio/staging-done';
async function markDone(repoRoot: string, made: string): Promise<boolean> {
  for (let i = 0; i < 4; i++) { // a lock file under .git may be held for a moment on Windows (antivirus)
    await git(repoRoot, ['update-ref', DONE_REF, made], { allowFail: true }).catch(() => {});
    if ((await doneFor(repoRoot).catch(() => null)) === made) return true;
    await new Promise((r) => setTimeout(r, 100 * 2 ** i));
  }
  return false;
}
/** The commit recorded as done, or null when there is none. Throws when the record is there but cannot be read. */
const doneFor = (repoRoot: string) => readStudioRef(repoRoot, DONE_REF, 'staging record');
async function clearDone(repoRoot: string): Promise<void> {
  await git(repoRoot, ['update-ref', '-d', DONE_REF], { allowFail: true }).catch(() => {});
}
/**
 * Removes the note, only while it still names `made` (a later save's note is never removed by an earlier one). Never throws.
 * FR8 (X-86, X-88): tries a few times (a lock file under .git may be held for a moment) and READS IT BACK: true only when the note is really gone, so a caller never assumes it.
 */
export async function clearPending(repoRoot: string, made?: string): Promise<boolean> {
  for (let i = 0; i < 6; i++) {
    const cur = await pendingStaging(repoRoot).catch(() => 'unknown');
    if (cur === null) return true;
    if (cur !== 'unknown' && made && cur !== made) return true; // a later note is not ours to remove
    if (cur !== 'unknown') await git(repoRoot, ['update-ref', '-d', PENDING_REF, cur], { allowFail: true }).catch(() => {});
    if ((await pendingStaging(repoRoot).catch(() => 'unknown')) === null) return true;
    await new Promise((r) => setTimeout(r, 50 * 2 ** i));
  }
  return false;
}

/**
 * Makes the commit from the private index and moves the current branch to it in one compare-and-swap from `parent`. Returns the new commit; throws, changing nothing, when the branch could not be moved.
 * FR7: the note "the owner's staging area for this commit is not up to date yet" is written before the branch moves (so a crash in between still leaves it), and removed again if the branch does not move.
 */
export async function commitFromPrivate(pi: PrivateIndex, parent: string, message: string, beforeMove?: (made: string) => void): Promise<string> {
  const tree = (await pi.git(['write-tree'])).stdout.toString('utf8').trim();
  const made = (await git(pi.repoRoot, ['commit-tree', tree, '-p', parent, '-m', message])).stdout.toString('utf8').trim();
  beforeMove?.(made); // the run's own note learns which commit is its own while the branch is still where it was (stopped.ts)
  for (let i = 0; ; i++) { // a lock file under .git may be held for a moment on Windows (antivirus): a few tries, then the save stops before anything moved
    try { await git(pi.repoRoot, ['update-ref', PENDING_REF, made]); break; } catch (e) { if (i >= 3) throw e; await new Promise((r) => setTimeout(r, 100 * 2 ** i)); }
  }
  const up = await git(pi.repoRoot, ['update-ref', '-m', 'Studio: save', 'HEAD', made, parent], { allowFail: true });
  if (up.code !== 0) {
    await clearPending(pi.repoRoot, made);
    // FR7 (X-77): "history moved" only when the branch really is somewhere else; a lock or an input/output failure is said as what it is
    const now = await git(pi.repoRoot, ['rev-parse', 'HEAD'], { allowFail: true });
    const moved = now.code === 0 && now.stdout.toString('utf8').trim() !== parent;
    throw new BatchError('git-failed', moved
      ? `Git history moved while Studio was saving (the branch is no longer where the save started), so Studio saved nothing. ${up.stderr.trim()}`.trim()
      : `Git could not make the commit (the branch could not be updated; another Git program may be using it), so Studio saved nothing. ${up.stderr.trim()}`.trim());
  }
  return made;
}

export interface Reconciled { done: string[]; left: string[]; /** FR8 (X-89): the owner's index file does not exist, so nothing could be compared or updated: this is NOT "the owner's own staged work was left alone" */ missing?: boolean }
const ZERO_OID = /^0+$/;
/**
 * Brings the owner's index in line with a Studio commit, path by path, only where the owner's entry is exactly what the starting commit had (or absent where it had none, with nothing staged
 * below it and no FILE staged where one of its folders should be). Anything else is the owner's and is not touched. Never creates, empties or deletes the index file itself. Idempotent.
 * A fixed number of Git calls however many paths there are (a process start costs 50 to 150 ms on Windows): the index and the starting tree are read once, the two commits are compared once.
 */
export async function reconcileIndex(repoRoot: string, oldHead: string, made: string, paths: string[]): Promise<Reconciled> {
  const out: Reconciled = { done: [], left: [] };
  const gitDir = (await git(repoRoot, ['rev-parse', '--absolute-git-dir'])).stdout.toString('utf8').trim();
  if (!existsSync(join(gitDir, 'index'))) return { done: [], left: [...paths], missing: true };
  // the owner's index, once: path -> its stage-0 entry ("mode oid"), or 'conflict'
  const index = new Map<string, string>(); const indexPaths: string[] = [];
  for (const rec of names((await git(repoRoot, ['ls-files', '-s', '-z'])).stdout)) {
    const tab = rec.indexOf('\t'); const [mode, oid, stage] = rec.slice(0, tab).split(' '); const p = rec.slice(tab + 1);
    index.set(p, index.has(p) || stage !== '0' ? 'conflict' : `${mode} ${oid}`); indexPaths.push(p);
  }
  const oldPaths = names((await git(repoRoot, ['ls-tree', '-r', '-z', '--name-only', oldHead])).stdout);
  // what the two commits hold for these paths: old and new "mode oid", only for the paths that differ
  const diff = new Map<string, { was: string | null; now: string | null }>();
  for (const part of chunks(paths, 40)) {
    const toks = names((await git(repoRoot, ['diff-tree', '-r', '-z', '--no-renames', '--raw', oldHead, made, '--', ...lit(part)])).stdout);
    for (let k = 0; k + 1 < toks.length; k += 2) {
      const [om, nm, oo, no] = toks[k]!.replace(/^:/, '').split(' ');
      diff.set(toks[k + 1]!, { was: ZERO_OID.test(oo!) ? null : `${om} ${oo}`, now: ZERO_OID.test(no!) ? null : `${nm} ${no}` });
    }
  }
  const set: string[] = []; const del: string[] = [];
  for (const p of paths) {
    const d = diff.get(p);
    if (!d) { out.done.push(p); continue; } // the two commits hold the same for this path: nothing to bring in line
    const cur = index.get(p) ?? null;
    const prefix = `${p}/`;
    const belowNow = indexPaths.filter((x) => x.startsWith(prefix)).sort().join('\0');
    const belowOld = oldPaths.filter((x) => x.startsWith(prefix)).sort().join('\0');
    const parts = p.split('/'); let fileAbove = false;
    for (let k = 1; k < parts.length && !fileAbove; k++) fileAbove = index.has(parts.slice(0, k).join('/')); // a FILE staged where a folder of this path should be (X-51)
    if (cur === 'conflict' || belowNow !== belowOld || fileAbove) { out.left.push(p); continue; }
    if (cur === d.now) { out.done.push(p); continue; } // already as wanted
    if (cur !== d.was) { out.left.push(p); continue; } // the owner's own staged version
    (d.now === null ? del : set).push(p); out.done.push(p);
  }
  for (const part of chunks(del)) await git(repoRoot, ['update-index', '--force-remove', '--', ...part]);
  for (const part of chunks(set, 40)) { // 40 paths at most per command: a Windows command line is short
    const args: string[] = [];
    for (const p of part) { const [m, oid] = diff.get(p)!.now!.split(' '); args.push('--cacheinfo', `${m},${oid},${p}`); }
    await git(repoRoot, ['update-index', '--add', ...args]);
  }
  return out;
}
/** Tries the reconcile a few times (the owner's own Git may hold the index lock for a moment). Never throws. ok = every update that was due has been made (entries the owner staged themselves are left on purpose and are `left`, not a failure). */
export async function reconcileQuietly(repoRoot: string, oldHead: string, made: string, paths: string[]): Promise<{ ok: boolean; left: string[] }> {
  for (let i = 0; i < 6; i++) { // up to about 3 s: Windows tools (an editor, antivirus) may hold the index lock for a moment
    try { const r = await reconcileIndex(repoRoot, oldHead, made, paths); return { ok: !r.missing, left: r.left }; } catch { await new Promise((r) => setTimeout(r, 50 * 2 ** i)); }
  }
  return { ok: false, left: [] };
}
/** The success path of a save or restore: bring the owner's index in line with the commit; when that cannot be finished, the note stays so the next save or restore finishes it. Returns true when it is finished. */
export async function finishStaging(repoRoot: string, oldHead: string, made: string, paths: string[]): Promise<boolean> {
  const r = await reconcileQuietly(repoRoot, oldHead, made, paths);
  if (!r.ok) return false;
  if (await clearPending(repoRoot, made)) { await clearDone(repoRoot); return true; } // FR8: finished only when the note is really gone
  return markDone(repoRoot, made); // FR9 (X-86): or when the update itself is recorded as done, so it is never replayed
}
export const STAGING_PENDING_NOTE = 'Studio saved the change, but could not finish updating Git\'s staging area (another program may be using it), so Git may show the old version as staged. Do not commit it yourself: Studio finishes the update at the start of the next save or restore.';
export const stagingUnfinished = () => new BatchError('staged-changes', 'Studio has not finished updating Git\'s staging area after the last save (another program may be using it, or Studio could not read its own note about it), so it saved nothing new. Close other Git programs and try again in a moment; if this keeps happening, ask for help.');
/** FR9 follow-up (X-99): the update itself is finished and recorded; only Studio's own note about it is left. Studio still refuses (the note must go first), but says what is really left. */
export const stagingNoteLeft = () => new BatchError('staged-changes', 'Git\'s staging area is up to date after the last save, but Studio could not yet remove its own note about that update (another program may be using Git), so it saved nothing new. Close other Git programs and try again in a moment; if this keeps happening, ask for help.');
/**
 * FR7 (X-69, X-70): finishes ONLY an update that Studio itself recorded as unfinished (the note above). A commit title and matching old bytes are never taken as proof: after a finished save, a revert the owner staged themselves is left alone.
 * It does nothing when there is no note, when the commit is no longer part of the branch (it was taken back), or when it is not a one-parent Studio commit. Returns true when nothing is left to finish.
 * FR8 (X-87): when later commits sit on top of the noted one, only the paths that later history left exactly as Studio made them are finished; a path a later commit changed is the owner's and is never put back to Studio's version.
 * FR8 (X-89): a Git question that FAILS is not an answer: only a clear "no" drops the note; a failure keeps it and returns false ("not finished").
 */
/** FR9 (windows-premortem): a read that fails is tried a few more times (antivirus or a backup program may hold a file under .git for a moment); then the failure stands. */
async function patiently<T>(read: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await read(); } catch (e) { if (i >= 3) throw e; await new Promise((r) => setTimeout(r, 100 * 2 ** i)); }
  }
}
export async function healIndex(repoRoot: string): Promise<boolean> {
  return (await heal(repoRoot)) === 'ok';
}
/** FR9 follow-up (X-99): heals, and when that cannot be finished, refuses with the message that says what is really left. */
export async function healOrRefuse(repoRoot: string): Promise<void> {
  const h = await heal(repoRoot);
  if (h === 'note-left') throw stagingNoteLeft();
  if (h !== 'ok') throw stagingUnfinished();
}
/**
 * F-342: for Export, which asks Git which files are not as they were saved. After a stop at the very end of a save or restore Git's staging area is still the old one, and Studio's own
 * new files then look changed outside Studio. So that update is finished first; when it cannot be, nothing is said about the files. A note that is only left over is no reason to stop.
 */
export async function healForExport(repoRoot: string): Promise<void> {
  if ((await heal(repoRoot)) === 'unfinished') throw new BatchError('git-failed', 'Git\'s staging area could not be brought up to date after the last save or restore'); // put in plain words by the caller
}
async function heal(repoRoot: string): Promise<'ok' | 'unfinished' | 'note-left'> {
  const r = await healSteps(repoRoot);
  return typeof r === 'string' ? r : r ? 'ok' : 'unfinished';
}
async function healSteps(repoRoot: string): Promise<boolean | 'note-left'> {
  let made: string | null;
  try { made = await patiently(() => pendingStaging(repoRoot)); } catch { return false; }
  if (!made) return true;
  // FR9 (X-86): an update recorded as done is not replayed (the owner may have staged something since): only the leftover note is tidied away
  let done: string | null;
  try { done = await patiently(() => doneFor(repoRoot)); } catch { return false; }
  if (done === made) { const gone = await clearPending(repoRoot, made); if (gone) await clearDone(repoRoot); return gone || 'note-left'; }
  const info = await git(repoRoot, ['log', '-1', '--format=%P%x00%s', made], { allowFail: true });
  if (info.code !== 0) return false;
  const [parentText, subject] = info.stdout.toString('utf8').split('\0');
  const parents = (parentText ?? '').trim().split(' ').filter(Boolean);
  if (parents.length !== 1 || !/^Studio [BR]-\d+: /.test(subject ?? '')) return clearPending(repoRoot, made);
  const headRead = await git(repoRoot, ['rev-parse', '-q', '--verify', 'HEAD'], { allowFail: true });
  if (headRead.code !== 0) return false;
  const headNow = headRead.stdout.toString('utf8').trim();
  const diff = await git(repoRoot, ['diff', '--name-only', '--no-renames', '-z', parents[0]!, made], { allowFail: true });
  if (diff.code !== 0) return false;
  let paths = names(diff.stdout);
  if (headNow !== made) {
    const onBranch = await git(repoRoot, ['merge-base', '--is-ancestor', made, headNow], { allowFail: true });
    if (onBranch.code === 1) return clearPending(repoRoot, made); // taken back: no longer due
    if (onBranch.code !== 0) return false;
    const later = await git(repoRoot, ['diff', '--name-only', '--no-renames', '-z', made, headNow], { allowFail: true });
    if (later.code !== 0) return false;
    const changedSince = new Set(names(later.stdout));
    paths = paths.filter((p) => !changedSince.has(p));
  }
  return paths.length ? finishStaging(repoRoot, parents[0]!, made, paths) : clearPending(repoRoot, made);
}
