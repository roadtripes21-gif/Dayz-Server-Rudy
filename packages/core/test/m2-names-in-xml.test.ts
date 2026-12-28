// A name in a loot file can be written in more than one way: with a sign written as a number ("&#97;" is "a"), which is the same name to the game. Studio reads what it says and never touches how it is written (F-552). A space that is not one of XML's four is text (F-554).
import { describe, it, expect } from 'vitest';
import { applyEdits, parseLimits, parseTypes, planNames } from '../src/index';
import { dec, enc } from './helpers';

const type = (name: string, inside = '') => `<type name="${name}"><nominal>5</nominal><min>1</min><flags count_in_map="1"/><category name="weapons"/>${inside}</type>`;
const types = (...t: string[]) => enc(['<types>', ...t, '</types>', ''].join('\n'));

describe('a name written with a number for a sign', () => {
  it('is the name it says, for the item, its category, usage and tiers', () => {
    const d = parseTypes(types(type('a&#97;', '<usage name="Tow&#110;"/><value name="Tier&#x31;"/>'), type('b').replace('weapons', '&#119;eapons'))); const [a, b] = d.entries;
    expect(d.ok).toBe(true); expect([a!.name, a!.usages, a!.tiers, b!.category]).toEqual(['aa', ['Town'], ['Tier1'], 'weapons']); expect(d.entries.map((e) => [e.locked, e.oddNames])).toEqual([['odd-structure', true], [undefined, undefined]]); // its own name is found again by its spelling, so that item is left alone
  });
  it('is the same item as the plain spelling, so the file has it twice', () => { const d = parseTypes(types(type('a&#97;'), type('AA'))); expect(new Set(d.entries.map((e) => e.name.toLowerCase())).size).toBe(1); expect(d.entries.every((e) => e.locked)).toBe(true); });
  it('that Studio cannot tell the meaning of is odd, and keeps its item as it is', () => { const [e] = parseTypes(types(type('a&nosuch;b'))).entries; expect(e!.oddNames).toBe(true); expect(e!.locked).toBeTruthy(); });
  it('in a tier or category that Studio cannot tell the meaning of keeps that one item as it is', () => {
    const [a, b, c] = parseTypes(types(type('one', '<value name="Tier&nosuch;"/>'), type('two').replace('weapons', 'weap&nosuch;ons'), type('three', '<usage name="Town&nosuch;"/>'))).entries; expect([a!.oddNames, b!.oddNames, c!.oddNames]).toEqual([true, true, undefined]);
  });
  it('is not written to when it is the name of the item itself: the writer refuses that too', () => {
    const plan = planNames(types(type('a&#97;', '<value name="Tier1"/>')), [{ name: 'aa', tiers: ['Tier2'] }], { categories: new Set(['weapons']), tiers: new Set(['Tier1', 'Tier2']) }); expect(plan.edits).toEqual([]); expect(plan.errors).toHaveLength(1);
  });
  it("stands for the same name in the map's own lists", () => {
    const l = parseLimits(enc('<lists><categories><category name="t&#111;ols"/></categories><usageflags/><valueflags><value name="Tier&#49;"/></valueflags></lists>')); expect([...l.categories, ...l.values]).toEqual(['tools', 'Tier1']);
  });
  it('is written over only where the tiers really change', () => {
    const buf = types(type('one', '<value name="Tier&#49;"/>'), type('two', '<value name="Tier&#49;"/>')); const plan = planNames(buf, [{ name: 'one', tiers: ['Tier1'] }, { name: 'two', tiers: ['Tier2'] }], { categories: new Set(['weapons']), tiers: new Set(['Tier1', 'Tier2']) });
    expect(plan.errors).toEqual([]); expect(dec(applyEdits(buf, plan.edits))).toBe(dec(buf).replace(/(name="two".*?)Tier&#49;/s, '$1Tier2'));
  });
});

describe('a space that XML does not know as one', () => {
  const map = { categories: new Set(['weapons']), tiers: new Set(['Tier1', 'Tier2']) }; const one = (inside: string) => { const buf = types(type('one', inside)); return { entry: parseTypes(buf).entries[0]!, plan: planNames(buf, [{ name: 'one', tiers: ['Tier2'] }], map), buf }; };
  const signs = [['a hard space', '\u00a0'], ['a wide space', '\u3000'], ['a zero-width mark', '\ufeff']] as const;
  it.each(signs)('%s in a tier line is text: that item keeps its tiers', (_, sign) => { const { entry, plan } = one(`<value name="Tier1">${sign}</value>`); expect(entry.oddNames).toBe(true); expect(plan.errors).toHaveLength(1); expect(plan.edits).toEqual([]); });
  it.each(signs)('%s between two tier lines is still there after a write', (_, sign) => {
    const { plan, buf } = one(`${sign}<value name="Tier1"/>${sign}<value name="Tier2"/>${sign}`); expect(plan.errors).toEqual([]); const after = dec(applyEdits(buf, plan.edits)); expect(after.split(sign).length).toBe(4); expect(parseTypes(enc(after)).entries[0]!.tiers).toEqual(['Tier2']);
  });
  it('a space, a tab and a new line are not', () => { const { entry, plan } = one(' \t\n<value name="Tier1"> \t\n</value>\n'); expect(entry.oddNames).toBeUndefined(); expect(plan.errors).toEqual([]); expect(plan.edits.length).toBeGreaterThan(0); });
});
