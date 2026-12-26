// Entries for items that have none, in a loot file of Studio's own, through the real service. Made-up items (m2-loot-rig.ts).
import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { numbers } from './m2-stock-rig';
import { add, ce, core, CORE, FILES, GEAR, like, load, M, MADE, OWN, studio, type, types } from './m2-loot-rig';

const RED = 'TW_Crowbar_Red', BLUE = 'TW_Crowbar_Blue', SAW = 'TW_Hacksaw';
const LINE = core(...ce('mod_loot/Added_by_Studio', 'added_types.xml'));

describe('GET /api/loot/items', () => {
  it('lists what a player can carry and no loot file has, by where it comes from', async () => {
    const { status, body } = await (await studio()).get('/api/loot/items'); expect(status).toBe(200); expect(body).toMatchObject({ facts: { ok: true }, unread: [], categories: ['weapons', 'clothes', 'tools'], tiers: ['Tier1', 'Tier2'] });
    expect(body.from).toEqual([{ from: '@Tools', mod: 'Twin', items: [{ name: BLUE, addon: 'tw_tools' }, { name: RED, addon: 'tw_tools' }, { name: SAW, addon: 'tw_tools' }] }]);
  });
  it('says so when there is no item facts file, and when a loot file cannot be read', async () => {
    const s = await studio({ 'server-copy/mods/Broken/types.xml': '<types>' }, { facts: false }); const { body } = await s.get('/api/loot/items'); expect(body.facts).toEqual({ ok: false, message: expect.stringContaining('no item facts file') }); expect(body.from).toEqual([]); expect(body.unread).toEqual([{ path: 'server-copy/mods/Broken/types.xml', message: expect.any(String) }]);
    expect((await s.refused(add(like([RED])))).code).toBe('no-facts');
  });
});

describe('POST /api/loot/like', () => {
  it('says for each family which item of the map it is like, and the category and tiers that go with it', async () => {
    const s = await studio(); const r = await s.post('/api/loot/like', { names: [RED, SAW, BLUE] }); expect(r.status).toBe(200); expect(r.body.rows).toHaveLength(2);
    expect(r.body.rows.find((x: any) => x.names.includes(RED))).toMatchObject({ names: expect.arrayContaining([RED, BLUE]), like: 'Crowbar', category: 'tools', tiers: ['Tier1'] }); expect(r.body.rows.find((x: any) => x.names.includes(SAW))).toMatchObject({ like: 'Hacksaw', category: 'tools', tiers: ['Tier2'] });
    expect((await s.post('/api/loot/like', { names: ['Nobody'] })).status).toBe(404); expect((await s.post('/api/loot/like', {})).status).toBe(400);
  });
});

describe('loot-add', () => {
  it("makes Studio's own loot file and the line for it in one go, with nothing in stock, and Restore takes both away again", async () => {
    const s = await studio(); const p = await s.ask(add(like([RED, BLUE]), like([SAW], 'Hacksaw', { tiers: ['Tier1', 'Tier2'], own: true }))); expect(p.summary).toBe('New loot entries: 3 items');
    expect(p.preview.list).toMatchObject({ added: 3, suggested: false, change: '3 items new in a loot file of their own', writes: `A new file, ${MADE}, with these entries, and the lines in cfgeconomycore.xml that make the game read it. Nothing else changes.` }); expect(p.preview.list.rows[2]).toEqual({ item: SAW, note: 'like Hacksaw', before: null, after: 'tools; Tier1 Tier2; none on the map' });
    const batch = await s.approve(p); expect(s.text(MADE)).toBe(types(type(RED), type(BLUE), type(SAW, 0, 0, 'tools', 'Tier2').replace('        <value name="Tier2"/>', '        <value name="Tier2"/>\r\n        <value name="Tier1"/>'))); expect(s.text(CORE)).toBe(LINE);
    const l = await s.loot(); expect(l.files.find((f: any) => f.path === MADE)).toMatchObject({ status: 'loaded', mod: 'Added by Studio', inPlace: true, items: 3 }); expect(l.lines).toEqual([expect.objectContaining({ how: 'here', path: MADE })]); expect((await s.get('/api/loot/items')).body.from).toEqual([]);
    await s.restore(batch); expect(existsSync(s.full(MADE))).toBe(false); expect(existsSync(s.full(`${M}/mod_loot`))).toBe(false); expect(s.text(CORE)).toBe(FILES[CORE]);
  });
  it('later items go into the same file, at its end, and cfgeconomycore.xml stays as it is', async () => {
    const s = await studio(); await s.save(add(like([RED]))); const p = await s.ask(add(like([SAW], 'Hacksaw'))); expect(p.preview.list.writes).toBe(`New entries at the end of ${MADE}. Nothing else changes.`); await s.approve(p); expect(s.text(MADE)).toBe(types(type(RED), type(SAW, 0, 0, 'tools', 'Tier2'))); expect(s.text(CORE)).toBe(LINE);
  });
  it('puts the line back when somebody took it out', async () => { const s = await studio(); await s.save(add(like([RED]))); s.write(CORE, core()); s.commit(); await s.save(add(like([SAW], 'Hacksaw'))); expect(s.text(CORE)).toBe(LINE); });
  it('goes together with lines for the mods, in one save', async () => {
    const s = await studio(); await s.approve(await s.ask(load(GEAR)), await s.ask(add(like([RED])))); expect(s.text(CORE)).toBe(core(...ce('mod_loot/Demo_Gear', 'gear_types.xml'), ...ce('mod_loot/Added_by_Studio', 'added_types.xml'))); expect((await s.loot()).lines.map((x: any) => x.path)).toEqual([GEAR, MADE]);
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

describe('Export, until it can put these files in their place', () => {
  it('makes no folder while cfgeconomycore.xml names a file of a mod, says why, and does again after a restore; the own loot file goes with it', async () => {
    const s = await studio(); await s.save(add(like([RED]))); const first = (await s.get('/api/export')).body; expect(first.blocked).toBe(false); expect(first.files.map((f: any) => f.name)).toEqual(['mpmissions/demo.island/cfgeconomycore.xml', 'mpmissions/demo.island/mod_loot/Added_by_Studio/added_types.xml']);
    const batch = await s.save(load(GEAR)); const state = (await s.get('/api/export')).body; expect(state.blocked).toBe(true); expect(state.checks.find((c: any) => c.id === 'loot-lines')).toEqual({ id: 'loot-lines', level: 'fix', items: [{ path: CORE, detail: 'It makes the game read mod_loot/Demo_Gear/gear_types.xml, and Export cannot put that file there yet.' }] });
    const made = await s.post('/api/export', { token: state.token }); expect(made.status).toBe(409); expect(made.body.error.code).toBe('export-blocked'); await s.restore(batch); expect((await s.get('/api/export')).body.blocked).toBe(false);
  });
});
