// What an approval writes into a loot file: the category and tier lines of the items it is about, and not one byte more.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyEdits, parseLimits, parseTypes, planNames, verifyEdits, type NamesChange } from '../src/index';

const enc = new TextEncoder(), dec = new TextDecoder();
const defined = { categories: new Set(['tools', 'weapons', 'clothes']), tiers: new Set(['Tier1', 'Tier2', 'Tier3', 'Tier4']) };
const run = (xml: string, ...changes: NamesChange[]) => {
  const buf = enc.encode(xml); const plan = planNames(buf, changes, defined); const out = applyEdits(buf, plan.edits);
  expect(verifyEdits(buf, out, plan.edits)).toBeNull();
  return { text: dec.decode(out), plan };
};
const entry = (inner: string[], eol = '\n') => ['<types>', '    <type name="A">', ...inner.map((l) => `        ${l}`), '    </type>', '    <type name="B">', '        <nominal>1</nominal>', '        <value name="Tier1"/>', '    </type>', '</types>', ''].join(eol);
const FULL = ['<nominal>3</nominal>', '<lifetime>10</lifetime>', '<min>1</min>', '<flags count_in_map="1"/>', '<category name="tools"/>', '<usage name="Town"/>', '<value name="Tier1"/>', '<value name="Tier2"/>'];

describe('planNames', () => {
  it('changes a category in place and nothing else', () => {
    const { text, plan } = run(entry(FULL), { name: 'A', category: 'weapons' });
    expect(text).toBe(entry(FULL).replace('category name="tools"', 'category name="weapons"'));
    expect(plan.items).toEqual([{ name: 'A', field: 'category', before: 'tools', after: 'weapons', copy: 0 }]);
  });
  it('adds a category where the game keeps it: after the flags, before the usages', () => {
    const none = FULL.filter((l) => !l.startsWith('<category'));
    expect(run(entry(none), { name: 'A', category: 'tools' }).text).toBe(entry(FULL));
    expect(run(entry(FULL.map((l) => (l.startsWith('<category') ? '<category name=""/>' : l))), { name: 'A', category: 'tools' }).text).toBe(entry(FULL));
  });
  it('keeps the tiers that stay, gives the lines of those that go to those that come, and adds the rest after the last', () => {
    expect(run(entry(FULL), { name: 'A', tiers: ['Tier2', 'Tier3', 'Tier4'] }).text).toBe(entry([...FULL.slice(0, 6), '<value name="Tier3"/>', '<value name="Tier2"/>', '<value name="Tier4"/>']));
    expect(run(entry(FULL), { name: 'A', tiers: ['Tier2'] }).text).toBe(entry(FULL.filter((l) => !l.includes('Tier1'))));
    expect(run(entry(FULL.slice(0, 6)), { name: 'A', tiers: ['Tier1', 'Tier2'] }).text).toBe(entry(FULL));
    expect(run(entry(['<nominal>3</nominal>', '<min>1</min>']), { name: 'A', category: 'tools', tiers: ['Tier1'] }).text).toBe(entry(['<nominal>3</nominal>', '<min>1</min>', '<category name="tools"/>', '<value name="Tier1"/>']));
  });
  it("keeps the file's own way of writing: Windows line ends, a space before the slash, one line per entry, comments", () => {
    const own = ['<nominal>3</nominal>', '<value name="Tier1" />'];
    expect(run(entry(own, '\r\n'), { name: 'A', tiers: ['Tier1', 'Tier2'] }).text).toBe(entry([...own, '<value name="Tier2" />'], '\r\n'));
    const line = (v: string) => `<types><type name="A"><nominal>1</nominal>${v}</type></types>`;
    expect(run(line('<value name="Tier1"></value>'), { name: 'A', tiers: ['Tier1', 'Tier2'] }).text).toBe(line('<value name="Tier1"></value><value name="Tier2"></value>'));
    const noted = ['<nominal>3</nominal>', '<value name="Tier1"/> <!-- only here -->', '<value name="Tier2"/>'];
    expect(run(entry(noted), { name: 'A', tiers: ['Tier1'] }).text).toBe(entry(noted.slice(0, 2)));
  });
  it('corrects the capitals of a tier in place', () => expect(run(entry(['<nominal>1</nominal>', '<value name="tier1"/>']), { name: 'A', tiers: ['Tier1'] }).text).toBe(entry(['<nominal>1</nominal>', '<value name="Tier1"/>'])));
  it('changes every entry of a name that stands in the file twice', () => {
    const twice = '<types><type name="A"><value name="Tier1"/></type><type name="A"><value name="Tier1"/></type></types>';
    const { text, plan } = run(twice, { name: 'A', tiers: ['Tier2'] });
    expect(text).toBe(twice.replaceAll('Tier1', 'Tier2')); expect(plan.items.map((i) => i.copy)).toEqual([0, 1]);
  });
  it('plans nothing where nothing changes', () => expect(run(entry(FULL), { name: 'A', category: 'tools', tiers: ['Tier2', 'Tier1'] }).plan).toEqual({ edits: [], items: [], errors: [] }));
  it.each<[string, NamesChange, RegExp]>([
    ['a category the map does not define', { name: 'A', category: 'Tools' }, /does not define the category "Tools"/],
    ['a tier the map does not define', { name: 'A', tiers: ['Tier1', 'Tier13'] }, /does not define the tier "Tier13"/],
    ['no tiers at all', { name: 'A', tiers: [] }, /at least one tier/],
    ['an item that is not there', { name: 'C', category: 'tools' }, /not in this file/],
  ])('refuses %s, and then writes nothing of the rest either', (_what, change, message) => {
    const { plan } = run(entry(FULL), { name: 'B', tiers: ['Tier2'] }, change);
    expect(plan.errors.join()).toMatch(message); expect(plan.edits).toEqual([]);
  });
  it('refuses a name that would break the file, an item asked for twice, an odd entry and a file that cannot be read', () => {
    const buf = enc.encode(entry(FULL));
    expect(planNames(buf, [{ name: 'A', tiers: ['a"b'] }], { ...defined, tiers: new Set(['a"b']) }).errors.join()).toMatch(/safely/);
    expect(planNames(buf, [{ name: 'A', category: 'tools' }, { name: 'A', category: 'weapons' }], defined).errors.join()).toMatch(/More than one/);
    expect(run(entry([...FULL, '<category name="weapons"/>']), { name: 'A', category: 'clothes' }).plan.errors.join()).toMatch(/unusual layout/);
    expect(run(entry([...FULL, '<value user="Group"/>']), { name: 'A', tiers: ['Tier1'] }).plan.errors.join()).toMatch(/unusual layout/);
    expect(planNames(enc.encode('<types><type'), [{ name: 'A', category: 'tools' }], defined).errors.join()).toMatch(/read-only/);
  });

  // whatever is asked, on the owner's own files: read again, the file says what was asked, and everything else in it is as it was
  it.each(['mods/SNAFU Weapons/SNAFU_types.xml', 'mods/DayZ-Expansion-Bundle/expansion_types.xml', 'mods/MMG Base Storage/MMG_Storage_Types.xml', 'mpmissions/empty.deerisle/db/types.xml'])('gives %s exactly what was asked', (path) => {
    const copy = join(fileURLToPath(new URL('../../..', import.meta.url)), 'server-copy'); const buf = new Uint8Array(readFileSync(join(copy, path)));
    const limits = parseLimits(new Uint8Array(readFileSync(join(copy, 'mpmissions/empty.deerisle/cfglimitsdefinition.xml')))); const names = { categories: limits.categories, tiers: limits.values };
    const doc = parseTypes(buf); const cats = [...names.categories], tiers = [...names.tiers]; const usable = new Map(doc.entries.filter((e) => !e.extraCategories.length && !e.userTiers.length).map((e) => [e.name, e]));
    for (const e of doc.entries) if (e.extraCategories.length || e.userTiers.length) usable.delete(e.name);
    let i = 0; const changes = [...usable.keys()].map((name) => { i++; return { name, ...(i % 3 ? { category: cats[i % cats.length]! } : {}), ...(i % 4 ? { tiers: tiers.filter((_, k) => (i * 7 + k * k) % 3 === 0 || k === i % tiers.length) } : {}) }; });
    const plan = planNames(buf, changes, names); expect(plan.errors).toEqual([]);
    const out = applyEdits(buf, plan.edits); expect(verifyEdits(buf, out, plan.edits)).toBeNull();
    const after = parseTypes(out); const want = new Map(changes.map((c) => [c.name, c])); expect(after.entries).toHaveLength(doc.entries.length);
    const rest = ({ start: _s, end: _e, category: _c, blankCategory: _b, tiers: _t, nominal, min, ...e }: (typeof doc.entries)[number]) => ({ ...e, nominal: nominal?.value, min: min?.value });
    after.entries.forEach((e, k) => {
      const was = doc.entries[k]!, c = want.get(e.name); expect(rest(e)).toEqual(rest(was));
      expect(e.category).toBe(c?.category ?? was.category); expect([...e.tiers].sort()).toEqual([...(c?.tiers ?? was.tiers)].sort());
    });
  });
});
