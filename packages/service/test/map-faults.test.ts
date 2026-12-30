// One complete map, by the paths alone (one-map.ts; docs/records/what-studio-supports.md, "Normal use", point 2): what stops, and what must not. The same through the whole service: one-map.test.ts.
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { mapCheck, mapFaults, mapItems, mapsAtSetup, missingFiles } from '../src/api/one-map';
import { requireRealFiles } from './helpers';

const W = 'server-copy', AT = `${W}/mpmissions`; const three = (dir: string) => ['cfgeconomycore.xml', 'cfglimitsdefinition.xml', 'db/types.xml'].map((f) => `${dir}/${f}`);
const A = three(`${AT}/a.map`), B = three(`${AT}/b.map`);
const brief = (now: string[], start: string[] | null = A) => mapFaults(now, start, W).map((f) => `${f.kind} ${f.path.slice(W.length + 1)}${f.before ? ' (from the start)' : ''}`);

describe('what stops Export', () => {
  it.each<[string, string[], string[] | null, string[]]>([
    ['no map', [`${W}/mods/X/a.xml`], null, ['none mpmissions']], ['no map, and none at the start', [], [], ['none mpmissions']],
    ['the map gone', [`${W}/mods/X/a.xml`], A, ['gone mpmissions/a.map (from the start)']],
    ['another name', B, A, ['gone mpmissions/a.map (from the start)']],
    ['a second one', [...A, ...B], A, ['extra mpmissions/b.map']], ['a second one with any file', [...A, `${AT}/b.map/init.c`], A, ['extra mpmissions/b.map']],
    ['two, before anything was changed', [...A, ...B], null, ['extra mpmissions/a.map', 'extra mpmissions/b.map']],
    ['the map gone, and two others', [...B, ...three(`${AT}/c.map`)], A, ['gone mpmissions/a.map (from the start)', 'extra mpmissions/b.map', 'extra mpmissions/c.map']],
    ['two at the start', [...A, ...B], [...A, ...B], ['several mpmissions (from the start)']], ['two at the start, one now', A, [...A, ...B], ['several mpmissions (from the start)']],
    ['a file never there', A.slice(1), A.slice(1), ['missing mpmissions/a.map/cfgeconomycore.xml']], ['two files that went', [A[0]!], A, ['missing mpmissions/a.map/cfglimitsdefinition.xml (from the start)', 'missing mpmissions/a.map/db/types.xml (from the start)']],
    ['a backup beside it', [...A, ...three(`${W}/backup`)], A, ['copy backup']], ['a map straight in server-copy', [...A, `${W}/cfglimitsdefinition.xml`], A, ['loose cfglimitsdefinition.xml']], ['a file of a map straight in mpmissions', [...A, `${AT}/cfgeconomycore.xml`], [...A, `${AT}/cfgeconomycore.xml`], ['loose mpmissions/cfgeconomycore.xml (from the start)']],
    ['a copy that had only its loot file at the start', [...A, ...three(`${W}/old`)], [...A, `${W}/old/db/types.xml`], ['loose old/cfgeconomycore.xml', 'loose old/cfglimitsdefinition.xml', 'loose old/db/types.xml (from the start)']],
    ['a stray file in a folder of his own: only the file, never the folder', [...A, `${W}/profile/a.json`, `${W}/profile/cfgeconomycore.xml`], [...A, `${W}/profile/a.json`], ['loose profile/cfgeconomycore.xml']], ['a whole copy put into such a folder: each file', [...A, `${W}/profile/a.json`, ...three(`${W}/profile`)], [...A, `${W}/profile/a.json`], three('profile').map((f) => `loose ${f}`)], ['a new folder with one such file', [...A, `${W}/x/a.json`, `${W}/x/cfgeconomycore.xml`], A, ['loose x/cfgeconomycore.xml']], ['a new backup deeper in the map, with its loot file', [...A, `${AT}/a.map/old/db/types.xml`, `${AT}/a.map/old/cfgeconomycore.xml`], A, ['copy mpmissions/a.map/old']],
    ['a backup in the map, there at the start', [...A, `${AT}/a.map/old/cfgeconomycore.xml`], [...A, `${AT}/a.map/old/cfgeconomycore.xml`], ['loose mpmissions/a.map/old/cfgeconomycore.xml (from the start)']],
    ['one only by its loot file, outside mpmissions', [...A, `${W}/old/DB/Types.xml`], A, ['loose old/DB/Types.xml']],
    ['a backup folder in mpmissions, with a map in it: named once', [...A, ...three(`${AT}/backup/a.map`)], A, ['extra mpmissions/backup']],
    ['a map only beside mpmissions', three(`${W}/map`), three(`${W}/map`), ['none mpmissions', ...three('map').map((f) => `loose ${f} (from the start)`)]],
    ['a file of the map in another folder, and gone from the map', [...A.slice(1), `${W}/x/cfgeconomycore.xml`], A, ['missing mpmissions/a.map/cfgeconomycore.xml (from the start)', 'loose x/cfgeconomycore.xml']], ['a file that the map never had, and a backup', [...A.slice(1), ...three(`${W}/backup`)], A.slice(1), ['missing mpmissions/a.map/cfgeconomycore.xml', 'copy backup']],
  ])('%s', (_what, now, start, want) => { expect(brief(now, start).map((x) => x.trim())).toEqual(want.map((x) => x.trim())); });
});

describe('what does not', () => {
  it.each<[string, string[], (string[] | null)?]>([
    ['one map, before anything was changed', A, null], ['one map', A], ['other capitals', [`${AT}/A.Map/CfgEconomyCore.xml`, `${AT}/A.Map/cfglimitsdefinition.xml`, `${AT}/A.Map/DB/types.xml`]],
    ['an example that a mod brings', [...A, ...three(`${W}/mods/Demo`), ...three(`${W}/mods/Demo/mpmissions/x.map`), ...three(`${W}/profile/Mods/Demo`)]],
    ['a loot file in a folder db deeper in the map', [...A, `${AT}/a.map/extra/db/types.xml`]], ['a loose file in mpmissions', [...A, `${AT}/readme.txt`]],
    ['a folder with only what the players own', [...A, `${AT}/b.map/storage_1/x.bin`]], ['files elsewhere that are no map', [...A, `${W}/serverDZ.cfg`, `${W}/profile/ExpansionMod/a.json`, `${W}/battleye/x`]],
    ['a map that came after an empty start', A, []],
  ])('%s', (_what, now, start) => { expect(brief(now, start === undefined ? A : start)).toEqual([]); });
  it("the owner's real files", () => {
    const root = join(import.meta.dirname, '../../..'); requireRealFiles([join(root, W)]); const all = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(`${dir}/${e.name}`) : [`${dir}/${e.name}`])); const files = all(W);
    expect(existsSync(join(root, W, 'mpmissions'))).toBe(true); expect(files.length).toBeGreaterThan(50); expect(mapFaults(files, files, W)).toEqual([]); expect(mapsAtSetup(files, W)).toEqual({ problems: [], warnings: [] });
  });
});

describe('what it says', () => {
  const ALL: [string[], (string[] | null)?][] = [[[]], [B], [[...A, ...B]], [A, [...A, ...B]], [[...B, ...three(`${AT}/c.map`)]], [[...A, ...three(`${W}/backup`)]], [[...A, `${W}/cfgeconomycore.xml`]], [A.slice(1)], [A.slice(1), A.slice(1)], [[], null], [[...A, ...B], null]];
  it('what Studio sees, and never what can go: not one word about moving, taking out or deleting (four reviews of pull request 111)', () => {
    const kinds = new Set<string>(); for (const [now, start] of ALL) { const faults = mapFaults(now, start === undefined ? A : start, W); expect(faults.length).toBeGreaterThan(0); for (const f of faults) kinds.add(f.kind); for (const i of mapItems(faults)) { expect(i.detail).not.toMatch(/\b(move|take|delete|remove|history|leave)/i); expect(i.detail.length).toBeGreaterThan(40); expect(i.also).toBeUndefined(); } }
    expect([...kinds].sort()).toEqual(['copy', 'extra', 'gone', 'loose', 'missing', 'none', 'several']);
  });
  it('a folder that the server can have files of is never one that he may keep elsewhere', () => {
    const state = (now: string[], start: string[] | null, server?: string[]) => mapCheck(mapFaults(now, start, W, server && new Set(server.map((p) => p.toLowerCase()))), { missing: [], ever: new Set(), unsaved: [], waiting: [] }).map!;
    expect(state([...A, ...B], A)).toMatchObject({ further: true, atStart: false }); expect(state([...A, ...B], A, [...A, B[0]!])).toMatchObject({ further: false, atStart: true }); expect(state([...A, ...B], [...A, ...B])).toMatchObject({ further: false, atStart: true });
    expect(state([...A, `${W}/x/cfgeconomycore.xml`], A, [...A, `${W}/x/cfgeconomycore.xml`])).toMatchObject({ further: false, atStart: true }); expect(state(A.slice(1), A.slice(1))).toMatchObject({ further: false, atStart: false, never: [A[0]] });
  });
  it('every file that is gone from its place, whatever the capitals; not what he removed in Studio, not what the server keeps for itself, and not the place of a mod file', () => {
    const own = `${AT}/a.map/mod_loot/Added_by_Studio/added_types.xml`; const known = new Map([...A, own, `${AT}/a.map/mod_loot/X/t.xml`, `${AT}/a.map/storage_1/x.bin`, `${W}/profile/a.json`, `${W}/profile/b.json`, `${W}/profile/C.json`].map((p) => [p, 'server' as const]));
    expect(missingFiles(known, [A[0]!.toUpperCase().replace('SERVER-COPY', W), `${W}/profile/c.JSON`], [`${W}/profile/b.json`], W).map((f) => f.path)).toEqual([A[1], A[2], own, `${W}/profile/a.json`].sort());
  });
});

describe('the first start', () => {
  it('more than one folder in mpmissions, or a copy of a map, stops the first save; a file that the map lacks is said', () => {
    const two = mapsAtSetup([...A, ...B], W); expect(two.warnings).toEqual([]); expect(two.problems).toEqual(['There are 2 folders in server-copy\\mpmissions: a.map and b.map. Studio works with one map. If one of them belongs in another place, put it there, as on your server. Move another map or a backup out of the Studio data folder. Only the map that your server runs stays. For another map, set up a Studio data folder of its own.']);
    const copy = mapsAtSetup([...A, ...three(`${W}/backup`)], W); expect(copy.warnings).toEqual([]); expect(copy.problems).toEqual(['server-copy\\backup holds cfgeconomycore.xml, cfglimitsdefinition.xml and db/types.xml, as only a map does, and it is not the map in mpmissions. If all of it is a backup or another map, move the folder out of the Studio data folder. If your server needs anything else in it, move only those files out.']);
    expect(mapsAtSetup([`${AT}/cfgeconomycore.xml`, `${AT}/db/types.xml`, `${AT}/env/x.xml`], W).problems).toEqual(['server-copy\\mpmissions\\cfgeconomycore.xml belongs in the folder of a map. Your server has a folder with the name of the map in mpmissions, such as empty.deerisle: copy that whole folder, not what is in it, and take away what lies straight in mpmissions now.']);
    expect(mapsAtSetup([...A, `${W}/cfgeconomycore.xml`], W).problems).toEqual(['server-copy\\cfgeconomycore.xml belongs in the folder of a map. Move only this file out of the Studio data folder, not the folder it lies in.']); expect(mapsAtSetup([...A, `${AT}/cfgeconomycore.xml`, `${W}/profile/cfgeconomycore.xml`], W).problems.map((p) => p.split(' belongs')[0])).toEqual(['server-copy\\mpmissions\\cfgeconomycore.xml', 'server-copy\\profile\\cfgeconomycore.xml']); expect(mapsAtSetup([...A, `${AT}/cfgeconomycore.xml`], W).problems[0]).toContain('Move only this file out of the Studio data folder');
    expect(mapsAtSetup(A.slice(1), W)).toEqual({ problems: [], warnings: ['server-copy\\mpmissions\\a.map\\cfgeconomycore.xml is missing. Copy it from your server now: Export makes no folder without it.'] });
  });
});
