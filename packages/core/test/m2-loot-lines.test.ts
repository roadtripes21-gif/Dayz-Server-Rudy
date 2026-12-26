// The lines in cfgeconomycore.xml that make the game read a loot file: reading them, saying what each one means, and adding one without touching another byte. Made-up files.
import { describe, it, expect } from 'vitest';
import { applyEdits, lootFiles, parseEconomyCore, parseTypes, planLines, safePlace, sharedItems, sha256Hex, verifyEdits, type LootFileIn, type LootLine } from '../src/index';

const enc = new TextEncoder(), dec = new TextDecoder();
const core = (inner: string[], eol = '\n', end = '') => ['<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>', '<economycore>', '\t<classes>', '\t\t<rootclass name="DefaultWeapon" /> <!-- weapons -->', '\t\t<rootclass name="SurvivorBase" act="character" />', '\t</classes>', '\t<defaults>', '\t\t<default name="dyn_radius" value="30" />', '\t</defaults>', ...inner, `</economycore>${end}`].join(eol);
const ce = (folder: string, ...files: [string, string?][]) => [`\t<ce folder="${folder}">`, ...files.map(([n, t]) => `\t\t<file name="${n}" type="${t ?? 'types'}" />`), '\t</ce>'];
const add = (xml: string, ...lines: LootLine[]) => { const buf = enc.encode(xml); const plan = planLines(buf, lines); const out = applyEdits(buf, plan.edits); expect(verifyEdits(buf, out, plan.edits)).toBeNull(); return { text: dec.decode(out), plan }; };
const X = { folder: 'mod_loot/X', file: 'x_types.xml', type: 'types' };

describe('parseEconomyCore', () => {
  it('reads the folders and files in the order of the file, and leaves out what is in a comment', () => {
    const d = parseEconomyCore(enc.encode(core([...ce('expansion_ce', ['a_types.xml'], ['a_events.xml', 'events']), '<!-- <ce folder="off"><file name="off.xml" type="types"/></ce> -->', ...ce('db/snafu', ['s.xml'])])));
    expect(d.ok).toBe(true); expect(d.odd).toEqual([]);
    expect(d.lines).toEqual([{ folder: 'expansion_ce', file: 'a_types.xml', type: 'types' }, { folder: 'expansion_ce', file: 'a_events.xml', type: 'events' }, { folder: 'db/snafu', file: 's.xml', type: 'types' }]);
  });
  it('says which lines it cannot make out, and does not lose the others', () => {
    const d = parseEconomyCore(enc.encode(core(['\t<ce>', '\t\t<file name="a.xml" type="types"/>', '\t</ce>', '\t<ce folder="f">', '\t\t<file type="types"/>', '\t\t<file name="b.xml" type="types"/>', '\t</ce>'])));
    expect(d.lines).toEqual([{ folder: 'f', file: 'b.xml', type: 'types' }]); expect(d.odd).toEqual(['<file name="a.xml" type="types"/>', '<file type="types"/>']);
  });
  it('takes names as XML means them', () => { expect(parseEconomyCore(enc.encode(core(ce('a &amp; b', ['x.xml'])))).lines[0]!.folder).toBe('a & b'); });
  it.each([['another file', '<types></types>'], ['broken', '<economycore><classes></economycore>'], ['two kinds of line ending', core([]).replace('\n', '\r\n')], ['nothing', '']])('is read only for %s', (_n, xml) => {
    const d = parseEconomyCore(enc.encode(xml)); expect(d.ok).toBe(false); expect(d.issues[0]!.message).toBeTruthy(); expect(planLines(enc.encode(xml), [X])).toMatchObject({ edits: [], error: expect.any(String) });
  });
});

describe('planLines', () => {
  it('adds a folder of its own before the end, written like the rest of the file, and nothing else changes', () => {
    const { text } = add(core([]), X); expect(text).toBe(core(ce('mod_loot/X', ['x_types.xml'])));
  });
  it('keeps the line endings and what follows the last line', () => {
    expect(add(core([], '\r\n', '\r\n'), X).text).toBe(core(ce('mod_loot/X', ['x_types.xml']), '\r\n', '\r\n'));
  });
  it('indents with spaces where the file does', () => {
    const spaced = (inner: string[]) => core(inner).replaceAll('\t', '    '); expect(add(spaced([]), X).text).toBe(spaced(ce('mod_loot/X', ['x_types.xml'])));
  });
  it('puts a second file of a folder into the folder that is there, also when only capitals differ', () => {
    const was = [...ce('MOD_LOOT/x', ['old.xml']), ...ce('other', ['o.xml'])]; const { text } = add(core(was), X);
    expect(text).toBe(core([...ce('MOD_LOOT/x', ['old.xml'], ['x_types.xml']), ...ce('other', ['o.xml'])]));
  });
  it('puts several files under one folder, and the folders in the order they are asked', () => {
    const { text } = add(core([]), X, { folder: 'mod_loot/A', file: 'a.xml', type: 'types' }, { ...X, file: 'more_types.xml' });
    expect(text).toBe(core([...ce('mod_loot/X', ['x_types.xml'], ['more_types.xml']), ...ce('mod_loot/A', ['a.xml'])]));
  });
  it('writes on a file whose end stands behind something else, or that has no line endings at all', () => {
    const one = '<economycore><classes/></economycore>'; const { text } = add(one, X);
    expect(parseEconomyCore(enc.encode(text))).toMatchObject({ ok: true, lines: [X] }); expect(text.replace(/\n.*$/s, '')).toBe('<economycore><classes/>');
  });
  it('refuses a line that is there already, twice the same, or a name that is not a plain file name', () => {
    const has = enc.encode(core(ce('mod_loot/X', ['X_Types.xml'])));
    expect(planLines(has, [X])).toMatchObject({ edits: [], error: expect.stringContaining('already') }); expect(planLines(enc.encode(core([])), [X, X])).toMatchObject({ edits: [], error: expect.stringContaining('twice') });
    for (const bad of [{ ...X, file: 'a"b.xml' }, { ...X, folder: '../mods/X' }, { ...X, folder: '' }, { ...X, file: 'a/b.xml' }, { ...X, file: 'a b.xml' }]) expect(planLines(enc.encode(core([])), [bad]), JSON.stringify(bad)).toMatchObject({ edits: [], error: expect.any(String) });
  });
});

describe('safePlace', () => {
  it('makes a folder and a file name of letters, figures and _ only', () => {
    expect(safePlace('SNAFU Weapons', [], 'SNAFU_types.xml')).toEqual({ folder: 'mod_loot/SNAFU_Weapons', file: 'SNAFU_types.xml' });
    expect(safePlace('DayZ-Expansion-Bundle', ['a b', 'c'], 'types (1).xml')).toEqual({ folder: 'mod_loot/DayZ_Expansion_Bundle_a_b_c', file: 'types_1.xml' });
    expect(safePlace('Ёлка', [], 'Ё types.xml')).toEqual({ folder: 'mod_loot/mod', file: 'types.xml' });
  });
});

const T = (...names: string[]) => parseTypes(enc.encode(`<types>${names.map((n) => `<type name="${n}"><nominal>1</nominal><min>1</min></type>`).join('')}</types>`)).entries;
const base: LootFileIn = { path: 'c/mission/db/types.xml', mod: null, inMission: 'db/types.xml', inside: [], base: true, entries: T('Log', 'Axe'), strange: [] };
const mod = (name: string, items: string[], o: Partial<LootFileIn> = {}): LootFileIn => ({ path: `c/mods/${name}/types.xml`, mod: name, inMission: null, inside: [], base: false, entries: T(...items), strange: [], ...o });
const look = (inner: string[], files: LootFileIn[], also: { path: string; inMission: string | null }[] = []) => lootFiles(parseEconomyCore(enc.encode(core(inner))), files, [...files, ...also]);

describe('lootFiles: what the game reads', () => {
  it("counts the map's own file as read, and the mods' files as not read while no line names them", () => {
    const s = look([], [base, mod('A', ['A1']), mod('B b', ['B1'])]); expect(s.lines).toEqual([]);
    expect(s.files.map((f) => [f.path, f.status, f.place])).toEqual([[base.path, 'base', null], ['c/mods/A/types.xml', 'ready', { folder: 'mod_loot/A', file: 'types.xml' }], ['c/mods/B b/types.xml', 'ready', { folder: 'mod_loot/B_b', file: 'types.xml' }]]);
  });
  it('knows a line of its own again, one for a file in the mission folder, and one written by hand for a folder that is only on the server', () => {
    const inside: LootFileIn = { ...mod('x', ['X1']), path: 'c/mission/ce/x_types.xml', inMission: 'ce/x_types.xml' }; const fog = mod('Fog', ['F1'], { path: 'c/mods/Fog/FOG_Types.xml' });
    const s = look([...ce('mod_loot/A', ['types.xml']), ...ce('.\\CE\\', ['X_types.xml']), ...ce('FOG_CE', ['fog_types.xml'])], [base, mod('A', ['A1']), inside, fog]);
    expect(s.lines.map((l) => [l.path, l.how])).toEqual([['c/mods/A/types.xml', 'planned'], [inside.path, 'here'], [fog.path, 'by name']]); expect(s.files.map((f) => f.status)).toEqual(['base', 'loaded', 'loaded', 'loaded']);
  });
  it('says so when a line names a file that is nowhere, or that could be more than one', () => {
    const s = look([...ce('gone', ['gone_types.xml'], ['e.xml', 'events']), ...ce('up/../..', ['a.xml']), ...ce('some', ['types.xml'])], [base, mod('A', ['A1']), mod('B', ['B1'])]);
    expect(s.lines.map((l) => [l.path, l.how])).toEqual([[null, 'missing'], [null, 'missing'], [null, 'outside'], [null, 'unclear']]); expect(s.files.map((f) => f.status)).toEqual(['base', 'ready', 'ready']);
  });
  it("does not take another mod's file of the same name for the one a line of Studio's own is about", () => { expect(look(ce('mod_loot/A', ['types.xml']), [base, mod('B', ['B1'])]).lines[0]).toMatchObject({ how: 'missing', path: null }); });
  it('marks a file that two lines name', () => {
    const s = look([...ce('mod_loot/A', ['types.xml']), ...ce('Mod_Loot/a', ['Types.xml'])], [base, mod('A', ['A1'])]); expect(s.lines.map((l) => l.again)).toEqual([false, true]);
  });
  it("finds a line's file of another kind too", () => {
    const s = look(ce('A_ce', ['a_spawnabletypes.xml', 'spawnabletypes']), [base], [{ path: 'c/mods/A/a_spawnabletypes.xml', inMission: null }]); expect(s.lines[0]).toMatchObject({ how: 'by name', path: 'c/mods/A/a_spawnabletypes.xml' });
  });
  it('cannot offer a file it cannot read, two files that would land in one place, or one that lies loose in the mission folder', () => {
    const s = look([], [base, mod('A', [], { entries: null, message: 'Broken.' }), mod('B b', ['B1']), mod('B_b', ['B2']), { ...mod('x', ['X1']), path: 'c/mission/x_types.xml', inMission: 'x_types.xml' }]);
    expect(s.files.slice(1).map((f) => [f.status, f.why])).toEqual([['unreadable', 'Broken.'], ['no place', expect.stringContaining('c/mods/B_b/types.xml')], ['no place', expect.stringContaining('c/mods/B b/types.xml')], ['no place', expect.stringContaining('folder')]]);
  });
  it('a file with names the map does not define is to be looked at first; an item that stands in it twice is only said', () => {
    const s = look([], [base, mod('A', ['A1'], { strange: [{ name: 'tier1', items: 3 }] }), mod('B', ['B1', 'B1'])]);
    expect(s.files[1]).toMatchObject({ status: 'look', strange: [{ name: 'tier1', items: 3 }] }); expect(s.files[2]).toMatchObject({ status: 'ready', twice: ['B1'], items: 1 });
  });
});

describe('sharedItems: the same item in two files the game reads', () => {
  const A = mod('A', ['log', 'A1']), B = mod('B', ['Log', 'B1']), C = mod('C', ['A1']);
  it("of the map's own file and a mod's, the mod's counts", () => { expect(sharedItems([base, A])).toEqual([{ name: 'log', paths: [base.path, A.path], counts: A.path, sure: true }]); });
  it('of two mods, the last one listed, which is not proved', () => {
    expect(sharedItems([base, A, B, C])).toEqual([{ name: 'Log', paths: [base.path, A.path, B.path], counts: B.path, sure: false }, { name: 'A1', paths: [A.path, C.path], counts: C.path, sure: false }]);
  });
  it('an item twice in one file only is not shared', () => { expect(sharedItems([mod('D', ['D1', 'D1'])])).toEqual([]); });
});

it('reading does not change the bytes it is given', () => { const b = enc.encode(core(ce('a', ['b.xml']))); const h = sha256Hex(b); parseEconomyCore(b); planLines(b, [X]); expect(sha256Hex(b)).toBe(h); });
