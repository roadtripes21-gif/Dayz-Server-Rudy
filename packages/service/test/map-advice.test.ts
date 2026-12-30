// What an owner is told after an accident, and what can then reach his server, through the whole service (one-map.ts, export.ts). Five reviews of pull request 111 and two checks by Codex found the same serious fault: a sentence, or a list,
// that put files the server needs on the list to delete. So here accidents happen, saved in Git or not, with saves in Studio and exports before and after them, and three things are held against the test's own book of what the owner wanted:
//   1. while the map is not right, on the disk or in Git, Export gives facts and one way on, and makes no folder, whatever he says yes to;
//   2. when only the map was put right, a file that he lost is on the list as one that would be deleted, and no folder is made without his yes to exactly that list;
//   3. after a repair that keeps what he approved, every file has the bytes of the book, and the list for the server is the one that the book asks for: nothing more to delete, and nothing that he approved lost.
// Whether a repair keeps what he approved is for whoever helps (docs/records/milestone-2/export-stops.md): the last test shows what Export cannot see.
// A longer random run, for a hunt: PROPERTY_SEED=<number> PROPERTY_RUNS=<runs> npx vitest run packages/service/test/map-advice.test.ts
import { describe, it, expect, vi } from 'vitest';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import fc from 'fast-check';
import { MAP_NEEDS } from '../src/api/one-map';
import { params } from '../../core/test/property-helpers';
import { CARS, CORE, GEAR, gives, load, M, OWN, runTogether, studio } from './m2-loot-rig';

type S = Awaited<ReturnType<typeof studio>>;
const W = 'server-copy', AT = `${W}/mpmissions`, LIMITS = `${M}/cfglimitsdefinition.xml`; /** He removed this one himself, on purpose, before any accident; Studio cannot know that. */ const OLD = `${W}/profile/old.json`;
const HIS = { [`${M}/init.c`]: 'void main() {}', [`${M}/env/e.xml`]: '<env/>', [`${M}/expansion/a.json`]: '{"a":1}', [`${W}/profile/p.json`]: '{"p":1}', [`${W}/profile/deep/q.json`]: '{"q":1}', [`${W}/mods/Demo Gear/config/c.json`]: '{"c":1}', [`${W}/serverDZ.cfg`]: 'hostname = "x";' };
const patiently = async <T,>(what: () => T): Promise<T> => { for (let left = 30; ; left--) try { return what(); } catch (e) { if (!left || !['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e; await new Promise((r) => setTimeout(r, 100)); } };
const move = async (s: S, from: string, to: string) => { mkdirSync(dirname(s.full(to)), { recursive: true }); await patiently(() => renameSync(s.full(from), s.full(to))); };
const away = (s: S, ...paths: string[]) => { for (const p of paths) rmSync(s.full(p), { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); };
/** Every file of the working copy with its bytes: the test's own book, which the owner does not see. */
const book = (s: S, at = W): Map<string, string> => new Map(readdirSync(s.full(at), { withFileTypes: true }).flatMap((e): [string, string][] => (e.isDirectory() ? [...book(s, `${at}/${e.name}`)] : [[`${at}/${e.name}`, readFileSync(s.full(`${at}/${e.name}`), 'latin1')]])));
const emptyGone = (s: S, dir: string) => { const at = s.full(dir); if (!existsSync(at)) return; for (const e of readdirSync(at, { withFileTypes: true })) if (e.isDirectory()) emptyGone(s, `${dir}/${e.name}`); if (dir !== W && !readdirSync(at).length) rmSync(at, { recursive: true, maxRetries: 10, retryDelay: 100 }); };
/** Git keeps no empty commit; what he does can also end where it began. */
const commit = (s: S) => { emptyGone(s, W); if (s.repo.git('status', '--porcelain').trim()) s.commit(); };
const look = async (s: S, q = '') => { const r = await s.get(`/api/export${q}`); expect(r.status, JSON.stringify(r.body)).toBe(200); return { ...r.body, all: !!q }; };
const stock = (n: number, file = OWN, name = 'Log') => ({ kind: 'types', file, name, nominal: n });
const name = (p: string) => p.slice(W.length + 1);
const mapWrong = (now: any) => now.checks.some((c: any) => c.id === 'one-map');
/** Everything that Studio made for the server so far: the folders, finished or not, and its marks. */
const madeSoFar = (s: S) => [existsSync(s.full('studio/export')) ? readdirSync(s.full('studio/export')).sort() : [], s.repo.git('for-each-ref', '--format=%(refname) %(objectname)', 'refs/tags/studio-export', 'refs/studio-export')];
const ask = async (s: S, now: any, deletes: unknown) => s.post('/api/export', { token: now.token, all: !!now.all, deletes, ...(now.latest ? { notCopied: now.latest.id } : {}) });
/** Refused, with nothing made or written down, also not half. */
const refused = async (s: S, now: any, deletes: unknown, code: string) => { const was = JSON.stringify(madeSoFar(s)); const r = await ask(s, now, deletes); expect([r.status, r.body.error?.code]).toEqual([409, code]); expect(JSON.stringify(madeSoFar(s))).toBe(was); };
const make = async (s: S, after: 'copied' | 'not said') => { const now = await look(s); expect(now.blocked).toBe(false); if (!now.files.length) return; const r = await ask(s, now, gives(now)); expect(r.status, JSON.stringify(r.body)).toBe(201); if (after === 'copied') expect((await s.post('/api/export/copied', { id: r.body.latest.id })).status).toBe(200); };

/** While the map is not right: one line with facts, no list, no folder of an earlier export, and no new one whatever he says yes to. */
async function stopped(s: S, now?: any) {
  now ??= await look(s); expect(mapWrong(now)).toBe(true); expect(now.checks.map((c: any) => [c.id, c.level])).toEqual([['one-map', 'fix']]); expect(now.files).toEqual([]); expect(now.latest).toBeNull(); expect(now.blocked).toBe(true); expect(now.checks[0].items.length).toBeGreaterThan(0);
  for (const i of now.checks[0].items) expect(i.detail).not.toMatch(/\b(move|put|take|delete|remove|history|renamed|belongs)/i); await refused(s, now, [name(OLD)], 'export-blocked');
}
/** What Export must say when the working copy is as the book has it: the same lines as before the accident, and every file with the bytes of the book. */
function asTheBook(now: any, rows: string[], bookNow: Map<string, string>) {
  expect(now.blocked, JSON.stringify(now.checks.filter((c: any) => c.level === 'fix'))).toBe(false); expect(rowsOf(now)).toEqual(rows);
  for (const f of now.files) if (f.change !== 'delete') { const text = Buffer.from(bookNow.get(f.source ?? f.path)!, 'latin1'); expect(f.oid, f.path).toBe(createHash('sha1').update(`blob ${text.length}\0`).update(text).digest('hex')); }
}
const rowsOf = (now: any): string[] => now.files.map((f: any) => `${f.path} ${f.change} ${f.source ?? ''}`).sort();
let stocks = 20;

/** The accident, not saved in Git and then saved, a save in Studio after it, only the map put right, and then a repair by the book. */
async function through(s: S, accident: () => Promise<unknown> | unknown): Promise<{ map: boolean; would: string[]; saved: boolean }> {
  const before = await look(s); expect(before.blocked).toBe(false); const rows = rowsOf(before), meant = gives(before), was = book(s); expect(meant).toEqual([name(OLD)]);
  await accident(); emptyGone(s, W); const lost = [...was.keys()].filter((p) => !existsSync(s.full(p))); const now = await look(s); const map = mapWrong(now);
  if (map) await stopped(s, now); else if (lost.length) { expect(now.checks.find((c: any) => c.id === 'outside')).toMatchObject({ level: 'fix' }); await refused(s, now, gives(now), 'export-blocked'); }
  commit(s); let saved = false;
  if (existsSync(s.full(CARS))) { await s.save(stock(++stocks, CARS, 'DC_Wheel')); was.set(CARS, book(s).get(CARS)!); saved = true; } if (map) await stopped(s); // that save hid the lost files in the fifth review
  // only the map is put right. What else is lost would now be deleted on the server: it is named, and nothing is made without his yes to exactly that, which he does not give
  for (const p of book(s).keys()) if (!was.has(p)) away(s, p);
  for (const f of MAP_NEEDS) s.write(`${M}/${f}`, was.get(`${M}/${f}`)!); commit(s); const half = await look(s); expect(mapWrong(half)).toBe(false); const would = gives(half).filter((n) => !meant.includes(n));
  if (!half.blocked) {
    expect(would).toEqual(lost.filter((p) => !existsSync(s.full(p)) && !rows.some((r) => r.startsWith(`${p} new`))).map(name).sort()); // each file that the server can have, and no other
    await refused(s, half, [], 'deletes-not-agreed'); if (would.length) for (const yes of [[...meant, ...would.slice(1)]]) await refused(s, half, yes, 'deletes-not-agreed');
  }
  for (const [p, text] of was) s.write(p, text); commit(s); asTheBook(await look(s), rows, was); expect(book(s)).toEqual(was); return { map, would, saved };
}
/**
 * One that has every kind of file: on the server, approved since and not exported, in a folder that he did not say he copied, put in by hand since, taken out on purpose, and brought back to an earlier state on purpose (D-019).
 */
async function lived(o: { unsaid?: boolean } = {}): Promise<S> {
  const s = await studio({ ...HIS, [OLD]: '{}' }, { facts: false }); await s.save(load(GEAR)); await make(s, 'copied'); await s.save(stock(7)); if (o.unsaid) await make(s, 'not said'); await s.save(stock(11)); await s.save(stock(12, CARS, 'DC_Wheel')); await s.restore(await s.save(stock(15)));
  s.write(`${W}/later/l.json`, '{"l":1}'); s.write(`${W}/profile/p.json`, '{"p":2}'); away(s, OLD); s.commit(); expect(s.text(OWN)).toContain('<nominal>11</nominal>'); return s;
}

runTogether(); vi.setConfig({ testTimeout: 900_000 }); // each test here is a row of whole evenings with Studio, and GitHub's Windows is several times slower
describe.concurrent('an accident, and what can reach the server after it', () => {
  const drag = (from: string, to: string): [string, (s: S) => Promise<unknown>] => [`${from} dragged to ${to}`, (s) => move(s, from, to)]; const lost = (...p: string[]): [string, (s: S) => void] => [`${p.join(', ')} lost`, (s) => away(s, ...p)];
  const copy = (from: string, to: string): [string, (s: S) => void] => [`${from} copied to ${to}`, (s) => { for (const [p, text] of book(s, from)) s.write(to + p.slice(from.length), text); }];
  // each of these was a serious fault in one of the five reviews, or in Codex's checks of the plan. One after the other in the same working copy: after each of them it is as it was
  it.each<[string, { unsaid?: boolean }, [string, (s: S) => Promise<unknown> | void][]]>([
    ['his own folders: profile, that of a mod with its loot file that the game reads, one that he added after the last export', {}, [drag(`${W}/profile`, `${AT}/profile`), drag(`${W}/mods/Demo Gear`, `${AT}/Demo Gear`), drag(`${W}/later`, `${AT}/later`), drag(CORE, `${W}/profile/cfgeconomycore.xml`)]],
    ['the same, with a folder of which he did not say that he copied it', { unsaid: true }, [drag(`${W}/profile`, `${AT}/profile`), lost(OWN, `${W}/profile`)]],
    ['the map or a part of it in the wrong place, or under another name', {}, [drag(`${M}/expansion`, `${AT}/expansion`), ['the map slips into a folder with its own name', async (s) => { await move(s, M, `${W}/aside`); await move(s, `${W}/aside`, `${M}/demo.island`); }], drag(M, `${AT}/new.island`), drag(M, `${W}/profile/demo.island`)]],
    ['files that are gone, also with changes that he approved and did not export', {}, [lost(CORE, LIMITS, `${M}/db`, `${M}/env`, `${M}/expansion`), lost(M), lost(OWN), lost(M, `${W}/profile`)]],
    ['a backup beside the map, beside mpmissions, in the map, and of the whole folder mpmissions', {}, [copy(M, `${AT}/backup`), copy(M, `${W}/backup`), copy(M, `${M}/old`), copy(AT, `${W}/before`)]],
  ])('%s', async (_, o, accidents) => { const s = await lived(o); for (const [what, accident] of accidents) { const r = await through(s, () => accident(s)); expect(r.map, what).toBe(true); } });
  it('the reported accident, one step after the other: profile dragged into mpmissions with the map file lost, saved in Git by hand, a later save, only the map file put back (fifth review)', async () => {
    for (const unsaid of [false, true]) { const s = await lived({ unsaid }); const r = await through(s, async () => { await move(s, `${W}/profile`, `${AT}/profile`); away(s, OWN); }); expect(r).toEqual({ map: true, would: ['profile/deep/q.json', 'profile/p.json'], saved: true }); }
  });
  it('files of his own that are lost while the map is right: not the stop for the map, and still nothing without his yes', async () => {
    const s = await lived(); const r = await through(s, () => away(s, `${W}/profile`, `${M}/expansion`)); expect(r).toEqual({ map: false, would: ['mpmissions/demo.island/expansion/a.json', 'profile/deep/q.json', 'profile/p.json'], saved: true });
  });
  it('more than 200 files: each of them is on the list, and his yes has to name them all', async () => {
    const many = Object.fromEntries(Array.from({ length: 230 }, (_, i) => [`${W}/big/f${i}.json`, '{}'])); const s = await studio({ ...HIS, ...many }, { facts: false }); await s.save(load(GEAR)); await make(s, 'copied'); away(s, `${W}/big`); s.commit(); const now = await look(s); expect(gives(now)).toHaveLength(230);
    await refused(s, now, gives(now).slice(0, 200), 'deletes-not-agreed'); expect((await ask(s, now, gives(now))).body.latest.deletes).toHaveLength(230);
  });
  it('a map file that Git was told to ignore is in the working copy and not in the saved copy: Export says so (fifth review)', async () => {
    const s = await lived(); s.write('.gitignore', '**/cfgeconomycore.xml\n'); s.repo.git('rm', '-q', '--cached', CORE); s.commit(); await stopped(s); await stopped(s, await look(s, '?from=start')); expect((await look(s)).checks[0].items).toEqual([{ path: CORE, detail: 'Your map needs this file. It is in your working copy, and it is missing from the saved copy that Export uses.' }]);
  });
  // further accidents, one or two at a time, in a life of their own
  type Accident = { what: 'drag'; from: string; to: string } | { what: 'lose'; path: string } | { what: 'backup'; to: string };
  const from = fc.constantFrom(`${W}/profile`, `${W}/profile/deep`, `${W}/later`, `${W}/mods/Demo Gear`, `${W}/mods`, `${M}/expansion`, `${M}/db`, `${M}/env`, M, OWN, CORE, LIMITS); const to = fc.constantFrom(AT, M, `${W}/profile`, `${W}/later`, W, `${W}/new folder`, `${AT}/new folder`);
  const accident: fc.Arbitrary<Accident> = fc.oneof({ weight: 5, arbitrary: fc.record({ what: fc.constant('drag' as const), from, to }) }, { weight: 2, arbitrary: fc.record({ what: fc.constant('lose' as const), path: from }) }, { weight: 1, arbitrary: fc.record({ what: fc.constant('backup' as const), to: fc.constantFrom(`${W}/backup`, `${AT}/backup`, `${M}/backup`) }) });
  async function happen(s: S, a: Accident): Promise<void> {
    if (a.what === 'backup') { for (const [p, text] of book(s)) if (p.startsWith(`${M}/`) && !p.startsWith(`${a.to}/`)) s.write(a.to + p.slice(M.length), text); return; } if (a.what === 'lose') return away(s, a.path);
    const dest = `${a.to}/${a.from.split('/').at(-1)}`; if (existsSync(s.full(a.from)) && !existsSync(s.full(dest)) && !`${dest}/`.startsWith(`${a.from}/`)) await move(s, a.from, dest);
  }
  it('any folder dragged anywhere, files lost, a backup: never a folder that deletes what he did not say, and after a repair Export says what the book asks for', async () => {
    const seen = { stopped: 0, not: 0, would: 0 }; const both = [await lived(), await lived({ unsaid: true })]; // the same two all the time: after each accident they are as they were
    await fc.assert(fc.asyncProperty(fc.array(accident, { minLength: 1, maxLength: 2 }), fc.nat(1), async (accidents, k) => {
      const s = both[k]!; const r = await through(s, async () => { for (const a of accidents) await happen(s, a); }); seen[r.map ? 'stopped' : 'not']++; if (r.would.length) seen.would++;
    }), { ...params(3), endOnFailure: true /* the two go on in time, so a smaller case would start from a broken one */, examples: [[[{ what: 'drag', from: `${W}/mods`, to: AT }, { what: 'lose', path: OWN }], 1]] });
    if (process.env.PROPERTY_RUNS) console.log(JSON.stringify(seen)); expect(seen.stopped).toBeGreaterThan(0);
  }, 180_000 * (params(3).numRuns! + 2));
});

describe.concurrent('his yes is for one list', () => {
  const A = `${W}/profile/p.json`, B = `${W}/profile/deep/q.json`; const start = async () => { const s = await studio(HIS, { facts: false }); await s.save(stock(5)); await make(s, 'copied'); return s; };
  it('as many files to delete, but others; the same ones, but another file to copy: the old yes, the old list, or both make nothing', async () => {
    const s = await start(); away(s, A); await s.repo.git('add', '-A'); s.commit(); const first = await look(s); expect(gives(first)).toEqual([name(A)]);
    s.write(A, HIS[A]!); away(s, B); s.commit(); const other = await look(s); expect(gives(other)).toEqual([name(B)]); await refused(s, first, gives(first), 'plan-changed'); await refused(s, other, gives(first), 'deletes-not-agreed'); await refused(s, first, gives(other), 'plan-changed');
    await s.save(stock(6)); const more = await look(s); expect(gives(more)).toEqual(gives(other)); await refused(s, other, gives(other), 'plan-changed'); // the same file to delete, and one to copy beside it
    await s.save(stock(7)); await refused(s, more, gives(more), 'plan-changed'); const last = await look(s); for (const yes of [undefined, null, true, 'all', [], [name(B), name(B)].slice(1).concat('x'), [name(B).toUpperCase()], [B], { 0: name(B), length: 1 }, [[name(B)]]]) await refused(s, last, yes, 'deletes-not-agreed'); expect((await ask(s, last, gives(last))).status).toBe(201);
  });
  it('the other list, the answer about the folder before, a save and a restore: each makes it another list', async () => {
    const s = await start(); away(s, A); s.commit(); const now = await look(s), all = await look(s, '?from=start'); expect(all.token).not.toBe(now.token); expect(gives(all)).toEqual(gives(now)); expect((await s.post('/api/export', { token: now.token, all: true, deletes: gives(now) })).body.error.code).toBe('plan-changed');
    const made = (await ask(s, now, gives(now))).body; expect(made.token).not.toBe(now.token); expect(made.latest).toMatchObject({ current: true, deletes: gives(now) }); await refused(s, { ...now, latest: made.latest }, gives(now), 'plan-changed');
    const saved = await s.save(stock(9)); const then = await look(s); expect(then.latest).toMatchObject({ current: false }); await refused(s, made, gives(now), 'plan-changed'); await s.restore(saved); const back = await look(s); expect(back.latest).toMatchObject({ current: true, deletes: gives(now) }); expect([now.token, made.token, then.token]).not.toContain(back.token); await refused(s, made, gives(now), 'plan-changed'); // the same list as when the folder was made, and still he is asked anew
    expect((await s.post('/api/export/copied', { id: back.latest.id })).status).toBe(200); expect(gives(await look(s))).toEqual([]); // from now on the server does not have it
  });
  it('a folder made before the map went wrong: not a word about it during the stop, and it is there again afterwards', async () => {
    const s = await start(); away(s, A); s.commit(); const now = await look(s); const { latest } = (await ask(s, now, gives(now))).body; const kept = s.text(CORE); away(s, CORE); await stopped(s); s.commit(); await stopped(s); expect(JSON.stringify(await look(s))).not.toContain(name(A)); s.write(CORE, kept); s.commit(); expect((await look(s)).latest).toEqual(latest);
  });
  it('a file that only gets other capitals: the old name is one to delete, so it needs his yes, and the new one is there to copy', async () => {
    const s = await start(); const to = `${W}/profile/P.json`; await move(s, A, `${W}/x`); await move(s, `${W}/x`, to); s.repo.git('rm', '-q', '--cached', A); s.commit(); const now = await look(s); expect(rowsOf(now)).toEqual([`${to} new `, `${A} delete `].sort()); await refused(s, now, [], 'deletes-not-agreed'); expect((await ask(s, now, [name(A)])).status).toBe(201);
  });
});

it('what Export cannot see, and whoever helps must: the newest saved version, or the one of the last save with a whole map, can be without what he approved (Codex, 30 December, X-1)', async () => {
  for (const onServer of [true, false]) {
    const s = await studio(HIS, { facts: false }); const supplied = s.text(CARS); await s.save(stock(11, CARS, 'DC_Wheel')); if (onServer) await make(s, 'copied'); const approved = s.text(CARS); expect(approved).not.toBe(supplied);
    s.write(CARS, supplied.replace('</types>', '<!-- 1.1 -->\n</types>')); s.commit(); /* an update of the mod, with its own numbers */ await s.save(stock(4)); const wrong = s.text(CARS), map = s.text(CORE); away(s, CORE); s.commit(); await stopped(s);
    s.write(CORE, map); s.commit(); let now = await look(s); expect(now.blocked).toBe(false); expect(gives(now)).toEqual([]); expect(now.files.find((f: any) => f.path === CARS)).toMatchObject({ change: 'replace' }); expect(s.text(CARS)).toBe(wrong); // no deletion, and his 11 would be gone
    s.write(CARS, supplied); s.commit(); now = await look(s); expect(rowsOf(now).some((r) => r.startsWith(CARS))).toBe(onServer); // the older copy of the server, put back: when the server never got the 11, the file is on no list at all
    s.write(CARS, approved.replace('</types>', '<!-- 1.1 -->\n</types>')); s.commit(); asTheBook(await look(s), [`${CARS} replace `, `${OWN} replace `].sort(), book(s)); // both what he approved and what the update brought
  }
});
