// The place of Studio's own loot file, a mod that would get the same one (Codex X-2 of 27 December 2026), words in front of a line (X-4) and a file that only has the name a line says (X-10). Made-up files, through the real service.
import { describe, it, expect } from 'vitest';
import { add, ce, CORE, core, drop, GEAR, like, load, MADE, studio, type, types } from './m2-loot-rig';

type S = Awaited<ReturnType<typeof studio>>;
const THIEF = 'server-copy/mods/Added by Studio/added_types.xml', FOLDER = 'mod_loot/Added_by_Studio', FILE = 'added_types.xml'; const mine = () => add(like(['TW_Crowbar_Red']));
const state = async (s: S) => (await s.get('/api/export')).body; const of = async (s: S, path: string) => (await s.loot()).files.find((f: any) => f.path === path);

describe("a mod that would get the place of Studio's own loot file (X-2)", () => {
  it('gets none, before and after Studio has made its file; the mod\'s file is never replaced on the server', async () => {
    const s = await studio({ [THIEF]: types(type('Test_Real')) }); const no = async () => { expect(await of(s, THIEF)).toMatchObject({ status: 'no place', why: expect.stringContaining('Studio keeps') }); expect((await s.refused(load(THIEF))).message).toContain('Studio keeps'); }; await no();
    await s.save(mine()); await no(); expect(await of(s, MADE)).toMatchObject({ status: 'loaded' }); expect((await s.loot()).lines).toEqual([expect.objectContaining({ how: 'here', path: MADE })]);
  });
  it("the same when the mod comes after Studio's own file: Export stops until the mod's folder has another name", async () => {
    const s = await studio(); await s.save(mine()); expect((await state(s)).blocked).toBe(false); s.write(THIEF, types(type('Test_Real'))); s.commit(); expect(await of(s, THIEF)).toMatchObject({ status: 'no place' });
    const now = await state(s); expect(now.blocked).toBe(true); expect(now.checks.find((c: any) => c.id === 'loot-lines').items).toEqual([expect.objectContaining({ path: CORE, detail: expect.stringContaining(THIEF), also: expect.arrayContaining([MADE]) })]);
  });
  it('a line that is there already and may be the mod\'s: no new entries and no Export until it is out', async () => {
    const s = await studio({ [THIEF]: types(type('Test_Real')), [CORE]: core(...ce(FOLDER, FILE)) }); expect((await s.loot()).lines[0]).toMatchObject({ how: 'unclear', could: [THIEF], canStop: true });
    expect((await s.refused(mine())).message).toContain(THIEF); await s.save({ kind: 'types', file: THIEF, name: 'Test_Real', nominal: 3 }); const now = await state(s); expect(now.blocked).toBe(true); expect(now.checks.find((c: any) => c.id === 'loot-lines').items[0].detail).toContain('Studio keeps');
    await s.save(drop([FOLDER, FILE])); expect(s.text(CORE)).toBe(core()); expect((await state(s)).blocked).toBe(false); await s.save(mine()); expect(s.text(MADE)).toContain('TW_Crowbar_Red');
  });
});

describe('a line is added without doubling the words before it (X-4)', () => {
  it('words in the folder stand there once, and Restore brings the file back byte for byte', async () => {
    const xml = core('<ce folder="mod_loot/Demo_Gear">keep <file name="old.xml" type="types"/></ce>'); const s = await studio({ [CORE]: xml }, { facts: false }); const batch = await s.save(load(GEAR)); expect(s.text(CORE).split('keep')).toHaveLength(2); expect((await s.loot()).lines.map((l: any) => l.file)).toEqual(['old.xml', 'gear_types.xml']); await s.restore(batch); expect(s.text(CORE)).toBe(xml);
  });
});

describe('a file that only has the name a line says (X-10)', () => {
  it('is a guess: it says so, Studio adds no second line, and Export copies nothing to that folder', async () => {
    const s = await studio({ [CORE]: core(...ce('Extra', 'gear_types.xml')) }, { facts: false }); expect(await of(s, GEAR)).toMatchObject({ guess: true, place: { folder: 'Extra', file: 'gear_types.xml' } }); await s.save({ kind: 'types', file: GEAR, name: 'DG_Crowbar', nominal: 7 }); expect((await state(s)).files.map((f: any) => f.name)).toEqual(['mods/Demo Gear/gear_types.xml']);
    const other = await s.refused(load('server-copy/mods/Twin/types.xml')); expect(other.message).toContain('The game may read Demo Gear (gear_types.xml) now'); s.write(CORE, core(...ce('mod_loot/Demo_Gear', 'gear_types.xml'))); s.commit(); expect(await of(s, GEAR)).toMatchObject({ guess: false });
  });
});
