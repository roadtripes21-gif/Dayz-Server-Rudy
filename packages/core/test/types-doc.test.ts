import { describe, it, expect } from 'vitest';
import { parseTypes, planTypesChanges, applyEdits, verifyEdits, tokenizeXml, proposeNominal } from '../src/index';
import { enc, withBom, dec } from './helpers';

// SYNTHETIC fixture modelled on the layout of a vanilla types.xml (BOM, CRLF, 2-space indent, no final newline).
const entry = (name: string, nominal: number, min: number, extra = '') =>
  `  <type name="${name}">\r\n    <nominal>${nominal}</nominal>\r\n    <lifetime>7200</lifetime>\r\n    <restock>1800</restock>\r\n` +
  `    <min>${min}</min>\r\n    <quantmin>-1</quantmin>\r\n    <quantmax>-1</quantmax>\r\n    <cost>100</cost>\r\n` +
  `    <flags count_in_cargo="0" count_in_hoarder="0" count_in_map="1" count_in_player="0" crafted="0" deloot="0" />\r\n` +
  `    <category name="weapons" />\r\n${extra}  </type>\r\n`;
const doc = (...entries: string[]) => withBom('<?xml version="1.0" encoding="utf-8"?>\r\n<types>\r\n' + entries.join('') + '</types>');

describe('parseTypes (synthetic)', () => {
  it('lists entries with exact name matching and the spans of nominal and min', () => {
    const buf = doc(entry('ACOGOptic', 15, 10), entry('ACOGOptic_6x', 15, 10));
    const d = parseTypes(buf);
    expect(d.ok).toBe(true);
    expect(d.entries.map((x) => x.name)).toEqual(['ACOGOptic', 'ACOGOptic_6x']);
    const first = d.entries[0]!;
    expect(dec(buf.subarray(first.nominal!.start, first.nominal!.end))).toBe('15');
    expect(dec(buf.subarray(first.min!.start, first.min!.end))).toBe('10');
    expect(first.locked).toBeUndefined();
  });
  it('locks the entry (not the file) for duplicate names, partial entries and odd values', () => {
    const partial = '  <type name="Partial">\r\n    <lifetime>14400</lifetime>\r\n  </type>\r\n';
    const odd = entry('Odd', 15, 10).replace('<nominal>15</nominal>', '<nominal>1.5</nominal>');
    const buf = doc(entry('Dup', 1, 0), entry('Dup', 2, 0), partial, odd, entry('Fine', 5, 3));
    const d = parseTypes(buf);
    expect(d.ok).toBe(true);
    const by = (n: string) => d.entries.filter((x) => x.name === n);
    expect(by('Dup').every((x) => x.locked === 'duplicate-name')).toBe(true);
    expect(by('Partial')[0]!.locked).toBe('partial-entry');
    expect(by('Odd')[0]!.locked).toBe('unparseable-value');
    expect(by('Fine')[0]!.locked).toBeUndefined();
  });
  it('two names that differ by capitals only may be one item to the game, so both entries are locked (F-520)', () => {
    const d = parseTypes(doc(entry('Some_Gun', 1, 1), entry('Fine', 5, 3), entry('Some_GUN', 1, 1)));
    expect(d.ok).toBe(true); expect(d.entries.map((e) => [e.name, e.locked])).toEqual([['Some_Gun', 'duplicate-name'], ['Fine', undefined], ['Some_GUN', 'duplicate-name']]);
  });
  it('ignores <type> inside comments', () => {
    const buf = enc('<types>\n<!-- <type name="ghost"><nominal>9</nominal><min>1</min></type> -->\n<type name="real"><nominal>1</nominal><min>0</min></type>\n</types>');
    expect(parseTypes(buf).entries.map((x) => x.name)).toEqual(['real']);
  });
  it('is not ok (read-only) for other schemas and unsafe files', () => {
    expect(parseTypes(enc('<spawnabletypes><type name="a"><attachments/></type></spawnabletypes>')).ok).toBe(false);
    expect(parseTypes(enc('<types><type name="a"><nominal>1</nominal>')).ok).toBe(false);
    expect(parseTypes(enc('<types>\r\n<type name="a"/>\n</types>')).ok).toBe(false); // mixed EOL
  });
});

describe('planTypesChanges (synthetic)', () => {
  it('changes only nominal and min of the named entry; every other byte is identical', () => {
    const buf = doc(entry('ACOGOptic', 15, 10), entry('ACOGOptic_6x', 15, 10));
    const d = parseTypes(buf);
    const plan = planTypesChanges(d, [{ name: 'ACOGOptic', nominal: 30, min: 20 }]);
    expect(plan.errors).toEqual([]);
    const out = applyEdits(buf, plan.edits);
    expect(verifyEdits(buf, out, plan.edits)).toBeNull();
    const text = dec(out);
    expect(text).toContain('<type name="ACOGOptic">\r\n    <nominal>30</nominal>');
    expect(text).toContain('<min>20</min>');
    // the neighbour with the similar name is untouched
    const after = parseTypes(out);
    const six = after.entries.find((x) => x.name === 'ACOGOptic_6x')!;
    expect(six.nominal!.value).toBe(15);
    expect(six.min!.value).toBe(10);
    // BOM, CRLF and the missing final newline are preserved
    expect(out[0]).toBe(0xef);
    expect(text.endsWith('</types>')).toBe(true);
    expect(text.includes('\n') && !/[^\r]\n/.test(text)).toBe(true);
    expect(tokenizeXml(out).ok).toBe(true);
  });
  it('reports before and after per field and skips unchanged values', () => {
    const d = parseTypes(doc(entry('A', 15, 10)));
    const plan = planTypesChanges(d, [{ name: 'A', nominal: 15, min: 12 }]);
    expect(plan.items).toEqual([
      { name: 'A', field: 'nominal', before: 15, after: 15, status: 'unchanged' },
      { name: 'A', field: 'min', before: 10, after: 12, status: 'planned' },
    ]);
    expect(plan.edits).toHaveLength(1);
  });
  it('refuses locked entries and unknown names without editing anything', () => {
    const buf = doc(entry('Dup', 1, 0), entry('Dup', 2, 0));
    const plan = planTypesChanges(parseTypes(buf), [{ name: 'Dup', nominal: 5 }, { name: 'Nope', nominal: 5 }]);
    expect(plan.edits).toEqual([]);
    expect(plan.items.map((i) => i.status)).toEqual(['locked', 'unknown-name']);
  });
  it('is case-sensitive on names (types.xml names are exact)', () => {
    const plan = planTypesChanges(parseTypes(doc(entry('AKM', 1, 0))), [{ name: 'akm', nominal: 5 }]);
    expect(plan.items[0]!.status).toBe('unknown-name');
  });
  it('rejects values that are not whole non-negative integers', () => {
    const d = parseTypes(doc(entry('A', 15, 10)));
    for (const bad of [-1, 1.5, NaN, 2 ** 53]) {
      const plan = planTypesChanges(d, [{ name: 'A', nominal: bad }]);
      expect(plan.errors.length).toBeGreaterThan(0);
      expect(plan.edits).toEqual([]);
    }
  });
  it('warns, without blocking, when an explicit min is above nominal', () => {
    const plan = planTypesChanges(parseTypes(doc(entry('A', 15, 10))), [{ name: 'A', nominal: 5, min: 9 }]);
    expect(plan.warnings.join(' ')).toMatch(/min.*above.*nominal/i);
    expect(plan.edits.length).toBe(2);
  });
  it('handles a nominal of 0 and changes to and from it', () => {
    const buf = doc(entry('Z', 0, 0));
    const d = parseTypes(buf);
    const p = proposeNominal(d.entries[0]!, 10);
    expect(p).toMatchObject({ oldNominal: 0, oldMin: 0, newNominal: 10, newMin: 6, rule: 'raise-from-zero-60pct' });
    const plan = planTypesChanges(d, [{ name: 'Z', nominal: p.newNominal, min: p.newMin }]);
    expect(dec(applyEdits(buf, plan.edits))).toContain('<nominal>10</nominal>');
  });
  it('can write numbers with a different digit count (e.g. 9 -> 10, 100 -> 5)', () => {
    const buf = doc(entry('A', 9, 5), entry('B', 100, 50));
    const plan = planTypesChanges(parseTypes(buf), [{ name: 'A', nominal: 10 }, { name: 'B', nominal: 5, min: 2 }]);
    const out = applyEdits(buf, plan.edits);
    expect(verifyEdits(buf, out, plan.edits)).toBeNull();
    const after = parseTypes(out);
    expect(after.entries.map((x) => [x.name, x.nominal!.value, x.min!.value])).toEqual([['A', 10, 5], ['B', 5, 2]]);
  });
});

describe('F-179: lowering nominal below the existing min warns', () => {
  it('a nominal-only change to below the min carries a warning and still plans the edit', () => {
    const plan = planTypesChanges(parseTypes(doc(entry('A', 15, 10))), [{ name: 'A', nominal: 3 }]);
    expect(plan.warnings.join(' ')).toMatch(/nominal.*below.*min/i);
    expect(plan.edits.length).toBe(1);
  });
  it('no warning when nominal stays at or above the min, or when min is given too', () => {
    expect(planTypesChanges(parseTypes(doc(entry('A', 15, 10))), [{ name: 'A', nominal: 10 }]).warnings).toEqual([]);
    expect(planTypesChanges(parseTypes(doc(entry('A', 15, 10))), [{ name: 'A', nominal: 3, min: 2 }]).warnings).toEqual([]);
  });
});
