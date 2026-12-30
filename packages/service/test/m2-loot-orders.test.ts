// Export with the mods' loot files, in random orders: lines added and taken out, stock changes, mods updated, renamed or gone, restores, and folders copied whole, in part or not at all to a PRETEND
// SERVER, a list of files and their bytes that Studio never sees. After every step each file that differs from what that server should have is on Studio's list, and a line never gets there without its file.
// Beside export-orders.test.ts, which does the same for files that lie in one place. More orders: PROPERTY_SEED=<number> PROPERTY_RUNS=<orders> npx vitest run packages/service/test/m2-loot-orders.test.ts
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { params } from '../../core/test/property-helpers';
import { STARTING_POINT } from '../src/batch/git';
import { CARS, CORE, drop, GEAR, load, M, studio, type, types } from './m2-loot-rig';
import { gives } from './gives';

type Files = Map<string, Buffer>;
const filesIn = (dir: string, at = dir): Files => new Map(!existsSync(dir) ? [] : readdirSync(dir, { withFileTypes: true }).flatMap((e) => { const full = join(dir, e.name); return e.isDirectory() ? [...filesIn(full, at)] : [[`server-copy/${relative(at, full).split('\\').join('/')}`, readFileSync(full)] as [string, Buffer]]; }));
const same = (a: Buffer | undefined, b: Buffer | undefined) => (a && b ? a.equals(b) : a === b); const sorted = (paths: Iterable<string>) => [...new Set(paths)].sort();

/** The mods of these orders, each with the place its file gets on the server, written down here and not asked of Studio. */
const OTHER = 'server-copy/mods/Other Cars/types.xml';
const PLACE: Record<string, [folder: string, file: string]> = { [GEAR]: ['mod_loot/Demo_Gear_xdc002a93', 'gear_types.xml'], [CARS]: ['mod_loot/Demo_Cars_x61bd6bd7', 'types.xml'], [OTHER]: ['mod_loot/Other_Cars_xa29e7d8a', 'types.xml'] };
const placeOf = (file: string) => `${M}/${PLACE[file]!.join('/')}`;
/** The places that lines in these bytes name. */
const named = (core: Buffer | undefined) => new Set([...(core?.toString('utf8') ?? '').matchAll(/<ce folder="([^"]+)">([^]*?)<\/ce>/g)].flatMap(([, folder, inner]) => [...inner!.matchAll(/<file name="([^"]+)"/g)].map((m) => `${M}/${folder}/${m[1]}`)));
/** What the server should have, for a working copy; and the files of mods it is not asked for, because the game reads them from their place. */
function wanted(work: Files): { files: Files; aside: Set<string> } {
  const lines = named(work.get(CORE)); const files = new Map(work); const aside = new Set<string>();
  for (const file of Object.keys(PLACE)) if (work.has(file) && lines.has(placeOf(file))) { files.set(placeOf(file), work.get(file)!); files.delete(file); aside.add(file); }
  return { files, aside };
}

type Copy = 'all' | 'part' | 'none';
type Step = { do: 'line' | 'stop'; file: string } | { do: 'stock'; file: string; to: number } | { do: 'update'; file: string; to: number | null } | { do: 'rename' } | { do: 'restore'; point: number } | { do: 'export'; fromStart: boolean; copy: Copy; part: number; say: boolean };
const file = fc.constantFrom(GEAR, CARS); const any = fc.constantFrom(GEAR, CARS, OTHER);
const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ do: fc.constant('line' as const), file: any }) }, { weight: 2, arbitrary: fc.record({ do: fc.constant('stop' as const), file: any }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('stock' as const), file, to: fc.constantFrom(4, 8) }) }, { weight: 1, arbitrary: fc.record({ do: fc.constant('update' as const), file, to: fc.constantFrom(1, 2, null) }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('rename' as const) }) }, { weight: 2, arbitrary: fc.record({ do: fc.constant('restore' as const), point: fc.nat() }) },
  { weight: 4, arbitrary: fc.record({ do: fc.constant('export' as const), fromStart: fc.boolean(), copy: fc.constantFrom<Copy>('all', 'all', 'part', 'none'), part: fc.nat(), say: fc.boolean() }) },
);
/** A line, a folder and then the rest, so that there is something on the server to change or to take away. */
const order = fc.tuple(file, fc.constantFrom<Copy>('all', 'all', 'part'), fc.array(step, { minLength: 6, maxLength: 6 })).map(([f, copy, more]): Step[] => [{ do: 'line', file: f }, { do: 'export', fromStart: false, copy, part: 0, say: true }, ...more]);
const ORDERS = 3; const did = new Map<string, number>(); const count = (what: string) => did.set(what, (did.get(what) ?? 0) + 1);

async function play(steps: Step[]): Promise<void> {
  const s = await studio({}, { facts: false }); s.repo.git('commit', '-q', '--amend', '-m', STARTING_POINT); // as in a data folder that Studio set up
  const work = () => filesIn(s.full('server-copy')); const server: Files = work(); const story: string[] = [];
  let folder: { id: string; held: Files; deletes: string[] } | null = null; const doubt = new Set<string>(); let answer: any;
  /** Holds the list against the pretend server, and says which lines Export must stop for. */
  const look = async (q = ''): Promise<any> => {
    const r = await s.get(`/api/export${q}`); const at = story.join(' | '); expect(r.status, `${at}: ${JSON.stringify(r.body)}`).toBe(200); const { files, aside } = wanted(work()); const list: string[] = r.body.files.map((f: any) => f.path);
    const differs = sorted([...files.keys(), ...server.keys()]).filter((p) => !aside.has(p) && !same(files.get(p), server.get(p)));
    expect(list, `${at}: a file differs from the server and is not on the list`).toEqual(expect.arrayContaining(differs)); if (!q) expect(list, at).toEqual(sorted([...differs, ...[...doubt].filter((p) => !aside.has(p))]));
    for (const f of r.body.files) { const has = files.get(f.path); expect(f.change === 'delete', `${at}: ${f.path}`).toBe(!has); expect(f.source, at).toBe(Object.keys(PLACE).find((m) => aside.has(m) && placeOf(m) === f.path)); if (f.change === 'new') expect(server.has(f.path), at).toBe(false); }
    // a line without its file: Export stops as soon as the line, or taking the file away, would reach the server
    const empty = [...named(files.get(CORE))].filter((p) => !files.has(p)); const stop = empty.some((p) => differs.includes(CORE) || doubt.has(CORE) || list.includes(p)); expect(r.body.blocked, `${at}: ${JSON.stringify(empty)}`).toBe(stop); if (stop) count('stopped');
    return r.body;
  };
  const save = async (request: { kind: string }) => { const p = await s.post('/api/proposals', request); if (p.status !== 201) { expect([404, 422], JSON.stringify(p.body)).toContain(p.status); return; } const b = await s.approve(p.body); story.push(`${b}: ${p.body.summary}`); count(request.kind); };
  const byHand = (what: string) => { s.commit(); story.push(what); count(what.split(' ')[0]!); };
  const exportNow = async (fromStart: boolean, copy: Copy, part: number, say: boolean) => {
    const now = fromStart ? await look('?from=start') : answer; if (!now.files.length || now.blocked) return;
    const r = await s.post('/api/export', { token: now.token, deletes: gives(now), ...(fromStart ? { all: true } : {}), ...(folder ? { notCopied: folder.id } : {}) }); expect(r.status, `${story.join(' | ')}: ${JSON.stringify(r.body)}`).toBe(201); const id = r.body.latest.id as string; expect(r.body.latest).toMatchObject({ state: 'complete', current: true });
    folder = { id, held: filesIn(s.full(`studio/export/${id}`)), deletes: now.files.filter((f: any) => f.change === 'delete').map((f: any) => f.path) }; for (const f of now.files) doubt.add(f.path);
    // the folder and the files to delete are the list, and each file is the one the server should have
    const { files } = wanted(work()); expect(sorted([...folder.held.keys(), ...folder.deletes])).toEqual(now.files.map((f: any) => f.path)); for (const [p, b] of folder.held) expect(same(b, files.get(p)), `${id}: ${p}`).toBe(true); if (folder.deletes.some((p) => p.includes('/mod_loot/'))) count('a place to delete');
    const holds = sorted([...folder.held.keys(), ...folder.deletes]); const some = holds.filter((_, i) => copy === 'all' || (copy === 'part' && i !== part % holds.length)); for (const p of some) { const b = folder.held.get(p); if (b) server.set(p, b); else server.delete(p); }
    story.push(`${id}: ${some.length} of ${holds.length} copied`); count(`copied ${copy}`);
    if (some.length < holds.length) return;
    for (const p of named(server.get(CORE))) expect(server.has(p), `${story.join(' | ')}: the server has a line without ${p}`).toBe(true);
    if (say) { expect((await s.post('/api/export/copied', { id })).status).toBe(200); story.push(`${id} called copied`); folder = null; doubt.clear(); }
  };

  answer = await look();
  for (const t of steps) {
    if (t.do === 'line') await save(load(t.file)); else if (t.do === 'stop') await save(drop(PLACE[t.file]!));
    else if (t.do === 'stock') await save({ kind: 'types', file: t.file, name: t.file === GEAR ? 'DG_Crowbar' : 'DC_Wheel', nominal: t.to } as { kind: string });
    else if (t.do === 'update') {
      if (t.to === null) { if (!existsSync(s.full(t.file))) continue; rmSync(s.full(t.file)); byHand(`gone ${t.file}`); } else { const text = types(type(t.file === GEAR ? 'DG_Crowbar' : 'DC_Wheel', t.to, 1)); if (existsSync(s.full(t.file)) && s.text(t.file) === text) continue; mkdirSync(dirname(s.full(t.file)), { recursive: true }); writeFileSync(s.full(t.file), text); byHand(`updated ${t.file} to ${t.to}`); }
    } else if (t.do === 'rename') { const [a, b] = existsSync(s.full(CARS)) ? [CARS, OTHER] : [OTHER, CARS]; if (!existsSync(s.full(a)) || existsSync(s.full(b))) continue; mkdirSync(dirname(s.full(b)), { recursive: true }); renameSync(s.full(a), s.full(b)); byHand(`renamed ${a}`); }
    else if (t.do === 'restore') {
      const tags = s.repo.git('tag', '--list', 'studio/*-before').split('\n').filter(Boolean); if (!tags.length) continue; const target = tags[t.point % tags.length]!; const plan = (await s.post('/api/rollbacks/preview', { target })).body; const r = await s.post('/api/rollbacks', { target, token: plan.token }); expect([201, 409, 422], JSON.stringify(r.body)).toContain(r.status); if (r.status !== 201) continue; story.push(`restored to ${target}`); count('restored');
    } else if (t.do === 'export') await exportNow(t.fromStart, t.copy, t.part, t.say);
    answer = await look();
  }
  // the way out: the lines without a file go, and one more folder is copied whole. Then the server has what it should have, and the list is empty
  if (answer.blocked) { const left = [...named(work().get(CORE))].filter((p) => !wanted(work()).files.has(p)).map((p) => p.slice(M.length + 1)); await save(drop(...left.map((p): [string, string] => [dirname(p), p.slice(p.lastIndexOf('/') + 1)]))); answer = await look(); expect(answer.blocked).toBe(false); }
  if (answer.files.length) { await exportNow(false, 'all', 0, true); answer = await look(); }
  const { files, aside } = wanted(work()); for (const p of sorted([...files.keys(), ...server.keys()])) if (!aside.has(p)) expect(same(files.get(p), server.get(p)), `${story.join(' | ')}: ${p} at the end`).toBe(true); expect(answer.files).toEqual([]);
}

describe("Export with the mods' loot files in random orders, against a pretend server", () => {
  it('after every step the list has each file that differs, and no line gets there without its file', async () => {
    const p = params(ORDERS); const out = (copy: Copy): Step & { do: 'export' } => ({ do: 'export', fromStart: false, copy, part: 0, say: true });
    const written: [Step[]][] = [
      [[{ do: 'line', file: CARS }, out('all'), { do: 'rename' }, { do: 'stop', file: CARS }, { do: 'line', file: OTHER }, out('part'), { do: 'stock', file: GEAR, to: 4 }, { do: 'line', file: GEAR }]],
      [[{ do: 'stock', file: GEAR, to: 4 }, out('all'), { do: 'line', file: GEAR }, out('none'), { do: 'restore', point: 1 }, { do: 'export', fromStart: true, copy: 'part', part: 1, say: true }, { do: 'update', file: GEAR, to: 2 }, { do: 'update', file: GEAR, to: null }]],
    ];
    await fc.assert(fc.asyncProperty(order, play), { seed: p.seed, numRuns: written.length + p.numRuns!, endOnFailure: true, examples: written });
    if (process.env.PROPERTY_SEED || process.env.PROPERTY_RUNS) return;
    expect([...did.keys()]).toEqual(expect.arrayContaining(['loot-load', 'loot-drop', 'types', 'updated', 'gone', 'renamed', 'restored', 'copied all', 'copied part', 'copied none', 'a place to delete', 'stopped']));
  }, 180_000 * (params(ORDERS).numRuns! + 2));
});
