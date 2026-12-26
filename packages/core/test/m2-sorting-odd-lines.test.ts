// Codex X-1 of 26 December 2026: a tier line that holds more than its name (a comment, another field, an element) must never be lost, doubled or given to another tier. Such an item stays as it is
// in its file, and Studio knows that before the owner approves anything.
import { describe, it, expect } from 'vitest';
import { applyEdits, changeFor, itemsNow, parseTypes, planNames, verifyEdits } from '../src/index';

const enc = new TextEncoder(), dec = new TextDecoder(); const tiers = new Set(['Tier1', 'Tier2', 'Tier3', 'Tier4']); const defined = { categories: new Set(['tools', 'weapons']), tiers };
const file = (values: string[], eol: string, category = '<category name="tools"/>') => ['<types>', '    <type name="A">', '        <nominal>3</nominal>', '        <min>1</min>', `        ${category}`, ...values.map((v) => `        ${v.replaceAll('\n', eol)}`), '    </type>', '    <type name="B">', '        <nominal>1</nominal>', '        <min>1</min>', '        <value name="Tier1"/>', '    </type>', '</types>', ''].join(eol);
const item = (xml: string) => itemsNow(parseTypes(enc.encode(xml)).entries, { path: 'f', mod: 'M' }, tiers, tiers).get('A')!;

const ODD: [string, string][] = [
  ['a comment', '<value name="Tier2"><!--keep--></value>'], ['another field', '<value name="Tier2" custom="keep"/>'], ['another field in front', '<value custom="keep" name="Tier2"/>'], ['an element', '<value name="Tier2"><custom/></value>'],
  ['text', '<value name="Tier2">keep</value>'], ['a comment on a line of its own', '<value name="Tier2">\n            <!-- keep -->\n        </value>'], ['a group beside its name', '<value name="Tier2" user="G"/>'],
];
const WANTED: [string, string[]][] = [['it goes', ['Tier1']], ['it gives its place to another', ['Tier1', 'Tier3']], ['more are added after it', ['Tier1', 'Tier2', 'Tier3']], ['only the other one changes', ['Tier2', 'Tier3']]];

describe.each([['\n'], ['\r\n']])('a tier line that holds more than its name, line ends %j', (eol) => {
  it.each(ODD.flatMap(([what, line]) => WANTED.map(([how, want]) => [what, how, line, want] as const)))('%s: refused when %s', (_what, _how, line, want) => {
    const plan = planNames(enc.encode(file(['<value name="Tier1"/>', line], eol)), [{ name: 'A', tiers: want }], defined);
    expect(plan).toMatchObject({ edits: [], errors: ['"A" has an unusual layout, so it is not edited.'] });
  });
  it.each(ODD)('%s: the item is sorted in Studio only, and one beside it is not', (_what, line) => {
    const xml = file(['<value name="Tier1"/>', line], eol); expect(item(xml).aside).toBe('layout'); expect(changeFor(item(xml), { category: 'weapons', tiers: ['Tier1'], own: true })).toBeNull();
    expect(itemsNow(parseTypes(enc.encode(xml)).entries, { path: 'f', mod: 'M' }, tiers, tiers).get('B')!.aside).toBeNull();
  });
  it.each<[string, string, string[]]>([
    ['a tier line without a name', '<category name="tools"/>', ['<value name="Tier1"/>', '<value Name="Tier2"/>']], ['a tier line that says nothing', '<category name="tools"/>', ['<value/>']], ['a category without a name', '<category Name="tools"/>', ['<value name="Tier1"/>']], ['two categories, one of them blank', '<category name="tools"/><category name=""/>', ['<value name="Tier1"/>']],
  ])('%s: the writer refuses the entry, and Studio knows that before', (_what, category, lines) => {
    const xml = file(lines, eol, category); expect(planNames(enc.encode(xml), [{ name: 'A', category: 'weapons', tiers: ['Tier3'] }], defined).errors).toEqual(['"A" has an unusual layout, so it is not edited.']); expect(item(xml).aside).toBe('layout');
  });
  it('of two entries with one name it is enough that the second has such a line', () => {
    const one = ['<type name="A">', '<nominal>3</nominal>', '<min>1</min>', '<value name="Tier1"/>', '</type>'], two = one.map((l) => (l.startsWith('<value') ? '<value name="Tier1" custom="keep"/>' : l)); const twice = (...all: string[][]) => ['<types>', ...all.flat(), '</types>', ''].join(eol);
    expect([item(twice(one, two)).aside, item(twice(two, one)).aside, item(twice(one, one)).aside]).toEqual(['layout', 'layout', null]);
  });
  it('is no reason to refuse when nothing about the tiers changes, and a category keeps everything around its name', () => {
    const odd = '<value name="Tier2" custom="keep"><!--keep--></value>'; const same = file([odd], eol); expect(planNames(enc.encode(same), [{ name: 'A', tiers: ['Tier2'] }], defined)).toEqual({ edits: [], items: [], errors: [] });
    const buf = enc.encode(file([odd], eol, '<category name="tools" custom="keep"><!--keep--></category>')); const plan = planNames(buf, [{ name: 'A', category: 'weapons' }], defined);
    expect(dec.decode(applyEdits(buf, plan.edits))).toBe(file([odd], eol, '<category name="weapons" custom="keep"><!--keep--></category>'));
  });
  it('plain lines change as before, whatever stands around them: not one byte of a comment or of another element is lost', () => {
    const lines = ['<!-- a --><value name="Tier1"/><!-- b -->', '<value name="Tier2" ></value > <!-- c -->', "<value name='Tier3' />", '<usage name="Town"><!-- d --></usage>']; const buf = enc.encode(file(lines, eol)); expect(item(file(lines, eol)).aside).toBeNull();
    const to = (want: string[]) => { const plan = planNames(buf, [{ name: 'A', tiers: want }], defined); const out = applyEdits(buf, plan.edits); expect(plan.errors).toEqual([]); expect(verifyEdits(buf, out, plan.edits)).toBeNull(); return dec.decode(out); };
    expect(to(['Tier2'])).toBe(file(['<!-- a --><!-- b -->', lines[1]!, lines[3]!], eol)); expect(to(['Tier1', 'Tier3', 'Tier4'])).toBe(file([lines[0]!, '<value name="Tier4" ></value > <!-- c -->', lines[2]!, lines[3]!], eol));
    expect(to(['Tier1', 'Tier2', 'Tier3', 'Tier4'])).toBe(file([...lines.slice(0, 3), "<value name='Tier4' />", lines[3]!], eol));
  });
});
