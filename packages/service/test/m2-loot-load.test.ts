// The lines that make the game read the mods' loot files, through the real service: what the screen is told, what an approval writes, and what stops one. Made-up files (m2-loot-rig.ts).
import { describe, it, expect } from 'vitest';
import { rmSync } from 'node:fs';
import { CARS, CORE, ce, core, FILES, GEAR, load, M, ODD, OWN, studio, TWIN, type, types } from './m2-loot-rig';

const of = (loot: any, path: string) => loot.files.find((f: any) => f.path === path);

describe('GET /api/loot', () => {
  it("says of each loot file whether the game reads it, and where it goes on the server when it does not", async () => {
    const l = await (await studio()).loot(); expect(l.core).toEqual({ path: CORE, problem: null, odd: [] }); expect(l.lines).toEqual([]); expect(l.shared).toEqual([]);
    expect(of(l, OWN)).toMatchObject({ status: 'base', items: 3 }); expect(of(l, GEAR)).toMatchObject({ mod: 'Demo Gear', status: 'ready', items: 2, place: { folder: 'mod_loot/Demo_Gear', file: 'gear_types.xml' }, server: 'mpmissions\\demo.island\\mod_loot\\Demo_Gear\\gear_types.xml', shares: [{ name: 'Log', counts: GEAR, sure: true }] });
    expect(of(l, ODD)).toMatchObject({ status: 'look', strange: [{ name: 'tier1', items: 1 }] }); expect(of(l, CARS)).toMatchObject({ status: 'ready', shares: [] });
  });
  it('follows a hand-written line, and names one whose file is not there', async () => {
    const l = await (await studio({ [CORE]: core(...ce('gear_ce', 'gear_types.xml'), ...ce('old', 'gone_types.xml')) })).loot(); expect(l.lines.map((x: any) => [x.path, x.how])).toEqual([[GEAR, 'by name'], [null, 'missing']]); expect(of(l, GEAR).status).toBe('loaded'); expect(l.shared).toEqual([{ name: 'Log', paths: [OWN, GEAR], counts: GEAR, sure: true }]);
    expect(of(l, TWIN).shares).toEqual([{ name: 'dg_crowbar', paths: [GEAR, TWIN], counts: TWIN, sure: false }]);
  });
  it('says why no line can be added: no cfgeconomycore.xml, or one Studio cannot read', async () => {
    expect((await (await studio({ [CORE]: null })).loot()).core).toMatchObject({ path: null, problem: expect.stringContaining('has no cfgeconomycore.xml') }); expect((await (await studio({ [CORE]: '<economycore><classes>' })).loot()).core.problem).toContain('read-only');
  });
});

describe('loot-load', () => {
  it('adds the lines and not one byte more, says where the files go, and Restore takes the lines out again', async () => {
    const s = await studio(); const p = await s.ask(load(GEAR, CARS)); expect(p.summary).toBe('Loot files: the game reads 2 more');
    expect(p.preview.list).toMatchObject({ title: 'Loot files the game reads', change: '2 loot files with 3 items, not read until now', rows: [{ item: 'Demo Gear', note: 'gear_types.xml, 2 items', before: 'not read', after: 'read from mod_loot/Demo_Gear/gear_types.xml' }, { item: 'Demo Cars', note: 'types.xml, 1 item', before: 'not read', after: 'read from mod_loot/Demo_Cars/types.xml' }] });
    expect(p.preview.notes.join('\n')).toContain("Log is in the map's own loot file too. The game then goes by the mod's entry"); expect(p.preview.notes.join('\n')).toContain('each file has to lie in the mission folder, mpmissions\\demo.island, where the list says'); expect(p.preview.notes.join('\n')).toContain('Export cannot put the files in that folder yet'); expect(p.preview.warnings).toEqual([]);
    const batch = await s.approve(p); expect(s.text(CORE)).toBe(core(...ce('mod_loot/Demo_Gear', 'gear_types.xml'), ...ce('mod_loot/Demo_Cars', 'types.xml'))); expect(s.repo.git('diff', '--name-only', `studio/${batch}-before`, `studio/${batch}-after`, '--', 'server-copy').trim()).toBe(CORE);
    const l = await s.loot(); expect([of(l, GEAR).status, of(l, CARS).status]).toEqual(['loaded', 'loaded']); expect(l.lines.map((x: any) => x.how)).toEqual(['planned', 'planned']); expect((await s.refused(load(GEAR))).message).toContain('already');
    await s.restore(batch); expect(s.text(CORE)).toBe(FILES[CORE]); expect(of(await s.loot(), GEAR).status).toBe('ready');
  });
  it('one that lies in a folder of the mission folder is read from there', async () => {
    const at = `${M}/extra_ce/x_types.xml`; const s = await studio({ [at]: types(type('X_One')) }); const p = await s.ask(load(at)); expect(p.preview.notes).toEqual([]); await s.approve(p); expect(s.text(CORE)).toBe(core(...ce('extra_ce', 'x_types.xml'))); expect((await s.loot()).lines[0]).toMatchObject({ how: 'here', path: at });
  });
  it('a file with names the map does not define can be loaded, with a plain warning', async () => {
    const p = await (await studio()).ask(load(ODD)); expect(p.preview.warnings).toEqual([expect.stringContaining('This file names a category, a tier or a place that your map does not define. Odd (odd_types.xml): tier1 (1 item). Server owners do not agree')]);
  });
  it('an item in the files of two mods: no line for both, and it says which file counts now', async () => {
    const s = await studio(); expect(await s.refused(load(GEAR, TWIN))).toMatchObject({ code: 'same-item', message: expect.stringMatching(/dg_crowbar stands in Twin \(types\.xml\) and in Demo Gear \(gear_types\.xml\).*Tick only one of them/) });
    // one each: they cannot be saved together, and after the first the second says what the game reads now
    const a = await s.ask(load(GEAR)), b = await s.ask(load(TWIN)); expect((await s.get(`/api/proposals/${b.id}`)).body.conflictsWith).toEqual([a.id]); await s.post(`/api/proposals/${b.id}/reject`); await s.approve(a);
    expect(await s.refused(load(TWIN))).toMatchObject({ code: 'same-item', message: expect.stringContaining('The game reads Demo Gear (gear_types.xml) now, and that stays as it is.') });
  });
  it('two proposals for files that have nothing in common are saved together', async () => {
    const s = await studio(); await s.approve(await s.ask(load(CARS)), await s.ask(load(ODD))); expect((await s.loot()).lines.map((x: any) => x.path)).toEqual([CARS, ODD]); expect(s.text(CORE)).toBe(core(...ce('mod_loot/Demo_Cars', 'types.xml'), ...ce('mod_loot/Odd', 'odd_types.xml')));
    const more = 'server-copy/mods/Two/a_types.xml', and = 'server-copy/mods/Two/b_types.xml'; const t = await studio({ [more]: types(type('A')), [and]: types(type('B')) }); const a = await t.ask(load(more)), b = await t.ask(load(and)); expect((await t.get(`/api/proposals/${b.id}`)).body.conflictsWith).toEqual([a.id]); // one new folder for both
  });
  it('refuses a file that is missing, damaged, named twice, the map\'s own, or not a loot file', async () => {
    const s = await studio({ 'server-copy/mods/Broken/types.xml': '<types><type name="X">' }); expect((await s.refused(load('server-copy/mods/Broken/types.xml'))).code).toBe('read-only-file'); expect((await s.refused(load('server-copy/mods/Gone/types.xml'))).message).toContain('not found'); expect((await s.refused(load(GEAR, GEAR))).message).toContain('listed twice');
    expect((await s.refused(load(OWN))).message).toContain('already'); expect((await s.refused(load(CORE))).message).toContain('not a types file'); expect((await s.refused(load())).message).toContain('Tick at least one'); expect((await s.refused(load('server-copy/../x/types.xml'))).message).toContain('not a file inside');
    const none = await studio({ [CORE]: null }); expect((await none.refused(load(GEAR))).code).toBe('no-economy-core');
  });
  it('is out of date when cfgeconomycore.xml, or the loot file it is about, has changed in the meantime', async () => {
    const s = await studio(); const p = await s.ask(load(CARS)); const was = s.text(CARS); s.write(CARS, types(type('DC_Wheel'), type('DC_Door'))); s.commit(); expect(await s.status(p.id)).toBe('stale'); s.write(CARS, was); s.commit(); expect(await s.status(p.id)).toBe('pending');
    s.write(CARS, '<types><type'); s.commit(); expect(await s.status(p.id)).toBe('stale'); rmSync(s.full(CARS)); s.commit(); expect(await s.status(p.id)).toBe('stale'); s.write(CARS, was); s.commit();
    s.write(CORE, core('<!-- mine -->')); s.commit(); expect(await s.status(p.id)).toBe('stale'); const a = await s.post(`/api/proposals/${p.id}/approve`, { revision: p.revision }); expect(a.status).toBe(409); expect(s.text(CORE)).toBe(core('<!-- mine -->'));
  });
  it('a line stays when its file is taken away, and says that the file is missing', async () => {
    const s = await studio(); await s.save(load(CARS)); rmSync(s.full(CARS)); s.commit(); expect((await s.loot()).lines).toEqual([expect.objectContaining({ how: 'missing', path: null, folder: 'mod_loot/Demo_Cars' })]);
  });
});
