import { describe, it, expect } from 'vitest';
import { parseTypes, parseLimits, checkTypesNames, planTypesChanges, applyEdits } from '../src/index';
import { enc, withBom, dec } from './helpers';

// SYNTHETIC fixtures (GR-033), modelled on the layout of the real files.
const t = (name: string, body: string) => `  <type name="${name}">\r\n    <nominal>5</nominal>\r\n    <min>2</min>\r\n${body}  </type>\r\n`;
const types = (...e: string[]) => withBom('<?xml version="1.0" encoding="utf-8"?>\r\n<types>\r\n' + e.join('') + '</types>');
const limits = enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<lists>
\t<categories><category name="weapons"/><category name="food"/></categories>
\t<tags><tag name="floor"/></tags>
\t<usageflags><usage name="Military"/><usage name="Town"/></usageflags>
\t<valueflags><value name="Tier1"/><value name="Tier2"/><value name="Unique"/></valueflags>
</lists>`);
const userLimits = enc(`<user_lists>
  <usageflags><user name="TownVillage"><usage name="Town" /></user></usageflags>
  <valueflags><user name="Tier12"><value name="Tier1" /><value name="Tier2" /></user></valueflags>
</user_lists>`);

describe('parseTypes: category, tiers, usages (read only)', () => {
  it('reads the category, every tier and every usage, in file order', () => {
    const d = parseTypes(types(t('A', '    <category name="weapons" />\r\n    <usage name="Military" />\r\n    <value name="Tier3" />\r\n    <value name="Tier1" />\r\n    <usage name="Town"/>\r\n')));
    const e = d.entries[0]!;
    expect(e.category).toBe('weapons');
    expect(e.tiers).toEqual(['Tier3', 'Tier1']);
    expect(e.usages).toEqual(['Military', 'Town']);
    expect(d.ok).toBe(true);
    expect(e.locked).toBeUndefined();
  });
  it('gives no category (null) and empty lists when absent, without locking the entry', () => {
    const e = parseTypes(types(t('B', ''))).entries[0]!;
    expect(e.category).toBeNull();
    expect(e.tiers).toEqual([]);
    expect(e.usages).toEqual([]);
    expect(e.locked).toBeUndefined();
  });
  it('reads self-closed and open forms alike, and does not read inside comments', () => {
    const e = parseTypes(types(t('C', '    <category name="food"/>\r\n    <!-- <usage name="Ghost" /> -->\r\n    <value name="Unique"/>\r\n'))).entries[0]!;
    expect(e.category).toBe('food');
    expect(e.usages).toEqual([]);
    expect(e.tiers).toEqual(['Unique']);
  });
  it('keeps names exactly as written (case and spaces are not normalised)', () => {
    const e = parseTypes(types(t('D', '    <category name="KMUCKeycard" />\r\n    <usage name="weird usage" />\r\n'))).entries[0]!;
    expect(e.category).toBe('KMUCKeycard');
    expect(e.usages).toEqual(['weird usage']);
  });
  it('records a user group reference (user="...") separately; it is not a plain name', () => {
    const e = parseTypes(types(t('E', '    <value user="Tier12" />\r\n    <usage user="TownVillage" />\r\n    <usage name="Military" />\r\n'))).entries[0]!;
    expect(e.tiers).toEqual([]);
    expect(e.usages).toEqual(['Military']);
    expect(e.userTiers).toEqual(['Tier12']);
    expect(e.userUsages).toEqual(['TownVillage']);
  });
  it('more than one category: the first is shown and the entry is flagged, never locked or changed', () => {
    const e = parseTypes(types(t('F', '    <category name="food" />\r\n    <category name="weapons" />\r\n'))).entries[0]!;
    expect(e.category).toBe('food');
    expect(e.extraCategories).toEqual(['weapons']);
    expect(e.locked).toBeUndefined();
  });
  it('a category with no name attribute counts as no category', () => {
    const e = parseTypes(types(t('G', '    <category />\r\n'))).entries[0]!;
    expect(e.category).toBeNull();
  });
  it('an empty category name (name="") counts as no category and is flagged, not shown as a group named ""', () => {
    const e = parseTypes(types(t('H', '    <category name="" />\r\n'))).entries[0]!;
    expect(e.category).toBeNull();
    expect(e.blankCategory).toBe(true);
    expect(parseTypes(types(t('I', ''))).entries[0]!.blankCategory).toBe(false);
  });
  it('writes are unchanged: only nominal and min bytes change, tags stay as they were', () => {
    const buf = types(t('A', '    <category name="weapons" />\r\n    <usage name="Military" />\r\n    <value name="Tier3" />\r\n'));
    const d = parseTypes(buf);
    const plan = planTypesChanges(d, [{ name: 'A', nominal: 9, min: 5 }]);
    expect(plan.edits).toHaveLength(2);
    const out = applyEdits(buf, plan.edits);
    expect(dec(out)).toBe(dec(buf).replace('<nominal>5</nominal>', '<nominal>9</nominal>').replace('<min>2</min>', '<min>5</min>'));
    const e = parseTypes(out).entries[0]!;
    expect([e.category, e.tiers, e.usages]).toEqual(['weapons', ['Tier3'], ['Military']]);
  });
});

describe('parseLimits', () => {
  it('reads the defined categories, usages and tier values (and tags) from cfglimitsdefinition.xml', () => {
    const l = parseLimits(limits, userLimits);
    expect(l.ok).toBe(true);
    expect([...l.categories]).toEqual(['weapons', 'food']);
    expect([...l.usages]).toEqual(['Military', 'Town']);
    expect([...l.values]).toEqual(['Tier1', 'Tier2', 'Unique']);
    expect([...l.userUsages]).toEqual(['TownVillage']);
    expect([...l.userValues]).toEqual(['Tier12']);
  });
  it('works without a user file', () => {
    const l = parseLimits(limits);
    expect(l.ok).toBe(true);
    expect(l.userUsages.size).toBe(0);
  });
  it('is not ok, with a plain issue, for a wrong root or bad XML; nothing is invented', () => {
    const l = parseLimits(enc('<types></types>'));
    expect(l.ok).toBe(false);
    expect(l.issues.length).toBeGreaterThan(0);
    expect(l.categories.size).toBe(0);
    expect(parseLimits(enc('<lists><categories>')).ok).toBe(false);
  });
});

describe('checkTypesNames (warnings only)', () => {
  const l = parseLimits(limits, userLimits);
  it('warns about a category, usage or tier that is not defined, naming the entry', () => {
    const d = parseTypes(types(t('A', '    <category name="nope" />\r\n    <usage name="Mars" />\r\n    <value name="Tier9" />\r\n    <value name="Tier1" />\r\n')));
    const w = checkTypesNames(d, l);
    expect(w.map((x) => [x.entry, x.kind, x.name])).toEqual([['A', 'category', 'nope'], ['A', 'usage', 'Mars'], ['A', 'tier', 'Tier9']]);
    for (const x of w) expect(x.message).toContain('A');
  });
  it('is case sensitive, as the game files are written', () => {
    const d = parseTypes(types(t('A', '    <category name="Weapons" />\r\n')));
    expect(checkTypesNames(d, l)).toHaveLength(1);
  });
  it('accepts user groups only if the user file defines them', () => {
    const d = parseTypes(types(t('A', '    <value user="Tier12" />\r\n    <value user="Tier99" />\r\n    <usage user="TownVillage" />\r\n')));
    expect(checkTypesNames(d, l).map((x) => x.name)).toEqual(['Tier99']);
  });
  it('flags extra categories', () => {
    const d = parseTypes(types(t('A', '    <category name="food" />\r\n    <category name="weapons" />\r\n')));
    expect(checkTypesNames(d, l).map((x) => x.kind)).toEqual(['extra-category']);
  });
  it('says when an undefined name differs from a defined one only by case', () => {
    const d = parseTypes(types(t('A', '    <value name="tier1" />\r\n    <usage name="military" />\r\n    <category name="FOOD" />\r\n    <value name="Tier9" />\r\n')));
    const w = checkTypesNames(d, l);
    expect(w.map((x) => [x.name, x.caseOf ?? null])).toEqual([['FOOD', 'food'], ['military', 'Military'], ['tier1', 'Tier1'], ['Tier9', null]]);
    expect(w.find((x) => x.name === 'tier1')!.message).toMatch(/only by case/i);
  });
  it('warns about an empty category name', () => {
    const w = checkTypesNames(parseTypes(types(t('A', '    <category name="" />\r\n'))), l);
    expect(w.map((x) => x.kind)).toEqual(['category']);
    expect(w[0]!.message).toMatch(/empty/i);
  });
  it('a clean entry gives no warnings', () => {
    const d = parseTypes(types(t('A', '    <category name="food" />\r\n    <usage name="Town" />\r\n    <value name="Unique" />\r\n')));
    expect(checkTypesNames(d, l)).toEqual([]);
  });
});
