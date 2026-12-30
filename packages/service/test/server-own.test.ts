// What the running server keeps for itself (storage_1 and the like, battleye) and Export: it is never copied, replaced or deleted, Studio never reads or changes it, and nothing stops for it either (R-12; Codex X-2 of
// 29 December, F-680, F-682, F-683). And the other side: every file Studio goes by, and that Git was told to ignore, is named (Codex X-12). SYNTHETIC data.
import { describe, it, expect } from 'vitest';
import { existsSync, rmSync } from 'node:fs';
import { perhapsKept, serverKeeps } from '../src/api/missions';
import { studioGoesBy } from '../src/api/workspace';
import { changedFilesSince } from '../src/batch/changes';
import { CARS, CORE, core, FILES, GEAR, load, M, OWN, runTogether, studio as withFacts, type, types } from './m2-loot-rig';

type S = Awaited<ReturnType<typeof withFacts>>;
const studio = (files: Record<string, string | null> = {}) => withFacts(files, { facts: false }); const LIMITS = `${M}/cfglimitsdefinition.xml`, MAP = 'server-copy/map';
const outside = { [LIMITS]: null, [CORE]: null, [OWN]: null, [`${MAP}/cfglimitsdefinition.xml`]: FILES[LIMITS]!, [`${MAP}/cfgeconomycore.xml`]: core(), [`${MAP}/db/types.xml`]: FILES[OWN]! };
const stock = (file: string, name: string, nominal: number) => ({ kind: 'types', file, name, nominal });
const state = async (s: S, q = '') => { const r = await s.get(`/api/export${q}`); expect(r.status, JSON.stringify(r.body)).toBe(200); return r.body; };
const free = async (s: S, q = '') => { const now = await state(s, q); expect(now.checks.filter((c: any) => c.level === 'fix')).toEqual([]); expect(now.blocked).toBe(false); return now; };
/** Export stops only for the map that lies elsewhere (D-053), and shows no list then: so none of these files is on one either. What it found of them is kept beside it. */
const elsewhere = async (s: S, q = '') => { const now = await state(s, q); expect(now.checks.map((c: any) => c.id)).toEqual(['one-map']); expect(now.files).toEqual([]); expect(now.checks[0].map.waiting.filter((c: any) => c.level === 'fix')).toEqual([]); expect(now.blocked).toBe(true); expect((await s.post('/api/export', { token: now.token })).status).toBe(409); return now; };
const found = (now: any, id: string) => [...now.checks, ...(now.checks[0]?.map?.waiting ?? [])].find((c: any) => c.id === id);
const list = (now: any): string[] => now.files.map((f: any) => `${f.path} ${f.change}`); const own = (now: any): string[] => found(now, 'server-own')?.items.map((i: any) => i.path) ?? [];
const exported = async (s: S) => { const now = await free(s); const r = await s.post('/api/export', { token: now.token, ...(now.latest ? { notCopied: now.latest.id } : {}) }); expect(r.status, JSON.stringify(r.body)).toBe(201); expect((await s.post('/api/export/copied', { id: r.body.latest.id })).status).toBe(200); return s.full(`studio/export/${r.body.latest.id}`); };
const gone = (s: S, ...paths: string[]) => { for (const p of paths) rmSync(s.full(p), { recursive: true, maxRetries: 10, retryDelay: 100 }); s.commit(); };

it('goes by the path alone: which files are the server\'s own, and which only have such a name', () => {
  for (const p of ['mpmissions/a.map/storage_1/x.bin', 'mpmissions/a.map/STORAGE_-2/d/x.xml', 'mpmissions/group/a.map/storage_1/x', 'mpmissions/backup 29.12/a.map/storage_1/x', 'mpmissions/a.map/a.map/storage_1/x', 'mpmissions/a.map/backup/a.map/storage_1/x', 'storage_1/x', 'map/storage_12/x', 'sakhal/my.map/storage_1/x', 'battleye/bans.txt', 'profile/BattlEye/x/y.xml']) expect(serverKeeps(`server-copy/${p}`, 'server-copy'), p).toBe(true);
  for (const p of ['mods/storage_1/x.xml', 'mods/Demo/battleye/x.xml', 'mods/Demo/dayz.example/storage_1/x', 'profile/mods/storage_1/x', 'mpmissions/a.map/mod_loot/storage_1/x.xml', 'map/mod_loot/battleye/x.xml', 'mpmissions/a.map/extra/storage_1/x.xml', 'mpmissions/a.map/battleye/x.xml', 'mpmissions/storage_1/x', 'map/storage_x/y', 'map/storage_1', 'map/my_storage_1/x']) expect(serverKeeps(`server-copy/${p}`, 'server-copy'), p).toBe(false);
  expect(serverKeeps('elsewhere/storage_1/x', 'server-copy')).toBe(false);
});
it('knows which of these folders only have such a name, as far as Studio can see', () => {
  const at = (...files: string[]) => perhapsKept(files.map((p) => `server-copy/${p}`), 'server-copy').map((p) => p.slice('server-copy/'.length));
  expect(at('profile/Some/storage_1/a.json', 'profile/Some/Storage_1/b.json', 'profile/x/BattlEye/c.xml', 'storage_2/d', 'mpmissions/a.map/v1.2/storage_1/x')).toEqual(['profile/Some/storage_1', 'profile/x/BattlEye', 'storage_2', 'mpmissions/a.map/v1.2/storage_1']);
  expect(at('map/storage_1/a', 'map/cfgeconomycore.xml', 'two/storage_1/a', 'two/CfgLimitsDefinition.xml', 'three/storage_1/a', 'three/db/types.xml', 'battleye/x', 'profile/BattlEye/x', 'mpmissions/a.map/storage_1/a', 'mods/X/storage_1/a', 'mpmissions/x/b.map/storage_1/a', 'mpmissions/x/b.map/db/types.xml')).toEqual([]);
});
it('names every kind of file that Studio goes by, also those that are no settings file', () => {
  const by = ['a.xml', 'b.json', 'x/traders/traders.map', 'x/Traders/more.map', 'mpmissions/a.map/areaflags.map'].map((p) => `server-copy/${p}`); expect(studioGoesBy([...by, ...['a.txt', 'x/more.map', 'mods/P/areaflags.map', 'x/traders/more.txt'].map((p) => `server-copy/${p}`)], 'server-copy')).toEqual(by);
});

runTogether();
describe.concurrent('what the running server keeps for itself', () => {
  // the map outside mpmissions stops Export since 30 December (D-053), for itself and not for these files
  it.each([[`${M}/storage_1`, {}], [`${MAP}/storage_1`, outside], ['server-copy/battleye', {}], ['server-copy/profile/BattlEye', {}]] as const)('%s, held by Git and changed, damaged, emptied or deleted there: on no list, nothing stops, and the rest is exported', async (folder, map) => {
    const at = [`${folder}/data.bin`, `${folder}/types.xml`]; const s = await studio({ ...map, ...Object.fromEntries(at.map((p) => [p, types(type('A'))])) }); const there = folder.startsWith(MAP), main = there ? `${MAP}/db/types.xml` : OWN, look = there ? elsewhere : free;
    expect((await s.post('/api/proposals', stock(at[1]!, 'A', 5))).body.error.message).toContain('is a file that the running server keeps for itself'); expect((await s.get('/api/workspace')).body.files.filter((f: any) => f.path.startsWith(folder))).toEqual([]);
    await s.save(stock(main, 'Log', 9)); const nothing = async (held: string[]) => { const now = await look(s); expect(list(now)).toEqual([]); expect(own(now)).toEqual(held); expect(list(await look(s, '?from=start'))).toEqual(there ? [] : [`${main} replace`]); };
    if (!there) { const first = await exported(s); expect(existsSync(`${first}/${folder.slice('server-copy/'.length)}`)).toBe(false); } await nothing(at);
    s.write(at[0]!, 'not saved in Git'); await nothing(at); const now = await state(s); expect(found(now, 'outside')).toBeUndefined(); expect(found(now, 'server-own').items.map((i: any) => /not saved in Git/.test(i.detail))).toEqual([true, false]); for (const text of ['<types><type', '', types(type('B'))]) { for (const p of at) s.write(p, text); s.commit(); await nothing(at); }
    gone(s, at[0]!); await nothing([at[1]!]); gone(s, folder); await nothing([]); s.write(at[1]!, 'back'); s.commit(); await nothing([at[1]!]);
  });
  it('the whole map is gone or moved: Export stops, and what the players own is on no list (F-682, D-053)', async () => {
    const two = 'server-copy/mpmissions/two.map'; const s = await studio({ [`${two}/storage_1/data.bin`]: 'x', [`${two}/db/types.xml`]: types(type('B')) }); await s.save(stock(OWN, 'Log', 9)); expect(own(await elsewhere(s))).toEqual([`${two}/storage_1/data.bin`]); gone(s, two); const lost = (now: any) => now.checks[0].map.missing.map((f: any) => f.path); expect(lost(await elsewhere(s))).toEqual([`${two}/db/types.xml`]);
    const u = await studio({ [`${M}/storage_1/data.bin`]: 'x' }); await u.save(stock(OWN, 'Log', 9)); await exported(u); gone(u, M); expect(lost(await elsewhere(u))).toEqual([CORE, LIMITS, OWN]);
    const t = await studio({ ...outside, [`${MAP}/storage_1/data.bin`]: 'x' }); await t.save(stock(`${MAP}/db/types.xml`, 'Log', 9)); gone(t, MAP); for (const p of [CORE, OWN, LIMITS]) t.write(p, FILES[p]!); t.commit(); expect(list(await free(t)).filter((l) => l.includes('storage'))).toEqual([]);
  });
  it('an export folder that an older Studio made says nothing about them either', async () => {
    const s = await studio({ [`${M}/storage_1/a.bin`]: 'x' }); await s.save(stock(OWN, 'Log', 9)); const head = s.repo.git('rev-parse', 'HEAD').trim(); const at = (oid: string | null) => [{ oid, commit: head }];
    const r = await changedFilesSince({ repoRoot: s.repo.root, managedRoots: ['server-copy'], onServer: new Map([[`${M}/storage_1/a.bin`, at('0'.repeat(40))], [`${M}/storage_1/old.bin`, at('0'.repeat(40))], [CARS, at(null)]]), every: true, never: (p) => serverKeeps(p, 'server-copy') });
    expect(r.files.map((f) => f.path)).toEqual([OWN, CARS].sort()); expect(r.left).toEqual([`${M}/storage_1/a.bin`]); expect([...r.onServer.keys()].filter((p) => p.includes('storage'))).toEqual([]);
  });
  it.each([['Git passes over it', undefined], ['Git was told nothing', '']])('a folder of such a name that can be a mod\'s is left alone, and named: %s', async (_what, ignore) => {
    const s = await studio(ignore === undefined ? { '.gitignore': 'storage_*/\n' } : {}); await s.save(stock(OWN, 'Log', 9)); const folder = 'server-copy/profile/SomeMod/storage_1'; expect((await state(s)).checks.some((c: any) => c.id === 'server-like')).toBe(false); s.write(`${folder}/settings.json`, '{}');
    const now = await free(s); expect(now.checks.find((c: any) => c.id === 'server-like')).toMatchObject({ level: 'look', items: [{ path: folder }] }); expect(own(now)).toEqual([]); const said = (n: any) => n.checks.find((c: any) => c.id === 'server-like').items[0].detail; if (ignore === undefined) expect(said(now)).toBe('Nothing in this folder is on a list here.'); else { for (const n of [1, 2, 3, 4]) s.write(`${folder}/${n}.json`, '{}'); expect(said(await state(s))).toMatch(/3\.json and 2 more: It was changed/); for (const n of [1, 2, 3, 4]) rmSync(s.full(`${folder}/${n}.json`), { recursive: true, maxRetries: 10, retryDelay: 100 }); expect(said(now)).toContain(`${folder}/settings.json: It was changed and that is not saved in Git.`); s.commit(); const then = await free(s); expect(own(then)).toEqual([]); expect(said(then)).toBe('Nothing in this folder is on a list here.'); }
  });
  it.each(['mpmissions/backup 29.12/demo.island', 'mpmissions/demo.island/backup/demo.island', 'mpmissions/demo.island/demo.island'])('a copy of a map that lies deeper, %s: what the players own there is left alone too', async (deep) => {
    const map = `server-copy/${deep}`, at = `${map}/storage_1/players.db`; const s = await studio({ [`${map}/cfglimitsdefinition.xml`]: FILES[LIMITS]!, [`${map}/db/types.xml`]: FILES[OWN]!, [at]: 'x' }); await s.save(stock(OWN, 'Log', 9)); s.write(at, 'y'); s.commit(); let now = await elsewhere(s); expect(own(now)).toEqual([at]);
    gone(s, `${map}/storage_1`); now = await elsewhere(s); expect(own(now)).toEqual([]); expect(now.checks[0].map.missing).toEqual([]);
  });
  it('a folder deeper in a map that is one like any other is exported; one below a folder with a dot in its name can be of a map, so it is left alone and named', async () => {
    const plain = `${M}/extra/storage_1/x.xml`, dot = `${M}/v1.2/storage_1`; const s = await studio(); await s.save(stock(OWN, 'Log', 9)); s.write(plain, types(type('X'))); s.write(`${dot}/x.xml`, types(type('Y'))); s.commit(); const now = await free(s);
    expect(list(now)).toEqual([`${OWN} replace`, `${plain} new`].sort()); expect(now.checks.find((c: any) => c.id === 'server-like').items.map((i: any) => i.path)).toEqual([dot]);
  });
  it('a mod may have folders of these names: its loot file is read, copied to its place, and deleted there when it is gone', async () => {
    const files = ['storage_1', 'battleye'].map((n) => `server-copy/mods/${n}/types.xml`); const s = await studio(Object.fromEntries(files.map((p, i) => [p, types(type(`N_${i}`))]))); await s.save(load(...files)); const now = await free(s); expect(own(now)).toEqual([]);
    expect(now.files.filter((f: any) => f.source).map((f: any) => [f.source, f.path])).toEqual(expect.arrayContaining(files.map((p) => [p, `${M}/mod_loot/${p.split('/')[2]}/types.xml`]))); const dir = await exported(s); for (const p of files) expect(existsSync(`${dir}/${M.slice('server-copy/'.length)}/mod_loot/${p.split('/')[2]}/types.xml`)).toBe(true);
  });
  it('a file for traders that Git was told to ignore is named, because it changes what Studio says of the traders (Codex X-12)', async () => {
    const s = await studio({ '.gitignore': '*.map\n' }); await s.save(load(GEAR)); await exported(s); s.write('server-copy/profile/notes.map', 'x'); await free(s); const at = 'server-copy/profile/ExpansionMod/Traders/more.map'; s.write(at, 'x');
    const now = await state(s); expect(now.checks.filter((c: any) => c.level === 'fix').map((c: any) => [c.id, c.items.map((i: any) => i.path)])).toEqual([['outside', [at]]]); expect((await s.post('/api/export', { token: now.token })).status).toBe(409);
  });
});
