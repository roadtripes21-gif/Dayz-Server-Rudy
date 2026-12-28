// Which loot file belongs at each place that cfgeconomycore.xml names, and whether that is certain. The Loot files screen, the proposals, Export and the list of files to delete all ask here, so that no two
// of them can answer it differently (docs/records/milestone-2/loot-files.md, R-7 to R-10). Read only.
import { posix } from 'node:path';
import { lineKey, lootFiles, LOOT_FOLDER, parseEconomyCore, type EconomyCore, type LootFileIn, type LootNow } from '@studio/core';
import { classify } from '../api/workspace';
import { filesAt } from '../batch/changes';
import { git, gitCatBlobs, gitText, noAnswer } from '../batch/git';
import { modOfFile } from '../sorting/read';

const low = (s: string) => s.toLowerCase(); const CORE_FILE = 'cfgeconomycore.xml';
/** Mixed line endings stop Studio from changing a file, not from reading it: they are made the same in a copy, in memory. */
export const evenEndings = (buf: Uint8Array): Uint8Array => Buffer.from(Buffer.from(buf).toString('latin1').replace(/\r\n?/g, '\n'), 'latin1');

/** What the path of a loot file says about it. */
export function whereItLies(path: string, mission: string): Pick<LootFileIn, 'path' | 'mod' | 'inMission' | 'inside' | 'base'> {
  const inMission = path.startsWith(`${mission}/`) ? path.slice(mission.length + 1) : null; const parts = path.split('/'); const at = parts.findIndex((p) => low(p) === 'mods');
  return { path, mod: modOfFile(path, mission), inMission, inside: inMission === null && at >= 0 && parts.length > at + 2 ? parts.slice(at + 2, -1) : [], base: inMission !== null && low(inMission) === 'db/types.xml' };
}
/** The loot files among these paths, as far as their paths tell. */
export const lootAmong = (listed: readonly string[], mission: string): LootFileIn[] => listed.filter((p) => classify(p) === 'types').map((p) => ({ ...whereItLies(p, mission), entries: null, strange: [] }));

/** Each cfgeconomycore.xml the game reads. Only the one in a mission folder: a mod can bring an example of its own, also with the folders of a mission around it. */
export function missionCores(listed: readonly string[], workDir: string): string[] {
  const root = `${workDir.replace(/\/+$/, '')}/`; const there = new Set(listed.map(low));
  return listed.filter((p) => {
    if (low(posix.basename(p)) !== CORE_FILE || !p.startsWith(root)) return false; const rel = p.slice(root.length);
    return /^mpmissions\/[^/]+\/[^/]+$/i.test(rel) || (there.has(low(`${posix.dirname(p)}/cfglimitsdefinition.xml`)) && !/^mods\//i.test(rel));
  });
}

/** One set of files that all lie together: those on the disk, or those of one commit. */
export interface View { listed: readonly string[]; /** On the disk, and Git was told to pass over them: Export copies what Git holds, so not these. */ passed?: ReadonlySet<string> }

/** The answer for one cfgeconomycore.xml. `files`: the loot files, with what is in them where that is known. */
export async function whereLootLies(repoRoot: string, workDir: string, core: string, doc: Pick<EconomyCore, 'lines'> | null, view: View, files?: readonly LootFileIn[]): Promise<LootNow> {
  const mission = posix.dirname(core); const loot = files ?? lootAmong(view.listed, mission);
  const all = view.listed.map((path) => ({ path, inMission: path.startsWith(`${mission}/`) ? path.slice(mission.length + 1) : null, passed: view.passed?.has(path) ?? false }));
  const now = lootFiles(doc, loot, all); const open = new Map(now.lines.flatMap((l) => (l.how === 'planned' ? [[lineKey(l.folder, l.file)!, l.path!] as const] : [])));
  const was = await othersBefore(repoRoot, workDir, core, open); return was.size ? lootFiles(doc, loot, all, was) : now;
}

/** What one commit changed, by path. Null = no such file on that side. */
type Step = { path: string; before: string | null; after: string | null }[];
interface Past {
  head: string; now: ReadonlyMap<string, string>; /** Every commit, each before its parents. */ commits: ReadonlyMap<string, { parents: string[] }>; /** Of the commits with one parent or none. */ steps: ReadonlyMap<string, Step>;
  /** A restore -> the point it went back to; more than one where that cannot be told any more. */ restored: ReadonlyMap<string, readonly string[]>; /** From one parent of a commit that joins two histories, asked when it is needed. */ joined(parent: string, at: string): Promise<Step>;
}
/** An answer of Git that cannot be the whole one. Nothing is concluded from it: with a part of the history gone a line could count as new, and as approved for the file that is there now. */
const notWhole = (what: string) => noAnswer(['log'], { code: 0, stdout: Buffer.alloc(0), stderr: what });
/** Commits never change, so what was read of them stays true as long as the newest one is the same. Only the last working copy asked about is kept. */
let kept: { key: string; past: Past } | null = null;
async function pastOf(repoRoot: string, workDir: string): Promise<Past> {
  const head = (await gitText(repoRoot, ['rev-parse', '--verify', 'HEAD^{commit}'])).trim(); const key = `${repoRoot}\0${workDir}`; if (kept?.key === key && kept.past.head === head) return kept.past;
  const now = new Map([...(await filesAt(repoRoot, head, [workDir]))].map(([p, f]) => [p, f.oid])); const place = `:(literal)${workDir}`; const raw = ['--raw', '--no-abbrev', '--no-renames', '-z']; const log = ['log', '--no-show-signature', '-z'];
  const all = (await gitText(repoRoot, [...log, '--topo-order', '--format=%H %P%n%s', head])).split('\0').filter(Boolean).map((c, order) => { const [line = '', name = ''] = c.split('\n'); const [oid = '', ...parents] = line.trim().split(' '); return { oid, parents, order, to: /^Studio R-\d+: rolled back to (\S+)$/.exec(name)?.[1] }; });
  const commits = new Map(all.map((c) => [c.oid, c])); if (!commits.has(head) || all.some((c) => c.parents.some((p) => !commits.has(p)))) throw notWhole('a commit is missing from the answer');
  const steps = new Map((await gitText(repoRoot, ['-c', 'log.showRoot=true', '-c', 'log.follow=false', ...log, '--topo-order', '--full-history', '--sparse', '--no-merges', ...raw, '--format=%x01%H', head, '--', place])).split('\x01').filter(Boolean).map((c) => { const [oid = '', ...rest] = c.split('\0'); return [oid, stepOf(rest)]; })); if (all.some((c) => c.parents.length < 2 && !steps.has(c.oid))) throw notWhole('the changes of a commit are missing from the answer');
  // a restore brings back everything as it was at a point, so also what each line was for: looking back, the history goes on there (F-575). Only where the files of the two are really the same
  const restored = new Map<string, string[]>(); const back = all.filter((c) => c.to !== undefined);
  if (back.length) {
    const tags = new Map((await gitText(repoRoot, ['for-each-ref', '--format=%(refname:short) %(objectname) %(*objectname)', 'refs/tags'])).split('\n').map((l) => l.trim().split(' ')).map(([name, oid, of]) => [name!, of ?? oid!]));
    const said = (await git(repoRoot, ['cat-file', '--batch-check'], { input: all.map((c) => `${c.oid}:${workDir}\n`).join('') })).stdout.toString('utf8').split('\n').filter(Boolean); if (said.length !== all.length) throw notWhole('the folders of some commits are missing from the answer');
    const files = all.map((_, i) => /^([0-9a-f]{40,64}) tree \d+$/.exec(said[i]!)?.[1] ?? null);
    for (const c of back) {
      const mine = files[c.order]; if (mine === null || mine === undefined) throw notWhole(`no folder for ${c.oid}`); const point = commits.get(tags.get(c.to!) ?? c.to!);
      // with its saved point gone it can be each earlier moment with the very same files; with none, something else was changed by hand in that commit, and it counts as an ordinary one
      const to = point && point.order > c.order && files[point.order] === mine ? [point] : all.filter((o) => o.order > c.order && files[o.order] === mine); if (to.length) restored.set(c.oid, to.map((o) => o.oid));
    }
  }
  const asked = new Map<string, Step>(); const joined = async (parent: string, at: string) => { const k = `${parent} ${at}`; const step = asked.get(k) ?? stepOf((await gitText(repoRoot, ['diff-tree', '-r', ...raw, parent, at, '--', place])).split('\0')); asked.set(k, step); return step; };
  const past: Past = { head, now, commits, steps, restored, joined }; kept = { key, past }; return past;
}
/** As Git lists it: a line that begins with a colon, then the path. */
function stepOf(t: string[]): Step {
  const step: Step = []; const oid = (o: string) => (/^0+$/.test(o) ? null : o); const all = t.filter((x) => x.trim());
  for (let i = 0; i < all.length; i += 2) { const m = /^\s*:\d+ \d+ ([0-9a-f]+) ([0-9a-f]+) [A-Z]\d*$/.exec(all[i]!); if (!m || all[i + 1] === undefined) throw notWhole('a change was cut short'); step.push({ path: all[i + 1]!, before: oid(m[1]!), after: oid(m[2]!) }); }
  return step;
}
/** The files as they were before a step. Each must be as the step left it: if not, a step is missing. */
function takeBack(at: Map<string, string>, step: Step): void {
  for (const f of step) { if ((at.get(f.path) ?? null) !== f.after) throw notWhole(`a change of ${f.path} is missing`); if (f.before === null) at.delete(f.path); else at.set(f.path, f.before); }
}

/**
 * A line is for the file it was approved for. The place has the mod's name made safe, so another mod can get the very same one ("Demo Gear" and "Demo-Gear"), and a file that lay in the place itself leaves it to
 * the mod's when it goes. So for each line that now means a mod's file (`open`: its key and that file) Studio looks back through its own history, for as long as that line has been there without a break. The line
 * is for the first file that was at its place then, and from the moment somebody put a file in the place itself for that one. The answer holds the lines that are for another file than the one there now. Taking
 * the line out and putting it back makes a new line, for the file that is there then. Other capitals make no other file.
 * A mission folder that got another name, or that was copied, keeps what its lines were for: where its cfgeconomycore.xml is not there yet, Studio goes on with one that has those lines, or further back until there
 * is one. Where two histories were joined by hand it goes on, for each line, in the first of them that has the line. Where it cannot be told which point a restore went back to, it looks from each: one that says
 * another file is enough.
 */
async function othersBefore(repoRoot: string, workDir: string, core: string, open: ReadonlyMap<string, string>): Promise<Map<string, string>> {
  try { return await lookBack(repoRoot, workDir, core, open); } catch (e) { kept = null; throw e; } // what was read can be the reason: the next time Git is asked again
}
async function lookBack(repoRoot: string, workDir: string, core: string, open: ReadonlyMap<string, string>): Promise<Map<string, string>> {
  if (!open.size) return new Map(); const other = new Map<string, string>(); const past = await pastOf(repoRoot, workDir); const isCore = (p: string) => low(posix.basename(p)) === CORE_FILE;
  const docs = new Map<string, EconomyCore>(); const read = async (oids: (string | null)[]) => { const more = [...new Set(oids)].filter((o): o is string => o !== null && !docs.has(o)); if (more.length) await gitCatBlobs(repoRoot, more, async (oid, _i, data) => { docs.set(oid, parseEconomyCore(evenEndings(data))); }); };
  const coresOf = (step: Step) => step.filter((f) => isCore(f.path)).flatMap((f) => [f.before, f.after]);
  await read([...[...past.now].filter(([p]) => isCore(p)).map(([, oid]) => oid), ...[...past.steps.values()].flatMap(coresOf)]);
  type Then = { at: Map<string, string>; mission: string; left: Set<string>; /** Line -> the file it is for, as far as is known. */ owner: Map<string, string> };
  const copyOf = (t: Then, keys: Iterable<string>): Then => { const left = new Set(keys); return { at: new Map(t.at), mission: t.mission, left, owner: new Map([...t.owner].filter(([key]) => left.has(key))) }; };
  /** The cfgeconomycore.xml to go by, and the lines it has. Null: it says nothing about them, because it was away or damaged for a while. */
  const named = ({ at, mission, left }: Then): { mission: string; doc: EconomyCore; keys: Set<string | null> } | null => {
    const paths = [...at.keys()].filter(isCore); const same = paths.find((p) => low(posix.dirname(p)) === low(mission));
    const all = (same === undefined ? missionCores([...at.keys()], workDir) : [same]).map((p) => { const doc = docs.get(at.get(p)!)!; const keys = new Set(doc.lines.map((l) => lineKey(l.folder, l.file))); return { mission: posix.dirname(p), doc, keys, holds: [...left].filter((k) => keys.has(k)).length }; });
    const best = all.filter((c) => c.doc.ok && (same !== undefined || c.holds > 0)).sort((a, b) => b.holds - a.holds)[0]; return best ?? null;
  };
  /** Who is at the place of each line. */
  const look = (then: Then): void => {
    const { at, left, owner } = then; const c = named(then); if (!c) return; const mission = (then.mission = c.mission); for (const key of left) if (!c.keys.has(key)) left.delete(key); if (!left.size) return;
    const listed = [...at.keys()].map((p) => (low(p).startsWith(low(`${mission}/`)) ? mission + p.slice(mission.length) : p)).sort(); // the folder can have had other capitals
    const was = lootFiles(c.doc, lootAmong(listed, mission), listed.map((p) => ({ path: p, inMission: p.startsWith(`${mission}/`) ? p.slice(mission.length + 1) : null })));
    for (const l of was.lines) { const key = lineKey(l.folder, l.file); if (key === null || !left.has(key) || l.path === null || (l.how !== 'here' && l.how !== 'planned')) continue; owner.set(key, l.path); if (l.how === 'here') left.delete(key); } // the oldest one is set last
  };
  const matters = (step: Step, mission: string) => step.some((f) => isCore(f.path) || ((f.before === null || f.after === null) && (classify(f.path) === 'types' || low(f.path).startsWith(low(`${mission}/${LOOT_FOLDER}/`)))));
  const todo: { oid: string; then: Then }[] = [{ oid: past.head, then: { at: new Map(past.now), mission: posix.dirname(core), left: new Set(open.keys()), owner: new Map() } }]; look(todo[0]!.then); const been = new Set<string>();
  for (let one = todo.pop(); one; one = todo.pop()) {
    let { oid } = one; const { then } = one;
    while (then.left.size) {
      const points = past.restored.get(oid); const { parents } = past.commits.get(oid)!;
      if (points || parents.length > 1) { const same = JSON.stringify([oid, then.mission, [...then.left].sort(), [...then.owner].sort()]); if (been.has(same)) break; been.add(same); } // looked at already, with the very same question
      if (points) { for (const point of points.slice(1)) todo.push({ oid: point, then: copyOf(then, then.left) }); oid = points[0]!; continue; }
      if (parents.length > 1) {
        const silent: [string, Then][] = []; const goOn = (parent: string, before: Then, keys: string[]) => { if (!keys.length) return; const next = copyOf(before, keys); look(next); todo.push({ oid: parent, then: next }); };
        for (const parent of parents) {
          const step = await past.joined(parent, oid); await read(coresOf(step)); const before = copyOf(then, then.left); takeBack(before.at, step); const c = named(before); if (!c) { silent.push([parent, before]); continue; }
          const keys = [...then.left].filter((key) => c.keys.has(key)); goOn(parent, before, keys); for (const key of keys) { then.left.delete(key); then.owner.delete(key); }
        }
        for (const [parent, before] of silent) goOn(parent, before, [...then.left]); // its cfgeconomycore.xml was away just then: further back there can be one
        break; // a line that none of them has is new here
      }
      const step = past.steps.get(oid)!; takeBack(then.at, step); if (!parents.length) { if (then.at.size) throw notWhole('the first changes are missing'); break; }
      if (matters(step, then.mission)) look(then); oid = parents[0]!;
    }
    for (const [key, path] of then.owner) if (low(path) !== low(open.get(key)!)) other.set(key, path);
  }
  return other;
}
