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

/** One saved step back: what a commit changed, by path. Null = no such file on that side. */
type Step = { path: string; before: string | null; after: string | null }[];
interface Past { head: string; now: ReadonlyMap<string, string>; /** The newest first, without what a restore undid. */ steps: Step[] }
/** Commits never change, so what was read of them stays true as long as the newest one is the same. Only the last working copy asked about is kept. */
let kept: { key: string; past: Past } | null = null;
async function pastOf(repoRoot: string, workDir: string): Promise<Past> {
  const head = (await gitText(repoRoot, ['rev-parse', '--verify', 'HEAD^{commit}'])).trim(); const key = `${repoRoot}\0${workDir}`; if (kept?.key === key && kept.past.head === head) return kept.past;
  const now = new Map([...(await filesAt(repoRoot, head, [workDir]))].map(([p, f]) => [p, f.oid])); const place = `:(literal)${workDir}`; const raw = ['--raw', '--no-abbrev', '--no-renames', '-z'];
  const commits = new Map((await gitText(repoRoot, ['log', '-z', '--format=%H %P%n%s', head])).split('\0').filter(Boolean).map((c) => { const [line = '', to = ''] = c.split('\n'); const [oid = '', ...parents] = line.trim().split(' '); return [oid, { parents, to: /^Studio R-\d+: rolled back to (\S+)$/.exec(to)?.[1] }]; }));
  const changed = new Map((await gitText(repoRoot, ['-c', 'log.showRoot=true', 'log', '--no-merges', ...raw, '--format=%x01%H', head, '--', place])).split('\x01').filter(Boolean).map((c) => { const [oid = '', ...rest] = c.split('\0'); return [oid, stepOf(rest)]; }));
  const tags = new Map((await gitText(repoRoot, ['for-each-ref', '--format=%(refname:short) %(objectname) %(*objectname)', 'refs/tags'])).split('\n').map((l) => l.trim().split(' ')).map(([name, oid, of]) => [name!, of ?? oid!]));
  const files = async (oid: string) => (await git(repoRoot, ['rev-parse', '--verify', '--quiet', `${oid}:${workDir}`], { allowFail: true })).stdout.toString('utf8').trim();
  const cores = async (oid: string) => JSON.stringify([...(await filesAt(repoRoot, oid, [workDir]))].filter(([p]) => low(posix.basename(p)) === CORE_FILE).map(([p, f]) => [p, f.oid]).sort());
  const steps: Step[] = []; const seen = new Set<string>();
  for (let at: string | undefined = head; at !== undefined && !seen.has(at);) {
    seen.add(at); const commit = commits.get(at); if (!commit) throw noAnswer(['log'], { code: 0, stdout: Buffer.alloc(0), stderr: `no commit ${at} in the answer` });
    // a restore brings back everything as it was at a point, so also what each line was for: the history goes on there (F-575). Only where the files of the two are really the same
    const point: string | undefined = commit.to === undefined ? undefined : tags.get(commit.to) ?? commit.to; if (point !== undefined && commits.has(point) && !seen.has(point) && (await files(at)) === (await files(point))) { at = point; continue; }
    if (commit.parents.length < 2) { steps.push(changed.get(at) ?? []); at = commit.parents[0]; continue; }
    // two histories that were joined by hand: the one that cfgeconomycore.xml came from says what its lines were for
    const mine = await cores(at); let from = commit.parents[0]!; for (const p of commit.parents) if ((await cores(p)) === mine) { from = p; break; }
    steps.push(stepOf((await gitText(repoRoot, ['diff-tree', '-r', ...raw, from, at, '--', place])).split('\0'))); at = from;
  }
  const past = { head, now, steps }; kept = { key, past }; return past;
}
/** What one commit changed, as Git lists it: a line that begins with a colon, then the path. */
function stepOf(t: string[]): Step {
  const step: Step = []; const oid = (o: string) => (/^0+$/.test(o) ? null : o); const all = t.filter((x) => x.trim());
  for (let i = 0; i < all.length; i += 2) { const m = /^\s*:\d+ \d+ ([0-9a-f]+) ([0-9a-f]+) [A-Z]\d*$/.exec(all[i]!); if (!m || all[i + 1] === undefined) throw noAnswer(['log'], { code: 0, stdout: Buffer.alloc(0), stderr: 'the answer was cut short' }); step.push({ path: all[i + 1]!, before: oid(m[1]!), after: oid(m[2]!) }); }
  return step;
}

/**
 * A line is for the file it was approved for. The place has the mod's name made safe, so another mod can get the very same one ("Demo Gear" and "Demo-Gear"), and a file that lay in the place itself leaves it to
 * the mod's when it goes. So for each line that now means a mod's file (`open`: its key and that file) Studio looks back through its own history, for as long as that line has been there without a break. The line
 * is for the first file that was at its place then, and from the moment somebody put a file in the place itself for that one. The answer holds the lines that are for another file than the one there now. Taking
 * the line out and putting it back makes a new line, for the file that is there then. Other capitals make no other file.
 * A mission folder that got another name, or that was copied, keeps what its lines were for: where cfgeconomycore.xml is not there yet, Studio goes on with the one that has those lines.
 */
async function othersBefore(repoRoot: string, workDir: string, core: string, open: ReadonlyMap<string, string>): Promise<Map<string, string>> {
  if (!open.size) return new Map(); const owner = new Map<string, string>(); const left = new Set(open.keys()); const { now, steps } = await pastOf(repoRoot, workDir); let mission = posix.dirname(core); /** The mission folder can have had other capitals. */ const inNow = (p: string) => (low(p).startsWith(low(`${mission}/`)) ? mission + p.slice(mission.length) : p); const isCore = (p: string) => low(posix.basename(p)) === CORE_FILE;
  const oids = [...new Set([...[...now].filter(([p]) => isCore(p)).map(([, oid]) => oid), ...steps.flatMap((s) => s.filter((f) => isCore(f.path)).flatMap((f) => [f.before, f.after]))].filter((o): o is string => o !== null))];
  const docs = new Map<string, EconomyCore>(); await gitCatBlobs(repoRoot, oids, async (oid, _i, data) => { docs.set(oid, parseEconomyCore(evenEndings(data))); });
  const at = new Map(now);
  const look = () => {
    const same = (p: string) => isCore(p) && low(posix.dirname(p)) === low(mission); const all = [...at.keys()].some(same) ? [...at.keys()].filter(same) : missionCores([...at.keys()], workDir); if (!all.length) return; // a moment between two names
    const holds = (p: string) => { const doc = docs.get(at.get(p)!)!; const keys = new Set(doc.lines.map((l) => lineKey(l.folder, l.file))); return [...left].filter((k) => keys.has(k)).length; };
    const path = all.length > 1 ? all.sort((a, b) => holds(b) - holds(a))[0]! : all[0]!; mission = posix.dirname(path);
    const doc = docs.get(at.get(path)!)!; if (!doc.ok) return; // it was damaged for a while: that says nothing about the line
    const there = new Set(doc.lines.map((l) => lineKey(l.folder, l.file))); for (const key of left) if (!there.has(key)) left.delete(key); if (!left.size) return;
    const listed = [...at.keys()].map(inNow).sort(); const then = lootFiles(doc, lootAmong(listed, mission), listed.map((p) => ({ path: p, inMission: p.startsWith(`${mission}/`) ? p.slice(mission.length + 1) : null })));
    for (const l of then.lines) { const key = lineKey(l.folder, l.file); if (key === null || !left.has(key) || l.path === null || (l.how !== 'here' && l.how !== 'planned')) continue; owner.set(key, l.path); if (l.how === 'here') left.delete(key); } // the oldest one is set last
  };
  look();
  for (const step of steps) {
    if (!left.size) break; for (const f of step) if (f.before === null) at.delete(f.path); else at.set(f.path, f.before);
    if (step.some((f) => isCore(f.path) || ((f.before === null || f.after === null) && (classify(f.path) === 'types' || low(f.path).startsWith(low(`${mission}/${LOOT_FOLDER}/`)))))) look();
  }
  return new Map([...owner].filter(([key, path]) => low(path) !== low(open.get(key)!)));
}
