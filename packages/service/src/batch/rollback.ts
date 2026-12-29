import { BatchError } from './errors';
import { askGit, git, gitText, saidYes, assertRepo, assertNothingStaged, assertManagedClean, assertFullWorkingCopy } from './git';
import { checkRoots } from './paths';
import { open, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { readLedgerWithHistory, nextId, writeLedgerFile, canonicalJson, type Ledger, type RollbackRecord } from './ledger';
import { verifySnapshotRestores, gitBlobOid } from './verify';
import { asOnDisk, otherCapitals, withRecovery, rollbackFiles, ledgerPathOf, type FailedFile } from './failure';
import { checking, finishCleanup, nothingChanged, headIsWhereRunLeftIt, withUntracked, withKept, untrackedPart, withRetryAdvice } from './recovery';
import { PrivateIndex, commitFromPrivate, finishStaging, healOrRefuse, clearPending, savedPoint, STAGING_PENDING_NOTE } from './commit';
import { workingOid, want, lit, chunks } from './fixstate';
import { halfWritten, startNote, withCommit, type Complete, type KeepNote } from './stopped';
import { atomicWrite } from './batch';

export interface RollbackOptions {
  repoRoot: string; managedRoots: string[]; target: string; now?: () => Date;
  /** FR2 (X-5): the token of the preview the owner confirmed. The API requires it; when given, the rollback runs only if the plan is still exactly that one. */
  token?: string;
  /** Where the note of this run is kept until it is over (stopped.ts). */
  keepNote?: KeepNote;
  complete?: Complete;
  testHooks?: { beforeStart?: () => void | Promise<void>; afterRestore?: () => void | Promise<void>; afterStage?: (ctx: { indexFile: string }) => void | Promise<void>; beforeCommit?: (ctx: { indexFile: string }) => void | Promise<void>; afterTag?: () => void | Promise<void>; beforeTagRetry?: () => void };
}
export interface RollbackResult { id: string; commit: string; undoneBatches: string[]; tags: { before: string; after: string }; restoreVerified: boolean; stagingNote?: string }

export interface RollbackPreview {
  target: string;
  /** Why a rollback would be refused right now (hand-edited files, staged changes), or null. */
  blocked: string | null;
  nothingToDo: boolean;
  undone: { batch: string; summary: string; entryCount: number }[];
  /** What Studio remembers for the Economy percentages changes too. */
  economy?: true;
  /** What he approved on the Sorting screen changes too. */
  sorting?: true;
  files: { path: string; change: 'added' | 'modified' | 'deleted' }[];
  /** FR2 (X-5): identifies exactly this plan (where HEAD is, the chosen point, the batches undone and the files). The rollback must be started with it and is refused when the plan has changed since. */
  token: string;
}

interface RollbackPlan { /** FR4 (X-37): HEAD, read once; everything the plan works out (ancestry, what is in effect, the file list) is answered for this commit */ head: string; roots: string[]; commit: string; ledger: Ledger; undone: string[]; differs: boolean; /** What Studio remembers for the Economy percentages is not the same there. */ economy: boolean; /** Nor what he approved on the Sorting screen. */ sorting: boolean }

/** F-208: refused before any Git call. */
export const TARGET_MAX = 500;
function checkTarget(target: unknown): asserts target is string {
  if (typeof target !== 'string' || !target) throw new BatchError('bad-target', 'Give the snapshot to roll back to.');
  if (target.includes('\0')) throw new BatchError('bad-target', 'The snapshot name has a character that cannot be part of a name.');
  if (target.length > TARGET_MAX) throw new BatchError('bad-target', `The snapshot name is too long (more than ${TARGET_MAX} characters).`);
}

async function plan(o: { repoRoot: string; managedRoots: string[]; target: string }): Promise<RollbackPlan> {
  checkTarget(o.target);
  const roots = checkRoots(o.managedRoots);
  await assertRepo(o.repoRoot);
  const head = await headOf(o.repoRoot);
  const commit = await savedPoint(o.repoRoot, o.target);
  if (commit === null) throw new BatchError('bad-target', `"${o.target}" is not a known snapshot.`);
  if (!(await askGit(o.repoRoot, ['merge-base', '--is-ancestor', commit, head]))) throw new BatchError('bad-target', `"${o.target}" is not in this branch's history.`);
  // F-198: the ledger and the Git ancestry are read once for the whole plan; HEAD and the target are answered from the same reading
  const { ledger, inEffectAt } = readLedgerWithHistory(o.repoRoot, head);
  // F-169: what a rollback undoes is what is in effect now and is not in effect at the target, worked out from Git history, not from earlier records' lists
  const nowIn = inEffectAt(head);
  const atTarget = inEffectAt(commit);
  if (!nowIn || !atTarget) throw new BatchError('git-failed', 'Studio could not read the Git history to work out which batches a rollback would undo.');
  const undone = ledger.batches.map((b) => b.batch).filter((id) => nowIn.has(id) && !atTarget.has(id));
  const differs = !(await askGit(o.repoRoot, ['diff', '--quiet', commit, head, '--', ...roots]));
  // a percentage that changed no number leaves no difference in the files: it can be the only thing that goes back, or that comes back (review B-2)
  const other = ledger.batches.filter((b) => nowIn.has(b.batch) !== atTarget.has(b.batch));
  const economy = other.some((b) => b.economy?.some((n) => n.percent !== undefined))
    // so can the mark "set by you", with a number set by hand and set back (Codex X-10 of 23 Dec); beside other changes it goes without saying
    || (!undone.length && !differs && other.some((b) => b.economy?.length || b.entries.some((e) => e.source === 'manual' && (e.field === 'nominal' || e.field === 'min'))));
  const sorting = other.some((b) => b.sorting?.length); // it can be in Studio only, and then no file shows it
  return { head, roots, commit, ledger, undone, differs, economy, sorting };
}

/** The files a rollback to the plan's point would change, as the preview lists them. */
async function planFiles(repoRoot: string, p: RollbackPlan): Promise<RollbackPreview['files']> {
  const diff = await gitText(repoRoot, ['diff', '--name-status', '--no-renames', '-z', p.commit, p.head, '--', ...p.roots]);
  const parts = diff.split('\0').filter(Boolean);
  const files: RollbackPreview['files'] = [];
  // F-175: entries are "status, path" (a rename or copy carries two paths); read them by status letter, never in fixed pairs
  for (let i = 0; i < parts.length;) {
    const st = parts[i]![0]!;
    const paths = st === 'R' || st === 'C' ? 2 : 1;
    const path = parts[i + paths];
    i += 1 + paths;
    if (path === undefined) break;
    // diff goes target -> HEAD, so going back reverses it: a file added since the target is removed by the rollback, and so on
    files.push({ path, change: st === 'A' || st === 'C' || st === 'R' ? 'deleted' : st === 'D' ? 'added' : 'modified' });
  }
  return files;
}
const headOf = async (repoRoot: string) => (await gitText(repoRoot, ['rev-parse', 'HEAD'])).trim();
/** FR2 (X-5): one fingerprint of the whole plan: HEAD, the chosen commit, the batches undone and every file with its change. Any difference makes a different token. */
const planToken = (head: string, p: RollbackPlan, files: RollbackPreview['files']): string =>
  createHash('sha256').update(JSON.stringify({ head, commit: p.commit, undone: [...p.undone].sort().map((id) => { const b = p.ledger.batches.find((x) => x.batch === id); return [id, b?.summary ?? '', b?.entries.length ?? 0]; }), files: files.map((f) => [f.path, f.change]).sort() })).digest('hex');

/** What a rollback to `target` would do, without doing anything. */
export async function previewRollback(o: { repoRoot: string; managedRoots: string[]; target: string; /** Says more about why a restore is not possible now. */ explain?: (e: BatchError) => Promise<unknown> }): Promise<RollbackPreview> {
  const p = await plan(o);
  let blocked: string | null = null;
  // FR6: first the owner's-index update of an earlier Studio save that was interrupted is finished (only Studio's own commit's paths), so a stale index never shows as "something is staged".
  // F-346: when it cannot be, that is what is said: "commit or unstage it first" would send him to commit Studio's own half-finished update
  try { await healOrRefuse(o.repoRoot); await assertNothingStaged(o.repoRoot); await assertManagedClean(o.repoRoot, p.roots); await assertFullWorkingCopy(o.repoRoot, p.roots); } catch (e) { if (!(e instanceof BatchError)) throw e; await o.explain?.(e); blocked = e.message; }
  const files = await planFiles(o.repoRoot, p);
  const byId = new Map(p.ledger.batches.map((b) => [b.batch, b]));
  return {
    target: o.target, blocked, nothingToDo: !p.undone.length && !p.differs && !p.economy && !p.sorting, ...(p.economy ? { economy: true as const } : {}), ...(p.sorting ? { sorting: true as const } : {}),
    undone: p.undone.map((id) => ({ batch: id, summary: byId.get(id)!.summary, entryCount: byId.get(id)!.entries.length })),
    files, token: planToken(p.head, p, files),
  };
}

/**
 * F-326: Git does not wait until a file it puts back is on the disk, so a power cut a moment later could leave it empty. This opens each file, waits for the disk, and changes nothing in it.
 * F-337: returns the files the disk did not confirm, with the reason; reading them back says nothing about the disk, because Windows may answer from its memory. Another program can hold a
 * file for a moment, so the files that could not be opened are tried again together, for about two seconds. A disk that said no is not asked twice: the second answer can be "yes" without
 * the bytes being there.
 */
async function notOnDisk(repoRoot: string, paths: string[]): Promise<string[]> {
  const no = new Map<string, string>();
  for (let round = 0, todo = paths; todo.length; round++) {
    if (round) await new Promise((r) => setTimeout(r, 200));
    const held: string[] = [];
    for (const path of todo) {
      const full = join(repoRoot, path); let fh: Awaited<ReturnType<typeof open>> | undefined;
      try { fh = await open(full, 'r+'); await fh.sync(); } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        if (!fh && round < 10 && ['EPERM', 'EBUSY', 'EACCES', 'UNKNOWN'].includes(code ?? '')) held.push(path); else no.set(path, code ?? (e as Error).message);
      } finally { await fh?.close().catch(() => {}); }
    }
    todo = held;
  }
  return paths.filter((p) => no.has(p)).map((p) => `${p} (${no.get(p)})`);
}

/**
 * Rollback = a new forward commit that puts the managed folders back exactly as they were at `target`
 * (any tag or commit in this branch's history). Later batches are undone; history and ledger are kept.
 */
export async function rollbackTo(o: RollbackOptions): Promise<RollbackResult> {
  const { head: preHead, roots, commit, ledger, undone, differs, economy, sorting } = await plan(o);
  await healOrRefuse(o.repoRoot); // FR6, FR7: finish the recorded, unfinished update of the owner's staging area first; when it cannot be, nothing is restored on top of it
  await assertNothingStaged(o.repoRoot);
  await assertManagedClean(o.repoRoot, roots);
  await assertFullWorkingCopy(o.repoRoot, roots); // F-223
  if (!undone.length && !differs && !economy && !sorting) throw new BatchError('nothing-to-roll-back', 'The working copy is already at that point.');
  // FR3 (X-26), FR4 (X-37): HEAD was read once, inside the plan; the plan, the token, the "before" snapshot and everything after use this one reading
  if (o.token !== undefined) {
    // FR2 (X-5): the plan is worked out again now, from the same reading as the write below, and compared with the one the owner confirmed
    const pl = { head: preHead, roots, commit, ledger, undone, differs, economy, sorting };
    const now = planToken(preHead, pl, await planFiles(o.repoRoot, pl));
    if (now !== o.token) throw new BatchError('plan-changed', `The history changed after you looked at this restore, so Studio did not restore anything. Another batch or restore may have been saved in between, so what it would undo is no longer what you saw. Open the restore again to see the new list, then confirm it if it is right.`);
  }

  const id = nextId(ledger, 'R', (await gitText(o.repoRoot, ['tag', '--list', 'studio/R-*'])).split('\n'));
  const tags = { before: `studio/${id}-before`, after: `studio/${id}-after` };
  await o.testHooks?.beforeStart?.();
  // FR3 (X-26): nothing has been changed yet, so if HEAD moved while the plan was being read the rollback simply does not start
  if ((await headOf(o.repoRoot)) !== preHead) throw new BatchError('plan-changed', 'The history changed while Studio was getting ready to restore, so Studio did not restore anything. Open the restore again to see the current list.');
  // FR1 (X-3): exactly the files this rollback is going to change (every managed file that differs between where it starts and the chosen point), with the bytes before and after.
  // Clean-up works from this list and never from the whole managed folders.
  const planned = await rollbackFiles(o.repoRoot, preHead, commit, roots);
  // F-695: the same files as they lie on the disk, where one that only gets other capitals is one file. What is there is judged by this list; Git is told each name
  const files = await asOnDisk(o.repoRoot, planned); const renamed = new Map(files.flatMap((f) => (f.alsoCalled === undefined ? [] : [[f.alsoCalled, f] as const]))); const oldNames = new Set([...renamed.values()].map((f) => f.path));
  // FR7 (X-64): the files this rollback will replace must still be exactly as the clean check found them. Checked here (nothing has been changed yet) and again right before each file is replaced
  const changedMeanwhile = async (list: FailedFile[]): Promise<string[]> => { const out: string[] = []; for (const f of list) { const now = await workingOid(o.repoRoot, f.path); if (now !== want(f.snapshotOid) && now !== renamed.get(f.path)?.snapshotOid) out.push(f.path); } return out; };
  const outsideEdit = (list: string[]) => new BatchError('external-change', `${list.slice(0, 5).join(', ')}${list.length > 5 ? `, and ${list.length - 5} more` : ''} ${list.length === 1 ? 'was' : 'were'} changed by something else after Studio checked the files, so Studio did not replace ${list.length === 1 ? 'it' : 'them'} and left ${list.length === 1 ? 'it' : 'them'} exactly as ${list.length === 1 ? 'it is' : 'they are'}. Nothing was restored. Look at ${list.length === 1 ? 'the file' : 'the files'}, then restore again.`);
  { const early = await changedMeanwhile(files); if (early.length) throw outsideEdit(early); }
  // the record is complete before anything is touched: the note of this run names it, so a run that is stopped can be told from anybody else's work
  const at = o.now?.() ?? new Date();
  const rec: RollbackRecord = { id, createdAt: at.toISOString(), target: o.target, targetCommit: commit, undone, tags };
  const note = o.keepNote && (await startNote(o.repoRoot, { id, kind: 'rollback', preHead, tags, ledgerText: canonicalJson(rec), at, files }));
  if (note) o.keepNote!(note);
  let tagged = false;
  let committed = false;
  let taggingAfter = false;
  let afterMade = false; // FR7 (X-73): the "after" tag was made by this run
  let made = ''; // the commit this run made
  let pi: PrivateIndex | null = null; // FR6: Studio's own staging area; the owner's index is never written until the rollback is verified
  let ledgerRel: string | null = null;
  let ledgerText = ''; // the exact bytes of the record that is written, staged and must be committed (F-214)
  let unsure: string[] = []; // the files the disk did not confirm
  const begun = new Set<string>(); // the files Git was told to write: only one of those can be half written (F-329)
  try {
    await git(o.repoRoot, ['tag', tags.before, preHead]);
    tagged = true;
    pi = await PrivateIndex.create(o.repoRoot, preHead);
    // FR7 (X-64): only the planned files are replaced, a few at a time, each group only after every file in it is checked again; any other managed file is never written
    // F-695: the names that only get other capitals go first, all of them: taken away after the new name was written, the file would be gone. The folder goes with its last file, so it gets its capitals back too
    const paths = planned.map((f) => f.path); const first = paths.filter((p) => oldNames.has(p));
    for (const part of [...chunks(first, 40), ...chunks(paths.filter((p) => !oldNames.has(p)), 40)]) {
      const now = await changedMeanwhile(planned.filter((f) => part.includes(f.path)));
      if (now.length) throw outsideEdit(now);
      for (const p of part) begun.add(p);
      await pi.git(['restore', `--source=${commit}`, '--staged', '--worktree', '--', ...lit(part)]); // the working files and Studio's private index only
    }
    unsure = await notOnDisk(o.repoRoot, planned.filter((f) => f.runOid !== null).map((f) => f.path));
    await o.testHooks?.afterRestore?.();
    if ((await workingCopyDifferences(o.repoRoot, commit, roots, pi)).length) throw new BatchError('snapshot-verify-failed', 'The working copy does not match the chosen point after restoring.');
    ledgerText = canonicalJson(rec);
    ledgerRel = writeLedgerFile(o.repoRoot, id, rec);
    await pi.git(['add', '--', `:(literal)${ledgerRel}`]);
    await o.testHooks?.afterStage?.({ indexFile: pi.file });
    await assertStagedIsExact(pi, preHead, commit, roots, ledgerRel); // F-202: the commit will hold exactly the chosen point plus the ledger record, nothing else
    await o.testHooks?.beforeCommit?.({ indexFile: pi.file });
    made = await commitFromPrivate(pi, preHead, `Studio ${id}: rolled back to ${o.target}`, (oid) => { if (note) o.keepNote!(withCommit(note, oid)); });
    committed = true;
    // F-202: the new commit's managed tree must be the chosen point's tree and it must hold nothing else but the ledger record; if not, it is taken back below
    if (!(await commitIsExact(o.repoRoot, commit, preHead, made, roots, ledgerRel, ledgerText))) throw new BatchError('snapshot-verify-failed', 'The rollback commit does not hold exactly the chosen point and its own ledger record, so it was taken back.');
    taggingAfter = true;
    await git(o.repoRoot, ['tag', tags.after, made]);
    afterMade = true;
  } catch (e) {
    await pi?.dispose();
    // F-168: with the commit made, try the "after" tag once more before anything is taken back (only when the tag step itself failed)
    let tagMadeNow = false;
    if (committed && taggingAfter) {
      o.testHooks?.beforeTagRetry?.();
      tagMadeNow = made !== '' && (await git(o.repoRoot, ['tag', tags.after, made], { allowFail: true })).code === 0;
      if (tagMadeNow) afterMade = true;
    }
    if (!tagMadeNow) {
      try {
        throw await undoFailedRollback(o, { id, commit, tags, created: { before: tagged, after: afterMade }, preHead, made, committed, tagged, ledgerRel, roots, planned: files, begun }, e);
      } catch (failure) {
        // R1: what this rollback touched (every managed file that differs between where it started and the chosen point), recorded for "Fix this for me"
        throw await withRecovery(failure, o.repoRoot, async () => ({ id, kind: 'rollback' as const, preHead, made, tags, ledgerRel: ledgerPathOf(id), ledgerOid: ledgerText ? gitBlobOid(Buffer.from(ledgerText)) : null,
          files: await asLeft(o.repoRoot, files, begun) }));
      }
    }
  }
  o.complete?.();
  await pi?.dispose();
  await o.testHooks?.afterTag?.();
  // FR7 (X-72): the ledger record on disk must still be the bytes Studio wrote (History reads it). Another program's version is left as it is and the restore is NOT reported as verified; the owner's index is not written on this failure
  if ((await workingOid(o.repoRoot, ledgerRel!)) !== gitBlobOid(Buffer.from(ledgerText))) {
    throw ledgerChanged(id, tags, ledgerRel!);
  }
  // FR8 (X-90): the files on disk are checked BEFORE the owner's index is touched, so a failure here leaves the owner's index exactly as it was (the unfinished-staging note stays and the next save or restore finishes it)
  // F-215: the files on disk are read back too. A file another program changed is never overwritten: it is named, and the commit and snapshots stay as they were made
  // FR6: asked through a private index of the new commit, so a stale owner's index (a locked update) can never make a correct working copy look wrong
  // F-224: a check that could not run is a failure: not verified, the commit, the snapshots and every file on disk are left exactly as they are
  const check = <T>(run: () => Promise<T>) => checking(`The rollback ${id} is saved, with its snapshots "${tags.before}" and "${tags.after}"`, 'Do not restore again: it is in the list in History.', run);
  const differ = await check(async () => { const chk = await PrivateIndex.create(o.repoRoot, made); try { return await workingCopyDifferences(o.repoRoot, commit, roots, chk); } finally { await chk.dispose(); } });
  if (differ.length) throw changedOnDisk(id, tags, differ);
  // FR6, FR7: the owner's own index is brought up to date now (only where it still equals the starting commit's), before the slow read-back. When that cannot be finished the note stays (X-78): the owner is told and the next save or restore finishes it
  const staged = await finishStaging(o.repoRoot, preHead, made, [...planned.map((f) => f.path), ledgerRel!]);
  // F-218: the commit that was verified is the commit returned, and HEAD must still be it (a tag retry may have been made while something else moved HEAD)
  const headNow = (await check(() => gitText(o.repoRoot, ['rev-parse', 'HEAD']))).trim();
  if (headNow !== made) {
    throw new BatchError('git-failed', `The rollback ${id} was committed as ${made.slice(0, 7)} and tagged "${tags.after}", but Git history moved while it ran (HEAD is now ${headNow.slice(0, 7)}). Studio changed nothing more. ` +
      `Check the history with the "git log" command before applying anything else; the snapshots "${tags.before}" and "${tags.after}" are kept.`);
  }
  const v = await check(() => verifySnapshotRestores({ repoRoot: o.repoRoot, ref: tags.after, managedRoots: roots }));
  // F-202: "verified" means the new commit's managed tree is the chosen point's tree (not the snapshot compared with itself), and the commit holds nothing else but its own ledger record (checked again here, through the tag)
  const exact = await check(() => commitIsExact(o.repoRoot, commit, preHead, tags.after, roots, ledgerRel!, ledgerText));
  // FR8 (X-91): the record file is read once more at the very end (the staging update and the read-backs take time); another program's version is left alone and the restore is not reported as verified
  if ((await workingOid(o.repoRoot, ledgerRel!)) !== gitBlobOid(Buffer.from(ledgerText))) throw ledgerChanged(id, tags, ledgerRel!);
  // F-337: everything reads back as it should, and is saved in Git: that stands. But the disk did not confirm a file, so it is not called verified
  if (unsure.length) throw unconfirmed(id, tags, unsure);
  return { id, commit: made, undoneBatches: undone, tags, restoreVerified: v.ok && exact, ...(staged ? {} : { stagingNote: STAGING_PENDING_NOTE }) };
}

/** FR7 (X-72), FR8 (X-91) */
function ledgerChanged(id: string, tags: { before: string; after: string }, ledgerRel: string): BatchError {
  return new BatchError('external-change', `The rollback ${id} was committed (snapshots "${tags.before}" and "${tags.after}" are kept), but its record file ${ledgerRel} on disk is not what Studio saved: something else changed it. Studio did not touch it, so the restore is NOT reported as verified. Look at the file before you apply anything else.`);
}

/** F-337 */
function unconfirmed(id: string, tags: { before: string; after: string }, unsure: string[]): BatchError {
  const one = unsure.length === 1;
  return new BatchError('snapshot-verify-failed', `The rollback ${id} is saved, with its snapshots "${tags.before}" and "${tags.after}", and the files are right when Studio reads them now. But the disk did not confirm that it has really stored ${unsure.slice(0, 5).join(', ')}${one ? '' : unsure.length > 5 ? `, and ${unsure.length - 5} more` : ''}, so the restore is NOT reported as verified: after a power cut ${one ? 'that file' : 'those files'} could be old, empty or damaged. ` +
    `Do not restore again: it is in the list in History. What to do: close programs that may hold the ${one ? 'file' : 'files'} (an editor, antivirus, backup or sync tool), check that the disk is not full or failing, and restart the PC. Then open Export: when ${one ? 'the file is' : 'one of them is'} damaged, its check says that it was changed outside Studio.`);
}

/** F-215 */
function changedOnDisk(id: string, tags: { before: string; after: string }, differ: { tracked: string[]; untracked: string[]; all: string[] }): BatchError {
  const d = differ;
  const list = d.all.slice(0, 5).join(', ') + (d.all.length > 5 ? `, and ${d.all.length - 5} more` : '');
  let text = `The rollback ${id} was committed, but ${list} on disk ${d.all.length === 1 ? 'does' : 'do'} not match the chosen point: another program changed ${d.all.length === 1 ? 'it' : 'them'} while the rollback ran. ` +
    `Studio did not touch ${d.all.length === 1 ? 'it' : 'them'}. The rollback commit and the snapshots "${tags.before}" and "${tags.after}" are kept as they were made. What to do: look at what is on disk.`;
  if (d.untracked.length) text += ` Also, ${untrackedPart(d.untracked)}.`;
  return new BatchError('external-change', text);
}

/** F-329: the files as the failed rollback leaves them: of one that Git was told to write and that is neither version now, exactly what is there, so that "Fix this for me" knows it again (stopped.ts, halfWritten). */
async function asLeft(repoRoot: string, planned: FailedFile[], begun: Set<string>): Promise<FailedFile[]> {
  const out: FailedFile[] = [];
  for (const f of planned) { const now = begun.has(f.path) ? await workingOid(repoRoot, f.path) : want(f.runOid); out.push([want(f.snapshotOid), want(f.runOid)].includes(now) ? f : { ...f, left: now }); }
  return out;
}

const underRoots = (path: string, roots: string[]) => roots.some((r) => path === r || path.startsWith(`${r}/`));
const pathList = (out: Buffer) => out.toString('utf8').split('\0').filter(Boolean);

/** The managed files on disk that differ from the chosen point's files (changed, missing) and the untracked files left in the managed folders. */
async function workingCopyDifferences(repoRoot: string, commit: string, roots: string[], pi?: PrivateIndex): Promise<{ tracked: string[]; untracked: string[]; all: string[] } & string[]> {
  // F-224: a check that cannot run is an error (git() rejects), never an empty list
  const run = (args: string[]) => (pi ? pi.git(args) : git(repoRoot, args)); // FR6: tracked means tracked by Studio's own index while a run is going
  const tracked = pathList((await run(['diff', '--name-only', '-z', commit, '--', ...roots])).stdout);
  const untracked = pathList((await run(['ls-files', '--others', '--exclude-standard', '-z', '--', ...roots])).stdout);
  const all = [...tracked, ...untracked];
  return Object.assign(all, { tracked, untracked, all }) as never;
}

/** F-202, FR6: before the commit, Studio's private index must hold exactly the chosen point's managed tree plus the ledger record, and the working copy must still match. */
async function assertStagedIsExact(pi: PrivateIndex, preHead: string, commit: string, roots: string[], ledgerRel: string): Promise<void> {
  const refuse = (why: string): never => { throw new BatchError('snapshot-verify-failed', `The rollback was stopped before anything was committed: ${why}`); };
  const repoRoot = pi.repoRoot;
  const managed = ['diff', '--cached', '--quiet', commit, '--', ...roots];
  if (!saidYes(managed, await pi.git(managed, { allowFail: true }))) refuse('the files staged for it are not exactly the files of the chosen point.');
  const staged = await pi.changed(preHead);
  const other = staged.filter((p) => !underRoots(p, roots) && p !== ledgerRel);
  if (other.length) refuse(`Studio's own staging area holds something else: ${other.slice(0, 5).join(', ')}.`);
  if (!staged.includes(ledgerRel)) refuse('its ledger record is not staged.');
  { const d = await workingCopyDifferences(repoRoot, commit, roots, pi); if (d.length) refuse(`the working copy no longer matches the chosen point (${d.slice(0, 5).join(', ')}).${d.untracked.length ? ' ' + untrackedPart(d.untracked) + '.' : ''}`); }
}

/** F-202: the new commit's managed tree equals the chosen point's, and it changed nothing outside the managed folders except its own ledger record. A Git that gives no answer is an error, never "it is not" (F-521). */
async function commitIsExact(repoRoot: string, target: string, preHead: string, after: string, roots: string[], ledgerRel: string, ledgerText: string): Promise<boolean> {
  if (!(await askGit(repoRoot, ['diff', '--quiet', target, after, '--', ...roots]))) return false;
  const changed = pathList((await git(repoRoot, ['diff', '--name-only', '-z', preHead, after])).stdout);
  if (!changed.includes(ledgerRel) || !changed.every((p) => underRoots(p, roots) || p === ledgerRel)) return false; // the record is new in this commit, so it is among what changed
  // F-214: the ledger record is in the commit, with the bytes that were written
  return (await git(repoRoot, ['cat-file', 'blob', `${after}:${ledgerRel}`])).stdout.equals(Buffer.from(ledgerText));
}

/** F-695: Studio puts the bytes back and never renames a folder, so on Windows one can be left with the capitals it had at the chosen point. A save says no until they are as Git has them. */
const butCapitals = (names: { name: string; now: string }[]) => (names.length ? `, but for capitals in a name: ${names.slice(0, 5).map((n) => `${n.name} is now called "${n.now}"`).join(', ')}${names.length > 5 ? `, and ${names.length - 5} more` : ''}. To Windows that is the same name, and what is in the files is right. Restore again, or give it its old capitals back, before you save a change to it` : '');
/** What went wrong with a restore, and that it was put back. Only after the clean-up has seen that. A finished restore that could not be checked can have the same code (F-328), and Git's own words say nothing about it. */
const nothingRestored = (cause: unknown, names: string) => Object.assign(new BatchError(cause instanceof BatchError ? cause.code : 'git-failed',
  `${(cause instanceof Error ? cause.message : String(cause)).trim().replace(/\.$/, '')}. Nothing was restored: Studio put back everything it had changed${names}.`), { cause: cause instanceof BatchError ? cause.cause ?? cause : cause });

/**
 * F-168: a rollback that fails leaves nothing behind, exactly as a failed apply does: the managed files as they were, no ledger record
 * (written or staged), nothing staged, no commit of its own, no tags. C1b: the steps are tried in one sequence, what is left is read back, and the "before" tag
 * is deleted only once everything else is verified back; anything left is named in the error, with no Git command (FR6, see recovery.ts).
 */
async function undoFailedRollback(
  o: RollbackOptions,
  s: { id: string; commit: string; tags: { before: string; after: string }; created: { before: boolean; after: boolean }; preHead: string; made: string; committed: boolean; tagged: boolean; ledgerRel: string | null; roots: string[]; planned: FailedFile[]; begun: Set<string> },
  cause: unknown,
): Promise<never> {
  if (s.committed) await clearPending(o.repoRoot, s.made); // FR7: a failed rollback has a recovery record; its staging update is never finished behind the owner's back
  if (!s.tagged) throw nothingChanged(cause); // F-206: the "before" tag was never made, so no file was changed and there is no snapshot to name
  const kept = new Set<string>(); // FR1: files something else changed while the rollback ran: the owner's, left exactly as they are
  // with the rollback commit made: take back that commit, and only if it is still the newest one and sits right on top of where the rollback started
  // F-217: and when HEAD is not where this run left it (before the commit: the commit it started from), no ref is moved and nothing else is touched
  const still = await headIsWhereRunLeftIt(o.repoRoot, s.made, s.preHead);
  if (still === true) {
    // FR1 (X-3): files first, one by one, and only the files the rollback was going to change, and only while each still holds what the rollback wrote
    // (the chosen point's bytes, or no file when the rollback removed it). A file anyone else changed is left as it is and reported.
    for (const f of s.planned) {
      const now = await workingOid(o.repoRoot, f.path);
      // FR3 (X-18, X-22): the working file and the index are judged separately. Here only the working file is put back (or taken away, when the starting commit has no such file); the index is dealt with below, entry by entry
      // F-329: Git can have been stopped, or have run out of disk space, in the middle of writing this file. That half is the rollback's as well, not somebody else's work
      const half = s.begun.has(f.path) && (await halfWritten(o.repoRoot, { running: true, kind: 'rollback' }, f, now).catch(() => null));
      if (half === null) continue; // Git gives no answer: read back below
      if (half || now === want(f.runOid)) {
        if (f.snapshotOid === null) await rm(join(o.repoRoot, f.path), { force: true }).catch(() => {});
        else { // F-329: written next to it first, as in a save, so that a full disk leaves the file as it is and never half of it. It needs no index, so a lock on the owner's own (FR6) cannot stop it
          try { await atomicWrite(join(o.repoRoot, f.path), (await git(o.repoRoot, ['cat-file', 'blob', f.snapshotOid])).stdout); } catch { /* read back below */ }
        }
      } else if (now !== want(f.snapshotOid)) kept.add(f.path);
    }
    // then HEAD only (the owner's index was never written), then the ledger record
    if (s.committed) await git(o.repoRoot, ['update-ref', '-m', 'Studio: undo', 'HEAD', s.preHead, s.made], { allowFail: true }); // FR7: expects exactly the commit it takes back, needs no index
    if (s.ledgerRel) await rm(join(o.repoRoot, s.ledgerRel), { force: true }).catch(() => {}); // History reads this file: it goes whatever Git says
  }
  const scope = { repoRoot: o.repoRoot, kind: 'rollback' as const, id: s.id, tags: s.tags, created: s.created, paths: s.planned.map((f) => f.path), kept: [...kept], introduced: s.planned.filter((f) => f.snapshotOid === null).map((f) => f.path), scanRoots: s.roots, ledgerRel: s.ledgerRel, preHead: s.preHead, made: s.made };
  const untrackedLeft = await finishCleanup(scope, cause, still === 'unknown' ? still : !still); // throws "restore-failed" unless everything is verified back
  if (kept.size) return withKept(withUntracked(cause, untrackedLeft), [...kept]) as never;
  const advice = withRetryAdvice(cause); // says itself that everything was put back
  return withUntracked(untrackedLeft.length || advice !== cause ? advice : nothingRestored(cause, butCapitals(await otherCapitals(o.repoRoot, s.planned))), untrackedLeft) as never;
}
