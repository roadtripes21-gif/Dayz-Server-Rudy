import { readFile, open, rename, rm, mkdir, lstat, rmdir } from 'node:fs/promises';
import { join, dirname, basename, relative } from 'node:path';
import { applyEdits, verifyEdits, profileBytes, detectFormat, tokenizeXml, parseJson, tokenizeLines, sha256Hex, parseTradersMap, parseTraderZone, parseTypes, OWN_PLACE, type ByteEdit } from '@studio/core';
import { BatchError } from './errors';
import { git, gitText, assertRepo, assertNothingStaged, assertManagedClean, assertFullWorkingCopy, assertCaseMatches, assertNotPassedOver } from './git';
import { checkManagedPath, checkRoots } from './paths';
import { readLedgerRecords, nextId, writeLedgerFile, canonicalJson, type BatchRecord, type EconomyNote, type SortingNote, type ProposedEntry } from './ledger';
import { verifySnapshotRestores, gitBlobOid } from './verify';
import { withRecovery, ledgerPathOf } from './failure';
import { checking, finishCleanup, nothingChanged, ownCommitIsNewest, headIsWhereRunLeftIt, withUntracked, withKept, withRetryAdvice, withEmptyFolders } from './recovery';
import { PrivateIndex, commitFromPrivate, finishStaging, healOrRefuse, clearPending, STAGING_PENDING_NOTE } from './commit';
import { workingOid, MISSING, chunks, lit } from './fixstate';
import { startNote, storedEdits, withCommit, type Complete, type KeepNote } from './stopped';
import { cutText, COMMIT_SUMMARY_MAX } from './summary';

/**
 * `create` (T5): the batch makes this file; it must not exist yet. Its base is the empty file (baseSha256 = SHA-256 of no bytes) and its edits insert the whole content.
 * Only a JSON file or a traders.map-style lines file is created (a new trader zone file, or traders.map when the working copy has none), and Studio's own loot file.
 * `remove` (block 4, T6): the batch deletes this file; it must still hold exactly the bytes the proposal was made against (baseSha256), and there are no edits.
 * Only a trader zone file, or a traders.map whose last line is being taken out, is deleted.
 */
export interface ProposedFileChange { path: string; baseSha256: string; edits: ByteEdit[]; entries: ProposedEntry[]; create?: boolean; remove?: boolean;
  /** Recorded with the batch. Such a change may have no edits: then the file stays as it is and only the note is saved. */
  economy?: EconomyNote[]; sorting?: SortingNote[] }
export interface ApplyBatchOptions {
  repoRoot: string; managedRoots: string[]; changes: ProposedFileChange[]; summary: string; now?: () => Date;
  /** Where the note of this run is kept until it is over (stopped.ts). */
  keepNote?: KeepNote;
  complete?: Complete;
  testHooks?: { afterWrite?: (path: string) => void; beforeCommit?: (ctx: { indexFile: string }) => void | Promise<void>; beforeTagRetry?: () => void };
}
export interface ApplyBatchResult { batch: string; commit: string; tags: { before: string; after: string }; snapshotsVerified: boolean;
  /** FR7 (X-78): set when Studio could not finish updating Git's staging area; the next save or restore finishes it, and the owner is told */
  stagingNote?: string }

const pathList = (out: Buffer) => out.toString('utf8').split('\0').filter(Boolean);
const shown = (list: string[]) => list.slice(0, 5).join(', ') + (list.length > 5 ? `, and ${list.length - 5} more` : '');

/**
 * F-222, FR6: the batch is staged in Studio's own private index, so nothing another program stages can get into it. Just before the commit that index must hold the batch's files and
 * its ledger record and nothing else.
 */
async function assertStagedIsBatch(pi: PrivateIndex, preHead: string, paths: string[], ledgerRel: string): Promise<void> {
  const staged = await pi.changed(preHead);
  const other = staged.filter((p) => p !== ledgerRel && !paths.includes(p));
  if (other.length) throw new BatchError('git-failed', `Studio's own staging area holds more than the batch (${shown(other)}), so Studio did not commit.`);
  if (!staged.includes(ledgerRel)) throw new BatchError('git-failed', 'The ledger record of the batch is not staged, so Studio did not commit.');
}
/**
 * F-230, F-231: what the commit really holds. The commit takes the files as they are on disk at that moment, so it is read back before the "after" tag is made:
 * every planned file (and the ledger record) is in the new commit with exactly the bytes that were written (the Git object id is compared), and nothing else changed.
 * A failure is thrown inside the clean-up block, which takes the commit back (undoOwnCommit) and puts everything back.
 */
async function assertCommitIsBatch(repoRoot: string, preHead: string, made: string, expected: Map<string, string | null>): Promise<void> {
  const refuse = (why: string): never => { throw new BatchError('snapshot-verify-failed', `The commit for the batch does not hold exactly what Studio wrote (${why}), so Studio took the commit back and put the files back as they were. Try the change again when the other program has finished.`); };
  const changed = pathList((await git(repoRoot, ['diff', '--name-only', '--no-renames', '-z', preHead, made])).stdout);
  const other = changed.filter((p) => !expected.has(p));
  if (other.length) refuse(`it also changes ${shown(other)}`);
  const found = new Map<string, string>();
  // block 4 W1: a few paths per Git call, so a very large batch never passes Windows' command-line limit (about 32,767 characters)
  for (const part of chunks([...expected.keys()], 50)) {
    for (const rec of (await git(repoRoot, ['ls-tree', '-r', '-z', made, '--', ...part])).stdout.toString('utf8').split('\0').filter(Boolean)) {
      const tab = rec.indexOf('\t'); found.set(rec.slice(tab + 1), rec.slice(0, tab).split(' ')[2]!);
    }
  }
  // T6: null = a file the batch deleted, which the commit must not hold
  const wrong = [...expected].filter(([path, oid]) => (oid === null ? found.has(path) : found.get(path) !== oid)).map(([path]) => path);
  if (wrong.length) refuse(`${wrong.map((p) => (expected.get(p) === null ? `${p}, which is still there` : found.has(p) ? p : `${p}, which is missing`)).join('; ')}: not what Studio wrote`);
}

const same = (a: Uint8Array, b: Uint8Array) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
const EMPTY = new Uint8Array(0);
export const EMPTY_SHA256 = sha256Hex(EMPTY);
/** T5: true = something is there, false = proven missing (ENOENT). Anything that cannot be looked at counts as "there": a new file is never written over what Studio cannot see. */
async function present(full: string): Promise<boolean> {
  try { await lstat(full); return true; } catch (e) { return (e as NodeJS.ErrnoException).code !== 'ENOENT'; }
}
/** T5: the folders above a new file that do not exist yet, deepest first (removed again, if still empty, when the run is put back). */
async function missingFolders(repoRoot: string, rel: string): Promise<string[]> {
  const out: string[] = [];
  for (let d = dirname(rel); d && d !== '.' && d !== '/'; d = dirname(d)) { if (await present(join(repoRoot, d))) break; out.push(join(repoRoot, d)); }
  return out;
}
/** The one XML file Studio makes: its own loot file, for items without an entry. Every entry in it can be read and changed. */
const isOwnLoot = (path: string): boolean => path.toLowerCase().endsWith(`/${OWN_PLACE.folder}/${OWN_PLACE.file}`.toLowerCase());
const wholeLoot = (after: Uint8Array): boolean => { const doc = parseTypes(after); return doc.ok && doc.entries.length > 0 && doc.entries.every((e) => !e.locked); };
/** T5: the safety net for a NEW file: not empty, clean text, and it parses as JSON or as traders.map-style lines. */
export function checkNewFile(path: string, after: Uint8Array): void {
  const bad = (m: string): never => { throw new BatchError('unsafe-result', `${path}: ${m}`); };
  if (!after.length) bad('the new file would be empty.');
  if (!profileBytes(after).encodingOk) bad('the new file would not be clean text.');
  const fmt = detectFormat(after);
  const ok = isOwnLoot(path) ? wholeLoot(after) : fmt === 'json' ? parseJson(after).ok : fmt === 'pipe-lines' ? tokenizeLines(after).ok : false;
  if (!ok) bad('the new file would not parse cleanly.');
  // Codex X-6 (block 3): the two kinds of file Studio makes are also read as what they are, not only as JSON or lines
  const name = basename(path).toLowerCase();
  if (name === 'traders.map') {
    const doc = parseTradersMap(after);
    if (!doc.ok || !doc.entries.length || doc.entries.some((e) => e.locked)) bad('the new traders.map would not hold only whole trader lines.');
  } else if (/(^|\/)traderzones\/[^/]+\.json$/i.test(path) && !parseTraderZone(after).ok) bad('the new zone file would not read as a trader zone.');
}

/** T6: the only files a batch deletes: a trader zone file (never World.json) or traders.map. Anything else is refused before anything is written. */
export function checkRemovable(path: string): void {
  const name = basename(path).toLowerCase();
  const zone = /(^|\/)traderzones\/[^/]+\.json$/i.test(path) && name !== 'world.json';
  if (!zone && name !== 'traders.map') throw new BatchError('bad-path', `${path}: Studio deletes only trader zone files and traders.map.`);
}

/** Safety net on the result of the edits: format profile unchanged and the file still parses cleanly. */
export function checkResult(path: string, before: Uint8Array, after: Uint8Array): void {
  const bad = (m: string): never => { throw new BatchError('unsafe-result', `${path}: ${m}`); };
  const pb = profileBytes(before), pa = profileBytes(after);
  // T5: a file with no line break yet (one traders.map line) has no line-ending style to keep; the first one added sets it (never a mix)
  // T6: taking lines out can leave one line with no line break: the file then has no style to keep, which is not a change of style
  const eolKept = pa.eol === pb.eol || (pb.eol === 'none' && pa.eol !== 'mixed') || (pa.eol === 'none' && pb.eol !== 'mixed');
  if (!pa.encodingOk || pa.hasBom !== pb.hasBom || !eolKept || pa.finalNewline !== pb.finalNewline) bad('the edit would change the file\'s encoding, BOM, line endings or final newline.');
  const fmt = detectFormat(before);
  const parse = (b: Uint8Array) => (fmt === 'xml' ? tokenizeXml(b).ok : fmt === 'json' ? parseJson(b).ok : fmt === 'pipe-lines' ? tokenizeLines(b).ok : false);
  if (!parse(before)) bad('the file was not safe to edit to begin with.');
  if (!parse(after)) bad('the edited file would not parse cleanly.');
}

/**
 * FR1 (X-7): the temp file is created exclusively (flag wx). A file that already has that name is never overwritten and never deleted: it is not Studio's, so the write stops
 * and says so. Only a temp file this call created is removed when the write fails.
 */
export async function atomicWrite(full: string, data: Uint8Array): Promise<void> {
  const tmp = join(dirname(full), `.${basename(full)}.studio-tmp`);
  let created = false;
  try {
    await mkdir(dirname(full), { recursive: true }); // the folder may have been removed with its last file (a `git rm`); putting a file back must work then too
    // the file counts as this call's own only once the exclusive create has succeeded; any create error (EEXIST, or EPERM/EBUSY on Windows for a file that is delete-pending or held by another program) leaves the name alone
    let fh;
    try { fh = await open(tmp, 'wx'); }
    catch (e) {
      if ((e as { code?: string }).code === 'EEXIST') throw new BatchError('external-change', `A file or folder named ${basename(tmp)} is already next to ${basename(full)} and is not Studio's, so Studio did not write there and did not touch it. Move or delete it yourself, then try again.`);
      throw e;
    }
    created = true;
    try { await fh.writeFile(data); await fh.sync(); } finally { await fh.close(); } // on the disk before it takes the place of the old one: a power cut never leaves an empty file behind
    await rename(tmp, full);
  } catch (e) {
    if (created) await rm(tmp, { force: true }).catch(() => {}); // never let a failed clean-up hide the real error (F-170); only a temp file this call made
    throw e;
  }
}

/**
 * F-135: takes back this run's own commit, and only that one. When that cannot be done safely the batch stays committed (its files, its ledger record and its "before" tag
 * unchanged), the owner's index is brought in line with it, and the error says what state Git is in. No Git command is printed (FR6).
 */
async function undoOwnCommit(repoRoot: string, id: string, made: string, preHead: string, tags: { before: string; after: string }, cause: unknown): Promise<void> {
  // `made` is the commit this run made; it is Studio's to take back only while HEAD still sits right on top of where the run started
  const stillThere = async (why: string, commit = '', button = false): Promise<never> => {
    // FR7 (X-71): a failure never writes the owner's index. The commit stays and the note that its staging update is unfinished stays too: the next save or restore finishes it (healIndex)
    const plain = `Git still holds batch ${id}${commit} without its "after" tag because ${why} check the Git history before applying anything else. ` +
      `The changed files, the ledger record and the snapshot "${tags.before}" stay as they are.${button ? '' : ' Studio printed no Git command; if you need this finished, ask for help and keep the snapshot.'}`;
    throw Object.assign(new BatchError('git-failed', plain), { cause, plain }, button ? {} : { noFix: true });
  };
  const newest = await ownCommitIsNewest(repoRoot, made, preHead);
  if (newest === 'unknown') await stillThere('Git gave no answer, so Studio changed nothing more;', '', true);
  if (!newest) await stillThere('HEAD has moved since, so Studio changed nothing more;');
  // FR1 (X-4), FR6, FR7: only HEAD moves, in one ref update that names the commit it expects to take back (it needs no index, so an unreadable owner's index cannot stop it, and it does nothing if HEAD moved since)
  const undo = await git(repoRoot, ['update-ref', '-m', 'Studio: undo', 'HEAD', preHead, made], { allowFail: true });
  if (undo.code !== 0) {
    await stillThere('it could not be undone, so the files keep the new values; close other Git programs and', ` (commit ${made.slice(0, 7)})`);
  }
}

export async function applyBatch(o: ApplyBatchOptions): Promise<ApplyBatchResult> {
  const roots = checkRoots(o.managedRoots);
  if (!o.changes.length) throw new BatchError('empty-batch', 'No changes to apply.');
  const paths = o.changes.map((c) => checkManagedPath(c.path, roots));
  // block 4 W1: two names that differ only in capitals are one file on Windows
  if (new Set(paths.map((p) => p.toLowerCase())).size !== paths.length) throw new BatchError('bad-path', 'The same file appears twice in one batch (names that differ only in capital letters are one file on Windows).');
  await assertRepo(o.repoRoot);
  await healOrRefuse(o.repoRoot); // FR6, FR7: an update of the owner's staging area that Studio recorded as unfinished is finished first; when it cannot be, nothing new is saved on top of it
  await assertCaseMatches(o.repoRoot, paths, roots); // block 4 W1: before the staging and clean checks, so a capitals-only rename gets its own plain message
  await assertNotPassedOver(o.repoRoot, paths);
  await assertNothingStaged(o.repoRoot);
  await assertManagedClean(o.repoRoot, roots);
  await assertFullWorkingCopy(o.repoRoot, roots); // F-223

  // read, stale-check, apply in memory and check the result - nothing is written yet
  const planned: { c: ProposedFileChange; before: Uint8Array; after: Uint8Array }[] = [];
  for (const c of o.changes) {
    let before: Uint8Array;
    if (c.remove) {
      // T6: a file to delete. It is checked like an edit (it must be the very bytes the proposal saw); nothing is written in its place
      if (c.create || c.edits.length) throw new BatchError('bad-path', `${c.path} is marked to be deleted but also has changes. Make the proposal again.`);
      checkRemovable(c.path);
      const was = await readFile(join(o.repoRoot, c.path)).then((b) => new Uint8Array(b), () => null);
      if (!was || sha256Hex(was) !== c.baseSha256) throw new BatchError('stale-proposal', `${c.path} has changed or gone since this proposal was made. Make the proposal again.`);
      planned.push({ c, before: was, after: EMPTY });
      continue;
    }
    if (c.create) {
      // T5: a new file. Anything already at that path (a file, a folder, or something that cannot be looked at) is not Studio's: nothing is written
      if (await present(join(o.repoRoot, c.path))) throw new BatchError('stale-proposal', `${c.path} already exists, so Studio did not make it again. Make the proposal again.`);
      if (c.baseSha256 !== EMPTY_SHA256) throw new BatchError('stale-proposal', `${c.path} is marked as a new file but this proposal was made against an existing one. Make the proposal again.`);
      before = EMPTY;
    } else {
      before = new Uint8Array(await readFile(join(o.repoRoot, c.path)));
      if (sha256Hex(before) !== c.baseSha256) throw new BatchError('stale-proposal', `${c.path} has changed since this proposal was made. Make the proposal again.`);
    }
    const after = applyEdits(before, c.edits);
    const v = verifyEdits(before, after, c.edits);
    if (v) throw new BatchError('unsafe-result', `${c.path}: ${v}`);
    if (c.create) checkNewFile(c.path, after); else checkResult(c.path, before, after);
    planned.push({ c, before, after });
  }
  const createdPaths = planned.filter((p) => p.c.create).map((p) => p.c.path);
  const removedPaths = planned.filter((p) => p.c.remove).map((p) => p.c.path); // T6: not in the "after" snapshot
  /** What the working copy holds for a planned file once the run has written it: the new bytes, or nothing for a deleted file. */
  const runOid = (p: { c: ProposedFileChange; after: Uint8Array }) => (p.c.remove ? MISSING : gitBlobOid(p.after));
  const madeFolders: string[] = []; // T5: folders this run made for a new file, deepest first
  const foldersLeft: string[] = []; // Codex X-7: empty folders this run made whose removal was refused every time (named in the failure)

  const ledger = readLedgerRecords(o.repoRoot, () => {}); // F-198: the next id needs the names of the record files only, not the Git ancestry; a damaged record is History's to report and stops no save
  const id = nextId(ledger, 'B', (await gitText(o.repoRoot, ['tag', '--list', 'studio/B-*'])).split('\n'));
  const tags = { before: `studio/${id}-before`, after: `studio/${id}-after` };

  const preHead = (await gitText(o.repoRoot, ['rev-parse', 'HEAD'])).trim();
  // the record is complete before anything is touched: the note of this run names it, so a run that is stopped can be told from anybody else's work
  const at = o.now?.() ?? new Date();
  const record: BatchRecord = {
    batch: id, createdAt: at.toISOString(), summary: o.summary,
    files: planned.map((p) => ({ path: p.c.path, ...(p.c.create ? { created: true as const } : {}), ...(p.c.remove ? { deleted: true as const } : {}), sha256Before: sha256Hex(p.before), sha256After: sha256Hex(p.after) })),
    entries: planned.flatMap((p) => p.c.entries.map((e) => ({ batch: id, path: p.c.path, ...e }))),
    ...(planned.some((p) => p.c.economy?.length) ? { economy: planned.flatMap((p) => p.c.economy ?? []) } : {}),
    ...(planned.some((p) => p.c.sorting?.length) ? { sorting: planned.flatMap((p) => p.c.sorting ?? []) } : {}),
    tags,
  };
  const recordText = canonicalJson(record); // the exact bytes writeLedgerFile writes
  const note = o.keepNote && (await startNote(o.repoRoot, { id, kind: 'batch', preHead, tags, ledgerText: recordText, at,
    files: planned.map((p) => ({ path: p.c.path, snapshotOid: p.c.create ? null : gitBlobOid(p.before), runOid: p.c.remove ? null : gitBlobOid(p.after), ...(p.c.remove ? {} : { edits: storedEdits(p.c.edits) }) })) }));
  if (note) o.keepNote!(note);
  let committed = false;
  let made = ''; // the commit this run made
  const written: typeof planned = [];
  let ledgerRel: string | null = null;
  let ledgerText = ''; // the exact bytes of the record that was written (R1: recorded so the fix can recognise it)
  let tagged = false;
  let tagging = false; // the "after" tag step itself is running (only then is the tag tried once more)
  let afterMade = false; // FR7 (X-73): the "after" tag exists because THIS run made it; a tag of that name that something else made is never Studio's to delete
  const kept = new Set<string>(); // FR1: files something else changed while the run was going; they are the owner's and are left exactly as they are
  let pi: PrivateIndex | null = null; // FR6: Studio's own staging area; the owner's index is never written until the save is verified
  try {
    await git(o.repoRoot, ['tag', tags.before, 'HEAD']);
    tagged = true;
    for (const p of planned) {
      const full = join(o.repoRoot, p.c.path);
      // FR1 (X-1): the file is read again right before it is replaced. The stale check above ran before the first write; a later file can change after it. A file that is not the
      // bytes that were read is the owner's: it is not replaced, the batch stops, and the files already written are put back (below)
      if (p.c.create) {
        // T5: a new file must still be absent right before it is written; something that appeared meanwhile is the owner's and is left alone
        if (await present(full)) {
          kept.add(p.c.path);
          throw new BatchError('external-change', `${p.c.path} appeared while the batch was being saved (Studio did not make it), so Studio did not write over it and left it exactly as it is (your version). Studio puts back any file it had already written. Look at the file, then make the proposal again.`);
        }
        const folders = await missingFolders(o.repoRoot, p.c.path);
        madeFolders.push(...folders);
      } else {
        const now = await readFile(full).then((b) => new Uint8Array(b), () => null);
        if (!now || !same(now, p.before)) {
          kept.add(p.c.path);
          throw new BatchError('external-change', `${p.c.path} was changed by something else while the batch was being saved, so Studio did not replace it and left it exactly as it is (your version). Studio puts back any file it had already written. Look at the file, then make the proposal again.`);
        }
      }
      if (p.c.remove) {
        // T6: the file goes (never a folder, never recursive). A delete that fails has not touched it; one that succeeded is put back from the bytes read above if the run stops
        await rm(full, { maxRetries: 5, retryDelay: 50 });
        written.push(p);
        o.testHooks?.afterWrite?.(p.c.path);
        if (await present(full)) throw new BatchError('read-back-failed', `${p.c.path} was still there after Studio deleted it.`);
        continue;
      }
      if (same(p.after, p.before)) continue; // only a note to record: the file is not touched
      await atomicWrite(full, p.after); // a write that fails here has not touched the file (the rename never happened), so only finished writes are put back
      written.push(p);
      o.testHooks?.afterWrite?.(p.c.path);
      const back = new Uint8Array(await readFile(full));
      if (!same(back, p.after)) throw new BatchError('read-back-failed', `${p.c.path} did not read back as written.`);
    }
    ledgerText = recordText;
    ledgerRel = writeLedgerFile(o.repoRoot, id, record);
    pi = await PrivateIndex.create(o.repoRoot, preHead);
    for (const part of chunks([...paths, ledgerRel], 50)) await pi.git(['add', '-A', '-f', '--', ...lit(part)]); // -f: a file that Git holds already counts, whatever its folder is called (F-572). // block 4 W1: Windows' command-line limit
    await assertStagedIsBatch(pi, preHead, paths, ledgerRel); // F-222
    await o.testHooks?.beforeCommit?.({ indexFile: pi.file });
    // FR6: the commit is made from Studio's private index and HEAD moves in one compare-and-swap from the starting commit; the owner's own index is not touched
    made = await commitFromPrivate(pi, preHead, `Studio ${id}: ${cutText(o.summary, COMMIT_SUMMARY_MAX)}`, (oid) => { if (note) o.keepNote!(withCommit(note, oid)); });
    committed = true;
    // F-230, F-231: before the "after" tag exists the commit must hold exactly what was written; otherwise the clean-up below takes it back
    await assertCommitIsBatch(o.repoRoot, preHead, made, new Map([...planned.map((p) => [p.c.path, p.c.remove ? null : gitBlobOid(p.after)] as const), [ledgerRel, gitBlobOid(Buffer.from(ledgerText))] as const]));
    tagging = true;
    await git(o.repoRoot, ['tag', tags.after, made]);
    afterMade = true;
  } catch (e) {
    await pi?.dispose();
    // F-135: with the commit made, try the "after" tag once more before any file is touched
    let tagMadeNow = false;
    if (committed && tagging) {
      o.testHooks?.beforeTagRetry?.();
      tagMadeNow = made !== '' && (await git(o.repoRoot, ['tag', tags.after, made], { allowFail: true })).code === 0;
      if (tagMadeNow) afterMade = true;
    }
    if (!tagMadeNow) {
      // C1b (F-203, F-205, F-206): one clear sequence; nothing is assumed, what is left is read back
      if (!tagged) throw nothingChanged(e); // the "before" tag was never made, so no file was changed and there is no snapshot to name
      try {
        if (committed) await undoOwnCommit(o.repoRoot, id, made, preHead, tags, e); // F-135: throws when the commit cannot be taken back; the batch then stays committed
        if (committed) await clearPending(o.repoRoot, made); // FR7: the commit was taken back, so its staging update is no longer due
        // F-217: no ref is moved and no file touched when another Git operation moved HEAD since the run started
        const still = committed || (await headIsWhereRunLeftIt(o.repoRoot, '', preHead));
        if (still === true) {
          // FR1 (X-2): a file is put back only while it still holds the bytes this run wrote. Anything else there is someone else's work: it stays, and is reported (F-170: a failed restore is still read back below)
          for (const p of written) {
            const now = await workingOid(o.repoRoot, p.c.path);
            if (p.c.remove) {
              // T6: a deleted file comes back from the bytes the run read, only while nothing else has appeared at its path
              if (now === MISSING) { try { await atomicWrite(join(o.repoRoot, p.c.path), p.before); } catch { /* read back below */ } }
              else if (now !== gitBlobOid(p.before)) kept.add(p.c.path);
              continue;
            }
            if (p.c.create) {
              // T5: a new file goes only while it still holds the bytes this run wrote; anything else there is someone else's and stays
              if (now === gitBlobOid(p.after)) await rm(join(o.repoRoot, p.c.path), { force: true, maxRetries: 5, retryDelay: 50 }).catch(() => { /* read back below */ });
              else if (now !== MISSING) kept.add(p.c.path);
              continue;
            }
            if (now === gitBlobOid(p.after)) { try { await atomicWrite(join(o.repoRoot, p.c.path), p.before); } catch { /* read back below */ } }
            else if (now !== gitBlobOid(p.before)) kept.add(p.c.path);
          }
          // a folder just emptied can stay held for a moment on Windows (antivirus, the search indexer): a few tries. Never recursive: a folder with anything in it stays
          let refused = false;
          for (const d of madeFolders) {
            for (let i = 0; i < 4; i++) {
              try { await rmdir(d); break; } catch (e) {
                const c = (e as NodeJS.ErrnoException).code;
                if (c === 'ENOENT' || c === 'ENOTEMPTY' || c === 'EEXIST') break; // gone, or something is in it (not Studio's to remove)
                if (i === 3) { refused = true; break; }
                await new Promise((r) => setTimeout(r, 100 * 2 ** i));
              }
            }
          }
          // Codex X-7: when a removal was refused every time, the folders this run made that are still there are named in the message, never left silently
          if (refused) for (const d of madeFolders) if (await present(d)) foldersLeft.push(relative(o.repoRoot, d).replaceAll('\\', '/'));
          if (ledgerRel) await rm(join(o.repoRoot, ledgerRel), { force: true }).catch(() => {}); // History reads this file: it goes whatever Git says
        }
        // reads back what is left: throws "restore-failed" naming what is left (no command is printed), or returns the untracked files it found (F-221) when everything is back and the tags are gone
        const scope = { repoRoot: o.repoRoot, kind: 'batch' as const, id, tags, created: { before: tagged, after: afterMade }, paths, kept: [...kept], introduced: createdPaths, scanRoots: roots, ledgerRel, preHead, made };
        let untrackedLeft: string[];
        try { untrackedLeft = await finishCleanup(scope, e, still === 'unknown' ? still : !still); } catch (left) { throw withEmptyFolders(left, foldersLeft); } // throws "restore-failed" unless everything is verified back
        throw withEmptyFolders(withKept(withUntracked(kept.size ? e : withRetryAdvice(e), untrackedLeft), [...kept]), foldersLeft); // X-47: "nothing was changed" only when no file was deliberately left as somebody else's version
      } catch (failure) {
        // R1: what this run touched, recorded so "Fix this for me" can undo exactly that (and nothing else)
        throw await withRecovery(failure, o.repoRoot, async () => ({ id, kind: 'batch' as const, preHead, made, tags, ledgerRel: ledgerPathOf(id), ledgerOid: ledgerText ? gitBlobOid(Buffer.from(ledgerText)) : null,
          files: planned.map((p) => ({ path: p.c.path, snapshotOid: p.c.create ? null : gitBlobOid(p.before), runOid: p.c.remove ? null : gitBlobOid(p.after) })) }));
      }
    }
  }
  o.complete?.();
  await pi?.dispose();
  const commit = made;
  // T5: a file the batch created is not in the "before" snapshot: it is checked to be absent there, never expected
  // T6: a file the batch deleted is not in the "after" snapshot: it is checked to be absent there
  const expected = (ref: string) => Object.fromEntries(planned.filter((p) => (ref === tags.after ? !p.c.remove : !p.c.create)).map((p) => [p.c.path, sha256Hex(ref === tags.after ? p.after : p.before)]));
  // FR6: the commit holds the bytes Studio staged in its own index. A file another program changed on disk after that is the owner's: it is not overwritten and the commit is not undone, but the batch is NOT reported as verified
  const drifted: string[] = [];
  for (const p of planned) if ((await workingOid(o.repoRoot, p.c.path)) !== runOid(p)) drifted.push(p.c.path);
  if (ledgerRel && (await workingOid(o.repoRoot, ledgerRel)) !== gitBlobOid(Buffer.from(ledgerText))) drifted.push(ledgerRel);
  if (drifted.length) { // FR7 (X-71): the owner's index is not written on this failure; the note that the staging update is unfinished stays, and the next save or restore finishes it
    throw new BatchError('external-change', `Batch ${id} was committed to Git (snapshots "${tags.before}" and "${tags.after}" are kept), but ${shown(drifted)} on disk ${drifted.length === 1 ? 'is' : 'are'} not what Studio saved: something else changed ${drifted.length === 1 ? 'it' : 'them'} while the batch was being saved. Studio did not touch ${drifted.length === 1 ? 'it' : 'them'} and did not undo the commit, so the batch is NOT reported as verified. Look at ${drifted.length === 1 ? 'the file' : 'the files'} before you apply anything else.`);
  }
  // FR6, FR7: the commit is made, tagged and the files are as saved: the owner's own index is brought up to date now (path by path, only where it still equals the starting commit's), before the slow read-back,
  // so that a plain `git commit` by the owner cannot pick up the old index. When that cannot be finished the note stays (X-78): the owner is told, and the next save or restore finishes it
  const staged = await finishStaging(o.repoRoot, preHead, made, [...paths, ledgerRel!]);
  const [b, a] = await checking(`Batch ${id} is saved, with its snapshots "${tags.before}" and "${tags.after}"`, 'Do not make the change again. Open History and choose it: Studio checks its backup once more there.', async () => [
    await verifySnapshotRestores({ repoRoot: o.repoRoot, ref: tags.before, managedRoots: roots, expected: expected(tags.before), absent: createdPaths }),
    await verifySnapshotRestores({ repoRoot: o.repoRoot, ref: tags.after, managedRoots: roots, expected: expected(tags.after), absent: removedPaths })] as const);
  if (!a.ok || !b.ok) throw new BatchError('snapshot-verify-failed', `The Git snapshots for ${id} did not restore byte-for-byte: ${[...a.mismatches, ...b.mismatches].join(', ')}`);
  return { batch: id, commit, tags, snapshotsVerified: true, ...(staged ? {} : { stagingNote: STAGING_PENDING_NOTE }) };
}
