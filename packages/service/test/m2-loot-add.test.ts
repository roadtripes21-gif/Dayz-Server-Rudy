// Entries for items that have none, in a loot file of Studio's own, through the real service. Made-up items (m2-loot-rig.ts).
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { checkNewFile } from '../src/batch/batch';
import { numbers } from './m2-stock-rig';
import { add, CARS, ce, core, CORE, drop, FILES, GEAR, like, load, M, MADE, OWN, studio, type, types, runTogether } from './m2-loot-rig';

const RED = 'TW_Crowbar_Red', BLUE = 'TW_Crowbar_Blue', SAW = 'TW_Hacksaw';
const LINE = core(...ce('mod_loot/Added_by_Studio', 'added_types.xml'));

runTogether();
describe.concurrent('GET /api/loot/items', () => {
  const rows = (body: any) => body.from.flatMap((f: any) => f.families); const of = (body: any, name: string) => rows(body).find((x: any) => x.names.includes(name));
  it('lists what a player can carry and no loot file has, by where it comes from, with the item of the map each family is like', async () => {
    const { status, body } = await (await studio()).get('/api/loot/items'); expect(status).toBe(200); expect(body).toMatchObject({ facts: { ok: true }, unread: [], problem: null, own: 'mod_loot/Added_by_Studio/added_types.xml', ownRead: false, categories: ['weapons', 'clothes', 'tools'], tiers: ['Tier1', 'Tier2'], zones: ['Tier1', 'Tier2'] });
    expect(body.from.map((f: any) => [f.from, f.game, f.mod, f.items, f.families.length])).toEqual([['@Tools', false, 'Twin', 3, 2]]);
    expect(of(body, RED)).toMatchObject({ names: expect.arrayContaining([RED, BLUE]), like: 'Crowbar', category: 'tools', tiers: ['Tier1'], sure: 'low' }); expect(of(body, SAW)).toMatchObject({ names: [SAW], like: 'Hacksaw', category: 'tools', tiers: ['Tier2'] });
    expect(body.map).toEqual([{ name: 'Crowbar', category: 'tools', tiers: ['Tier1'], usages: ['Town'], lifetime: 3600, nominal: 10, marked: false }, { name: 'Hacksaw', category: 'tools', tiers: ['Tier2'], usages: ['Town'], lifetime: 3600, nominal: 8, marked: false }, { name: 'Log', category: 'tools', tiers: ['Tier1'], usages: ['Town'], lifetime: 3600, nominal: 3, marked: false }]);
  });
  it('names no item of the map when the closest one is nothing like it, however sure it is of the category, and tells the folders of the game from a mod', async () => {
    const pbo = (patch: string, item: string) => `class CfgPatches { class ${patch} { requiredAddons[] = {"Game_Gear"}; }; }; class CfgVehicles { class Inventory_Base; class ${item}: Inventory_Base { scope = 2; itemSize[] = {10, 10}; weight = 90000; }; };`;
    const s = await studio({}, { mods: { '@Walls/addons/w.pbo': pbo('W', 'WL_Hammer'), '1234567/addons/n.pbo': pbo('N', 'NN_Anvil'), 'winter/addons/i.pbo': pbo('I', 'WI_Sled') } }); const { body } = await s.get('/api/loot/items');
    expect(of(body, 'WL_Hammer')).toMatchObject({ like: null, sure: 'unknown' }); expect(of(body, RED).like).toBe('Crowbar');
    expect(body.from.map((f: any) => [f.from, f.game, f.mod]).sort()).toEqual([['1234567', false, null], ['@Tools', false, 'Twin'], ['@Walls', false, null], ['winter', true, null]]);
  });
  it('says so when there is no item facts file, when a loot file cannot be read, and when there is nothing to write an entry like', async () => {
    const s = await studio({ 'server-copy/mods/Broken/types.xml': '<types>' }, { facts: false }); const { body } = await s.get('/api/loot/items'); expect(body.facts).toEqual({ ok: false, message: expect.stringContaining('no item facts file') }); expect(body.from).toEqual([]); expect(body.unread).toEqual([{ path: 'server-copy/mods/Broken/types.xml', message: expect.any(String) }]);
    expect((await s.refused(add(like([RED])))).code).toBe('no-facts'); s.write(OWN, '<types>'); expect((await s.get('/api/loot/items')).body.problem).toMatch(/db\/types\.xml cannot be read, so there is no entry/); s.write(OWN, FILES[OWN]!); rmSync(s.full(CORE)); expect((await s.get('/api/loot/items')).body.problem).toMatch(/has no cfgeconomycore\.xml/);
  });
});

describe.concurrent('loot-add', () => {
  it("makes Studio's own loot file and the line for it in one go, with nothing in stock, and Restore takes both away again", async () => {
    const s = await studio(); const p = await s.ask(add(like([RED, BLUE]), like([SAW], 'Hacksaw', { tiers: ['Tier1', 'Tier2'], own: true }))); expect(p.summary).toBe('New loot entries: 3 items');
    expect(p.preview.list).toMatchObject({ added: 3, suggested: false, change: '3 items new in a loot file of their own', writes: `A new file, ${MADE}, with these entries, and the lines in cfgeconomycore.xml that make the game read it. Nothing else changes.` }); expect(p.preview.list.rows[2]).toEqual({ item: SAW, note: 'like Hacksaw', before: null, after: 'tools; Tier1 Tier2; none on the map' });
    const batch = await s.approve(p); expect(s.text(MADE)).toBe(types(type(RED), type(BLUE), type(SAW, 0, 0, 'tools', 'Tier2').replace('        <value name="Tier2"/>', '        <value name="Tier2"/>\r\n        <value name="Tier1"/>'))); expect(s.text(CORE)).toBe(LINE);
    const l = await s.loot(); expect(l.files.find((f: any) => f.path === MADE)).toMatchObject({ status: 'loaded', mod: 'Added by Studio', inPlace: true, items: 3 }); expect(l.lines).toEqual([expect.objectContaining({ how: 'here', path: MADE })]); expect((await s.get('/api/loot/items')).body.from).toEqual([]);
    await s.restore(batch); expect(existsSync(s.full(MADE))).toBe(false); expect(s.text(CORE)).toBe(FILES[CORE]);
  });
  it('two proposals cannot both make the file; once it is there they go together', async () => {
    const s = await studio(); const a = await s.ask(add(like([RED]))), b = await s.ask(add(like([SAW], 'Hacksaw'))); expect(b.conflictsWith).toEqual([a.id]); expect((await s.get('/api/loot/items')).body.ownRead).toBe(false); await s.post(`/api/proposals/${b.id}/reject`); await s.approve(a); expect((await s.get('/api/loot/items')).body.ownRead).toBe(true);
    await s.approve(await s.ask(add(like([BLUE]))), await s.ask(add(like([SAW], 'Hacksaw')))); for (const n of [RED, BLUE, SAW]) expect(s.text(MADE)).toContain(`<type name="${n}">`);
  });
  it('the file without its line counts as not read: again only one proposal can bring the line', async () => {
    const s = await studio(); await s.save(add(like([RED]))); s.write(CORE, core()); s.commit(); expect((await s.get('/api/loot/items')).body.ownRead).toBe(false); const a = await s.ask(add(like([BLUE]))), b = await s.ask(add(like([SAW], 'Hacksaw'))); expect(b.conflictsWith).toEqual([a.id]);
  });
  it('says whether its own file is there and read', async () => {
    const s = await studio(); const read = async () => (await s.get('/api/loot/items')).body.ownRead; expect(await read()).toBe(false); await s.save(add(like([RED]))); expect(await read()).toBe(true); rmSync(s.full(MADE)); s.commit(); expect(await read()).toBe(false); // the next entry makes the file again
  });
  it('later items go into the same file, at its end, and cfgeconomycore.xml stays as it is', async () => {
    const s = await studio(); await s.save(add(like([RED]))); const p = await s.ask(add(like([SAW], 'Hacksaw'))); expect(p.preview.list.writes).toBe(`New entries at the end of ${MADE}. Nothing else changes.`); await s.approve(p); expect(s.text(MADE)).toBe(types(type(RED), type(SAW, 0, 0, 'tools', 'Tier2'))); expect(s.text(CORE)).toBe(LINE);
  });
  it('puts the line back when somebody took it out', async () => { const s = await studio(); await s.save(add(like([RED]))); s.write(CORE, core()); s.commit(); await s.save(add(like([SAW], 'Hacksaw'))); expect(s.text(CORE)).toBe(LINE); });
  it('makes the file again when somebody took it away and left the line', async () => {
    const s = await studio(); await s.save(add(like([RED]))); rmSync(s.full(MADE)); s.commit(); const p = await s.ask(add(like([SAW], 'Hacksaw'))); expect(p.preview.warnings).toEqual([]); expect(p.preview.list.writes).toBe(`A new file, ${MADE}, with these entries. Nothing else changes.`); await s.approve(p); expect(s.text(MADE)).toBe(types(type(SAW, 0, 0, 'tools', 'Tier2'))); expect(s.text(CORE)).toBe(LINE);
  });
  it('keeps the spelling of a folder that is there already: Windows sees one folder, and so must Git', async () => {
    const s = await studio({ [`${M}/Mod_Loot/his.txt`]: 'x' }); await s.save(add(like([RED]))); expect(s.repo.git('ls-files', `${M}/*added_types.xml`).trim()).toBe(`${M}/Mod_Loot/Added_by_Studio/added_types.xml`); expect(s.text(CORE)).toBe(core(...ce('Mod_Loot/Added_by_Studio', 'added_types.xml'))); expect((await s.get('/api/export')).body.blocked).toBe(false);
  });
  it.each([['crafted', 'crafted="0"', 'crafted="1"'], ['loot of events', 'deloot="0"', 'deloot="1"']])('says so when a loot file cannot be read, and when the item it is like is marked as %s', async (_, was, is) => {
    const s = await studio({ 'server-copy/mods/Broken/types.xml': '<types><type', [OWN]: FILES[OWN]!.replace(was, is) }); const p = await s.ask(add(like([RED]), like([SAW], 'Hacksaw')));
    expect(p.preview.warnings).toEqual(['server-copy/mods/Broken/types.xml cannot be read, so Studio does not know whether one of these items has an entry there.']); expect(p.preview.notes[1]).toMatch(/^Crowbar is marked in the map's file as crafted/); expect((await s.get('/api/loot/items')).body.map.map((m: any) => m.marked)).toEqual([true, false, false]); expect(p.preview.list.made).toMatch(/^You ticked these on the screen "Items without an entry"\. /); expect((await s.ask(add(like([SAW], 'Hacksaw')))).preview.notes).toHaveLength(1);
  });
  it('names the item of the map when that one has an unusual layout', async () => {
    const s = await studio({ [OWN]: FILES[OWN]!.replace('<value name="Tier1"/>', '<value user="Tier12"/>') }); expect((await s.refused(add(like([RED], 'Crowbar', { tiers: ['Tier1'] })))).message).toMatch(/^"Crowbar" has an unusual layout/);
  });
  it('goes together with lines for the mods, in one save', async () => {
    const s = await studio(); await s.approve(await s.ask(load(GEAR)), await s.ask(add(like([RED])))); expect(s.text(CORE)).toBe(core(...ce('mod_loot/Demo_Gear_xdc002a93', 'gear_types.xml'), ...ce('mod_loot/Added_by_Studio', 'added_types.xml'))); expect((await s.loot()).lines.map((x: any) => x.path)).toEqual([GEAR, MADE]);
  });
  it('Economy, Sorting and Suggestions know the new items as those of a mod, and percentages count from what is approved', async () => {
    const s = await studio(); await s.save(add(like([RED, BLUE]))); const item = async (name: string) => (await s.get(`/api/types?file=${encodeURIComponent(MADE)}`)).body.entries.find((e: any) => e.name === name);
    expect(await item(RED)).toMatchObject({ nominal: 0, min: 0, stock: { nominal: 0, min: 0, first: 0, firstMin: 0 }, own: null }); const stock = (await s.get('/api/stock')).body; expect(stock.own).toBe(3); const f = stock.families.find((x: any) => x.items.some((i: any) => i.name === RED)); expect(f).toMatchObject({ mod: 'Added by Studio', match: { to: 'Crowbar', stock: 10 } }); expect(stock.doubts).toEqual([]);
    expect((await s.get('/api/sorting')).body.counts.own).toBe(3);
    await s.save({ kind: 'stock-suggested', file: MADE, rows: [{ names: [RED], amount: 8, like: 'Crowbar', typed: false }] }); expect(numbers(s.text(MADE), RED)).toEqual([8, 5]);
    // twice in a row: 50% and then 100% again gives what it was, also for items that were added after that
    await s.save(add(like([SAW], 'Hacksaw'))); await s.save({ kind: 'types', file: MADE, name: SAW, nominal: 6 }); await s.save({ kind: 'types-percent', file: MADE, category: 'tools', percent: 50 }); expect(numbers(s.text(MADE), RED)).toEqual([4, 3]); expect(await item(SAW)).toMatchObject({ own: 'hand', stock: { nominal: 0, first: 0 } });
    await s.save({ kind: 'types-percent', file: MADE, category: 'tools', percent: 100 }); expect(numbers(s.text(MADE), RED)).toEqual([8, 5]); expect(await item(RED)).toMatchObject({ stock: { nominal: 8, min: 5, first: 0 }, own: null });
  });
  it('refuses an item that has an entry, one nobody has, one twice, names the map does not define, and a row with nothing it is like', async () => {
    const s = await studio(); expect((await s.refused(add(like(['TW_Saw'])))).message).toContain('has an entry already, in Twin (types.xml)'); for (const x of ['Nobody', 'TW_Hidden', 'tw_crowbar_red']) expect((await s.refused(add(like([x])))).code, x).toBe('not-found');
    expect((await s.refused(add(like([RED]), like([RED])))).message).toContain('twice'); expect((await s.refused(add(like([RED], 'Crowbar', { tiers: ['tier1'] })))).message).toContain('does not define the tier "tier1"'); expect((await s.refused(add(like([RED], 'Crowbar', { category: 'hats' })))).message).toContain('"hats"');
    expect((await s.refused(add({ names: [RED] }))).message).toContain('is like'); expect((await s.refused(add(like([RED], 'Nope')))).message).toContain('Nope'); expect((await s.refused(add())).message).toContain('Tick at least one'); expect(existsSync(s.full(MADE))).toBe(false);
  });
  it('is out of date once the item it is like, the file, or cfgeconomycore.xml has changed, and two that would both make the file cannot be saved together', async () => {
    const s = await studio(); const a = await s.ask(add(like([RED]))), b = await s.ask(add(like([SAW], 'Hacksaw'))); expect((await s.get(`/api/proposals/${b.id}`)).body.conflictsWith).toEqual([a.id]); await s.post(`/api/proposals/${b.id}/reject`);
    const own = s.text(OWN); s.write(OWN, own.replace('<lifetime>3600', '<lifetime>7200')); s.commit(); expect(await s.status(a.id)).toBe('stale'); s.write(OWN, own); s.commit(); expect(await s.status(a.id)).toBe('pending');
    s.write(MADE, types(type('Mine'))); s.commit(); expect(await s.status(a.id)).toBe('stale'); expect(s.text(MADE)).toBe(types(type('Mine')));
  });
  it("a mod's file with one of the same items gets no line, so there is never a second entry", async () => {
    const s = await studio(); await s.save(add(like([RED]))); const later = 'server-copy/mods/Later/types.xml'; s.write(later, types(type(RED, 5, 5))); s.commit(); expect(await s.refused(load(later))).toMatchObject({ code: 'same-item', message: expect.stringContaining('The game reads Added by Studio (added_types.xml) now') });
  });
  it('without a file of its own that can be read, or without the lines, nothing is made', async () => {
    const s = await studio({ [MADE]: '<types><type' }); expect((await s.refused(add(like([RED])))).message).toContain("Studio's own loot file, is read-only"); const t = await studio({ [CORE]: '<economycore>' }); expect((await t.refused(add(like([RED])))).code).toBe('no-economy-core'); expect(existsSync(t.full(MADE))).toBe(false);
  });
});

describe.concurrent('Export, before a line can get to the server without its file', () => {
  it('makes no folder while cfgeconomycore.xml names a file that is gone, says why, and does again after a restore; the own loot file goes with it', async () => {
    const s = await studio(); await s.save(add(like([RED]))); const first = (await s.get('/api/export')).body; expect(first.blocked).toBe(false); expect(first.files.map((f: any) => f.name)).toEqual(['mpmissions/demo.island/cfgeconomycore.xml', 'mpmissions/demo.island/mod_loot/Added_by_Studio/added_types.xml']);
    const batch = await s.save(load(GEAR)); expect((await s.get('/api/export')).body.blocked).toBe(false); rmSync(s.full(GEAR)); s.commit(); const state = (await s.get('/api/export')).body; expect(state.blocked).toBe(true); expect(state.checks.find((c: any) => c.id === 'loot-lines')).toEqual({ id: 'loot-lines', level: 'fix', items: [{ path: CORE, detail: 'It makes the game read mod_loot/Demo_Gear_xdc002a93/gear_types.xml, and that file is gone from your working copy.' }] });
    const made = await s.post('/api/export', { token: state.token }); expect(made.status).toBe(409); expect(made.body.error.code).toBe('export-blocked'); await s.restore(batch); expect((await s.get('/api/export')).body.blocked).toBe(false);
  });
  const found = async (s: Awaited<ReturnType<typeof studio>>) => { const { body } = await s.get('/api/export'); expect(body.blocked).toBe(true); expect((await s.post('/api/export', { token: body.token })).status).toBe(409); return [...body.checks, ...(body.checks.find((c: any) => c.id === 'one-map')?.waiting ?? [])].find((c: any) => c.id === 'loot-lines').items as { path: string; detail: string; also?: string[] }[]; };
  const stops = async (s: Awaited<ReturnType<typeof studio>>) => (await found(s)).map((i) => i.detail);
  it('also after a line with the other kind of line ending was added by hand, and when the file is damaged', async () => {
    const s = await studio(); await s.save(load(GEAR)); const saved = s.text(CORE); rmSync(s.full(GEAR)); s.write(CORE, saved.replace('<classes>\n', '<classes>\r\n')); s.commit(); expect(await stops(s)).toEqual([expect.stringMatching(/^It makes the game read mod_loot\/Demo_Gear_xdc002a93\/gear_types\.xml, and that file is gone from your working copy\. Studio cannot take the line out while the file mixes two kinds of line ending: save it with one kind first/)]);
    expect((await s.refused(drop(['mod_loot/Demo_Gear_xdc002a93', 'gear_types.xml']))).code).toBe('no-economy-core'); s.write(CORE, core(...ce('\\mod_loot\\Demo_Gear_xdc002a93', 'gear_types.xml'))); s.commit(); expect(await stops(s)).toEqual([expect.stringMatching(/cannot make out: \\mod_loot\\Demo_Gear_xdc002a93\/gear_types\.xml\. It starts with a slash or a drive, or leads out of the folder of the map\. Leave that line and your files as they are/)]);
    s.write(CORE, saved.replace('</classes>', '')); s.commit(); expect(await stops(s)).toEqual([expect.stringMatching(/so it is not known whether the files it names are there\. Put cfgeconomycore\.xml right by hand, or go back in History to before it was damaged\.$/)]);
    const t = await studio(); await t.save({ kind: 'types', file: CARS, name: 'DC_Wheel', nominal: 5 }); t.write(CORE, core().replace('\t<classes>\n', '\t<classes>\r\n')); t.commit(); expect((await t.get('/api/export')).body.blocked).toBe(false);
  });
  it('and when a file that a line names was taken away: in the mission folder, or the own one after an earlier export', async () => {
    const at = `${M}/extra_ce/x_types.xml`; const s = await studio({ [at]: types(type('X_One')) }); await s.save(load(at)); expect((await s.get('/api/export')).body.blocked).toBe(false); rmSync(s.full(at)); s.commit(); expect(await found(s)).toEqual([{ path: CORE, detail: 'It makes the game read extra_ce/x_types.xml, and that file is gone from your working copy.', also: [at] }]); // the list calls neither of the two "Replace" or "Delete"
    const t = await studio(); await t.save(add(like([RED]))); const made = await t.post('/api/export', { token: (await t.get('/api/export')).body.token }); expect(made.status, JSON.stringify(made.body)).toBe(201); const id = made.body.latest.id; expect((await t.post('/api/export/copied', { id })).status).toBeLessThan(300);
    rmSync(t.full(MADE)); t.commit(); expect(await stops(t)).toEqual(['It makes the game read mod_loot/Added_by_Studio/added_types.xml, and that file is gone from your working copy.']); await t.save(drop(['mod_loot/Added_by_Studio', 'added_types.xml'])); expect((await t.get('/api/export')).body.blocked).toBe(false);
  });
  it('and when a file Studio wrote a line for was never on the server and is gone or renamed since, or is one Git passes over', async () => {
    const at = `${M}/extra_ce/x_types.xml`; const GONE = ['It makes the game read extra_ce/x_types.xml, and that file is gone from your working copy.']; const s = await studio(); await s.save({ kind: 'types', file: CARS, name: 'DC_Wheel', nominal: 5 });
    s.write(at, types(type('X_One'))); s.commit(); await s.save(load(at)); expect((await s.get('/api/export')).body.blocked).toBe(false); rmSync(s.full(at)); s.commit(); expect(await stops(s)).toEqual(GONE); s.write(`${M}/extra_ce/y_types.xml`, types(type('X_One'))); s.commit(); expect(await stops(s)).toEqual(GONE);
    await s.save(drop(['extra_ce', 'x_types.xml'])); expect(s.text(CORE)).toBe(FILES[CORE]); expect((await s.get('/api/export')).body.blocked).toBe(false); // a line Studio wrote, so it takes it out again, wherever the file lay
    const t = await studio(); t.write(at, types(type('X_One'))); t.commit(); await t.save(load(at)); t.write('.gitignore', '*x_types.xml\n'); t.repo.git('rm', '-q', '--cached', '--', at); t.commit(); /* Studio adds no line for a file Git ignores already (F-576) */ expect(await stops(t)).toEqual(['It makes the game read extra_ce/x_types.xml, and that file is not saved in Git, so it would not be copied. Save it in Git, or take the line out.']);
  });
  it("and what it says he can do about a line Studio did not write is true", async () => {
    const at = `${M}/his_ce/his_types.xml`; const his = core(...ce('his_ce', 'his_types.xml'), ...ce('mod_loot/Old', 'old_types.xml')); const s = await studio({ [CORE]: his, [at]: types(type('X_One')) }); await s.save({ kind: 'types', file: CARS, name: 'DC_Wheel', nominal: 5 }); rmSync(s.full(at)); s.commit();
    const OLD = 'It makes the game read mod_loot/Old/old_types.xml, and none of your mods has a file for that place. Take the line out on the Loot files screen. If the game is to read the file of a mod, tick it there.'; expect(await found(s)).toEqual([{ path: CORE, detail: 'It makes the game read his_ce/his_types.xml, and that file is gone from your working copy. Studio did not write that line. Put the file back and save it in Git, or take the line out by hand. A copy from your server can be older than what you approved.', also: [at] }, { path: CORE, detail: OLD }]); expect((await s.refused(drop(['his_ce', 'his_types.xml']))).message).toBe("The line for his_ce/his_types.xml is not one of Studio's, so Studio leaves it alone.");
    s.write(at, types(type('X_One'))); expect(await stops(s)).toEqual(['It makes the game read his_ce/his_types.xml, and that file is not saved in Git, so it would not be copied. Save it in Git, or take the line out.', OLD]); s.commit(); expect(await stops(s)).toEqual([OLD]); await s.save(add(like([RED]))); expect(await stops(s)).toEqual([OLD]); // a line for Studio's folder without its file stops, whatever else is on the list
    const p = await s.ask(drop(['mod_loot/Old', 'old_types.xml'])); expect(p.preview.warnings).toEqual(['Studio has no record of writing the line for mod_loot/Old/old_types.xml. If your server has that file, the game stops reading it.']);
    const put = `${M}/mod_loot/Old/old_types.xml`; s.write(put, types(type('X_Old'))); const stray = async () => { const now = (await s.get('/api/export')).body; expect(now.blocked).toBe(true); return now.checks.find((c: any) => c.id === 'loot-folder')?.items; }; const HIS = [{ path: put, detail: 'No file of your mods goes to this place. If it is a file of your own, move it to another folder in the mission folder, and name that folder in its line. If you do not need it, delete it from your working copy.' }]; expect(await stray()).toEqual(HIS); s.commit(); expect(await stray()).toEqual(HIS);
    rmSync(s.full(put)); s.commit(); expect((await s.post(`/api/proposals/${p.id}/reject`, { revision: p.revision })).status).toBe(200); await s.save(drop(['mod_loot/Old', 'old_types.xml'])); s.write(`${M}/old_ce/old_types.xml`, types(type('X_Old'))); s.write(CORE, s.text(CORE).replace('</economycore>', `${ce('old_ce', 'old_types.xml').join('\n')}\n</economycore>`)); s.commit(); expect((await s.get('/api/export')).body.blocked).toBe(false); // the way out that the words name
  });
  it('and it takes no line out while its own records are damaged: nobody can tell then whose line it is', async () => {
    const s = await studio(); await s.save(load(GEAR)); const saved = s.text(CORE); const [record] = readdirSync(s.full('studio/ledger')).filter((f) => f.endsWith('.json')); s.write(`studio/ledger/${record}`, '{');
    expect((await s.refused(drop(['mod_loot/Demo_Gear_xdc002a93', 'gear_types.xml']))).code).toBe('history-unavailable'); expect(s.text(CORE)).toBe(saved);
  });
  it('and it knows its own line after he wrote it another way, a damaged file that is not copied itself, and a mission folder with another name or in another place', async () => {
    const at = `${M}/extra_ce/x_types.xml`; const s = await studio({ [at]: types(type('X_One')) }); await s.save(load(at)); s.write(CORE, s.text(CORE).replace('folder="extra_ce"', 'folder=".\\Extra_CE"')); rmSync(s.full(at)); s.commit(); expect(await stops(s)).toEqual(['It makes the game read .\\Extra_CE/x_types.xml, and that file is gone from your working copy.']); await s.save(drop(['extra_ce', 'x_types.xml'])); expect((await s.get('/api/export')).body.blocked).toBe(false);
    for (const as of ['utf8', 'utf16le'] as const) { const t = await studio({ [at]: types(type('X_One')) }); t.write(CORE, core(...ce('extra_ce', 'x_types.xml')).replace('</classes>', '')); if (as === 'utf16le') writeFileSync(t.full(CORE), Buffer.from(t.text(CORE), as)); t.commit(); await t.save({ kind: 'types', file: CARS, name: 'DC_Wheel', nominal: 5 }); rmSync(t.full(at)); t.commit(); expect(await found(t), as).toEqual([{ path: CORE, detail: expect.stringContaining('so it is not known whether the files it names are there'), also: [at] }]); }
    const u = await studio({ [at]: types(type('X_One')) }); await u.save(load(at)); rmSync(u.full(at)); const to = 'server-copy/island'; renameSync(u.full(M), u.full(to)); u.write('server-copy/mods/Ym/cfglimitsdefinition.xml', u.text(`${to}/cfglimitsdefinition.xml`)); u.write('server-copy/mods/Ym/cfgeconomycore.xml', core(...ce('mod_loot/Y', 'y.xml'))); u.commit(); // its line was written under the old name, and what a mod brings is still only an example
    expect((await found(u)).map((i) => [i.path, /and (.*)$/.exec(i.detail)![1]])).toEqual([[`${to}/cfgeconomycore.xml`, 'that file is gone from your working copy.']]);
  });
  it("but not for the example a mod brings, for a line that was on the server before, or for one of the owner's own", async () => {
    const example = 'server-copy/mods/Xm/cfgeconomycore.xml', x = 'server-copy/mods/Xm/X_CE/X_types.xml'; const s = await studio({ [`${M}/his_notes.txt`]: 'x', [example]: core(...ce('X_CE', 'X_types.xml'), ...ce('mod_loot/X', 'x.xml')), [x]: types(type('X_One')), ['server-copy/mods/Ym/mpmissions/demo.island/cfgeconomycore.xml']: core(...ce('mod_loot/Y', 'y.xml')), [CORE]: core(...ce('his_ce', 'his_types.xml')) });
    await s.save({ kind: 'types', file: CARS, name: 'DC_Wheel', nominal: 5 }); rmSync(s.full(x)); rmSync(s.full(`${M}/his_notes.txt`)); s.write('server-copy/mods/Xm/X_CE/X2_types.xml', types(type('X_One'))); s.write(example, s.text(example).replace('</economycore>', '<!-- new --></economycore>')); s.write('server-copy/mods/Ym/mpmissions/demo.island/cfgeconomycore.xml', core(...ce('mod_loot/Y2', 'y.xml'))); s.commit(); const { body } = await s.get('/api/export'); expect(body.checks.some((c: any) => c.id === 'loot-lines')).toBe(false);
    await s.save(load(CARS)); expect((await s.get('/api/export')).body.blocked).toBe(false); rmSync(s.full(CARS)); s.commit(); expect((await stops(s)).map((d) => /read (\S+),/.exec(d)![1])).toEqual(['mod_loot/Demo_Cars_x61bd6bd7/types.xml']);
  });
});

describe.concurrent('the safety net for a new file', () => {
  const net = (path: string, text: string) => () => checkNewFile(path, new TextEncoder().encode(text));
  it("lets a loot file through only in Studio's own place, and only when every entry in it can be read and changed", () => {
    expect(net(MADE, types(type(RED)))).not.toThrow(); expect(net(`${M}/other/added_types.xml`, types(type(RED)))).toThrow('would not parse cleanly');
    for (const bad of [types(), types(type(RED), type(RED)), types('<type name="A"><nominal>x</nominal></type>'), '<types><type name="A">', '{"a":1}', 'a|b']) expect(net(MADE, bad), bad.slice(0, 40)).toThrow('would not parse cleanly');
  });
});
