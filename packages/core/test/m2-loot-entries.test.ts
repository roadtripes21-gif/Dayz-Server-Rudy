// New entries for items that have none: written like the entry of an item of the map's own file, with nothing in stock, and only with names the map defines. Made-up files.
import { describe, it, expect } from 'vitest';
import { applyEdits, parseTypes, planEntries, verifyEdits, type NewEntry } from '../src/index';

const enc = new TextEncoder(), dec = new TextDecoder(); const EMPTY = new Uint8Array(0);
const defined = { categories: new Set(['tools', 'weapons']), tiers: new Set(['Tier1', 'Tier2', 'Tier3']) };
const own = (eol = '\r\n') => enc.encode(['\ufeff<?xml version="1.0" encoding="utf-8"?>', '<types>', '  <type name="Saw">', '    <nominal>15</nominal>', '    <lifetime>7200</lifetime>', '    <!-- once 1200 -->', '    <restock>1800</restock>', '    <min>10</min>', '    <quantmin>-1</quantmin>', '    <flags count_in_map="1" crafted="0" />', '    <category name="tools" />', '    <tag name="shelves" />', '    <usage name="Town" />', '    <value name="Tier1" />', '    <value name="Tier2" />', '  </type>', '  <type name="Half"><nominal>1</nominal></type>', '  <type name="Bare"><nominal>1</nominal><min>1</min></type>', '</types>'].join(eol));
const saw = (name: string, tiers = ['Tier1', 'Tier2'], category = 'tools') => ['    <type name="' + name + '">', '        <nominal>0</nominal>', '        <lifetime>7200</lifetime>', '        <restock>1800</restock>', '        <min>0</min>', '        <quantmin>-1</quantmin>', '        <flags count_in_map="1" crafted="0" />', `        <category name="${category}" />`, '        <tag name="shelves" />', '        <usage name="Town" />', ...tiers.map((t) => `        <value name="${t}" />`), '    </type>'];
const file = (...entries: string[][]) => ['<?xml version="1.0" encoding="UTF-8"?>', '<types>', ...entries.flat(), '</types>', ''];
const run = (into: Uint8Array | null, ...add: NewEntry[]) => { const plan = planEntries(into, own(), add, defined); const out = applyEdits(into ?? EMPTY, plan.edits); expect(verifyEdits(into ?? EMPTY, out, plan.edits)).toBeNull(); return { plan, text: dec.decode(out) }; };

describe('planEntries', () => {
  it("makes the file, with each entry like that of the map's item, nothing in stock and no comment taken along", () => {
    const { text, plan } = run(null, { name: 'BigSaw', like: 'Saw' }); expect(plan.error).toBeUndefined(); expect(text).toBe(file(saw('BigSaw')).join('\r\n'));
    expect(parseTypes(enc.encode(text)).entries).toMatchObject([{ name: 'BigSaw', nominal: { value: 0 }, min: { value: 0 }, category: 'tools', tiers: ['Tier1', 'Tier2'], usages: ['Town'] }]);
  });
  it('gives it another category and other tiers where that is asked', () => {
    expect(run(null, { name: 'Gun', like: 'Saw', category: 'weapons', tiers: ['Tier3'] }).text).toBe(file(saw('Gun', ['Tier3'], 'weapons')).join('\r\n'));
    expect(run(null, { name: 'Gun', like: 'Saw', tiers: ['Tier1', 'Tier3', 'Tier2'] }).text).toBe(file(saw('Gun', ['Tier1', 'Tier2', 'Tier3'])).join('\r\n'));
  });
  it('writes a category and tiers where the item it is like has none', () => {
    const e = parseTypes(enc.encode(run(null, { name: 'New', like: 'Bare', category: 'tools', tiers: ['Tier2'] }).text)).entries[0]!; expect(e).toMatchObject({ category: 'tools', tiers: ['Tier2'], nominal: { value: 0 }, min: { value: 0 } });
  });
  it('adds to a file that is there, at its end, in the line endings of that file, and leaves the rest as it is', () => {
    const was = file(saw('One')).join('\n'); expect(run(enc.encode(was), { name: 'Two', like: 'Saw' }, { name: 'Three', like: 'Saw' }).text).toBe(file(saw('One'), saw('Two'), saw('Three')).join('\n'));
    expect(run(enc.encode('<types></types>'), { name: 'Two', like: 'Saw' }).text).toBe(['<types>', ...saw('Two'), '</types>'].join('\n'));
  });
  it.each([
    ['an item that has an entry in the file', { name: 'one', like: 'Saw' }, 'already'], ['a name that is no class name', { name: 'a b"', like: 'Saw' }, 'class name'], ['an item to be like that is not there', { name: 'A', like: 'Nope' }, 'Nope'],
    ['an item to be like that has only half an entry', { name: 'A', like: 'Half' }, 'Half'], ['a category the map does not define', { name: 'A', like: 'Saw', category: 'hats' }, 'hats'], ['a tier the map does not define', { name: 'A', like: 'Saw', tiers: ['tier1'] }, 'tier1'],
  ] as [string, NewEntry, string][])('refuses %s', (_n, e, says) => { const p = planEntries(enc.encode(file(saw('One')).join('\n')), own(), [e], defined); expect(p.edits).toEqual([]); expect(p.error).toContain(says); });
  it("refuses the same item twice, a name in the map's file that the map does not define, and a file it cannot read", () => {
    expect(planEntries(null, own(), [{ name: 'A', like: 'Saw' }, { name: 'a', like: 'Saw' }], defined).error).toContain('twice');
    expect(planEntries(null, own(), [{ name: 'A', like: 'Saw' }], { ...defined, tiers: new Set(['Tier1']) }).error).toContain('Tier2');
    expect(planEntries(enc.encode('<types/>'), own(), [{ name: 'A', like: 'Saw' }], defined).error).toContain('no room'); expect(planEntries(enc.encode('<types><type></types>'), own(), [{ name: 'A', like: 'Saw' }], defined).error).toBeTruthy(); expect(planEntries(null, enc.encode('<a/>'), [{ name: 'A', like: 'Saw' }], defined).error).toBeTruthy(); expect(planEntries(null, own(), [], defined).error).toBeTruthy();
  });
});
