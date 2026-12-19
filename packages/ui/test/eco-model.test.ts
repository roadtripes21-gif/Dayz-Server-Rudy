import { describe, it, expect } from 'vitest';
import { applyFilters, buildFilters, buildGroups, buildRows, parseWhole, keptOnlyByEdit, sectionsOf, NONE, UNDEFINED } from '../src/economy/model';
import { typesData } from './eco-fixtures';

const data = typesData();
const rows = buildRows(data);
const names = (r: { name: string }[]) => r.map((x) => x.name);

describe('groups: by category, from the files', () => {
  const groups = buildGroups(rows);
  it('lists the defined categories in the order the definitions file gives, with their counts', () => {
    const defined = groups.filter((g) => g.kind === 'defined');
    expect(defined.map((g) => [g.label, g.count])).toEqual([['weapons', 2], ['food', 2], ['tools', 6]]);
  });
  it('puts items with no category (and an empty category name) in a group called "No category", with a warning', () => {
    const g = groups.find((x) => x.key === NONE)!;
    expect(g.label).toBe('No category');
    expect(g.count).toBe(2);
    expect(g.warning).toMatch(/no category/i);
  });
  it('puts every undefined category in one group labelled "not defined in cfglimitsdefinition", with a warning', () => {
    const g = groups.find((x) => x.key === UNDEFINED)!;
    expect(g.label).toMatch(/not defined in cfglimitsdefinition/i);
    expect(g.count).toBe(1);
    expect(g.warning).toMatch(/vehiclesparts/);
  });
  it('shows no empty groups, and the order is defined, then No category, then not defined', () => {
    expect(groups.map((g) => g.kind)).toEqual(['defined', 'defined', 'defined', 'none', 'undefined']);
    const empty = buildGroups(rows.filter((r) => r.category !== 'food'));
    expect(empty.some((g) => g.label === 'food')).toBe(false);
  });
  it('takes names from the data, not from the code (invented category names work the same)', () => {
    const d = typesData();
    d.limits!.categories = ['zzz'];
    d.entries = [{ ...d.entries[0]!, category: 'zzz' }, { ...d.entries[1]!, category: 'qqq' }];
    const g = buildGroups(buildRows(d));
    expect(g.map((x) => [x.label, x.kind])).toEqual([['zzz', 'defined'], ['Not defined in cfglimitsdefinition', 'undefined']]);
  });
  it('without a readable definitions file, every category found is a plain group and nothing is called undefined', () => {
    const d = typesData(); d.limits = null;
    const g = buildGroups(buildRows(d));
    expect(g.some((x) => x.kind === 'undefined')).toBe(false);
    expect(g.filter((x) => x.kind === 'defined').map((x) => x.label)).toEqual(['weapons', 'food', 'tools', 'vehiclesparts']);
  });
});

describe('sections inside a group show the real category name', () => {
  it('the undefined group is split by the category names it holds', () => {
    const d = typesData();
    d.entries.push({ ...d.entries[0]!, name: 'Demo_Lantia', category: 'lantia' });
    const r = buildRows(d);
    const sec = sectionsOf(applyFilters(r, { group: UNDEFINED, tier: 'All', usage: 'All' }));
    expect(sec.map((s) => [s.label, names(s.rows)])).toEqual([['lantia', ['Demo_Lantia']], ['vehiclesparts', ['Demo_Part']]]);
  });
  it('the whole list is in category order with No category last', () => {
    const sec = sectionsOf(applyFilters(rows, { group: 'all', tier: 'All', usage: 'All' }));
    expect(sec.map((s) => s.label)).toEqual(['weapons', 'food', 'tools', 'vehiclesparts', 'No category']);
  });
});

describe('tiers: the whole set, exactly as read, with warnings only', () => {
  it('keeps every tier of an item in file order', () => {
    expect(rows.find((r) => r.name === 'Demo_Rifle')!.tiers.map((t) => t.label)).toEqual(['Tier3', 'Tier2']);
  });
  it('flags a case mismatch (tier1) and an undefined tier (Tier13), never an error', () => {
    const cased = rows.find((r) => r.name === 'Demo_Cased')!.tiers[0]!;
    expect(cased.label).toBe('tier1');
    expect(cased.warn).toMatchObject({ kind: 'case', caseOf: 'Tier1' });
    expect(cased.warn!.message).toMatch(/only by case/);
    expect(rows.find((r) => r.name === 'Demo_Far')!.tiers[0]!.warn).toMatchObject({ kind: 'undefined' });
    expect(rows.find((r) => r.name === 'Demo_Rifle')!.tiers.every((t) => !t.warn)).toBe(true);
  });
  it('shows a user group as a group, defined by the user file', () => {
    const t = rows.find((r) => r.name === 'Demo_Group')!.tiers[0]!;
    expect(t).toMatchObject({ label: 'Tier12 (group)', group: true });
    expect(t.warn).toBeUndefined();
  });
});

describe('Tier and Usage filters', () => {
  const f = buildFilters(rows, data);
  it('the tier chips are the defined names in the definitions order, then the names found that are not defined, then "No tier"', () => {
    expect(f.tiers.map((c) => c.label)).toEqual(['Tier1', 'Tier2', 'Tier3', 'Unique', 'Tier12 (group)', 'Tier13', 'tier1', 'No tier']);
    expect(f.tiers.find((c) => c.label === 'tier1')!.warn).toBeTruthy();
    expect(f.tiers.find((c) => c.label === 'Tier13')!.warn).toBeTruthy();
    expect(f.tiers.find((c) => c.label === 'Tier1')!.warn).toBeFalsy();
  });
  it('the usage chips are the defined usages, then undefined ones found, then "No usage"', () => {
    expect(f.usages.map((c) => c.label)).toEqual(['Military', 'Town', 'Farm', 'No usage']);
  });
  it('an item with several tiers shows under each of them (the filter looks at the whole set)', () => {
    const t = (tier: string) => names(applyFilters(rows, { group: 'all', tier, usage: 'All' }));
    expect(t('Tier2')).toEqual(['Demo_Rifle', 'Demo_Bread']);
    expect(t('Tier1')).toEqual(['Demo_Pistol', 'Demo_Bread']);
    expect(t('tier1')).toEqual(['Demo_Cased']);
    expect(t('Unique')).toEqual(['Demo_Part']);
  });
  it('"No tier" and "No usage" find items that have none', () => {
    expect(names(applyFilters(rows, { group: 'all', tier: 'none', usage: 'All' }))).toEqual(
      ['Demo_Hammer', 'Demo_Loose', 'Demo_Blank', 'Demo_Dup', 'Demo_Dup', 'Demo_Partial']);
    expect(names(applyFilters(rows, { group: 'all', tier: 'All', usage: 'none' }))).toContain('Demo_Part');
  });
  it('group, tier and usage combine', () => {
    expect(names(applyFilters(rows, { group: 'c:food', tier: 'Tier3', usage: 'Farm' }))).toEqual(['Demo_Bread']);
    expect(names(applyFilters(rows, { group: 'c:weapons', tier: 'Tier3', usage: 'Farm' }))).toEqual([]);
  });
});

describe('rows: locked entries and nominal 0', () => {
  it('locked rows keep their reason and cannot be edited', () => {
    const d = rows.filter((r) => r.name === 'Demo_Dup');
    expect(d).toHaveLength(2);
    expect(d.every((r) => r.editable === false && /twice/.test(r.lockedReason!))).toBe(true);
    expect(rows.find((r) => r.name === 'Demo_Partial')!.editable).toBe(false);
  });
  it('a nominal 0 item is listed and editable (never skipped)', () => {
    expect(rows.find((r) => r.name === 'Demo_Pistol')).toMatchObject({ nominal: 0, editable: true });
  });
});

describe('row ids', () => {
  it('every row has its own id, even when two entries have the same name and values (so the list never shows a stale row)', () => {
    const d = typesData();
    d.entries.push({ ...d.entries.find((e) => e.name === 'Demo_Dup')! });
    const ids = buildRows(d).map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('parseWhole', () => {
  it('accepts whole numbers from 0 up and nothing else', () => {
    expect(['0', '15', ' 7 ', '007'].map(parseWhole)).toEqual([0, 15, 7, 7]);
    expect(['', '-1', '1.5', 'abc', '1e3', '99999999999999999'].map(parseWhole)).toEqual([null, null, null, null, null, null]);
  });
  it('accepts 0 to 999 only (R-039): up to 3 digits', () => {
    expect(['0', '1', '999', '007', '000'].map(parseWhole)).toEqual([0, 1, 999, 7, 0]);
    expect(['1000', '0999', '2147483647', '2147483648', '123456789012345', '-1', '+5', '1.5', 'abc', '', '  ', '1 2'].map(parseWhole)).toEqual(Array(12).fill(null));
  });
});

import { isVanillaFile } from '../src/economy/model';
describe('name search', () => {
  const sel = (query: string, over: object = {}) => ({ group: 'all', tier: 'All', usage: 'All', query, ...over });
  it('matches part of a name, ignoring case', () => {
    expect(names(applyFilters(rows, sel('rifle')))).toEqual(['Demo_Rifle']);
    expect(names(applyFilters(rows, sel('DEMO_BR')))).toEqual(['Demo_Bread']);
    expect(names(applyFilters(rows, sel('o_')))).toHaveLength(13);
  });
  it('an empty or blank search means no search', () => {
    expect(applyFilters(rows, sel(''))).toHaveLength(13);
    expect(applyFilters(rows, sel('   '))).toHaveLength(13);
  });
  it('works together with group, tier and usage', () => {
    expect(names(applyFilters(rows, sel('demo_', { group: 'c:food' })))).toEqual(['Demo_Bread', 'Demo_Cased']);
    expect(names(applyFilters(rows, sel('b', { tier: 'Tier3' })))).toEqual(['Demo_Bread']);
    expect(names(applyFilters(rows, sel('rifle', { usage: 'Farm' })))).toEqual([]);
  });
  it('rows with unsent edits (pinned by id) stay in when the search does not match', () => {
    const rifle = rows.find((r) => r.name === 'Demo_Rifle')!;
    expect(names(applyFilters(rows, sel('bread'), new Set([rifle.id])))).toEqual(['Demo_Rifle', 'Demo_Bread']);
  });
  it('rows with unsent edits also stay in when a Group, Tier or Usage chip would hide them (step 7c)', () => {
    const rifle = rows.find((r) => r.name === 'Demo_Rifle')!;
    const pin = new Set([rifle.id]);
    expect(names(applyFilters(rows, sel('', { group: 'c:food' }), pin))).toEqual(['Demo_Rifle', 'Demo_Bread', 'Demo_Cased']);
    expect(names(applyFilters(rows, sel('', { tier: 'Tier1' }), pin))).toContain('Demo_Rifle');
    expect(names(applyFilters(rows, sel('', { usage: 'Farm' }), pin))).toContain('Demo_Rifle');
    expect(names(applyFilters(rows, sel('bread', { group: 'c:food', tier: 'Tier3', usage: 'Farm' }), pin))).toEqual(['Demo_Rifle', 'Demo_Bread']);
  });
  it('counts the rows that are shown only because of unsent edits', () => {
    const rifle = rows.find((r) => r.name === 'Demo_Rifle')!, bread = rows.find((r) => r.name === 'Demo_Bread')!;
    expect(keptOnlyByEdit(rows, sel('', { group: 'c:food' }), new Set([rifle.id, bread.id]))).toBe(1); // bread matches on its own
    expect(keptOnlyByEdit(rows, sel(''), new Set([rifle.id]))).toBe(0);
    expect(keptOnlyByEdit(rows, sel('zzz', { group: 'c:food' }), new Set([rifle.id, bread.id]))).toBe(2);
    expect(keptOnlyByEdit(rows, sel('zzz'), new Set())).toBe(0);
  });
  it('does not treat the text as a pattern', () => {
    expect(applyFilters(rows, sel('.*'))).toHaveLength(0);
    expect(applyFilters(rows, sel('('))).toHaveLength(0);
  });
});
describe('isVanillaFile', () => {
  it('is the types file in a db folder; anything else is a mod file', () => {
    expect(isVanillaFile('server-copy/mpmissions/x.map/db/types.xml')).toBe(true);
    expect(isVanillaFile('server-copy/mods/Foo/types.xml')).toBe(false);
    expect(isVanillaFile('server-copy/mods/Foo/db/foo_types.xml')).toBe(false);
  });
});
