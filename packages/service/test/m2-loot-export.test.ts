// Export puts the mods' loot files in the place on the server that their lines name (docs/records/milestone-2/loot-files.md, the Export part). Made-up files, through the real service.
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { checkWorkingCopy } from '../src/api/checks';
import { placedLoot } from '../src/loot/placed';
import { add, CARS, ce, CORE, core, drop, FILES, GEAR, like, load, M, MADE, studio as withFacts, TWIN, type, types, runTogether } from './m2-loot-rig';
import { gives } from './gives';

type S = Awaited<ReturnType<typeof withFacts>>;
const studio = (files: Record<string, string> = {}) => withFacts(files, { facts: false }); // only a new entry needs to know the items
const AT = 'mpmissions/demo.island'; const CORE_AT = `${AT}/cfgeconomycore.xml`, GEAR_AT = `${AT}/mod_loot/Demo_Gear_xdc002a93/gear_types.xml`, CARS_AT = `${AT}/mod_loot/Demo_Cars_x61bd6bd7/types.xml`;
const state = async (s: S, q = '') => { const r = await s.get(`/api/export${q}`); expect(r.status, JSON.stringify(r.body)).toBe(200); return r.body; };
const list = async (s: S, q = '') => (await state(s, q)).files.map((f: any) => [f.name, f.change]);
const filesIn = (dir: string, at = dir): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesIn(join(dir, e.name), at) : [relative(at, join(dir, e.name)).split('\\').join('/')])).sort();
const make = async (s: S, q = '') => { const now = await state(s, q); const r = await s.post('/api/export', { token: now.token, deletes: gives(now), ...(q ? { all: true } : {}), ...(now.latest ? { notCopied: now.latest.id } : {}) }); expect(r.status, JSON.stringify(r.body)).toBe(201); const dir = s.full(`studio/export/${r.body.latest.id}`); expect(r.body.latest).toMatchObject({ state: 'complete', current: true }); return { id: r.body.latest.id as string, dir, files: filesIn(dir), read: (p: string) => readFileSync(join(dir, p), 'utf8') }; };
const copied = async (s: S, id: string) => { const r = await s.post('/api/export/copied', { id }); expect(r.status, JSON.stringify(r.body)).toBe(200); return r.body; };
const exported = async (s: S) => { const f = await make(s); await copied(s, f.id); return f; };
const stock = (file: string, name: string, nominal: number) => ({ kind: 'types', file, name, nominal });
/** A file that got another place, by hand: written there and deleted here, because Windows can refuse to rename a folder while a program looks into it. */
const take = (s: S, path: string) => { const text = s.text(path), gone = { recursive: true, maxRetries: 10, retryDelay: 100 }; rmSync(s.full(path), gone); if (!readdirSync(join(s.full(path), '..')).length) rmSync(join(s.full(path), '..'), gone); return text; };
const move = (s: S, from: string, to: string) => { const text = take(s, from); s.write(to, text); };
/** The same file under other capitals, in Git too: Git on Windows only learns the new ones when it has seen the file go. */
const respell = (s: S, from: string, to: string) => { const text = take(s, from); s.commit(); s.write(to, text); s.commit(); };
/** What is said of a file that lies at the place of a mod's in the working copy. */
const inTheWay = (mod: string) => `This is the place of ${mod}, and Export puts that file there by itself. Delete this one from your working copy. If you changed something in it, make that change in the mod's file first.`;
const fixes = async (s: S) => { const now = await state(s); expect(now.blocked).toBe(true); expect((await s.post('/api/export', { token: now.token })).status).toBe(409); return now.checks.filter((c: any) => c.level === 'fix'); };

runTogether();
describe.concurrent("a mod's loot file goes to the place its line names", () => {
  it('a new line sends the file with it, once, byte for byte; the working copy stays as it is', async () => {
    const s = await studio(); const batch = await s.save(load(GEAR)); const now = await state(s); expect(now.blocked).toBe(false); expect(now.checks.some((c: any) => c.id === 'loot-lines')).toBe(false);
    expect(now.files.map((f: any) => [f.name, f.change, f.batches])).toEqual([[CORE_AT, 'replace', [batch]], [GEAR_AT, 'new', [batch]]]); expect(now.files[1]).toMatchObject({ path: `server-copy/${GEAR_AT}`, source: GEAR, items: null }); expect(now.files[0].source).toBeUndefined();
    const f = await make(s); expect(f.files).toEqual([CORE_AT, GEAR_AT]); expect(f.read(GEAR_AT)).toBe(FILES[GEAR]); expect(f.read(CORE_AT)).toBe(s.text(CORE)); expect(existsSync(s.full(`server-copy/${GEAR_AT}`))).toBe(false); expect(s.repo.git('status', '--porcelain', '--', 'server-copy').trim()).toBe('');
    expect((await copied(s, f.id)).files).toEqual([]);
  });
  it('a stock change of a file the game reads goes to that place alone, and names its items and changes', async () => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); const batch = await s.save(stock(GEAR, 'DG_Crowbar', 7)); const now = await state(s);
    expect(now.files).toEqual([{ path: `server-copy/${GEAR_AT}`, source: GEAR, name: GEAR_AT, change: 'replace', oid: expect.any(String), batches: [batch], undone: [], items: 1 }]); const f = await exported(s); expect(f.files).toEqual([GEAR_AT]); expect(f.read(GEAR_AT)).toBe(s.text(GEAR)); expect(f.read(GEAR_AT)).toContain('<nominal>7</nominal>'); expect(await list(s)).toEqual([]);
  });
  it('a line and a stock change in one folder; the file of a mod without a line stays listed where it lies', async () => {
    const s = await studio(); await s.save(stock(GEAR, 'DG_Crowbar', 7)); await s.save(stock(CARS, 'DC_Wheel', 4)); expect(await list(s)).toEqual([['mods/Demo Cars/types.xml', 'replace'], ['mods/Demo Gear/gear_types.xml', 'replace']]);
    await s.save(load(GEAR)); expect(await list(s)).toEqual([['mods/Demo Cars/types.xml', 'replace'], [CORE_AT, 'replace'], [GEAR_AT, 'new']]); expect((await state(s)).files[2]).toMatchObject({ batches: ['B-0001', 'B-0003'], items: null }); const f = await make(s); expect(f.files).toEqual(['mods/Demo Cars/types.xml', CORE_AT, GEAR_AT]); expect(f.read(GEAR_AT)).toBe(s.text(GEAR));
  });
  it('a line taken out: its place is a file to delete, and the file of the mod is listed again when the server does not have it as it is', async () => {
    const s = await studio(); await s.save(load(GEAR, CARS)); await exported(s); await s.save(stock(GEAR, 'DG_Crowbar', 7)); await exported(s); const batch = await s.save(drop(['mod_loot/Demo_Gear_xdc002a93', 'gear_types.xml'], ['mod_loot/Demo_Cars_x61bd6bd7', 'types.xml']));
    const now = await state(s); expect(now.blocked).toBe(false); expect(now.files.map((f: any) => [f.name, f.change])).toEqual([['mods/Demo Gear/gear_types.xml', 'replace'], [CORE_AT, 'replace'], [CARS_AT, 'delete'], [GEAR_AT, 'delete']]); expect(now.files[3]).toMatchObject({ oid: null, batches: [batch] });
    const f = await exported(s); expect(f.files).toEqual(['mods/Demo Gear/gear_types.xml', CORE_AT]); expect(await list(s)).toEqual([]);
  });
  it('a restore between two exports takes the place back, and the same again puts it there', async () => {
    const s = await studio(); const batch = await s.save(load(GEAR)); await exported(s); await s.restore(batch); expect(await list(s)).toEqual([[CORE_AT, 'replace'], [GEAR_AT, 'delete']]); expect((await state(s)).files[1]).toMatchObject({ batches: [], undone: [batch] }); await exported(s); expect(await list(s)).toEqual([]);
    await s.save(load(GEAR)); expect(await list(s)).toEqual([[CORE_AT, 'replace'], [GEAR_AT, 'new']]);
  });
  it('a folder that was not copied, or only in part: the file stays on the list until he says so', async () => {
    const s = await studio(); await s.save(load(GEAR)); await make(s); const waits = (await state(s)).files; expect(waits.map((f: any) => [f.name, f.change, f.batches, f.items])).toEqual([[CORE_AT, 'replace', ['B-0001'], 1], [GEAR_AT, 'replace', ['B-0001'], null]]); await s.save(stock(GEAR, 'DG_Crowbar', 7)); const second = await make(s); expect(second.files).toEqual([CORE_AT, GEAR_AT]); expect(second.read(GEAR_AT)).toContain('<nominal>7</nominal>');
    const back = await s.save(drop(['mod_loot/Demo_Gear_xdc002a93', 'gear_types.xml'])); expect((await list(s)).slice(-1)).toEqual([[GEAR_AT, 'delete']]); await s.restore(back); await copied(s, second.id); expect(await list(s)).toEqual([]);
  });
  it('a mod that got another name: Export stops until the old line is out, then the old place goes and the new one comes', async () => {
    const s = await studio(); await s.save(load(CARS)); await exported(s); const NEW = 'server-copy/mods/New Cars/types.xml'; move(s, CARS, NEW); s.commit(); const NEW_AT = `${AT}/mod_loot/New_Cars_xd1d75288/types.xml`;
    const [stop, ...more] = await fixes(s); expect(more).toEqual([]); expect(stop).toEqual({ id: 'loot-lines', level: 'fix', items: [{ path: CORE, detail: 'It makes the game read mod_loot/Demo_Cars_x61bd6bd7/types.xml, and that file is gone from your working copy.', also: [`server-copy/${CARS_AT}`] }] });
    await s.save(drop(['mod_loot/Demo_Cars_x61bd6bd7', 'types.xml'])); await s.save(load(NEW)); expect((await list(s)).filter(([p]: string[]) => p!.startsWith(AT))).toEqual([[CORE_AT, 'replace'], [CARS_AT, 'delete'], [NEW_AT, 'new']]); expect((await exported(s)).files).toContain(NEW_AT);
  });
  it('everything since the start holds each file in its place, and nothing twice', async () => {
    const s = await studio(); await s.save(load(GEAR)); await s.save(stock(GEAR, 'DG_Crowbar', 7)); await exported(s); expect(await list(s)).toEqual([]); expect(await list(s, '?from=start')).toEqual([[CORE_AT, 'replace'], [GEAR_AT, 'replace']]); expect((await make(s, '?from=start')).files).toEqual([CORE_AT, GEAR_AT]);
  });
  it('a line taken out and put back, with a change by hand in between: the whole file came, and no number is said', async () => {
    const s = await studio(); await s.save(load(CARS)); await exported(s); await s.save(drop(['mod_loot/Demo_Cars_x61bd6bd7', 'types.xml'])); s.write(CARS, s.text(CARS).replace('</types>', `${type('DC_New')}</types>`)); s.commit(); await s.save(load(CARS)); expect((await state(s)).files.find((f: any) => f.name === CARS_AT)).toMatchObject({ change: 'replace', batches: ['B-0002', 'B-0003'], items: null });
  });
  it('a mod folder that comes back with other capitals is the same file at the same place: nothing to delete there and nothing to copy', async () => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); const small = GEAR.replace('Demo Gear', 'demo gear'); respell(s, GEAR, small);
    const now = await state(s); expect(now.blocked).toBe(false); expect(now.files.map((f: any) => [f.name, f.change]).filter(([p]: string[]) => p!.startsWith(AT))).toEqual([]);
    await s.save(stock(small, 'DG_Crowbar', 7)); expect((await list(s)).filter(([p]: string[]) => p!.startsWith(AT))).toEqual([[GEAR_AT, 'replace']]); expect((await exported(s)).read(GEAR_AT)).toBe(s.text(small));
  });
  it('a mod folder that got other capitals in one go: Git on Windows keeps the old ones, and Export still sees the same file', async () => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); const small = GEAR.replace('Demo Gear', 'demo gear'); const commit = () => { s.repo.git('add', '-A'); s.repo.git('commit', '-q', '--allow-empty', '-m', 'by hand'); }; const there = async () => { const now = await state(s); expect(now.checks.filter((c: any) => c.level === 'fix')).toEqual([]); return now.files.filter((f: any) => f.name.startsWith(AT)).map((f: any) => [f.name, f.change]); };
    move(s, GEAR, small); commit(); expect(await there()).toEqual([]); s.write(small, s.text(small).replace('<nominal>', '<nominal>1')); commit(); expect(await there()).toEqual([[GEAR_AT, 'replace']]); expect((await exported(s)).read(GEAR_AT)).toBe(s.text(small));
  });
  it('a place the server does not have any more gets the capitals of the new line', async () => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); await s.save(drop(['mod_loot/Demo_Gear_xdc002a93', 'gear_types.xml'])); await exported(s); const small = GEAR.replace('Demo Gear', 'demo gear'); respell(s, GEAR, small); await s.save(load(small));
    expect((await list(s)).filter(([p]: string[]) => p!.startsWith(AT))).toEqual([[CORE_AT, 'replace'], [GEAR_AT.replace('Demo_Gear', 'demo_gear'), 'new']]);
  });
  it('a loot file of another map is used where it lies too: with two maps Export stops and lists nothing, and the two places stay known (D-053)', async () => {
    const two = 'server-copy/mpmissions/other.map/db/types.xml'; const s = await studio({ [two]: types(type('O_One')) }); const files = (await s.get('/api/loot')).body.files.map((f: any) => f.path); expect(files).toContain(two); await s.save(load(two)); await s.save(stock(two, 'O_One', 9));
    for (const q of ['', '?from=start']) { const now = await state(s, q); expect(now.checks.map((c: any) => c.id)).toEqual(['one-map']); expect(now.checks[0].items.map((i: any) => i.path)).toEqual(['server-copy/mpmissions']); expect([now.blocked, now.files, now.latest]).toEqual([true, [], null]); const r = await s.post('/api/export', { token: now.token, deletes: [], ...(q ? { all: true } : {}) }); expect([r.status, r.body.error.code]).toEqual([409, 'export-blocked']); } expect(existsSync(s.full('studio/export'))).toBe(false);
    const held = new Map(s.repo.git('ls-tree', '-r', 'HEAD', '--', 'server-copy').split('\n').filter(Boolean).map((l) => { const [info, path] = l.split('\t'); return [path!, { oid: info!.split(' ')[2]! }] as const; })); const goes = [...(await placedLoot(s.repo.root, 'server-copy', held)).from]; expect(goes).toEqual([[expect.stringMatching(new RegExp(`^server-copy/${AT}/mod_loot/`)), two]]); expect(held.has(two)).toBe(true); // where it goes and where it lies: both are still worked out
  });
  it("what an export of an earlier Studio held stays known: the mod's own file is not a file to delete when a line takes over", async () => {
    const s = await studio(); await s.save(stock(GEAR, 'DG_Crowbar', 7)); expect((await exported(s)).files).toEqual(['mods/Demo Gear/gear_types.xml']); await s.save(load(GEAR)); expect(await list(s)).toEqual([[CORE_AT, 'replace'], [GEAR_AT, 'new']]); await exported(s); await s.save(drop(['mod_loot/Demo_Gear_xdc002a93', 'gear_types.xml'])); expect(await list(s)).toEqual([[CORE_AT, 'replace'], [GEAR_AT, 'delete']]);
  });
});

describe.concurrent('what stands in the way is said, and then no folder is made', () => {
  it("the mod's file cannot be read, was changed outside Studio, or is another one in Git: the line names it where it lies, and the list does not say what to do with its place", async () => {
    const s = await studio(); await s.save(load(GEAR)); s.write(GEAR, '<types><type'); expect((await fixes(s)).find((c: any) => c.id === 'outside').items).toEqual([{ path: GEAR, detail: 'Changed outside Studio and not saved in History.', also: [`server-copy/${GEAR_AT}`] }]);
    s.commit(); expect((await fixes(s)).map((c: any) => [c.id, c.items.map((i: any) => [i.path, i.also])])).toEqual([['changed-readable', [[GEAR, [`server-copy/${GEAR_AT}`]]]]]);
    const t = await studio(); await t.save(load(GEAR)); t.write('.gitattributes', '*.xml text eol=lf\n'); t.commit(); t.write(GEAR, FILES[GEAR]!.replaceAll('\n', '\r\n').replaceAll('\r\r\n', '\r\n')); t.repo.git('add', '--renormalize', '.'); t.repo.git('commit', '-q', '-m', 'x', '--allow-empty'); const other = (await fixes(t)).find((c: any) => c.id === 'other-bytes'); expect(other.items.find((i: any) => i.path === GEAR)).toMatchObject({ also: [`server-copy/${GEAR_AT}`] });
  });
  it("a change made outside Studio is said once, not also as a file that Git has otherwise", async () => {
    const s = await studio(); await s.save(load(GEAR)); s.write(GEAR, types(type('DG_Crowbar', 3))); expect((await fixes(s)).map((c: any) => c.id)).toEqual(['outside']);
  });
  it("the mod's file is there but Git was told to pass over it: the line says that, and never that the file is gone", async () => {
    const NEW = 'server-copy/mods/storage_1/new_types.xml'; const words = `It makes the game read mod_loot/storage_1/new_types.xml, and the file that goes there, ${NEW}, is not saved in Git, so it would not be copied. Git was probably told not to look at it. Save it in Git all the same, or take the line out.`;
    const s = await studio(); s.write('.gitignore', '**/storage_*/\n'); s.commit(); s.write(NEW, types(type('N_One'))); await s.save(stock(GEAR, 'DG_Crowbar', 4)); s.write(CORE, core(...ce('mod_loot/storage_1', 'new_types.xml'))); s.commit(); /* a line by hand: since F-576 Studio adds none for a file that Git does not hold */ expect((await fixes(s)).map((c: any) => [c.id, c.items.map((i: any) => i.detail)])).toEqual([['loot-lines', [words]]]);
    s.repo.git('add', '-f', '--', NEW); s.repo.git('commit', '-q', '-m', 'saved'); await s.save(drop(['mod_loot/storage_1', 'new_types.xml'])); await s.save(load(NEW)); expect((await state(s)).blocked).toBe(false); expect((await exported(s)).files).toContain(`${AT}/mod_loot/storage_1/new_types.xml`);
    s.repo.git('rm', '-q', '--cached', '--', NEW); s.repo.git('commit', '-q', '-m', 'lost'); const said = (await fixes(s)).flatMap((c: any) => c.items.map((i: any) => i.detail)); expect(said).toContain(words); expect(said.join(' ')).not.toContain('gone from your working copy');
  });
  it('a folder that has other capitals on the disk than in Git, as Windows keeps them, is not a missing file', async () => {
    const s = await studio(); const check = async (path: string) => (await checkWorkingCopy({ repoRoot: s.repo.root, workDir: 'server-copy', files: [{ path: `server-copy/${GEAR_AT}`, source: path, change: 'new' }], outside: [] })).find((c) => c.id === 'changed-readable');
    expect(await check(GEAR.replace('Demo Gear', 'demo gear'))).toMatchObject({ level: 'ok', items: [] }); expect(await check(GEAR.replace('Demo Gear', 'Gone'))).toMatchObject({ level: 'fix', items: [{ path: GEAR.replace('Demo Gear', 'Gone'), detail: 'The file is not in the working copy.' }] });
    s.write(GEAR, '<types><type'); expect(await check(GEAR.replace('Demo Gear', 'demo gear'))).toMatchObject({ level: 'fix', items: [{ path: GEAR }] });
  });
  it('another file at the very place, which Git was told to pass over, stops a stock change of the mod\'s file too', async () => {
    const s = await studio(); s.write('.gitignore', '**/mod_loot/\n'); s.commit(); await s.save(load(GEAR)); await exported(s); s.write(`server-copy/${GEAR_AT}`, types(type('DG_Crowbar', 9, 9))); expect((await state(s)).blocked).toBe(true); // also when nothing goes there now: Export never says "nothing has changed" beside it (Codex X-2, and the owner's yes, 28 December)
    await s.save(stock(GEAR, 'DG_Crowbar', 7)); expect((await fixes(s)).map((c: any) => [c.id, c.items])).toEqual([['loot-folder', [{ path: `server-copy/${GEAR_AT}`, detail: inTheWay(GEAR) }]]]); // the list says "Look first" of it, not "Replace"
    rmSync(s.full(`server-copy/${GEAR_AT}`)); const f = await make(s); expect(f.files).toEqual([GEAR_AT]); expect(f.read(GEAR_AT)).toBe(s.text(GEAR));
  });
  it("a mod that brings a list of tiers and categories of its own: the names are looked for in the map's list", async () => {
    const s = await studio(); await s.save(load(GEAR)); s.write(GEAR, types(type('DG_Crowbar', 2, 1, 'tools', 'Tier9'))); s.write('server-copy/mods/Demo Gear/cfglimitsdefinition.xml', s.text(`${M}/cfglimitsdefinition.xml`).replaceAll('Tier1', 'Tier9')); s.commit();
    expect((await state(s)).checks.find((c: any) => c.id === 'names')).toMatchObject({ level: 'look', items: [{ path: GEAR, detail: expect.stringContaining('Tier9') }] });
  });
  it('a file that goes to two maps: a tier that one of them lacks is named', async () => {
    const s = await studio(); const other = 'server-copy/mpmissions/other.island'; s.write(`${other}/cfglimitsdefinition.xml`, s.text(`${M}/cfglimitsdefinition.xml`).replaceAll('Tier1', 'Tier9')); s.write(GEAR, types(type('DG_Crowbar', 2, 1, 'tools', 'Tier9')));
    const names = async (...to: string[]) => (await checkWorkingCopy({ repoRoot: s.repo.root, workDir: 'server-copy', files: to.map((m) => ({ path: `${m}/mod_loot/Demo_Gear_xdc002a93/gear_types.xml`, source: GEAR, change: 'new' as const })), outside: [] })).find((c) => c.id === 'names')!.items;
    expect(await names(other)).toEqual([]); for (const both of [[M], [M, other], [other, M], [M, M]]) expect(await names(...both)).toEqual([{ path: GEAR, detail: expect.stringContaining('Tier9') }]);
  });
  it('a list of tiers and categories that was changed outside Studio is never called untouched', async () => {
    const s = await studio(); const limits = `${M}/cfglimitsdefinition.xml`; const said = async () => (await state(s)).checks.find((c: any) => c.id === 'limits-untouched'); expect((await said()).level).toBe('ok'); const was = s.text(limits); s.write(limits, `${was}\n`); expect(await said()).toMatchObject({ level: 'look', items: [{ path: limits, detail: 'This file was changed. Studio never changes it.' }] }); s.write(limits, was); expect((await said()).level).toBe('ok'); rmSync(s.full(limits)); const now = await state(s); expect(now.checks.map((c: any) => c.id)).toEqual(['one-map']); /* the map needs it: Export stops for that (D-053), and what else it found is kept beside it */ expect(now.checks[0].waiting.find((c: any) => c.id === 'limits-untouched').items).toEqual([{ path: limits, detail: 'This file was deleted.' }]);
  });
  it("a min above its nominal and a tier the map lacks are looked for in the mod's file", async () => {
    const s = await studio({ [GEAR]: types(type('DG_Crowbar', 2, 5, 'tools', 'Tier9')) }); await s.save(load(GEAR)); const { checks, blocked } = await state(s); expect(blocked).toBe(false); expect(checks.find((c: any) => c.id === 'min-above-nominal').items).toEqual([{ path: GEAR, detail: 'DG_Crowbar: min 5, nominal 2' }]); expect(checks.find((c: any) => c.id === 'names').items).toEqual([expect.objectContaining({ path: GEAR, detail: expect.stringContaining('Tier9') })]);
  });
  it('two files that would get one place: neither goes, and it says which two', async () => { // in Git, with names that differ in capitals only
    const s = await studio(); await s.save(load(TWIN)); await exported(s); const two = 'server-copy/mods/TWIN/types.xml'; s.write('studio/two.xml', types(type('X_Two'))); s.repo.git('-c', 'core.ignorecase=false', 'update-index', '--add', '--cacheinfo', `100644,${s.repo.git('hash-object', '-w', '--no-filters', s.full('studio/two.xml')).trim()},${two}`); s.repo.git('commit', '-q', '-m', 'two');
    const [stop] = (await fixes(s)).filter((c: any) => c.id === 'loot-lines'); expect(stop.items).toEqual([{ path: CORE, detail: `It makes the game read mod_loot/Twin/types.xml, and that is the place of more than one file: ${two} and ${TWIN}. Give one of them another name, as the Loot files screen says.`, also: [`${M}/mod_loot/Twin/types.xml`, two, TWIN] }]); // the list says of none of them what to do on the server
    const named = 'server-copy/mods/Twin_Two/types.xml'; s.repo.git('-c', 'core.ignorecase=false', 'update-index', '--force-remove', two); s.write(named, types(type('X_Two'))); s.repo.git('add', '--', named); s.repo.git('commit', '-q', '-m', 'renamed'); expect((await state(s)).blocked).toBe(false); expect((await list(s)).map(([p]: string[]) => p)).toContain('mods/Twin_Two/types.xml');
  });
  it('two mods whose names only look alike are never in each other\'s way, and neither file takes the place of the other', async () => {
    const s = await studio(); await s.save(load(CARS)); await exported(s); const two = 'server-copy/mods/Demo-Cars/types.xml'; s.write(two, types(type('X_Two'))); s.commit(); expect((await state(s)).blocked).toBe(false); expect(await list(s)).toEqual([['mods/Demo-Cars/types.xml', 'new']]);
    await s.save(load(two)); const f = await exported(s); const at = f.files.filter((p) => p.includes('/mod_loot/')); expect(at).toEqual([expect.stringMatching(/\/mod_loot\/Demo_Cars_x[0-9a-f]{8}\/types\.xml$/)]); expect(at).not.toEqual([CARS_AT]); expect(f.read(at[0]!)).toBe(s.text(two)); await s.save(stock(CARS, 'DC_Wheel', 6)); const next = await exported(s); expect(next.files).toEqual([CARS_AT]); expect(next.read(CARS_AT)).toBe(s.text(CARS));
  });
  it("a file that lies in the place itself stops it, saved in Git or not, and its own bytes never go to the server; a true copy of the mod's file is no better", async () => {
    const s = await studio(); await s.save(load(CARS)); const his = types(type('DC_Wheel', 9, 9)); s.write('.gitignore', '**/mod_loot/\n'); s.commit(); s.write(`server-copy/${CARS_AT}`, his); const said = [{ id: 'loot-folder', level: 'fix', items: [{ path: `server-copy/${CARS_AT}`, detail: inTheWay(CARS) }] }]; expect(await fixes(s)).toEqual(said);
    rmSync(s.full('.gitignore')); s.commit(); expect(await fixes(s)).toEqual(said); s.write(`server-copy/${CARS_AT}`, s.text(CARS)); s.commit(); expect(await fixes(s)).toEqual(said);
    rmSync(s.full(`server-copy/${CARS_AT}`)); s.commit(); const f = await make(s); expect(f.files).toEqual([CORE_AT, CARS_AT]); expect(f.read(CARS_AT)).toBe(s.text(CARS)); // the way out that the words name
  });
  it('a damaged cfgeconomycore.xml: its files are not called files to delete', async () => {
    const s = await studio(); await s.save(load(GEAR)); await exported(s); s.write(CORE, s.text(CORE).replace('</classes>', '')); s.commit(); const found = await fixes(s); expect(found.find((c: any) => c.id === 'loot-lines').items).toEqual([{ path: CORE, detail: expect.stringContaining('so it is not known whether the files it names are there'), also: [`server-copy/${GEAR_AT}`] }]);
  });
  it('a link in the place of the file is not followed', async () => {
    const s = await studio(); await s.save(load(GEAR)); const to = join(s.full('studio'), 'link.txt'); writeFileSync(to, '../Twin/types.xml'); s.repo.git('update-index', '--cacheinfo', `120000,${s.repo.git('hash-object', '-w', '--no-filters', to).trim()},${GEAR}`); s.repo.git('commit', '-q', '-m', 'a link'); const r = await s.get('/api/export'); expect(r.status).toBe(409); expect(r.body.error.message).toContain(`${GEAR} is a link`);
  });
});

describe.concurrent('where each file goes, worked out from the files of one commit', () => {
  const placed = async (s: S) => { const files = new Map(s.repo.git('ls-tree', '-r', 'HEAD', '--', 'server-copy').split('\n').filter(Boolean).map((l) => { const [info, path] = l.split('\t'); return [path!, { oid: info!.split(' ')[2]! }] as const; })); const { from, torn } = await placedLoot(s.repo.root, 'server-copy', files); return { from: Object.fromEntries(from), torn: Object.fromEntries(torn) }; };
  it('follows a line however it is written, keeps the name Studio gives, and takes folders with the capitals they have', async () => {
    const s = await studio(); await s.save(load(GEAR, CARS)); s.write(CORE, core(...ce('.\\MOD_LOOT\\demo_gear_XDC002A93\\', 'Gear_Types.XML'), ...ce('mod_loot/Demo_Cars_x61bd6bd7', 'types.xml')).replace('<classes>\n', '<classes>\r\n')); s.commit(); expect((await placed(s)).from).toEqual({ [`server-copy/${GEAR_AT}`]: GEAR, [`server-copy/${CARS_AT}`]: CARS });
    s.write(`${M}/Mod_Loot/Old/old_types.xml`, types(type('Old'))); s.commit(); expect((await placed(s)).from).toEqual({ [`${M}/Mod_Loot/Demo_Gear_xdc002a93/gear_types.xml`]: GEAR, [`${M}/Mod_Loot/Demo_Cars_x61bd6bd7/types.xml`]: CARS });
  });
  it('two mods whose names differ in capitals only share one folder on Windows', async () => {
    const a = 'server-copy/mods/PACK/a_types.xml', b = 'server-copy/mods/Pack_x/b_types.xml', third = 'server-copy/mods/pack_X/c_types.xml'; const s = await studio({ [a]: types(type('A')), [b]: types(type('B')), [third]: types(type('C')) });
    const c = s.repo.git('ls-files').split('\n').find((p) => p.toLowerCase() === third.toLowerCase())!; await s.save(load(a, b, c)); /* on Windows it lies in Pack_x, the folder that was there first */ s.write(CORE, core(...ce('mod_loot/PACK', 'a_types.xml'), ...ce('mod_loot/Pack_x', 'b_types.xml'), ...ce('mod_loot/pack_X', 'c_types.xml'))); s.commit();
    const { from } = await placed(s); expect(Object.values(from)).toEqual([a, b, c]); expect(Object.keys(from).map((p) => p.split('/')[4])).toEqual(['PACK', 'Pack_x', 'Pack_x']);
  });
  it('a line for a folder of his own, for Studio\'s own file, outside the mission folder or for nothing sends nothing; nor does the example a mod brings', async () => {
    const s = await studio({ [CORE]: core(...ce('his_ce', 'gear_types.xml'), ...ce('mod_loot/Added_by_Studio', 'added_types.xml'), ...ce('../mod_loot/Demo_Cars_x61bd6bd7', 'types.xml'), ...ce('mod_loot/Gone', 'types.xml')), [MADE]: types(type('Mine')), 'server-copy/mods/Twin/cfgeconomycore.xml': core(...ce('mod_loot/Twin', 'types.xml')), 'server-copy/mods/Twin/cfglimitsdefinition.xml': 'x' }); expect(await placed(s)).toEqual({ from: {}, torn: {} });
  });
  it('for each map that names it, and none when the file cannot be read', async () => {
    const two = 'server-copy/mpmissions/other.map/cfgeconomycore.xml'; const line = core(...ce('mod_loot/Twin', 'types.xml')); const s = await studio(); await s.save(load(TWIN)); s.write(two, s.text(CORE)); s.commit(); /* a second map that was made from the first: its lines are the same */ expect((await placed(s)).from).toEqual({ [`${M}/mod_loot/Twin/types.xml`]: TWIN, 'server-copy/mpmissions/other.map/mod_loot/Twin/types.xml': TWIN }); s.write(two, line.slice(0, -9)); s.commit(); expect(Object.keys((await placed(s)).from)).toEqual([`${M}/mod_loot/Twin/types.xml`]);
  });
});

describe.concurrent("Studio's own loot file", () => {
  it('goes from its place to the same place, beside those of the mods', async () => {
    const s = await withFacts(); await s.save(add(like(['TW_Crowbar_Red']))); await s.save(load(CARS)); const f = await exported(s); expect(f.files).toEqual([CORE_AT, `${AT}/mod_loot/Added_by_Studio/added_types.xml`, CARS_AT]); expect(f.read(`${AT}/mod_loot/Added_by_Studio/added_types.xml`)).toBe(s.text(MADE)); expect(await list(s)).toEqual([]);
  });
});
