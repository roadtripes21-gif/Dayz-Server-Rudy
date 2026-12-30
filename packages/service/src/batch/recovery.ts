// C1b (F-203, F-205, F-206): one clear clean-up sequence for a failed apply and a failed rollback.
// Every step's result is inspected afterwards (what is really left is read back from Git and the disk, never assumed), the "before" tag is
// deleted only once the rest is verified to be back as it was, and when anything is left the error says exactly what (FR6: in plain words, no Git command).
import { HELPER } from '@studio/core';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { NO_ANSWER, git } from './git';
import { BatchError } from './errors';
import { chunks, lit } from './fixstate';
import { PrivateIndex } from './commit';

export interface CleanupScope {
  repoRoot: string;
  kind: 'batch' | 'rollback';
  id: string;
  tags: { before: string; after: string };
  /** FR7 (X-73): which of the two tags THIS run made. A tag of the same name that something else made is not Studio's: it is never counted as left and never deleted. Default: both made by the run. */
  created?: { before: boolean; after: boolean };
  /** FR1 (X-3): the exact files this run may have changed: the planned files for an apply, the files the rollback was going to change for a rollback. Never a whole managed folder. */
  paths: string[];
  /** FR1 (X-1, X-2, X-3): files found changed by something else while the run was going. They are the owner's: left exactly as they are, never counted as "not put back", never named in a command. */
  kept?: string[];
  /** FR3 (X-22): files the run's starting commit does not have (a rollback to a point that has them brings them back). Their absence on disk is checked, not assumed. */
  introduced?: string[];
  /** F-226: the folders scanned for untracked files (the managed roots). Only `paths` are ever restored. */
  scanRoots?: string[];
  ledgerRel: string | null;
  /** HEAD when the run started: where everything must be back to. */
  preHead: string;
  /** The commit this run made (empty when none). */
  made: string;
}

/** What is still different from "as it was before the run", read back after the clean-up. */
export interface Left {
  files: string[];
  ledgerFile: boolean;
  /** The newest commit when it is not the one the run started from. */
  commit: string | null;
  tags: string[];
  /** FR8 (X-85): where each of those tags pointed when it was read back; the deletion names this, so a tag that moved meanwhile is never deleted */
  tagOids: Record<string, string>;
  /** F-221: files under the managed folders that Git does not track. Never Studio's to delete, so they do not count as "not put back", but they are named. */
  untracked: string[];
  /** FR5 (X-45): a file the run brought in that Git ignores: Studio does not delete what it cannot show is its own. */
  unproven: string[];
  /** Something could not be read back, so nothing may be assumed. */
  unknown: boolean;
}

const names = (out: Buffer): string[] => out.toString('utf8').split('\0').filter(Boolean);

export async function inspectLeft(s: CleanupScope): Promise<Left> {
  let unknown = false;
  const ok = async (args: string[]) => { const r = await git(s.repoRoot, args, { allowFail: true }); if (r.code !== 0) unknown = true; return r; };
  // FR6 (X-56): "what Git tracks" and "what differs" are asked through a private index of the starting commit, never the owner's own index: a removed, emptied or reshuffled owner's index can neither hide a leftover nor invent one
  let pi: PrivateIndex | null = null;
  try { pi = await PrivateIndex.create(s.repoRoot, s.preHead); } catch { unknown = true; }
  const okp = async (args: string[]) => { if (!pi) return { code: 1, stdout: Buffer.alloc(0), stderr: '' }; const r = await pi.git(args, { allowFail: true }); if (r.code !== 0) unknown = true; return r; };
  const head = (await ok(['rev-parse', 'HEAD'])).stdout.toString('utf8').trim();
  // FR6: Studio never wrote the owner's index, so the index is not Studio's to read back or clear: only working files, HEAD, the record file and the tags count
  const keptSet = new Set(s.kept ?? []);
  const introduced = (s.introduced ?? []).filter((p) => !keptSet.has(p));
  const changed: string[] = [];
  // an empty path list must never become "the whole repository"; a long list is asked in parts (the command line of Windows is short)
  for (const part of chunks(s.paths.filter((p) => !keptSet.has(p)))) changed.push(...names((await okp(['diff', '--name-only', '--no-renames', '-z', s.preHead, '--', ...lit(part)])).stdout));
  // FR3 (X-22): a file the run brought in that is still on disk is the run's to take away: it is "left", not somebody else's untracked file
  const introducedLeft = introduced.filter((p) => existsSync(join(s.repoRoot, p)));
  const untracked = names((await okp(['ls-files', '--others', '--exclude-standard', '-z', '--', ...(s.scanRoots ?? s.paths)])).stdout).filter((p) => !introducedLeft.includes(p));
  for (const p of introducedLeft) if (!changed.includes(p)) changed.push(p);
  // FR5 (X-45), FR6 (X-57): a file Git ignores is not removed by `git clean`, so it is never called Studio's; the owner's own ignore settings may differ from Studio's, so both are asked
  const ignored: string[] = [];
  for (const p of introducedLeft) if ((await git(s.repoRoot, ['check-ignore', '-q', '--no-index', '--', p], { allowFail: true })).code === 0) ignored.push(p);
  await pi?.dispose();
  // FR7 (X-73): only a tag this run made, still pointing where the run put it, counts as Studio's
  const made = { before: s.created?.before ?? true, after: s.created?.after ?? true };
  const tags: string[] = []; const tagOids: Record<string, string> = {};
  for (const t of (await ok(['tag', '--list', `studio/${s.id}-*`])).stdout.toString('utf8').split('\n').map((x) => x.trim()).filter(Boolean)) {
    const isBefore = t === s.tags.before; const isAfter = t === s.tags.after;
    if (!(isBefore ? made.before : isAfter ? made.after : false)) continue;
    // FR8 (X-85): the ref is read ONCE; the commit is worked out from that object (which cannot change), and the deletion names it
    const oid = (await git(s.repoRoot, ['rev-parse', '-q', '--verify', `refs/tags/${t}`], { allowFail: true })).stdout.toString('utf8').trim();
    const at = oid ? (await git(s.repoRoot, ['rev-parse', '-q', '--verify', `${oid}^{commit}`], { allowFail: true })).stdout.toString('utf8').trim() : '';
    if (oid && at === (isBefore ? s.preHead : s.made)) { tags.push(t); tagOids[t] = oid; }
  }
  return {
    files: changed, unknown, tags, tagOids, untracked, unproven: [...new Set(ignored)],
    ledgerFile: s.ledgerRel !== null && existsSync(join(s.repoRoot, s.ledgerRel)),
    commit: head && head !== s.preHead ? head : null,
  };
}

const isClean = (l: Left) => !l.unknown && !l.files.length && !l.ledgerFile && !l.commit && !l.unproven.length;

/** Git's answer, asked a few times: a program that checks every new program (antivirus) can keep Git from starting for a moment. `null`: Git gives no answer. */
async function answer(repoRoot: string, args: string[]): Promise<string | null> {
  for (let i = 0; ; i++) {
    const r = await git(repoRoot, args, { allowFail: true });
    if (r.code === 0) return r.stdout.toString('utf8').trim();
    if (i >= 3) return null;
    await new Promise((done) => setTimeout(done, 100 * 2 ** i));
  }
}
/** What Studio knows about HEAD. `unknown`: Git gives no answer; Studio then touches nothing more, and does not say that something moved either (F-325). */
export type Knows = boolean | 'unknown';

/**
 * F-217: is HEAD still where this run left it? Before the run's commit exists that is the commit it started from; after, the run's own commit sitting right on top of it.
 * Only then may clean-up move a ref. When another Git operation moved HEAD, Studio changes nothing more.
 */
export async function headIsWhereRunLeftIt(repoRoot: string, made: string, preHead: string): Promise<Knows> {
  if (made) return ownCommitIsNewest(repoRoot, made, preHead);
  const head = await answer(repoRoot, ['rev-parse', 'HEAD']);
  return head === null ? 'unknown' : head === preHead;
}

/** Is HEAD the commit this run made, sitting right on top of where the run started? Only then may Studio take it back. */
export async function ownCommitIsNewest(repoRoot: string, made: string, preHead: string): Promise<Knows> {
  if (!made) return false;
  const now = await answer(repoRoot, ['rev-list', '--parents', '-n', '1', 'HEAD']);
  return now === null ? 'unknown' : now === `${made} ${preHead}`;
}

/** F-206: the "before" tag could not be made, so nothing had been changed: say so, and claim no snapshot. */
export function nothingChanged(e: unknown): BatchError {
  const cause = e instanceof Error ? e.message : String(e);
  return Object.assign(new BatchError(e instanceof BatchError ? e.code : 'git-failed', `${cause} No files were changed, so nothing needed to be put back.`), { cause: e, untouched: true });
}

/** F-328: a check of a run that is complete could not be made: the run stays as it is, and is not called verified. The reason is said, because it can be a damaged snapshot. */
export async function checking<T>(what: string, then: string, check: () => Promise<T>): Promise<T> {
  try { return await check(); } catch (e) {
    if (e instanceof BatchError && e.code !== 'git-failed') throw e;
    throw Object.assign(new BatchError('snapshot-verify-failed', `${what}, but Studio could not check it just now, so it is NOT reported as verified. ${then} The reason: ${(e instanceof Error ? (e.message === NO_ANSWER ? 'Git gave no answer' : e.message) : String(e)).trim().replace(/\.$/, '')}.`), { cause: e });
  }
}

/** F-221: files Studio did not make and will not delete. */
export const untrackedPart = (list: string[]) => `these files in the managed folders are not tracked by Git and are not Studio's, so Studio did not touch them: ${list.slice(0, 5).join(', ')}${list.length > 5 ? `, and ${list.length - 5} more` : ''}. The next change is refused while they are there. Ask ${HELPER}, before you move or delete them`;

/** F-221: the failure that is rethrown after a clean clean-up also names any untracked files left in the managed folders. */
export function withUntracked(e: unknown, untracked: string[]): unknown {
  if (!untracked.length) return e;
  const note = ` After the clean-up, ${untrackedPart(untracked)}.`;
  if (e instanceof BatchError) return Object.assign(new BatchError(e.code, e.message + note), { cause: e.cause ?? e });
  return Object.assign(new Error((e instanceof Error ? e.message : String(e)) + note), { cause: e });
}

/** Codex X-7 (block 3): empty folders this run made for a new file and could not remove (held by another program, say) are named, never left silently. */
export function withEmptyFolders(e: unknown, folders: string[]): unknown {
  if (!folders.length) return e;
  const note = ` Studio also made ${folders.length === 1 ? 'the folder' : 'these folders'} ${folders.join(', ')} for the new file and could not remove ${folders.length === 1 ? 'it' : 'them'} afterwards (another program may have held ${folders.length === 1 ? 'it' : 'them'}). Studio left nothing of its own in ${folders.length === 1 ? 'it' : 'them'}: ${folders.length === 1 ? 'it' : 'they'} can be deleted when empty.`;
  if (e instanceof BatchError) return Object.assign(new BatchError(e.code, e.message + note), { cause: e.cause ?? e, ...pickFlags(e) }, e.plain ? { plain: e.plain + note } : {});
  return Object.assign(new Error((e instanceof Error ? e.message : String(e)) + note), { cause: e });
}
const pickFlags = (e: object) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== 'message' && k !== 'cause' && k !== 'stack'));

/** FR4 (X-33): the one sentence that may say "nothing was changed" is added here, by the code that has just verified the put-back, to a failure that is only about an occupied ledger temp name. */
export function withRetryAdvice(e: unknown): unknown {
  if (!(e instanceof BatchError) || !(e as { ledgerTmp?: boolean }).ledgerTmp) return e;
  return Object.assign(new BatchError(e.code, `${e.message} Everything Studio had written was put back, so no file was changed. Once you have moved or deleted that file, try the change again.`), { cause: e.cause ?? e });
}

/** FR1: the failure that is rethrown after a clean clean-up also names the files that something else changed and Studio left alone. */
export function withKept(e: unknown, kept: string[]): unknown {
  const text = e instanceof Error ? e.message : String(e);
  const list = kept.filter((p) => !text.includes(p));
  if (!kept.length) return e;
  const note = list.length ? ` ${list.length === 1 ? 'This file was' : 'These files were'} changed by something else while Studio was working, so Studio left ${list.length === 1 ? 'it' : 'them'} exactly as ${list.length === 1 ? 'it is' : 'they are'} now (your version, not Studio's): ${list.join(', ')}. Look at ${list.length === 1 ? 'it' : 'them'} before you apply anything else.` : '';
  return Object.assign(new BatchError(e instanceof BatchError ? e.code : 'external-change', text + note), { cause: e instanceof BatchError ? e.cause ?? e : e });
}

const short = (list: string[], max = 5) => `${list.slice(0, max).join(', ')}${list.length > max ? `, and ${list.length - max} more` : ''}`;
const quoted = (list: string[]) => list.map((p) => `"${p}"`).join(' ');

/**
 * Called after the clean-up steps have been tried. Reads back what is left. If everything is back, deletes the snapshot tags (reading the result of
 * each deletion) and returns. If anything is left, throws a "restore-failed" error that names exactly what is left and prints no Git command.
 * `gone`: has HEAD moved from where the run left it? When it has, or Git cannot say, Studio changed nothing more.
 */
export async function finishCleanup(s: CleanupScope, cause: unknown, gone: Knows): Promise<string[]> {
  const moved = gone !== false;
  let left = await inspectLeft(s);
  if (!moved && isClean(left) && left.tags.length) {
    // the files, the index, the ledger record and the commit are verified back: only now is the recovery point let go
    for (const t of [s.tags.after, s.tags.before]) if (left.tags.includes(t) && left.tagOids[t]) await git(s.repoRoot, ['update-ref', '-d', `refs/tags/${t}`, left.tagOids[t]!], { allowFail: true }); // FR8 (X-85): names the object it read, so a tag that moved meanwhile stays
    left = await inspectLeft(s);
  }
  if (!moved && isClean(left) && !left.tags.length) return left.untracked; // the caller adds the untracked files to its message (F-221)

  const what = s.kind === 'batch' ? `Batch ${s.id}` : `The rollback ${s.id}`;
  const values = s.kind === 'batch' ? 'new' : 'rolled-back';
  const parts: string[] = [];
  if (left.unknown) parts.push('Studio could not read back everything, so treat each of these as possible');
  if (left.files.length) parts.push(moved ? `these files still differ from how they were before the ${s.kind === 'batch' ? 'batch' : 'rollback'}: ${short(left.files)}` : `these files could not be put back as they were and may still hold the ${values} values: ${short(left.files)}`);
  if (left.commit) parts.push(gone === true || (gone === 'unknown' && left.commit !== s.made) ? `Git history has moved: HEAD is now ${left.commit.slice(0, 7)}, not where this ${s.kind === 'batch' ? 'batch' : 'rollback'} left it` : `Git still holds the commit ${left.commit.slice(0, 7)} made by ${s.kind === 'batch' ? 'this batch' : 'this rollback'}`);
  if (left.ledgerFile && s.ledgerRel) parts.push(`the record file ${s.ledgerRel} is still on disk`);
  if (left.tags.length) parts.push(`the snapshot tag${left.tags.length === 1 ? '' : 's'} ${left.tags.join(', ')} could not be deleted`);
  if (left.untracked.length) parts.push(untrackedPart(left.untracked));
  const kept = s.kept ?? [];
  if (left.unproven.length) parts.push(`Studio cannot prove that ${short(left.unproven)} ${left.unproven.length === 1 ? 'belongs' : 'belong'} to it (${left.unproven.length === 1 ? 'it is' : 'they are'} ignored by Git, so Studio cannot show ${left.unproven.length === 1 ? 'it was' : 'they were'} brought in by this run), so it did not touch ${left.unproven.length === 1 ? 'it' : 'them'}`);
  if (kept.length) parts.push(`${kept.length === 1 ? 'this file was' : 'these files were'} changed by something else while ${s.kind === 'batch' ? 'the batch' : 'the rollback'} ran, so Studio left ${kept.length === 1 ? 'it' : 'them'} exactly as ${kept.length === 1 ? 'it is' : 'they are'} now: ${short(kept)}`);
  const causeText = cause instanceof Error ? cause.message : String(cause);
  let text = `${what} failed (${causeText}) and Studio could not put everything back as it was. What is left: ${parts.join('; ')}.`;
  const hasBefore = left.tags.includes(s.tags.before);
  if (hasBefore && (left.files.length || left.commit || left.unknown || left.unproven.length)) text += ` Studio kept the snapshot "${s.tags.before}", so nothing is lost.`;

  if (gone === 'unknown') { const said = `${text} Git gave no answer, so Studio changed nothing more.`; return fail(said, said, false); }
  if (moved) {
    return fail(`${text} Git history has moved since, so Studio changed nothing more. Check the Git history before applying anything else.`, undefined, true);
  }
  // FR6: no Git command is ever printed (the owner does not work in a terminal, and any command can reach work that is not Studio's). Plain facts, what Studio kept, and what to do next.
  const tmp = s.kind === 'batch' && left.files.length ? ' Also look for a leftover file named like ".<file name>.studio-tmp" next to those files.' : '';
  text += ` Studio changed nothing more and printed no Git command.${left.unproven.length ? ' Studio does not delete files it cannot show are its own.' : ''} If a program may be holding the files (an editor, antivirus, backup or sync tool), close it.${tmp} Do not delete the snapshot.`;
  return fail(text, text, false);

  function fail(message: string, plain?: string, noFix?: boolean): never {
    throw Object.assign(new BatchError('restore-failed', message), { cause }, { plain: plain ?? message }, noFix ? { noFix: true } : {});
  }
}
