// One reading of a line in cfgeconomycore.xml for everything Studio does with it, and changes that lose and double nothing (Codex X-1 to X-5 and X-10 of 27 December 2026). Made-up files.
import { describe, it, expect } from 'vitest';
import { applyEdits, isLootLine, lineKey, lootFiles, mayName, OWN_PLACE, parseEconomyCore, parseTypes, planDrop, planLines, type LootFileIn } from '../src/index';

const enc = new TextEncoder(), dec = new TextDecoder();
const core = (...inner: string[]) => ['<economycore>', '\t<classes/>', ...inner, '</economycore>', ''].join('\n');
const GEAR = { folder: 'mod_loot/Demo_Gear', file: 'gear_types.xml' }, LINE = { ...GEAR, type: 'types' };
const read = (xml: string) => parseEconomyCore(enc.encode(xml));
const plan = (how: 'add' | 'drop', xml: string) => { const buf = enc.encode(xml); const p = how === 'add' ? planLines(buf, [LINE]) : planDrop(buf, [GEAR]); return { ...p, text: dec.decode(applyEdits(buf, p.edits)) }; };

describe('a name means what XML says it means, however it is written', () => {
  it.each(['mod&#95;loot/Demo_Gear', 'mod&#x5F;loot/Demo_Gear', 'mod&#x5f;loot&#47;Demo&#0095;Gear', '&#109;od_loot/Demo_Gear'])('a letter written as its number is that letter: %s', (folder) => {
    const xml = core(`\t<ce folder="${folder}"><file name="gear&#95;types.xml" type="&#116;ypes"/></ce>`); expect(read(xml).lines).toEqual([LINE]); expect(plan('add', xml).error).toContain('already'); expect(plan('drop', xml).text).toBe(core());
  });
  it('the five names, once and not twice, and a line break or a tab inside a value as a space', () => {
    expect(read(core('<ce folder="a &amp;#95; b"><file name="&lt;&gt;&quot;&apos;.xml" type="types"/></ce>')).lines).toEqual([{ folder: 'a &#95; b', file: '<>"\'.xml', type: 'types' }]);
    for (const eol of ['\n', '\r\n']) expect(read(core('<ce folder="a\n\tb"><file name="x.xml" type="types"/></ce>').replaceAll('\n', eol)).lines[0]!.folder).toBe('a  b');
  });
  it('a hidden sign at the front of a value is not dropped', () => { expect(read(core('<ce folder="\uFEFFmod_loot"><file name="x.xml" type="types"/></ce>')).lines[0]!.folder).toBe('\uFEFFmod_loot'); });
  it.each([
    ['an & on its own', '<ce folder="mod_loot/Demo_Gear&"><file name="gear_types.xml" type="types"/></ce>', { folder: null, file: 'gear_types.xml' }],
    ['a name nobody explains', '<ce folder="&loot;/Demo_Gear"><file name="gear_types.xml" type="types"/></ce>', { folder: null, file: 'gear_types.xml' }],
    ['a number that is no letter', '<ce folder="mod_loot/Demo_Gear"><file name="gear&#0;types.xml" type="types"/></ce>', { folder: 'mod_loot/Demo_Gear', file: null }],
    ['a number far too large', '<ce folder="mod_loot/Demo_Gear"><file name="gear&#x99999999999;types.xml" type="types"/></ce>', { folder: 'mod_loot/Demo_Gear', file: null }],
    ['the same setting twice', '<ce folder="other" folder="mod_loot/Demo_Gear"><file name="gear_types.xml" type="types"/></ce>', { folder: null, file: 'gear_types.xml' }],
    ['no type', '<ce folder="mod_loot/Demo_Gear"><file name="gear_types.xml"/></ce>', GEAR],
    ['other capitals in a tag', '<ce folder="mod_loot/Demo_Gear"><File name="gear_types.xml" type="types"/></ce>', { folder: 'mod_loot/Demo_Gear', file: 'gear_types.xml' }],
    ['other capitals in a block', '<CE folder="mod_loot/Demo_Gear"><file name="gear_types.xml" type="types"/></CE>', { folder: null, file: 'gear_types.xml' }],
    ['a block inside another', '<ce folder="a"><ce folder="mod_loot/Demo_Gear"><file name="gear_types.xml" type="types"/></ce></ce>', { folder: null, file: 'gear_types.xml' }],
    ['a line outside any block', '<file name="mod_loot/Demo_Gear/gear_types.xml" type="types"/>', { folder: null, file: 'mod_loot/Demo_Gear/gear_types.xml' }],
  ])('what cannot be made out is no line, is never passed over, and may still name the file: %s', (_n, xml, about) => {
    const d = read(core(xml)); expect(d.ok).toBe(true); expect(d.lines).toEqual([]); expect(d.odd).toHaveLength(1); expect(d.doubts).toEqual([expect.objectContaining(about)]); expect(d.doubts[0]!.text).toBe(d.odd[0]); expect(mayName(d.doubts[0]!, 'mod_loot/Demo_Gear/gear_types.xml')).toBe(true); expect(mayName(d.doubts[0]!, 'other/x_types.xml'), 'surely another file, only when its name is known').toBe(about.file === null);
  });
  it.each(['name="gear_types.xml"', 'Name="gear_types.xml" type="types"', 'name="gear_types.xml&" type="types"'])('and no second line is written beside one that may name the same place: %s', (l) => { expect(plan('add', core(`<ce folder="mod_loot/Demo_Gear"><file ${l}/></ce>`))).toMatchObject({ edits: [], error: expect.stringContaining('cannot make out') }); });
  it('nor beside one that Windows takes for the same place, because it passes over a dot at the end of a folder', () => { expect(plan('add', core('<ce folder="mod_loot/Demo_Gear."><file name="gear_types.xml" type="types"/></ce>'))).toMatchObject({ edits: [], error: expect.stringContaining('the same file') }); expect(plan('add', core('<ce folder="../x"><file name="gear_types.xml" type="types"/></ce>')).error).toBeUndefined(); });
});

describe('two ways to write one place', () => {
  it('a folder that goes up and comes back is the same place; one that leaves the mission folder is none', () => {
    const key = 'mod_loot/demo_gear/gear_types.xml'; for (const f of ['mod_loot/Demo_Gear/../Demo_Gear', 'db/..\\mod_loot/./Demo_Gear/', 'a/b/../../mod_loot/Demo_Gear']) expect(lineKey(f, 'gear_types.xml'), f).toBe(key);
    for (const f of ['..', 'a/../..', 'a/../../mod_loot/Demo_Gear', 'mod_loot/.. /Demo_Gear', '/mod_loot/Demo_Gear', 'C:/x']) expect(lineKey(f, 'gear_types.xml'), f).toBeNull();
  });
  it('a file is only surely not meant when no way of reading the line leads to it', () => {
    const at = 'mod_loot/Demo_Gear/gear_types.xml'; const may = (folder: string | null, file: string | null) => mayName({ folder, file }, at);
    for (const [f, n] of [['mod_loot/Demo_Gear.', 'gear_types.xml'], ['mod_loot/Demo_Gear ', 'GEAR_types.xml. '], ['/mod_loot/Demo_Gear', 'gear_types.xml'], ['C:\\server\\mod_loot\\Demo_Gear', 'gear_types.xml'], [null, 'gear_types.xml'], ['mod_loot', null], [null, null], ['.', null], ['db', null], ['mod_loot/Other', null]] as const) expect(may(f, n), `${f} ${n}`).toBe(true);
    for (const [f, n] of [['mod_loot/Demo_Cars', 'gear_types.xml'], ['mod_loot/Demo_Gear', 'types.xml'], [null, 'types.xml'], ['../x', 'types.xml']] as const) expect(may(f, n), `${f} ${n}`).toBe(false);
  });
});

describe('taking a line out loses nothing else (X-3)', () => {
  const block = (inner: string, more = '') => core(`\t<ce folder="mod_loot/Demo_Gear"${more}>`, inner, '\t</ce>'); const plainLine = '\t\t<file name="gear_types.xml" type="types" />';
  it.each(['\n', '\r\n'])('a folder with a further setting stays, without the line (%j)', (eol) => { const p = plan('drop', block(plainLine, ' flag="keep"').replaceAll('\n', eol)); expect(p.error).toBeUndefined(); expect(p.text).toBe(core('\t<ce folder="mod_loot/Demo_Gear" flag="keep">', '\t</ce>').replaceAll('\n', eol)); });
  it.each([['a remark in it', '<file name="gear_types.xml" type="types"><!--keep--></file>'], ['words in it', '<file name="gear_types.xml" type="types">keep</file>'], ['an element in it', '<file name="gear_types.xml" type="types"><keep/></file>'], ['a further setting', '<file name="gear_types.xml" type="types" flag="keep"/>']])('a line that holds more than its name and type is left alone, and it says so: %s', (_n, l) => {
    for (const xml of [block(l), block(`${plainLine}\n${l}`), block(l, ' flag="keep"')]) expect(plan('drop', xml)).toMatchObject({ edits: [], error: expect.stringMatching(/holds more than .* by hand/) });
  });
  it('words, remarks and other lines beside it stay', () => {
    expect(plan('drop', core('<ce folder="mod_loot/Demo_Gear">keep <file name="gear_types.xml" type="types"/> this<!-- and this --></ce>')).text).toBe(core('<ce folder="mod_loot/Demo_Gear">keep  this<!-- and this --></ce>'));
    expect(plan('drop', block(`${plainLine}\n\t\t<file name="x.xml"/>`)).text).toBe(block('\t\t<file name="x.xml"/>'));
  });
  it('a line that names the file as something else than loot is not one of these', () => {
    expect(plan('drop', block('\t\t<file name="gear_types.xml" type="events" />'))).toMatchObject({ edits: [], error: expect.stringContaining('"events"') }); expect(plan('drop', block(`${plainLine}\n\t\t<file name="gear_types.xml" type="events" />`))).toMatchObject({ edits: [], error: expect.stringContaining('"events"') });
  });
});

describe('adding a line doubles nothing (X-4)', () => {
  it.each(['keep ', 'keep', '\n keep ', ' &#32;', 'a\tb '])('words in front of the last line are not taken for its indent: %j', (words) => {
    const was = core(`<ce folder="mod_loot/Demo_Gear">${words}<file name="old.xml" type="types"/></ce>`); const p = plan('add', was); expect(p.error).toBeUndefined();
    const added = p.edits.map((e) => dec.decode(e.replacement)).join(''); expect(added.trim()).toBe('<file name="gear_types.xml" type="types" />'); expect(p.edits.every((e) => e.start === e.end)).toBe(true); expect(read(p.text).lines).toHaveLength(2);
  });
  it('white space is still taken over as it is', () => { expect(plan('add', core('  <ce folder="mod_loot/Demo_Gear">', ' \t <file name="old.xml" type="types"/>', '  </ce>')).text).toContain('\n \t <file name="gear_types.xml" type="types" />\n  </ce>'); });
});

const T = (...names: string[]) => parseTypes(enc.encode(`<types>${names.map((n) => `<type name="${n}"><nominal>1</nominal></type>`).join('')}</types>`)).entries;
const mod = (name: string, file = 'types.xml', o: Partial<LootFileIn> = {}): LootFileIn => ({ path: `c/mods/${name}/${file}`, mod: name, inMission: null, inside: [], base: false, entries: T(`${name.replaceAll(' ', '')}1`), strange: [], ...o });
const own: LootFileIn = mod('Added by Studio', 'added_types.xml', { path: `c/mission/${OWN_PLACE.folder}/${OWN_PLACE.file}`, inMission: `${OWN_PLACE.folder}/${OWN_PLACE.file}`, entries: T('Mine') });
const look = (xml: string, ...files: LootFileIn[]) => lootFiles(read(core(xml)), files, files); const line = (folder: string, file: string, type = 'types') => `<ce folder="${folder}"><file name="${file}" type="${type}"/></ce>`;

describe("Studio's own place is never given to a mod (X-2)", () => {
  const thief = mod('Added by Studio', 'added_types.xml'), near = mod('added-by-studio', 'other_types.xml'); const OWN = line(OWN_PLACE.folder, OWN_PLACE.file);
  it('whether its own file is there yet or not, and whatever the file is called', () => { for (const files of [[thief], [thief, own], [near], [near, own]]) expect(look('', ...files).files[0]).toMatchObject({ status: 'no place', place: null, why: expect.stringContaining("Studio keeps for its own loot file") }); });
  it('a line for it is not clear while a mod may be the one that is meant, and is Studio\'s own as soon as its file is there', () => {
    expect(look(OWN, thief).lines[0]).toMatchObject({ how: 'unclear', path: null, could: [thief.path] }); expect(look(OWN, thief, own).lines[0]).toMatchObject({ how: 'here', path: own.path }); expect(look(OWN, near).lines[0]).toMatchObject({ how: 'missing', path: null });
  });
});

describe('a line is a line for a loot file only when it says so (X-5)', () => {
  it('knows the type in any capitals, and nothing else', () => { expect(['types', 'Types', 'events', 'spawnabletypes', ' types'].map((type) => isLootLine({ type }))).toEqual([true, true, false, false, false]); });
  it("a mod's place that is named as something else is not planned, also beside a line that names it as loot; the file has no place until that is put right", () => {
    const g = mod('Demo Gear', 'gear_types.xml'); for (const xml of [line(GEAR.folder, GEAR.file, 'events'), line(GEAR.folder, GEAR.file, 'events') + line(GEAR.folder, GEAR.file), line(GEAR.folder, GEAR.file) + line('MOD_LOOT/demo_gear', GEAR.file, 'events')]) {
      const s = look(xml, g); for (const l of s.lines) expect(l).toMatchObject({ how: 'other kind', path: null, could: [g.path] }); expect(s.files[0]).toMatchObject({ status: 'no place', line: null, maybe: [], why: expect.stringContaining('"events"') });
    }
  });
  it('a loot file in the mission folder that a line names as something else only gets no second line', () => { const x = mod('x', 'x_types.xml', { path: 'c/mission/ce/x_types.xml', inMission: 'ce/x_types.xml' }); expect(look(line('ce', 'x_types.xml', 'events'), x).files[0]).toMatchObject({ status: 'no place', why: expect.stringContaining('"events"') }); expect(look(line('ce', 'x_types.xml', 'events') + line('ce', 'x_types.xml'), x).files[0]).toMatchObject({ status: 'loaded' }); });
});

describe('a file with the same name is a guess, not proof (X-10)', () => {
  it('says so, and prefers the line that surely names it', () => {
    const g = mod('Demo Gear', 'gear_types.xml'); expect(look(line('Extra', GEAR.file), g).files[0]).toMatchObject({ status: 'loaded', guess: true }); expect(look(line(GEAR.folder, GEAR.file), g).files[0]).toMatchObject({ status: 'loaded', guess: false });
    expect(look(line('Extra', GEAR.file) + line(GEAR.folder, GEAR.file), g).files[0]).toMatchObject({ status: 'loaded', guess: false, line: 1, place: GEAR });
  });
});
