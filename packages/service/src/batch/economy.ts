// What Studio remembers for the Economy percentages: each item's stock amount, each category's percentage (or each subcategory's) and which items the owner set himself.
// Nothing is stored on its own. It is worked out from Git and from the batches in effect, so it always goes with the files, also after a restore.
import { parseTypes, PERCENT_MAX, type TypesDoc } from '@studio/core';
import { git, gitCatBlobs, gitText } from './git';
import { LEDGER_DIR, PUT_BACK, STRANGE, undoneBatches, type BatchRecord, type EconomyNote, type NamedCounts, type RollbackRecord } from './ledger';
import { startingPoint, wholeRecords } from './changes';
import { endedGroups } from './sorting-rows';
import { savedPoint } from './commit';
import { BatchError } from './errors';

type Counts = { nominal: number; min: number };
export interface RememberedItem {
  /** 100% of this item: the amount Studio first saw, or the one the owner typed. */
  stock: Counts;
  /** The amount Studio first saw. */
  first: Counts;
  /** The percentage leaves it alone: the owner set it in Studio (`hand`), or its number was changed outside Studio (`outside`). */
  own: 'hand' | 'outside' | null;
}
export interface Remembered { items: Map<string, RememberedItem>; percents: Map<string | null, number>;
  /** By category, the subcategories that have a percentage of their own (`null`: the items in none of them), and what each was called when it got it. The others have their category's. */
  parts: Map<string, Map<string | null, { percent: number; said: string }>>;
  /** Subcategories that were merged away or removed. What `parts` has of them counts again once that is undone. */
  ended: ReadonlyMap<string, unknown>;
  /** The name Git has for this file, when it differs by capitals only. Studio can then show it, but not save it (git.ts, assertCaseMatches). */
  knownAs?: string;
  /** The file is on disk but not saved in Git: a new one, or an old one under a new name. Which of the two cannot be told yet. */
  unsaved?: true;
  /** Files Studio changed before and that are gone, while this one came in later: it may be one of them under a new name, which Studio could not tell. */
  mayBe?: string[] }

export interface EconomyHistory { head: string; base: string; /** In effect. */ batches: BatchRecord[]; /** Undone by a restore: they count for nothing, but what they named is never given to anything else. */ undone: BatchRecord[]; rollbacks: RollbackRecord[] }
const TASK = 'work out the stock amounts';
const damaged = (id: string, task: string) => new BatchError('history-unavailable', `Studio cannot ${task}: its own record of ${id} in ${LEDGER_DIR} ${STRANGE}. ${PUT_BACK}`);

/** The percentage in use for a category, or for one subcategory of it. */
export const percentOf = (r: Pick<Remembered, 'percents' | 'parts'>, category: string | null, group?: string | null): number =>
  (group === undefined || category === null ? undefined : r.parts.get(category)?.get(group)?.percent) ?? r.percents.get(category) ?? 100;

/**
 * The files among `there` that may have a percentage remembered, by the records alone, because asking Git for each file of fifty mods takes long. A record holds the name a file had then:
 * where one is not there any more, any other file may be that one under a new name. Not seen: a file that got a new name while another file took the old one (G3-14).
 */
export function withPercents(h: Pick<EconomyHistory, 'batches'>, there: readonly string[], which: (n: EconomyNote) => boolean = () => true): string[] {
  const noted = new Set(h.batches.flatMap((b) => (b.economy ?? []).flatMap((n) => (n.percent !== undefined && which(n) ? [n.path] : []))));
  return [...noted].every((p) => there.includes(p)) ? there.filter((p) => noted.has(p)) : [...there];
}

/** The subcategories of a category that have a percentage of their own now. */
export const partsOf = (r: Pick<Remembered, 'parts' | 'ended'>, category: string): { id: string | null; said: string; percent: number }[] =>
  [...(r.parts.get(category) ?? [])].flatMap(([id, p]) => (id !== null && r.ended.has(id) ? [] : [{ id, ...p }]));

/** Studio's records and where they begin: the first save of the data folder, else the moment before Studio's first batch, else now. */
export async function economyHistory(repoRoot: string, task = TASK): Promise<EconomyHistory> {
  const head = (await gitText(repoRoot, ['rev-parse', '--verify', 'HEAD^{commit}'])).trim();
  const { ledger } = await wholeRecords(repoRoot, head, task);
  if (ledger.unavailable) throw new BatchError('history-unavailable', ledger.unavailable);
  const undone = undoneBatches(ledger);
  const batches = ledger.batches.filter((b) => !undone.has(b.batch));
  for (const b of batches) if (!meant(b)) throw damaged(b.batch, task);
  const at = `${repoRoot}\0${head}`; let begin = starts.get(at);
  if (begin === undefined) begin = keepIn(starts, at, await startingPoint(repoRoot, head), 20);
  const point = begin ?? ledger.batches[0]?.tags.before ?? head;
  const found = await savedPoint(repoRoot, point);
  if (found === null) throw new BatchError('history-unavailable', `Studio cannot ${task}: the saved point ${point} could not be found in Git history.`);
  return { head, base: found, batches, undone: ledger.batches.filter((b) => undone.has(b.batch)), rollbacks: ledger.rollbacks };
}

/** Could Studio have written this? A record can be damaged and still be readable (Codex X-9 of 23 Dec). */
function meant(b: BatchRecord): boolean {
  const whole = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;
  const percent = (v: unknown) => whole(v) && (v as number) <= PERCENT_MAX;
  const list = (v: unknown) => v === undefined || (Array.isArray(v) && v.every((c) => c && typeof c.name === 'string' && whole(c.nominal) && whole(c.min)));
  /** A subcategory: only of a category, and only with a percentage. */
  const part = (n: EconomyNote, g: { id: unknown; said: unknown } | undefined) => !!g && (g.id === null || (typeof g.id === 'string' && g.id !== '')) && typeof g.said === 'string' && g.said !== '' && typeof n.category === 'string' && n.percent !== undefined;
  const notes: unknown = b.economy ?? [];
  return Array.isArray(notes) && (notes as EconomyNote[]).every((n) => n && typeof n.path === 'string' && list(n.follow) && list(n.keep) && list(n.stock)
    && (n.group === undefined || (part(n, n.group) && n.parts === undefined)) && (n.parts === undefined || (Array.isArray(n.parts) && n.parts.every((g) => part(n, g) && percent(g.was))))
    && (n.percent === undefined || (percent(n.percent) && percent(n.was) && (n.category === null || (typeof n.category === 'string' && n.category !== '')))))
    && b.entries.every((e) => (e.field !== 'nominal' && e.field !== 'min') || /^\d+$/.test(e.newValue));
}

const countsOf = (doc: TypesDoc): Map<string, Counts> => new Map(doc.entries.flatMap((e) => (e.locked || !e.nominal || !e.min ? [] : [[e.name, { nominal: e.nominal.value, min: e.min.value }] as const])));

/** What is saved in Git never changes, so what was read of it is kept: parsed files by blob, the history by commit, first numbers by file and commit. Approving ten categories then reads the first save once, not some hundred times. */
const parsed = new Map<string, Map<string, Counts>>();
const starts = new Map<string, string | null>();
const logs = new Map<string, Step[]>();
const lives = new Map<string, Life>();
const firsts = new Map<string, { counts: Map<string, Counts>; all: boolean }>();
const keepIn = <V>(m: Map<string, V>, key: string, v: V, max: number): V => { m.delete(key); m.set(key, v); while (m.size > max) m.delete(m.keys().next().value!); return v; };

/** One commit since the base: the XML files it touched, and the batch or restore it is the commit of. */
interface Step { commit: string; files: { status: string; path: string; from?: string }[]; record?: string }
/** The commits since the base that touched an XML file or Studio's records, newest first. A restore is followed to the point it went back to: what lies between is undone. */
async function stepsSince(repoRoot: string, h: EconomyHistory): Promise<Step[]> {
  if (h.base === h.head) return [];
  const key = [repoRoot, h.base, h.head].join('\0'); const hit = logs.get(key);
  if (hit) return hit;
  // a renamed file is recognised by what is in it, so a file that is moved or gets a new name keeps its memory (Codex X-11 of 23 Dec)
  const out = await gitText(repoRoot, ['log', '--topo-order', '-z', '-M', '--name-status', '--format=%x01%H', `${h.base}..${h.head}`, '--', ':(icase)*.xml', `${LEDGER_DIR}/`]);
  const steps: Step[] = []; const toks = out.split('\0');
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]!.replace(/^\n/, '');
    if (!t) continue;
    if (t.startsWith('\x01')) { steps.push({ commit: t.slice(1), files: [] }); continue; }
    const step = steps[steps.length - 1]!; const status = t[0]!; const from = status === 'R' || status === 'C' ? toks[++i]! : undefined; const path = toks[++i]!;
    const record = status === 'A' && path.startsWith(`${LEDGER_DIR}/`) ? /\/([BR]-\d{4,})\.json$/.exec(path)?.[1] : undefined;
    if (record) step.record = record; else if (/\.xml$/i.test(path)) step.files.push({ status, path, ...(from === undefined ? {} : { from }) });
  }
  const target = (s: Step) => (s.record?.startsWith('R-') ? h.rollbacks.find((r) => r.id === s.record)?.targetCommit : undefined);
  if (!steps.some(target)) return keepIn(logs, key, steps, 5);
  const order = new Map((await gitText(repoRoot, ['rev-list', '--topo-order', `${h.base}..${h.head}`])).split('\n').filter(Boolean).map((c, i) => [c, i] as const));
  const kept: Step[] = []; let after = -1;
  for (const s of steps) {
    if (order.get(s.commit)! < after) continue;
    const to = target(s);
    if (to) after = order.get(to) ?? Infinity; else kept.push(s);
  }
  return keepIn(logs, key, kept, 5);
}

/** One file through the history: what it was called when each batch was saved, and the versions that were not Studio's own (oldest first). */
interface Life { names: Map<string, string>; versions: { commit: string; path: string }[]; /** It came in after the base, so older batches are not about it. */ cameIn: boolean; mayBe: string[]; knownAs?: string; unsaved?: true }
async function lifeOf(repoRoot: string, h: EconomyHistory, path: string): Promise<Life> {
  const key = [repoRoot, h.base, h.head, path].join('\0'); const hit = lives.get(key);
  if (hit) return hit;
  let name = path; let unsaved = false;
  const tracked = async (only: string[]) => (await gitText(repoRoot, ['ls-tree', '-r', '-z', '--name-only', '--full-tree', h.head, ...only])).split('\0').filter(Boolean);
  if (!(await tracked(['--', `:(literal)${path}`])).length) {
    // on Windows a file renamed by capitals only is still the file Git knows under its old name
    const same = (await tracked([])).filter((p) => p.toLowerCase() === path.toLowerCase());
    if (same.length === 1) name = same[0]!; else unsaved = true;
  }
  const knownAs = name === path ? undefined : name;
  const steps = await stepsSince(repoRoot, h);
  const names = new Map<string, string>(); const versions: Life['versions'] = []; let cameIn = false; let other: string | undefined;
  for (const s of steps) {
    if (s.record) names.set(s.record, name); // a batch of Studio's: its version is read only when it added items to Studio's own loot file
    const f = s.files.find((x) => x.path === name && x.status !== 'D');
    if (!f || (s.record && !addedItems(h, s.record, name))) continue;
    versions.unshift({ commit: s.commit, path: name });
    if (f.status === 'M' || f.status === 'T') continue;
    const guess = f.status === 'R' ? f.from! : undefined;
    if (guess !== undefined && (await sameItems(repoRoot, s.commit, guess, name)) !== null) { name = guess; continue; }
    const from = await leftAs(repoRoot, s, name);
    if (from !== undefined) { name = from; continue; }
    other = guess;
    cameIn = true; break; // it came in here: whatever had its name before was another file
  }
  if (!cameIn) versions.unshift({ commit: h.base, path: name });
  let mayBe: string[] = [];
  if (cameIn && !h.batches.some((b) => names.has(b.batch) && about(b, names.get(b.batch)!))) {
    const before = [...new Set(h.batches.flatMap((b) => [...(b.economy ?? []).map((n) => n.path), ...b.entries.filter((e) => e.field === 'nominal' || e.field === 'min').map((e) => e.path)]))];
    const followed = new Set(steps.flatMap((s) => s.files.flatMap((f) => (f.status === 'R' ? [f.from!] : []))));
    const there = before.length ? new Set(await tracked([])) : new Set<string>();
    mayBe = before.filter((p) => !there.has(p) && (p === other || !followed.has(p))).sort();
  }
  return keepIn(lives, key, { names, versions, cameIn, mayBe, ...(knownAs === undefined ? {} : { knownAs }), ...(unsaved ? { unsaved } : {}) }, 40);
}
/** Did this batch give items an entry in this file (a proposal of the kind loot-add)? The numbers it wrote are then the first ones they had. */
const addedItems = (h: EconomyHistory, id: string, path: string): boolean => !!h.batches.find((b) => b.batch === id)?.entries.some((e) => e.path === path && e.field === 'entry');
/** How many items a file has in common with the one it was before this commit; null when that is less than half: then it is another file. Every item is written with much the same lines, so two mods' files can look alike to Git: only the items tell (Windows pre-mortem). */
async function sameItems(repoRoot: string, commit: string, from: string, to: string): Promise<number | null> {
  const was = await countsAt(repoRoot, `${commit}^`, from); const now = await countsAt(repoRoot, commit, to);
  return inCommon(was && new Set(was.keys()), now && new Set(now.keys()));
}
function inCommon(was: ReadonlySet<string> | null | undefined, now: ReadonlySet<string> | null | undefined): number | null {
  const shared = was && now ? [...was].filter((n) => now.has(n)).length : 0;
  return shared * 2 >= Math.max(was?.size ?? 0, now?.size ?? 0) ? shared : null;
}
/**
 * Codex X-12 of 24 Dec: a file that got a new name and was written out anew in the same save does not look like itself to Git. It is the file that went in that save and held the
 * same items, when there is exactly one such pair. Otherwise undefined, and Economy says that it may be one of the files that went.
 */
async function leftAs(repoRoot: string, s: Step, name: string): Promise<string | undefined> {
  const key = [repoRoot, s.commit, name].join('\0'); // that save never changes, so this is worked out once
  if (!left.has(key)) keepIn(left, key, await findLeftAs(repoRoot, s, name), 40);
  return left.get(key);
}
const left = new Map<string, string | undefined>();
async function findLeftAs(repoRoot: string, s: Step, name: string): Promise<string | undefined> {
  // a map or mod update can rename and remove many files in one save: each side is listed once, and all of them are read in one go
  const side = async (commit: string, paths: ReadonlySet<string>) => {
    const oids = new Map((await gitText(repoRoot, ['ls-tree', '-r', '-z', '--full-tree', commit])).split('\0').flatMap((l) => { const m = /^\d+ blob ([0-9a-f]+)\t([^]*)$/.exec(l); return m && paths.has(m[2]!) ? [[m[2]!, m[1]!] as const] : []; }));
    const out = new Map<string, ReadonlySet<string>>(); const list = [...oids];
    await gitCatBlobs(repoRoot, list.map(([, oid]) => oid), async (_oid, i, data) => { const d = parseTypes(new Uint8Array(data)); out.set(list[i]![0], new Set(d.ok ? countsOf(d).keys() : [])); });
    return out;
  };
  const olds = new Set(s.files.flatMap((f) => (f.status === 'R' ? [f.from!] : f.status === 'D' ? [f.path] : [])));
  if (!olds.size) return undefined;
  const was = await side(`${s.commit}^`, olds); const now = await side(s.commit, new Set(s.files.filter((f) => f.status !== 'D').map((f) => f.path)));
  const same = (from: string, to: string) => inCommon(was.get(from), now.get(to));
  const gone: string[] = []; const came: string[] = []; // but for the renames Git has right
  for (const f of s.files) {
    if (f.status === 'R' && same(f.from!, f.path) !== null) continue;
    if (f.status === 'D') gone.push(f.path); else if (f.status === 'R') { gone.push(f.from!); came.push(f.path); } else if (f.status === 'A' || f.status === 'C') came.push(f.path);
  }
  const best = (others: string[], shared: (other: string) => number | null) => {
    const found = others.flatMap((path) => { const n = shared(path); return n ? [{ path, n }] : []; });
    found.sort((a, b) => b.n - a.n);
    return found[0] && found[0].n !== found[1]?.n ? found[0].path : undefined;
  };
  const from = best(gone, (g) => same(g, name));
  return from !== undefined && best(came, (c) => same(from, c)) === name ? from : undefined;
}
const about = (b: BatchRecord, path: string) => !!b.economy?.some((n) => n.path === path) || b.entries.some((e) => e.path === path);

/** The numbers of each item in a types file as saved in a commit; null when the file was not there. A file Studio cannot read has none. */
async function countsAt(repoRoot: string, commit: string, path: string): Promise<Map<string, Counts> | null> {
  const at = (await gitText(repoRoot, ['ls-tree', '-z', '--full-tree', commit, '--', `:(literal)${path}`])).split('\0')[0];
  const oid = at ? /^\d+ blob ([0-9a-f]+)\t/.exec(at)?.[1] : undefined;
  if (!oid) return null;
  const hit = parsed.get(oid);
  if (hit) return hit;
  const doc = parseTypes(new Uint8Array((await git(repoRoot, ['cat-file', 'blob', oid])).stdout));
  return keepIn(parsed, oid, doc.ok ? countsOf(doc) : new Map<string, Counts>(), 40);
}

/** Each item's numbers in the first saved version of the file that has it (from the base on). */
async function firstCounts(repoRoot: string, h: EconomyHistory, path: string, life: Life, wanted: ReadonlySet<string>): Promise<Map<string, Counts>> {
  const key = [repoRoot, h.base, h.head, path].join('\0');
  const hit = firsts.get(key);
  if (hit && (hit.all || [...wanted].every((n) => hit.counts.has(n)))) return hit.counts;
  const out = new Map<string, Counts>();
  // after the first one: items that came later, a mod's file or a new item in it, saved in Git by hand
  for (const v of life.versions) {
    if ([...wanted].every((n) => out.has(n))) return keepIn(firsts, key, { counts: out, all: false }, 20).counts;
    for (const [name, c] of (await countsAt(repoRoot, v.commit, v.path)) ?? []) if (!out.has(name)) out.set(name, c);
  }
  return keepIn(firsts, key, { counts: out, all: true }, 20).counts;
}

/** For the editable items of `doc`, which is the file at `path` as it is on disk now. */
export async function remembered(repoRoot: string, h: EconomyHistory, path: string, doc: TypesDoc): Promise<Remembered> {
  const now = countsOf(doc);
  const life = await lifeOf(repoRoot, h, path);
  const first = await firstCounts(repoRoot, h, path, life, new Set(now.keys()));
  const stock = new Map<string, Counts>(); const last = new Map<string, Partial<Counts>>(); const hand = new Set<string>(); const percents = new Map<string | null, number>(); const parts: Remembered['parts'] = new Map();
  const plain = ({ nominal, min }: NamedCounts): Counts => ({ nominal, min });
  for (const b of h.batches) {
    const mine = life.names.get(b.batch);
    if (mine === undefined && life.cameIn) continue; // saved before this file was there
    if (mine === undefined) throw new BatchError('history-unavailable', `Studio cannot ${TASK}: it could not find in Git history where ${b.batch} was saved. Nothing was changed.`);
    for (const e of b.entries) {
      if (e.path !== mine || (e.field !== 'nominal' && e.field !== 'min')) continue;
      last.set(e.item, { ...last.get(e.item), [e.field]: Number(e.newValue) });
      if (e.source === 'manual') hand.add(e.item); // a nominal or min typed for this one item; a percentage's numbers are 'arithmetic'
    }
    for (const n of b.economy ?? []) {
      if (n.path !== mine) continue;
      if (n.percent !== undefined) {
        const category = n.category ?? null;
        // one for the whole category is for all its subcategories: none keeps its own
        if (!n.group || category === null) { percents.set(category, n.percent); if (category !== null) parts.delete(category); }
        else { const of = parts.get(category) ?? new Map<string | null, { percent: number; said: string }>(); of.set(n.group.id, { percent: n.percent, said: n.group.said }); parts.set(category, of); }
      }
      for (const s of n.stock ?? []) stock.set(s.name, plain(s));
      for (const f of n.follow ?? []) { hand.delete(f.name); last.set(f.name, plain(f)); }
      for (const k of n.keep ?? []) { hand.add(k.name); last.set(k.name, plain(k)); }
    }
  }
  const items = new Map<string, RememberedItem>();
  for (const [name, c] of now) {
    const f = first.get(name) ?? c; const written = { ...f, ...last.get(name) };
    items.set(name, { stock: stock.get(name) ?? f, first: f, own: written.nominal !== c.nominal || written.min !== c.min ? 'outside' : hand.has(name) ? 'hand' : null }); // a number that is not the one the owner set is not "set by you"
  }
  return { items, percents, parts, ended: endedGroups(h.batches, new Set()), ...(life.mayBe.length ? { mayBe: life.mayBe } : {}), ...(life.knownAs === undefined ? {} : { knownAs: life.knownAs }), ...(life.unsaved ? { unsaved: life.unsaved } : {}) };
}
