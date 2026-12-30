// The advice on Export about the map, followed to the letter, through the whole service (one-map.ts; the steps: ui/src/export/model.ts). Four reviews of pull request 111 found a sentence that, done as it says, put files that the
// server needs on the list to delete or to replace. So here an owner has an accident and does what the screen says. He goes by the words and the files on the screen alone; what the test knows more than he does only judges the end:
// Export must then say exactly what it said before the accident, file by file and byte by byte. Nothing more to delete or to replace, and nothing that he approved lost. "Ask for help" is a safe end too.
// A longer random run, for a hunt: PROPERTY_SEED=<number> PROPERTY_RUNS=<runs> npx vitest run packages/service/test/map-advice.test.ts
import { describe, it, expect } from 'vitest';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import fc from 'fast-check';
import { mapFaults, MAP_NEEDS, missingFiles } from '../src/api/one-map';
import { mapSteps, MISSING } from '../../ui/src/export/model';
import { params } from '../../core/test/property-helpers';
import { CORE, core, FILES, GEAR, load, M, OWN, runTogether, studio, type, types } from './m2-loot-rig';

type S = Awaited<ReturnType<typeof studio>>;
const W = 'server-copy', AT = `${W}/mpmissions`, LIMITS = `${M}/cfglimitsdefinition.xml`; /** He removed this one himself, on purpose, before any accident; Studio cannot know that. */ const OLD = `${W}/profile/old.json`;
const HIS = { [`${M}/init.c`]: 'void main() {}', [`${M}/env/e.xml`]: '<env/>', [`${M}/expansion/a.json`]: '{"a":1}', [`${W}/profile/p.json`]: '{"p":1}', [`${W}/profile/deep/q.json`]: '{"q":1}', [`${W}/mods/Demo Gear/config/c.json`]: '{"c":1}', [`${W}/serverDZ.cfg`]: 'hostname = "x";' };
const patiently = async <T,>(what: () => T): Promise<T> => { for (let left = 30; ; left--) try { return what(); } catch (e) { if (!left || !['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e; await new Promise((r) => setTimeout(r, 100)); } };
const move = async (s: S, from: string, to: string) => { mkdirSync(dirname(s.full(to)), { recursive: true }); await patiently(() => renameSync(s.full(from), s.full(to))); };
const away = (s: S, ...paths: string[]) => { for (const p of paths) rmSync(s.full(p), { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); };
/** Every file of the working copy with its bytes: the test's own book, which the owner does not see. */
const book = (s: S, at = W): Map<string, string> => new Map(readdirSync(s.full(at), { withFileTypes: true }).flatMap((e): [string, string][] => (e.isDirectory() ? [...book(s, `${at}/${e.name}`)] : [[`${at}/${e.name}`, readFileSync(s.full(`${at}/${e.name}`), 'latin1')]])));
const emptyGone = (s: S, dir: string) => { const at = s.full(dir); if (!existsSync(at)) return; for (const e of readdirSync(at, { withFileTypes: true })) if (e.isDirectory()) emptyGone(s, `${dir}/${e.name}`); if (dir !== W && !readdirSync(at).length) rmdirSync(at); };
/** Git keeps no empty commit; what he does can also end where it began. */
const commit = (s: S) => { if (s.repo.git('status', '--porcelain').trim()) s.commit(); };
const look = async (s: S) => { const r = await s.get('/api/export'); expect(r.status, JSON.stringify(r.body)).toBe(200); return r.body; };
const list = (now: any): string[] => now.files.map((f: any) => `${f.path} ${f.change} ${f.source ?? ''} ${f.oid}`).sort();
const make = async (s: S, copied: boolean) => { const now = await look(s); expect(now.blocked).toBe(false); if (!now.files.length) return; const r = await s.post('/api/export', { token: now.token, ...(now.latest ? { notCopied: now.latest.id } : {}) }); expect(r.status, JSON.stringify(r.body)).toBe(201); if (copied) expect((await s.post('/api/export/copied', { id: r.body.latest.id })).status).toBe(200); };
const stock = (n: number) => ({ kind: 'types', file: OWN, name: 'Log', nominal: n });

/** What the screen shows while the map is not right, all of it. No list, no folder, one line, and no sentence that sends anything away but what he says is his own backup. */
async function screen(s: S) {
  const now = await look(s); if (!now.checks.some((c: any) => c.id === 'one-map')) return null;
  expect(now.checks).toHaveLength(1); expect(now.files).toEqual([]); expect(now.blocked).toBe(true); expect((await s.post('/api/export', { token: now.token })).status).toBe(409);
  const { items, map } = now.checks[0]; const steps: string[] = mapSteps(map); const words = [...items.map((i: any) => i.detail), ...steps, ...map.missing.map((f: any) => MISSING[f.known as keyof typeof MISSING])];
  for (const t of words) { expect(t).not.toMatch(/\b(delete|move .* out|take .* (out|away)|remove (it|them|this))\b/i); if (/history/i.test(t)) expect(t).toContain('Do not go back in History'); if (/outside server-copy/.test(t)) expect(t).toMatch(/^If you put a backup or another map here yourself, keep it outside server-copy\./); }
  expect(steps.join(' ')).toMatch(/ask for help/i); return { items, map, steps } as { items: { path: string; detail: string }[]; map: any; steps: string[] };
}

/**
 * He does what the steps say, one after the other. `newest`: he can tell which version of a file is the newest (with help), which the step asks of him. What he removed on purpose (OLD) he leaves away. `mine`: the folders that he put there
 * himself as a backup or another map; of any other folder he knows nothing. `fromPlace`: he finds the missing files where they lie now, by their names, and moves them back; otherwise he copies them in and leaves the others where they are.
 */
async function follow(s: S, newest: Map<string, string>, o: { mine?: string[]; fromPlace?: boolean } = {}): Promise<'right' | 'help'> {
  for (let i = 0; i < 4; i++) {
    const seen = await screen(s); if (!seen) return 'right'; const { items, map, steps } = seen; const says = (t: string) => steps.some((x) => x.includes(t)); if (map.atStart) { expect(steps).toHaveLength(2); expect(says('Leave this folder as it is')).toBe(true); return 'help'; }
    const put = map.missing.filter((f: any) => f.path !== OLD); const odd = items.map((x) => x.path).filter((p) => !p.startsWith(`${M}/`) || p !== CORE);
    if (put.length) {
      expect(says('Put back')).toBe(true); expect(says('Use the newest version: an older copy would undo changes you approved')).toBe(true);
      for (const { path } of put) { const text = newest.get(path); expect(text, `${path} is called missing, and it never was there`).toBeDefined(); s.write(path, text!); }
      // he put it back in its old place: then it does not lie in the wrong one any more. He goes by the names of the missing files, below the folders that the screen names or that are beside the old place
      if (o.fromPlace) for (const p of [...book(s).keys()]) if (!newest.has(p) && put.some((f: any) => p.endsWith(`/${f.path.split('/').at(-1)}`) && newest.get(f.path) === s.text(p)) && !(o.mine ?? []).some((m) => p.startsWith(`${m}/`))) away(s, p);
    }
    for (const p of map.never) { expect(says('Copy it from the same place on your server') || says('Copy them from the same place on your server')).toBe(true); s.write(p, p === CORE ? core() : FILES[p]!); newest.set(p, p === CORE ? core() : FILES[p]!); }
    if (o.mine?.length && says('keep it outside server-copy')) { for (const m of o.mine) { for (const { path } of map.missing) expect(path.startsWith(`${m}/`)).toBe(false); away(s, m); } }
    emptyGone(s, W); commit(s); if (!put.length && !map.never.length && !o.mine?.length && odd.length) return 'help'; // nothing that he knows of: "leave everything as it is and ask for help"
  }
  throw new Error('the advice goes round in a circle');
}

/** The accident, and then what the screen says: Export must be back where it was. */
async function through(s: S, accident: () => Promise<unknown> | unknown, o: Parameters<typeof follow>[2] = {}): Promise<{ missing: string[]; stopped: boolean }> {
  const before = await look(s); expect(before.blocked).toBe(false); const was = book(s); await accident(); emptyGone(s, W); commit(s); const seen = await screen(s); const lost = [...was.keys()].filter((p) => !existsSync(s.full(p)));
  if (!seen) { for (const p of book(s).keys()) if (!was.has(p)) away(s, p); for (const [p, text] of was) s.write(p, text); emptyGone(s, W); commit(s); return { missing: lost, stopped: false }; } // no question of the map: put back by the test
  const missing = seen.map.missing.map((f: any) => f.path); for (const p of lost) expect(missing, 'a file that went is not in the list').toContain(p);
  expect(await follow(s, new Map(was), o)).toBe('right'); const after = await look(s); expect(after.blocked).toBe(false); expect(list(after)).toEqual(list(before)); expect(book(s)).toEqual(was); return { missing, stopped: true };
}
/** One that has every kind of file: on the server, approved since and not exported, in a folder not said to be copied, put in by hand since, and taken out on purpose. */
async function lived(o: { unsaid?: boolean } = {}): Promise<S> {
  const s = await studio({ ...HIS, [OLD]: '{}' }, { facts: false }); await s.save(load(GEAR)); await make(s, true); await s.save(stock(7)); if (o.unsaid) await make(s, false); await s.save(stock(11));
  s.write(`${W}/later/l.json`, '{"l":1}'); s.write(`${W}/profile/p.json`, '{"p":2}'); away(s, OLD); s.commit(); return s;
}

runTogether();
describe.concurrent('an owner who has an accident and does exactly what Export says', () => {
  // each of these was a serious fault in one of the four reviews, or in Codex's check of the plan. One after the other in the same working copy: after each of them it is as it was
  const drag = (from: string, to: string): [string, (s: S) => Promise<unknown>] => [`${from} dragged to ${to}`, (s) => move(s, from, to)]; const lost = (...p: string[]): [string, (s: S) => void] => [`${p.join(', ')} lost`, (s) => away(s, ...p)];
  it.each<[string, [string, (s: S) => Promise<unknown> | void][]]>([
    ['his own folders: profile, that of a mod with its loot file that the game reads, one that he added after the last export', [drag(`${W}/profile`, `${AT}/profile`), drag(`${W}/mods/Demo Gear`, `${AT}/Demo Gear`), drag(`${W}/later`, `${AT}/later`), drag(CORE, `${W}/profile/cfgeconomycore.xml`)]],
    ['the map or a part of it in the wrong place, or under another name', [drag(`${M}/expansion`, `${AT}/expansion`), ['the map slips into a folder with its own name', async (s) => { await move(s, M, `${W}/aside`); await move(s, `${W}/aside`, `${M}/demo.island`); }], drag(M, `${AT}/new.island`), drag(M, `${W}/profile/demo.island`)]],
    ['files that are gone, also with changes that he approved and did not export', [lost(CORE, LIMITS, `${M}/db`, `${M}/env`, `${M}/expansion`), lost(M), lost(OWN), lost(M, `${W}/profile`)]],
  ])('%s', async (_, accidents) => { const s = await lived(); for (const [what, accident] of accidents) { const r = await through(s, () => accident(s), { fromPlace: true }); expect(r.stopped, what).toBe(true); expect(r.missing, what).toContain(OLD); } });
  it('a backup that he made himself, beside the map, beside mpmissions, in the map, or of the whole folder mpmissions: he keeps it elsewhere, and nothing of the server is touched', async () => {
    const s = await lived(); for (const [to, from] of [[`${AT}/backup`, M], [`${W}/backup`, M], [`${M}/old`, M], [`${W}/before`, AT]] as const) { const copy = [...book(s, from)]; const r = await through(s, () => { for (const [p, text] of copy) s.write(to + p.slice(from.length), text); }, { mine: [to] }); expect(r, to).toEqual({ missing: [OLD], stopped: true }); }
  });
  it('a backup of his own, and by the same evening profile in the wrong place: the backup goes, profile comes back', async () => {
    const s = await lived(); const copy = [...book(s, M)]; const r = await through(s, async () => { for (const [p, text] of copy) s.write(`${W}/backup${p.slice(M.length)}`, text); await move(s, `${W}/profile`, `${AT}/profile`); }, { mine: [`${W}/backup`], fromPlace: true }); expect(r.missing.length).toBe(3);
  });
  it('what Studio knows of each file: what the server has, an older version of it, perhaps, or nothing (Codex on the plan of 30 December)', async () => {
    const s = await lived({ unsaid: true }); await move(s, `${W}/later`, `${AT}/later`); away(s, OWN, CORE, `${M}/env`); s.commit(); const seen = (await screen(s))!; expect(new Map(seen.map.missing.map((f: any) => [f.path, f.known]))).toEqual(new Map([[CORE, 'server'], [OWN, 'newer'], [`${M}/env/e.xml`, 'server'], [`${W}/later/l.json`, 'saved'], [OLD, 'server']]));
    const t = await studio(HIS, { facts: false }); await t.save({ kind: 'types', file: OWN, name: 'Log', nominal: 9 }); await make(t, false); away(t, OWN); t.commit(); expect((await screen(t))!.map.missing).toEqual([{ path: OWN, known: 'newer' }]); /* the folder held the new one, and he has not said that he copied it */
    const u = await studio(HIS, { facts: false }); await u.save(stock(9)); await make(u, true); u.write(`${M}/custom/n.xml`, '<n/>'); u.commit(); await make(u, false); away(u, OWN, `${M}/custom`); u.commit(); expect((await screen(u))!.map.missing).toEqual([{ path: `${M}/custom/n.xml`, known: 'perhaps' }, { path: OWN, known: 'server' }]);
  });
  it('what he removed on purpose stays away, and is still on the list to delete when the map is right again', async () => {
    const s = await lived(); expect(list(await look(s)).some((l) => l.startsWith(`${OLD} delete`))).toBe(true); const r = await through(s, () => move(s, `${W}/profile`, `${AT}/profile`), { fromPlace: true }); expect(r.missing).toContain(OLD);
  });
  it('two maps from the start, or a folder that the server can have: "ask for help", and nothing is done', async () => {
    const two = `${AT}/two.map/init.c`; const s = await studio({ ...HIS, [two]: 'x' }, { facts: false }); await s.save(stock(5)); const was = book(s); expect(await follow(s, was)).toBe('help'); expect(book(s)).toEqual(was); away(s, dirname(two)); s.commit(); expect(await follow(s, was)).toBe('help'); expect((await screen(s))!.map.missing.map((f: any) => f.path)).toEqual([two]);
  });
  it('a map that never had its list of loot files here: from the server, and the example in profile is no word about moving it', async () => {
    const s = await studio({ ...HIS, [CORE]: null }, { facts: false }); await s.save(stock(5)); expect(await follow(s, book(s))).toBe('right'); expect(list(await look(s)).map((l) => l.split(' ').slice(0, 2).join(' '))).toEqual([`${CORE} new`, `${OWN} replace`]);
  });
  // further accidents, one or two at a time, in a life of their own
  type Accident = { what: 'drag'; from: string; to: string } | { what: 'lose'; path: string } | { what: 'backup'; to: string } | { what: 'stray'; to: string };
  const from = fc.constantFrom(`${W}/profile`, `${W}/profile/deep`, `${W}/later`, `${W}/mods/Demo Gear`, `${W}/mods`, `${M}/expansion`, `${M}/db`, `${M}/env`, M, OWN, CORE, LIMITS); const to = fc.constantFrom(AT, M, `${W}/profile`, `${W}/later`, W, `${W}/new folder`, `${AT}/new folder`);
  const accident: fc.Arbitrary<Accident> = fc.oneof({ weight: 5, arbitrary: fc.record({ what: fc.constant('drag' as const), from, to }).filter((d) => d.from !== `${W}/later` || d.to === AT) /* a folder of his own that no export and no save ever held, moved to where nothing is wrong: nobody can tell that from a move he meant */ }, { weight: 2, arbitrary: fc.record({ what: fc.constant('lose' as const), path: from }) }, { weight: 1, arbitrary: fc.record({ what: fc.constant('backup' as const), to: fc.constantFrom(`${W}/backup`, `${AT}/backup`, `${M}/backup`) }) });
  async function happen(s: S, a: Accident): Promise<string[]> {
    if (a.what === 'backup') { for (const [p, text] of book(s)) if (p.startsWith(`${M}/`) && !p.startsWith(`${a.to}/`)) s.write(a.to + p.slice(M.length), text); return existsSync(s.full(a.to)) ? [a.to] : []; }
    if (a.what === 'lose') { away(s, a.path); return []; } if (a.what === 'stray') return [];
    const dest = `${a.to}/${a.from.split('/').at(-1)}`; if (existsSync(s.full(a.from)) && !existsSync(s.full(dest)) && !`${dest}/`.startsWith(`${a.from}/`)) await move(s, a.from, dest); return [];
  }
  it('any folder dragged anywhere, files lost, a backup: afterwards Export says what it said before', async () => {
    const seen = { stopped: 0, not: 0 }; const both = [await lived(), await lived({ unsaid: true })]; // the same two all the time: after each accident they are as they were
    await fc.assert(fc.asyncProperty(fc.array(accident, { minLength: 1, maxLength: 2 }), fc.nat(1), async (accidents, k) => {
      const s = both[k]!;
      const mine: string[] = []; const r = await through(s, async () => { for (const a of accidents) mine.push(...(await happen(s, a))); }, { mine, fromPlace: true }); seen[r.stopped ? 'stopped' : 'not']++;
    }), { ...params(5), endOnFailure: true /* the two go on in time, so a smaller case would start from a broken one */, examples: [[[{ what: 'drag', from: `${W}/mods`, to: AT }, { what: 'lose', path: OWN }], 1]] });
    if (process.env.PROPERTY_RUNS) console.log(JSON.stringify(seen)); expect(seen.stopped).toBeGreaterThan(0);
  }, 60_000 * (params(5).numRuns! + 2));
});

// the same by the paths alone, thousands of times
const under = (p: string, dir: string) => p.toLowerCase().startsWith(`${dir.toLowerCase()}/`);
it('whatever is moved, renamed or lost while the map is wrong: the list has every file that is not in its place, and no other', () => {
  const all = [...MAP_NEEDS.map((f) => `${M}/${f}`), ...Object.keys(HIS), GEAR]; const dirs = [...new Set(all.flatMap((p) => p.split('/').slice(1).map((_, i, x) => `${W}/${x.slice(0, i + 1).join('/')}`)))]; let stopped = 0;
  fc.assert(fc.property(fc.array(fc.tuple(fc.constantFrom(...dirs), fc.option(fc.constantFrom(AT, M, W, `${W}/profile`, `${AT}/x`, `${W}/x`))), { minLength: 1, maxLength: 4 }), (moves) => {
    let now = [...all]; for (const [f, t] of moves) now = now.flatMap((p) => (p !== f && !under(p, f)) || (t && `${t}/`.startsWith(`${f}/`)) ? [p] : t === null ? [] : [`${t}/${f.split('/').at(-1)}${p.slice(f.length)}`]); now = [...new Set(now)];
    if (!mapFaults(now, all, W).length) return; stopped++; expect(missingFiles(new Map(all.map((p) => [p, 'server'])), now, [], W).map((f) => f.path)).toEqual(all.filter((p) => !now.includes(p)).sort());
  }), params(2000)); expect(stopped).toBeGreaterThan(params(2000).numRuns! / 4);
});
