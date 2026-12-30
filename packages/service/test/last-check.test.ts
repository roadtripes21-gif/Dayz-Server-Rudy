// The last check before an export folder (src/api/last-check.ts): the list is carried out on a pretend server, by code that shares nothing with the code that made the list. Two kinds of test: what
// comes out of the whole service when something is odd, whichever part stops it; and the check by itself, given lists that are wrong on purpose.
import { describe, it, expect } from 'vitest';
import { readFileSync, renameSync, rmSync } from 'node:fs';
import { join, posix } from 'node:path';
import { lastCheck, type LastCheck, type Planned } from '../src/api/last-check';
import { CARS, CORE, core, drop, FILES, GEAR, load, M, OWN, runTogether, studio as withFacts, type, types } from './m2-loot-rig';
import { gives } from './gives';

type S = Awaited<ReturnType<typeof withFacts>>;
const studio = (files: Record<string, string | null> = {}) => withFacts(files, { facts: false });
const GEAR_AT = `${M}/mod_loot/Demo_Gear_xdc002a93/gear_types.xml`; const LIMITS = `${M}/cfglimitsdefinition.xml`;
const stock = (file: string, name: string, nominal: number) => ({ kind: 'types', file, name, nominal });
const state = async (s: S) => { const r = await s.get('/api/export'); expect(r.status, JSON.stringify(r.body)).toBe(200); return r.body; };
const list = (now: any): string[] => now.files.map((f: any) => `${f.path} ${f.change}`);
const make = async (s: S) => { const now = await state(s); const r = await s.post('/api/export', { token: now.token, deletes: gives(now), ...(now.latest ? { notCopied: now.latest.id } : {}) }); return { status: r.status, id: r.body.latest?.id as string }; };
const exported = async (s: S) => { const f = await make(s); expect(f.status).toBe(201); expect((await s.post('/api/export/copied', { id: f.id })).status).toBe(200); };
/** What a list says of these files. For a map that is not right Export shows none (R-13), so there the test writes the right one itself. */
const planned = (s: S, ...files: (string | [string, string] | { gone: string })[]): Planned[] => files.map((f) => (typeof f === 'object' && !Array.isArray(f) ? { path: f.gone, change: 'delete' as const, oid: null } : { path: Array.isArray(f) ? f[0] : (f as string), ...(Array.isArray(f) ? { source: f[1] } : {}), change: 'replace' as const, oid: s.repo.git('rev-parse', `HEAD:${Array.isArray(f) ? f[1] : (f as string)}`).trim() }));
/** What the last check says to do about a map that is not right: never what can go (one-map.ts). */
const HELP = 'Leave the files where they are. Do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.';
const why = async (s: S): Promise<string[]> => (await state(s)).checks.filter((c: any) => c.level === 'fix').map((c: any) => c.id);
const gone = (s: S, ...paths: string[]) => { for (const p of paths) rmSync(s.full(p), { recursive: true, maxRetries: 10, retryDelay: 100 }); s.commit(); };
/** On Windows a virus scanner can hold a file that was written a moment ago. */
const moved = async (from: string, to: string) => { for (let left = 30; ; left--) try { return renameSync(from, to); } catch (e) { if (!left || !['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e; await new Promise((r) => setTimeout(r, 100)); } };
/** Git on Windows only learns new capitals when it has seen the file go. */
const respelled = (s: S, from: string, to: string) => { const held = s.repo.git('ls-files', '-z', '--', from).split('\0').filter(Boolean).map((p) => [`${to}${p.slice(from.length)}`, s.text(p)] as const); expect(held.length).toBeGreaterThan(0); gone(s, from); for (const [p, text] of held) s.write(p, text); s.commit(); };
/** The same for one file, with the folder it lies alone in: an empty folder would keep the capitals it had. */
const renamed = (s: S, from: string, to: string) => { const [at, there] = [posix.dirname(from), posix.dirname(to)]; if (at !== there) respelled(s, at, there); const now = `${there}/${posix.basename(from)}`; if (now !== to) respelled(s, now, to); };
/** Export stops, or its list says nothing about these files. */
const leavesAlone = async (s: S, paths: string[], change?: string) => {
  const now = await state(s); if (now.blocked) { expect((await make(s)).status).toBe(409); return now.checks.filter((c: any) => c.level === 'fix').map((c: any) => c.id); }
  const low = paths.map((p) => p.toLowerCase()); expect(now.files.filter((f: any) => low.includes(f.path.toLowerCase()) && (!change || f.change === change)).map((f: any) => `${f.path} ${f.change}`)).toEqual([]); return [];
};

runTogether();
describe.concurrent('a list that would leave the server wrong never becomes a folder', () => {
  const caps = [['the file', 'server-copy/mods/Demo Gear/Gear_Types.xml'], ['the folder', 'server-copy/mods/DEMO Gear/gear_types.xml'], ['both', 'server-copy/mods/DEMO GEAR/GEAR_types.xml']].flatMap(([what, to]) => [true, false].map((before) => [what!, before ? 'was' : 'was not', to!, before] as const));
  it.each(caps)('a mod\'s file whose line is approved gets other capitals (%s), and %s exported before: nothing to delete (Codex X-1 of 29 December)', async (_what, _before, to, before) => {
    const s = await studio(); if (before) { await s.save(stock(GEAR, 'DG_Crowbar', 7)); await exported(s); } await s.save(load(GEAR)); await exported(s);
    renamed(s, GEAR, to); let now = await state(s); expect(now.blocked).toBe(false); expect(list(now)).toEqual([]); expect((await s.loot()).lines.map((l: any) => [l.how, l.path])).toEqual([['planned', to]]);
    s.write(to, s.text(to).replace('<nominal>', '<nominal>1')); s.commit(); now = await state(s); expect(now.blocked).toBe(false); expect(list(now)).toEqual([`${GEAR_AT} replace`]); await exported(s);
    await s.save(drop(['mod_loot/Demo_Gear_xdc002a93', 'gear_types.xml'])); now = await state(s); expect(now.blocked).toBe(false); // without the line the mod's own file counts again: under its new name, after the old one was deleted, as the steps say
    expect(list(now).filter((l) => !l.startsWith(M))).toEqual([`${GEAR} delete`, `${to} new`].sort()); await exported(s); now = await state(s); expect(list(now)).toEqual([]); expect(now.blocked).toBe(false);
  });
  const folders = [['server-copy/mpmissions', 'server-copy/MPmissions'], [M, 'server-copy/mpmissions/Demo.Island'], [`${M}/custom`, `${M}/CUSTOM`], [`${M}/mod_loot`, `${M}/Mod_Loot`], [`${M}/mod_loot/Added_by_Studio`, `${M}/mod_loot/added_by_studio`], [`${M}/custom/own_types.xml`, `${M}/custom/Own_Types.xml`], [`${M}/mod_loot/Added_by_Studio/added_types.xml`, `${M}/mod_loot/Added_by_Studio/Added_Types.xml`]] as const;
  it.each(folders)('%s only gets other capitals, as %s: no line is called wrong for that, and the old name goes only with the new one (F-684)', async (from, to) => {
    const his = `${M}/custom/own_types.xml`, own = `${M}/mod_loot/Added_by_Studio/added_types.xml`; const s = await studio({ [his]: types(type('H')), [own]: types(type('S')), [CORE]: core('\t<ce folder="custom">', '\t\t<file name="own_types.xml" type="types" />', '\t</ce>', '\t<ce folder="mod_loot/Added_by_Studio">', '\t\t<file name="added_types.xml" type="types" />', '\t</ce>') });
    await s.save(load(GEAR)); await exported(s); respelled(s, from, to); const now = await state(s); expect(now.checks.filter((c: any) => c.level === 'fix')).toEqual([]);
    const names = (change: (c: string) => boolean) => now.files.filter((f: any) => change(f.change)).map((f: any) => f.path.toLowerCase()).sort(); expect(names((c) => c === 'delete')).toEqual(names((c) => c !== 'delete')); expect(names(() => true).length).toBeGreaterThan(0); await exported(s); const then = await state(s); expect(list(then)).toEqual([]); expect(then.blocked).toBe(false);
  });
  it('an export folder whose files only have other capitals is still that folder, as on Windows, and one with a file less is not', async () => {
    const s = await studio(); await s.save(stock(CARS, 'DC_Wheel', 4)); const { id } = await make(s); const dir = s.full(`studio/export/${id}/mods`); const now = async () => (await state(s)).latest.state; expect(await now()).toBe('complete');
    await moved(join(dir, 'Demo Cars'), join(dir, 'demo CARS')); await moved(join(dir, 'demo CARS', 'types.xml'), join(dir, 'demo CARS', 'TYPES.xml')); expect(await now()).toBe('complete'); rmSync(join(dir, 'demo CARS', 'TYPES.xml'), { maxRetries: 10, retryDelay: 100 }); expect(await now()).toBe('changed');
  });
  it('a mod\'s file that is really gone is still a file to delete', async () => {
    const s = await studio(); await s.save(stock(CARS, 'DC_Wheel', 4)); await exported(s); gone(s, CARS); const now = await state(s); expect(now.blocked).toBe(false); expect(list(now)).toEqual([`${CARS} delete`]);
  });
  it.each([['storage_1/types.xml', M], ['storage_1/data.bin', M], ['STORAGE_12/x.txt', M], ['battleye/bans.txt', 'server-copy'], ['profile/BattlEye/x_types.xml', 'server-copy']])('what the running server keeps, %s, is never copied, replaced or deleted, though Git holds it (Codex X-2, F-680)', async (file, folder) => {
    const at = `${folder}/${file}`; const s = await studio({ [at]: types(type('A')) }); await s.save(load(GEAR)); await leavesAlone(s, [at]);
    s.write(at, '<types><type name="A">'); s.commit(); await leavesAlone(s, [at]); s.write(at, ''); s.commit(); await leavesAlone(s, [at]); gone(s, at); await leavesAlone(s, [at]);
  });
  const MAP = 'server-copy/map'; const outside = { [LIMITS]: null, [CORE]: null, [OWN]: null, [`${MAP}/cfglimitsdefinition.xml`]: FILES[LIMITS]!, [`${MAP}/cfgeconomycore.xml`]: core(), [`${MAP}/db/types.xml`]: FILES[OWN]! };
  it.each([['a folder not said to be copied', false], ['everything since the start', true]] as const)('a file got other capitals and is gone now (%s): deleting it under both names does no harm, so nothing stops', async (_what, all) => {
    const s = await studio(); await s.save(stock(CARS, 'DC_Wheel', 4)); await exported(s); const to = CARS.replace('types', 'Types'); renamed(s, CARS, to); if (all) await exported(s); else expect((await make(s)).status).toBe(201);
    gone(s, to); if (all) await exported(s); const now = (await s.get(`/api/export${all ? '?from=start' : ''}`)).body; expect(now.blocked, JSON.stringify(now.checks)).toBe(false); expect(new Set(now.files.filter((f: any) => f.path.toLowerCase() === CARS.toLowerCase()).map((f: any) => f.change))).toEqual(new Set(['delete']));
  });
  it('nor storage_1 of a map outside mpmissions, or of a map that is gone as a whole (F-682, F-683)', async () => {
    const at = `${MAP}/storage_1/data.bin`; const s = await studio({ ...outside, [at]: 'x' }); await s.save(stock(`${MAP}/db/types.xml`, 'Log', 9)); gone(s, at); await leavesAlone(s, [at]);
    const r = await studio({ ...outside, [at]: 'x' }); await r.save(stock(`${MAP}/db/types.xml`, 'Log', 9)); gone(r, MAP); r.write(`${M}/db/types.xml`, FILES[OWN]!); r.commit(); await leavesAlone(r, [at]); // the map moved, its players' data did not
    const u = await studio({ ...outside, [`${MAP}/cfgeconomycore.xml`]: null, [at]: 'x' }); await u.save(stock(`${MAP}/db/types.xml`, 'Log', 9)); gone(u, `${MAP}/cfglimitsdefinition.xml`); u.write(at, 'y'); u.commit(); await leavesAlone(u, [at]);
    const in2 = 'server-copy/mpmissions/two.map/storage_1/data.bin'; const t = await studio({ [in2]: 'x', 'server-copy/mpmissions/two.map/db/types.xml': types(type('B')) }); await t.save(stock(OWN, 'Log', 9)); expect(await why(t)).toContain('one-map'); gone(t, 'server-copy/mpmissions/two.map'); await leavesAlone(t, [in2]); for (const [x, p] of [[s, at], [r, at], [u, at], [t, in2]] as const) { expect(await why(x)).toContain('one-map'); expect(list(await state(x)).filter((l) => l.startsWith(p))).toEqual([]); } // a list that is shown while Export stops does not name them either
  });
  it.each([['mpmissions', M, 'cfgeconomycore.xml'], ['another folder', MAP, 'cfgeconomycore.xml'], ['another folder', MAP, 'cfglimitsdefinition.xml']])('a map in %s (%s) loses its %s: the loot files he approved are not to be deleted (Codex X-3, F-681)', async (_where, map, file) => {
    const s = await studio(map === MAP ? outside : {}); await s.save(load(GEAR)); if (map === M) await exported(s); else expect(await why(s)).toEqual(['one-map']); const at = GEAR_AT.replace(M, map); gone(s, `${map}/${file}`); await leavesAlone(s, [at], 'delete');
  });
  it('what the players own does not make a folder a map: beside one that holds only storage_1 Export goes on; the map itself gone, and only that left, Export stops and leaves it alone (fresh review of pull request 101, D-053)', async () => {
    const two = 'server-copy/mpmissions/two.map', kept = `${M}/storage_1/data.bin`; const s = await studio({ [`${two}/storage_1/data.bin`]: 'x', [kept]: 'x' }); await s.save(stock(OWN, 'Log', 9)); await exported(s); expect(await why(s)).toEqual([]);
    gone(s, CORE, LIMITS, `${M}/db`); expect(await why(s)).toEqual(['one-map']); const now = await state(s); expect(now.checks.find((c: any) => c.id === 'one-map').items.map((i: any) => i.path)).toEqual([M]); expect(list(now)).toEqual([]); expect((await make(s)).status).toBe(409);
  });
  // the name is an older one, and still true of the list; Export stops all the same since 30 December (D-053)
  it('a map that is gone as a whole takes its loot files with it', async () => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); gone(s, M); expect(await why(s)).toEqual(['one-map']); const now = await state(s); const at = (ref: string) => s.repo.git('rev-parse', ref).trim(); const names = s.repo.git('ls-files', '-z', 'server-copy').split('\0').filter(Boolean);
    const o = { repoRoot: s.repo.root, workDir: 'server-copy', since: at('studio/B-0001-before^{commit}'), server: new Map([[GEAR_AT, [{ oid: at(`HEAD:${GEAR}`) }]]]), looked: new Set(names.map((p) => p.toLowerCase())) }; expect(now.files).toEqual([]); const said = await lastCheck({ ...o, head: at('HEAD'), files: planned(s, GEAR, ...[CORE, LIMITS, OWN, GEAR_AT].map((gone) => ({ gone }))) });
    expect(said).toEqual([{ path: 'server-copy/mpmissions', detail: `There is no map in it. ${HELP}` }, { path: M, detail: `This map was there at the start and is gone from your working copy. ${HELP}` }]);
  });
  it('a file put in mod_loot by hand stops Export also when the map has no cfgeconomycore.xml (Codex X-5)', async () => {
    const at = `${M}/mod_loot/manual/types.xml`; const s = await studio({ [CORE]: null }); await s.save(stock(OWN, 'Log', 9)); s.write(at, types(type('H'))); s.commit(); expect((await state(s)).blocked).toBe(true); await leavesAlone(s, [at]);
    const t = await studio(); await t.save(load(GEAR)); await exported(t); t.write(GEAR_AT, types(type('Other'))); gone(t, CORE); expect((await state(t)).blocked).toBe(true); await leavesAlone(t, [GEAR_AT]);
  });
});

describe.concurrent('the check by itself, with a list that is wrong on purpose', () => {
  /** The list as it should be, for a stock change and a new line; and the same with something changed. */
  const right = async (files: Record<string, string | null> = {}, blocked = false) => {
    const s = await studio(files); await s.save(stock(OWN, 'Log', 9)); await s.save(load(GEAR)); const now = await state(s); expect(now.blocked).toBe(blocked);
    const o: LastCheck = { repoRoot: s.repo.root, workDir: 'server-copy', head: s.repo.git('rev-parse', 'HEAD').trim(), since: s.repo.git('rev-parse', 'studio/B-0001-before^{commit}').trim(), files: blocked ? planned(s, CORE, [GEAR_AT, GEAR], OWN) : now.files, server: new Map(), looked: new Set(s.repo.git('ls-files', '-z', 'server-copy').split('\0').map((p) => p.toLowerCase())) };
    const oid = (p: string) => s.repo.git('rev-parse', `HEAD:${p}`).trim(); return { s, o, oid, but: async (x: Partial<LastCheck>) => (await lastCheck({ ...o, ...x })).map((d) => `${posix.basename(d.path)}: ${d.detail}`) };
  };
  const without = (files: readonly Planned[], path: string) => files.filter((f) => f.path !== path); const change = (files: readonly Planned[], path: string, x: Partial<Planned>) => files.map((f) => (f.path === path ? { ...f, ...x } : f));
  it('uses nothing of the code it checks: only how Studio talks to Git, and what an error looks like', () => {
    const text = readFileSync(join(import.meta.dirname, '../src/api/last-check.ts'), 'utf8'); expect([...text.matchAll(/from '([^']+)'/g)].map((m) => m[1])).toEqual(['node:fs/promises', 'node:path', '../batch/errors', '../batch/git']); expect(text).not.toMatch(/\brequire\(|\bimport\(/);
  });
  it('the right list passes', async () => { const { o, but } = await right(); expect(o.files.map((f) => f.path)).toEqual([CORE, OWN, GEAR_AT].sort()); expect(await but({})).toEqual([]); });
  it.each([['cfgeconomycore.xml', CORE], ['cfglimitsdefinition.xml', LIMITS], ['db/types.xml', OWN]])('a map that never had its %s: the list is right, and the check says what the map lacks (D-053)', async (_name, file) => {
    const s = await studio({ [file]: null }); await s.save(stock(GEAR, 'DG_Crowbar', 9)); const now = await state(s); expect(await why(s)).toEqual(['one-map']); const names = s.repo.git('ls-files', '-z', 'server-copy').split('\0').filter(Boolean);
    expect(await lastCheck({ repoRoot: s.repo.root, workDir: 'server-copy', head: s.repo.git('rev-parse', 'HEAD').trim(), since: s.repo.git('rev-parse', 'studio/B-0001-before^{commit}').trim(), files: planned(s, GEAR), server: new Map(), looked: new Set(names.map((p) => p.toLowerCase())) })).toEqual([{ path: file, detail: `The map needs this file, and your working copy does not have it. ${HELP}` }]); expect(now.files).toEqual([]);
  });
  it('a copy of a map that only its loot file shows, outside mpmissions: the check finds it by itself; one deeper in the map, or with a mod, is a loot file like any other (D-053)', async () => {
    const at = 'server-copy/old/db/types.xml'; const { o, but } = await right({ [at]: types(type('B')) }, true); expect(await but({})).toEqual([`types.xml: Only a map has such a file, and it does not lie in the folder of your map. ${HELP}`]); expect(o.files.length).toBe(3);
    const p = await right({ [`${M}/extra/db/types.xml`]: types(type('B')), 'server-copy/mods/X/db/types.xml': types(type('C')) }); expect(await p.but({})).toEqual([]);
  });
  it('a folder in mpmissions with only what Windows puts in it by itself is no second map', async () => { const { but } = await right({ 'server-copy/mpmissions/b.map/desktop.ini': 'x', 'server-copy/mpmissions/b.map/deep/Thumbs.db': 'x' }); expect(await but({})).toEqual([]); });
  it('one thing wrong at a time', async () => {
    const { o, oid, but } = await right(); const del = (path: string): Planned => ({ path, change: 'delete', oid: null }); const NOT = 'Your server would not have this file as it is in your working copy, and the list does not say so.';
    expect(await but({ files: without(o.files, OWN) })).toEqual([`types.xml: ${NOT}`]);
    expect(await but({ files: without(o.files, GEAR_AT) })).toEqual(expect.arrayContaining([expect.stringContaining('makes the game read mod_loot/demo_gear_xdc002a93/gear_types.xml, and your server would not have the file you approved for it.')]));
    expect(await but({ files: change(o.files, GEAR_AT, { source: CARS, oid: oid(CARS) }) })).toEqual(expect.arrayContaining([expect.stringMatching(/^gear_types\.xml: .*would not have the file you approved for it\.$/)]));
    expect(await but({ files: change(o.files, OWN, { oid: oid(CARS) }) })).toEqual(expect.arrayContaining([`types.xml: The file it is to be copied from, ${OWN}, is not in Git as the list says.`]));
    expect(await but({ files: [...o.files, del(GEAR)] })).toEqual(['gear_types.xml: The list asks you to delete this file on your server, but your working copy still has it.']);
    expect(await but({ files: [...o.files, del(GEAR.replace('gear_', 'GEAR_'))] })).toEqual([`GEAR_types.xml: The list asks you to delete this file on your server, but your working copy still has it, as ${GEAR}.`]);
    expect(await but({ files: [...o.files, del(`${M}/storage_1/a.bin`)] })).toEqual(['a.bin: The running server keeps this file for itself, so Studio must not copy it, replace it or ask you to delete it.']);
    expect(await but({ looked: new Set([...o.looked].filter((p) => p !== OWN.toLowerCase())) })).toEqual(['types.xml: Studio has not looked whether this file can be read, so it must not go to your server.']);
    expect(await but({ files: [...o.files, { ...o.files.find((f) => f.path === OWN)!, path: OWN.replace('types', 'TYPES') }] })).toEqual(expect.arrayContaining([expect.stringContaining('It is on the list to copy twice')]));
    expect(await but({ server: new Map([[CARS, [{ oid: null }]]]) })).toEqual([`types.xml: ${NOT}`]); expect(await but({ server: new Map([[CARS, [{ oid: oid(CARS) }, { oid: '?' }]]]) })).toEqual([`types.xml: ${NOT}`]);
  });
  it('a file that a line names is not one to delete, and nor is one of a map without its cfgeconomycore.xml', async () => {
    const his = `${M}/his_ce/x_types.xml`; const s = await studio({ [his]: types(type('H')), [CORE]: core('\t<ce folder="his_ce">', '\t\t<file name="X_types.xml" type="types" />', '\t</ce>') }); await s.save(stock(OWN, 'Log', 9)); const at = (ref: string) => s.repo.git('rev-parse', ref).trim();
    gone(s, his); const looked = new Set(s.repo.git('ls-files', '-z').split('\0').map((p) => p.toLowerCase())); const files: Planned[] = [{ path: his, change: 'delete', oid: null }, { path: OWN, change: 'replace', oid: at(`HEAD:${OWN}`) }]; const base = { repoRoot: s.repo.root, workDir: 'server-copy', since: at('studio/B-0001-before^{commit}'), server: new Map(), looked };
    expect(await lastCheck({ ...base, head: at('HEAD'), files })).toEqual([{ path: his, detail: `The list asks you to delete this file on your server, but ${CORE} still makes the game read it.` }]);
    gone(s, CORE); const more = await lastCheck({ ...base, head: at('HEAD'), files: [...files, { path: CORE, change: 'delete', oid: null }, { path: GEAR_AT, change: 'delete', oid: null }] }); expect(more.map((d) => d.path)).toEqual([CORE, GEAR_AT].sort()); for (const d of more) expect(d.detail).toContain('is still in your working copy and has no cfgeconomycore.xml any more');
  });
  it('which files the running server keeps, and which only look like it', async () => {
    const { o, but } = await right(); const KEEPS = 'The running server keeps this file for itself, so Studio must not copy it, replace it or ask you to delete it.';
    const asked = (path: string) => but({ files: [...o.files, { path: `server-copy/${path}`, change: 'delete', oid: null }] });
    for (const p of ['mpmissions/Gone.map/storage_1/a.bin', 'map/STORAGE_-2/x/a.bin', 'mpmissions/group/my.map/storage_1/a.bin', 'storage_1/a.bin', 'gone/my.map/storage_1/a.bin', 'battleye/a.bin', 'profile/BattlEye/a.bin']) expect(await asked(p), p).toEqual([`a.bin: ${KEEPS}`]);
    for (const p of ['mods/Demo Gear/storage_1/a.bin', 'mods/Demo Gear/battleye/a.bin', 'mpmissions/demo.island/custom/storage_1/a.bin', 'mpmissions/demo.island/battleye/a.bin', 'mpmissions/xstorage_1/a.bin', 'map/mod_loot/storage_1/a.bin', 'map/mod_loot/battleye/a.bin']) expect(await asked(p), p).toEqual([]);
  });
  it('a file that is only in Git or only on the disk, one in mod_loot without a line, and other capitals', async () => {
    const mine = `${M}/mod_loot/mine/types.xml`; const { s, o, oid, but } = await right({ [mine]: types(type('M')) }, true); const looked = new Set([...o.looked, `${M}/mod_loot/mine/types.xml`]); const put = (path: string): Planned => ({ path, change: 'new', oid: oid(mine) });
    expect(await but({ looked, files: [...o.files, put(mine)] })).toEqual([expect.stringMatching(/^types\.xml: It lies in the folder mod_loot, where only Export puts the files of your mods/)]); expect(await but({ looked, files: [...o.files, { path: `${M}/mod_loot/other/types.xml`, source: mine, change: 'new', oid: oid(mine) }] })).toEqual([`types.xml: No line that you approved sends ${mine} to this place.`]);
    const his = `${M}/custom/own_types.xml`; s.write(his, types(type('O'))); expect(await but({ files: [...o.files, { path: his, change: 'delete', oid: null }] })).toEqual(['own_types.xml: The list asks you to delete this file on your server, but your working copy still has it.']); rmSync(s.full(his));
    rmSync(s.full(OWN)); expect(await but({})).toEqual([`types.xml: The file it is to be copied from, ${OWN}, is not in your working copy.`]); s.repo.git('checkout', '--', OWN);
    expect(await but({ files: [{ path: OWN.replace('types', 'TYPES'), change: 'delete', oid: null }, ...o.files] })).toEqual([]); // first the old name goes, then the new one comes
  });
  it('a mod\'s file that changed goes to its place alone; a map that is gone as a whole; Studio\'s own loot file; and how a line may be written', async () => {
    const own = `${M}/mod_loot/Added_by_Studio/added_types.xml`; const { s, o, oid, but } = await right({ [own]: types(type('Mine')) }); expect(await but({})).toEqual([]);
    s.write(own, types(type('Mine', 3))); s.write(GEAR, s.text(GEAR).replace('<nominal>', '<nominal>1')); s.write(CORE, s.text(CORE).replace('</economycore>', '<!-- <ce folder="mod_loot/no"><file name="no.xml" type="types"/></ce> --></economycore>').replace(/folder="mod_loot\/Demo_Gear/, 'folder="mod&#95;loot/Demo&#x5F;Gear')); s.commit(); const head = s.repo.git('rev-parse', 'HEAD').trim();
    const files = [...o.files.map((f) => ({ ...f, oid: oid(f.source ?? f.path) })), { path: own, change: 'replace' as const, oid: oid(own) }]; expect(await but({ head, files })).toEqual([]); expect(await but({ head, files: without(files, GEAR_AT) })).toEqual(expect.arrayContaining([expect.stringContaining('would not have the file you approved for it')]));
    const lost = 'server-copy/mpmissions/lost.map'; expect(await but({ head, files: [...files, { path: `${lost}/cfgeconomycore.xml`, change: 'delete', oid: null }, { path: `${lost}/mod_loot/a/types.xml`, change: 'delete', oid: null }] })).toEqual([]);
  });
  it('a delete that the list forgets', async () => {
    const { s, o, but } = await right(); const KEPT = 'Your working copy does not have this file any more, but your server would keep it: the list does not ask you to delete it.'; const server = new Map([[`${M}/his/Old.json`, [{ oid: null }, { oid: '?' }]]]);
    expect(await but({ server })).toEqual([`Old.json: ${KEPT}`]); expect(await but({ server: new Map([[`${M}/his/Old.json`, [{ oid: null }]]]) })).toEqual([]); expect(await but({ server: new Map([[`${M}/storage_1/a.bin`, [{ oid: 'x' }]]]) })).toEqual([]);
    gone(s, CARS); const head = s.repo.git('rev-parse', 'HEAD').trim(); expect(await but({ head })).toEqual([`types.xml: ${KEPT}`]); expect(await but({ head, files: [...o.files, { path: CARS, change: 'delete', oid: null }] })).toEqual([]);
    expect(await but({ head, server: new Map([[CARS.toUpperCase().replace('SERVER-COPY', 'server-copy'), [{ oid: null }]]]) })).toEqual([]);
  });
  it('a loot file of another map counts at both places, and a link is no file to copy', async () => {
    const his = 'server-copy/mpmissions/two.map/custom/two_types.xml'; const s = await studio({ [his]: types(type('T')) }); await s.save(stock(OWN, 'Log', 9)); await s.save(load(his)); s.write(his, types(type('T', 5))); s.commit(); const now = await state(s); expect(await why(s)).toEqual(['one-map']); expect(now.files).toEqual([]); const line = /<ce folder="(mod_loot\/[^"]+)">\s*<file name="([^"]+)"/.exec(s.text(CORE))!; const both = planned(s, CORE, OWN, his, [`${M}/${line[1]}/${line[2]}`, his]);
    const at = (ref: string) => s.repo.git('rev-parse', ref).trim(); const o: LastCheck = { repoRoot: s.repo.root, workDir: 'server-copy', head: at('HEAD'), since: at('studio/B-0001-before^{commit}'), files: both, server: new Map(), looked: new Set(s.repo.git('ls-files', '-z', 'server-copy').split('\0').map((p) => p.toLowerCase())) };
    const two = [{ path: 'server-copy/mpmissions', detail: `It holds more than one folder, and Studio works with one map. ${HELP}` }, ...['cfgeconomycore.xml', 'cfglimitsdefinition.xml'].map((f) => ({ path: `server-copy/mpmissions/two.map/${f}`, detail: `The map needs this file, and your working copy does not have it. ${HELP}` }))]; const here = 'server-copy/mpmissions/two.map/db/types.xml'; two.push({ path: here, detail: two[1]!.detail });
    expect(await lastCheck(o)).toEqual(two); expect(await lastCheck({ ...o, files: without(o.files, his) })).toEqual(expect.arrayContaining([{ path: his, detail: 'Your server would not have this file as it is in your working copy, and the list does not say so.' }, ...two]));
    s.repo.git('update-index', '--cacheinfo', `120000,${at(`HEAD:${his}`)},${his}`); s.repo.git('commit', '-q', '-m', 'link'); expect((await lastCheck({ ...o, head: at('HEAD') })).map((d) => d.detail)).toEqual(expect.arrayContaining([`The file it is to be copied from, ${his}, is not in Git as the list says.`]));
  });
  // the name is an older one: neither is a map to go by, but since 30 December the backup stops Export (D-053)
  it('an example that a mod or a backup brings is no map, and a sign that does not exist is only a sign', async () => {
    const line = core('\t<ce folder="a&#x110000;b">', '\t\t<file name="x.xml" type="types" />', '\t</ce>', '\t<ce folder="c">', '\t\t<file name="x.xml" type="types" />', '\t</ce>'); const ex = 'server-copy/profile/mods/P', back = `${M}/backup`; const brings = (d: string) => ({ [`${d}/cfgeconomycore.xml`]: line, [`${d}/readme.txt`]: 'x', [`${d}/more/readme.txt`]: 'x' });
    const { o, but } = await right({ ...brings(ex), [`${ex}/cfglimitsdefinition.xml`]: FILES[LIMITS]! }); expect(await but({})).toEqual([]); for (const p of ['c/x.xml', 'more/cfgeconomycore.xml']) expect(await but({ files: [...o.files, { path: `${ex}/${p}`, change: 'delete', oid: null }] })).toEqual([]);
    const COPY = `cfgeconomycore.xml: Only a map has such a file, and it does not lie in the folder of your map. ${HELP}`; const b = await right(brings(back), true); expect(await why(b.s)).toEqual(['one-map']); expect(await b.but({})).toEqual([COPY]); for (const p of ['c/x.xml', 'more/cfgeconomycore.xml']) expect(await b.but({ files: [...b.o.files, { path: `${back}/${p}`, change: 'delete', oid: null }] })).toEqual([COPY]);
    const w = await right({ [CORE]: core('\t<ce folder="a&#x110000;b">', '\t\t<file name="x.xml" type="types" />', '\t</ce>') }, true); expect(await why(w.s)).toEqual(['loot-lines']); expect(w.o.files.length).toBe(3); expect(await w.but({})).toEqual([]);
  });
  it('two files that are one to Windows, and a record that cannot be read', async () => {
    const { s, o, but } = await right(); s.repo.git('-c', 'core.ignorecase=false', 'update-index', '--add', '--cacheinfo', `100644,${s.repo.git('rev-parse', `HEAD:${CARS}`).trim()},${CARS.replace('types', 'TYPES')}`); s.repo.git('commit', '-q', '-m', 'two names');
    expect(await but({ head: s.repo.git('rev-parse', 'HEAD').trim() })).toEqual(expect.arrayContaining([expect.stringContaining('to Windows these are one file')])); s.repo.git('reset', '-q', '--hard', o.head);
    s.write('studio/ledger/B-0001.json', '{'); s.commit(); await expect(but({ head: s.repo.git('rev-parse', 'HEAD').trim() })).rejects.toThrow('its own record studio/ledger/B-0001.json cannot be read');
  });
});
