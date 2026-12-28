// Which loot file belongs at a place on the server, and whether that is certain: one answer for the Loot files screen, the proposals, Export and the files to delete (docs/records/milestone-2/loot-files.md, R-7 to R-10;
// Codex, 28 December, X-1 to X-4, X-10, X-12 and X-14). Where it is not certain Export stops and names the file (the owner's yes of 28 December). Made-up files, through the real service.
import { describe, it, expect } from 'vitest';
import { cpSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { WHY_IGNORED } from '@studio/core';
import { GITIGNORE } from '../src/setup/data-folder';
import { add, CARS, ce, CORE, core, drop, GEAR, like, load, M, MADE, studio as withFacts, type, types } from './m2-loot-rig';

type S = Awaited<ReturnType<typeof withFacts>>;
const studio = (files: Record<string, string> = {}) => withFacts(files, { facts: false });
const NEW = 'server-copy/mpmissions/new.island'; const FOLDER = 'mod_loot/Demo_Gear', FILE = 'gear_types.xml', AT = `${M}/${FOLDER}/${FILE}`, SWAP = `server-copy/mods/Demo-Gear/${FILE}`;
const state = async (s: S) => { const r = await s.get('/api/export'); expect(r.status, JSON.stringify(r.body)).toBe(200); return r.body; };
const list = (now: any) => now.files.map((f: any) => [f.path, f.change, f.source]);
/** What stops the Export. No folder is made then, and it never says that nothing has changed. */
const stops = async (s: S): Promise<[string, string][]> => { const now = await state(s); expect(now.blocked).toBe(true); const r = await s.post('/api/export', { token: now.token }); expect([r.status, r.body.error.code]).toEqual([409, 'export-blocked']); return now.checks.filter((c: any) => c.level === 'fix').flatMap((c: any) => c.items.map((i: any) => [c.id, `${i.path}: ${i.detail}`])); };
const copied = async (s: S) => { const now = await state(s); expect(now.checks.filter((c: any) => c.level === 'fix')).toEqual([]); const r = await s.post('/api/export', { token: now.token }); expect(r.status, JSON.stringify(r.body)).toBe(201); expect((await s.post('/api/export/copied', { id: r.body.latest.id })).status).toBe(200); return s.text(`studio/export/${r.body.latest.id}/${AT.replace('server-copy/', '')}`); };
const gone = (s: S, path: string) => rmSync(s.full(path), { recursive: true, maxRetries: 10, retryDelay: 100 });
const oneLine = async (s: S) => (await s.loot()).lines.map((l: any) => [l.how, l.path, l.could, l.was]);

describe('a place stays with the file its line was approved for', () => {
  it('a mod that is swapped for another whose name gives the same place: the screen says so, no proposal takes it, and Export stops until he has chosen', async () => {
    const s = await studio(); await s.save(load(GEAR)); await copied(s); gone(s, GEAR); s.write(SWAP, types(type('Unrelated')));
    // before he saves it in Git, and after: the same answer
    for (const save of [() => {}, () => s.commit()]) {
      save(); expect(await oneLine(s)).toEqual([['unclear', null, [SWAP], GEAR]]); const f = (await s.loot()).files.find((x: any) => x.path === SWAP); expect(f).toMatchObject({ status: 'no place', line: null, why: expect.stringContaining(`that line was for another file: ${GEAR}`) });
      expect((await s.refused(load(SWAP))).message).toContain('press "Stop reading it" at that line'); expect((await stops(s)).filter(([id]) => id === 'loot-lines')).toEqual([['loot-lines', expect.stringMatching(new RegExp(`^${CORE}: It makes the game read ${FOLDER}/${FILE}, and that line was for ${GEAR}\\. Another file would take its place now: ${SWAP}\\.`))]]);
    }
    expect(list(await state(s)).filter(([p]: string[]) => p === AT)).toEqual([[AT, 'delete', undefined]]); // shown as "Look first" because the line names it
    expect((await state(s)).checks.find((c: any) => c.id === 'loot-lines').items[0].also).toEqual([AT, SWAP]);
    // the way out that the words name
    await s.save(drop([FOLDER, FILE])); await s.save(load(SWAP)); expect(await oneLine(s)).toEqual([['planned', SWAP, [], undefined]]); expect(list(await state(s))).toContainEqual([AT, 'replace', SWAP]); expect(await copied(s)).toBe(s.text(SWAP));
    await s.save({ kind: 'types', file: SWAP, name: 'Unrelated', nominal: 3 }); expect((await state(s)).blocked).toBe(false); expect(await copied(s)).toBe(s.text(SWAP));
  });
  it('also when nothing was exported in between, when the swap took more than one save, and when the first file comes back', async () => {
    const s = await studio(); await s.save(load(GEAR)); const was = s.text(GEAR); gone(s, GEAR); s.commit(); s.write(SWAP, types(type('Unrelated'))); s.commit(); await s.save({ kind: 'types', file: CARS, name: 'DC_Wheel', nominal: 2 }); expect(await stops(s)).toEqual([['loot-lines', expect.stringContaining(`that line was for ${GEAR}.`)]]);
    gone(s, SWAP); s.write(GEAR, was); s.commit(); expect(await oneLine(s)).toEqual([['planned', GEAR, [], undefined]]); expect((await state(s)).blocked).toBe(false);
  });
  it("a file that lay in the place itself is gone, and the mod's would take over: a line nobody approved in Studio counts as well", async () => {
    const s = await studio({ [CORE]: core(...ce(FOLDER, FILE)), [AT]: types(type('Mine')) }); await s.save({ kind: 'types', file: AT, name: 'Mine', nominal: 4 }); await copied(s); gone(s, AT); s.commit();
    expect(await stops(s)).toEqual([['loot-lines', expect.stringContaining(`that line was for ${AT}. Another file would take its place now: ${GEAR}.`)]]); expect(await oneLine(s)).toEqual([['unclear', null, [GEAR], AT]]);
  });
  it("a file he puts in the place himself goes before the mod's; when he takes it away again, Studio asks", async () => {
    const s = await studio(); await s.save(load(GEAR)); await copied(s); s.write(AT, types(type('His'))); s.commit(); expect(await copied(s)).toBe(s.text(AT)); gone(s, AT); s.commit(); expect(await stops(s)).toEqual([['loot-lines', expect.stringContaining(`that line was for ${AT}.`)]]);
  });
  it('other capitals make no other file, a damaged cfgeconomycore.xml in between forgets nothing, and a line that came before its file is for the first file there', async () => {
    const s = await studio(); await s.save(load(GEAR)); const good = s.text(CORE), was = s.text(GEAR); s.write(CORE, good.replace('</classes>', '')); s.commit(); s.write(CORE, good); gone(s, GEAR); s.write(SWAP, was); s.commit(); expect(await oneLine(s)).toEqual([['unclear', null, [SWAP], GEAR]]);
    gone(s, SWAP); gone(s, GEAR.slice(0, GEAR.lastIndexOf('/'))); s.commit(); const small = GEAR.replace('Demo Gear', 'demo gear'); s.write(small, was); s.commit(); expect(await oneLine(s)).toEqual([['planned', small, [], undefined]]);
    const t = await studio({ [CORE]: core(...ce('mod_loot/Late', 'types.xml')) }); expect(await oneLine(t)).toEqual([['missing', null, [], undefined]]); const late = 'server-copy/mods/Late/types.xml'; t.write(late, types(type('L_One'))); t.commit(); expect(await oneLine(t)).toEqual([['planned', late, [], undefined]]);
    gone(t, late); t.write('server-copy/mods/Late!/types.xml', types(type('L_Two'))); t.commit(); expect(await oneLine(t)).toEqual([['unclear', null, ['server-copy/mods/Late!/types.xml'], late]]);
  });
  it.each<[string, (s: S) => void]>([
    ['gets another name', (s) => { renameSync(s.full(M), s.full(NEW)); s.commit(); }], ['goes and comes back under another name', (s) => { renameSync(s.full(M), join(s.repo.root, 'aside')); s.commit(); renameSync(join(s.repo.root, 'aside'), s.full(NEW)); s.commit(); }],
    ['is copied', (s) => { cpSync(s.full(M), s.full(NEW), { recursive: true }); s.commit(); }], ['gets other capitals', (s) => { s.repo.git('mv', M, `${M}_x`); s.repo.git('mv', `${M}_x`, M.replace('demo', 'Demo')); s.repo.git('commit', '-q', '-m', 'capitals'); }],
  ])('the folder of the map %s: its lines are still for the same files (fresh review of 28 December)', async (_, move) => {
    for (const first of [true, false]) { const s = await studio(); await s.save(load(GEAR)); const swap = () => { gone(s, GEAR); s.write(SWAP, types(type('Unrelated'))); s.commit(); }; if (first) swap(); move(s); if (!first) swap(); const said = await stops(s); expect(said.length).toBeGreaterThan(0); for (const [id, text] of said) expect([id, text]).toEqual(['loot-lines', expect.stringContaining(`that line was for ${GEAR}. Another file would take its place now: ${SWAP}`)]); }
  });
  it.each<[string, (s: S) => void]>([
    ['with nothing else in the other one', () => {}], ['also when cfgeconomycore.xml changed in both', (s) => s.write(CORE, s.text(CORE).replace('<economycore>', '<economycore>\n\t<!-- his -->'))], ['also when an example that a mod brings changed', (s) => s.write('server-copy/mods/Demo Cars/cfgeconomycore.xml', '<economycore/>')],
  ])('the line and the swap were made in another branch, and joined by hand, %s', async (_, meanwhile) => {
    const s = await studio(); await s.save({ kind: 'types', file: CARS, name: 'DC_Wheel', nominal: 5 }); const main = s.repo.git('rev-parse', '--abbrev-ref', 'HEAD').trim(); s.repo.git('checkout', '-q', '-b', 'side'); s.write(CORE, core(...ce(FOLDER, FILE))); s.commit(); gone(s, GEAR); s.write(SWAP, types(type('Unrelated'))); s.commit();
    s.repo.git('checkout', '-q', main); s.write('note.txt', 'x'); meanwhile(s); s.commit(); s.repo.git('merge', '-q', '--no-ff', '-m', 'joined', 'side'); expect(await oneLine(s)).toEqual([['unclear', null, [SWAP], GEAR]]); await stops(s);
  });
  it('joined by hand while the folder of the map was away in the first of the two branches', async () => {
    const s = await studio(); await s.save(load(GEAR)); const main = s.repo.git('rev-parse', '--abbrev-ref', 'HEAD').trim(); s.repo.git('checkout', '-q', '-b', 'side'); gone(s, GEAR); s.write(SWAP, types(type('Unrelated'))); s.commit();
    s.repo.git('checkout', '-q', main); s.repo.git('rm', '-r', '-q', M); s.commit(); try { s.repo.git('merge', '-q', '--no-ff', '-m', 'joined', 'side'); } catch { /* both sides changed something */ } s.repo.git('checkout', 'side', '--', M); s.commit(); expect(await oneLine(s)).toEqual([['unclear', null, [SWAP], GEAR]]); await stops(s);
  });
  it('joined by hand, and everything taken from the other branch: what this one did is still followed', async () => {
    const s = await studio(); await s.save(load(GEAR)); const main = s.repo.git('rev-parse', '--abbrev-ref', 'HEAD').trim(); s.repo.git('checkout', '-q', '-b', 'side'); gone(s, GEAR); s.write(SWAP, types(type('Unrelated'))); s.commit();
    s.repo.git('checkout', '-q', main); s.write('server-copy/his.txt', 'x'); s.commit(); s.repo.git('merge', '-q', '--no-ff', '--no-commit', '-s', 'ours', 'side'); s.repo.git('rm', '-q', '-r', 'server-copy'); s.repo.git('checkout', 'side', '--', '.'); s.repo.git('commit', '-q', '-m', 'joined'); expect(await oneLine(s)).toEqual([['unclear', null, [SWAP], GEAR]]); await stops(s);
  });
  it('two maps, and the folder of one is away for a moment while the mod is swapped', async () => {
    const s = await studio(); const other = 'server-copy/mpmissions/other.island'; s.write(`${other}/cfgeconomycore.xml`, core()); s.commit(); await s.save({ kind: 'types', file: CARS, name: 'DC_Wheel', nominal: 5 }); s.write(CORE, core(...ce(FOLDER, FILE))); s.commit();
    renameSync(s.full(M), join(s.repo.root, 'aside')); s.commit(); renameSync(join(s.repo.root, 'aside'), s.full(NEW)); gone(s, GEAR); s.write(SWAP, types(type('Unrelated'))); s.commit(); expect(JSON.stringify(await stops(s))).toContain(`that line was for ${GEAR}.`);
  });
  it.each([['log.follow', 'true'], ['log.showRoot', 'false'], ['log.showSignature', 'true'], ['diff.renames', 'copies'], ['log.date', 'relative']])("the owner's own Git setting %s=%s changes nothing", async (name, value) => {
    const s = await studio(); await s.save(load(GEAR)); s.repo.git('config', name, value); s.write('note.txt', 'x'); s.commit(); expect(await oneLine(s)).toEqual([['planned', GEAR, [], undefined]]); expect((await state(s)).blocked).toBe(false); gone(s, GEAR); s.write(SWAP, types(type('Unrelated'))); s.commit(); expect(await oneLine(s)).toEqual([['unclear', null, [SWAP], GEAR]]); await stops(s);
  });
  it('the saved point that a restore went back to is gone from Git: Studio looks from each moment it can have been', async () => {
    const s = await studio(); await s.save(load(GEAR)); gone(s, GEAR); s.write(SWAP, types(type('Unrelated'))); s.commit(); const before = await oneLine(s); const stop = await s.save(drop([FOLDER, FILE])); await s.save(load(SWAP)); await s.restore(stop); expect(await oneLine(s)).toEqual(before);
    s.repo.git('tag', '-d', `studio/${stop}-before`); s.write('note.txt', 'x'); s.commit(); expect(await oneLine(s)).toEqual(before); await stops(s);
  });
  it('a restore brings back what a line was for as well (F-575)', async () => {
    const s = await studio(); await s.save(load(GEAR)); await copied(s); gone(s, GEAR); s.write(SWAP, types(type('Unrelated'))); s.commit(); const before = await oneLine(s); expect(before).toEqual([['unclear', null, [SWAP], GEAR]]); await stops(s);
    const stop = await s.save(drop([FOLDER, FILE])); await s.save(load(SWAP)); expect((await state(s)).blocked).toBe(false); await s.restore(stop); expect(await oneLine(s)).toEqual(before); await stops(s);
    await s.save(drop([FOLDER, FILE])); const again = await s.save(load(SWAP)); expect((await state(s)).blocked).toBe(false); await s.save({ kind: 'types', file: SWAP, name: 'Unrelated', nominal: 9 }); await s.restore(again); expect(await oneLine(s)).toEqual([]); await s.save(load(SWAP)); expect(await oneLine(s)).toEqual([['planned', SWAP, [], undefined]]); // a second restore, further on
  });
});

describe('the files on the disk and those in Git must give the same answer', () => {
  const box = (name: string) => `server-copy/mods/${name}/${FILE}`;
  it('a file that Git passes over lies in the place of a mod: never "nothing has changed"', async () => {
    const mod = box('Storage-Box'), there = `${M}/mod_loot/storage_box/${FILE}`; const s = await studio({ '.gitignore': GITIGNORE, [mod]: types(type('A')) }); await s.save(load(mod)); expect((await state(s)).blocked).toBe(false);
    const now = await state(s); const r = await s.post('/api/export', { token: now.token }); await s.post('/api/export/copied', { id: r.body.latest.id }); expect((await state(s)).files).toEqual([]); s.write(there, types(type('B')));
    expect(await oneLine(s)).toEqual([['unclear', null, [there, mod], undefined]]); expect(await stops(s)).toEqual([['loot-lines', expect.stringContaining('that file is not saved in Git, so it would not be copied. Delete it from your working copy if you do not need it, and Export puts the mod\'s own file there.')]]);
    expect((await state(s)).checks.some((c: any) => c.id === 'outside')).toBe(false); // nor "Nothing was changed outside Studio"
    gone(s, there); expect(await oneLine(s)).toEqual([['planned', mod, [], undefined]]); expect((await state(s)).blocked).toBe(false);
  });
  it('a second mod for the place that Git passes over: unclear on the screen and in Export, whether the line went to the server before or not', async () => {
    const mod = box('storage-box'), other = box('storage_box'); for (const before of [false, true]) {
      const s = await studio({ '.gitignore': GITIGNORE, [mod]: types(type('A')) }); await s.save(load(mod)); if (before) { const r = await s.post('/api/export', { token: (await state(s)).token }); await s.post('/api/export/copied', { id: r.body.latest.id }); } s.write(other, types(type('B')));
      expect(await oneLine(s)).toEqual([['unclear', null, [mod, other], undefined]]); expect(await stops(s)).toEqual([['loot-lines', expect.stringContaining(`that is the place of more than one file: ${mod} and ${other}.`)]]);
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
    const path = box('storage_box'); const s = await studio({ '.gitignore': GITIGNORE }); s.write(path, types(type('A'))); expect((await s.loot()).files.find((f: any) => f.path === path)).toMatchObject({ status: 'no place', passed: true, why: expect.stringMatching(/^Git was told to ignore this file, so Studio cannot save it or copy it to your server\. Usually a folder/) });
    expect((await s.refused(load(path))).message).toContain('Git was told to ignore this file'); // F-576: the line would be for a file Studio has no trace of
  });
  it('a file that only looks the same to Git is on no list, and still never called unchanged', async () => {
    const s = await studio({ [GEAR]: types(type('Hat')).replaceAll('\r\n', '\n') }); s.repo.write('.git/info/attributes', 'gear_types.xml text eol=lf\n'); await s.save(load(GEAR)); await copied(s); s.write(GEAR, s.text(GEAR).replaceAll('\n', '\r\n')); s.repo.git('add', '--renormalize', '.');
    expect((await state(s)).files).toEqual([]); expect(await stops(s)).toEqual([['other-bytes', expect.stringContaining(`${GEAR}: The copy of this file in Git is not the same as the file itself.`)]]);
    expect((await state(s)).checks.some((c: any) => c.id === 'outside')).toBe(false); // no "Nothing was changed outside Studio" beside it
  });
});

describe('a place in the folder mod_loot is for loot and nothing else', () => {
  const both = (folder: string, file: string) => `<ce folder="${folder}"><file name="${file}" type="types"/><file name="${file}" type="events"/></ce>`;
  it("Studio's own file: no new entries while a line names its place as events, and Export stops when the file is there", async () => {
    const line = both('mod_loot/Added_by_Studio', 'added_types.xml'); const s = await withFacts({ [CORE]: core(line) }); expect((await s.refused(add(like(['TW_Crowbar_Red'])))).message).toContain('names mod_loot/Added_by_Studio/added_types.xml, the place of Studio\'s own loot file, as "events"'); expect((await s.loot()).lines.map((l: any) => l.how)).toEqual(['other kind', 'other kind']);
    const t = await withFacts(); await t.save(add(like(['TW_Crowbar_Red']))); await t.post('/api/export', { token: (await state(t)).token }).then((r) => t.post('/api/export/copied', { id: r.body.latest.id })); t.write(CORE, core(line)); t.commit();
    expect(await stops(t)).toEqual([['loot-lines', expect.stringContaining('It has a line for mod_loot/Added_by_Studio/added_types.xml that says "events".')]]); expect((await t.refused(add(like(['TW_Crowbar_Blue'])))).message).toContain('as "events"'); expect((await t.loot()).files.find((f: any) => f.path === MADE)).toMatchObject({ status: 'no place', line: null });
  });
  it('a file somebody put there; a file elsewhere in the mission folder is his own affair', async () => {
    const s = await studio({ [CORE]: core(both(FOLDER, FILE)), [AT]: types(type('Mine')) }); expect(await stops(s)).toEqual([['loot-lines', expect.stringContaining('that says "events"')]]); const his = `${M}/his/my_types.xml`; const t = await studio({ [CORE]: core(both('his', 'my_types.xml')), [his]: types(type('Mine')) }); expect((await state(t)).blocked).toBe(false); expect((await t.loot()).lines.map((l: any) => l.how)).toEqual(['here', 'here']);
  });
});

describe('what is taken out is what is said', () => {
  it('a file another map still names is not one to delete', async () => {
    const other = 'server-copy/mpmissions/other.island/cfgeconomycore.xml'; const s = await studio({ [other]: core(...ce(`../demo.island/${FOLDER}`, FILE)) }); await s.save(load(GEAR)); await copied(s); await s.save(drop([FOLDER, FILE]));
    const found = await stops(s); expect(found).toEqual([['loot-lines', expect.stringContaining(`${other}: It has a line that Studio cannot make out: ../demo.island/${FOLDER}/${FILE}. It may name a file on the list to delete.`)]]);
  });
  it('a file with two lines: the proposal counts the lines', async () => {
    const s = await studio({ [CORE]: core(...ce(FOLDER, FILE, FILE)) }); const p = await s.ask(drop([FOLDER, FILE])); expect(p.preview.list.change).toBe('1 loot file fewer, 2 lines'); await s.approve(p); expect(s.text(CORE)).not.toContain('<file ');
    const t = await studio({ [CORE]: core(...ce(FOLDER, FILE, FILE), `<ce folder="${FOLDER}"><file name="${FILE}" Type="types"/></ce>`) }); const q = await t.ask(drop([FOLDER, FILE])); expect(q.preview.list.change).toBe('2 lines fewer'); await t.approve(q); expect(t.text(CORE).match(/<file /g)).toHaveLength(1);
  });
});

describe('F-572: any settings file that the ignore rules hide, not only a loot file', () => {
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
    expect(no.body.error).toEqual({ code: 'bad-path', message: `Git was told to ignore ${path}, so Studio could not keep a backup of it. ${WHY_IGNORED} Then make the change again. Nothing was changed.` }); expect(s.text(path)).toBe(text);
    s.repo.git('add', '-f', '--', path); s.repo.git('commit', '-q', '-m', 'held'); expect((await s.post('/api/batches', { proposalIds: [p.id] })).status).toBe(201); expect(s.text(path)).toContain('<nominal>9</nominal>'); expect((await state(s)).blocked).toBe(false);
  });
});
