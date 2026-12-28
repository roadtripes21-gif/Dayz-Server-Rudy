// Which loot file belongs at each place that cfgeconomycore.xml names, and whether that is certain. The Loot files screen, the proposals, Export and the list of files to delete all ask here, so that no two
// of them can answer it differently (docs/records/milestone-2/loot-files.md, R-7 to R-10). Read only.
import { posix } from 'node:path';
import { lineKey, lootFiles, LOOT_FOLDER, parseEconomyCore, type EconomyCore, type LootFileIn, type LootNow } from '@studio/core';
import { classify } from '../api/workspace';
import { filesAt } from '../batch/changes';
import { gitCatBlobs, gitText } from '../batch/git';
import { modOfFile } from '../sorting/read';

const low = (s: string) => s.toLowerCase();
/** Mixed line endings stop Studio from changing a file, not from reading it: they are made the same in a copy, in memory. */
export const evenEndings = (buf: Uint8Array): Uint8Array => Buffer.from(Buffer.from(buf).toString('latin1').replace(/\r\n?/g, '\n'), 'latin1');

/** What the path of a loot file says about it. */
export function whereItLies(path: string, mission: string): Pick<LootFileIn, 'path' | 'mod' | 'inMission' | 'inside' | 'base'> {
  const inMission = path.startsWith(`${mission}/`) ? path.slice(mission.length + 1) : null; const parts = path.split('/'); const at = parts.findIndex((p) => low(p) === 'mods');
  return { path, mod: modOfFile(path, mission), inMission, inside: inMission === null && at >= 0 && parts.length > at + 2 ? parts.slice(at + 2, -1) : [], base: inMission !== null && low(inMission) === 'db/types.xml' };
}
/** The loot files among these paths, as far as their paths tell. */
export const lootAmong = (listed: readonly string[], mission: string): LootFileIn[] => listed.filter((p) => classify(p) === 'types').map((p) => ({ ...whereItLies(p, mission), entries: null, strange: [] }));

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
/**
 * A restore brings back everything as it was at a point, so also what each line was for. Looking back from it, the history goes on at that point: the restore and what it undid never were (F-575). Only
 * where the files of the two are really the same, so a commit that only has such a name changes nothing.
 */
async function undoneSteps(repoRoot: string, workDir: string, head: string): Promise<Set<string>> {
  const all = (await gitText(repoRoot, ['log', '--first-parent', '-z', '--format=%H %s', head])).split('\0').filter(Boolean).map((l) => ({ oid: l.slice(0, l.indexOf(' ')), to: /^Studio R-\d+: rolled back to (\S+)$/.exec(l.slice(l.indexOf(' ') + 1))?.[1] }));
  const out = new Set<string>(); if (!all.some((c) => c.to)) return out;
  const tags = new Map((await gitText(repoRoot, ['for-each-ref', '--format=%(refname:short) %(objectname) %(*objectname)', 'refs/tags'])).split('\n').map((l) => l.trim().split(' ')).map(([name, oid, of]) => [name!, of ?? oid!]));
  const at = new Map(all.map((c, i) => [c.oid, i])); const files = async (oid: string) => (await gitText(repoRoot, ['rev-parse', '--verify', `${oid}:${workDir}`])).trim();
  for (let i = 0; i < all.length;) { const { oid, to } = all[i]!; const point = to === undefined ? undefined : tags.get(to) ?? to; const j = point === undefined ? undefined : at.get(point); if (j === undefined || j <= i || (await files(oid)) !== (await files(point!))) { i++; continue; } for (; i < j; i++) out.add(all[i]!.oid); }
  return out;
}
/** Commits never change, so what was read of them stays true as long as the newest one is the same. Only the last working copy asked about is kept. */
let kept: { key: string; past: Past } | null = null;
async function pastOf(repoRoot: string, workDir: string): Promise<Past> {
  const head = (await gitText(repoRoot, ['rev-parse', '--verify', 'HEAD^{commit}'])).trim(); const key = `${repoRoot}\0${workDir}`; if (kept?.key === key && kept.past.head === head) return kept.past;
  const now = new Map([...(await filesAt(repoRoot, head, [workDir]))].map(([p, f]) => [p, f.oid]));
  const out = await gitText(repoRoot, ['log', '--first-parent', '-m', '--raw', '--no-abbrev', '--no-renames', '-z', '--format=%x01%H', head, '--', `:(literal)${workDir}`]);
  const undone = await undoneSteps(repoRoot, workDir, head);
  const steps = out.split('\x01').filter(Boolean).filter((one) => !undone.has(one.slice(0, one.search(/[^0-9a-f]/)))).map((one): Step => { const t = one.split('\0'); const step: Step = []; for (let i = 1; i + 1 < t.length; i += 2) { const m = /^\s*:\d+ \d+ ([0-9a-f]+) ([0-9a-f]+) [A-Z]\d*$/.exec(t[i]!); if (!m) break; const oid = (o: string) => (/^0+$/.test(o) ? null : o); step.push({ path: t[i + 1]!, before: oid(m[1]!), after: oid(m[2]!) }); } return step; });
  const past = { head, now, steps }; kept = { key, past }; return past;
}

/**
 * A line is for the file it was approved for. The place has the mod's name made safe, so another mod can get the very same one ("Demo Gear" and "Demo-Gear"), and a file that lay in the place itself leaves it to
 * the mod's when it goes. So for each line that now means a mod's file (`open`: its key and that file) Studio looks back through its own history, for as long as that line has been there without a break. The line
 * is for the first file that was at its place then, and from the moment somebody put a file in the place itself for that one. The answer holds the lines that are for another file than the one there now. Taking
 * the line out and putting it back makes a new line, for the file that is there then. Other capitals make no other file.
 */
async function othersBefore(repoRoot: string, workDir: string, core: string, open: ReadonlyMap<string, string>): Promise<Map<string, string>> {
  if (!open.size) return new Map(); const owner = new Map<string, string>(); const left = new Set(open.keys()); const { now, steps } = await pastOf(repoRoot, workDir); const mission = posix.dirname(core); /** The mission folder can have had other capitals. */ const inNow = (p: string) => (low(p).startsWith(low(`${mission}/`)) ? mission + p.slice(mission.length) : p); const isCore = (p: string) => low(p) === low(core);
  const oids = [...new Set([...[...now].filter(([p]) => isCore(p)).map(([, oid]) => oid), ...steps.flatMap((s) => s.filter((f) => isCore(f.path)).flatMap((f) => [f.before, f.after]))].filter((o): o is string => o !== null))];
  const docs = new Map<string, EconomyCore>(); await gitCatBlobs(repoRoot, oids, async (oid, _i, data) => { docs.set(oid, parseEconomyCore(evenEndings(data))); });
  const at = new Map(now);
  const look = () => {
    const path = at.has(core) ? core : [...at.keys()].find(isCore); const doc = path === undefined ? null : docs.get(at.get(path)!)!;
    if (!doc) { left.clear(); return; } if (!doc.ok) return; // it was damaged for a while: that says nothing about the line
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
