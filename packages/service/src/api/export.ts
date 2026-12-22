// X1 (mock-ups 12 and 13): what to copy to the server by hand (D-026). Studio never touches the server: it checks the working copy, lists what changed since the
// owner last copied, and puts those files in a new folder of their own, studio/export/E-0001 and so on. The working copy itself is only read.
// What was made and what was copied is remembered as Git tags under studio-export/ (apart from History's studio/ snapshots, which restores use).
import { lstat, mkdir, open, readFile, readdir, rename, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { changedFilesSince, type ChangedFile } from '../batch/changes';
import { BatchError } from '../batch/errors';
import { assertFullWorkingCopy, git, gitCatBlobs, gitText } from '../batch/git';
import { checkManagedPath } from '../batch/paths';
import { gitBlobOid } from '../batch/verify';
import { checkWorkingCopy, type Check } from './checks';

export interface ExportFile extends ChangedFile { /** The path without the working copy's own folder: where it goes on the server, and in the export folder. */ name: string }
export interface ExportFolder {
  id: string; folder: string; at: string;
  /** Looked at on every read (review R-1): `complete` = it holds exactly the bytes Studio put in it; `unknown` = the disk gave no answer, which is not "gone". */
  state: 'complete' | 'changed' | 'gone' | 'unknown';
  /** What is wrong with it, in words. */
  problems: string[];
  /** It holds exactly the files listed now. */
  current: boolean;
  files: number; deletes: string[];
}
export interface ExportState {
  since: { kind: 'none' | 'start' | 'first' } | { kind: 'copied'; id: string; at: string | null; after: string | null };
  files: ExportFile[];
  checks: Check[];
  /** A check says "fix": no folder is made until it is put right. */
  blocked: boolean;
  /** The newest folder, while the owner has not said it was copied. */
  latest: ExportFolder | null;
  /** Identifies exactly this list; the folder is made only while it is still the list. */
  token: string;
}
interface Where { repoRoot: string; workDir: string }

const EXPORT_DIR = 'studio/export';
const TAGS = 'studio-export';
const pad = (n: number) => String(n).padStart(4, '0');

interface Mark { n: number; id: string; kind: 'made' | 'copied'; commit: string; /** null: the mark is damaged, so when it was made is not known */ at: string | null; from: string | null }
/** Every mark, oldest first. A mark that cannot be read is an error, never "not copied yet". */
async function marks(repoRoot: string): Promise<Mark[]> {
  const out = await gitText(repoRoot, ['for-each-ref', '--format=%(refname)%09%(*objecttype)%09%(*objectname)%09%(taggerdate:iso-strict)%09%(contents:subject)', `refs/tags/${TAGS}/`])
    .catch((e) => { throw new BatchError('history-unavailable', `Studio cannot tell what was copied to the server, because its own marks in Git cannot be read (${(e as Error).message}). Nothing was changed. Ask for help with this before you copy anything.`); });
  const found: Mark[] = out.split('\n').filter(Boolean).map((line) => {
    const [ref, type, commit, at, subject] = line.split('\t') as [string, string, string, string, string];
    const m = /^refs\/tags\/studio-export\/E-(\d{4,})-(made|copied)$/.exec(ref);
    const from = /^from ([0-9a-f]{40,64})$/.exec(subject ?? '')?.[1] ?? null;
    if (!m || type !== 'commit' || !commit || !at || (m[2] === 'made' && !from)) throw unreadable(ref.slice(`refs/tags/${TAGS}/`.length));
    return { n: Number(m[1]), id: `E-${m[1]}`, kind: m[2] as Mark['kind'], commit, at, from };
  });
  // Git leaves a damaged mark (a power cut can empty its file) out of its list and still says all is well: every mark file must be in the list (review R-2)
  const dir = resolve(repoRoot, (await gitText(repoRoot, ['rev-parse', '--git-path', `refs/tags/${TAGS}`])).trim());
  const onDisk = await readdir(dir).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return [] as string[]; throw e; });
  const listed = new Set(found.map((m) => `${m.id}-${m.kind}`));
  for (const name of onDisk.filter((f) => !f.endsWith('.lock') && !listed.has(f)).sort()) {
    // "copied" is always put on the commit of the folder's own "made" mark, and its file exists only once the owner pressed the button: so nothing is guessed here
    const id = /^(E-\d{4,})-copied$/.exec(name)?.[1]; const made = found.find((m) => m.kind === 'made' && m.id === id);
    if (!made) throw unreadable(name, join(dir, name));
    found.push({ ...made, kind: 'copied', at: null, from: null });
  }
  return found.sort((a, b) => a.n - b.n);
}
const unreadable = (name: string, file?: string) => new BatchError('history-unavailable', `Studio cannot tell what was copied to the server: its own mark ${name} in Git cannot be read, so there is no list. Nothing was changed. ${file && name.endsWith('-made') ? `To put it right: delete the file ${file}, press "Check again" and make the export folder again.` : `Ask for help with this before you copy anything${file ? ` (the mark is the file ${file})` : ''}.`}`);
/** Written through to the disk before Git goes on, so that a power cut does not leave an empty mark. */
const mark = (repoRoot: string, id: string, kind: Mark['kind'], commit: string, message: string) => git(repoRoot, ['-c', 'core.fsync=all', '-c', 'core.fsyncMethod=fsync', 'tag', '-a', '-m', message, `${TAGS}/${id}-${kind}`, commit]);
const newest = (all: Mark[], kind: Mark['kind']): Mark | undefined => all.filter((m) => m.kind === kind).pop();
/** The newest folder made, unless it, or a later one, was copied. */
const waiting = (all: Mark[]): Mark | undefined => { const made = newest(all, 'made'); return made && made.n > (newest(all, 'copied')?.n ?? 0) ? made : undefined; };

const content = (files: ChangedFile[]) => JSON.stringify(files.map((f) => [f.path, f.change, f.oid]));
const nameOf = (path: string, workDir: string) => checkManagedPath(path, [workDir]).slice(workDir.length + 1);

/** `all`: everything changed since Studio's first change, whatever was marked as copied. */
export async function exportState(o: Where & { all?: boolean }): Promise<ExportState> {
  return (await look(o)).state;
}

async function look(o: Where & { all?: boolean }): Promise<{ state: ExportState; since: string | null; head: string }> {
  const all = await marks(o.repoRoot);
  const copied = o.all ? undefined : newest(all, 'copied');
  const changed = await changedFilesSince({ repoRoot: o.repoRoot, managedRoots: [o.workDir], since: copied?.commit });
  const checks = await checkWorkingCopy({ ...o, files: changed.files, outside: changed.outside });
  const files = changed.files.map((f) => ({ ...f, name: nameOf(f.path, o.workDir) }));
  const made = waiting(all);
  return {
    since: changed.since, head: changed.head,
    state: {
      since: copied ? { kind: 'copied', id: copied.id, at: copied.at, after: await lastChange(o.repoRoot, copied.commit) } : { kind: changed.from === 'start' ? 'start' : changed.since ? 'first' : 'none' },
      files, checks, blocked: checks.some((c) => c.level === 'fix'),
      latest: made ? await folderOf(o, made, content(changed.files)) : null,
      token: createHash('sha256').update(JSON.stringify([changed.since, changed.head, content(changed.files), checks.filter((c) => c.level === 'fix')])).digest('hex'),
    },
  };
}

async function folderOf(o: Where, made: Mark, now: string): Promise<ExportFolder> {
  const held = (await changedFilesSince({ repoRoot: o.repoRoot, managedRoots: [o.workDir], since: made.from!, until: made.commit })).files;
  const folder = join(resolve(o.repoRoot), EXPORT_DIR, made.id);
  return {
    id: made.id, folder, at: made.at!, ...(await folderState(folder, held.filter((f) => f.change !== 'delete').map((f) => ({ name: nameOf(f.path, o.workDir), oid: f.oid! })))), current: content(held) === now,
    files: held.filter((f) => f.change !== 'delete').length, deletes: held.filter((f) => f.change === 'delete').map((f) => nameOf(f.path, o.workDir)),
  };
}

/** Files Windows Explorer adds to a folder by itself. */
const WINDOWS_OWN = /^(desktop\.ini|thumbs\.db)$/i;
/** Does the folder still hold exactly what Studio put in it? Every file is read and compared with what Git holds. */
async function folderState(folder: string, held: { name: string; oid: string }[]): Promise<Pick<ExportFolder, 'state' | 'problems'>> {
  try {
    const st = await lstat(folder).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
    if (!st) return { state: 'gone', problems: [] };
    if (!st.isDirectory()) return { state: 'changed', problems: ['it is not a folder any more'] };
    const there = new Map<string, boolean>(); // name -> is it a plain file
    const walk = async (dir: string, at: string): Promise<void> => {
      for (const e of await readdir(dir, { withFileTypes: true })) {
        if (e.isDirectory()) await walk(join(dir, e.name), `${at}${e.name}/`); else there.set(at + e.name, e.isFile());
      }
    };
    await walk(folder, '');
    const problems: string[] = [];
    for (const { name, oid } of held) {
      const plain = there.get(name);
      if (plain === undefined) problems.push(`${name} is missing`);
      else if (!plain || gitBlobOid(await readFile(join(folder, ...name.split('/')))) !== oid) problems.push(`${name} is not the same any more`);
      there.delete(name);
    }
    for (const name of [...there.keys()].sort()) if (!WINDOWS_OWN.test(name.split('/').pop()!)) problems.push(`${name} was not put there by Studio`);
    return { state: problems.length ? 'changed' : 'complete', problems };
  } catch (e) {
    return { state: 'unknown', problems: [(e as NodeJS.ErrnoException).code ?? (e as Error).message] };
  }
}

/** The last batch or restore behind a commit, to name the point in words the owner knows from History. */
async function lastChange(repoRoot: string, commit: string): Promise<string | null> {
  const r = await git(repoRoot, ['describe', '--tags', '--abbrev=0', '--match', 'studio/*-after', commit], { allowFail: true });
  return r.code === 0 ? /^studio\/([BR]-\d{4,})-after$/.exec(r.stdout.toString('utf8').trim())?.[1] ?? null : null;
}

/** Makes the next export folder. It appears under its own name only when every file in it was read back and is the same; a failed run removes what it made. */
export async function makeExport(o: Where & { all?: boolean; token: string }): Promise<void> {
  await assertFullWorkingCopy(o.repoRoot, [o.workDir]);
  const { state, since, head } = await look(o);
  if (state.token !== o.token) throw new BatchError('plan-changed', 'The files changed after this list was made, so no folder was made. Look at the new list, then make the folder.');
  if (!since || !state.files.length) throw new BatchError('nothing-to-export', 'There is nothing to copy: no server file has changed.');
  if (state.blocked) {
    const why = state.checks.filter((c) => c.level === 'fix').flatMap((c) => c.items);
    throw new BatchError('export-blocked', `No folder was made. Put this right first: ${why.slice(0, 5).map((i) => `${i.path} (${i.detail})`).join('; ')}${why.length > 5 ? `; and ${why.length - 5} more` : ''}`);
  }
  const base = await exportBase(o.repoRoot);
  const used = [...(await marks(o.repoRoot)).map((m) => m.n), ...(await readdir(base)).flatMap((f) => { const m = /^E-(\d{4,})/i.exec(f); return m ? [Number(m[1])] : []; })];
  const id = `E-${pad(Math.max(0, ...used) + 1)}`;
  const part = join(base, `${id}.part`);
  const done = join(base, id);
  await mkdir(part); // fails when anything has that name: from here on the folder is this run's own
  let own = part;
  let writeFault: unknown = null;
  try {
    const copy = state.files.filter((f) => f.change !== 'delete');
    await gitCatBlobs(o.repoRoot, copy.map((f) => f.oid!), async (_oid, i, data) => {
      try { await writeCopy(join(part, ...copy[i]!.name.split('/')), data); } catch (e) { writeFault = e; throw e; }
    });
    await renamePatiently(part, done);
    own = done;
    await mark(o.repoRoot, id, 'made', head, `from ${since}`);
  } catch (e) {
    // a copy that could not be written is not a Git fault, though it surfaced while reading from Git
    const why = writeFault ?? e;
    await rm(own, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
    if (why instanceof BatchError) throw why;
    throw new BatchError('export-failed', `The export folder could not be made (${(why as Error).message}). Your working copy was not changed. Try again; if it keeps failing, check that the disk is not full and that antivirus is not blocking the folder.`);
  }
}

/** "I've copied them": the next list starts from what this folder held. Only the newest folder still waiting can be marked. */
export async function markCopied(o: Where & { id: string }): Promise<void> {
  const made = waiting(await marks(o.repoRoot));
  if (made?.id !== o.id) throw new BatchError('plan-changed', `${o.id} is not the newest export folder, or it is already marked as copied. Look at the list again.`);
  await mark(o.repoRoot, made.id, 'copied', made.commit, 'copied to the server by the owner').catch((e) => {
    throw new BatchError('export-failed', `Studio could not write down that ${made.id} was copied (${(e as Error).message}). Try again. If it keeps failing and the text names a .lock file, that file was left behind by a crash: close Studio, delete it, and start Studio again.`);
  });
}

/** studio/export, with a .gitignore that keeps the copies out of Git. A link or a file in its place is refused: Studio writes only inside its own folder. */
async function exportBase(repoRoot: string): Promise<string> {
  for (const rel of ['studio', EXPORT_DIR]) {
    const full = join(repoRoot, rel);
    const st = await lstat(full).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
    if (st && !st.isDirectory()) throw new BatchError('export-blocked', `${full} is not a folder (it is a file or a link), so Studio cannot make the export folder. Move it away and try again.`);
    if (!st) await mkdir(full);
  }
  const base = join(repoRoot, EXPORT_DIR);
  try { await writeNew(join(base, '.gitignore'), Buffer.from('# Copies made by Studio for the server; never part of the history\n*\n')); }
  catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }
  return base;
}

async function writeCopy(full: string, data: Buffer): Promise<void> {
  await mkdir(dirname(full), { recursive: true });
  await writeNew(full, data);
  if (Buffer.compare(await readFile(full), data) !== 0) throw new BatchError('export-failed', `${full} was not the same when it was read back, so the export folder was removed. Your working copy was not changed.`);
}
/** A new file, on the disk before this returns. Never over a file that is there. */
async function writeNew(full: string, data: Buffer): Promise<void> {
  const h = await open(full, 'wx');
  try { await h.writeFile(data); await h.sync(); } finally { await h.close(); }
}
/** Windows can refuse a rename for a moment while antivirus looks at the new files. */
async function renamePatiently(from: string, to: string): Promise<void> {
  for (let i = 0; ; i++) {
    try { return await rename(from, to); }
    catch (e) { if (i >= 32 || !['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e; }
    await new Promise((r) => setTimeout(r, 300));
  }
}
