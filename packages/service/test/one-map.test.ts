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
const one = (now: any) => now.checks.find((c: any) => c.id === 'one-map'); /** Every file that Export says is missing, with what it knows of it. */ const missing = (now: any): string[] => one(now).map.missing.map((f: any) => `${f.path} ${f.known}`);
/** What Export found beside the map: not on the screen until the map is right, and still worked out. */ const found = (now: any): any[] => [...now.checks, ...(one(now)?.map.waiting ?? [])];
const list = (now: any): string[] => now.files.map((f: any) => `${f.path} ${f.change}`); const names = (now: any) => found(now).find((c: any) => c.id === 'names');
const exported = async (s: S) => { const now = await state(s); expect(stops(now)).toEqual([]); const r = await s.post('/api/export', { token: now.token, ...(now.latest ? { notCopied: now.latest.id } : {}) }); expect(r.status, JSON.stringify(r.body)).toBe(201); expect((await s.post('/api/export/copied', { id: r.body.latest.id })).status).toBe(200); };
/** Export stops for the map: that is all it says, with no list for the server, no word about moving or deleting anything, and no folder. */
const refused = async (s: S, items: string[], q = '') => {
  const r = await s.get(`/api/export${q}`); expect(r.status).toBe(200); const now = r.body; expect(stops(now)).toEqual([['one-map', items]]); expect(now.checks).toHaveLength(1); expect(now.files).toEqual([]); expect(now.blocked).toBe(true);
  for (const i of one(now).items) { expect(i.detail).not.toMatch(/\b(move|take|delete|remove|history)/i); expect(i.also).toBeUndefined(); } expect((await s.post('/api/export', { token: now.token })).status).toBe(409); return now;
};
/** What Export says of a map outside mpmissions (`outside`), as long as it is there. */
const ELSEWHERE = ['server-copy/mpmissions', ...['cfgeconomycore.xml', 'cfglimitsdefinition.xml', 'db/types.xml'].map((f) => `server-copy/map/${f}`)]; const but = (...p: string[]) => ELSEWHERE.filter((x) => !p.includes(x));
const inGit = (s: S, dir: string) => s.repo.git('ls-files', '-z', '--', dir).split('\0').filter(Boolean).sort();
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
    const s = await studio(files); await s.save(load(GEAR)); if (map === M) await exported(s); else await refused(s, ELSEWHERE); const lim = `${map}/cfglimitsdefinition.xml`, eco = `${map}/cfgeconomycore.xml`, kept = [lim, eco].map((p) => s.text(p));
    for (const without of [[lim], [eco], [eco, lim]]) {
      gone(s, ...without); const now = await refused(s, map === M ? without : but(...without)); expect(missing(now)).toEqual(without.map((p) => `${p} ${map === MAP && p === eco ? 'newer' : 'server'}`)); // the line that he approved is in it, and never went to the server
      s.write(lim, kept[0]!); s.write(eco, kept[1]!); s.commit(); if (map === M) { const then = await state(s); expect([stops(then), list(then)]).toEqual([[], []]); } else expect(missing(await refused(s, ELSEWHERE))).toEqual([]);
    }
  });
  it.each([[M, {}], [MAP, outside]] as const)('%s: a map that goes as a whole, or gets another name: Export stops, and calls none of its files one to delete; back under its old name, all is well (D-053)', async (map, files) => {
    const s = await studio(files); await s.save(load(GEAR)); const to = `${map.slice(0, map.lastIndexOf('/'))}/new.island`, was = inGit(s, map); const all = (now: any) => expect(one(now).map.missing.map((f: any) => f.path)).toEqual(was);
    if (map === MAP) { await moved(s.full(map), s.full(to)); s.commit(); all(await refused(s, [ELSEWHERE[0]!, to])); gone(s, to); all(await refused(s, [ELSEWHERE[0]!])); return; }
    await exported(s); await moved(s.full(map), s.full(to)); s.commit(); let now = await refused(s, [map]); all(now); expect(one(now).items[0].detail).toBe('Your map belongs in this place, and it is missing from there. Beside that place there is now new.island.');
    await moved(s.full(to), s.full(map)); s.commit(); now = await state(s); expect(stops(now)).toEqual([]); expect(list(now)).toEqual([]);
    gone(s, map); now = await refused(s, [map]); all(now); expect(one(now).items[0].detail).toBe('Your map belongs in this place, and it is missing from there.');
  });
  it('outside mpmissions, with only its cfgeconomycore.xml left: Export stops for the list that went', async () => {
    const s = await studio(outside); await s.save(load(GEAR)); gone(s, `${MAP}/cfglimitsdefinition.xml`, `${MAP}/db`); expect(missing(await refused(s, ELSEWHERE.slice(0, 2)))).toEqual(ELSEWHERE.slice(2).map((p) => `${p} server`));
  });
  it('a map that gets another name and loses its cfgeconomycore.xml on the way is not taken for a map that is gone: Export stops and names that file', async () => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); const kept = s.text(CORE), to = 'server-copy/mpmissions/new.island'; await moved(s.full(M), s.full(to)); gone(s, `${to}/cfgeconomycore.xml`); expect(missing(await refused(s, [M]))).toContain(`${CORE} server`);
    s.write(`${to}/cfgeconomycore.xml`, kept); s.commit(); await refused(s, [M]); await moved(s.full(to), s.full(M)); s.commit(); expect(stops(await state(s))).toEqual([]);
  });
  it('with more than one map at the start Export stops, whatever goes or comes later: also when he looks at everything since the start (D-053)', async () => {
    const loose = `${MAP}/db/types.xml`, both = ['server-copy/mpmissions', loose]; const s = await studio({ [`${B}/cfgeconomycore.xml`]: core(), [`${B}/db/types.xml`]: types(type('B')), [loose]: types(type('C')) }); await s.save(load(GEAR)); let now = await refused(s, both);
    expect(one(now).items[0].detail).toBe('When Studio was set up, this folder held demo.island and two.map. Studio works with one map.'); expect(one(now).map).toMatchObject({ atStart: true, missing: [] });
    await s.save({ kind: 'types', file: loose, name: 'C', nominal: 5 }); gone(s, B); now = await refused(s, both); expect(one(now).map.atStart).toBe(true); expect(missing(now)).toEqual([`${B}/cfgeconomycore.xml server`, `${B}/db/types.xml server`]);
    s.write('server-copy/mpmissions/three.map/db/types.xml', types(type('D'))); s.commit(); await refused(s, both); await refused(s, both, '?from=start');
  });
  it.each([[M, {}], [MAP, outside]] as const)('%s: a map that loses only its own loot file, db/types.xml, saved so in Git: Export stops and names it; put back, all is well (L-N37)', async (map, files) => {
    const s = await studio(files); await s.save(load(GEAR)); if (map === M) await exported(s); const at = `${map}/db/types.xml`, kept = s.text(at); gone(s, at); const now = await refused(s, map === M ? [at] : but(at)); expect(missing(now)).toEqual([`${at} server`]);
    if (map === M) expect(one(now).items[0].detail).toBe('Your map needs this file, and it is missing from your working copy.'); s.write(at, kept); s.commit(); if (map === M) { const then = await state(s); expect([stops(then), list(then)]).toEqual([[], []]); } else expect(missing(await refused(s, ELSEWHERE))).toEqual([]);
  });
  it('a map that loses its db/types.xml with another of these files: the line about that one names both (L-N37)', async () => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); gone(s, LIMITS, OWN); expect(missing(await refused(s, [LIMITS, OWN]))).toEqual([`${LIMITS} server`, `${OWN} server`]);
  });
  it('a map that never had a cfgeconomycore.xml here and loses its db/types.xml, there or on the way to another name: Export stops and names both (L-N37, D-053)', async () => {
    const s = await studio({ [CORE]: null, [`${M}/init.c`]: '//' }); await s.save({ kind: 'types', file: OWN, name: 'Log', nominal: 9 }); const kept = s.text(OWN), to = 'server-copy/mpmissions/new.island'; let now = await refused(s, [CORE]);
    expect(one(now).items[0].detail).toBe('Your map needs this file, and your working copy does not have it.'); expect(one(now).map).toMatchObject({ never: [CORE], missing: [], further: false, atStart: false });
    gone(s, OWN); now = await refused(s, [CORE, OWN]); expect(one(now).map.never).toEqual([CORE]); expect(missing(now)).toEqual([`${OWN} newer`]); // what he approved is not on the server yet: an older copy would undo it
    gone(s, LIMITS); expect(missing(await refused(s, [CORE, LIMITS, OWN]))).toEqual([`${LIMITS} server`, `${OWN} newer`]); s.write(OWN, kept); s.write(LIMITS, FILES[LIMITS]!); s.commit(); await moved(s.full(M), s.full(to)); gone(s, `${to}/db/types.xml`); expect(missing(await refused(s, [M]))).toEqual([`${LIMITS} server`, `${OWN} newer`, `${M}/init.c server`]);
    await moved(s.full(to), s.full(M)); s.write(OWN, kept); s.write(CORE, core()); s.commit(); expect(stops(await state(s))).toEqual([]);
    gone(s, CORE); now = await refused(s, [CORE]); expect(one(now).map.never).toEqual([]); expect(missing(now)).toEqual([`${CORE} saved`]); // it was here for a while, put in by hand
  });
  it.each([['only that file', []], ['its cfgeconomycore.xml too', ['cfgeconomycore.xml']]] as const)('a map that gets another name and loses its db/types.xml on the way: Export stops and names it; %s (L-N37)', async (_, more) => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); const to = 'server-copy/mpmissions/new.island', lost = ['db/types.xml', ...more], kept = lost.map((p) => s.text(`${M}/${p}`)); await moved(s.full(M), s.full(to)); gone(s, ...lost.map((p) => `${to}/${p}`)); expect(missing(await refused(s, [M]))).toEqual(expect.arrayContaining(lost.map((p) => `${M}/${p} server`)));
    lost.forEach((p, i) => s.write(`${to}/${p}`, kept[i]!)); s.commit(); await refused(s, [M]); await moved(s.full(to), s.full(M)); s.commit(); expect(stops(await state(s))).toEqual([]);
  });
  it('a further folder in mpmissions stops Export, whichever files it has; moved out again, all is well. A folder of a mod does not count, nor one with only what the players own (L-N37, D-053)', async () => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); s.write('server-copy/mods/X/cfgeconomycore.xml', core()); s.write('server-copy/mods/X/mpmissions/x.map/cfglimitsdefinition.xml', FILES[LIMITS]!); s.write(`${B}/storage_1/data.bin`, 'x'); s.commit(); expect(stops(await state(s))).toEqual([]);
    for (const file of ['db/types.xml', 'cfgeconomycore.xml', 'init.c']) {
      s.write(`${B}/${file}`, 'x'); s.commit(); const now = await refused(s, [B]); expect(one(now).items[0].detail).toContain('Beside this folder there is demo.island, and Studio works with one map. Studio cannot tell whether'); expect(one(now).map).toMatchObject({ further: true, atStart: false, missing: [] });
      await refused(s, [B], '?from=start'); gone(s, `${B}/${file}`); expect(stops(await state(s))).toEqual([]);
    }
  });
  it('a copy of the map anywhere else stops Export too, also one that is not whole (L-N38, L-N39); a loot file in a folder db deeper in the map does not', async () => {
    const s = await studio({ [`${M}/extra/db/types.xml`]: types(type('Z')) }); await s.save(load(GEAR)); await exported(s);
    for (const [files, path] of [[['backup/cfgeconomycore.xml', 'backup/CfgLimitsDefinition.xml', 'backup/init.c'], 'backup'], [['mpmissions/demo.island/backup/cfgeconomycore.xml', 'mpmissions/demo.island/backup/db/types.xml'], 'mpmissions/demo.island/backup'], [['backup/CfgLimitsDefinition.xml'], 'backup/CfgLimitsDefinition.xml'], [['old/db/types.xml'], 'old/db/types.xml'], [['cfgeconomycore.xml'], 'cfgeconomycore.xml']] as const) {
      const at = files.map((f) => `server-copy/${f}`); for (const p of at) s.write(p, core()); s.commit(); const now = await refused(s, [`server-copy/${path}`]); expect(one(now).items[0].detail).toMatch(files.length > 1 ? /^This folder holds .* as a map does, and it is not your map\. Studio cannot tell why it is there\.$/ : /^This looks like a file of a map, and it does not lie in the folder of your map\. Studio cannot tell why it is there\.$/); expect(one(now).map).toMatchObject({ further: true, atStart: false, missing: [] });
      gone(s, files.length > 1 ? `server-copy/${path}` : at[0]!); const then = await state(s); expect(stops(then)).toEqual([]); expect(list(then)).toEqual([]);
    }
    const back = 'server-copy/backup/cfgeconomycore.xml'; const t = await studio({ [back]: core() }); expect(one(await state(t)).map.atStart).toBe(false); await t.save(load(GEAR)); expect(one(await refused(t, [back])).map).toMatchObject({ atStart: true, further: false }); // the server can have it, so the steps do not say that he may keep it elsewhere
    gone(t, 'server-copy/backup'); const now = await state(t); expect(stops(now)).toEqual([]); expect(list(now)).toContain(`${back} delete`);
  });
  it.each([[`${M}/expansion`], ['server-copy/profile']])('a file of a map that got into a folder of his own files, %s: only that file is named, and doing what Export says puts none of the others on the list to delete (fresh review of pull request 111)', async (dir) => {
    const his = [`${dir}/settings/a.json`, `${dir}/b.json`]; const s = await studio(Object.fromEntries(his.map((p) => [p, '{}']))); await s.save(load(GEAR)); await exported(s); const stray = ['cfgeconomycore.xml', 'cfglimitsdefinition.xml'].map((f) => `${dir}/${f}`);
    for (const p of stray) s.write(p, core()); s.commit(); await refused(s, stray); gone(s, ...stray); const now = await state(s); expect(stops(now)).toEqual([]); expect(list(now)).toEqual([]);
  });
  it('a folder that the server has only since an export: a map that got into it is named file by file, never as a folder to move out (third review of pull request 111)', async () => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); const his = ['server-copy/later/a.json', 'server-copy/later/deep/b.json']; for (const p of his) s.write(p, '{}'); s.commit(); await exported(s);
    const stray = ['cfgeconomycore.xml', 'cfglimitsdefinition.xml', 'db/types.xml'].map((f) => `server-copy/later/${f}`); stray.forEach((p, i) => s.write(p, i === 2 ? types(type('Z')) : core())); s.commit(); await refused(s, stray);
    gone(s, ...stray); const then = await state(s); expect(stops(then)).toEqual([]); expect(list(then)).toEqual([]);
  });
  it.each([['a further folder with its own name', `${M}/demo.island`, 'moved'], ['another folder in mpmissions', 'server-copy/mpmissions/New folder/demo.island', 'gone']])('a map that slipped into %s: Export says to put it back, and calls none of its files one to delete; done so, all is well (third review of pull request 111)', async (_, to, kind) => {
    const s = await studio({ [`${M}/init.c`]: '//', [`${M}/expansion/a.json`]: '{}' }); await s.save(load(GEAR)); await exported(s); const was = inGit(s, M); const aside = s.full('aside'); await moved(s.full(M), aside); mkdirSync(dirname(s.full(to)), { recursive: true }); await moved(aside, s.full(to)); s.commit();
    const now = await refused(s, kind === 'moved' ? [CORE, LIMITS, OWN, to] : [M, to]); expect(missing(now)).toEqual(was.map((p) => `${p} server`));
    await moved(s.full(to), aside); rmSync(s.full(kind === 'moved' ? M : dirname(to)), { recursive: true, maxRetries: 10, retryDelay: 100 }); await moved(aside, s.full(M)); s.commit(); const then = await state(s); expect(stops(then)).toEqual([]); expect(list(then)).toEqual([]);
  });
  it("a file that the map never had here, and an example of it in a folder of his own: Export asks for the server's own, and names the example (third review of pull request 111)", async () => {
    const example = 'server-copy/profile/cfgeconomycore.xml'; const s = await studio({ [CORE]: null }); await s.save({ kind: 'types', file: OWN, name: 'Log', nominal: 9 }); s.write(example, core()); s.commit(); expect(one(await refused(s, [CORE, example])).map).toMatchObject({ never: [CORE], further: true, missing: [] });
    s.write(CORE, core()); s.commit(); await refused(s, [example]); gone(s, example); expect(stops(await state(s))).toEqual([]);
  });
  it('a folder of his own files that was dragged into mpmissions, with anything in it: every file is named as missing from its old place, and put back there all is well (fourth review of pull request 111)', async () => {
    const his = ['server-copy/profile/a.json', 'server-copy/profile/deep/b.json', 'server-copy/mods/Demo/config/c.json']; const s = await studio(Object.fromEntries(his.map((p) => [p, '{}']))); await s.save(load(GEAR)); await exported(s);
    for (const [from, to, files] of [['server-copy/profile', 'server-copy/mpmissions/profile', his.slice(0, 2)], ['server-copy/mods/Demo', 'server-copy/mpmissions/Demo', his.slice(2)]] as const) {
      await moved(s.full(from), s.full(to)); s.commit(); expect(missing(await refused(s, [to]))).toEqual(files.map((p) => `${p} server`)); await moved(s.full(to), s.full(from)); s.commit(); const then = await state(s); expect([stops(then), list(then)]).toEqual([[], []]);
    }
  });
  it('a folder that he added by hand after the last export, and that got into mpmissions: its files are named too, as never copied to the server; a backup that he took away again is not', async () => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); s.write(`${B}/init.c`, 'another map'); s.write('server-copy/later/a.json', '{"a":1}'); s.commit(); gone(s, B); expect(stops(await state(s))).toEqual([]);
    await moved(s.full('server-copy/later'), s.full('server-copy/mpmissions/later')); s.commit(); expect(missing(await refused(s, ['server-copy/mpmissions/later']))).toEqual(['server-copy/later/a.json saved']);
  });
  it('what else is wrong is only counted while the map is not right: no advice about a line beside it, and nothing that he removed in Studio is called missing (Codex on the plan of 30 December)', async () => {
    const s = await studio({ [`${M}/init.c`]: '//' }); await s.save(load(GEAR)); await exported(s); gone(s, GEAR, OWN); const now = await refused(s, [OWN]); expect(missing(now)).toEqual([`${GEAR} server`, `${OWN} server`].sort()); expect(one(now).map.waiting.find((c: any) => c.id === 'loot-lines')).toMatchObject({ level: 'fix' });
  });
  it('a file changed on the disk and not saved in Git is said with the map, because nothing else is shown (Codex on the plan of 30 December)', async () => {
    const s = await studio({ 'server-copy/profile/a.json': '{}' }); await s.save(load(GEAR)); s.write(`${B}/init.c`, 'x'); s.commit(); s.write('server-copy/profile/a.json', '{ }'); expect(one(await refused(s, [B])).map.unsaved).toEqual(['server-copy/profile/a.json']);
  });
  it('the name of that file counts in any capitals (L-N37)', async () => {
    const at = `${M}/DB/Types.XML`; const s = await studio({ [OWN]: null, [at]: FILES[OWN]! }); await s.save(load(GEAR)); await exported(s); gone(s, at); expect(missing(await refused(s, [OWN]))).toEqual([`${at} server`]);
  });
  it("a loot file in a folder db that is not the map's own may go: of a mod's example, and deeper in the map (L-N37)", async () => {
    const EX = 'server-copy/mods/P/mpmissions/a.map', more = [`${EX}/db/types.xml`, `${M}/extra/db/types.xml`]; const s = await studio({ ...Object.fromEntries(more.map((p) => [p, types(type('Z'))])), [`${EX}/cfglimitsdefinition.xml`]: FILES[LIMITS]! }); await s.save(load(more[0]!)); await exported(s);
    gone(s, ...more); const now = await state(s); expect(list(now)).toContain(`${more[1]} delete`); expect(one(now)).toBeUndefined();
  });
  it('a file of a map that had other capitals before is one missing file, not two', async () => {
    const s = await studio(); const text = s.text(CORE), at = `${M}/CfgEconomyCore.xml`; await s.save({ kind: 'types', file: OWN, name: 'Log', nominal: 9 }); gone(s, CORE); s.write(at, text); s.commit(); await exported(s); gone(s, at);
    const it = (now: any) => missing(now).filter((l) => /cfgeconomycore/i.test(l)); expect(it(await refused(s, [CORE], '?from=start'))).toEqual([`${CORE} server`]);
    await moved(s.full(M), s.full('server-copy/mpmissions/new.island')); s.commit(); expect(it(await refused(s, [M]))).toEqual([`${CORE} server`]); // the server has it under its new spelling, though the old one is gone there
  });
  it('a map that never had a cfgeconomycore.xml here and loses its list: Export stops and names both, and says that the list was deleted (D-053)', async () => {
    const s = await studio({ [CORE]: null }); await s.save({ kind: 'types', file: OWN, name: 'Log', nominal: 9 }); gone(s, LIMITS); const now = await refused(s, [CORE, LIMITS]); expect(missing(now)).toEqual([`${LIMITS} server`]); expect(found(now).find((c: any) => c.id === 'limits-untouched')).toMatchObject({ level: 'look', items: [{ path: LIMITS, detail: 'This file was deleted.' }] });
  });
  it("a file that somebody put in Studio's folder is named, also when the map has no cfgeconomycore.xml (Codex X-5)", async () => {
    const s = await studio({ [CORE]: null }); const at = `${M}/mod_loot/manual/types.xml`; s.write(at, types(type('X'))); s.commit(); const loot = (now: any) => found(now).filter((c: any) => c.id === 'loot-folder').map((c: any) => c.items.map((i: any) => i.path)); expect(loot(await refused(s, [CORE]))).toEqual([[at]]); s.write(CORE, core()); s.commit(); expect(stops(await state(s))).toEqual([['loot-folder', [at]]]); gone(s, CORE, at); expect(loot(await refused(s, [CORE]))).toEqual([]); s.write(CORE, core()); s.commit(); expect(stops(await state(s))).toEqual([]);
  });
});
describe.concurrent('no map borrows a file of another', () => {
  it.each([B, 'server-copy/two.map'])('%s: Export and Economy say that the names are not checked, never that they are fine (Codex X-4)', async (two) => {
    const at = `${two}/db/types.xml`; const s = await studio({ [at]: types(type('A')) }); const told = `The map in ${two} has no cfglimitsdefinition.xml of its own, so category, usage and tier names are not checked`;
    const eco = (await s.get(`/api/types?file=${encodeURIComponent(at)}`)).body; expect(eco.limits).toBeNull(); expect(eco.warnings).toEqual([`${told} (warning only).`]);
    await s.save({ kind: 'types', file: at, name: 'A', nominal: 5 }); let now = await state(s); expect(names(now)).toEqual({ id: 'names', level: 'look', items: [{ path: at, detail: `${told}.` }] }); await refused(s, [two === B ? 'server-copy/mpmissions' : at]); // and no folder is made while there is a second map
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
