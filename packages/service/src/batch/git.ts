// Thin wrapper over the git command line. Every call forces core.autocrlf=false (GR-099: bytes are never converted),
// a fixed Studio identity, and no hooks or signing, whatever the owner's own Git settings say.
import { execFile, execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WHY_IGNORED } from '@studio/core';
import { BatchError } from './errors';

// Block 4 re-check R-26: the data folder's first-start commit runs no hooks at all (a hook could rewrite Studio's commit message or change files straight after
// the save). Pass these options first. Hooks are looked up in a folder that does not exist: a fresh random name per run, never made (no null device, F-073).
export const NO_HOOKS = ['-c', `core.hooksPath=${join(tmpdir(), `dayz-studio-no-hooks-${randomUUID()}`)}`, '-c', 'core.fsmonitor=false'];
/**
 * Re-check R-33: Git settings left in this PC's environment (GIT_DIR, GIT_OBJECT_DIRECTORY, GIT_INDEX_FILE and the like) would make Git work outside the data
 * folder. The first-start calls clear every GIT_ variable except Studio's own.
 */
export const cleanGitEnv = (): Record<string, undefined> => Object.fromEntries(Object.keys(process.env).filter((k) => /^GIT_/i.test(k) && k.toUpperCase() !== 'GIT_OPTIONAL_LOCKS').map((k) => [k, undefined]));

/** How the message of the data folder's first commit starts: the server files as the owner copied them in. */
export const STARTING_POINT = 'Studio starting point:';

const BASE = [
  '-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', '-c', 'core.quotepath=false',
  '-c', 'user.name=DayZ Server Studio', '-c', 'user.email=studio@localhost',
  '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false',
  // F-078: the machine's own global ignore and attributes files must not decide what Studio can stage. An empty value turns them off;
  // no null device is used (os.devNull is a path Git for Windows refuses, F-073). Global safe.directory and credentials are left alone.
  '-c', 'core.excludesFile=', '-c', 'core.attributesFile=',
  // F-316, F-326: what Git makes for a save (its objects, its names and its staging file) is on the disk before Git says it is done, so a power cut a moment later does not leave it empty
  '-c', 'core.fsync=objects,reference,index', '-c', 'core.fsyncMethod=fsync',
];

/** On Windows Git gets a (hidden) console of its own. In Studio's window, Ctrl+C and closing the window would stop Git as well, in the middle of a save that Studio is finishing (F-317). */
const APART = { windowsHide: true } as const;

export interface GitResult { code: number; stdout: Buffer; stderr: string }

export function git(repoRoot: string, args: string[], opts: { allowFail?: boolean; /** Handed to Git on its standard input */ input?: string; /** FR6: extra environment, used to point Git at Studio's own private index file (GIT_INDEX_FILE) */ env?: Record<string, string | undefined> } = {}): Promise<GitResult> {
  return new Promise((resolve, reject) => {
    const child = execFile('git', [...BASE, ...args], { ...APART, cwd: repoRoot, encoding: 'buffer', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', ...(opts.env ?? {}) } }, (err, stdout, stderr) => {
      // FR8 (pre-mortem): Git that could not start or was killed (antivirus, a busy file) gave NO answer: it is 255, never 1, because 1 is an answer for some commands ("no such ref", "not an ancestor")
      const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? ((err as { code: number }).code) : 255) : 0;
      const res = { code, stdout: stdout as Buffer, stderr: String(stderr) };
      if (code !== 0 && !opts.allowFail) reject(new BatchError('git-failed', `git ${args.slice(0, 2).join(' ')} failed: ${res.stderr.trim() || 'exit ' + code}`));
      else resolve(res);
    });
    if (opts.input !== undefined) {
      child.stdin!.on('error', () => {}); // Git ending early is reported through its exit code
      child.stdin!.end(opts.input);
    }
  });
}
/** Same settings as `git`, but synchronous, for the ledger reader. Returns null when Git fails (not a repository, no commit, a bad ref). */
export function gitTextSync(repoRoot: string, args: string[], input?: string): string | null {
  try { return execFileSync('git', [...BASE, ...args], { ...APART, cwd: repoRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, input, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'ignore'], env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } }); } catch { return null; }
}
/** Exit code of a synchronous Git call: 0 or 1 are answers (for example "is an ancestor"), anything else (a bad ref, a broken repository) is null. */
export function gitCodeSync(repoRoot: string, args: string[]): 0 | 1 | null {
  try { execFileSync('git', [...BASE, ...args], { ...APART, cwd: repoRoot, stdio: 'ignore', env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } }); return 0; } catch (e) { return (e as { status?: unknown }).status === 1 ? 1 : null; }
}
/**
 * F-171: reads many blobs through ONE `git cat-file --batch` process instead of one process per file (a process start costs 50 to 150 ms on Windows).
 * The bytes are exactly the object's content (no filters, no line-ending conversion). Each blob is handed to `onBlob` in input order and the next one is
 * not taken until it returns, so memory stays at about one blob. A missing object, a failing process or an answer that is not the expected object rejects
 * with `git-failed`, as `git cat-file blob` failing did.
 */
export async function gitCatBlobs(repoRoot: string, oids: string[], onBlob: (oid: string, index: number, data: Buffer) => Promise<void>): Promise<void> {
  if (!oids.length) return;
  const child = spawn('git', [...BASE, 'cat-file', '--batch'], { ...APART, cwd: repoRoot, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } });
  const stderr: Buffer[] = [];
  child.stderr.on('data', (c: Buffer) => stderr.push(c));
  const exited = new Promise<number | null>((resolve, reject) => { child.once('error', reject); child.once('close', (code) => resolve(code)); });
  exited.catch(() => {}); // a start failure is reported below; never an unhandled rejection
  child.stdin.on('error', () => {}); // the process ending early is reported through its exit code
  child.stdin.end(oids.join('\n') + '\n');
  const fail = (why: string): never => { throw new BatchError('git-failed', `git cat-file failed: ${why}`); };
  let parts: Buffer[] = []; let have = 0; let index = 0; let want: { oid: string; size: number } | null = null;
  const flat = (): Buffer => { if (parts.length > 1) parts = [Buffer.concat(parts)]; return parts[0] ?? Buffer.alloc(0); };
  try {
    for await (const chunk of child.stdout as AsyncIterable<Buffer>) {
      parts.push(chunk); have += chunk.length;
      for (;;) {
        if (!want) {
          if (!have) break;
          const all = flat(); const nl = all.indexOf(10);
          if (nl < 0) { if (have > 4096) fail('unexpected answer'); break; }
          const line = all.subarray(0, nl).toString('utf8');
          parts = nl + 1 < all.length ? [all.subarray(nl + 1)] : []; have -= nl + 1;
          const m = /^([0-9a-f]+) blob (\d+)$/.exec(line);
          if (!m) fail(/ missing$/.test(line) ? `${line.replace(/ missing$/, '')} is not in the repository` : `unexpected answer "${line.slice(0, 80)}"`);
          if (m![1] !== oids[index]) fail(`got ${m![1]} where ${oids[index]} was asked for`);
          want = { oid: m![1]!, size: Number(m![2]) };
        } else {
          if (have < want.size + 1) break;
          const all = flat();
          const data = all.subarray(0, want.size);
          if (all[want.size] !== 10) fail('the answer for ' + want.oid + ' was cut short');
          parts = want.size + 1 < all.length ? [all.subarray(want.size + 1)] : []; have -= want.size + 1;
          const o = want.oid; want = null; const i = index++;
          await onBlob(o, i, data);
        }
      }
    }
    const code = await exited;
    if (code !== 0) fail(Buffer.concat(stderr).toString('utf8').trim() || `exit ${code}`);
    if (index !== oids.length || want || have) fail('the answer was cut short');
  } catch (e) {
    child.kill();
    // wait (briefly) until the process is gone, so a caller that removes the folder next does not meet a process still holding it (Windows)
    await Promise.race([exited.catch(() => null), new Promise((r) => setTimeout(r, 2000).unref())]);
    throw e instanceof BatchError ? e : new BatchError('git-failed', `git cat-file failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export const NO_ANSWER = 'Git gave no answer just now, so Studio stopped here. Try again.';
/** Where Git's words decide they are asked for in English, whatever language Git speaks on this PC. */
export const ENGLISH = { LC_ALL: 'C', LANGUAGE: 'C' };
/** Git could not start, or could not read something. That says nothing about the owner's files or backups, so nothing is concluded from it (F-521). Git's own words are for Studio's window. */
export function noAnswer(args: string[], r: GitResult, said = NO_ANSWER): BatchError {
  console.error(`Studio: git ${args.slice(0, 2).join(' ')} gave no answer: ${r.stderr.trim() || 'exit ' + r.code}`);
  return new BatchError('git-failed', said);
}
/**
 * What Git said to a yes or no question: exit 0 is yes, 1 is no, anything else is no answer. A 1 with an error beside it is no answer either: Git says that too about a file it
 * cannot read. It can even say 1 without a word (X-96), so where that matters it is proven apart (`savedPoint` in commit.ts).
 */
export function saidYes(args: string[], r: GitResult): boolean {
  if (r.code === 0) return true;
  if (r.code !== 1 || /^(error|fatal):/m.test(r.stderr)) throw noAnswer(args, r);
  return false;
}
export const askGit = async (repoRoot: string, args: string[]): Promise<boolean> => saidYes(args, await git(repoRoot, args, { allowFail: true, env: ENGLISH }));

export const gitText = async (repoRoot: string, args: string[]) => (await git(repoRoot, args)).stdout.toString('utf8');

export async function assertRepo(repoRoot: string): Promise<void> {
  // here Git has one exit code (128) for "no repository" and for every fault of its own, so its words decide
  const dir = ['rev-parse', '--git-dir']; const r = await git(repoRoot, dir, { allowFail: true, env: ENGLISH });
  if (r.code !== 0) throw /not a git repository/i.test(r.stderr) ? new BatchError('not-a-repo', `${repoRoot} is not a Git repository.`) : noAnswer(dir, r);
  if (!(await askGit(repoRoot, ['rev-parse', '--verify', '--quiet', 'HEAD']))) throw new BatchError('not-a-repo', 'The repository has no commits yet.');
}

/**
 * Block 4 W1 (Windows pre-mortem, C2/C2b): Windows file names ignore capitals, Git's names do not. When Git records a file under other capitals than Studio is
 * about to save (the file was renamed on disk by capitals only), Git and Windows disagree about which file it is: the save would be refused late, or report
 * "staged" or "changed outside Studio" for no visible reason. Studio refuses first, before anything is written, and says which name Git has.
 */
export async function assertCaseMatches(repoRoot: string, paths: string[], managedRoots: string[]): Promise<void> {
  const tracked = (await git(repoRoot, ['ls-files', '-z', '--', ...managedRoots.map((r) => `:(literal)${r}`)])).stdout.toString('utf8').split('\0').filter(Boolean);
  const byLower = new Map<string, string>();
  for (const t of tracked) byLower.set(t.toLowerCase(), t);
  const wrong = paths.flatMap((p) => { const t = byLower.get(p.toLowerCase()); return t !== undefined && t !== p ? [[p, t] as const] : []; });
  if (wrong.length) {
    throw new BatchError('bad-path', `${wrong.map(([p, t]) => `Git records ${p} as ${t}`).join('; ')}: only capital letters differ, which Windows treats as the same file. Rename the file back to the name Git has, then try again. Nothing was changed.`);
  }
}

/** Refuse when anything at all is staged: the commit must contain only what Studio stages itself. */
export async function assertNothingStaged(repoRoot: string): Promise<void> {
  if (!(await askGit(repoRoot, ['diff', '--cached', '--quiet']))) throw new BatchError('staged-changes', 'Something is already staged in Git. Commit or unstage it first; Studio commits only its own files.');
}

/** The managed files that were changed, added or removed and not committed, by path. */
export async function managedChanges(repoRoot: string, managedRoots: string[]): Promise<string[]> {
  const out = await gitText(repoRoot, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', ...managedRoots]);
  // -z entries are "XY path"; a rename or copy is followed by one more entry (the old path) that has no status in front of it
  const toks = out.split('\0').filter(Boolean); const files: string[] = [];
  for (let i = 0; i < toks.length; i++) { files.push(toks[i]!.slice(3)); if (/^[RC]/.test(toks[i]!)) i++; }
  return files;
}

/** The files on the disk that Git was told to pass over: `managedChanges` never names them, and no save or export can hold them. */
export async function passedOver(repoRoot: string, managedRoot: string): Promise<string[]> {
  return (await gitText(repoRoot, ['ls-files', '--others', '--ignored', '--exclude-standard', '-z', '--', `:(literal)${managedRoot}`])).split('\0').filter(Boolean);
}

/** F-572: refuse a save that names a file Git was told to pass over. There would be no backup of what it holds now, and Git would refuse it late, without a word about why. */
export async function assertNotPassedOver(repoRoot: string, paths: string[]): Promise<void> {
  const args = ['check-ignore', '-z', '--stdin']; const r = await git(repoRoot, args, { allowFail: true, env: ENGLISH, input: paths.join('\0') + '\0' });
  if (!saidYes(args, r)) return; // a file that Git holds already is never named here, wherever it lies
  const files = r.stdout.toString('utf8').split('\0').filter(Boolean); const one = files.length === 1;
  throw new BatchError('bad-path', `Git was told to ignore ${files.slice(0, 5).join(', ')}${files.length > 5 ? ` and ${files.length - 5} more` : ''}, so Studio could not keep a backup of ${one ? 'it' : 'them'}. ${WHY_IGNORED} Then make the change again. Nothing was changed.`);
}

/** Refuse when a managed file was changed, added or removed outside Studio and not committed. */
export async function assertManagedClean(repoRoot: string, managedRoots: string[]): Promise<void> {
  const files = await managedChanges(repoRoot, managedRoots);
  if (!files.length) return;
  const shown = files.slice(0, 5).join(', '); const more = files.length - 5;
  throw new BatchError('external-change', `Files in the working copy were changed outside Studio and not committed: ${shown}${more > 0 ? `, and ${more} more` : ''}. If you moved or lost something by accident, or are not sure what ${files.length === 1 ? 'this is' : 'these are'}, leave everything where it is and ask Claude, or someone who can help with your saved files. If Windows or an editor made ${files.length === 1 ? 'it' : 'them'} (for example desktop.ini or a temporary file), delete ${files.length === 1 ? 'it' : 'them'} or move ${files.length === 1 ? 'it' : 'them'} out of the folder. If ${files.length === 1 ? 'it is a real change' : 'they are real changes'} you want to keep, commit ${files.length === 1 ? 'it' : 'them'} yourself first.`);
}

/**
 * F-223: a working copy that hides files from Git (sparse-checkout, or the skip-worktree or assume-unchanged flag on a managed file) makes every "the files on disk match" check blind,
 * so Studio refuses before it writes anything. It names the setting or the files, gives no command (the owner, 19 Dec 2026), and never changes the setting itself.
 */
export async function assertFullWorkingCopy(repoRoot: string, managedRoots: string[]): Promise<void> {
  const refuse = (m: string): never => { throw new BatchError('external-change', m); };
  const cfg = await git(repoRoot, ['config', '--type=bool', '--get', 'core.sparseCheckout'], { allowFail: true });
  if (cfg.code > 1) throw new BatchError('git-failed', `git config failed: ${cfg.stderr.trim() || 'exit ' + cfg.code}`);
  const sparse = cfg.code === 0 && cfg.stdout.toString('utf8').trim() === 'true';
  // only the setting counts: `git sparse-checkout disable` leaves its pattern file behind, so the file alone is not a sign that sparse-checkout is on
  if (sparse) refuse('Git sparse-checkout is switched on in this working copy, so some managed files may be missing from the disk and Studio could not check them. Studio did not change the setting. Ask for help to switch it off, then try again.');
  const listing = await git(repoRoot, ['ls-files', '-v', '-z', '--', ...managedRoots]);
  const skip: string[] = []; const assume: string[] = [];
  for (const rec of listing.stdout.toString('utf8').split('\0').filter(Boolean)) {
    const tag = rec[0]!; const path = rec.slice(2);
    if (tag === 'S' || tag === 's') skip.push(path); // 's' is skip-worktree together with assume-unchanged
    else if (tag >= 'a' && tag <= 'z') assume.push(path);
  }
  const list = (a: string[]) => a.slice(0, 5).map((p) => `"${p}"`).join(' ') + (a.length > 5 ? ` and ${a.length - 5} more` : '');
  if (skip.length) refuse(`Git has the skip-worktree flag on ${skip.length === 1 ? 'a managed file' : skip.length + ' managed files'} (${list(skip)}), so Git does not look at ${skip.length === 1 ? 'it' : 'them'} and Studio could not check ${skip.length === 1 ? 'it' : 'them'}. Studio did not change the flag. Ask for help to remove it, then try again.`);
  if (assume.length) refuse(`Git has the assume-unchanged flag on ${assume.length === 1 ? 'a managed file' : assume.length + ' managed files'} (${list(assume)}), so Git does not look at ${assume.length === 1 ? 'it' : 'them'} and Studio could not check ${assume.length === 1 ? 'it' : 'them'}. Studio did not change the flag. Ask for help to remove it, then try again.`);
}
