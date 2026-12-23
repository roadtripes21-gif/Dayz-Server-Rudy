// X1: the read-only checks of the working copy. Synthetic fixtures; nothing is written.
import { describe, it, expect, afterEach } from 'vitest';
import { checkWorkingCopy, type CheckId, type WorkingCopyChange } from '../src/index';
import { makeRepo, type TestRepo } from './helpers';
import { TYPES, MARKET, SETTINGS, ZONE, MAP, typesXml, marketJson, settingsJson, zoneJson, mapText } from './api-helpers';

const repos: TestRepo[] = [];
afterEach(() => { while (repos.length) repos.pop()!.cleanup(); });
const LIMITS = 'server-copy/mpmissions/empty.deerisle/cfglimitsdefinition.xml';
const limits = '<lists><categories><category name="alpha"/></categories><tags/><usageflags/><valueflags><value name="Tier1"/></valueflags></lists>';
const run = async (files: Record<string, string> = {}, changed: WorkingCopyChange[] = [], outside: string[] = []) => {
  const r = makeRepo({ files: { [TYPES]: typesXml(), [MARKET]: marketJson(), [SETTINGS]: settingsJson(), [ZONE]: zoneJson(), [MAP]: mapText(), [LIMITS]: limits, ...files } }); repos.push(r);
  const checks = await checkWorkingCopy({ repoRoot: r.root, workDir: 'server-copy', files: changed, outside });
  return (id: CheckId) => checks.find((c) => c.id === id)!;
};
const replaced = (path: string): WorkingCopyChange => ({ path, change: 'replace' });

describe('checkWorkingCopy (synthetic)', () => {
  it('gives every check, always, in the same order', async () => {
    const r = makeRepo({ files: { [TYPES]: typesXml() } }); repos.push(r);
    expect((await checkWorkingCopy({ repoRoot: r.root, workDir: 'server-copy', files: [], outside: [] })).map((c) => c.id)).toEqual(['outside', 'changed-readable', 'min-above-nominal', 'names', 'limits-untouched', 'duplicates', 'market-no-types', 'other-unreadable']);
  });
  it('files changed outside Studio must be fixed', async () => {
    expect((await run())('outside')).toMatchObject({ level: 'ok', items: [] });
    expect((await run({}, [], [TYPES]))('outside')).toMatchObject({ level: 'fix', items: [{ path: TYPES }] });
  });
  it('an unreadable file must be fixed when it is one to copy, and is only a note when it is not', async () => {
    const files = { 'server-copy/mods/A/broken.json': '{ "a": 1, }', 'server-copy/mods/A/broken.xml': '<a><b></a>', 'server-copy/mods/A/notes.txt': '<<<' };
    const none = await run(files);
    expect(none('changed-readable').level).toBe('ok');
    expect(none('other-unreadable')).toMatchObject({ level: 'look', items: [{ path: 'server-copy/mods/A/broken.json' }, { path: 'server-copy/mods/A/broken.xml' }] });
    const one = await run(files, [replaced('server-copy/mods/A/broken.xml')]);
    expect(one('changed-readable')).toMatchObject({ level: 'fix', items: [{ path: 'server-copy/mods/A/broken.xml', detail: expect.stringMatching(/.+/) }] });
    expect(one('other-unreadable').items.map((i) => i.path)).toEqual(['server-copy/mods/A/broken.json']);
  });
  it('block 6 R-1: XML with a bare & is said (never "Studio can read every one"), and never stops a file, because Studio does not know what the server makes of it', async () => {
    const files = { 'server-copy/mods/A/amp.xml': '<a>Guns & Ammo</a>' };
    const c = await run(files, [replaced('server-copy/mods/A/amp.xml')]);
    expect(c('changed-readable')).toMatchObject({ level: 'look', items: [{ path: 'server-copy/mods/A/amp.xml' }] }); // Codex X-8: never "opens cleanly"
    expect((await run(files))('changed-readable')).toMatchObject({ level: 'ok', items: [] }); // not one to copy: not this line's business
    expect(c('other-unreadable')).toMatchObject({ level: 'look', items: [{ path: 'server-copy/mods/A/amp.xml', detail: expect.stringContaining('&amp;') }] });
  });
  it('Codex X-8: a file that must be fixed keeps "changed files" at fix, and a faulty one is still said below', async () => {
    const c = await run({ 'server-copy/mods/A/amp.xml': '<a>Guns & Ammo</a>', 'server-copy/mods/A/bad.xml': '<a>' }, [replaced('server-copy/mods/A/amp.xml'), replaced('server-copy/mods/A/bad.xml')]);
    expect(c('changed-readable')).toMatchObject({ level: 'fix', items: [{ path: 'server-copy/mods/A/bad.xml' }] });
    expect(c('other-unreadable').items.map((i) => i.path)).toEqual(['server-copy/mods/A/amp.xml']);
  });
  it('a known kind of file is read by its own reader: well-formed XML that is not a types file does not pass as one', async () => {
    expect((await run({ [TYPES]: '<economy/>' }, [replaced(TYPES)]))('changed-readable').level).toBe('fix');
  });
  it('mixed line endings alone never stop a file: Studio cannot edit it, but the server can read it', async () => {
    const files = { 'server-copy/mods/A/mixed.xml': '<a>\r\n<b/>\n</a>', 'server-copy/mods/A/both.xml': '<a>\r\n<b>\n</a>' };
    const c = await run(files, Object.keys(files).map(replaced));
    expect(c('changed-readable')).toMatchObject({ level: 'fix', items: [{ path: 'server-copy/mods/A/both.xml' }] });
    expect(c('other-unreadable')).toMatchObject({ level: 'look', items: [{ path: 'server-copy/mods/A/mixed.xml' }] });
  });
  it.each([['a bare &', '<a>\r\n<b n="Guns & Ammo"/>\n</a>', '&amp;'], ['an attribute twice', '<a>\r\n<b n="1" n="2"/>\n</a>', ''], ['a control character', '<a>\r\n<b>\u0001</b>\n</a>', '']])('mixed line endings do not hide %s: the changed file is not called fine (S6-1)', async (_n, xml, says) => {
    const path = 'server-copy/mods/A/mixed.xml';
    const c = await run({ [path]: xml }, [replaced(path)]);
    expect(c('changed-readable')).toMatchObject({ level: 'look', items: [{ path, detail: expect.stringContaining(says) }] });
    expect(c('changed-readable').unchecked).toBeUndefined();
    expect(c('other-unreadable').items).toEqual([{ path, detail: expect.stringMatching(/line.ending/i) }]); // both are said, the fault first
    expect(c('other-unreadable').items[0]!.detail.startsWith(c('changed-readable').items[0]!.detail)).toBe(true);
  });
  it('mixed line endings do not hide a trader line out of form, or a file of the wrong shape (T6-1)', async () => {
    const mixed = (t: string) => t.replace(/\r\n/g, '\n').replace('\n', '\r\n');
    const c = await run({ [MAP]: mixed(`${mapText().trimEnd()}\nBad.Trader|1 2|0 0 0|\n`) }, [replaced(MAP)]);
    expect(c('changed-readable')).toMatchObject({ level: 'look', items: [{ path: MAP, detail: expect.stringMatching(/^Line \d+ is not laid out like a trader line/) }] });
    for (const [path, text] of [[MARKET, marketJson().replace('"m_Version": 12', '"m_Version": 3')], [ZONE, '{\n"a": 1\n}'], [TYPES, '<economy>\n\n</economy>']] as const) {
      const even = await run({ [path]: text }, [replaced(path)]); const odd = await run({ [path]: mixed(text) }, [replaced(path)]);
      expect(even('changed-readable'), path).toMatchObject({ level: 'fix', items: [{ path }] });
      expect(odd('changed-readable'), path).toMatchObject({ level: 'fix', items: [{ path, detail: expect.stringContaining(even('changed-readable').items[0]!.detail) }] });
    }
    const cr = await run({ [MARKET]: marketJson().replace('"m_Version": 12', '"m_Version": 3').replace('\n', '\r') }, [replaced(MARKET)]); // a bare CR is mixed too
    expect(cr('changed-readable')).toMatchObject({ level: 'fix', items: [{ path: MARKET, detail: expect.stringMatching(/m_Version.*line-ending/s) }] });
    const fine = await run({ [MARKET]: mixed(marketJson()), [MAP]: mixed(mapText() + mapText()) }, [replaced(MARKET), replaced(MAP)]);
    expect(fine('changed-readable')).toMatchObject({ level: 'ok', items: [] });
    expect(fine('other-unreadable').items.map((i) => i.path).sort()).toEqual([MAP, MARKET].sort());
  });
  it('mixed line endings do not hide a fault in a types file either (S6-1)', async () => {
    const c = await run({ [TYPES]: typesXml().replace('</type>\r\n', '</type>\n').replace('</types>', '<!-- a -- b --></types>') }, [replaced(TYPES)]);
    expect(c('changed-readable')).toMatchObject({ level: 'look', items: [{ path: TYPES }] });
  });
  it('a changed file of a kind Studio does not check is never said to open cleanly, and never stops an export (S6-2)', async () => {
    const files = { 'server-copy/mpmissions/empty.x/init.c': '\u0000\u0001', 'server-copy/mods/A/amp.xml': '<a>Guns & Ammo</a>', 'server-copy/mods/A/fine.xml': '<a/>' };
    const c = (await run(files, [replaced('server-copy/mpmissions/empty.x/init.c'), replaced('server-copy/mods/A/fine.xml')]))('changed-readable');
    expect(c).toEqual({ id: 'changed-readable', level: 'look', items: [{ path: 'server-copy/mpmissions/empty.x/init.c', detail: 'Studio does not check this kind of file.' }], unchecked: 1 });
    const all = (await run(files, Object.keys(files).map(replaced)))('changed-readable');
    expect(all).toMatchObject({ level: 'look', items: [{ path: 'server-copy/mods/A/amp.xml' }, { path: 'server-copy/mpmissions/empty.x/init.c' }], unchecked: 1 });
    expect((await run(files))('changed-readable')).toEqual({ id: 'changed-readable', level: 'ok', items: [] }); // not one to copy
  });
  it('a deleted file is not looked for', async () => {
    expect((await run({}, [{ path: 'server-copy/gone.json', change: 'delete' }]))('changed-readable').level).toBe('ok');
  });
  it('a file to copy that is not there any more must be fixed', async () => {
    expect((await run({}, [replaced('server-copy/gone.json')]))('changed-readable')).toMatchObject({ level: 'fix', items: [{ path: 'server-copy/gone.json' }] });
  });
  it('min above nominal, in the files to copy only', async () => {
    const files = { [TYPES]: typesXml().replace('<min>10</min>', '<min>16</min>') };
    expect((await run(files))('min-above-nominal').level).toBe('ok');
    expect((await run(files, [replaced(TYPES)]))('min-above-nominal')).toMatchObject({ level: 'look', items: [{ path: TYPES, detail: 'Ratio: min 16, nominal 15' }] });
  });
  it('names the server does not define, in the files to copy only; says so when the definitions cannot be read', async () => {
    const files = { [TYPES]: typesXml().replace('</type>', '<category name="beta"/></type>') };
    expect((await run(files))('names').level).toBe('ok');
    expect((await run(files, [replaced(TYPES)]))('names')).toMatchObject({ level: 'look', items: [{ path: TYPES, detail: expect.stringContaining('"beta"') }] });
    expect((await run({ ...files, [LIMITS]: '<nope' }, [replaced(TYPES)]))('names')).toMatchObject({ level: 'look', items: [{ path: TYPES, detail: expect.stringContaining('not checked') }] });
  });
  it('a changed definitions file is pointed out, whatever its capitals', async () => {
    expect((await run())('limits-untouched').level).toBe('ok');
    expect((await run({}, [replaced(LIMITS)]))('limits-untouched')).toMatchObject({ level: 'look', items: [{ path: LIMITS }] });
    expect((await run({}, [{ path: 'server-copy/CfgLimitsDefinitionUser.xml', change: 'delete' }]))('limits-untouched').level).toBe('look');
  });
  it('names listed twice in one types file, and Market items in no types file', async () => {
    const c = await run();
    expect(c('duplicates')).toMatchObject({ level: 'look', items: [{ path: TYPES, detail: 'Dup' }] });
    expect(c('market-no-types')).toMatchObject({ level: 'look', items: [{ path: MARKET, detail: 'ratio_own' }, { path: MARKET, detail: 'orphan' }] });
  });
  it('a changed types file that cannot be read says "not checked" for its numbers and names, never OK (R-4)', async () => {
    const files = { [TYPES]: typesXml().replace('<min>10</min>', '<min>16</min>').replace('</type>\r\n', '</type>\n') };
    const c = await run(files, [replaced(TYPES)]);
    for (const id of ['min-above-nominal', 'names'] as const) expect(c(id), id).toMatchObject({ level: 'look', items: [{ path: TYPES, detail: expect.stringContaining('not checked') }] });
  });
  it('a Market or types file that cannot be read says "not checked" for Market items and for names listed twice, never OK (R-4)', async () => {
    const c = await run({ [MARKET]: '{ "Items": [' });
    expect(c('market-no-types')).toMatchObject({ level: 'look', items: [{ path: MARKET, detail: expect.stringContaining('not checked') }] });
    expect((await run({ [TYPES]: '<types>' }))('duplicates')).toMatchObject({ level: 'look', items: [{ path: TYPES, detail: expect.stringContaining('not checked') }] });
  });
  it('when a types file cannot be read, Market items are not called missing: that is not known', async () => {
    const c = await run({ [TYPES]: '<types>' });
    expect(c('market-no-types')).toMatchObject({ level: 'look', items: [{ path: TYPES, detail: expect.stringContaining('not checked') }] });
  });
});
