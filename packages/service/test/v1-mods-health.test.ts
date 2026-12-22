// V1 (D-025): the read-only look at the mod folders of the working copy. Synthetic fixtures; nothing is written.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync, symlinkSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { modsHealth, type ModHealth } from '../src/index';
import { makeRepo, type TestRepo } from './helpers';
import { makeRig, TYPES, typesXml, marketJson } from './api-helpers';

const repos: TestRepo[] = [];
afterEach(() => { while (repos.length) repos.pop()!.cleanup(); });
const M = 'server-copy/mods';
const repo = (files: Record<string, string | Uint8Array>) => { const r = makeRepo({ files: { [TYPES]: typesXml(), ...files } }); repos.push(r); return r; };
const look = (r: TestRepo, readFault?: (path: string) => void) => modsHealth({ repoRoot: r.root, workDir: 'server-copy', readFault });
const one = (h: { mods: ModHealth[] }, name: string) => h.mods.find((m) => m.name === name)!;

describe('modsHealth (synthetic)', () => {
  it('one row per folder in mods, whatever its name; nothing is built in', async () => {
    const h = await look(repo({ [`${M}/Zed/a.json`]: '{}', [`${M}/alpha mod/deep/er/b.xml`]: '<a/>' }));
    expect(h.mods.map((m) => [m.name, m.state, m.files, m.checked])).toEqual([['alpha mod', 'ok', 1, 1], ['Zed', 'ok', 1, 1]]);
  });
  it('no mods folder is said, never "no problems"', async () => {
    expect((await look(repo({}))).folder).toBe('missing');
    expect((await look(repo({ [`${M}/A/a.json`]: '{}' }))).folder).toBe('found');
  });
  it('a file that is not valid XML or JSON is broken, with its line', async () => {
    const h = await look(repo({ [`${M}/A/good.json`]: '{}', [`${M}/A/bad.json`]: '{\n "a": 1,\n}', [`${M}/A/sub/bad.xml`]: '<a>\r\n<b></a>', [`${M}/A/empty.json`]: '' }));
    expect(one(h, 'A')).toMatchObject({ state: 'broken', files: 4, checked: 4 });
    expect(one(h, 'A').problems.map((p) => [p.path, p.level, p.line])).toEqual([['bad.json', 'broken', 3], ['empty.json', 'broken', null], ['sub/bad.xml', 'broken', 2]]);
    for (const p of one(h, 'A').problems) expect(p.detail).toMatch(/\S/);
  });
  it('a file Studio cannot edit but that is well formed is "look", never broken: mixed line endings, an unknown layout or version', async () => {
    const h = await look(repo({ [`${M}/A/mixed.xml`]: '<a>\r\n<b/>\n</a>', [`${M}/B/my_types.xml`]: '<economy/>', [`${M}/C/Market/x.json`]: marketJson().replace('"m_Version": 12', '"m_Version": 99') }));
    expect(h.mods.map((m) => [m.name, m.state])).toEqual([['A', 'look'], ['B', 'look'], ['C', 'look']]);
  });
  it('mixed line endings do not hide a real fault in the same file', async () => {
    expect(one(await look(repo({ [`${M}/A/both.xml`]: '<a>\r\n<b>\n</a>' })), 'A').state).toBe('broken');
    const small = one(await look(repo({ [`${M}/A/both.xml`]: '<a>\r\n<b n="Guns & Ammo"/>\n</a>' })), 'A'); // S6-1: a small fault too
    expect(small).toMatchObject({ state: 'broken', problems: [{ path: 'both.xml', detail: expect.stringContaining('&amp;') }] });
  });
  it('with mixed line endings too, the real reason is the one named: a trader line, a wrong shape, a key twice (T6-1, U6-1)', async () => {
    const odd = (t: string) => t.replace('\n', '\r\n');
    const files = { 'A/traders.map': 'Good.T|1 2 3|0 0 0|\nBad.T|1 2|0 0 0|\n', 'B/Market/x.json': marketJson().replace('"m_Version": 12', '"m_Version": 99'), 'C/my_types.xml': '<economy>\n\n</economy>', 'D/twice.json': '{\n"a": 1,\n"a": 2\n}' };
    const put = (f: (t: string) => string) => repo(Object.fromEntries(Object.entries(files).map(([p, t]) => [`${M}/${p}`, f(t)])));
    const even = await look(put((t) => t)); const mixed = await look(put(odd));
    for (const n of ['A', 'B', 'C', 'D']) { expect(one(even, n).problems, n).toHaveLength(1); expect(one(mixed, n).problems, n).toEqual(one(even, n).problems); }
  });
  it('a folder with no files, also when it holds only empty folders or files Windows makes itself', async () => {
    const r = repo({ [`${M}/Has/a.json`]: '{}', [`${M}/Ini/desktop.ini`]: 'x' });
    mkdirSync(join(r.root, M, 'Empty')); mkdirSync(join(r.root, M, 'Hollow', 'inner'), { recursive: true });
    expect((await look(r)).mods.filter((m) => m.state === 'no-files').map((m) => m.name)).toEqual(['Empty', 'Hollow', 'Ini']);
  });
  it('a mod with only files of a kind Studio does not check is "not checked", never OK', async () => {
    const h = await look(repo({ [`${M}/A/notes.txt`]: '<<<', [`${M}/A/x.cfg`]: '{{' }));
    expect(one(h, 'A')).toMatchObject({ state: 'unchecked', files: 2, checked: 0, problems: [] });
  });
  it('a file that cannot be opened is said on its own mod; the others are still looked at', async () => {
    const r = repo({ [`${M}/A/a.json`]: '{}', [`${M}/B/b.json`]: '{}' });
    const h = await look(r, (p) => { if (p.endsWith('A/a.json')) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); });
    expect(one(h, 'A')).toMatchObject({ state: 'look', files: 1, checked: 0, problems: [{ path: 'a.json', level: 'look', detail: expect.stringContaining('EBUSY') }] });
    expect(one(h, 'B').state).toBe('ok');
  });
  it('a linked mod folder is listed and not followed, and is not called empty', async () => {
    const r = repo({ [`${M}/A/a.json`]: '{}' }); const out = repo({ 'x/bad.json': '{' });
    symlinkSync(join(out.root, 'x'), join(r.root, M, 'Linked'), process.platform === 'win32' ? 'junction' : 'dir');
    expect(one(await look(r), 'Linked')).toMatchObject({ state: 'look', files: 0, problems: [{ detail: expect.stringContaining('link') }] });
  });
  it('R-1: XML that a strict reader refuses is never OK, with its line and what is wrong', async () => {
    const cases: Record<string, [string, number, RegExp]> = {
      amp: ['<a>\n<n>Guns & Ammo</n></a>', 2, /&amp;/], attr: ['<a n="x & y"/>', 1, /&amp;/], entity: ['<a>&nbsp;</a>', 1, /&amp;/],
      twice: ['<a>\n\n<b c="1" c="2"/></a>', 3, /"c" is given twice/], capitals: ['<a>&AMP;</a>', 1, /&amp;/], dashes: ['<a><!-- x -- y --></a>', 1, /two dashes/], threeDashes: ['<a><!-- x ---></a>', 1, /two dashes/], late: ['\n<?xml version="1.0"?>\n<a/>', 2, /very first/],
    };
    const h = await look(repo(Object.fromEntries(Object.entries(cases).map(([k, v]) => [`${M}/${k}/x.xml`, v[0]]))));
    for (const [k, [, line, says]] of Object.entries(cases)) expect(one(h, k), k).toMatchObject({ state: 'broken', problems: [{ path: 'x.xml', level: 'broken', line, detail: expect.stringMatching(says) }] });
  });
  it('R-1: correct XML with the same signs in it stays OK', async () => {
    const h = await look(repo({ [`${M}/A/x.xml`]: '\uFEFF<?xml version="1.0"?>\n<!-- a - b & c --><a n="x &amp; y">&lt;&#39;&#x2F;&#0000000000065;&quot;</a>' }));
    expect(one(h, 'A')).toMatchObject({ state: 'ok', problems: [] });
  });
  it('R-1: a line of traders.map that is not a trader line is something to look at, never OK', async () => {
    const h = await look(repo({ [`${M}/A/traders.map`]: 'ExpansionTraderMirek.Weapons|1.0 2.0 3.0|0.0 0.0 0.0|Coat\nrubbish\n' }));
    expect(one(h, 'A')).toMatchObject({ state: 'look', problems: [{ level: 'look', detail: expect.stringContaining('Line 2') }] });
  });
  it('R-7: a link inside a mod is said, so that mod is never called OK or empty', async () => {
    const r = repo({ [`${M}/A/a.json`]: '{}' }); const out = repo({ 'x/bad.json': '{' });
    symlinkSync(join(out.root, 'x'), join(r.root, M, 'A', 'inner'), process.platform === 'win32' ? 'junction' : 'dir');
    expect(one(await look(r), 'A')).toMatchObject({ state: 'look', files: 1, problems: [{ path: 'inner', detail: expect.stringContaining('link') }] });
  });
  it('R-7: a folder that cannot be looked into is said, so that mod is never called OK or empty', async () => {
    const r = repo({ [`${M}/A/deep/a.json`]: '{}', [`${M}/B/b.json`]: '{}' });
    const h = await look(r, (p) => { if (p.endsWith('A/deep')) throw Object.assign(new Error('no'), { code: 'EACCES' }); });
    expect(one(h, 'A')).toMatchObject({ state: 'look', files: 0, problems: [{ path: 'deep', detail: expect.stringContaining('EACCES') }] });
    expect(one(h, 'B').state).toBe('ok');
  });
  it('R-8: a real reading error is passed on in its own words', async () => {
    const r = repo({ [`${M}/A/a.json`]: '{}' });
    const h = await look(r, (p) => { if (p.endsWith('a.json')) rmSync(join(r.root, p)); });
    expect(one(h, 'A').problems.map((p) => p.detail)).toEqual([expect.stringContaining('was not found in the working copy')]);
  });
  it('a mods folder that is itself a link is said, not called missing', async () => {
    const r = repo({}); const out = repo({ 'x/A/a.json': '{}' });
    symlinkSync(join(out.root, 'x'), join(r.root, M), process.platform === 'win32' ? 'junction' : 'dir');
    await expect(look(r)).rejects.toThrow(/is a link/);
  });
  it('a mods folder Windows will not open is said, never an empty list', async () => {
    const r = repo({ [`${M}/A/a.json`]: '{}' });
    await expect(look(r, (p) => { if (p === M) throw Object.assign(new Error('no'), { code: 'EPERM' }); })).rejects.toThrow(/would not let Studio look in server-copy\/mods \(EPERM\)/);
  });
  it('what a mod holds: item names once each, trader files, other checked files', async () => {
    const h = await look(repo({ [`${M}/A/my_types.xml`]: typesXml(), [`${M}/A/Market/x.json`]: marketJson(), [`${M}/A/settings.json`]: '{}', [`${M}/A/read.txt`]: '' }));
    expect(one(h, 'A').holds).toEqual({ items: 5, traderFiles: 1, other: 1 }); // Dup is listed twice and counted once
  });
  it('the rest of the working copy is one line of its own, so a broken file outside mods is not missed', async () => {
    const h = await look(repo({ [`${M}/A/a.json`]: '{}', [`${M}/loose.json`]: '{', 'server-copy/mpmissions/m/x.xml': '<a>' }));
    expect(h.rest).toMatchObject({ state: 'broken', files: 3 });
    expect(h.rest.problems.map((p) => p.path)).toEqual(['mods/loose.json', 'mpmissions/m/x.xml']);
  });
});

describe('GET /api/mods', () => {
  it('answers with the same look and changes nothing', async () => {
    const rig = await makeRig();
    try {
      const r = await rig.get('/api/mods');
      expect(r.status).toBe(200);
      expect(r.body.mods.map((m: ModHealth) => [m.name, m.state])).toEqual([['DayZ-Expansion-Bundle', 'ok']]);
      expect(rig.repo.git('status', '--porcelain').trim()).toBe('');
    } finally { await rig.cleanup(); }
  });
});
