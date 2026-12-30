// X1 (mock-ups 12 and 13): what to copy to the server by hand (D-026). Studio never touches the server: it checks the working copy, lists what changed since the
// owner last copied, and puts those files in a new folder of their own, studio/export/E-0001 and so on. The working copy itself is only read.
// What was made and what was copied is remembered in Git, file by file, in Studio's own marks (apart from History's studio/ snapshots, which restores use).
import { WHY_IGNORED } from '@studio/core';
import { lstat, mkdir, open, readFile, readdir, rename, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { changedFilesSince, filesAt, UNKNOWN, type ChangedFile, type ChangedFiles, type OnServer, type Version } from '../batch/changes';
import { healForExport } from '../batch/commit';
import { BatchError } from '../batch/errors';
import { assertFullWorkingCopy, git, gitCatBlobs, gitText, passedOver } from '../batch/git';
import { checkManagedPath } from '../batch/paths';
import { gitBlobOid } from '../batch/verify';
import { perhapsKept, serverKeeps } from './missions';
import { mapCheck, mapFaults, missingFiles, type MapFault, type MissingFile } from './one-map';
import { studioGoesBy, Workspace } from './workspace';
import { NOTHING_PLACED, onlyMarks, placedLoot, sentThere, usedWhereItLies } from '../loot/placed';
import { checkWorkingCopy, type Check, type CheckItem } from './checks';
import { lastCheck } from './last-check';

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
  since: { kind: 'none' | 'start' | 'first' } | { kind: 'copied'; id: string; at: string; after: string | null };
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
/** Every mark is written in both places at once, so one that is lost or damaged (a power cut, a clean-up tool) is not missed. */
const PLACES = ['refs/tags/studio-export', 'refs/studio-export'];
const MARK = /^E-(\d{4,})-(made|copied)$/;
/** What went wrong, without Git's own words or a command (the owner, 19 Dec 2026). The full text goes to Studio's own window, for whoever helps. A lock file in the way is named: deleting it is the way out. */
function inWords(e: unknown, repoRoot: string): string {
  console.error('Studio: Git or the disk stopped an export step.', e);
  if (!(e instanceof BatchError) || e.code !== 'git-failed') return e instanceof Error ? e.message : String(e);
  // the path may hold an apostrophe itself, so every quoted piece is tried; only a file that is really there is named (T6-2)
  const lock = [...e.message.matchAll(/'(?=([^\n]*?\.lock)')/g)].map((m) => resolve(repoRoot, m[1]!)).find((f) => existsSync(f));
  return lock ? `the file ${lock} is in the way: another program is using Git now, or it was left behind by a crash` : 'Git gave an error';
}
const LOCKED = 'If it keeps failing and a .lock file is named here: close Studio, delete that file, and start Studio again.';
const pad = (n: number) => String(n).padStart(4, '0');

/**
 * What a mark says, as one line of JSON in its tag. It stands alone: it says what it is, what the folder held, and everything Studio knew about the server at that
 * moment, file by file. So only the newest mark is needed, and nothing is ever worked out from another mark or from a mark's name (Codex X-1, X-2, X-6).
 */
interface Note {
  v: 1; id: string; kind: 'made' | 'copied'; at: string;
  /** What the folder held; null = a file to delete. */
  files: [path: string, oid: string | null][];
  /** What the server had: for a 'made' mark before this folder, for a 'copied' mark with it. */
  server: [path: string, may: [oid: string | null, commit: string][]][];
  /** The folder last marked as copied (for a 'copied' mark: this one). */
  last: { id: string; at: string; commit: string } | null;
}
interface Mark extends Note { n: number; /** The state of the working copy the folder was made from. */ commit: string; object: string }

/** The newest mark, and every number in use. A mark that cannot be read is an error when it is newer than that, never "not copied". */
async function readMarks(repoRoot: string): Promise<{ newest: Mark | null; used: number[] }> {
  const cannot = (e: unknown) => new BatchError('history-unavailable', `Studio cannot tell what was copied to the server, because its own marks in Git cannot be read (${inWords(e, repoRoot)}). Nothing was changed. Ask for help with this before you copy anything.`);
  const good = new Map<string, Mark>(); const bad = new Set<string>(); const listed = new Set<string>();
  const place = (ref: string) => PLACES.find((p) => ref.startsWith(`${p}/`));
  const nameIn = (ref: string) => { const p = place(ref); const name = p ? ref.slice(p.length + 1) : ''; return MARK.test(name) ? name : null; };
  const files = new Map<string, string[]>(); // by mark name: its files in Git's folder
  try {
    const out = await gitText(repoRoot, ['for-each-ref', `--format=${['refname', 'objectname', 'objecttype', 'tag', '*objecttype', '*objectname', 'contents:subject'].map((f) => `%(${f})`).join('%00')}`, ...PLACES.map((p) => `${p}/`)]);
    for (const line of out.split('\n').filter(Boolean)) {
      const [ref, object, type, tag, on, commit, subject] = line.split('\0') as [string, string, string, string, string, string, string];
      listed.add(ref);
      const name = nameIn(ref); if (!name) continue;
      const note = type === 'tag' && tag === `studio-export/${name}` && on === 'commit' ? readNote(subject, name) : null;
      const twin = good.get(name);
      if (!note || (twin && twin.object !== object)) { bad.add(name); if (note) good.delete(name); } // two that differ: neither can be trusted
      else good.set(name, { ...note, n: Number(MARK.exec(name)![1]), commit, object });
    }
    // Git leaves a damaged mark out of its answer and still says all is well (review R-2), so the names Git keeps on the disk are looked at as well
    const where = (await gitText(repoRoot, ['rev-parse', ...[...PLACES, 'packed-refs'].flatMap((p) => ['--git-path', p])])).split(/\r?\n/).filter(Boolean).map((p) => resolve(repoRoot, p));
    for (const [i, p] of PLACES.entries()) {
      const dir = where[i]!;
      for (const f of (await unlessGone(readdir(dir))) ?? []) {
        if (!MARK.test(f)) continue;
        files.set(f, [...(files.get(f) ?? []), join(dir, f)]);
        if (!listed.has(`${p}/${f}`)) bad.add(f);
      }
    }
    const packed = await unlessGone(readFile(where[PLACES.length]!, 'utf8'));
    for (const line of (packed ?? '').split(/\r?\n/)) { const ref = /^[0-9a-f]+ (\S+)$/.exec(line)?.[1]; const name = ref && !listed.has(ref) ? nameIn(ref) : null; if (name) bad.add(name); }
  } catch (e) { throw cannot(e); }
  const order = (name: string) => { const m = MARK.exec(name)!; return Number(m[1]) * 2 + (m[2] === 'copied' ? 1 : 0); };
  const newest = [...good.keys()].sort((a, b) => order(a) - order(b)).pop();
  const lost = [...bad].filter((name) => !good.has(name) && (!newest || order(name) > order(newest))).sort();
  if (lost.length) {
    const at = lost.flatMap((name) => files.get(name) ?? []); const id = lost[lost.length - 1]!.replace(/-[a-z]+$/, '');
    throw new BatchError('history-unavailable', `Studio cannot tell what was copied to the server: its own mark ${lost.join(' and ')} in Git cannot be read, so there is no list. Nothing was changed. ${at.length
      ? `To put it right: delete ${at.join(' and ')}, then press "Check again" (Windows hides the .git folder: paste the path of its folder into the address bar of Explorer). ${lost.some((n) => n.endsWith('-made')) ? `Then make the export folder again. If you had already copied ${id}, also copy each file it held once more, now from your working copy: Studio cannot know that any more.` : `Studio then asks you again whether you copied ${id}.`}`
      : 'Ask for help with this before you copy anything.'}`);
  }
  return { newest: newest ? good.get(newest)! : null, used: [...new Set([...good.keys(), ...bad])].map((name) => Number(MARK.exec(name)![1])) };
}
async function unlessGone<T>(p: Promise<T>): Promise<T | null> { try { return await p; } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; } }

/** Null when it is not a note Studio wrote for exactly this mark. */
function readNote(text: string, name: string): Note | null {
  let v: Note;
  try { v = JSON.parse(text) as Note; } catch { return null; }
  const oid = (x: unknown) => x === null || (typeof x === 'string' && /^[0-9a-f]{40,64}$/.test(x));
  const ok = v && v.v === 1 && `${v.id}-${v.kind}` === name && typeof v.at === 'string' && Array.isArray(v.files) && v.files.length > 0 && Array.isArray(v.server)
    && v.files.every((f) => Array.isArray(f) && typeof f[0] === 'string' && oid(f[1]))
    && v.server.every((f) => Array.isArray(f) && typeof f[0] === 'string' && Array.isArray(f[1]) && f[1].length > 0 && f[1].every((m) => Array.isArray(m) && (m[0] === UNKNOWN || oid(m[0])) && typeof m[1] === 'string' && oid(m[1])))
    && (v.last === null || (typeof v.last === 'object' && typeof v.last.id === 'string' && typeof v.last.at === 'string' && typeof v.last.commit === 'string'));
  return ok ? v : null;
}

/** One tag, written through to the disk before Git goes on, then named in both places in one step. */
async function writeMark(repoRoot: string, commit: string, note: Note): Promise<string> {
  const name = `${note.id}-${note.kind}`; const durable = ['-c', 'core.fsync=all', '-c', 'core.fsyncMethod=fsync'];
  const tag = `object ${commit}\ntype commit\ntag studio-export/${name}\ntagger DayZ Server Studio <studio@localhost> ${Math.floor(Date.parse(note.at) / 1000)} +0000\n\n${JSON.stringify(note)}\n`;
  const object = (await git(repoRoot, [...durable, 'mktag'], { input: tag })).stdout.toString('utf8').trim();
  try { await git(repoRoot, [...durable, 'update-ref', '--stdin'], { input: PLACES.map((p) => `create ${p}/${name} ${object}\n`).join('') }); }
  catch (e) {
    // Git renames two files here: antivirus can stop the second one. One good copy is enough, so then it IS written down and must not be called failed
    const there = await gitText(repoRoot, ['for-each-ref', '--format=%(objectname)', ...PLACES.map((p) => `${p}/${name}`)]).catch(() => '');
    if (!there.split('\n').includes(object)) throw e;
  }
  return object;
}

const known = (note: Note | null): Map<string, Version[]> => new Map((note?.server ?? []).map(([path, may]) => [path, may.map(([oid, commit]) => ({ oid, commit }))]));
const noted = (server: OnServer): Note['server'] => [...server].map(([path, may]) => [path, may.map((v) => [v.oid, v.commit])]);
/** The newest folder, while the owner has not said it was copied. */
const waiting = (newest: Mark | null): Mark | null => (newest?.kind === 'made' ? newest : null);
/** What the server may have now. A folder still waiting may have been copied, wholly or in part: each of its files may then be the folder's, or still what was there (Codex X-7). */
function onServerNow(newest: Mark | null): OnServer {
  const server = known(newest);
  for (const [path, oid] of waiting(newest)?.files ?? []) {
    const may = server.get(path) ?? [];
    // when that is one and the same (a folder made from "everything since the start"), the owner may still have copied a changed file: so it stays listed (re-check T-1)
    const other = may.every((v) => v.oid === oid) ? UNKNOWN : oid;
    if (!may.some((v) => v.oid === other)) server.set(path, [...may, { oid: other, commit: newest!.commit }]);
  }
  return server;
}

const content = (files: ChangedFile[]) => JSON.stringify(files.map((f) => [f.path, f.oid]));
const nameOf = (path: string, workDir: string) => checkManagedPath(path, [workDir]).slice(workDir.length + 1);

/** `all`: everything changed since Studio's first change, and every file that was ever in an export folder, whatever was marked as copied. */
export async function exportState(o: Where & { all?: boolean }): Promise<ExportState> {
  return (await look(o)).state;
}

interface Looked { state: ExportState; head: string; since: string | null; /** What the server may have, with every file on the list */ onServer: OnServer; newest: Mark | null; used: number[] }
async function look(o: Where & { all?: boolean }): Promise<Looked> {
  try { return await lookOver(o); } catch (e) {
    if (e instanceof BatchError && e.code === 'git-failed') throw new BatchError('git-failed', `Studio could not work out what there is to copy (${inWords(e, o.repoRoot)}). Nothing was changed. Try again; if it keeps failing, ask for help before you copy anything.`);
    throw e;
  }
}
async function lookOver(o: Where & { all?: boolean }): Promise<Looked> {
  await healForExport(o.repoRoot);
  await assertFullWorkingCopy(o.repoRoot, [o.workDir]); // a file Git does not look at could differ from everything said here (Codex X-13)
  const { newest, used } = await readMarks(o.repoRoot);
  const ws = new Workspace(o.repoRoot, o.workDir); const passed = await passedOver(o.repoRoot, o.workDir); const disk = { listed: await ws.list(), passed: new Set(passed), read: (p: string) => readPatiently(join(o.repoRoot, p)).catch(() => ws.read(p)) };
  let held: ReadonlyMap<string, { mode: string; oid: string }> = new Map(); // every file Git has now
  let loot = NOTHING_PLACED; // the mods' loot files go to the place their lines name (docs/records/milestone-2/loot-files.md)
  const changed = await changedFilesSince({ repoRoot: o.repoRoot, managedRoots: [o.workDir], onServer: onServerNow(newest), every: o.all, elsewhere: { of: async (files, had) => { held = new Map(files); loot = await placedLoot(o.repoRoot, o.workDir, files, had, disk); return loot.from; }, stays: (p) => usedWhereItLies(p, o.workDir), by: sentThere, marks: onlyMarks }, never: (p) => serverKeeps(p, o.workDir) });
  const looked = new Set<string>(); const server = onServerNow(newest);
  const mayHave = new Set([...server].filter(([, may]) => may.some((v) => v.oid !== null)).map(([p]) => p.toLowerCase())); const offServer = new Set([...server.keys()].map((p) => p.toLowerCase()).filter((p) => !mayHave.has(p))); // under none of its spellings
  const atStart = changed.since === null ? null : await filesAt(o.repoRoot, changed.since, [o.workDir]); const start = atStart && [...atStart.keys()]; const onServer = new Set([...mayHave, ...(start ?? []).map((p) => p.toLowerCase()).filter((p) => !offServer.has(p))]);
  const maps = mapFaults([...held.keys()], start, o.workDir, onServer); // one complete map, the one of the start
  const checks = await checkWorkingCopy({ ...o, files: changed.files, outside: changed.outside, loot, looked, offServer });
  // every file Git has, not only those on the list: one that only looks the same to Git would be on no list at all (F-538)
  const mine = new Set(changed.files.map((f) => f.source ?? f.path)); const rest = [...held].filter(([p, f]) => !mine.has(p) && /^100/.test(f.mode)).map(([path, f]) => ({ path, oid: f.oid }));
  const other = await otherBytes(o.repoRoot, [...changed.files, ...rest].filter((f) => !changed.outside.includes(('source' in f ? f.source : undefined) ?? f.path)));
  if (other.length) checks.splice(checks[0]?.level === 'ok' ? 0 : 1, checks[0]?.level === 'ok' ? 1 : 0, { id: 'other-bytes', level: 'fix', items: other });
  // a place of which it is not certain which file belongs there has a line of its own, and nothing is asked to be deleted there
  const unsure = new Set([loot.torn, loot.other, loot.unapproved, loot.split, loot.strays].flatMap((places) => [...places.keys()].map((p) => p.toLowerCase())));
  const there = await notGone(o.repoRoot, changed.files.filter((f) => !changed.outside.includes(f.path) && !unsure.has(f.path.toLowerCase())), [...loot.from.values()]);
  if (there.length) checks.splice(checks[0]?.level === 'ok' ? 0 : 1, checks[0]?.level === 'ok' ? 1 : 0, { id: 'not-gone', level: 'fix', items: there }); // in place of "Nothing was changed outside Studio", which cannot be said then
  // files that Git passes over are in no list of changes, and Export cannot hold them: so while Studio reads one, nothing may be called unchanged. One that a "Fix" line names already is not said twice
  const said = checks.filter((c) => c.level === 'fix').flatMap((c) => c.items.flatMap((i) => [i.path, i.detail, ...(i.also ?? [])]));
  // it is worked out from the files on the disk too, each of which must be in Git or be named as changed outside Studio: so an answer of Git with a part missing hides none (Codex X-8 of 28 Dec, the second run)
  const known = new Set([...held.keys(), ...changed.outside].map((p) => p.toLowerCase())); const silent = disk.listed.filter((p) => !known.has(p.toLowerCase())); const unseen: string[] = [];
  for (const p of studioGoesBy([...new Set([...passed, ...silent])], o.workDir)) if (!serverKeeps(p, o.workDir) && (await ws.exists(p))) unseen.push(p);
  if (unseen.length) {
    const at = checks.findIndex((c) => c.id === 'outside'); const items = [...(checks[at]?.items ?? []), ...unseen.filter((p) => !said.some((t) => t.includes(p))).map((path) => ({ path, detail: PASSED }))];
    checks.splice(Math.max(at, 0), at < 0 ? 0 : 1, ...(items.length ? [{ id: 'outside' as const, level: 'fix' as const, items }] : []));
  }
  // while such a file is changed and not saved in Git, "Nothing was changed outside Studio" is not said, and the line says that Studio saves nothing until then
  const like = perhapsKept(await ws.everything(), o.workDir); const inLike = (p: string) => like.some((d) => p.toLowerCase().startsWith(`${d.toLowerCase()}/`)); const open = new Set(changed.leftOutside);
  const own = [...changed.leftOutside.filter((p) => !inLike(p)).map((path) => ({ path, detail: UNSAVED })), ...changed.left.filter((p) => !open.has(p) && !inLike(p)).map((path) => ({ path, detail: 'It is on no list here.' }))];
  if (open.size && checks[0]?.id === 'outside' && checks[0].level === 'ok') checks.shift();
  if (own.length) checks.push({ id: 'server-own', level: 'look', items: own });
  if (like.length) checks.push({ id: 'server-like', level: 'look', items: like.map((path) => { const its = changed.leftOutside.filter((p) => p.toLowerCase().startsWith(`${path.toLowerCase()}/`)); return { path, detail: its.length ? `${its.slice(0, 3).join(', ')}${its.length > 3 ? ` and ${its.length - 3} more` : ''}: ${UNSAVED}` : 'Nothing in this folder is on a list here.' }; }) });
  // a "Fix" line names a file as it lies in the working copy: on the list that file stands under its place on the server
  for (const c of checks) if (c.level === 'fix') for (const i of c.items) { const there = changed.files.filter((f) => f.source?.toLowerCase() === i.path.toLowerCase()).map((f) => f.path); if (there.length) i.also = [...(i.also ?? []), ...there]; }
  // while the map is not right, nothing can be said about the server: only what is wrong, and one way to put it right (one-map.ts)
  if (maps.length) { const map = mapCheck(maps, await aboutMap(o, { changed, held, start: atStart ?? new Map(), server, faults: maps, copiedAt: newest?.last?.commit ?? changed.since, unsaved: [...new Set([...changed.outside, ...unseen])], waiting: [...checks] })); checks.splice(0, checks.length, map); changed.files = []; }
  // last of all, by code that shares nothing with the above: would the server then hold what the working copy says? While another "Fix" line stands, no folder is made anyway
  if (!checks.some((c) => c.level === 'fix')) { const doubts = await lastCheck({ ...o, head: changed.head, since: changed.since, files: changed.files, server, looked }); if (doubts.length) checks.unshift({ id: 'last-check', level: 'fix', items: doubts }); }
  const files = changed.files.map((f) => ({ ...f, name: nameOf(f.path, o.workDir) }));
  const last = o.all ? null : newest?.last ?? null;
  const made = waiting(newest);
  return {
    since: changed.since, head: changed.head, onServer: changed.onServer, newest, used,
    state: {
      since: last ? { kind: 'copied', id: last.id, at: last.at, after: await lastChange(o.repoRoot, last.commit) } : { kind: changed.from === 'start' ? 'start' : changed.since ? 'first' : 'none' },
      files, checks, blocked: checks.some((c) => c.level === 'fix'),
      latest: made ? await folderOf(o, made, content(changed.files)) : null,
      token: createHash('sha256').update(JSON.stringify([changed.since, changed.head, newest?.object ?? null, !!o.all, content(changed.files), checks.filter((c) => c.level === 'fix')])).digest('hex'),
    },
  };
}

/** What is missing beside the map, and whether a map file was ever here. What Studio saved last counts too: it may not have gone to the server yet. */
async function aboutMap(o: Where, a: { changed: ChangedFiles; held: ReadonlyMap<string, { oid: string }>; start: ReadonlyMap<string, { oid: string }>; server: OnServer; faults: readonly MapFault[]; /** The commit that the server has, as far as he said. */ copiedAt: string | null; unsaved: string[]; waiting: Check[] }): Promise<Parameters<typeof mapCheck>[1]> {
  const at = await lastChange(o.repoRoot, a.changed.head); const none = new Map<string, { oid: string }>(); const saved = at === null ? none : await filesAt(o.repoRoot, `refs/tags/studio/${at}-after`, [o.workDir]);
  const small = <T,>(m: Iterable<readonly [string, T]>) => new Map([...m].map(([p, v]) => [p.toLowerCase(), v])); const server = small([...a.server].sort(([, x], [, y]) => Number(x.some((v) => v.oid !== null)) - Number(y.some((v) => v.oid !== null)))) /* two spellings: the one that is there counts */, start = small(a.start), last = small(saved); const known = new Map<string, MissingFile['known']>();
  const went = await deletions(o, a.changed.head); // what it held last is its newest version
  for (const p of [...saved.keys(), ...a.start.keys(), ...a.server.keys()]) {
    const k = p.toLowerCase(); const may = server.get(k)?.map((v) => v.oid) ?? (start.has(k) ? [start.get(k)!.oid] : [null]); const there = may.filter((oid) => oid !== null); const mine = went.get(p)?.oid ?? last.get(k)?.oid;
    if (!known.has(p) && (there.length || mine !== undefined)) known.set(p, !there.length ? 'saved' : mine !== undefined && there.some((oid) => oid !== mine) ? 'newer' : there.length < may.length ? 'perhaps' : 'server');
  }
  // What came by hand since the last export and went again is on no list above. Not named: a file that also has a place on those lists, one that lies somewhere else now where nothing is wrong (he moved it there), and what lay where no
  // file of a map belongs, such as a backup that he took away again.
  const since = new Set((await gitText(o.repoRoot, ['rev-list', a.copiedAt === null ? a.changed.head : `${a.copiedAt}..${a.changed.head}`])).split('\n')); const lists = new Set([...known.keys()].map((p) => p.toLowerCase()));
  const named = a.faults.flatMap((f) => (f.kind === 'gone' ? f.about : f.kind === 'extra' || f.kind === 'copy' ? [f.path] : [])).map((d) => `${d.toLowerCase()}/`);
  const homes = new Set<string | null>([...a.start.values(), ...saved.values(), ...[...a.server.values()].flat(), ...[...a.held].filter(([p]) => !named.some((d) => p.toLowerCase().startsWith(d))).map(([, f]) => f)].map((f) => f.oid));
  const came = [...went].filter(([p, w]) => !w.own && since.has(w.commit) && !homes.has(w.oid) && !lists.has(p.toLowerCase()) && !server.has(p.toLowerCase())).map(([p]) => p);
  const odd = mapFaults([...a.start.keys(), ...came], [...a.start.keys()], o.workDir).filter((f) => f.kind === 'extra' || f.kind === 'copy' || f.kind === 'loose').map((f) => f.path.toLowerCase());
  for (const p of came) if (!odd.some((d) => p.toLowerCase() === d || p.toLowerCase().startsWith(`${d}/`))) known.set(p, 'saved');
  const ever = new Set<string>(); for (const f of a.faults) if (f.kind === 'missing' && (await gitText(o.repoRoot, ['log', '-1', '--format=%H', a.changed.head, '--', `:(literal,icase)${f.path}`])).trim()) { ever.add(f.path.toLowerCase()); if (![...known.keys()].some((p) => p.toLowerCase() === f.path.toLowerCase())) known.set(f.path, 'saved'); }
  return { missing: missingFiles(known, a.held.keys(), [...went].filter(([, w]) => w.own).map(([p]) => p), o.workDir), ever, unsaved: a.unsaved, waiting: a.waiting };
}

/** When each file went that was ever deleted, the last time, and whether a save or a restore of Studio did it (`own`): then it is gone on purpose. `oid`: what it held. */
async function deletions(o: Where, head: string): Promise<Map<string, { commit: string; own: boolean; oid: string }>> {
  const tags = await gitText(o.repoRoot, ['for-each-ref', '--format=%(objectname) %(*objectname)', 'refs/tags/studio']); const studios = new Set(tags.split(/\s+/).filter(Boolean));
  const log = await gitText(o.repoRoot, ['log', '--no-renames', '--diff-filter=D', '--raw', '--no-abbrev', '-z', '--format=%x01%H', head, '--', `:(literal)${o.workDir}`]); const last = new Map<string, { commit: string; own: boolean; oid: string }>();
  for (const part of log.split('\x01').slice(1)) { const at = part.slice(0, part.search(/[^0-9a-f]/)); for (const [, oid, p] of part.matchAll(/:\d+ \d+ ([0-9a-f]+) [0-9a-f]+ D\0([^\0]+)/g)) if (!last.has(p!)) last.set(p!, { commit: at, own: studios.has(at), oid: oid! }); }
  return last;
}

/** Words that the screen goes by too (ui/src/export/model.ts). */
const UNSAVED = 'It was changed and that is not saved in Git. Put it back, delete it if it is a leftover, or save it in Git yourself.';
const PASSED = `Git was told to ignore this file, so Studio cannot compare it, save it or copy it. If it is a leftover, delete it or move it out. ${WHY_IGNORED}`;

/**
 * The folder is made from the copies in Git, so each of those must be the file in the working copy, byte for byte. Git can call a file unchanged while its own copy is different:
 * a setting in a .gitattributes file makes it change the line endings (Codex X-1 of 23 Dec). So the bytes themselves are compared, every time.
 */
async function otherBytes(repoRoot: string, files: Pick<ChangedFile, 'path' | 'source' | 'oid'>[]): Promise<CheckItem[]> {
  const out: CheckItem[] = [];
  for (const { path: place, source: path = place, oid } of files) {
    if (oid === null) continue;
    try { if (gitBlobOid(await readPatiently(join(repoRoot, path))) !== oid) out.push({ path, detail: 'The copy of this file in Git is not the same as the file itself. Usually a setting in a file named .gitattributes makes Git change the line endings.' }); }
    catch (e) { out.push({ path, detail: `Not compared: Studio could not read this file just now (${(e as NodeJS.ErrnoException).code ?? (e as Error).message}).` }); }
  }
  return out;
}

/**
 * "Delete it on the server" is said only about a file that is proven gone from the working copy. Git can have lost sight of a file that is still there: one it was told to
 * ignore looks deleted in its history, and nothing else shows it (Codex X-2 of 24 Dec). Every folder on the way is read for the exact name, because Windows opens a file under
 * any capitals: a file that only got other capitals, and is on the list under its new name, is not a deletion of that file (the screen has the owner delete first, then copy).
 * `elsewhere`: files Git has that go to another place on the server, so that the list does not name them where they lie.
 */
async function notGone(repoRoot: string, files: ChangedFile[], elsewhere: readonly string[] = []): Promise<CheckItem[]> {
  const out: CheckItem[] = [];
  const exact = new Set([...files.filter((f) => f.oid !== null && !f.source).map((f) => f.path), ...elsewhere]); const copied = [...exact];
  const folders = new Map<string, Promise<string[] | null>>();
  const namesIn = (dir: string) => { let n = folders.get(dir); if (!n) folders.set(dir, n = patiently(() => readdir(join(repoRoot, dir))).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null; throw e; })); return n; };
  /** Every path on the disk that is `path`, or is it but for the capitals. */
  const onDisk = async (path: string): Promise<string[]> => {
    let at = [''];
    for (const part of path.split('/')) {
      const next: string[] = [];
      for (const dir of at) for (const name of (await namesIn(dir)) ?? []) if (name.toLowerCase() === part.toLowerCase()) next.push(dir ? `${dir}/${name}` : name);
      at = next;
    }
    return at;
  };
  /** What is on the disk under this name, less the files on the list that have it now. A folder can keep its old capitals on Windows, so those are counted, not compared letter by letter. */
  const still = async (path: string): Promise<string[]> => {
    const found = await onDisk(path); const now = copied.filter((p) => p.toLowerCase() === path.toLowerCase()).length;
    if (found.length <= now) return [];
    const others = found.filter((p) => !exact.has(p));
    return others.length ? others : found;
  };
  let waited = false;
  for (const { path } of files.filter((f) => f.oid === null)) {
    try {
      let found = await still(path);
      // Windows can list a file for a moment after it was deleted, while another program holds it: looked at once more
      if (found.length && !waited) { waited = true; await new Promise((r) => setTimeout(r, 300)); folders.clear(); found = await still(path); }
      if (found.length) out.push({ path, detail: `Git says this file was deleted, but it is still in your working copy${found.includes(path) ? '' : ` as ${found.join(' and ')}`}. Git was probably told not to look at it.` });
    } catch (e) { out.push({ path, detail: `Studio could not look whether this file is really gone (${(e as NodeJS.ErrnoException).code ?? (e as Error).message}).` }); }
  }
  return out;
}

async function folderOf(o: Where, made: Mark, now: string): Promise<ExportFolder> {
  const held = made.files.map(([path, oid]) => ({ path, name: nameOf(path, o.workDir), oid }));
  const folder = join(resolve(o.repoRoot), EXPORT_DIR, made.id);
  const copies = held.flatMap((f) => (f.oid === null ? [] : [{ name: f.name, oid: f.oid }]));
  return { id: made.id, folder, at: made.at, ...(await folderState(folder, copies)), current: JSON.stringify(made.files) === now, files: copies.length, deletes: held.filter((f) => f.oid === null).map((f) => f.name) };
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
      for (const e of await patiently(() => readdir(dir, { withFileTypes: true }))) {
        if (e.isDirectory()) await walk(join(dir, e.name), `${at}${e.name}/`); else there.set(at + e.name, e.isFile());
      }
    };
    await walk(folder, '');
    // to Windows two folders that differ in capitals only are one, and it keeps the first name: so names are compared without them
    const under = new Map([...there.keys()].map((n) => [n.toLowerCase(), n])); const problems: string[] = [];
    for (const { name: asked, oid } of held) {
      const name = there.has(asked) ? asked : under.get(asked.toLowerCase()) ?? asked; const plain = there.get(name);
      if (plain === undefined) problems.push(`${name} is missing`);
      else if (!plain || gitBlobOid(await readPatiently(join(folder, ...name.split('/')))) !== oid) problems.push(`${name} is not the same any more`);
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

/** Makes the next export folder. `notCopied`: the folder still waiting, about which the owner answered "No, or only part of it". It appears under its own name only when every file in it was read back and is the same; a failed run removes what it made. */
export async function makeExport(o: Where & { all?: boolean; token: string; notCopied?: string }): Promise<string> {
  const { state, since, head, onServer, newest, used } = await look(o);
  if (state.token !== o.token) throw new BatchError('plan-changed', 'The files changed after this list was made, so no folder was made. Look at the new list, then make the folder.');
  if (state.blocked) {
    const why = state.checks.filter((c) => c.level === 'fix').flatMap((c) => c.items);
    throw new BatchError('export-blocked', `No folder was made. Put this right first: ${why.slice(0, 5).map((i) => `${i.path} (${i.detail})`).join('; ')}${why.length > 5 ? `; and ${why.length - 5} more` : ''}`);
  }
  // only now: while a "Fix" line stands, a file that was changed outside Studio is on no list, and an empty list does not mean that nothing changed (F-481)
  if (!since || !state.files.length) throw new BatchError('nothing-to-export', 'There is nothing to copy: no server file has changed.');
  // once there is a newer folder, this one can no longer be marked: so the owner is asked first (Codex X-7)
  const open = waiting(newest);
  if (open && o.notCopied !== open.id) throw new BatchError('answer-needed', `Did you copy ${open.id} to your server? Studio has to know before it makes another folder. No folder was made.`);
  const base = await exportBase(o.repoRoot);
  const id = `E-${pad(Math.max(0, ...used, ...(await readdir(base)).flatMap((f) => { const m = /^E-(\d{4,})/i.exec(f); return m ? [Number(m[1])] : []; })) + 1)}`;
  const part = join(base, `${id}.part`);
  const done = join(base, id);
  await mkdir(part); // fails when anything has that name: from here on the folder is this run's own
  let writeFault: unknown = null; let mark: string | null = null;
  try {
    const copy = state.files.filter((f) => f.change !== 'delete');
    await gitCatBlobs(o.repoRoot, copy.map((f) => f.oid!), async (_oid, i, data) => {
      try { await writeCopy(join(part, ...copy[i]!.name.split('/')), data); } catch (e) { writeFault = e; throw e; }
    });
    // the folder as a whole, read back from the disk: these files, nothing else, and each as Git has it; and nothing was saved meanwhile, so the list he saw is still the list
    const whole = await folderState(part, copy.map((f) => ({ name: f.name, oid: f.oid! }))); if (whole.state !== 'complete' && !(whole.state === 'gone' && !copy.length)) throw new BatchError('export-failed', `The export folder was not right when it was read back (${whole.problems.slice(0, 3).join('; ') || 'it is gone'}), so it was removed. Your working copy was not changed. Try again.`);
    if ((await gitText(o.repoRoot, ['rev-parse', '--verify', 'HEAD^{commit}'])).trim() !== head) throw new BatchError('plan-changed', 'Something was saved while the folder was being made, so no folder was made. Look at the new list, then make the folder.');
    // first the mark, then the folder's own name: a crash in between leaves a folder Studio asks about, never one the owner can copy and Studio does not know of
    mark = await writeMark(o.repoRoot, head, { v: 1, id, kind: 'made', at: new Date().toISOString(), files: state.files.map((f) => [f.path, f.oid]), server: noted(onServer), last: newest?.last ?? null });
    await renamePatiently(part, done);
    return id;
  } catch (e) {
    // a copy that could not be written is not a Git fault, though it surfaced while reading from Git
    const why = writeFault ?? e;
    if (mark) for (const p of PLACES) await git(o.repoRoot, ['update-ref', '-d', `${p}/${id}-made`, mark]).catch(() => {}); // only this run's own; if one stays, Studio asks about that folder: safe
    await rm(part, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
    if (why instanceof BatchError && why.code !== 'git-failed') throw why;
    throw new BatchError('export-failed', `The export folder could not be made (${inWords(why, o.repoRoot)}). Your working copy was not changed. Try again. ${LOCKED} Otherwise, check that the disk is not full and that antivirus is not blocking the folder.`);
  }
}

/** "I've copied them": what this folder held is now on the server. Only the newest folder still waiting can be marked. */
export async function markCopied(o: Where & { id: string }): Promise<void> {
  const made = waiting((await readMarks(o.repoRoot)).newest);
  if (made?.id !== o.id) throw new BatchError('plan-changed', `${o.id} is not the newest export folder, or it is already marked as copied. Look at the list again.`);
  const at = new Date().toISOString(); const server = known(made);
  for (const [path, oid] of made.files) server.set(path, [{ oid, commit: made.commit }]);
  await writeMark(o.repoRoot, made.commit, { v: 1, id: made.id, kind: 'copied', at, files: made.files, server: noted(server), last: { id: made.id, at, commit: made.commit } }).catch((e) => {
    throw new BatchError('export-failed', `Studio could not write down that ${made.id} was copied (${inWords(e, o.repoRoot)}). Try again. ${LOCKED}`);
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
const readPatiently = (full: string): Promise<Buffer> => patiently(() => readFile(full));
/** Another program can hold a file or a folder for a moment. */
async function patiently<T>(look: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await look(); }
    catch (e) { if (i >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e; }
    await new Promise((r) => setTimeout(r, 200));
  }
}
/** Windows can refuse a rename for a moment while antivirus looks at the new files. */
async function renamePatiently(from: string, to: string): Promise<void> {
  for (let i = 0; ; i++) {
    try { return await rename(from, to); }
    catch (e) { if (i >= 32 || !['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e; }
    await new Promise((r) => setTimeout(r, 300));
  }
}
