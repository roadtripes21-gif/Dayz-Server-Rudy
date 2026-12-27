// Export and the lines of cfgeconomycore.xml that are written in another way, that Studio cannot make out, or that say something else than "loot" (Codex X-1, X-3 and X-5 of 27 December 2026). Made-up files, through the real service.
import { describe, it, expect } from 'vitest';
import { rmSync } from 'node:fs';
import { ce, CORE, core, drop, GEAR, load, M, studio as withFacts, type, types } from './m2-loot-rig';

type S = Awaited<ReturnType<typeof withFacts>>;
const studio = (files: Record<string, string> = {}) => withFacts(files, { facts: false });
const AT = 'mpmissions/demo.island', CORE_AT = `${AT}/cfgeconomycore.xml`, GEAR_AT = `${AT}/mod_loot/Demo_Gear/gear_types.xml`, FOLDER = 'mod_loot/Demo_Gear', FILE = 'gear_types.xml';
const state = async (s: S) => { const r = await s.get('/api/export'); expect(r.status, JSON.stringify(r.body)).toBe(200); return r.body; };
const list = async (s: S) => (await state(s)).files.map((f: any) => [f.name, f.change]);
const exported = async (s: S) => { const r = await s.post('/api/export', { token: (await state(s)).token }); expect(r.status, JSON.stringify(r.body)).toBe(201); const c = await s.post('/api/export/copied', { id: r.body.latest.id }); expect(c.status).toBe(200); };
const stops = async (s: S) => { const now = await state(s); expect(now.blocked).toBe(true); expect((await s.post('/api/export', { token: now.token })).status).toBe(409); return now.checks.find((c: any) => c.id === 'loot-lines')?.items as { path: string; detail: string; also?: string[] }[]; };
/** A server that has the file of Demo Gear in its place, and then another way to write its line, saved in Git by hand. */
const onServer = async (rewrite: (xml: string) => string) => { const s = await studio(); await s.save(load(GEAR)); await exported(s); s.write(CORE, rewrite(s.text(CORE))); s.commit(); return s; };
const stock = (nominal: number) => ({ kind: 'types', file: GEAR, name: 'DG_Crowbar', nominal });

describe('a file the server has is never a file to delete while a line may still name it (X-1)', () => {
  it.each([['a figure', 'mod&#95;loot/Demo_Gear'], ['a hexadecimal figure', 'mod&#x5F;loot/Demo_Gear'], ['a way round', 'mod_loot/Demo_Gear/../Demo_Gear']])('the same folder written with %s is the same folder', async (_n, folder) => {
    const s = await onServer((x) => x.replace(FOLDER, folder)); expect(await list(s)).toEqual([[CORE_AT, 'replace']]); expect((await state(s)).blocked).toBe(false); await exported(s); expect(await list(s)).toEqual([]);
    await s.save(stock(7)); expect(await list(s)).toEqual([[GEAR_AT, 'replace']]); await s.save(drop([FOLDER, FILE])); expect(s.text(CORE)).toBe(core());
  });
  it.each([
    ['without a type', (x: string) => x.replace(`name="${FILE}" type="types"`, `name="${FILE}"`)],
    ['with an & on its own', (x: string) => x.replace(FOLDER, `${FOLDER}&`)],
    ['with its folder twice', (x: string) => x.replace(`folder="${FOLDER}"`, `folder="x" folder="${FOLDER}"`)],
    ['with other capitals in the tags', (x: string) => x.replace('<file ', '<FILE ')],
    ['with a slash in front', (x: string) => x.replace(FOLDER, `/${FOLDER}`)],
    ['with a dot behind the folder', (x: string) => x.replace(FOLDER, `${FOLDER}.`)],
    ['as events', (x: string) => x.replace('type="types"', 'type="events"')],
    ['in a file with names of its own for things', (x: string) => x.replace('<economycore>', '<!DOCTYPE economycore [<!ENTITY where "mod_loot/Demo_Gear"><!ENTITY what "gear">]>\n<economycore>').replace(FOLDER, '&where;').replace(FILE, '&what;_types.xml')],
    ['in a damaged file, with a figure in its name', (x: string) => x.replace(FILE, 'gear&#95;types.xml').replace('</classes>', '')],
  ])('a line %s stops the Export, and the list does not say what to do with the file', async (_n, rewrite) => {
    const s = await onServer(rewrite); const found = await stops(s); expect(found.flatMap((i) => i.also ?? [])).toContain(`server-copy/${GEAR_AT}`); expect(found.every((i) => i.path === CORE)).toBe(true);
  });
  it.each([['a slash in front', `/${FOLDER}`], ['an & on its own', `${FOLDER}&`]])('also when cfgeconomycore.xml itself has nothing to copy: a file of his own was deleted, and the line for it has %s', async (_n, folder) => {
    const at = `${M}/${FOLDER}/${FILE}`; const s = await studio({ [CORE]: core(...ce(folder, FILE)), [at]: types(type('DG_Crowbar')) }); await s.save({ kind: 'types', file: `${M}/db/types.xml`, name: 'Log', nominal: 4 }); rmSync(s.full(at)); s.commit(); expect(await list(s)).toEqual([[`${AT}/db/types.xml`, 'replace'], [GEAR_AT, 'delete']]);
    expect((await stops(s)).map((i) => i.also)).toEqual([[`server-copy/${GEAR_AT}`]]);
  });
  it('a damaged file names a file of his own with letters beyond a to z', async () => {
    const at = `${M}/his_ce/Größe_types.xml`; const s = await studio({ [CORE]: core(...ce('his_ce', 'Größe_types.xml')), [at]: types(type('H_Hat')) }); await s.save({ kind: 'types', file: `${M}/db/types.xml`, name: 'Log', nominal: 4 }); rmSync(s.full(at)); s.write(CORE, s.text(CORE).replace('</classes>', '')); s.commit(); expect((await stops(s))[0]!.also).toEqual([at]);
  });
  it('a line for another file, or one that cannot be made out for another file, does not stop it', async () => {
    const s = await onServer((x) => x.replace(/\t<ce [^]*<\/ce>\n/, `${ce('his_ce', 'his_types.xml').join('\n')}\n\t<ce folder="x"><file name="old.xml"/></ce>\n`)); expect((await state(s)).blocked).toBe(false); expect(await list(s)).toEqual([[CORE_AT, 'replace'], [GEAR_AT, 'delete']]);
  });
  it("a new line in Studio's folder that cannot be made out does not reach the server either", async () => { const s = await studio(); await s.save(stock(7)); s.write(CORE, core(`\t<ce folder="${FOLDER}"><file name="${FILE}"/></ce>`)); s.commit(); expect((await stops(s))[0]!.detail).toContain('cannot make out'); });
});

describe('a line that names the place of a loot file as something else (X-5)', () => {
  it.each([[`<file name="${FILE}" type="events"/>`], [`<file name="${FILE}" type="types"/><file name="${FILE}" type="events"/>`]])('nothing goes to that place, and Export says why: %s', async (files) => {
    const s = await studio({ [CORE]: core(`\t<ce folder="${FOLDER}">${files}</ce>`) }); expect((await state(s)).blocked).toBe(false); await s.save(stock(7)); expect(await list(s)).toEqual([['mods/Demo Gear/gear_types.xml', 'replace']]);
    const [stop, ...more] = await stops(s); expect(more).toEqual([]); expect(stop!.detail).toContain('"events"'); expect(stop!.detail).toContain(GEAR); expect(stop!.also).toContain(GEAR);
    s.write(CORE, core(...ce(FOLDER, FILE))); s.commit(); expect((await state(s)).blocked).toBe(false); expect(await list(s)).toEqual([[CORE_AT, 'replace'], [GEAR_AT, 'new']]);
  });
  it('also when the server had the loot file there', async () => {
    const s = await onServer((x) => x.replace('type="types"', 'type="events"')); await s.save(stock(9)); const found = await stops(s); expect(found[0]!.detail).toContain('"events"'); expect(found[0]!.also).toEqual(expect.arrayContaining([GEAR, `server-copy/${GEAR_AT}`]));
  });
  it('the Loot files screen knows it too, and takes no such line out', async () => {
    const s = await studio({ [CORE]: core(`\t<ce folder="${FOLDER}"><file name="${FILE}" type="events"/></ce>`) }); const l = await s.loot(); expect(l.files.find((f: any) => f.path === GEAR)).toMatchObject({ status: 'no place', why: expect.stringContaining('"events"') }); expect(l.lines[0]).toMatchObject({ how: 'other kind', canStop: false });
    expect((await s.refused(load(GEAR))).message).toContain('"events"'); expect((await s.refused(drop([FOLDER, FILE]))).message).toContain('"events"');
  });
});

describe('taking a line out, through the service (X-3)', () => {
  it.each(['\n', '\r\n'])('a remark inside the line stops it before he is asked to approve, and not a byte changes (%j)', async (eol) => {
    const xml = core(`<ce folder="${FOLDER}" flag="keep"><file name="${FILE}" type="types"><!--keep--></file></ce>`).replaceAll('\n', eol); const s = await studio({ [CORE]: xml }); expect((await s.refused(drop([FOLDER, FILE]))).message).toContain('by hand'); expect(s.text(CORE)).toBe(xml);
  });
  it.each(['\n', '\r\n'])('a further setting of the folder stays, and Restore brings the line back byte for byte (%j)', async (eol) => {
    const xml = core(`\t<ce folder="${FOLDER}" flag="keep">`, `\t\t<file name="${FILE}" type="types" />`, '\t</ce>').replaceAll('\n', eol); const s = await studio({ [CORE]: xml }); const batch = await s.save(drop([FOLDER, FILE])); expect(s.text(CORE)).toBe(core(`\t<ce folder="${FOLDER}" flag="keep">`, '\t</ce>').replaceAll('\n', eol)); await s.restore(batch); expect(s.text(CORE)).toBe(xml);
  });
});
