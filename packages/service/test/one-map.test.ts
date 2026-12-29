// Which map is which: a map that loses a file is still a map, and no file of one map ever stands in for that of another (R-11; Codex X-3, X-4, X-5, X-10 and X-11 of 29 December, F-681). SYNTHETIC data.
import { describe, it, expect } from 'vitest';
import { renameSync, rmSync } from 'node:fs';
import { gameMaps, inModLoot, mapOf } from '../src/api/missions';
import { CORE, core, FILES, GEAR, load, M, OWN, runTogether, studio as withFacts, type, types } from './m2-loot-rig';

type S = Awaited<ReturnType<typeof withFacts>>;
const studio = (files: Record<string, string | null> = {}) => withFacts(files, { facts: false }); const LIMITS = `${M}/cfglimitsdefinition.xml`, MAP = 'server-copy/map', B = 'server-copy/mpmissions/two.map';
/** The same map in another folder, outside mpmissions. */
const outside = { [LIMITS]: null, [CORE]: null, [OWN]: null, [`${MAP}/cfglimitsdefinition.xml`]: FILES[LIMITS]!, [`${MAP}/cfgeconomycore.xml`]: core(), [`${MAP}/db/types.xml`]: FILES[OWN]! };
const state = async (s: S) => { const r = await s.get('/api/export'); expect(r.status, JSON.stringify(r.body)).toBe(200); return r.body; };
const stops = (now: any): [string, string[]][] => now.checks.filter((c: any) => c.level === 'fix').map((c: any) => [c.id, c.items.map((i: any) => i.path)]);
const list = (now: any): string[] => now.files.map((f: any) => `${f.path} ${f.change}`); const names = (now: any) => now.checks.find((c: any) => c.id === 'names');
const exported = async (s: S) => { const now = await state(s); expect(stops(now)).toEqual([]); const r = await s.post('/api/export', { token: now.token }); expect(r.status, JSON.stringify(r.body)).toBe(201); expect((await s.post('/api/export/copied', { id: r.body.latest.id })).status).toBe(200); };
const gone = (s: S, ...paths: string[]) => { for (const p of paths) rmSync(s.full(p), { recursive: true, maxRetries: 10, retryDelay: 100 }); s.commit(); };
/** On Windows a virus scanner can hold a file that was written a moment ago. */
const moved = async (from: string, to: string) => { for (let left = 30; ; left--) try { return renameSync(from, to); } catch (e) { if (!left || !['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e; await new Promise((r) => setTimeout(r, 100)); } };
const maps = (...files: string[]) => gameMaps(files.map((f) => `server-copy/${f}`), 'server-copy').map((m) => m.dir.slice('server-copy/'.length));

describe('what counts as a map', () => {
  it('every folder right in mpmissions, and one somewhere else with a list of categories, or with a db/types.xml; never one with the mods', () => {
    expect(maps('mpmissions/a.map/init.c', 'mpmissions/b.map/db/types.xml', 'map/cfglimitsdefinition.xml', 'two/CfgEconomyCore.xml', 'two/DB/Types.xml', 'mods/X/cfgeconomycore.xml', 'mods/X/db/types.xml', 'mods/Y/mpmissions/c.map/cfglimitsdefinition.xml')).toEqual(['map', 'mpmissions/a.map', 'mpmissions/b.map', 'two']);
    expect(maps('mpmissions/readme.txt', 'one/cfgeconomycore.xml', 'one/types.xml', 'four/areaflags.map')).toEqual([]);
  });
  it('keeps each file as it is spelled, and gives a file to the map in whose folder it lies, the deepest one', () => {
    const all = gameMaps(['w/map/CFGLimitsDefinition.xml', 'w/map/CFGLIMITSDEFINITIONUSER.XML', 'w/map/MapGroupPos.xml', 'w/map/in/cfglimitsdefinition.xml'], 'w'); expect(all[0]).toEqual({ dir: 'w/map', limits: 'w/map/CFGLimitsDefinition.xml', userLimits: 'w/map/CFGLIMITSDEFINITIONUSER.XML', places: 'w/map/MapGroupPos.xml' });
    expect(mapOf('w/mods/P/types.xml', gameMaps(['w/cfglimitsdefinition.xml'], 'w'), 'w')).toBeNull(); expect([mapOf('w/MAP/db/types.xml', all, 'w')?.dir, mapOf('w/map/in/types.xml', all, 'w')?.dir, mapOf('w/map/mods/types.xml', all, 'w')?.dir, mapOf('w/map2/types.xml', all, 'w')]).toEqual(['w/map', 'w/map/in', 'w/map', null]);
  });
  it("finds a loot file of a mod in Studio's folder by its path alone, also with no map around it", () => {
    expect(['mpmissions/a.map/mod_loot/X/t.xml', 'map/Mod_Loot/t.xml', 'mod_loot/X/t.xml', 'mods/P/mod_loot/t.xml', 'mpmissions/a.map/mod_loot'].map((p) => inModLoot(`server-copy/${p}`, 'server-copy'))).toEqual(['server-copy/mpmissions/a.map', 'server-copy/map', 'server-copy', null, null]);
  });
});

runTogether();
describe.concurrent('a map that loses a file', () => {
  it.each([[M, {}], [MAP, outside]] as const)('%s: without its list of categories or its cfgeconomycore.xml Export stops, names that file and offers no loot file of a mod for deletion; put back, all is well (Codex X-3)', async (map, files) => {
    const s = await studio(files); await s.save(load(GEAR)); await exported(s); const lim = `${map}/cfglimitsdefinition.xml`, eco = `${map}/cfgeconomycore.xml`, kept = [lim, eco].map((p) => s.text(p)); const at = `${map}/mod_loot/`;
    const nothing = async () => { const now = await state(s); expect(stops(now)).toEqual([]); expect(list(now)).toEqual([]); };
    for (const [path, without] of [[lim, [lim]], [eco, [eco]], [`${map}/both`, [lim, eco]]] as const) {
      gone(s, ...without); const now = await state(s); expect(stops(now).find(([id]) => id === 'map-files'), path).toEqual(['map-files', [...without].sort()]); expect(now.blocked).toBe(true); expect((await s.post('/api/export', { token: now.token })).status).toBe(409);
      const away = list(now).filter((l) => l.startsWith(at) && l.endsWith('delete')); const said = now.checks.find((c: any) => c.id === 'map-files').items; expect(said[0].detail).toContain(`the map in ${map} is still there`);
      expect(away.filter((l) => !said.some((i: any) => i.also?.includes(l.replace(/ delete$/, ''))))).toEqual([]); if (path === lim) expect(away).toEqual([]);
      s.write(lim, kept[0]!); s.write(eco, kept[1]!); s.commit(); await nothing();
    }
  });
  it.each([[M, {}], [MAP, outside]] as const)('%s: a map that goes as a whole, or gets another name, stops nothing', async (map, files) => {
    const s = await studio(files); await s.save(load(GEAR)); await exported(s); const to = `${map.slice(0, map.lastIndexOf('/'))}/new.island`; await moved(s.full(map), s.full(to)); s.commit();
    let now = await state(s); expect(stops(now)).toEqual([]); expect(list(now)).toEqual(expect.arrayContaining([`${map}/cfglimitsdefinition.xml delete`, `${to}/cfglimitsdefinition.xml new`, `${map}/cfgeconomycore.xml delete`]));
    gone(s, to); now = await state(s); expect(stops(now)).toEqual([]); expect(list(now)).toContain(`${map}/cfgeconomycore.xml delete`);
  });
  it('outside mpmissions, with only its cfgeconomycore.xml left: Export stops for the list that went', async () => {
    const s = await studio(outside); await s.save(load(GEAR)); await exported(s); gone(s, `${MAP}/cfglimitsdefinition.xml`, `${MAP}/db`); expect(stops(await state(s)).find(([id]) => id === 'map-files')).toEqual(['map-files', [`${MAP}/cfglimitsdefinition.xml`]]);
  });
  it('a map that gets another name and loses its cfgeconomycore.xml on the way is not taken for a map that is gone: Export stops and names that file', async () => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); const kept = s.text(CORE), to = 'server-copy/mpmissions/new.island'; await moved(s.full(M), s.full(to)); gone(s, `${to}/cfgeconomycore.xml`); const now = await state(s);
    expect(stops(now)).toEqual([['map-files', [CORE]]]); const said = now.checks.find((c: any) => c.id === 'map-files').items[0]; expect(said.detail).toContain(`the one in ${to} is new and has no cfgeconomycore.xml`); expect(said.also).toEqual([expect.stringContaining(`${M}/mod_loot/`)]);
    s.write(`${to}/cfgeconomycore.xml`, kept); s.commit(); const then = await state(s); expect(stops(then)).toEqual([]); expect(list(then)).toContain(`${to}/cfgeconomycore.xml new`);
  });
  it('a map that goes for good stops nothing: not beside an older map without a cfgeconomycore.xml, and not later, when a new one comes and he looks at everything since the start', async () => {
    const s = await studio({ [`${B}/cfgeconomycore.xml`]: core(), [`${B}/db/types.xml`]: types(type('B')), [`${MAP}/db/types.xml`]: types(type('C')) }); await s.save(load(GEAR)); await exported(s); await s.save({ kind: 'types', file: `${MAP}/db/types.xml`, name: 'C', nominal: 5 }); gone(s, B); expect(stops(await state(s))).toEqual([]); await exported(s);
    s.write('server-copy/mpmissions/three.map/db/types.xml', types(type('D'))); s.commit(); expect(stops(await state(s))).toEqual([]); const all = (await s.get('/api/export?from=start')).body; expect(list(all)).toContain(`${B}/cfgeconomycore.xml delete`); expect(stops(all)).toEqual([]);
  });
  it.each([[M, {}], [MAP, outside]] as const)('%s: a map that loses only its own loot file, db/types.xml, saved so in Git: Export stops and names it; put back, all is well (L-N37)', async (map, files) => {
    const s = await studio(files); await s.save(load(GEAR)); await exported(s); const at = `${map}/db/types.xml`, kept = s.text(at); gone(s, at); const now = await state(s); expect(list(now)).toEqual([`${at} delete`]); expect(stops(now)).toEqual([['map-files', [at]]]);
    expect(now.checks.find((c: any) => c.id === 'map-files').items[0].detail).toBe(`This file is gone from your working copy, but the map in ${map} is still there and needs it. Put it back, or go back in History to before it went. If the whole map is to go, delete the rest of its folder too.`);
    expect(now.blocked).toBe(true); expect((await s.post('/api/export', { token: now.token })).status).toBe(409); s.write(at, kept); s.commit(); const then = await state(s); expect(stops(then)).toEqual([]); expect(list(then)).toEqual([]);
  });
  it('a map that loses its db/types.xml with another of these files: the line about that one names both (L-N37)', async () => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); gone(s, LIMITS, OWN); const now = await state(s); expect(stops(now).find(([id]) => id === 'map-files')).toEqual(['map-files', [LIMITS]]);
    expect(now.checks.find((c: any) => c.id === 'map-files').items[0]).toMatchObject({ detail: expect.stringContaining('Its db/types.xml is gone too: put that back as well.'), also: [OWN] });
  });
  it('a map that never had a cfgeconomycore.xml here and loses its db/types.xml, there or on the way to another name: Export says so and stops nothing, as for its list (L-N37)', async () => {
    const s = await studio({ [CORE]: null, [`${M}/init.c`]: '//', [`${B}/cfgeconomycore.xml`]: core(), [`${B}/db/types.xml`]: types(type('B')) }); await s.save({ kind: 'types', file: OWN, name: 'Log', nominal: 9 }); // another map has one: that says nothing of this map
    await exported(s); const kept = s.text(OWN), to = 'server-copy/mpmissions/new.island'; const noted = async () => { const now = await state(s); expect(stops(now)).toEqual([]); return now.checks.find((c: any) => c.id === 'map-loot'); };
    expect(await noted()).toBeUndefined(); gone(s, OWN); expect(await noted()).toEqual({ id: 'map-loot', level: 'look', items: [{ path: OWN, detail: expect.stringContaining(`the map in ${M} is still there`) }] }); expect(list(await state(s))).toContain(`${OWN} delete`);
    gone(s, LIMITS); expect(await noted()).toMatchObject({ items: [{ path: OWN }] }); s.write(OWN, kept); s.write(LIMITS, FILES[LIMITS]!); s.commit(); await moved(s.full(M), s.full(to)); gone(s, `${to}/db/types.xml`); expect(await noted()).toMatchObject({ items: [{ path: OWN, detail: expect.stringContaining(`the one in ${to} is new and has no db/types.xml`) }] });
  });
  it.each([['only that file', []], ['its cfgeconomycore.xml too', ['cfgeconomycore.xml']]] as const)('a map that gets another name and loses its db/types.xml on the way: Export stops and names it; %s (L-N37)', async (_, more) => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); const to = 'server-copy/mpmissions/new.island', lost = ['db/types.xml', ...more], kept = lost.map((p) => s.text(`${M}/${p}`)); await moved(s.full(M), s.full(to)); gone(s, ...lost.map((p) => `${to}/${p}`)); const now = await state(s);
    expect(stops(now)).toEqual([['map-files', lost.map((p) => `${M}/${p}`).sort()]]); const said = now.checks.find((c: any) => c.id === 'map-files').items.find((i: any) => i.path === OWN); expect(said.detail).toContain(`the one in ${to} is new and has no db/types.xml`); expect(said.also).toBeUndefined(); // the loot files of the mods are no question here
    lost.forEach((p, i) => s.write(`${to}/${p}`, kept[i]!)); s.commit(); expect(stops(await state(s))).toEqual([]);
  });
  it('a map that went, with its db/types.xml, and is gone on the server too stops nothing beside a new map that has none yet; nor does one that goes beside an older map without one (L-N37)', async () => {
    const s = await studio({ [`${B}/db/types.xml`]: types(type('B')), [`${B}/cfgeconomycore.xml`]: core(), 'server-copy/mpmissions/old.map/cfgeconomycore.xml': core() }); await s.save(load(GEAR)); await exported(s); s.write('server-copy/mpmissions/old.map/cfgeconomycore.xml', core('\t<!-- changed -->')); s.write('server-copy/mods/X/cfgeconomycore.xml', core()); gone(s, B); expect(stops(await state(s))).toEqual([]); await exported(s);
    s.write('server-copy/mpmissions/three.map/cfgeconomycore.xml', core()); s.commit(); const all = (await s.get('/api/export?from=start')).body; expect(list(all)).toContain(`${B}/db/types.xml delete`); expect(stops(all)).toEqual([]);
  });
  it('the name of that file counts in any capitals (L-N37)', async () => {
    const at = `${M}/DB/Types.XML`; const s = await studio({ [OWN]: null, [at]: FILES[OWN]! }); await s.save(load(GEAR)); await exported(s); gone(s, at); expect(stops(await state(s))).toEqual([['map-files', [at]]]);
  });
  it("a loot file in a folder db that is not the map's own may go: of a mod's example, and deeper in the map (L-N37)", async () => {
    const EX = 'server-copy/mods/P/mpmissions/a.map', more = [`${EX}/db/types.xml`, `${M}/extra/db/types.xml`]; const s = await studio({ ...Object.fromEntries(more.map((p) => [p, types(type('Z'))])), [`${EX}/cfglimitsdefinition.xml`]: FILES[LIMITS]! }); await s.save(load(more[0]!)); await exported(s);
    gone(s, ...more); const now = await state(s); expect(list(now)).toContain(`${more[1]} delete`); expect(stops(now).filter(([id]) => id === 'map-files')).toEqual([]);
  });
  it('a file of a map that had other capitals before is one missing file, not two', async () => {
    const s = await studio(); const text = s.text(CORE), at = `${M}/CfgEconomyCore.xml`; await s.save({ kind: 'types', file: OWN, name: 'Log', nominal: 9 }); gone(s, CORE); s.write(at, text); s.commit(); await exported(s); gone(s, at);
    const all = (await s.get('/api/export?from=start')).body; expect(list(all).filter((l) => /cfgeconomycore/i.test(l))).toHaveLength(2); expect(stops(all).find(([id]) => id === 'map-files')![1]).toHaveLength(1);
    await moved(s.full(M), s.full('server-copy/mpmissions/new.island')); s.commit(); expect(stops(await state(s))).toEqual([['map-files', [at]]]); // the server has it under its new spelling, though the old one is gone there
  });
  it('a map that never had a cfgeconomycore.xml here has no loot lines to lose: its list may go, and Export says so without a stop', async () => {
    const s = await studio({ [CORE]: null }); await s.save({ kind: 'types', file: OWN, name: 'Log', nominal: 9 }); gone(s, LIMITS); const now = await state(s); expect(stops(now)).toEqual([]); expect(list(now)).toEqual([`${LIMITS} delete`, `${OWN} replace`]); expect(now.checks.find((c: any) => c.id === 'limits-untouched')).toMatchObject({ level: 'look', items: [{ path: LIMITS, detail: 'This file was deleted.' }] });
  });
  it("a file that somebody put in Studio's folder is named, also when the map has no cfgeconomycore.xml (Codex X-5)", async () => {
    const s = await studio({ [CORE]: null }); const at = `${M}/mod_loot/manual/types.xml`; s.write(at, types(type('X'))); s.commit(); expect(stops(await state(s))).toEqual([['loot-folder', [at]]]); gone(s, at); expect(stops(await state(s))).toEqual([]);
  });
});
describe.concurrent('no map borrows a file of another', () => {
  it.each([B, 'server-copy/two.map'])('%s: Export and Economy say that the names are not checked, never that they are fine (Codex X-4)', async (two) => {
    const at = `${two}/db/types.xml`; const s = await studio({ [at]: types(type('A')) }); const told = `The map in ${two} has no cfglimitsdefinition.xml of its own, so category, usage and tier names are not checked`;
    const eco = (await s.get(`/api/types?file=${encodeURIComponent(at)}`)).body; expect(eco.limits).toBeNull(); expect(eco.warnings).toEqual([`${told} (warning only).`]);
    await s.save({ kind: 'types', file: at, name: 'A', nominal: 5 }); let now = await state(s); expect(names(now)).toEqual({ id: 'names', level: 'look', items: [{ path: at, detail: `${told}.` }] }); expect(now.blocked).toBe(false);
    s.write(`${two}/cfglimitsdefinition.xml`, FILES[LIMITS]!.replace('"tools"', '"other"')); s.commit(); now = await state(s); expect(names(now).items).toEqual([{ path: at, detail: expect.stringContaining('tools') }]); // its own list counts from then on, not that of the first map
    gone(s, `${two}/cfglimitsdefinition.xml`); now = await state(s); expect(names(now).items).toEqual([{ path: at, detail: `${told}.` }]); // and with that list gone again, nobody knows
  });
  it('a loot file in a folder called mods inside a map goes by the list of that map too (second review of pull request 102)', async () => {
    const at = `${B}/mods/x_types.xml`; const s = await studio({ [`${B}/db/types.xml`]: types(type('B')), [at]: types(type('A')) }); await s.save({ kind: 'types', file: at, name: 'A', nominal: 5 });
    expect(names(await state(s)).items).toEqual([{ path: at, detail: expect.stringContaining(`The map in ${B} has no cfglimitsdefinition.xml of its own`) }]); expect((await s.get(`/api/types?file=${encodeURIComponent(at)}`)).body.limits).toBeFalsy();
    s.write(`${B}/cfglimitsdefinition.xml`, FILES[LIMITS]!.replace('"tools"', '"other"')); s.commit(); expect(names(await state(s)).items).toEqual([{ path: at, detail: expect.stringContaining('"tools"') }]);
  });
  it("a mod's file that goes to two maps is checked against the list of each", async () => {
    const eco = `${B}/cfgeconomycore.xml`; const s = await studio(); await s.save(load(GEAR)); s.write(eco, s.text(CORE)); s.write(`${B}/db/types.xml`, FILES[OWN]!); s.commit();
    const said = names(await state(s)).items.filter((i: any) => i.path === GEAR).map((i: any) => i.detail); expect(said).toEqual([`The map in ${B} has no cfglimitsdefinition.xml of its own, so category, usage and tier names are not checked.`]);
  });
  it("names from the map's own second list count, whatever the capitals of its name (Codex X-11)", async () => {
    const user = `${M}/CFGLIMITSDEFINITIONUSER.XML`; const s = await studio({ [OWN]: FILES[OWN]!.replace('<value name="Tier1"/>', '<value user="Tier12"/>').replace('<value name="Tier1"/>', '<value user="Tier99"/>'), [user]: '<user_lists><usageflags/><valueflags><user name="Tier12"><value name="Tier1"/><value name="Tier2"/></user></valueflags></user_lists>' }); const r = (await s.get(`/api/types?file=${encodeURIComponent(OWN)}`)).body; expect(r.limits).toMatchObject({ path: LIMITS, userPath: user, ok: true }); expect(r.warnings).toEqual([expect.stringContaining('Tier99')]);
  });
  it('the places that hold loot are those of the map that Sorting is for, or none (Codex X-10)', async () => {
    const pos = '<map><group name="Land_House" pos="16 1 16"/></map>'; const s = await studio({ [`${B}/db/types.xml`]: types(type('A')), [`${B}/mapgrouppos.xml`]: pos }); const get = async () => (await s.get('/api/sorting/places')).body;
    expect(await get()).toEqual({ ok: false, message: 'The map in demo.island has no mapgrouppos.xml, so the places that hold loot are not shown.' }); s.write(`${M}/mapgrouppos.xml`, pos); s.commit(); expect(await get()).toMatchObject({ ok: true, path: `${M}/mapgrouppos.xml` });
    s.write(`${B}/cfglimitsdefinition.xml`, FILES[LIMITS]!); s.commit(); expect(await get()).toEqual({ ok: false, message: expect.stringContaining('more than one map') }); gone(s, `${B}/cfglimitsdefinition.xml`, LIMITS); expect(await get()).toEqual({ ok: false, message: expect.stringContaining('no map with a cfglimitsdefinition.xml') });
  });
  it("a map file in Studio's own folder counts only while there is one map", async () => {
    const s = await studio({ 'studio/areaflags.map': 'x' }); const get = async () => (await s.get('/api/tier-zones')).body.message; expect(await get()).not.toContain('more than one map'); s.write(`${B}/db/types.xml`, types(type('A'))); s.commit(); expect(await get()).toContain(`more than one map (${M}, ${B})`);
  });
});
