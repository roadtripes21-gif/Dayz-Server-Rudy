// R1: reading the state of recorded files (working copy and index), shared by the failure record and the fix. Read-only.
import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { git } from './git';
import { gitBlobOid } from './verify';
import { BatchError } from './errors';

export const MISSING = 'missing';
export const OTHER = 'other';
/**
 * At most n items per command, and (Codex X-10, block 4) at most about 7,000 characters of them, so that even long paths stay well under Windows' command-line
 * limit of 32,767 characters with Git's own arguments added.
 */
export const chunks = <T>(list: T[], n = 100, budget = 7000): T[][] => {
  const out: T[][] = []; let cur: T[] = []; let size = 0;
  for (const x of list) {
    const len = String(x).length + 16; // the item, its ":(literal)" prefix and quoting
    if (cur.length && (cur.length >= n || size + len > budget)) { out.push(cur); cur = []; size = 0; }
    cur.push(x); size += len;
  }
  if (cur.length) out.push(cur);
  return out;
};
export const lit = (list: string[]) => list.map((x) => `:(literal)${x}`);
export const names = (out: Buffer): string[] => out.toString('utf8').split('\0').filter(Boolean);
export const want = (oid: string | null) => oid ?? MISSING;

/** The working-copy state of one path: its blob id, MISSING, or OTHER (a folder, a link, unreadable). Never follows a link. */
export async function workingOid(repoRoot: string, rel: string): Promise<string> {
  try {
    const st = await lstat(join(repoRoot, rel));
    if (!st.isFile()) return OTHER;
    return gitBlobOid(new Uint8Array(await readFile(join(repoRoot, rel))));
  } catch (e) { return (e as { code?: string }).code === 'ENOENT' ? MISSING : OTHER; }
}
/**
 * FR1 (X-9): what one regular file is, to tell the very file the owner was shown from a new file that only holds the same bytes: its blob id, file number, size and change time.
 * MISSING or OTHER as for workingOid. Two reads give the same answer only while nobody has replaced or touched the file in between.
 */
export async function fileIdentity(repoRoot: string, rel: string): Promise<string> {
  try {
    const st = await lstat(join(repoRoot, rel));
    if (!st.isFile()) return OTHER;
    const oid = gitBlobOid(new Uint8Array(await readFile(join(repoRoot, rel))));
    return `${oid}|${st.ino}|${st.size}|${st.mtimeMs}`;
  } catch (e) { return (e as { code?: string }).code === 'ENOENT' ? MISSING : OTHER; }
}
/** The blob id part of a fileIdentity answer (MISSING and OTHER stay as they are). */
export const oidOfIdentity = (id: string): string => id.split('|')[0]!;
export interface IndexEntry { oid: string; mode: string }
/** Stage-0 index entries for paths; a path with no entry is absent; a conflicted entry is OTHER. */
export async function indexEntries(repoRoot: string, paths: string[]): Promise<Map<string, IndexEntry>> {
  const m = new Map<string, IndexEntry>();
  for (const part of chunks(paths)) {
    for (const rec of (await git(repoRoot, ['ls-files', '-s', '-z', '--', ...lit(part)])).stdout.toString('utf8').split('\0').filter(Boolean)) {
      const tab = rec.indexOf('\t'); const [mode, oid, stage] = rec.slice(0, tab).split(' ');
      m.set(rec.slice(tab + 1), { oid: stage === '0' ? oid! : OTHER, mode: mode! });
    }
  }
  return m;
}
export async function indexOids(repoRoot: string, paths: string[]): Promise<Map<string, string>> {
  return new Map([...(await indexEntries(repoRoot, paths))].map(([p, e]) => [p, e.oid]));
}
/** The file modes the snapshot commit has for these paths (a path it does not have is not in the map). */
export async function snapshotModes(repoRoot: string, commit: string, paths: string[]): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  for (const part of chunks(paths)) {
    for (const rec of (await git(repoRoot, ['ls-tree', '-z', commit, '--', ...lit(part)])).stdout.toString('utf8').split('\0').filter(Boolean)) {
      const tab = rec.indexOf('\t'); m.set(rec.slice(tab + 1), rec.slice(0, tab).split(' ')[0]!);
    }
  }
  return m;
}
/** Paths whose index holds entries BELOW them (the path was a file and something staged turned it into a folder, or the reverse). */
export async function stagedBelow(repoRoot: string, paths: string[]): Promise<Set<string>> {
  const hit = new Set<string>();
  for (const part of chunks(paths)) {
    const out = names((await git(repoRoot, ['ls-files', '-z', '--', ...part.map((p) => `:(literal)${p}/`)])).stdout);
    for (const o of out) for (const p of part) if (o.startsWith(`${p}/`)) hit.add(p);
  }
  return hit;
}
/** The target of a tag, or null when there is no such tag (Git says 1). A Git that gives no answer throws: it is never taken for a tag that is gone (F-332). */
export async function tagTarget(repoRoot: string, tag: string): Promise<string | null> {
  const r = await git(repoRoot, ['rev-parse', '--verify', '--quiet', `refs/tags/${tag}`], { allowFail: true });
  if (r.code > 1) throw new BatchError('git-failed', `Git could not say which commit "${tag}" is (exit ${r.code}). ${r.stderr.trim()}`.trim());
  return r.code === 0 ? r.stdout.toString('utf8').trim() : null;
}
/** The branch HEAD is on (full ref name), or '' when HEAD is detached (Git says 1). A Git that gives no answer throws: it is never taken for another branch. */
export async function currentBranch(repoRoot: string): Promise<string> {
  const r = await git(repoRoot, ['symbolic-ref', '--quiet', 'HEAD'], { allowFail: true });
  if (r.code > 1) throw new BatchError('git-failed', `Git could not say which branch it is on (exit ${r.code}). ${r.stderr.trim()}`.trim());
  return r.code === 0 ? r.stdout.toString('utf8').trim() : '';
}
