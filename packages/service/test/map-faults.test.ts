// One complete map, by the paths alone (one-map.ts; docs/records/what-studio-supports.md, "Normal use", point 2): what stops, and what must not. The same through the whole service: one-map.test.ts.
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { mapFaults, mapItems, mapsAtSetup } from '../src/api/one-map';
import { requireRealFiles } from './helpers';

const W = 'server-copy', AT = `${W}/mpmissions`; const three = (dir: string) => ['cfgeconomycore.xml', 'cfglimitsdefinition.xml', 'db/types.xml'].map((f) => `${dir}/${f}`);
const A = three(`${AT}/a.map`), B = three(`${AT}/b.map`); /** `later`: something else has to be put right first, so nothing is said of it yet. */
const brief = (now: string[], start: string[] | null = A) => mapFaults(now, start, W).map((f) => `${f.later ? 'later: ' : ''}${f.kind} ${f.path.slice(W.length + 1)}${f.before ? ' (from the start)' : ''}`);

describe('what stops Export', () => {
  it.each<[string, string[], string[] | null, string[]]>([
    ['no map', [`${W}/mods/X/a.xml`], null, ['none mpmissions']], ['no map, and none at the start', [], [], ['none mpmissions']],
    ['the map gone', [`${W}/mods/X/a.xml`], A, ['gone mpmissions/a.map (from the start)']],
    ['another name', B, A, ['gone mpmissions/a.map (from the start)']],
    ['a second one', [...A, ...B], A, ['extra mpmissions/b.map']], ['a second one with any file', [...A, `${AT}/b.map/init.c`], A, ['extra mpmissions/b.map']],
    ['two, before anything was changed', [...A, ...B], null, ['extra mpmissions/a.map', 'extra mpmissions/b.map']],
    ['the map gone, and two others', [...B, ...three(`${AT}/c.map`)], A, ['gone mpmissions/a.map (from the start)', 'later: extra mpmissions/b.map', 'later: extra mpmissions/c.map']],
    ['two at the start', [...A, ...B], [...A, ...B], ['several mpmissions (from the start)']], ['two at the start, one now', A, [...A, ...B], ['several mpmissions (from the start)']],
    ['a file never there', A.slice(1), A.slice(1), ['missing mpmissions/a.map/cfgeconomycore.xml']], ['two files that went', [A[0]!], A, ['missing mpmissions/a.map/cfglimitsdefinition.xml (from the start)', 'missing mpmissions/a.map/db/types.xml (from the start)']],
    ['a backup beside it', [...A, ...three(`${W}/backup`)], A, ['copy backup']], ['a map straight in server-copy', [...A, `${W}/cfglimitsdefinition.xml`], A, ['loose cfglimitsdefinition.xml']], ['a file of a map straight in mpmissions', [...A, `${AT}/cfgeconomycore.xml`], [...A, `${AT}/cfgeconomycore.xml`], ['loose mpmissions/cfgeconomycore.xml (from the start)']],
    ['a copy that had only its loot file at the start', [...A, ...three(`${W}/old`)], [...A, `${W}/old/db/types.xml`], ['loose old/cfgeconomycore.xml', 'loose old/cfglimitsdefinition.xml', 'loose old/db/types.xml (from the start)']],
    ['a stray file in a folder of his own: only the file, never the folder', [...A, `${W}/profile/a.json`, `${W}/profile/cfgeconomycore.xml`], [...A, `${W}/profile/a.json`], ['loose profile/cfgeconomycore.xml']], ['a whole copy put into such a folder: each file', [...A, `${W}/profile/a.json`, ...three(`${W}/profile`)], [...A, `${W}/profile/a.json`], three('profile').map((f) => `loose ${f}`)], ['a new folder with one such file', [...A, `${W}/x/a.json`, `${W}/x/cfgeconomycore.xml`], A, ['loose x/cfgeconomycore.xml']], ['a new backup deeper in the map, with its loot file', [...A, `${AT}/a.map/old/db/types.xml`, `${AT}/a.map/old/cfgeconomycore.xml`], A, ['copy mpmissions/a.map/old']],
    ['a backup in the map, there at the start', [...A, `${AT}/a.map/old/cfgeconomycore.xml`], [...A, `${AT}/a.map/old/cfgeconomycore.xml`], ['loose mpmissions/a.map/old/cfgeconomycore.xml (from the start)']],
    ['one only by its loot file, outside mpmissions', [...A, `${W}/old/DB/Types.xml`], A, ['loose old/DB/Types.xml']],
    ['a backup folder in mpmissions, with a map in it: named once', [...A, ...three(`${AT}/backup/a.map`)], A, ['extra mpmissions/backup']],
    ['a map only beside mpmissions', three(`${W}/map`), three(`${W}/map`), ['none mpmissions', ...three('map').map((f) => `later: loose ${f} (from the start)`)]],
    ['a file of the map in another folder, and gone from the map', [...A.slice(1), `${W}/x/cfgeconomycore.xml`], A, ['moved mpmissions/a.map (from the start)', 'later: loose x/cfgeconomycore.xml']], ['a file that the map never had, and a backup', [...A.slice(1), ...three(`${W}/backup`)], A.slice(1), ['missing mpmissions/a.map/cfgeconomycore.xml', 'later: copy backup']],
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
  const says = (now: string[], start: string[] | null = A) => mapItems(mapFaults(now, start, W), [...new Set([...now, ...(start ?? [])])].map((path) => ({ path, change: 'delete' as const })));
  it('names the files on the list under such a folder, so that none of them is called one to delete or to copy', () => {
    expect(says([...A, ...B])).toEqual([expect.objectContaining({ path: `${AT}/b.map`, also: B })]); expect(says([])[0]!.also).toEqual(A); expect(says(B)[0]!.also).toEqual([...B, ...A]); expect(new Set(says(A, [...A, ...B])[0]!.also)).toEqual(new Set([...A, ...B]));
    expect(says([...A, ...three(`${W}/backup`), `${W}/backup/init.c`])[0]!.also).toEqual([...three(`${W}/backup`), `${W}/backup/init.c`]); expect(says([...A, `${W}/cfgeconomycore.xml`])).toEqual([{ path: `${W}/cfgeconomycore.xml`, detail: expect.stringContaining('Move only this file out of server-copy, not the folder it lies in.'), also: [`${W}/cfgeconomycore.xml`] }]); expect(says([...A, `${AT}/b.mapping/x`, `${AT}/b.map/x`]).map((i) => i.also)).toEqual([[`${AT}/b.mapping/x`], [`${AT}/b.map/x`]]);
  });
  it('never tells him to delete the rest of a map', () => {
    for (const items of [says([]), says(B), says([...A, ...B]), says(A, [...A, ...B]), says([...A, ...three(`${W}/backup`)]), says(A.slice(1)), says(A.slice(1), A.slice(1)), says([], null)]) for (const i of items) { expect(i.detail).not.toMatch(/(^|\. )Delete|delete the rest/); expect(i.detail.length).toBeGreaterThan(40); }
  });
});

describe('the first start', () => {
  it('more than one folder in mpmissions, or a copy of a map, stops the first save; a file that the map lacks is said', () => {
    const two = mapsAtSetup([...A, ...B], W); expect(two.warnings).toEqual([]); expect(two.problems).toEqual(['There are 2 folders in server-copy\\mpmissions: a.map and b.map. Studio works with one map. Leave only the one that your server runs, and move the others out of the Studio data folder. For another map, set up a Studio data folder of its own.']);
    const copy = mapsAtSetup([...A, ...three(`${W}/backup`)], W); expect(copy.warnings).toEqual([]); expect(copy.problems).toEqual(['server-copy\\backup holds cfgeconomycore.xml, cfglimitsdefinition.xml and db/types.xml, as only a map does, and it is not the map in mpmissions. If all of it is a backup or another map, move the folder out of the Studio data folder. If your server needs anything else in it, move only those files out.']);
    expect(mapsAtSetup([`${AT}/cfgeconomycore.xml`, `${AT}/db/types.xml`, `${AT}/env/x.xml`], W).problems).toEqual(['server-copy\\mpmissions\\cfgeconomycore.xml belongs in the folder of a map. Your server has a folder with the name of the map in mpmissions, such as empty.deerisle: copy that whole folder, not what is in it, and take away what lies straight in mpmissions now.']);
    expect(mapsAtSetup([...A, `${W}/cfgeconomycore.xml`], W).problems).toEqual(['server-copy\\cfgeconomycore.xml belongs in the folder of a map. Move only this file out of the Studio data folder, not the folder it lies in.']); expect(mapsAtSetup([...A, `${AT}/cfgeconomycore.xml`, `${W}/profile/cfgeconomycore.xml`], W).problems.map((p) => p.split(' belongs')[0])).toEqual(['server-copy\\mpmissions\\cfgeconomycore.xml', 'server-copy\\profile\\cfgeconomycore.xml']); expect(mapsAtSetup([...A, `${AT}/cfgeconomycore.xml`], W).problems[0]).toContain('Move only this file out of the Studio data folder');
    expect(mapsAtSetup(A.slice(1), W)).toEqual({ problems: [], warnings: ['server-copy\\mpmissions\\a.map\\cfgeconomycore.xml is missing. Copy it from your server now: Export makes no folder without it.'] });
  });
});
