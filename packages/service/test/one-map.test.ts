// Which map is which: a map that loses a file is still a map, and no file of one map ever stands in for that of another (R-11; Codex X-3, X-4, X-5, X-10 and X-11 of 29 December, F-681). SYNTHETIC data.
import { describe, it, expect } from 'vitest';
import { mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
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
/** Export stops, for these reasons, and makes no folder. */
const refused = async (s: S, why?: [string, string[]][]) => { const now = await state(s); if (why) expect(stops(now)).toEqual(why); expect(now.blocked).toBe(true); expect((await s.post('/api/export', { token: now.token })).status).toBe(409); return now; };
/** What Export says of a map outside mpmissions (`outside`), as long as it is there. */
const ELSEWHERE: [string, string[]][] = [['one-map', ['server-copy/mpmissions']]];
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
    const s = await studio(files); await s.save(load(GEAR)); if (map === M) await exported(s); else await refused(s, ELSEWHERE); const lim = `${map}/cfglimitsdefinition.xml`, eco = `${map}/cfgeconomycore.xml`, kept = [lim, eco].map((p) => s.text(p)); const at = `${map}/mod_loot/`;
    const nothing = async () => { const now = await state(s); expect(stops(now)).toEqual(map === M ? [] : ELSEWHERE); if (map === M) expect(list(now)).toEqual([]); };
    for (const [path, without] of [[lim, [lim]], [eco, [eco]], [`${map}/both`, [lim, eco]]] as const) {
      gone(s, ...without); const now = await state(s); expect(stops(now).find(([id]) => id === 'map-files'), path).toEqual(['map-files', [...without].sort()]); expect(now.blocked).toBe(true); expect((await s.post('/api/export', { token: now.token })).status).toBe(409);
      const away = list(now).filter((l) => l.startsWith(at) && l.endsWith('delete')); const said = now.checks.find((c: any) => c.id === 'map-files').items; expect(said[0].detail).toContain(`the map in ${map} is still there`);
      expect(away.filter((l) => !said.some((i: any) => i.also?.includes(l.replace(/ delete$/, ''))))).toEqual([]); if (path === lim) expect(away).toEqual([]);
      s.write(lim, kept[0]!); s.write(eco, kept[1]!); s.commit(); await nothing();
    }
  });
  it.each([[M, {}], [MAP, outside]] as const)('%s: a map that goes as a whole, or gets another name: Export stops, and calls none of its files one to delete; back under its old name, all is well (D-053)', async (map, files) => {
    const s = await studio(files); await s.save(load(GEAR)); const to = `${map.slice(0, map.lastIndexOf('/'))}/new.island`; if (map === MAP) { await moved(s.full(map), s.full(to)); s.commit(); await refused(s, ELSEWHERE); gone(s, to); await refused(s, ELSEWHERE); return; }
    await exported(s); await moved(s.full(map), s.full(to)); s.commit(); let now = await refused(s, [['one-map', [map]]]); expect(list(now)).toEqual(expect.arrayContaining([`${map}/cfglimitsdefinition.xml delete`, `${to}/cfglimitsdefinition.xml new`, `${map}/cfgeconomycore.xml delete`]));
    let said = now.checks.find((c: any) => c.id === 'one-map').items[0]; expect(said.detail).toContain('If new.island is the same map with another name, only give it its old name again.'); expect(new Set(said.also)).toEqual(new Set(now.files.map((f: any) => f.path))); // so every row says "look first"
    await moved(s.full(to), s.full(map)); s.commit(); now = await state(s); expect(stops(now)).toEqual([]); expect(list(now)).toEqual([]);
    gone(s, map); now = await refused(s, [['one-map', [map]]]); said = now.checks.find((c: any) => c.id === 'one-map').items[0]; expect(said.detail).toContain('Do not delete anything of the map on your server.'); expect(new Set(said.also)).toEqual(new Set(now.files.map((f: any) => f.path)));
  });
  it('outside mpmissions, with only its cfgeconomycore.xml left: Export stops for the list that went', async () => {
    const s = await studio(outside); await s.save(load(GEAR)); gone(s, `${MAP}/cfglimitsdefinition.xml`, `${MAP}/db`); expect(stops(await state(s)).find(([id]) => id === 'map-files')).toEqual(['map-files', [`${MAP}/cfglimitsdefinition.xml`]]);
  });
  it('a map that gets another name and loses its cfgeconomycore.xml on the way is not taken for a map that is gone: Export stops and names that file', async () => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); const kept = s.text(CORE), to = 'server-copy/mpmissions/new.island'; await moved(s.full(M), s.full(to)); gone(s, `${to}/cfgeconomycore.xml`); const now = await state(s);
    expect(stops(now)).toEqual([['one-map', [M]], ['map-files', [CORE]]]); const said = now.checks.find((c: any) => c.id === 'map-files').items[0]; expect(said.detail).toContain(`the one in ${to} is new and has no cfgeconomycore.xml`); expect(said.also).toEqual([expect.stringContaining(`${M}/mod_loot/`)]);
    s.write(`${to}/cfgeconomycore.xml`, kept); s.commit(); const then = await refused(s, [['one-map', [M]]]); expect(list(then)).toContain(`${to}/cfgeconomycore.xml new`); await moved(s.full(to), s.full(M)); s.commit(); expect(stops(await state(s))).toEqual([]);
  });
  it('with more than one map at the start Export stops, whatever goes or comes later: also when he looks at everything since the start (D-053)', async () => {
    const s = await studio({ [`${B}/cfgeconomycore.xml`]: core(), [`${B}/db/types.xml`]: types(type('B')), [`${MAP}/db/types.xml`]: types(type('C')) }); await s.save(load(GEAR)); const both: [string, string[]][] = [['one-map', ['server-copy/mpmissions']]]; let now = await refused(s, both);
    expect(now.checks.find((c: any) => c.id === 'one-map').items[0].detail).toContain('this folder held demo.island and two.map. Studio works with one map. Do not take one out now: its files would then be on the list to delete on your server.');
    await s.save({ kind: 'types', file: `${MAP}/db/types.xml`, name: 'C', nominal: 5 }); gone(s, B); now = await refused(s, both); expect(now.checks.find((c: any) => c.id === 'one-map').items[0].also).toContain(`${B}/cfgeconomycore.xml`);
    s.write('server-copy/mpmissions/three.map/db/types.xml', types(type('D'))); s.commit(); expect(stops(await refused(s))[0]).toEqual(both[0]); const all = (await s.get('/api/export?from=start')).body; expect(list(all)).toContain(`${B}/cfgeconomycore.xml delete`); expect(stops(all)[0]).toEqual(both[0]);
  });
  it.each([[M, {}], [MAP, outside]] as const)('%s: a map that loses only its own loot file, db/types.xml, saved so in Git: Export stops and names it; put back, all is well (L-N37)', async (map, files) => {
    const s = await studio(files); await s.save(load(GEAR)); if (map === M) await exported(s); const rest = map === M ? [] : ELSEWHERE; const at = `${map}/db/types.xml`, kept = s.text(at); gone(s, at); const now = await state(s); if (map === M) expect(list(now)).toEqual([`${at} delete`]); expect(list(now)).toContain(`${at} delete`); expect(stops(now)).toEqual([...rest, ['map-files', [at]]]);
    expect(now.checks.find((c: any) => c.id === 'map-files').items[0].detail).toBe(`This file is gone from your working copy, but the map in ${map} is still there and needs it. Put it back as it was, or go back in History to before it went.`);
    expect(now.blocked).toBe(true); expect((await s.post('/api/export', { token: now.token })).status).toBe(409); s.write(at, kept); s.commit(); const then = await state(s); expect(stops(then)).toEqual(rest); if (map === M) expect(list(then)).toEqual([]);
  });
  it('a map that loses its db/types.xml with another of these files: the line about that one names both (L-N37)', async () => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); gone(s, LIMITS, OWN); const now = await state(s); expect(stops(now).find(([id]) => id === 'map-files')).toEqual(['map-files', [LIMITS]]);
    expect(now.checks.find((c: any) => c.id === 'map-files').items[0]).toMatchObject({ detail: expect.stringContaining('Its db/types.xml is gone too: put that back as well.'), also: [OWN] });
  });
  it('a map that never had a cfgeconomycore.xml here and loses its db/types.xml, there or on the way to another name: Export stops and names both (L-N37, D-053)', async () => {
    const s = await studio({ [CORE]: null, [`${M}/init.c`]: '//' }); await s.save({ kind: 'types', file: OWN, name: 'Log', nominal: 9 }); const kept = s.text(OWN), to = 'server-copy/mpmissions/new.island'; const about = (now: any, path: string) => now.checks.find((c: any) => c.id === 'one-map').items.find((i: any) => i.path === path).detail;
    expect(about(await refused(s, [['one-map', [CORE]]]), CORE)).toContain('your working copy does not have it, so Studio cannot tell what your server goes by. Copy it from the same place on your server');
    gone(s, OWN); const now = await refused(s, [['one-map', [CORE, OWN]]]); expect(about(now, OWN)).toContain('it is gone from your working copy. Put it back as it was, or go back in History'); expect(list(now)).toContain(`${OWN} delete`);
    gone(s, LIMITS); await refused(s, [['one-map', [CORE, LIMITS, OWN]]]); s.write(OWN, kept); s.write(LIMITS, FILES[LIMITS]!); s.commit(); await moved(s.full(M), s.full(to)); gone(s, `${to}/db/types.xml`); expect(stops(await refused(s))).toContainEqual(['one-map', [M]]);
    await moved(s.full(to), s.full(M)); s.write(OWN, kept); s.write(CORE, core()); s.commit(); expect(stops(await state(s))).toEqual([]);
  });
  it.each([['only that file', []], ['its cfgeconomycore.xml too', ['cfgeconomycore.xml']]] as const)('a map that gets another name and loses its db/types.xml on the way: Export stops and names it; %s (L-N37)', async (_, more) => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); const to = 'server-copy/mpmissions/new.island', lost = ['db/types.xml', ...more], kept = lost.map((p) => s.text(`${M}/${p}`)); await moved(s.full(M), s.full(to)); gone(s, ...lost.map((p) => `${to}/${p}`)); const now = await state(s);
    expect(stops(now)).toEqual([['one-map', [M]], ['map-files', lost.map((p) => `${M}/${p}`).sort()]]); const said = now.checks.find((c: any) => c.id === 'map-files').items.find((i: any) => i.path === OWN); expect(said.detail).toContain(`the one in ${to} is new and has no db/types.xml`); expect(said.also).toBeUndefined(); // the loot files of the mods are no question here
    lost.forEach((p, i) => s.write(`${to}/${p}`, kept[i]!)); s.commit(); await refused(s, [['one-map', [M]]]); await moved(s.full(to), s.full(M)); s.commit(); expect(stops(await state(s))).toEqual([]);
  });
  it('a further folder in mpmissions stops Export, whichever files it has; moved out again, all is well. A folder of a mod does not count, nor one with only what the players own (L-N37, D-053)', async () => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); s.write('server-copy/mods/X/cfgeconomycore.xml', core()); s.write('server-copy/mods/X/mpmissions/x.map/cfglimitsdefinition.xml', FILES[LIMITS]!); s.write(`${B}/storage_1/data.bin`, 'x'); s.commit(); expect(stops(await state(s))).toEqual([]);
    for (const file of ['db/types.xml', 'cfgeconomycore.xml', 'init.c']) {
      s.write(`${B}/${file}`, 'x'); s.commit(); const now = await state(s); expect(stops(now).find(([id]) => id === 'one-map'), file).toEqual(['one-map', [B]]); const said = now.checks.find((c: any) => c.id === 'one-map').items[0]; expect(said.detail).toContain('beside this folder there is demo.island. Move the one that your server does not run out of server-copy.'); expect(said.also).toEqual([`${B}/${file}`]);
      expect((await s.post('/api/export', { token: now.token })).status).toBe(409); expect(stops((await s.get('/api/export?from=start')).body).map(([id]) => id)).toContain('one-map'); gone(s, `${B}/${file}`); expect(stops(await state(s))).toEqual([]);
    }
  });
  it('a copy of the map anywhere else stops Export too, also one that is not whole (L-N38, L-N39); a loot file in a folder db deeper in the map does not', async () => {
    const s = await studio({ [`${M}/extra/db/types.xml`]: types(type('Z')) }); await s.save(load(GEAR)); await exported(s); const said = (now: any) => now.checks.find((c: any) => c.id === 'one-map').items;
    for (const [files, path] of [[['backup/cfgeconomycore.xml', 'backup/CfgLimitsDefinition.xml', 'backup/init.c'], 'backup'], [['mpmissions/demo.island/backup/cfgeconomycore.xml', 'mpmissions/demo.island/backup/db/types.xml'], 'mpmissions/demo.island/backup'], [['backup/CfgLimitsDefinition.xml'], 'backup/CfgLimitsDefinition.xml'], [['old/db/types.xml'], 'old/db/types.xml'], [['cfgeconomycore.xml'], 'cfgeconomycore.xml']] as const) {
      const at = files.map((f) => `server-copy/${f}`); for (const p of at) s.write(p, core()); s.commit(); const now = await state(s); expect(stops(now).find(([id]) => id === 'one-map'), path).toEqual(['one-map', [`server-copy/${path}`]]); expect([...said(now)[0].also].sort()).toEqual([...at].sort());
      expect(said(now)[0].detail).toMatch(files.length > 1 ? /If all of it is a backup or another map, move the folder out of server-copy\. If your server needs anything else in it, move only those files out\.$/ : /Move only this file out of server-copy, not the folder it lies in\.$/); expect((await s.post('/api/export', { token: now.token })).status).toBe(409);
      gone(s, files.length > 1 ? `server-copy/${path}` : at[0]!); const then = await state(s); expect(stops(then)).toEqual([]); expect(list(then)).toEqual([]);
    }
    const t = await studio({ 'server-copy/backup/cfgeconomycore.xml': core() }); expect(said(await state(t))[0].detail).not.toContain('It was there'); await t.save(load(GEAR)); expect(said(await state(t))[0].detail).toContain('Your server can have it too: it is then on the list to delete there.'); gone(t, 'server-copy/backup'); const now = await state(t); expect(stops(now)).toEqual([]); expect(list(now)).toContain('server-copy/backup/cfgeconomycore.xml delete');
  });
  it.each([[`${M}/expansion`], ['server-copy/profile']])('a file of a map that got into a folder of his own files, %s: only that file is named, and doing what Export says puts none of the others on the list to delete (fresh review of pull request 111)', async (dir) => {
    const his = [`${dir}/settings/a.json`, `${dir}/b.json`]; const s = await studio(Object.fromEntries(his.map((p) => [p, '{}']))); await s.save(load(GEAR)); await exported(s); const stray = ['cfgeconomycore.xml', 'cfglimitsdefinition.xml'].map((f) => `${dir}/${f}`);
    for (const p of stray) s.write(p, core()); s.commit(); let now = await refused(s, [['one-map', stray]]); for (const i of now.checks.find((c: any) => c.id === 'one-map').items) { expect(i.detail).toContain('Move only this file out of server-copy, not the folder it lies in.'); expect(i.also).toEqual([i.path]); }
    gone(s, ...stray); now = await state(s); expect(stops(now)).toEqual([]); expect(list(now)).toEqual([]);
  });
  it('a folder that the server has only since an export: a map that got into it is named file by file, never as a folder to move out (third review of pull request 111)', async () => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); const his = ['server-copy/later/a.json', 'server-copy/later/deep/b.json']; for (const p of his) s.write(p, '{}'); s.commit(); await exported(s);
    const stray = ['cfgeconomycore.xml', 'cfglimitsdefinition.xml', 'db/types.xml'].map((f) => `server-copy/later/${f}`); stray.forEach((p, i) => s.write(p, i === 2 ? types(type('Z')) : core())); s.commit(); const now = await refused(s, [['one-map', stray]]); for (const i of now.checks.find((c: any) => c.id === 'one-map').items) expect(i.detail).toContain('Move only this file out of server-copy, not the folder it lies in.');
    gone(s, ...stray); const then = await state(s); expect(stops(then)).toEqual([]); expect(list(then)).toEqual([]);
  });
  it.each([['a further folder with its own name', `${M}/demo.island`, 'moved'], ['another folder in mpmissions', 'server-copy/mpmissions/New folder/demo.island', 'gone']])('a map that slipped into %s: Export says to put it back, and calls none of its files one to delete; done so, all is well (third review of pull request 111)', async (_, to, kind) => {
    const s = await studio({ [`${M}/init.c`]: '//', [`${M}/expansion/a.json`]: '{}' }); await s.save(load(GEAR)); await exported(s); const aside = s.full('aside'); await moved(s.full(M), aside); mkdirSync(dirname(s.full(to)), { recursive: true }); await moved(aside, s.full(to)); s.commit();
    const now = await refused(s); expect(stops(now)[0]).toEqual(['one-map', [M]]); const item = now.checks.find((c: any) => c.id === 'one-map').items[0]; expect(item.detail).toContain(kind === 'moved' ? `in ${to}. If you moved them there, move them back.` : 'Put its folder back straight into mpmissions, with everything that was in it'); expect(item.detail).toContain('Do not delete anything of the map on your server.');
    expect(new Set(item.also)).toEqual(new Set(now.files.map((f: any) => f.path))); // so no row says "Delete"
    await moved(s.full(to), aside); rmSync(s.full(kind === 'moved' ? M : dirname(to)), { recursive: true, maxRetries: 10, retryDelay: 100 }); await moved(aside, s.full(M)); s.commit(); const then = await state(s); expect(stops(then)).toEqual([]); expect(list(then)).toEqual([]);
  });
  it("a file that the map never had here, and an example of it in a folder of his own: Export asks for the server's own, says nothing yet of the example, and then only to move that out (third review of pull request 111)", async () => {
    const example = 'server-copy/profile/cfgeconomycore.xml'; const s = await studio({ [CORE]: null }); await s.save({ kind: 'types', file: OWN, name: 'Log', nominal: 9 }); s.write(example, core()); s.commit(); let now = await refused(s, [['one-map', [CORE]]]); let item = now.checks.find((c: any) => c.id === 'one-map').items[0];
    expect(item.detail).toContain('Copy it from the same place on your server, and save it in Git.'); expect(item.detail).not.toContain('move it'); expect(item.also).toEqual([example]);
    s.write(CORE, core()); s.commit(); now = await refused(s, [['one-map', [example]]]); item = now.checks.find((c: any) => c.id === 'one-map').items[0]; expect(item.detail).toContain('Move only this file out of server-copy'); gone(s, example); expect(stops(await state(s))).toEqual([]);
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
    await moved(s.full(M), s.full('server-copy/mpmissions/new.island')); s.commit(); expect(stops(await state(s))).toEqual([['one-map', [M]], ['map-files', [at]]]); // the server has it under its new spelling, though the old one is gone there
  });
  it('a map that never had a cfgeconomycore.xml here and loses its list: Export stops and names both, and says that the list was deleted (D-053)', async () => {
    const s = await studio({ [CORE]: null }); await s.save({ kind: 'types', file: OWN, name: 'Log', nominal: 9 }); gone(s, LIMITS); const now = await refused(s, [['one-map', [CORE, LIMITS]]]); expect(list(now)).toEqual([`${LIMITS} delete`, `${OWN} replace`]); expect(now.checks.find((c: any) => c.id === 'limits-untouched')).toMatchObject({ level: 'look', items: [{ path: LIMITS, detail: 'This file was deleted.' }] });
  });
  it("a file that somebody put in Studio's folder is named, also when the map has no cfgeconomycore.xml (Codex X-5)", async () => {
    const s = await studio({ [CORE]: null }); const at = `${M}/mod_loot/manual/types.xml`; s.write(at, types(type('X'))); s.commit(); expect(stops(await state(s))).toEqual([['one-map', [CORE]], ['loot-folder', [at]]]); gone(s, at); expect(stops(await state(s))).toEqual([['one-map', [CORE]]]); s.write(CORE, core()); s.commit(); expect(stops(await state(s))).toEqual([]);
  });
});
describe.concurrent('no map borrows a file of another', () => {
  it.each([B, 'server-copy/two.map'])('%s: Export and Economy say that the names are not checked, never that they are fine (Codex X-4)', async (two) => {
    const at = `${two}/db/types.xml`; const s = await studio({ [at]: types(type('A')) }); const told = `The map in ${two} has no cfglimitsdefinition.xml of its own, so category, usage and tier names are not checked`;
    const eco = (await s.get(`/api/types?file=${encodeURIComponent(at)}`)).body; expect(eco.limits).toBeNull(); expect(eco.warnings).toEqual([`${told} (warning only).`]);
    await s.save({ kind: 'types', file: at, name: 'A', nominal: 5 }); let now = await state(s); expect(names(now)).toEqual({ id: 'names', level: 'look', items: [{ path: at, detail: `${told}.` }] }); expect(stops(now)).toEqual([['one-map', [two === B ? 'server-copy/mpmissions' : at]]]); // and no folder is made while there is a second map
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
