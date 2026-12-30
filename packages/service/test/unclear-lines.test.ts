// A line of cfgeconomycore.xml that Studio cannot make out stops Export, whatever is on the list and whichever file it is about (docs/records/what-studio-supports.md, "Normal use", point 4; loot-files.md, L-N31). SYNTHETIC data.
import { describe, it, expect } from 'vitest';
import type { Workspace } from '../src/api/workspace';
import { unclearLines } from '../src/loot/unplaced';
import { ce, CORE, core, M, runTogether, studio as withFacts, type, types } from './m2-loot-rig';

const ask = (text: string, said: { path: string; detail: string }[] = [], path = CORE) => unclearLines({ workDir: 'server-copy', read: async () => new TextEncoder().encode(text) } as unknown as Workspace, [path], said);
const copy = ' If its file does not lie in a folder in your map, copy it into one first. A copy from your server can be older than what you approved.', one = `Each line needs one folder, one file name and one type.${copy}`, two = `It can be read as two things. Each file stands straight inside its ce, with one folder, one name and one type; the words ce, file, folder, name and type are in small letters, and a & is written as &amp;.${copy}`, out = `It starts with a slash or a drive, or leads out of the folder of the map.${copy}`, odd = 'A name in it starts or ends with a space, or ends with a dot, and not every program reads that the same way.';

describe('what stops', () => {
  it.each<[string, string, string, string]>([
    ['no type', '<ce folder="x"><file name="a.xml"/></ce>', '<ce folder="x"><file name="a.xml"/>', one], ['no name', '<ce folder="x"><file type="types"/></ce>', '<ce folder="x"><file type="types"/>', one], ['no folder', '<ce><file name="a.xml" type="types"/></ce>', '<ce><file name="a.xml" type="types"/>', one],
    ['the folder twice', '<ce folder="x" folder="y"><file name="a.xml" type="types"/></ce>', 'folder="y"', two], ['the name twice', '<ce folder="x"><file name="a.xml" name="b.xml" type="types"/></ce>', 'name="b.xml"', two], ['the type twice', '<ce folder="x"><file name="a.xml" type="types" type="events"/></ce>', 'type="events"', two],
    ['a way out of the folder of the map', ce('../other', 'a.xml').join('\n'), '../other/a.xml', out], ['a way out in the name', ce('x', '../../a.xml').join('\n'), 'x/../../a.xml', out],
    ['a folder with a dot behind it', ce('mod_loot./Twin', 'a.xml').join('\n'), 'mod_loot./Twin/a.xml', odd], ['a folder with a space behind it', ce('my ce ', 'a.xml').join('\n'), 'my ce /a.xml', odd], ['a name with a dot behind it', ce('x', 'a.xml.').join('\n'), 'x/a.xml.', odd], ['a name with a space behind it', ce('x', 'a.xml ').join('\n'), 'x/a.xml ', odd],
    ['a bare & in the folder', core(...ce('Guns & Ammo', 'a.xml')).match(/<ce folder="Guns[^]*<\/ce>/)![0], 'Guns & Ammo', two], ['capitals', '<ce Folder="x"><file name="a.xml" type="types"/></ce>', 'Folder="x"', two],
    ['a slash in front', ce('/his', 'a.xml').join('\n'), '/his/a.xml', out], ['a drive in the folder', ce('C:\\loot', 'a.xml').join('\n'), 'C:\\loot/a.xml', out], ['a drive in the name', ce('x', 'C:\\loot\\a.xml').join('\n'), 'x/C:\\loot\\a.xml', out],
    ['a way out for another kind of file', '<ce folder="../x"><file name="e.xml" type="events"/></ce>', '../x/e.xml', out],
    ['a file that is not of loot', '<ce folder="x"><file name="events.xml"/></ce>', '<ce folder="x"><file name="events.xml"/>', one],
  ])('%s', async (_what, line, text, why) => { const found = await ask(core(line)); expect(found).toHaveLength(1); expect(found[0]!.path).toBe(CORE); expect(found[0]!.detail).toMatch(/^It has a line that Studio cannot make out: /); expect(found[0]!.detail).toContain(text); expect(found[0]!.detail).toContain(why); expect(found[0]!.detail).toMatch(/Put that line right by hand, so that it names the folder in your map where its file really lies\. Take it out only if you do not need its file\.$/); });
  it('every such line is named once, and one that has been named already is not named again', async () => {
    const xml = core('<ce folder="x"><file name="a.xml"/></ce>', '<ce folder="x"><file name="b.xml"/></ce>', '<ce folder="x"><file name="b.xml"/></ce>', ...ce('../y', 'c.xml')); const all = await ask(xml); expect(all).toHaveLength(3);
    expect(await ask(xml, [{ path: CORE, detail: 'It makes the game read ../y/c.xml, and so on.' }])).toEqual(all.slice(0, 2)); expect(await ask(xml, [{ path: `${M}x/cfgeconomycore.xml`, detail: '../y/c.xml' }])).toEqual(all);
  });
});

describe('what does not stop', () => {
  it.each<[string, string]>([
    ['no lines', core()], ['plain lines', core(...ce('mod_loot/X', 'a.xml', 'b.xml'), ...ce('custom', 'c.xml'))], ['a remark, also one with an unclear line in it', core('<!-- <ce folder="x"><file name="a.xml"/></ce> -->', ...ce('x', 'a.xml'))],
    ['other spacing, and marks of the other kind', core("<ce   folder = 'x' >\n\n<file\n type='types'\n name='a.xml'></file></ce>")], ['a letter written as a number', core(...ce('mod&#95;loot', 'a&#x5F;b.xml'))], ['a way round inside the map', core(...ce('x/../y', 'a.xml'), ...ce('./z', 'b.xml'))],
    ['the other kind of slash', core(...ce('x\\y', 'a.xml'))], ['spaces and dots inside a name', core(...ce('my mod v1.2', 'a b.c.xml'))], ['letters beyond a to z', core(...ce('Größe', 'ä.xml'))], ['other kinds of file', core('<ce folder="x"><file name="e.xml" type="events"/><file name="s.xml" type="spawnabletypes"/></ce>')],
    ['Windows line endings', core(...ce('x', 'a.xml')).replaceAll('\n', '\r\n')], ['a damaged file, of which another line on Export speaks', core('<ce folder="x"><file name="a.xml"/></ce>').replace('</classes>', '')],
  ])('%s', async (_what, xml) => { expect(await ask(xml)).toEqual([]); });
  it('mixed line endings do not hide such a line', async () => { expect(await ask(core('<ce folder="x"><file name="a.xml"/></ce>').replace('\n', '\r\n'))).toHaveLength(1); });
  it('an example that a mod brings', async () => { expect(await ask(core('<ce folder="x"><file name="a.xml"/></ce>'), [], 'server-copy/mods/Demo/cfgeconomycore.xml')).toEqual([]); });
});

runTogether();
describe.concurrent('through the service', () => {
  const studio = (files: Record<string, string>) => withFacts(files, { facts: false }); const state = async (s: Awaited<ReturnType<typeof studio>>) => { const r = await s.get('/api/export'); expect(r.status, JSON.stringify(r.body)).toBe(200); return r.body; };
  it('a line without a type, for a file that is there, with nothing else to copy but a stock change: Export stops; put right, it goes on', async () => {
    const at = `${M}/his/a_types.xml`; const s = await studio({ [CORE]: core('\t<ce folder="his"><file name="a_types.xml"/></ce>'), [at]: types(type('His')) }); expect((await state(s)).blocked).toBe(true);
    await s.save({ kind: 'types', file: `${M}/db/types.xml`, name: 'Log', nominal: 9 }); const now = await state(s); expect(now.checks.filter((c: any) => c.level === 'fix').map((c: any) => [c.id, c.items.map((i: any) => i.path)])).toEqual([['loot-lines', [CORE]]]); expect((await s.post('/api/export', { token: now.token })).status).toBe(409);
    s.write(CORE, core(...ce('his', 'a_types.xml'))); s.commit(); const then = await state(s); expect(then.blocked).toBe(false); expect((await s.post('/api/export', { token: then.token })).status).toBe(201);
  });
  it('a line that leads out of the map: done word for word, the file is copied into a folder of the map, the line names that, and both are on the list to copy', async () => {
    const away = 'server-copy/shared/a_types.xml', at = `${M}/custom/a_types.xml`; const s = await studio({ [CORE]: core(...ce('../../shared', 'a_types.xml')), [away]: types(type('His')) }); await s.save({ kind: 'types', file: `${M}/db/types.xml`, name: 'Log', nominal: 9 }); expect((await state(s)).blocked).toBe(true);
    s.write(at, s.text(away)); s.write(CORE, core(...ce('custom', 'a_types.xml'))); s.commit(); const now = await state(s); expect(now.blocked).toBe(false); expect(now.files.map((f: any) => `${f.path} ${f.change}`).sort()).toEqual([`${CORE} replace`, `${at} new`, `${M}/db/types.xml replace`].sort());
  });
  it('a folder in mod_loot with a dot behind it is for no mod, and is named once (L-N31)', async () => {
    const s = await studio({ [CORE]: core(...ce('mod_loot./Twin', 'types.xml')) }); const said = (await state(s)).checks.find((c: any) => c.id === 'loot-lines').items; expect(said.filter((i: any) => i.detail.includes('mod_loot./Twin/types.xml'))).toHaveLength(1)
  });
});
