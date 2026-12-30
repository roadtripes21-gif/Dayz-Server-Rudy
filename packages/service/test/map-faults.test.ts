// One complete map, by the paths alone (one-map.ts; docs/records/what-studio-supports.md, "Normal use", point 2): what stops, and what must not. The same through the whole service: one-map.test.ts.
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { mapFaults, mapItems, mapsAtSetup } from '../src/api/one-map';
import { requireRealFiles } from './helpers';

const W = 'server-copy', AT = `${W}/mpmissions`; const three = (dir: string) => ['cfgeconomycore.xml', 'cfglimitsdefinition.xml', 'db/types.xml'].map((f) => `${dir}/${f}`);
const A = three(`${AT}/a.map`), B = three(`${AT}/b.map`);
const brief = (now: string[], start: string[] | null = A) => mapFaults(now, start, W).map((f) => `${f.kind} ${f.path.slice(W.length + 1)}${f.lacks?.length ? ` without ${f.lacks.join(', ')}` : ''}`);

describe('what stops Export', () => {
  it.each<[string, string[], string[] | null, string[]]>([
    ['no map', [`${W}/mods/X/a.xml`], null, ['none mpmissions']], ['no map, and none at the start', [], [], ['none mpmissions']],
    ['the map gone', [`${W}/mods/X/a.xml`], A, ['gone mpmissions/a.map']],
    ['another name', B, A, ['gone mpmissions/a.map', 'extra mpmissions/b.map']],
    ['another name, and a file lost on the way', B.slice(1), A, ['gone mpmissions/a.map', 'extra mpmissions/b.map without cfgeconomycore.xml']], ['the map gone, and a folder that is no map at all', [`${AT}/profile/a.json`], A, ['gone mpmissions/a.map', 'extra mpmissions/profile without cfgeconomycore.xml, cfglimitsdefinition.xml, db/types.xml']],
    ['a second one', [...A, ...B], A, ['extra mpmissions/b.map']], ['a second one with any file', [...A, `${AT}/b.map/init.c`], A, ['extra mpmissions/b.map']],
    ['two, before anything was changed', [...A, ...B], null, ['extra mpmissions/a.map', 'extra mpmissions/b.map']],
    ['the map gone, and two others', [...B, ...three(`${AT}/c.map`)], A, ['gone mpmissions/a.map', 'extra mpmissions/b.map', 'extra mpmissions/c.map']],
    ['two at the start', [...A, ...B], [...A, ...B], ['several mpmissions']], ['two at the start, one now', A, [...A, ...B], ['several mpmissions']],
    ['a file never there', A.slice(1), A.slice(1), ['missing mpmissions/a.map/cfgeconomycore.xml']], ['two files that went', [A[0]!], A, ['missing mpmissions/a.map/cfglimitsdefinition.xml', 'missing mpmissions/a.map/db/types.xml']],
    ['a backup beside it', [...A, ...three(`${W}/backup`)], A, ['copy backup']], ['a map straight in server-copy', [...A, `${W}/cfglimitsdefinition.xml`], A, ['loose cfglimitsdefinition.xml']], ['a file of a map straight in mpmissions', [...A, `${AT}/cfgeconomycore.xml`], [...A, `${AT}/cfgeconomycore.xml`], ['loose mpmissions/cfgeconomycore.xml']],
    ['a copy that had only its loot file at the start', [...A, ...three(`${W}/old`)], [...A, `${W}/old/db/types.xml`], ['copy old']],
    ['a stray file in a folder of his own: only the file', [...A, `${W}/profile/a.json`, `${W}/profile/cfgeconomycore.xml`], [...A, `${W}/profile/a.json`], ['loose profile/cfgeconomycore.xml']], ['a whole copy put into such a folder', [...A, `${W}/profile/a.json`, ...three(`${W}/profile`)], [...A, `${W}/profile/a.json`], ['copy profile']], ['a new folder with one such file', [...A, `${W}/x/a.json`, `${W}/x/cfgeconomycore.xml`], A, ['loose x/cfgeconomycore.xml']], ['a new backup deeper in the map, with its loot file', [...A, `${AT}/a.map/old/db/types.xml`, `${AT}/a.map/old/cfgeconomycore.xml`], A, ['copy mpmissions/a.map/old']],
    ['a backup in the map, there at the start', [...A, `${AT}/a.map/old/cfgeconomycore.xml`], [...A, `${AT}/a.map/old/cfgeconomycore.xml`], ['loose mpmissions/a.map/old/cfgeconomycore.xml']],
    ['one only by its loot file, outside mpmissions', [...A, `${W}/old/DB/Types.xml`], A, ['loose old/DB/Types.xml']],
    ['a backup folder in mpmissions, with a map in it: named once', [...A, ...three(`${AT}/backup/a.map`)], A, ['extra mpmissions/backup']],
    ['a map only beside mpmissions', three(`${W}/map`), three(`${W}/map`), ['none mpmissions', 'copy map']],
    ['a file of the map in another folder, and gone from the map', [...A.slice(1), `${W}/x/cfgeconomycore.xml`], A, ['missing mpmissions/a.map/cfgeconomycore.xml', 'loose x/cfgeconomycore.xml']], ['a file that the map never had, and a backup', [...A.slice(1), ...three(`${W}/backup`)], A.slice(1), ['missing mpmissions/a.map/cfgeconomycore.xml', 'copy backup']],
  ])('%s', (_what, now, start, want) => { expect(brief(now, start).map((x) => x.trim())).toEqual(want.map((x) => x.trim())); });
});

describe('what does not', () => {
  it.each<[string, string[], (string[] | null)?]>([
    ['one map, before anything was changed', A, null], ['one map', A], ['other capitals', [`${AT}/A.Map/CfgEconomyCore.xml`, `${AT}/A.Map/cfglimitsdefinition.xml`, `${AT}/A.Map/DB/types.xml`]],
    ['an example that a mod brings', [...A, ...three(`${W}/mods/Demo`), ...three(`${W}/mods/Demo/mpmissions/x.map`), ...three(`${W}/profile/Mods/Demo`)]],
    ['a loot file in a folder db deeper in the map', [...A, `${AT}/a.map/extra/db/types.xml`]], ['a loose file in mpmissions', [...A, `${AT}/readme.txt`]],
    ['a folder with only what the players own', [...A, `${AT}/b.map/storage_1/x.bin`]], ['a folder with only what Windows puts in it by itself', [...A, `${AT}/b.map/desktop.ini`, `${AT}/b.map/deep/Thumbs.db`]], ['files elsewhere that are no map', [...A, `${W}/serverDZ.cfg`, `${W}/profile/ExpansionMod/a.json`, `${W}/battleye/x`]],
    ['a map that came after an empty start', A, []],
  ])('%s', (_what, now, start) => { expect(brief(now, start === undefined ? A : start)).toEqual([]); });
  it("the owner's real files", () => {
    const root = join(import.meta.dirname, '../../..'); requireRealFiles([join(root, W)]); const all = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(`${dir}/${e.name}`) : [`${dir}/${e.name}`])); const files = all(W);
    expect(existsSync(join(root, W, 'mpmissions'))).toBe(true); expect(files.length).toBeGreaterThan(50); expect(mapFaults(files, files, W)).toEqual([]); expect(mapsAtSetup(files, W)).toEqual({ problems: [], warnings: [] });
  });
});

describe('what it says', () => {
  const ALL: [string[], (string[] | null)?][] = [[[]], [B], [[...A, ...B]], [A, [...A, ...B]], [[...B, ...three(`${AT}/c.map`)]], [[...A, ...three(`${W}/backup`)]], [[...A, `${W}/cfgeconomycore.xml`]], [A.slice(1)], [A.slice(1), A.slice(1)], [[], null], [[...A, ...B], null]];
  it('what Studio sees, and never why or what to do: not one word about moving, putting back, taking out or deleting, nor that a folder was renamed (five reviews of pull request 111, and Codex)', () => {
    const kinds = new Set<string>(); for (const [now, start] of ALL) for (const [disk, git] of [[now, now], [now, A], [A, now]] as const) { const first = start === undefined ? A : start; for (const f of mapFaults(now, first, W)) kinds.add(f.kind); const items = mapItems(disk, git, first, W); expect(items.length).toBeGreaterThan(0); for (const i of items) { expect(i.detail).not.toMatch(/\b(move|put|take|delete|remove|history|leave|renamed|belongs|original)/i); expect(i.detail.length).toBeGreaterThan(30); expect(i.also).toBeUndefined(); } }
    expect([...kinds].sort()).toEqual(['copy', 'extra', 'gone', 'loose', 'missing', 'none', 'several']);
  });
  const says = (disk: string[], git: string[], start: string[] | null = A) => mapItems(disk, git, start, W).map((i) => `${i.path.slice(W.length + 1)}: ${i.detail}`);
  it('which of the two has a file, the working copy or the saved copy that Export uses (Codex, 30 December, X-3 and X-5)', () => {
    const NOT = 'It is not in the saved copy that Export uses.', ONLY = 'It is only in the saved copy that Export uses, and not in your working copy any more.', STILL = 'The saved copy that Export uses still has it.';
    expect(says(A, A)).toEqual([]);
    expect(says(A.slice(1), A)).toEqual([`mpmissions/a.map/cfgeconomycore.xml: Your map needs this file. Studio could not find it there. ${STILL}`]); // lost, and not saved yet
    expect(says(A, A.slice(1))).toEqual(['mpmissions/a.map/cfgeconomycore.xml: Your map needs this file. It is in your working copy, and it is missing from the saved copy that Export uses.']); // ignored by Git, or put back and not saved yet
    expect(says(A.slice(1), A.slice(1))).toEqual(['mpmissions/a.map/cfgeconomycore.xml: Your map needs this file. Studio could not find it there.']);
    expect(says(B, A)).toEqual([`mpmissions/a.map: Your map should be in this folder. Studio could not find it there. ${STILL}`, `mpmissions/b.map: Studio found this folder in mpmissions. ${NOT}`]);
    expect(says(A, B)).toEqual(['mpmissions/a.map: Your map is in this folder. It is not in the saved copy that Export uses.', `mpmissions/b.map: Studio found this folder in mpmissions. ${ONLY}`]);
    expect(says([...A, ...B], A)).toEqual([`mpmissions/b.map: Studio found this folder beside a.map, and works with one map. ${NOT}`]); expect(says(A, [...A, ...B])).toEqual([`mpmissions/b.map: Studio found this folder beside a.map, and works with one map. ${ONLY}`]);
    expect(says([...A, ...three(`${W}/backup`)], A)).toEqual([`backup: This folder holds cfgeconomycore.xml, cfglimitsdefinition.xml and db/types.xml, as a map does. It is not the folder of your map. ${NOT}`]);
    expect(says([], A, null)).toEqual(['mpmissions: Studio found no map in this folder. The saved copy that Export uses still has one.']); expect(says(A, [], null)).toEqual(['mpmissions: Your map is not in the saved copy that Export uses.']); expect(says([`${AT}/x.txt`], [], null)).toEqual(['mpmissions: Studio found no map in this folder.']);
    expect(says([A[0]!], A.slice(0, 2))).toEqual([`mpmissions/a.map/cfglimitsdefinition.xml: Your map needs this file. Studio could not find it there. ${STILL}`, 'mpmissions/a.map/db/types.xml: Your map needs this file. Studio could not find it there.']); // half of the folder saved
    expect(says([], A.slice(1))).toEqual([`mpmissions/a.map: Your map should be in this folder. Studio could not find it there. ${STILL}`, 'mpmissions/a.map/cfgeconomycore.xml: Your map needs this file. Studio could not find it there.']); // the whole map is not on the disk: no file of it is called "in your working copy"
    expect(says(A.map((p) => p.toUpperCase().replace('SERVER-COPY', W)), A)).toEqual([]); // to Windows these are the same names
  });
  it('a map under another name: the place it should have, the folder that is there, and what that one lacks, each by itself (Codex, 30 December, X-5)', () => {
    const at = (l: string[]) => says(l, l)[1]; expect(says(B, B)[0]).toBe('mpmissions/a.map: Your map should be in this folder. Studio could not find it there.'); expect(at(B)).toBe('mpmissions/b.map: Studio found this folder in mpmissions.');
    expect(at(B.slice(0, 2))).toBe('mpmissions/b.map: Studio found this folder in mpmissions. It has no db/types.xml.'); expect(at([`${AT}/profile/a.json`])).toBe('mpmissions/profile: Studio found this folder in mpmissions. It has no cfgeconomycore.xml, cfglimitsdefinition.xml or db/types.xml.');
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
