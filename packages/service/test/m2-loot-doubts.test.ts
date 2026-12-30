// Export and the lines of cfgeconomycore.xml that are written in another way, that Studio cannot make out, or that say something else than "loot" (Codex X-1, X-3 and X-5 of 27 December 2026). Made-up files, through the real service.
import { describe, it, expect } from 'vitest';
import { rmSync } from 'node:fs';
import { ce, CORE, core, drop, GEAR, load, M, studio as withFacts, type, types, runTogether } from './m2-loot-rig';

type S = Awaited<ReturnType<typeof withFacts>>;
const studio = (files: Record<string, string> = {}) => withFacts(files, { facts: false });
const AT = 'mpmissions/demo.island', CORE_AT = `${AT}/cfgeconomycore.xml`, GEAR_AT = `${AT}/mod_loot/Demo_Gear_xdc002a93/gear_types.xml`, FOLDER = 'mod_loot/Demo_Gear_xdc002a93', FILE = 'gear_types.xml';
const state = async (s: S) => { const r = await s.get('/api/export'); expect(r.status, JSON.stringify(r.body)).toBe(200); return r.body; };
const list = async (s: S) => (await state(s)).files.map((f: any) => [f.name, f.change]);
const exported = async (s: S) => { const r = await s.post('/api/export', { token: (await state(s)).token }); expect(r.status, JSON.stringify(r.body)).toBe(201); const c = await s.post('/api/export/copied', { id: r.body.latest.id }); expect(c.status).toBe(200); };
const stops = async (s: S) => { const now = await state(s); expect(now.blocked).toBe(true); expect((await s.post('/api/export', { token: now.token })).status).toBe(409); return now.checks.find((c: any) => c.id === 'loot-lines')?.items as { path: string; detail: string; also?: string[] }[]; };
/** A server that has the file of Demo Gear in its place, and then another way to write its line, saved in Git by hand. */
const onServer = async (rewrite: (xml: string) => string) => { const s = await studio(); await s.save(load(GEAR)); await exported(s); s.write(CORE, rewrite(s.text(CORE))); s.commit(); return s; };
const stock = (nominal: number) => ({ kind: 'types', file: GEAR, name: 'DG_Crowbar', nominal });

runTogether();
describe.concurrent('a file the server has is never a file to delete while a line may still name it (X-1)', () => {
  it.each([['a figure', 'mod&#95;loot/Demo_Gear_xdc002a93'], ['a hexadecimal figure', 'mod&#x5F;loot/Demo_Gear_xdc002a93'], ['a way round', 'mod_loot/Demo_Gear_xdc002a93/../Demo_Gear_xdc002a93']])('the same folder written with %s is the same folder', async (_n, folder) => {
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
    ['in a file with names of its own for things', (x: string) => x.replace('<economycore>', '<!DOCTYPE economycore [<!ENTITY where "mod_loot/Demo_Gear_xdc002a93"><!ENTITY what "gear">]>\n<economycore>').replace(FOLDER, '&where;').replace(FILE, '&what;_types.xml')],
    ['in a damaged file, with a figure in its name', (x: string) => x.replace(FILE, 'gear&#95;types.xml').replace('</classes>', '')],
  ])('a line %s stops the Export, and the list does not say what to do with the file', async (_n, rewrite) => {
    const s = await onServer(rewrite); const found = await stops(s); expect(found.flatMap((i) => i.also ?? [])).toContain(`server-copy/${GEAR_AT}`); expect(found.every((i) => i.path === CORE)).toBe(true);
  });
  it.each([['a slash in front', `/${FOLDER}`], ['an & on its own', `${FOLDER}&`]])('also when cfgeconomycore.xml itself has nothing to copy: a file of his own was deleted, and the line for it has %s', async (_n, folder) => {
    const at = `${M}/${FOLDER}/${FILE}`; const s = await studio({ [CORE]: core(...ce(folder, FILE)), [at]: types(type('DG_Crowbar')) }); await s.save({ kind: 'types', file: `${M}/db/types.xml`, name: 'Log', nominal: 4 }); rmSync(s.full(at)); s.commit(); expect(await list(s)).toEqual([[`${AT}/db/types.xml`, 'replace'], [GEAR_AT, 'delete']]);
    const said = await stops(s); expect(said.map((i) => i.also)).toEqual([[`server-copy/${GEAR_AT}`]]); expect(said[0]!.detail).toMatch(/(It can be read as two things|It starts with a slash).* It may name a file on the list to delete\. Leave that line and your files as they are: .* Ask Claude, or someone who can help with your saved files\.$/);
  });
  // the name is written so that nobody can tell what it is, and it may hold the whole way to the file (F-446)
  const LOST: [string, string][] = [['the mission folder itself', `<ce folder="."><file Name="${FOLDER}/${FILE}" type="types"/></ce>`], ['an & on its own', `<ce folder="./"><file name="${FOLDER}/${FILE}&" type="types"/></ce>`], ['another folder', `<ce folder="mod_loot/Other"><file Name="../Demo_Gear_xdc002a93/${FILE}" type="types"/></ce>`], ['a way round', `<ce folder="db/.."><file Name="${FOLDER}/${FILE}" type="types"/></ce>`]];
  it.each(LOST)('also when the name itself leads there: %s', async (_n, xml) => {
    const at = `${M}/${FOLDER}/${FILE}`; const s = await studio({ [CORE]: core(xml), [at]: types(type('DG_Crowbar')) }); await s.save({ kind: 'types', file: `${M}/db/types.xml`, name: 'Log', nominal: 4 }); rmSync(s.full(at)); s.commit(); expect((await stops(s)).map((i) => i.also)).toEqual([[`server-copy/${GEAR_AT}`]]);
  });
  it('the same outside mod_loot, with cfgeconomycore.xml itself on the list', async () => {
    const at = `${M}/his_ce/his_types.xml`; const s = await studio({ [CORE]: core(...ce('his_ce', 'his_types.xml')), [at]: types(type('H_Hat')) }); await s.save({ kind: 'types', file: `${M}/db/types.xml`, name: 'Log', nominal: 4 }); rmSync(s.full(at)); s.write(CORE, core('<ce folder="."><file Name="his_ce/his_types.xml" type="types"/></ce>')); s.commit(); expect((await stops(s)).flatMap((i) => i.also ?? [])).toEqual([at]);
  });
  it('a damaged file names a file of his own with letters beyond a to z', async () => {
    const at = `${M}/his_ce/Größe_types.xml`; const s = await studio({ [CORE]: core(...ce('his_ce', 'Größe_types.xml')), [at]: types(type('H_Hat')) }); await s.save({ kind: 'types', file: `${M}/db/types.xml`, name: 'Log', nominal: 4 }); rmSync(s.full(at)); s.write(CORE, s.text(CORE).replace('</classes>', '')); s.commit(); expect((await stops(s))[0]!.also).toEqual([at]);
  });
  it('a line for another file does not stop it; one that cannot be made out does, also for another file, and it is named; taken out, all is well (D-053)', async () => {
    const odd = '<ce folder="x"><file name="old.xml"/>'; const his = ce('his_ce', 'his_types.xml').join('\n'); const s = await onServer((x) => x.replace(/\t<ce [^]*<\/ce>\n/, `${his}\n\t${odd}</ce>\n`)); expect(await stops(s)).toEqual([{ path: CORE, detail: `It has a line that Studio cannot make out: ${odd}. Each line needs one folder, one file name and one type. Leave that line and your files as they are: do not copy or delete anything for it, and do not go back in History. Ask Claude, or someone who can help with your saved files.` }]); expect(await list(s)).toEqual([[CORE_AT, 'replace'], [GEAR_AT, 'delete']]);
    s.write(CORE, s.text(CORE).replace(`\t${odd}</ce>\n`, '')); s.commit(); expect((await state(s)).blocked).toBe(false); expect(await list(s)).toEqual([[CORE_AT, 'replace'], [GEAR_AT, 'delete']]);
  });
  it("a new line in Studio's folder that cannot be made out does not reach the server either", async () => { const s = await studio(); await s.save(stock(7)); s.write(CORE, core(`\t<ce folder="${FOLDER}"><file name="${FILE}"/></ce>`)); s.commit(); expect((await stops(s))[0]!.detail).toContain('cannot make out'); });
});

describe.concurrent('a line that names the place of a loot file as something else (X-5)', () => {
  it.each([[`<file name="${FILE}" type="events"/>`], [`<file name="${FILE}" type="types"/><file name="${FILE}" type="events"/>`]])('nothing goes to that place, and Export says why: %s', async (files) => {
    const s = await studio({ [CORE]: core(`\t<ce folder="${FOLDER}">${files}</ce>`) }); expect((await state(s)).blocked).toBe(true); /* also when nothing goes there yet (the owner's yes, 28 December) */ await s.save(stock(7)); expect(await list(s)).toEqual([['mods/Demo Gear/gear_types.xml', 'replace']]);
    const [stop, ...more] = await stops(s); expect(more).toEqual([]); expect(stop!.detail).toContain('"events"'); expect(stop!.detail).toContain(GEAR); expect(stop!.also).toContain(GEAR);
    s.write(CORE, core(...ce(FOLDER, FILE))); s.commit(); expect((await stops(s))[0]!.detail).toContain('Studio has no note that you approved a file for that line'); await s.save(drop([FOLDER, FILE])); await s.save(load(GEAR)); expect((await state(s)).blocked).toBe(false); expect(await list(s)).toEqual([[CORE_AT, 'replace'], [GEAR_AT, 'new']]);
  });
  it('also when the server had the loot file there', async () => {
    const s = await onServer((x) => x.replace('type="types"', 'type="events"')); await s.save(stock(9)); const found = await stops(s); expect(found[0]!.detail).toContain('"events"'); expect(found[0]!.also).toEqual(expect.arrayContaining([GEAR, `server-copy/${GEAR_AT}`]));
  });
  it('the Loot files screen knows it too, and takes no such line out', async () => {
    const s = await studio({ [CORE]: core(`\t<ce folder="${FOLDER}"><file name="${FILE}" type="events"/></ce>`) }); const l = await s.loot(); expect(l.files.find((f: any) => f.path === GEAR)).toMatchObject({ status: 'no place', why: expect.stringContaining('"events"') }); expect(l.lines[0]).toMatchObject({ how: 'other kind', canStop: false });
    expect((await s.refused(load(GEAR))).message).toContain('"events"'); expect((await s.refused(drop([FOLDER, FILE]))).message).toContain('"events"');
  });
});

describe.concurrent('taking a line out, through the service (X-3)', () => {
  it.each(['\n', '\r\n'])('a remark inside the line stops it before he is asked to approve, and not a byte changes (%j)', async (eol) => {
    const xml = core(`<ce folder="${FOLDER}" flag="keep"><file name="${FILE}" type="types"><!--keep--></file></ce>`).replaceAll('\n', eol); const s = await studio({ [CORE]: xml }); expect((await s.refused(drop([FOLDER, FILE]))).message).toContain('by hand'); expect(s.text(CORE)).toBe(xml);
  });
  it.each(['\n', '\r\n'])('a further setting of the folder stays, and Restore brings the line back byte for byte (%j)', async (eol) => {
    const xml = core(`\t<ce folder="${FOLDER}" flag="keep">`, `\t\t<file name="${FILE}" type="types" />`, '\t</ce>').replaceAll('\n', eol); const s = await studio({ [CORE]: xml }); const batch = await s.save(drop([FOLDER, FILE])); expect(s.text(CORE)).toBe(core(`\t<ce folder="${FOLDER}" flag="keep">`, '\t</ce>').replaceAll('\n', eol)); await s.restore(batch); expect(s.text(CORE)).toBe(xml);
  });
});

describe.concurrent('a proposal never says for certain what a line leaves open (F-447)', () => {
  it.each([
    ['an & in the folder', `<ce folder="${FOLDER}&"><file name="${FILE}" type="types"/></ce>`], ['other capitals in the tag', `<CE folder="${FOLDER}"><file name="${FILE}" type="types"/></CE>`], ['other capitals in the setting', `<ce Folder="${FOLDER}"><file name="${FILE}" type="types"/></ce>`],
    ['a slash in front', `<ce folder="/${FOLDER}"><file name="${FILE}" type="types"/></ce>`], ['the whole way in the name', `<ce folder="."><file Name="${FOLDER}/${FILE}" type="types"/></ce>`],
  ])('"not read until now" is not said beside a line that may name the file: %s', async (_n, xml) => {
    const s = await studio({ [CORE]: core(xml) }); const { list, warnings } = (await s.ask(load(GEAR))).preview; expect(list.change).toBe('1 loot file with 2 items'); expect(list.rows[0].before).toBe('not known'); expect(warnings.join(' ')).toMatch(/has a line that may name .*gear_types\.xml.* already/);
  });
  it('a line that surely names another file changes nothing about it', async () => {
    const s = await studio({ [CORE]: core('<ce folder="his_ce"><file name="old.xml"/></ce>') }); const { list, warnings } = (await s.ask(load(GEAR))).preview; expect(list.change).toContain('not read until now'); expect(list.rows[0].before).toBe('not read'); expect(warnings.join(' ')).not.toContain('may name');
  });
  it('and "not read" is not said after taking out one of two lines for the same file', async () => {
    const twice = (more: string) => core(`\t<ce folder="${FOLDER}">`, `\t\t<file name="${FILE}" type="types" />${more}`, '\t</ce>'); const row = async (xml: string) => { const p = await (await studio({ [CORE]: xml })).ask(drop([FOLDER, FILE])); const { list, warnings } = p.preview; return [list.rows[0].after, warnings.some((w: string) => w.includes('keeps a line that may name')), /no longer reads|stops reading|fewer loot|loot file fewer/.test(JSON.stringify(p))]; };
    expect(await row(twice(`<file name="${FILE}" type="types" Type="types"/>`))).toEqual(['not known', true, false]); expect(await row(twice(''))).toEqual(['not read', false, true]);
  });
  it('of two lines taken out, only the one that is left open is said to be open, and the words above the list follow it', async () => {
    const clear = `<file name="${FILE}" type="types" />`; const unclear = `<file name="${FILE}" type="types" Type="types"/>`; const xml = (gear: string) => core(`\t<ce folder="${FOLDER}">`, `\t\t${gear}`, '\t</ce>', ...ce('mod_loot/Demo_Cars_x61bd6bd7', 'types.xml')); const both = drop([FOLDER, FILE], ['mod_loot/Demo_Cars_x61bd6bd7', 'types.xml']);
    const { list, notes } = (await (await studio({ [CORE]: xml(clear + unclear) })).ask(both)).preview; expect(list.rows.map((r: any) => r.after)).toEqual(['not known', 'not read']); expect(list.title).toBe('Lines for loot files taken out'); expect(list.change).toBe('2 lines fewer'); expect(notes).toHaveLength(1);
    expect((await (await studio({ [CORE]: xml(clear) })).ask(both)).preview.list.title).toBe('Loot files the game no longer reads'); expect((await (await studio({ [CORE]: xml(clear + unclear) })).ask(drop([FOLDER, FILE]))).preview.notes).toEqual([]);
  });
});
