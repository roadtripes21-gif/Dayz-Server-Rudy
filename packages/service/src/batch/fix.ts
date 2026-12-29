// R1: "Fix this for me". Works only from the record Studio made when a run failed and could not put everything back (failure.ts), and touches exactly the
// files in that record. A file is touched only while it is still in a state Studio left it in: the snapshot's bytes or the run's bytes, compared by Git
// object id, in the working copy and in the index (with the file mode, and nothing staged below it). Anything else is somebody else's work: the fix
// refuses, writes nothing, and names the file. The fix changes nothing unless the owner's confirmation (a token made from what the preview saw) still
// matches. HEAD moves only on the branch the run was on, only from Studio's own recorded commit back to the recorded snapshot commit, as one
// compare-and-swap. Every file is looked at again just before it is written. Afterwards every file's bytes, the index and HEAD are read back, and the snapshot
// tags are deleted only once everything checks out, and only while they still point where they did when the failure was recorded; a fix that cannot finish
// keeps them (and the record), so the button works again.
import { readFile, realpath, rm, writeFile, rename, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, basename, join, sep } from 'node:path';
import { git, noAnswer } from './git';
import { BatchError } from './errors';
import { gitBlobOid } from './verify';
import { LEDGER_DIR } from './ledger';
import { checkManagedPath } from './paths';
import { capitalsNote, type FailureRecord } from './failure';
import { clearPending, healOrRefuse, reconcileQuietly } from './commit';
import { MISSING, OTHER, names, want, workingOid, fileIdentity, oidOfIdentity, tagTarget, currentBranch } from './fixstate';
import { halfFix, halfRecord, halfWritten, locksOf, onlyPartOf } from './stopped';

export interface FixOptions { repoRoot: string; managedRoots: string[]; /** When Studio was started: a lock file of a stopped run is older (stopped.ts). */ since?: number; testHooks?: { beforeReset?: () => void | Promise<void>; afterReset?: () => void | Promise<void>; beforeWrite?: (path: string) => void | Promise<void>; beforeLedgerRemove?: () => void | Promise<void>; beforeTagDelete?: (tag: string) => void | Promise<void> } }
export interface FixConflict { path: string; why: string }
export interface FixPreview {
  id: string; uid: string; kind: 'batch' | 'rollback';
  /** The kept snapshot the files are put back from. */
  snapshot: string;
  /** Files that will be put back from the snapshot. */
  restore: string[];
  /** Files the failed run added that the snapshot does not have: removed. */
  remove: string[];
  /** Short id of Studio's own commit that will be taken back, or null. */
  takesBackCommit: string | null;
  /** Files somebody else changed since Studio left them: when there are any, nothing is fixed. */
  conflicts: FixConflict[];
  /** Studio's own leftovers that will be deleted too (temporary files, the failed run's record file), each only because it holds exactly what Studio wrote. */
  cleanup: string[];
  /** Leftovers that are not provably Studio's: they are left alone and named afterwards. */
  willLeave: string[];
  /** F-334: the save or restore is complete and stays as it is. Only the lock files in `cleanup` go, and Git's staging area is brought up to date. */
  saved?: true;
  /** F-344: the save or restore failed and was put back completely. Only the lock files in `cleanup` go; whatever the files hold by now is the owner's. */
  putBack?: true;
  /** Proves the fix is for exactly what was previewed. */
  token: string;
}
export interface FixResult { id: string; uid: string; kind: 'batch' | 'rollback'; restored: string[]; removed: string[]; commitTakenBack: boolean; untracked: string[]; leftovers: string[]; staged: string[]; /** F-334: nothing was put back, because the run is complete. */ saved?: true; /** F-344: nothing was put back, because that was done already. */ putBack?: true; /** Git's staging area could not be brought up to date after a later save yet, so it is not said that Studio can work again. */ waits?: true; /** A name that has other capitals on the disk than in Git (failure.ts, capitalsNote). */ capitals?: string }

const LEDGER_REL = /^studio\/ledger\/[BR]-\d{4,}\.json$/;
const show = (list: string[]) => list.join(', '); // every name, none cut off (X-25)

/** X-14: the temp file is created exclusively, so a file already there is never overwritten; one left by an earlier fix is replaced only when it holds nothing but these bytes (or the beginning of them, when Studio was stopped just then). Only a temp file this call made is ever removed. */
async function writeBytes(full: string, data: Uint8Array): Promise<void> {
  const tmp = join(dirname(full), `.${basename(full)}.studio-fix`);
  await mkdir(dirname(full), { recursive: true });
  let created = false;
  try {
    try { await writeFile(tmp, data, { flag: 'wx', flush: true }); created = true; } // flush: on the disk before it takes the place of the other one (F-326)
    catch (e) {
      if ((e as { code?: string }).code !== 'EEXIST') throw e;
      if ((await workingOid(dirname(full), basename(tmp))) === OTHER || !onlyPartOf(await readFile(tmp), data)) throw new Error(`a file named ${basename(tmp)} is in the way`);
      await rm(tmp); await writeFile(tmp, data, { flag: 'wx', flush: true }); created = true;
    }
    await rename(tmp, full);
  } catch (e) { if (created) await rm(tmp, { force: true }).catch(() => {}); throw e; }
}
/** X-15: the folder a file sits in (or the nearest one that exists) really is inside the working copy: no link or junction leads out of it. */
async function parentInside(repoRoot: string, rel: string): Promise<boolean> {
  let root: string;
  try { root = await realpath(repoRoot); } catch { return false; }
  let d = dirname(join(repoRoot, rel));
  for (;;) {
    try { const r = await realpath(d); return r === root || r.startsWith(root + sep); }
    catch (e) { if ((e as { code?: string }).code !== 'ENOENT') return false; const up = dirname(d); if (up === d) return false; d = up; }
  }
}
async function ledgerInPlace(o: FixOptions, rec: FailureRecord): Promise<boolean> {
  try { return (await realpath(dirname(join(o.repoRoot, rec.ledgerRel)))) === join(await realpath(o.repoRoot), LEDGER_DIR); } catch { return false; }
}
const tmpNames = (path: string) => [`.${basename(path)}.studio-tmp`, `.${basename(path)}.studio-fix`].map((n) => join(dirname(path), n).split('\\').join('/'));

/** The failed run's record; for a run that was stopped also the file that record is written through (ledger.ts), which would be in the way of the next one with this number. */
const ledgerNames = (rec: FailureRecord) => (rec.running ? [rec.ledgerRel, `${rec.ledgerRel}.tmp`] : [rec.ledgerRel]);

interface Look { head: string; branch: string; states: { path: string; wt: string }[]; conflicts: FixConflict[]; restore: string[]; remove: string[]; half: Map<string, string>; locks: string[]; cleanup: string[]; /** X-9: the identity each listed leftover had when the preview saw it; only a file that still has it is ever deleted */ cleanupIds: Map<string, string>; willLeave: string[]; moved: string | null }
const obsolete = (rec: FailureRecord, what: string) => Object.assign(new BatchError('nothing-to-fix', `${rec.kind} ${rec.id} was already dealt with: ${what}. Studio changed nothing and has dropped its old note about this failure.`), { retire: true });

async function look(o: FixOptions, rec: FailureRecord): Promise<Look> {
  if (!LEDGER_REL.test(rec.ledgerRel) || rec.ledgerRel !== `studio/ledger/${rec.id}.json`) throw new BatchError('fix-conflict', `Studio's note about ${rec.kind} ${rec.id} is damaged, so Studio changed nothing.`);
  // X-16: the note belongs to this failure only while its snapshot tags still point where they did then
  for (const k of ['before', 'after'] as const) {
    const cur = await tagTarget(o.repoRoot, rec.tags[k]);
    if (cur !== null && cur !== rec.tagOids[k]) throw obsolete(rec, `the snapshot ${rec.tags[k]} now belongs to something else`);
  }
  const head = (await git(o.repoRoot, ['rev-parse', 'HEAD'])).stdout.toString('utf8').trim();
  const branch = await currentBranch(o.repoRoot);
  let moved: string | null = null;
  if (head !== rec.preHead && !(rec.made && head === rec.made)) moved = `Git history has moved since ${rec.kind} ${rec.id} failed (HEAD is now ${head.slice(0, 7)}), so Studio changed nothing. Check the Git history before applying anything else.`;
  if (!moved && rec.branch !== branch) moved = `Git is on a different branch now than when ${rec.kind} ${rec.id} failed, so Studio changed nothing. Switch back to the branch you were on, then try again.`;
  if (!moved && head === rec.made) {
    const parents = (await git(o.repoRoot, ['rev-list', '--parents', '-n', '1', 'HEAD'])).stdout.toString('utf8').trim();
    if (parents !== `${rec.made} ${rec.preHead}`) moved = `Git history has changed around Studio's own unfinished save of ${rec.id}, so Studio changed nothing.`;
  }
  const states: Look['states'] = [];
  const conflicts: FixConflict[] = [];
  const restore: string[] = []; const remove: string[] = [];
  const half = new Map<string, string>(); // files Studio was stopped in the middle of writing, with what is in them now
  for (const f of rec.files) {
    try { checkManagedPath(f.path, o.managedRoots); } catch { conflicts.push({ path: f.path, why: 'it is not inside the folders Studio manages' }); states.push({ path: f.path, wt: 'unsafe' }); continue; }
    const wt = await workingOid(o.repoRoot, f.path);
    states.push({ path: f.path, wt });
    const known = new Set([want(f.snapshotOid), want(f.runOid)]);
    if (await halfWritten(o.repoRoot, rec, f, wt)) { half.set(f.path, wt); (f.snapshotOid === null ? remove : restore).push(f.path); }
    else if (!known.has(wt)) conflicts.push({ path: f.path, why: wt === OTHER ? 'it is not an ordinary file any more' : wt === MISSING ? 'it was removed or renamed after the failure' : 'it was changed after the failure' });
    else if (wt !== want(f.snapshotOid)) (f.snapshotOid === null ? remove : restore).push(f.path);
  }
  // Studio's own leftovers: named now so the owner sees them before confirming, deleted only when they hold exactly what Studio wrote
  const cleanup: string[] = []; const willLeave: string[] = []; const cleanupIds = new Map<string, string>();
  for (const f of rec.files) {
    for (const tmp of tmpNames(f.path)) {
      const id = await fileIdentity(o.repoRoot, tmp);
      if (id === MISSING) continue;
      const t = oidOfIdentity(id);
      if (t !== OTHER && (t === want(f.snapshotOid) || t === want(f.runOid) || (await halfWritten(o.repoRoot, rec, f, t, tmp)) || (tmp.endsWith('.studio-fix') && restore.includes(f.path) && (await halfFix(o.repoRoot, f, tmp))))) { cleanup.push(tmp); cleanupIds.set(tmp, id); } else willLeave.push(tmp);
    }
  }
  for (const rel of ledgerNames(rec)) {
    const lid = await fileIdentity(o.repoRoot, rel);
    if (lid === MISSING) continue;
    if ((await ledgerInPlace(o, rec)) && rec.ledgerOid !== null && (oidOfIdentity(lid) === rec.ledgerOid || (await halfRecord(o.repoRoot, rec, rel)))) { cleanup.push(rel); cleanupIds.set(rel, lid); } else willLeave.push(rel);
  }
  const locks = await locksOf(o.repoRoot, rec, o.since ?? Date.now());
  for (const rel of locks) { cleanup.push(rel); cleanupIds.set(rel, await fileIdentity(o.repoRoot, rel)); }
  return { head, branch, states, conflicts, restore, remove, half, locks, cleanup, cleanupIds, willLeave, moved };
}
const tokenOf = (rec: FailureRecord, l: Look) => createHash('sha256').update(JSON.stringify({ uid: rec.uid, head: l.head, branch: l.branch, tags: rec.tagOids, states: l.states, cleanup: l.cleanup, willLeave: l.willLeave, ids: [...l.cleanupIds].sort() })).digest('hex'); // FR3 (X-21): the identity of each listed leftover is part of what the owner confirms

/**
 * A file the preview listed is deleted only while it is still the very file the preview saw: same bytes, same file, same change time (X-9). True when it is gone.
 * A file with the same name that appeared later is somebody else's, even when it holds the same bytes: it is left.
 */
async function clearListed(repoRoot: string, rel: string, ids: ReadonlyMap<string, string>): Promise<boolean> {
  if ((await workingOid(repoRoot, rel)) === MISSING) return true;
  if (!ids.has(rel) || (await fileIdentity(repoRoot, rel)) !== ids.get(rel)) return false;
  return rm(join(repoRoot, rel), { force: true }).then(() => true, () => false);
}
const lockInTheWay = (rec: FailureRecord, leftovers: string[], nothing: string) => Object.assign(new BatchError('restore-failed', `${nothing}, because it could not delete ${show(leftovers)}. Git left that behind and saves nothing while it is there. Nothing else was changed, and Studio kept its notes about the failure. Close the programs that may use it (an editor, antivirus, backup or sync tool, GitHub Desktop), then press "Fix this for me" again.`), { recovery: rec, plain: undefined });

/** F-334: what is left of a run that is complete, or that was put back completely: the lock files that Git left. */
const onlyLocks = (rec: FailureRecord): { saved: true } | { putBack: true } | null => (rec.saved ? { saved: true } : rec.putBack ? { putBack: true } : null);
async function lookLocks(o: FixOptions, rec: FailureRecord): Promise<{ locks: string[]; ids: Map<string, string>; token: string }> {
  const locks = await locksOf(o.repoRoot, rec, o.since ?? Date.now()); const ids = new Map<string, string>();
  for (const rel of locks) ids.set(rel, await fileIdentity(o.repoRoot, rel));
  return { locks, ids, token: createHash('sha256').update(JSON.stringify({ uid: rec.uid, ...onlyLocks(rec), made: rec.made, ids: [...ids].sort() })).digest('hex') };
}
/** F-334: a complete run is never taken back, and of one that was put back nothing is left to do. The lock files go, and then Studio's own recorded, unfinished update of the staging area is finished, as at the start of every save. */
async function finishLocks(o: FixOptions, rec: FailureRecord, token: string, what: { saved: true } | { putBack: true }): Promise<FixResult> {
  const l = await lookLocks(o, rec);
  if (token !== l.token) throw new BatchError('fix-stale', `Something changed since you looked at the fix for ${rec.kind} ${rec.id}, so Studio did nothing. Open "Fix this for me" again to see the current list.`);
  const leftovers: string[] = [];
  for (const rel of l.locks) if (!(await clearListed(o.repoRoot, rel, l.ids))) leftovers.push(rel);
  if (leftovers.length) throw lockInTheWay(rec, leftovers, rec.saved ? `${rec.id} is saved, but Studio could not finish it in Git yet` : 'Studio could not get Git going again yet');
  // of a run that was put back nothing more is left to do. When the staging area of a later save still waits, that is not this fix failing: the save has a box of its own, and the next one finishes it (F-483)
  let waits = false; await healOrRefuse(o.repoRoot).catch((e) => { if (!rec.putBack || !(e instanceof BatchError)) throw e; waits = true; });
  return { id: rec.id, uid: rec.uid, kind: rec.kind, restored: [], removed: [], commitTakenBack: false, untracked: [], leftovers: [], staged: [], ...what, ...(waits ? { waits: true as const } : {}) };
}

/** What "Fix this for me" would do. Changes nothing. */
export async function previewFix(o: FixOptions, rec: FailureRecord): Promise<FixPreview> {
  const only = onlyLocks(rec);
  if (only) {
    const l = await lookLocks(o, rec);
    return { id: rec.id, uid: rec.uid, kind: rec.kind, snapshot: rec.tags.before, restore: [], remove: [], takesBackCommit: null, conflicts: [], cleanup: l.locks, willLeave: [], ...only, token: l.token };
  }
  const l = await look(o, rec);
  if (l.moved) throw new BatchError('history-moved', l.moved);
  return { id: rec.id, uid: rec.uid, kind: rec.kind, snapshot: rec.tags.before, restore: l.restore, remove: l.remove, takesBackCommit: rec.made && l.head === rec.made ? rec.made.slice(0, 7) : null,
    conflicts: l.conflicts, cleanup: l.cleanup, willLeave: l.willLeave, token: tokenOf(rec, l) };
}

export async function fixFromSnapshot(o: FixOptions, rec: FailureRecord, token: string): Promise<FixResult> {
  const only = onlyLocks(rec);
  if (only) return finishLocks(o, rec, token, only);
  const label = `${rec.kind} ${rec.id}`;
  const l = await look(o, rec);
  if (l.moved) throw new BatchError('history-moved', l.moved);
  if (l.conflicts.length) throw new BatchError('fix-conflict', `Studio did not fix ${label}, because ${l.conflicts.length === 1 ? 'a file' : 'files'} changed since the failure and may hold your work: ${l.conflicts.map((c) => `${c.path} (${c.why})`).join('; ')}. Nothing was changed. Look at ${l.conflicts.length === 1 ? 'it' : 'them'}, then try again.`);
  if (token !== tokenOf(rec, l)) throw new BatchError('fix-stale', `Something changed since you looked at the fix for ${label}, so Studio did nothing. Open "Fix this for me" again to see the current list.`);
  // Studio's own leftovers: only the ones the owner was shown in the preview, looked at again right before each is deleted. What is left is named.
  const leftovers: string[] = [];
  const listed = new Set(l.cleanup);
  const sameFile = async (rel: string) => (await fileIdentity(o.repoRoot, rel)) === l.cleanupIds.get(rel);
  const clear = async (rel: string) => { if (!(await clearListed(o.repoRoot, rel, l.cleanupIds))) leftovers.push(rel); };
  for (const rel of l.locks) await clear(rel); // first: while one is there Git does nothing of what follows
  if (leftovers.length) throw lockInTheWay(rec, leftovers, `Studio could not put anything back for ${label} yet`);
  // FR8 (X-88): the failed run's own "staging update unfinished" note, if any is still there, is removed before anything is repaired: a repaired failure is never finished afterwards
  if (rec.made) await clearPending(o.repoRoot, rec.made);
  const commitTakenBack = !!rec.made && l.head === rec.made;
  const moved = (): never => { throw new BatchError('history-moved', `Git history moved while ${label} was being fixed, so Studio stopped and changed nothing more. Check the Git history before applying anything else.`); };
  const headNow = async (name = 'HEAD') => { const r = await git(o.repoRoot, ['rev-parse', name], { allowFail: true }); if (r.code !== 0) throw noAnswer(['rev-parse', name], r); return r.stdout.toString('utf8').trim(); }; // F-521: no answer is not "it moved"

  // 1. the branch: one compare-and-swap from Studio's own commit back to the snapshot commit; it fails if the branch is anything else
  if (commitTakenBack) {
    await o.testHooks?.beforeReset?.();
    const branch = rec.branch || 'HEAD'; const up = await git(o.repoRoot, ['update-ref', '-m', `Studio: take back unfinished ${rec.id}`, branch, rec.preHead, rec.made], { allowFail: true });
    if (up.code !== 0) { if ((await headNow(branch)) === rec.made) throw noAnswer(['update-ref', branch], up); moved(); }
  }
  await o.testHooks?.afterReset?.();
  if ((await headNow()) !== rec.preHead) moved();

  // 2. the files, from the snapshot's exact bytes. Each file is looked at again just before it is touched (X-20): one that changed meanwhile is left alone.
  const failures: string[] = []; const meanwhile: string[] = [];
  const byPath = new Map(rec.files.map((f) => [f.path, f]));
  const mine = async (path: string): Promise<boolean> => {
    const f = byPath.get(path)!;
    await o.testHooks?.beforeWrite?.(path);
    if (!(await parentInside(o.repoRoot, path))) { failures.push(path); return false; }
    if (![want(f.snapshotOid), want(f.runOid), ...(l.half.has(path) ? [l.half.get(path)!] : [])].includes(await workingOid(o.repoRoot, path))) { meanwhile.push(path); return false; }
    return true;
  };
  for (const path of l.restore) {
    try {
      if (!(await mine(path))) continue;
      const f = byPath.get(path)!;
      const blob = await git(o.repoRoot, ['cat-file', 'blob', f.snapshotOid!]);
      if ((await workingOid(o.repoRoot, path)) !== f.snapshotOid) await writeBytes(join(o.repoRoot, path), new Uint8Array(blob.stdout));
    } catch { failures.push(path); }
  }
  for (const path of l.remove) { try { if (await mine(path)) await rm(join(o.repoRoot, path), { force: true }); } catch { failures.push(path); } }
  // 3. FR6: Studio never writes the owner's index while a run fails. FR8 (X-88): but while the failed run's commit was still HEAD, its unfinished-staging note may have been finished
  // (the note could not be removed); then the owner's entries hold that commit's versions. Each entry that holds EXACTLY the failed commit's version is put back to the snapshot's; any other entry is the owner's and stays
  let stagingBack = true;
  if (rec.made) stagingBack = (await reconcileQuietly(o.repoRoot, rec.made, rec.preHead, [...rec.files.flatMap((f) => (f.alsoCalled === undefined ? [f.path] : [f.path, f.alsoCalled])), rec.ledgerRel])).ok;

  // 4. the temporary files and the record
  for (const f of rec.files) for (const tmp of tmpNames(f.path)) await clear(tmp);
  for (const rel of ledgerNames(rec)) {
    if ((await workingOid(o.repoRoot, rel)) === MISSING) continue;
    // never followed through a link, never deleted unless it was shown in the preview (which shows only the very record Studio wrote) and is still that very file
    if (listed.has(rel) && (await ledgerInPlace(o, rec)) && (await sameFile(rel))) {
      // when it cannot be removed the file is still there below, and the fix is NOT finished (X-22); it is not counted as a harmless leftover
      try { await o.testHooks?.beforeLedgerRemove?.(); await rm(join(o.repoRoot, rel), { force: true }); } catch { /* read back below */ }
    } else leftovers.push(rel);
  }

  // 5. read back the bytes (working copy and index), the index as a whole for these paths, HEAD, and the leftovers; only then are the snapshot tags let go
  if ((await headNow()) !== rec.preHead) moved();
  const bad: string[] = [];
  for (const f of rec.files) if ((await workingOid(o.repoRoot, f.path)) !== want(f.snapshotOid)) bad.push(f.path);
  const staged: string[] = []; // FR6: the owner's index is not Studio's to report
  const stillLedger: string[] = []; for (const rel of ledgerNames(rec)) if ((await workingOid(o.repoRoot, rel)) !== MISSING && !leftovers.includes(rel)) stillLedger.push(rel); // a record file that is not Studio's is named as a leftover instead
  // FR9 (X-97): the failed run's own note must really be gone before the fix is called done (cleared at the start too; this is the read-back)
  const noteGone = !rec.made || (await clearPending(o.repoRoot, rec.made));
  if (bad.length || failures.length || meanwhile.length || stillLedger.length || !stagingBack || !noteGone) {
    const parts = [
      bad.length ? `These files are still not as they were: ${show(bad)}. ` : '',
      meanwhile.length ? `These changed while Studio was working, so Studio left them alone: ${show(meanwhile)}. ` : '',
      stillLedger.length ? `The record file ${stillLedger.join(' and ')} is still there. ` : '',
      !stagingBack ? 'Git\'s staging area could not be put back yet (another program may be using Git), so Git may still show the failed run\'s version as staged. ' : '',
      !noteGone ? 'Studio could not yet remove its own note about the failed run (another program may be using Git). ' : '',
    ].join('');
    throw Object.assign(new BatchError('restore-failed', `Studio could not put everything back for ${label}. ${parts}Studio kept the snapshot "${rec.tags.before}" and its notes about the failure, so nothing is lost. If a program may be holding the files (an editor, antivirus, backup or sync tool), close it and press "Fix this for me" again.`), { recovery: rec, plain: undefined });
  }
  for (const k of ['after', 'before'] as const) {
    const t = rec.tags[k];
    const cur = await tagTarget(o.repoRoot, t);
    if (cur === null) continue;
    if (cur !== rec.tagOids[k]) throw Object.assign(new BatchError('restore-failed', `The files for ${label} are back as they were, but the snapshot tag "${t}" now points somewhere else, so Studio did not delete it. Studio kept its notes about the failure.`), { recovery: rec });
    await o.testHooks?.beforeTagDelete?.(t);
    await git(o.repoRoot, ['update-ref', '-d', `refs/tags/${t}`, rec.tagOids[k]!], { allowFail: true }); // deletes only while the tag still points where it was recorded (X-16)
    if ((await tagTarget(o.repoRoot, t)) !== null) throw Object.assign(new BatchError('restore-failed', `The files for ${label} are back as they were, but Studio could not delete the snapshot tag "${t}". Studio kept its notes about the failure, so "Fix this for me" can be pressed again once Git is free.`), { recovery: rec });
  }
  const untracked = names((await git(o.repoRoot, ['ls-files', '--others', '--exclude-standard', '-z', '--', ...o.managedRoots])).stdout);
  const capitals = await capitalsNote(o.repoRoot, o.managedRoots, rec.files.filter((f) => f.snapshotOid !== null).map((f) => f.path));
  return { id: rec.id, uid: rec.uid, kind: rec.kind, restored: l.restore, removed: l.remove, commitTakenBack, untracked, leftovers, staged, ...(capitals ? { capitals } : {}) };
}
