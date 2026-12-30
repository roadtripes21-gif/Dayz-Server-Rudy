// Which loot file belongs at a place on the server, and whether that is certain: one answer for the Loot files screen, the proposals, Export and the files to delete (docs/records/milestone-2/loot-files.md, R-7 to R-10;
// Codex, 28 December, X-1 to X-4, X-10, X-12 and X-14). Where it is not certain Export stops and names the file (the owner's yes of 28 December). Made-up files, through the real service.
import { describe, it, expect } from 'vitest';
import { cpSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { WHY_IGNORED } from '@studio/core';
import { GITIGNORE } from '../src/setup/data-folder';
import { add, CARS, ce, CORE, core, drop, GEAR, like, load, M, MADE, studio as withFacts, type, types, runTogether } from './m2-loot-rig';
import { gives } from './gives';

type S = Awaited<ReturnType<typeof withFacts>>;
const studio = (files: Record<string, string> = {}) => withFacts(files, { facts: false });
const NEW = 'server-copy/mpmissions/new.island'; const FOLDER = 'mod_loot/Demo_Gear_xdc002a93', FILE = 'gear_types.xml', AT = `${M}/${FOLDER}/${FILE}`, SWAP = `server-copy/mods/Demo-Gear/${FILE}`;
const state = async (s: S) => { const r = await s.get('/api/export'); expect(r.status, JSON.stringify(r.body)).toBe(200); return r.body; };
const list = (now: any) => now.files.map((f: any) => [f.path, f.change, f.source]);
/** What stops the Export. No folder is made then, and it never says that nothing has changed. */
/** While the map is not right Export shows that alone, with no list (one-map.ts); what it found beside it is still worked out, and judged here. */
const found = (now: any): any[] => { const map = now.checks.find((c: any) => c.id === 'one-map'); if (map) { expect(now.checks).toHaveLength(1); expect(now.files).toEqual([]); } return [...now.checks, ...(map?.waiting ?? [])]; };
const stops = async (s: S): Promise<[string, string][]> => { const now = await state(s); expect(now.blocked).toBe(true); const r = await s.post('/api/export', { token: now.token }); expect([r.status, r.body.error.code]).toEqual([409, 'export-blocked']); return found(now).filter((c: any) => c.level === 'fix').flatMap((c: any) => c.items.map((i: any) => [c.id, `${i.path}: ${i.detail}`])); };
const copied = async (s: S) => { const now = await state(s); expect(now.checks.filter((c: any) => c.level === 'fix')).toEqual([]); const r = await s.post('/api/export', { token: now.token, deletes: gives(now) }); expect(r.status, JSON.stringify(r.body)).toBe(201); expect((await s.post('/api/export/copied', { id: r.body.latest.id })).status).toBe(200); return now.files.some((f: any) => f.path === AT && f.change !== 'delete') ? s.text(`studio/export/${r.body.latest.id}/${AT.replace('server-copy/', '')}`) : undefined; };
const gone = (s: S, path: string) => rmSync(s.full(path), { recursive: true, maxRetries: 10, retryDelay: 100 });
const oneLine = async (s: S) => (await s.loot()).lines.map((l: any) => [l.how, l.path, l.could]);
/** The line is for the file of Demo Gear and that one is not there: no other file is taken for it, on the screen and in Export. */
const WAY_OUT = ' Only if you no longer want the loot that was in this file on your server: take the line out, on the Loot files screen.'; const LOST = [['missing', null, []]], GONE = `${CORE}: It makes the game read ${FOLDER}/${FILE}, and that file is gone from your working copy.${WAY_OUT}`, NONE = `${CORE}: It makes the game read ${FOLDER}/${FILE}, and none of your mods has a file for that place.`;
const asks = (path: string, line = `${FOLDER}/${FILE}`) => `${CORE}: It makes the game read ${line}, and Studio has no note that you approved a file for that line. The file that would go there is ${path}. This can mean that an older cfgeconomycore.xml came back.`;
const swap = (s: S) => { gone(s, GEAR); s.write(SWAP, types(type('Unrelated'))); }; const placeOf = async (s: S, path: string) => { const { place } = (await s.loot()).files.find((f: any) => f.path === path); return `${M}/${place.folder}/${place.file}`; };

runTogether();
describe.concurrent('a place stays with the file its line was approved for', () => {
  it('a mod that is swapped for another whose name looks the same: the screen says so, the new file does not get the place, and Export stops until the old line is out', async () => {
    const s = await studio(); await s.save(load(GEAR)); await copied(s); swap(s);
    // before he saves it in Git, and after: the same answer
    for (const saved of [false, true]) { if (saved) s.commit(); expect(await oneLine(s)).toEqual(LOST); expect((await s.loot()).files.find((x: any) => x.path === SWAP)).toMatchObject({ status: 'ready', line: null, maybe: [] }); expect((await stops(s)).filter(([id]) => id === 'loot-lines')).toEqual([['loot-lines', saved ? GONE : `${CORE}: It makes the game read ${FOLDER}/${FILE}, and your working copy and the copy in Git do not give the same file for that place.`]]); }
    const SWAP_AT = await placeOf(s, SWAP); expect(SWAP_AT).not.toBe(AT); expect(list(await state(s)).filter(([p]: string[]) => p === AT)).toEqual([[AT, 'delete', undefined]]); // shown as "Look first" because the line names it
    expect((await state(s)).checks.find((c: any) => c.id === 'loot-lines').items[0].also).toEqual([AT]);
    // the way out that the words name
    await s.save(load(SWAP)); expect((await oneLine(s))).toEqual([...LOST, ['planned', SWAP, []]]); expect(await stops(s)).toEqual([['loot-lines', GONE]]); // the new file alone does not make the old line right
    await s.save(drop([FOLDER, FILE])); expect(await oneLine(s)).toEqual([['planned', SWAP, []]]); expect(list(await state(s))).toEqual(expect.arrayContaining([[AT, 'delete', undefined], [SWAP_AT, 'new', SWAP]])); await copied(s);
    await s.save({ kind: 'types', file: SWAP, name: 'Unrelated', nominal: 3 }); expect(list(await state(s))).toEqual([[SWAP_AT, 'replace', SWAP]]);
  });
  it('also when nothing was exported in between, when the swap took more than one save, and when the first file comes back', async () => {
    const s = await studio(); await s.save(load(GEAR)); const was = s.text(GEAR); gone(s, GEAR); s.commit(); s.write(SWAP, types(type('Unrelated'))); s.commit(); await s.save({ kind: 'types', file: CARS, name: 'DC_Wheel', nominal: 2 }); expect(await stops(s)).toEqual([['loot-lines', GONE]]);
    gone(s, SWAP); s.write(GEAR, was); s.commit(); expect(await oneLine(s)).toEqual([['planned', GEAR, []]]); expect((await state(s)).blocked).toBe(false);
  });
  it.each<[string, (x: string) => string]>([
    ['a quote is missing', (x) => x.replace('type="types"', 'type="types')], ['it says no kind', (x) => x.replace(`name="${FILE}" type="types"`, `name="${FILE}"`)], ['there is a bare & in it', (x) => x.replace(FOLDER, `${FOLDER}&`)],
    ['it says another kind', (x) => x.replace('type="types"', 'type="events"')], ['it is gone', (x) => x.replace(/\t<ce [^]*<\/ce>\n/, '')],
  ])('the line was damaged when the mod was swapped, and was put right by hand after it (Codex X-1, the second run): %s', async (_n, hurt) => {
    const s = await studio(); await s.save(load(GEAR)); await copied(s); const good = s.text(CORE); s.write(CORE, hurt(good)); s.commit(); swap(s); s.commit(); s.write(CORE, good); s.commit(); expect(await oneLine(s)).toEqual(LOST); expect(await stops(s)).toEqual([['loot-lines', GONE]]); expect((await state(s)).files.some((f: any) => f.source === SWAP)).toBe(false);
  });
  it("a file that lay in the place itself is gone, and the mod's would take over: a line nobody approved in Studio counts as well", async () => { // it stops the Export while it is there, and when it goes nothing is sent without his yes
    const s = await studio({ [CORE]: core(...ce(FOLDER, FILE)), [AT]: types(type('Mine')) }); await s.save({ kind: 'types', file: AT, name: 'Mine', nominal: 4 }); expect((await stops(s)).map(([id]) => id)).toEqual(['loot-folder']); expect((await s.loot()).files.filter((f: any) => [GEAR, AT].includes(f.path)).map((f: any) => [f.path, f.status])).toEqual([[GEAR, 'no place'], [AT, 'loaded']]);
    gone(s, AT); s.commit(); expect(await oneLine(s)).toEqual([['unapproved', null, [GEAR]]]); expect(await stops(s)).toEqual([['loot-lines', asks(GEAR)]]); await s.save(drop([FOLDER, FILE])); await s.save(load(GEAR)); expect(await copied(s)).toBe(s.text(GEAR));
  });
  it('a file he puts there after the first Export stops it too, also when it lies at no place of a mod; a note of his own does not', async () => {
    const s = await studio(); await s.save(load(GEAR)); await copied(s); const other = `${M}/mod_loot/His/his_types.xml`; s.write(AT, types(type('His'))); s.write(other, types(type('His_Two'))); s.write(`${M}/mod_loot/read me.txt`, 'x'); s.commit();
    expect(await stops(s)).toEqual([['loot-folder', expect.stringMatching(new RegExp(`^${AT}: This is the place of ${GEAR}, and Export puts that file there by itself\\.`))], ['loot-folder', expect.stringMatching(new RegExp(`^${other}: No file of your mods goes to this place\\.`))]]);
    expect((await s.refused(load(other))).message).toContain('the folder where Export puts the files of your mods'); s.write(AT, s.text(GEAR)); gone(s, other); s.commit(); expect((await stops(s)).map(([id]) => id)).toEqual(['loot-folder']); /* a true copy as well: the next change in Studio would make them two different files */ gone(s, AT);
    const after = await stops(s); expect(after.map(([id]) => id)).toEqual(['outside']); expect(after[0]![1]).toContain(AT); /* deleted, and that is not saved in Git: nobody is told any more that it lies there (F-588) */ s.commit(); expect((await state(s)).blocked).toBe(false);
  });
  it('other capitals make no other file, and a line that came before its file is for nobody until he says so (Codex, the look at the plans)', async () => {
    const s = await studio(); await s.save(load(GEAR)); const good = s.text(CORE), was = s.text(GEAR); s.write(CORE, good.replace('</classes>', '')); s.commit(); s.write(CORE, good); gone(s, GEAR); s.write(SWAP, was); s.commit(); expect(await oneLine(s)).toEqual(LOST);
    gone(s, SWAP); gone(s, GEAR.slice(0, GEAR.lastIndexOf('/'))); s.commit(); const small = GEAR.replace('Demo Gear', 'demo gear'); s.write(small, was); s.commit(); expect(await oneLine(s)).toEqual([['planned', small, []]]);
    const t = await studio({ [CORE]: core(...ce('mod_loot/Late', 'types.xml')) }); expect(await oneLine(t)).toEqual(LOST); expect(await stops(t)).toEqual([['loot-lines', NONE.replace(`${FOLDER}/${FILE}`, 'mod_loot/Late/types.xml')]]); const late = 'server-copy/mods/Late/types.xml'; t.write(late, types(type('L_One'))); t.commit(); expect(await oneLine(t)).toEqual([['unapproved', null, [late]]]); expect(await stops(t)).toEqual([['loot-lines', asks(late, 'mod_loot/Late/types.xml')]]);
    const f = (await t.loot()).files.find((x: any) => x.path === late); expect(f).toMatchObject({ status: 'no place', why: expect.stringContaining('Studio has no note that you approved this file for it') }); expect((await t.refused(load(late))).message).toContain('This can mean that an older cfgeconomycore.xml came back.');
    const out = await t.save(drop(['mod_loot/Late', 'types.xml'])); const batch = await t.save(load(late)); expect(await oneLine(t)).toEqual([['planned', late, []]]); expect((await state(t)).blocked).toBe(false); // the way out that the words name
    await t.restore(batch); await t.restore(out); expect(await oneLine(t)).toEqual([['unapproved', null, [late]]]); await stops(t); // a restore takes his yes back too
    gone(t, late); t.write('server-copy/mods/Late!/types.xml', types(type('L_Two'))); t.commit(); expect(await oneLine(t)).toEqual(LOST);
  });
  it.each([['the first line of all', []], ['one beside another', ce('mod_loot/Twin', 'types.xml')]])('a line he wrote by hand and has not saved in Git, %s: Export says what is wrong with it, and not that no mod has that file (F-589)', async (_n, had) => {
    const s = await studio({ [CORE]: core(...had) }); s.write(CORE, core(...had, ...ce(FOLDER, FILE))); expect((await oneLine(s)).at(-1)).toEqual(['unapproved', null, [GEAR]]); const said = await stops(s); expect(said.map(([, d]) => d)).toContain(asks(GEAR)); expect(said.map(([id]) => id)).toContain('outside'); expect(JSON.stringify(said)).not.toContain('none of your mods');
  });
  // every pair there is: m2-loot-lines.test.ts in core; here one of each kind, all the way to Export
  it.each([['mods/Pack/a/types.xml', 'mods/Pack_a/types.xml'], ['mods/types/types.xml', 'mods/types.xml'], ['mods/Demo_Gear_xdc002a93/gear_types.xml', 'mods/Demo Gear/gear_types.xml']])('files whose paths only look alike once they are made safe: approved for the first, never given to the second: %s and %s', async (x, y) => {
    const s = await studio(); gone(s, GEAR); s.commit(); const one = `server-copy/${x}`, two = `server-copy/${y}`; const only = types(type('N_One')); s.write(one, only); s.commit(); await s.save(load(one)); const place = await placeOf(s, one); expect((await state(s)).files.find((f: any) => f.path === place)).toMatchObject({ source: one });
    gone(s, one); s.write(two, types(type('M_One'))); s.commit(); expect(await oneLine(s)).toEqual(LOST); expect((await stops(s)).map(([id]) => id)).toEqual(['loot-lines']); expect((await state(s)).files.some((f: any) => f.source === two)).toBe(false);
    s.write(one, only); s.commit(); expect(await oneLine(s)).toEqual([['planned', one, []]]); expect(await placeOf(s, two)).not.toBe(place);
  });
  it.each<[string, (s: S) => void, number]>([
    ['gets another name', (s) => { renameSync(s.full(M), s.full(NEW)); s.commit(); }, 2], ['goes and comes back under another name', (s) => { renameSync(s.full(M), join(s.repo.root, 'aside')); s.commit(); renameSync(join(s.repo.root, 'aside'), s.full(NEW)); s.commit(); }, 2],
    ['is copied', (s) => { cpSync(s.full(M), s.full(NEW), { recursive: true }); s.commit(); }, 1], ['gets other capitals', (s) => { s.repo.git('mv', M, `${M}_x`); s.repo.git('mv', `${M}_x`, M.replace('demo', 'Demo')); s.repo.git('commit', '-q', '-m', 'capitals'); }, 0],
  ])('the folder of the map %s: its lines are still for the same files (fresh review of 28 December)', async (_, move, facts) => {
    for (const first of [true, false]) { const s = await studio(); await s.save(load(GEAR)); if (first) { swap(s); s.commit(); } move(s); if (!first) { swap(s); s.commit(); } const all = await stops(s); const said = all.filter(([id]) => id !== 'one-map'); expect(all.length - said.length).toBe(facts); /* another name, or a second map, is a stop of its own (D-053): the folder that is gone and the one that is new are each named */ expect(said.length).toBeGreaterThan(0); for (const [id, text] of said) expect([id, text]).toEqual(['loot-lines', expect.stringContaining(`It makes the game read ${FOLDER}/${FILE}, and that file is gone from your working copy.`)]); }
  });
  it.each<[string, (s: S) => void]>([
    ['with nothing else in the other one', () => {}], ['also when cfgeconomycore.xml changed in both', (s) => s.write(CORE, s.text(CORE).replace('<economycore>', '<economycore>\n\t<!-- his -->'))], ['also when an example that a mod brings changed', (s) => s.write('server-copy/mods/Demo Cars/cfgeconomycore.xml', '<economycore/>')],
  ])('the line and the swap were made in another branch, and joined by hand, %s', async (_, meanwhile) => {
    const s = await studio(); await s.save({ kind: 'types', file: CARS, name: 'DC_Wheel', nominal: 5 }); const main = s.repo.git('rev-parse', '--abbrev-ref', 'HEAD').trim(); s.repo.git('checkout', '-q', '-b', 'side'); s.write(CORE, core(...ce(FOLDER, FILE))); s.commit(); swap(s); s.commit();
    s.repo.git('checkout', '-q', main); s.write('note.txt', 'x'); meanwhile(s); s.commit(); s.repo.git('merge', '-q', '--no-ff', '-m', 'joined', 'side'); expect(await oneLine(s)).toEqual(LOST); expect(await stops(s)).toEqual([['loot-lines', NONE]]);
  });
  it('joined by hand while the folder of the map was away in the first of the two branches', async () => {
    const s = await studio(); await s.save(load(GEAR)); const main = s.repo.git('rev-parse', '--abbrev-ref', 'HEAD').trim(); s.repo.git('checkout', '-q', '-b', 'side'); swap(s); s.commit();
    s.repo.git('checkout', '-q', main); s.repo.git('rm', '-r', '-q', M); s.commit(); try { s.repo.git('merge', '-q', '--no-ff', '-m', 'joined', 'side'); } catch { /* both sides changed something */ } s.repo.git('checkout', 'side', '--', M); s.commit(); expect(await oneLine(s)).toEqual(LOST); await stops(s);
  });
  it('joined by hand, and everything taken from the other branch: what this one did is still followed', async () => {
    const s = await studio(); await s.save(load(GEAR)); const main = s.repo.git('rev-parse', '--abbrev-ref', 'HEAD').trim(); s.repo.git('checkout', '-q', '-b', 'side'); swap(s); s.commit();
    s.repo.git('checkout', '-q', main); s.write('server-copy/his.txt', 'x'); s.commit(); s.repo.git('merge', '-q', '--no-ff', '--no-commit', '-s', 'ours', 'side'); s.repo.git('rm', '-q', '-r', 'server-copy'); s.repo.git('checkout', 'side', '--', '.'); s.repo.git('commit', '-q', '-m', 'joined'); expect(await oneLine(s)).toEqual(LOST); await stops(s);
  });
  it('two maps, and the folder of one is away for a moment while the mod is swapped', async () => {
    const s = await studio(); const other = 'server-copy/mpmissions/other.island'; s.write(`${other}/cfgeconomycore.xml`, core()); s.commit(); await s.save({ kind: 'types', file: CARS, name: 'DC_Wheel', nominal: 5 }); s.write(CORE, core(...ce(FOLDER, FILE))); s.commit();
    renameSync(s.full(M), join(s.repo.root, 'aside')); s.commit(); renameSync(join(s.repo.root, 'aside'), s.full(NEW)); swap(s); s.commit(); expect(JSON.stringify(await stops(s))).toContain(`It makes the game read ${FOLDER}/${FILE}, and none of your mods has a file for that place.`);
  });
  it.each([['log.follow', 'true'], ['log.showRoot', 'false'], ['log.showSignature', 'true'], ['diff.renames', 'copies'], ['log.date', 'relative']])("the owner's own Git setting %s=%s changes nothing", async (name, value) => {
    const s = await studio(); await s.save(load(GEAR)); s.repo.git('config', name, value); s.write('note.txt', 'x'); s.commit(); expect(await oneLine(s)).toEqual([['planned', GEAR, []]]); expect((await state(s)).blocked).toBe(false); swap(s); s.commit(); expect(await oneLine(s)).toEqual(LOST); await stops(s);
  });
  it('a restore brings back what a line was for as well (F-575)', async () => {
    const s = await studio(); await s.save(load(GEAR)); await copied(s); swap(s); s.commit(); expect(await oneLine(s)).toEqual(LOST); await stops(s);
    const stop = await s.save(drop([FOLDER, FILE])); await s.save(load(SWAP)); expect((await state(s)).blocked).toBe(false); await s.restore(stop); expect(await oneLine(s)).toEqual(LOST); expect(await stops(s)).toEqual([['loot-lines', GONE]]); s.repo.git('tag', '-d', `studio/${stop}-before`); s.write('note.txt', 'x'); s.commit(); expect(await oneLine(s)).toEqual(LOST); expect((await state(s)).blocked).toBe(true);
  });
});

describe.concurrent('the files on the disk and those in Git must give the same answer', () => {
  const box = (name: string) => `server-copy/mods/${name}/${FILE}`;
  it('a file that Git passes over lies in the place of a mod: never "nothing has changed"', async () => {
    const mod = box('storage-box'), s = await studio({ '.gitignore': GITIGNORE, [mod]: types(type('A')) }); await s.save(load(mod)); const there = await placeOf(s, mod); expect((await state(s)).blocked).toBe(false);
    const now = await state(s); const r = await s.post('/api/export', { token: now.token }); await s.post('/api/export/copied', { id: r.body.latest.id }); expect((await state(s)).files).toEqual([]); s.write(there, types(type('B')));
    expect(await oneLine(s)).toEqual([['unclear', null, [there, mod]]]); expect((await s.loot()).files.find((f: any) => f.path === mod).status).toBe('no place'); expect(await stops(s)).toEqual([['loot-folder', `${there}: This is the place of ${mod}, and Export puts that file there by itself.`]]);
    expect((await state(s)).checks.some((c: any) => c.id === 'outside')).toBe(false); // nor "Nothing was changed outside Studio"
    gone(s, there); expect(await oneLine(s)).toEqual([['planned', mod, []]]); expect((await state(s)).blocked).toBe(false);
  });
  it('a second mod whose name looks the same, which Git passes over: the first one keeps its place, and Export names the second', async () => {
    const mod = box('storage-box'), other = box('storage_box'); for (const before of [false, true]) {
      const s = await studio({ '.gitignore': GITIGNORE, [mod]: types(type('A')) }); await s.save(load(mod)); if (before) { const r = await s.post('/api/export', { token: (await state(s)).token }); await s.post('/api/export/copied', { id: r.body.latest.id }); } s.write(other, types(type('B')));
      expect(await oneLine(s)).toEqual([['planned', mod, []]]); expect(await stops(s)).toEqual([['outside', expect.stringContaining(`${other}: Git was told to ignore this file`)]]);
    }
  });
  it('a file of the mission folder that Git passes over, named by a line that was always there; and one that no line names', async () => {
    const his = `${M}/storage_loot/my_types.xml`, market = 'server-copy/mods/storage_shop/Market/Food.json'; const s = await studio({ '.gitignore': GITIGNORE, [CORE]: core(...ce('storage_loot', 'my_types.xml')) }); await s.save({ kind: 'types', file: CARS, name: 'DC_Wheel', nominal: 2 }); expect((await state(s)).blocked).toBe(false);
    s.write(his, types(type('H_One'))); expect(await stops(s)).toEqual([['loot-lines', expect.stringContaining('It makes the game read storage_loot/my_types.xml, and that file is not saved in Git')]]); expect((await s.loot()).files.find((f: any) => f.path === his)).toMatchObject({ status: 'loaded', passed: true }); gone(s, his);
    s.write(market, '{}'); expect(await stops(s)).toEqual([['outside', expect.stringContaining(`${market}: Git was told to ignore this file, so Studio cannot compare it, save it or copy it.`)]]); gone(s, market);
    // what the running server keeps for itself, and what is no settings file, stops nothing
    s.write(`${M}/storage_1/expansion/data.json`, '{}'); s.write(`${M}/storage_1/players.db`, 'x'); s.write('server-copy/profiles/today.log', 'x'); expect((await state(s)).blocked).toBe(false);
  });
  it('a loot file that Git passes over is not ticked for him, and its row says why', async () => {
    const path = box('storage_box'); const s = await studio({ '.gitignore': GITIGNORE }); s.write(path, types(type('A'))); expect((await s.loot()).files.find((f: any) => f.path === path)).toMatchObject({ status: 'no place', passed: true, why: expect.stringMatching(/^Git was told to ignore this file, so Studio cannot save it or copy it to your server\. The reason is usually a folder with the name battleye, .* Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History\. Ask Claude, or someone who can help with your saved files\.$/) });
    expect((await s.refused(load(path))).message).toContain('Git was told to ignore this file'); // F-576: the line would be for a file Studio has no trace of
  });
  it('a file that only looks the same to Git is on no list, and still never called unchanged', async () => {
    const s = await studio({ [GEAR]: types(type('Hat')).replaceAll('\r\n', '\n') }); s.repo.write('.git/info/attributes', 'gear_types.xml text eol=lf\n'); await s.save(load(GEAR)); await copied(s); s.write(GEAR, s.text(GEAR).replaceAll('\n', '\r\n')); s.repo.git('add', '--renormalize', '.');
    expect((await state(s)).files).toEqual([]); expect(await stops(s)).toEqual([['other-bytes', expect.stringContaining(`${GEAR}: The copy of this file in Git is not the same as the file itself.`)]]);
    expect((await state(s)).checks.some((c: any) => c.id === 'outside')).toBe(false); // no "Nothing was changed outside Studio" beside it
  });
});

describe.concurrent('a place in the folder mod_loot is for loot and nothing else', () => {
  const both = (folder: string, file: string) => `<ce folder="${folder}"><file name="${file}" type="types"/><file name="${file}" type="events"/></ce>`;
  it("Studio's own file: no new entries while a line names its place as events, and Export stops when the file is there", async () => {
    const line = both('mod_loot/Added_by_Studio', 'added_types.xml'); const s = await withFacts({ [CORE]: core(line) }); expect((await s.refused(add(like(['TW_Crowbar_Red'])))).message).toContain('names mod_loot/Added_by_Studio/added_types.xml, the place of Studio\'s own loot file, as "events"'); expect((await s.loot()).lines.map((l: any) => l.how)).toEqual(['other kind', 'other kind']);
    const t = await withFacts(); await t.save(add(like(['TW_Crowbar_Red']))); await t.post('/api/export', { token: (await state(t)).token }).then((r) => t.post('/api/export/copied', { id: r.body.latest.id })); t.write(CORE, core(line)); t.commit();
    expect(await stops(t)).toEqual([['loot-lines', expect.stringContaining('It has a line for mod_loot/Added_by_Studio/added_types.xml that says "events".')]]); expect((await t.refused(add(like(['TW_Crowbar_Blue'])))).message).toContain('as "events"'); expect((await t.loot()).files.find((f: any) => f.path === MADE)).toMatchObject({ status: 'no place', line: null });
  });
  it('a file somebody put there; a file elsewhere in the mission folder is his own affair', async () => {
    const s = await studio({ [CORE]: core(both(FOLDER, FILE)), [AT]: types(type('Mine')) }); expect(await stops(s)).toEqual([['loot-lines', expect.stringContaining('that says "events"')], ['loot-folder', expect.stringContaining(`This is the place of ${GEAR}`)]]); const his = `${M}/his/my_types.xml`; const t = await studio({ [CORE]: core(both('his', 'my_types.xml')), [his]: types(type('Mine')) }); expect((await state(t)).blocked).toBe(false); expect((await t.loot()).lines.map((l: any) => l.how)).toEqual(['here', 'here']);
  });
});

describe.concurrent('what is taken out is what is said', () => {
  it('a file another map still names is not one to delete', async () => {
    const other = 'server-copy/mpmissions/other.island/cfgeconomycore.xml'; const s = await studio(); await s.save(load(GEAR)); await copied(s); s.write(other, core(...ce(`../demo.island/${FOLDER}`, FILE))); s.commit(); await s.save(drop([FOLDER, FILE]));
    const found = await stops(s); expect(found).toEqual([['one-map', expect.stringContaining('other.island')], ['loot-lines', expect.stringContaining(`${other}: It has a line that Studio cannot make out: ../demo.island/${FOLDER}/${FILE}. It starts with a slash or a drive, or leads out of the folder of the map. It may name a file on the list to delete.`)]]);
  });
  it('a file with two lines: the proposal counts the lines', async () => {
    const s = await studio({ [CORE]: core(...ce(FOLDER, FILE, FILE)) }); const p = await s.ask(drop([FOLDER, FILE])); expect(p.preview.list.change).toBe('1 loot file fewer, 2 lines'); await s.approve(p); expect(s.text(CORE)).not.toContain('<file ');
    const t = await studio({ [CORE]: core(...ce(FOLDER, FILE, FILE), `<ce folder="${FOLDER}"><file name="${FILE}" Type="types"/></ce>`) }); const q = await t.ask(drop([FOLDER, FILE])); expect(q.preview.list.change).toBe('2 lines fewer'); await t.approve(q); expect(t.text(CORE).match(/<file /g)).toHaveLength(1);
  });
});

describe.concurrent('F-572: any settings file that the ignore rules hide, not only a loot file', () => {
  const BOX = 'server-copy/mods/storage_box'; const market = JSON.stringify({ m_Version: 12, DisplayName: 'x', Icon: 'Deliver', Color: 'FBFCFEFF', IsExchange: 0, InitStockPercent: 75, Items: [] }, null, 4);
  it.each<[string, string, string]>([['a Market file', `${BOX}/Market/Rifles.json`, market], ['a loot file', `${BOX}/types.xml`, types(type('Box', 3, 1))], ['a settings file', `${BOX}/config.json`, '{"a":1}']])('Export stops and names %s', async (_, path, text) => {
    const s = await studio({ '.gitignore': GITIGNORE }); s.write(path, text); const now = await state(s); expect(now.blocked).toBe(true); expect(now.checks.filter((c: any) => c.level === 'fix').flatMap((c: any) => c.items.map((i: any) => i.path))).toEqual([path]);
  });
  it('what the running server keeps for itself is no settings file', async () => {
    const s = await studio({ '.gitignore': GITIGNORE }); s.write(`${M}/storage_1/data/types.xml`, '<types/>'); expect((await state(s)).blocked).toBe(false);
  });
  it('a change to one is refused with the reason before anything is written; once Git holds the file it is saved', async () => {
    const s = await studio({ '.gitignore': GITIGNORE }); const path = `${BOX}/types.xml`, text = types(type('Box', 3, 1)); s.write(path, text);
    const p = await s.ask({ kind: 'types', file: path, name: 'Box', nominal: 9 }); await s.post(`/api/proposals/${p.id}/approve`, { revision: p.revision }); const no = await s.post('/api/batches', { proposalIds: [p.id] });
    expect(no.body.error).toEqual({ code: 'bad-path', message: `Git was told to ignore ${path}, so Studio could not keep a backup of it. ${WHY_IGNORED} Nothing was changed. Ask Claude, or someone who can help with your saved files.` }); expect(s.text(path)).toBe(text);
    s.repo.git('add', '-f', '--', path); s.repo.git('commit', '-q', '-m', 'held'); expect((await s.post('/api/batches', { proposalIds: [p.id] })).status).toBe(201); expect(s.text(path)).toContain('<nominal>9</nominal>'); expect((await state(s)).blocked).toBe(false);
  });
});

describe.concurrent('one answer to what counts as a map, and to which files Studio reads (Codex, the second run of 28 December)', () => {
  const LIMITS = 'cfglimitsdefinition.xml', EXAMPLE = 'server-copy/mods/Example/map';
  it.each(['', '/mpmissions/demo.island'])("a mod's example of a map is no map%s: without the map's own list nothing is worked out, and with it the example does not get in the way (X-2)", async (deep) => {
    const s = await studio(); const at = EXAMPLE + deep; const limits = s.text(`${M}/${LIMITS}`); s.write(`${at}/${LIMITS}`, limits); s.write(`${at}/cfgeconomycore.xml`, core()); s.commit(); expect((await s.loot()).mission).toBe(M); expect((await s.get('/api/sorting')).status).toBe(200);
    await s.save(load(GEAR)); expect(s.text(CORE)).toBe(core(...ce(FOLDER, FILE))); expect(s.text(`${at}/cfgeconomycore.xml`)).toBe(core()); expect(list(await state(s))).toContainEqual([AT, 'new', GEAR]);
    gone(s, `${M}/${LIMITS}`); s.commit(); const r = await s.get('/api/loot'); expect([r.status, r.body.error.code]).toEqual([422, 'no-limits']); expect(r.body.error.message).toContain(`The one in ${at} came with a mod, and the game does not read it. Leave your files as they are: do not move, copy or delete anything, here or on your server, and do not go back in History. Ask Claude, or someone who can help with your saved files.`); expect((await s.refused(load('server-copy/mods/Twin/types.xml'))).code).toBe('no-limits');
  });
  it.each(['mods/battleye', 'mods/Demo Cars/BattlEye', 'mods/storage_box', 'mpmissions/demo.island/extra/battleye', 'mpmissions/demo.island/extra/storage_1'])('a loot file in %s, which Git passes over: Studio reads it, so Export names it (X-3)', async (folder) => {
    const s = await studio({ '.gitignore': GITIGNORE }); await s.save(load(GEAR)); await copied(s); const path = `server-copy/${folder}/types.xml`; s.write(path, types(type('New'))); expect((await s.loot()).files.map((f: any) => f.path)).toContain(path); expect(JSON.stringify(await stops(s))).toContain(path);
  });
  it.each(['mpmissions/demo.island/storage_1', 'battleye', 'profiles/BattlEye/Extra'])('what the running server keeps for itself in %s is not read anywhere, and Export says nothing about it (X-3)', async (folder) => {
    const s = await studio({ '.gitignore': GITIGNORE }); await s.save(load(GEAR)); await copied(s); const path = `server-copy/${folder}/types.xml`; s.write(path, types(type('New'))); expect((await s.loot()).files.map((f: any) => f.path)).not.toContain(path); const now = await state(s); expect([now.blocked, now.files]).toEqual([false, []]); expect(JSON.stringify(now)).not.toContain(path);
  });
  it('the map file with the zones is no settings file, but Studio reads it: so Export names it when Git passes over it, and not the example of a mod', async () => {
    const s = await studio({ '.gitignore': `${GITIGNORE}*.map\n` }); await s.save(load(GEAR)); await copied(s); s.write('server-copy/mods/Example/areaflags.map', 'x'); expect((await state(s)).blocked).toBe(false); s.write(`${M}/areaflags.map`, 'x'); expect(await stops(s)).toEqual([['outside', expect.stringContaining(`${M}/areaflags.map: Git was told to ignore this file`)]]);
  });
  it('what stands only in the loot file of another map has no entry on this one, and that file is called by its map and never ticked for him (F-621)', async () => {
    const two = 'server-copy/mpmissions/other.island/db/types.xml'; const s = await withFacts({ [two]: types(type('TW_Crowbar_Red')) }); const row = async () => (await s.loot()).files.find((f: any) => f.path === two); expect(await row()).toMatchObject({ mod: 'other.island', status: 'look', otherMap: true });
    const red = async () => (await s.get('/api/loot/items')).body.from.flatMap((f: any) => f.families.flatMap((x: any) => x.names)).includes('TW_Crowbar_Red'); expect(await red()).toBe(true); expect((await s.ask(add(like(['TW_Crowbar_Red'])))).preview.list.added).toBe(1);
    await s.save(load(two)); expect((await row()).status).toBe('loaded'); expect(await red()).toBe(false); expect((await s.refused(add(like(['TW_Crowbar_Red'])))).message).toContain('has an entry already'); // the game reads it now
  });
  it("Studio's own records cannot be read for a moment: Loot files says that it does not know, never that he approved nothing, and gives no way to take the line out (F-631)", async () => {
    const s = await studio(); await s.save(load(GEAR)); const [name] = readdirSync(s.full('studio/ledger')).filter((f) => f.endsWith('.json')); const record = `studio/ledger/${name}`, was = s.text(record); const see = async () => { const l = await s.loot(); return [l.lines.map((x: any) => [x.how, x.could, x.canStop]), l.files.find((f: any) => f.path === GEAR)]; };
    expect((await see())[0]).toEqual([['planned', [], true]]); s.write(record, '{'); const [lines, f] = await see(); expect(lines).toEqual([['no records', [GEAR], false]]); expect(f).toMatchObject({ status: 'no place', line: null }); expect(f.why).toContain('Studio cannot read its own records just now, so it does not know whether you approved this file'); expect(f.why).not.toMatch(/no note|Stop reading/);
    expect((await s.refused(load(CARS))).code).toBe('history-unavailable'); expect((await s.get('/api/export')).status).toBe(503); // nothing is added or copied while nobody knows what is read
    s.write(record, was); expect((await see())[0]).toEqual([['planned', [], true]]); expect((await state(s)).blocked).toBe(false);
  });
  it('and it says so for the whole answer, also when no line needs a note: a file he had stopped is not one like any other then (L-N33)', async () => {
    const s = await studio(); await s.save(load(GEAR)); await s.save(drop(['mod_loot/Demo_Gear_xdc002a93', 'gear_types.xml'])); const all = readdirSync(s.full('studio/ledger')).filter((f) => f.endsWith('.json')).sort(); const record = `studio/ledger/${all.at(-1)}`, was = s.text(record); const see = async () => { const l = await s.loot(); return [l.unread, l.files.find((f: any) => f.path === GEAR).stopped]; };
    expect(await see()).toEqual([null, true]); s.write(record, '{'); expect(await see()).toEqual([expect.stringContaining('cannot be read'), false]); s.write(record, was); expect(await see()).toEqual([null, true]);
  });
  it("the whole loot file of a map in a mod's example is never ticked for him, and its items count as without an entry; a file of the mod's own beside it is like any other (F-630)", async () => {
    const map = 'server-copy/mods/Example/mpmissions/dayz.example/db/types.xml', loose = 'server-copy/mods/Example/dayz.example/db/types.xml', own = 'server-copy/mods/Example/mpmissions/dayz.example/ce/example_types.xml', plain = 'server-copy/mods/Plain/db/types.xml';
    const s = await withFacts({ [map]: types(type('TW_Crowbar_Red')), [loose]: types(type('E_Two')), [own]: types(type('E_Own')), [plain]: types(type('P_One')) }); const of = new Map((await s.loot()).files.map((f: any) => [f.path, [f.mod, f.status, f.otherMap ?? false]]));
    expect([map, loose, own, plain].map((p) => of.get(p))).toEqual([['Example', 'look', true], ['Example', 'look', true], ['Example', 'ready', false], ['Plain', 'ready', false]]);
    const without = async () => (await s.get('/api/loot/items')).body.from.flatMap((x: any) => x.families.flatMap((y: any) => y.names)); expect(await without()).toContain('TW_Crowbar_Red'); await s.save(load(map)); expect(await without()).not.toContain('TW_Crowbar_Red');
  });
  it('a damaged cfgeconomycore.xml of another map that can name a file of this one: that file is not asked to be deleted (X-7)', async () => {
    const other = 'server-copy/mpmissions/other.island/cfgeconomycore.xml'; const bad = (...l: string[]) => core(...l).replace('</classes>', '');
    for (const [text, stop] of [[bad(...ce(`../demo.island/${FOLDER}`, FILE)), true], [bad(...ce('own', FILE)), false], [bad(), false]] as const) {
      const s = await studio(); await s.save(load(GEAR)); await copied(s); s.write(other, text); s.commit(); await s.save(drop([FOLDER, FILE])); const now = await state(s); expect(now.blocked).toBe(true); expect((await stops(s)).filter(([id]) => id === 'one-map')).toHaveLength(1); expect(!!found(now).find((c: any) => c.id === 'loot-lines')).toBe(stop); if (stop) expect(found(now).find((c: any) => c.id === 'loot-lines').items).toEqual([expect.objectContaining({ path: other, also: [AT] })]);
    }
  });
  it.each([['one', 1], ['every', Infinity]])('a file with two kinds of line ending in %s line: Loot files says the same as Export, and changes nothing (X-9)', async (_, n) => {
    const s = await studio(); await s.save(load(GEAR)); let i = 0; s.write(CORE, s.text(CORE).split('\n').map((l, k, all) => (k < all.length - 1 ? l + (i++ < n && k < all.length - 2 ? '\r\n' : '\n') : l)).join('')); s.commit(); const now = await s.loot();
    expect(now.core).toMatchObject({ known: true, problem: expect.stringContaining('read-only') }); expect(await oneLine(s)).toEqual([['planned', GEAR, []]]); expect(now.files.find((f: any) => f.path === GEAR).status).toBe('loaded'); expect(list(await state(s))).toContainEqual([AT, 'new', GEAR]);
    expect((await s.refused(drop([FOLDER, FILE]))).code).toBe('no-economy-core'); expect((await s.refused(load('server-copy/mods/Twin/types.xml'))).code).toBe('no-economy-core');
  });
});
