// The lines in cfgeconomycore.xml that make the game read a loot file: reading them, saying what each one means, and adding one without touching another byte. Made-up files.
import { describe, it, expect } from 'vitest';
import { applyEdits, lootFiles, parseEconomyCore, parseTypes, planDrop, planLines, safePlace, sharedItems, sha256Hex, verifyEdits, type LootFileIn, type LootLine } from '../src/index';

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

describe('planDrop', () => {
  const drop = (xml: string, ...lines: { folder: string; file: string }[]) => { const buf = enc.encode(xml); const plan = planDrop(buf, lines); expect(plan.error).toBeUndefined(); const out = applyEdits(buf, plan.edits); expect(verifyEdits(buf, out, plan.edits)).toBeNull(); return dec.decode(out); };
  it.each(['\n', '\r\n'])('is the exact opposite of adding a line (%j)', (eol) => { const was = core([...ce('gear_ce', ['g.xml']), '\t<!-- his -->'], eol); expect(drop(add(was, X, { ...X, file: 'more.xml' }, { ...X, folder: 'mod_loot/Y' }).text, X, { ...X, file: 'more.xml' }, { ...X, folder: 'MOD_LOOT\\y' })).toBe(was); });
  it('leaves the other files of the folder, and a remark, where they are', () => {
    expect(drop(core(ce('mod_loot/X', ['x_types.xml'], ['x_events.xml', 'events'])), X)).toBe(core(ce('mod_loot/X', ['x_events.xml', 'events'])));
    expect(drop(core(['\t<ce folder="mod_loot/X">', '\t\t<!-- his -->', '\t\t<file name="x_types.xml" type="types" /> <!-- why -->', '\t</ce>']), X)).toBe(core(['\t<ce folder="mod_loot/X">', '\t\t<!-- his -->', '\t\t <!-- why -->', '\t</ce>']));
  });
  it('takes out a line that is there twice, one written with an end tag, and a file on one line', () => {
    expect(drop(core([...ce('mod_loot/X', ['x_types.xml']), ...ce('Mod_Loot/x', ['X_types.xml'])]), X)).toBe(core([]));
    expect(drop('<economycore><classes/><ce folder="mod_loot/X"><file name="x_types.xml" type="types"></file></ce><ce folder="a"><file name="b.xml" type="types"/></ce></economycore>', X)).toBe('<economycore><classes/><ce folder="a"><file name="b.xml" type="types"/></ce></economycore>');
  });
  it('refuses a line that is not there, and a file it cannot read', () => { expect(planDrop(enc.encode(core([])), [X])).toMatchObject({ edits: [], error: expect.stringContaining('is not in the file') }); expect(planDrop(enc.encode('<economycore>'), [X])).toMatchObject({ edits: [], error: expect.any(String) }); expect(planDrop(enc.encode(core([])), []).error).toBeTruthy(); });
});

describe('safePlace', () => {
  it('stays clear of the names Windows keeps for itself, and of very long ones', () => { expect(safePlace('@CON', [], 'nul.xml')).toEqual({ folder: 'mod_loot/CON_', file: 'nul_.xml' }); expect(safePlace('x'.repeat(300), [], `${'y'.repeat(300)}.xml`)).toEqual({ folder: `mod_loot/${'x'.repeat(60)}`, file: `${'y'.repeat(40)}.xml` }); });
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
    expect(s.lines.map((l) => [l.path, l.how])).toEqual([[null, 'missing'], [null, 'missing'], [null, 'outside'], [null, 'unclear']]); expect(s.files.map((f) => [f.status, f.maybe])).toEqual([['base', []], ['look', [{ folder: 'some', file: 'types.xml' }]], ['look', [{ folder: 'some', file: 'types.xml' }]]]);
  });
  it('two that get one place are told to take another name, and how much of a name counts when that is why', () => {
    const why = (a: string, b: string) => look([], [base, mod(a, ['A1']), mod(b, ['B1'])]).files.slice(1).map((f) => f.why); const long = 'L'.repeat(60);
    expect(why('A b', 'A_b')).toEqual([expect.stringMatching(/Rename one of them\.$/), expect.stringMatching(/Rename one of them\.$/)]);
    expect(why(`${long}one`, `${long}two`)).toEqual([0, 1].map(() => expect.stringMatching(/Rename one of them\. Only the first 60 signs of a mod's folder and the first 40 of a file's name count\.$/)));
  });
  it('a line of Studio\'s own that two mods could be meant by is unclear, not missing', () => { const s = look(ce('mod_loot/A_b', ['types.xml']), [base, mod('A b', ['A1']), mod('A_b', ['B1'])]); expect(s.lines[0]!.how).toBe('unclear'); expect(s.files.slice(1).map((f) => f.status)).toEqual(['no place', 'no place']); });
  it('and it can mean only those two, whatever sign their names hold, not a third mod with a file of the same name', () => {
    for (const file of ['types.xml', 'my-types.xml']) { const place = { folder: 'mod_loot/A_b', file: file.replace('-', '_') }; const at = (m: string) => mod(m, [`${m}1`], { path: `c/mods/${m}/${file}` }); const s = look(ce(place.folder, [place.file]), [base, at('A b'), at('A_b'), at('Third')]);
      expect(s.lines[0]).toMatchObject({ how: 'unclear', could: [at('A b').path, at('A_b').path] }); expect(s.files.map((f) => [f.status, f.maybe])).toEqual([['base', []], ['no place', [place]], ['no place', [place]], ['ready', []]]); }
  });
  it('says of no file that the game does not read it when cfgeconomycore.xml cannot be read', () => { expect(lootFiles(null, [base, mod('A', ['A1'])], []).files.map((f) => f.status)).toEqual(['base', 'unknown']); });
  it("a line for the map's own file does not make it an extra one, and a dot or space at the end of a file's name makes no difference, at the end of a folder's it does", () => {
    const s = look([...ce('db', ['types.xml']), ...ce('mod_loot/A', ['types.xml. '])], [base, mod('A', ['A1'])]); expect(s.files.map((f) => [f.status, f.line])).toEqual([['base', null], ['loaded', 1]]);
    expect(look(ce('mod_loot/A ', ['types.xml']), [base, mod('A', ['A1'])]).lines[0]!.how).toBe('missing');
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
