// Goal 2 of milestone 2: what History says about the Sorting screen. Nothing of this is a number in a file, so whether it still counts is worked out from what came after it.
import { describe, it, expect } from 'vitest';
import { computeStatuses, type BatchRecord } from '../src/index';
import type { SavedListChange, SortedItems } from '../src/batch/ledger';

const F = 'mods/x/types.xml', L = 'cfglimitsdefinition.xml'; const FILE = { category: 'tools', tiers: ['Tier1'] };
type Part = { items: SortedItems[] } | { list: SavedListChange[] };
const batch = (n: number, ...parts: Part[]): BatchRecord => ({ batch: `B-${String(n).padStart(4, '0')}`, createdAt: 'x', summary: 's', files: [], entries: [], tags: { before: 'a', after: 'b' }, sorting: parts.map((p) => ({ path: 'items' in p ? F : L, proposal: 'P-0001', ...p })) });
const items = (o: Partial<SortedItems>): Part => ({ items: [{ names: ['Hat'], category: 'clothes', group: null, tiers: null, was: FILE, said: '', before: '', ...o }] });
const change = (c: SavedListChange): Part => ({ list: [c] });
const add = (group: string, name: string) => change({ do: 'add', group, category: 'clothes', name, said: `${name} added` }), undoOf = (id: string) => change({ do: 'undo', change: id, said: `undone: ${id}` });
/** Each row as "batch item field: old > new = status". */
const history = (batches: BatchRecord[], inEffect = batches.map((b) => b.batch)) => computeStatuses({ batches, rollbacks: [], inEffect }).map(({ entry: e, status }) => `${e.batch} ${e.item} ${e.field}: ${e.oldValue} > ${e.newValue} = ${status}`);
const rows = (all: string[], field: string) => all.filter((r) => r.includes(` ${field}: `));

describe('History: the list of subcategories', () => {
  it('a change that was undone gave way to the undo, and counts again when that is undone too', () => {
    const name = change({ do: 'rename', group: 'hats', name: 'Headgear', was: 'Hats', said: 'Hats is now called Headgear' });
    expect(history([batch(1, name), batch(2, undoOf('B-0001/0'))]).map((r) => r.split(' = ')[1])).toEqual(['replaced by B-0002', 'in effect']);
    expect(history([batch(1, name), batch(2, undoOf('B-0001/0')), batch(3, undoOf('B-0002/0'))]).map((r) => r.split(' = ')[1])).toEqual(['in effect', 'replaced by B-0003', 'in effect']);
    expect(history([batch(1, name), batch(2, undoOf('B-0001/0'))], ['B-0001']).map((r) => r.split(' = ')[1])).toEqual(['in effect', 'rolled back']);
  });
  it('a newer name, rule or line of tiers takes the place of the older one of that subcategory alone', () => {
    const name = (group: string, to: string) => change({ do: 'rename', group, name: to, was: 'x', said: `${group} is ${to}` }); const rule = (group: string, w: string) => change({ do: 'rule', group, rule: [w], was: [], said: `${group} takes ${w}` }); const tiers = (group: string, t: string) => change({ do: 'tiers', group, tiers: [t], was: [], said: `${group} in ${t}` });
    const end = (...parts: Part[]) => history(parts.map((p, k) => batch(k + 1, p))).map((r) => r.split(' = ')[1]);
    expect(end(name('hats', 'A'), name('hats', 'B'), name('vests', 'C'))).toEqual(['replaced by B-0002', 'in effect', 'in effect']); expect(end(rule('hats', 'aa'), name('hats', 'B'), rule('hats', 'bb'))).toEqual(['replaced by B-0003', 'in effect', 'in effect']);
    expect(end(tiers('hats', 'Tier1'), tiers('hats', 'Tier2'), undoOf('B-0002/0'))).toEqual(['in effect', 'replaced by B-0003', 'in effect']);
  });
  it('what was said of a subcategory gives way when that is removed, merged into another, or never was', () => {
    const name = change({ do: 'rename', group: 'own-1', name: 'B', was: 'A', said: 'A is now called B' }); const end = (last: Part) => history([batch(1, add('own-1', 'A')), batch(2, name), batch(3, last)]).map((r) => r.split(' = ')[1]);
    expect(end(change({ do: 'remove', group: 'own-1', said: 'B removed' }))).toEqual(['replaced by B-0003', 'replaced by B-0003', 'in effect']); expect(end(change({ do: 'merge', group: 'own-1', into: 'hats', said: 'B merged into Hats' }))).toEqual(['replaced by B-0003', 'replaced by B-0003', 'in effect']);
    expect(end(undoOf('B-0001/0'))).toEqual(['replaced by B-0003', 'replaced by B-0003', 'in effect']);
    expect(history([batch(1, add('own-1', 'A')), batch(2, change({ do: 'merge', group: 'hats', into: 'own-1', said: 'Hats merged into A' })), batch(3, undoOf('B-0001/0'))]).map((r) => r.split(' = ')[1])).toEqual(['replaced by B-0003', 'replaced by B-0003', 'in effect']);
  });
});

describe('History: what was approved for an item', () => {
  it('a later subcategory takes the place of the earlier one, for the items it is about', () => {
    const two = items({ names: ['Hat', 'Cap'], group: 'hats', said: 'Hats' }); const r = rows(history([batch(1, two), batch(2, items({ group: 'masks', said: 'Masks', before: 'Hats' }))]), 'subcategory');
    expect(r).toEqual(['B-0001 Hat subcategory:  > Hats = replaced by B-0002', 'B-0001 Cap subcategory:  > Hats = in effect', 'B-0002 Hat subcategory: Hats > Masks = in effect']);
  });
  it('a subcategory that is merged away or removed later is not the one it is in any more', () => {
    for (const last of [change({ do: 'merge', group: 'hats', into: 'masks', said: 'm' }), change({ do: 'remove', group: 'hats', said: 'r' })]) expect(rows(history([batch(1, items({ group: 'hats', said: 'Hats' })), batch(2, last)]), 'subcategory')).toEqual(['B-0001 Hat subcategory:  > Hats = replaced by B-0002']);
    expect(rows(history([batch(1, items({ group: 'hats', said: 'Hats' })), batch(2, change({ do: 'merge', group: 'hats', into: 'masks', said: 'm' })), batch(3, undoOf('B-0002/0'))]), 'subcategory')).toEqual(['B-0001 Hat subcategory:  > Hats = in effect']);
  });
  it('a later choice for the item settles which subcategory it is in, also when that has the same name as before', () => {
    // merged away, chosen again where it was put, and then the merge is undone: the item stays where it was put
    const end = (last: Partial<SortedItems>, c: SavedListChange) => rows(history([batch(1, items({ group: 'hats', said: 'Hats' })), batch(2, change(c)), batch(3, items({ tiers: ['Tier3'], ...last })), batch(4, undoOf('B-0002/0'))]), 'subcategory');
    expect(end({ group: 'masks', said: 'Masks', before: 'Masks' }, { do: 'merge', group: 'hats', into: 'masks', said: 'm' })).toEqual(['B-0001 Hat subcategory:  > Hats = replaced by B-0003']); expect(end({}, { do: 'remove', group: 'hats', said: 'r' })).toEqual(['B-0001 Hat subcategory:  > Hats = replaced by B-0003']);
    expect(end({ group: 'hats', said: 'Hats', before: 'Hats' }, { do: 'rename', group: 'hats', name: 'x', was: 'Hats', said: 'n' })).toEqual(['B-0001 Hat subcategory:  > Hats = in effect']);
    expect(rows(history([batch(1, items({ group: 'hats', said: 'Hats' })), batch(2, items({ category: null, tiers: ['Tier3'], said: 'Hats', before: 'Hats' }))]), 'subcategory')).toEqual(['B-0001 Hat subcategory:  > Hats = in effect']); // that one says nothing of it
  });
  it('when an added subcategory is undone, the one before counts again', () => {
    const later = (o: Partial<SortedItems>) => rows(history([batch(1, items({ group: 'hats', said: 'Hats' })), batch(2, add('own-1', 'Caps'), items({ group: 'own-1', said: 'Caps', before: 'Hats', ...o })), batch(3, undoOf('B-0002/0'))]), 'subcategory').map((r) => r.split(' = ')[1]);
    expect(later({})).toEqual(['in effect', 'replaced by B-0003']); expect(later({ category: 'weapons' })).toEqual(['replaced by B-0002', 'replaced by B-0003']); // it is in another category now, so Hats is not its subcategory
  });
  it('sorted twice while it has no stock: the second goes on from the first, not from the file', () => {
    const first = items({ tiers: ['Tier2'] }); const all = history([batch(1, first), batch(2, items({ category: 'weapons', tiers: ['Tier3'], held: { category: 'clothes', tiers: ['Tier2'] } }))]);
    expect(rows(all, 'categoryInStudio')).toEqual(['B-0001 Hat categoryInStudio: tools > clothes = replaced by B-0002', 'B-0002 Hat categoryInStudio: clothes > weapons = in effect']); expect(rows(all, 'tiersInStudio')).toEqual(['B-0001 Hat tiersInStudio: Tier1 > Tier2 = replaced by B-0002', 'B-0002 Hat tiersInStudio: Tier2 > Tier3 = in effect']);
    // back to what the file says is a change too
    expect(rows(history([batch(1, first), batch(2, items({ ...FILE, held: { category: 'clothes', tiers: ['Tier2'] } }))]), 'tiersInStudio')).toEqual(['B-0001 Hat tiersInStudio: Tier1 > Tier2 = replaced by B-0002', 'B-0002 Hat tiersInStudio: Tier2 > Tier1 = in effect']);
    // the same again changes nothing, and leaves the first one as it is
    expect(rows(history([batch(1, first), batch(2, items({ tiers: ['Tier2'], group: 'hats', said: 'Hats', held: { category: 'clothes', tiers: ['Tier2'] } }))]), 'tiersInStudio')).toEqual(['B-0001 Hat tiersInStudio: Tier1 > Tier2 = in effect']);
  });
  it('what was in Studio only is not any more once it went into the file, apart from what that left as it was', () => {
    const first = batch(1, items({ tiers: ['Tier2'] })); const ends = (o: Partial<SortedItems>) => history([first, batch(2, items({ wrote: true, ...o }))]);
    expect(ends({ tiers: ['Tier2'] })).toEqual(['B-0001 Hat categoryInStudio: tools > clothes = replaced by B-0002', 'B-0001 Hat tiersInStudio: Tier1 > Tier2 = replaced by B-0002']);
    expect(ends({ tiers: null })).toEqual(['B-0001 Hat categoryInStudio: tools > clothes = replaced by B-0002', 'B-0001 Hat tiersInStudio: Tier1 > Tier2 = in effect']); expect(ends({ category: null, tiers: ['Tier2'] })).toEqual(['B-0001 Hat categoryInStudio: tools > clothes = in effect', 'B-0001 Hat tiersInStudio: Tier1 > Tier2 = replaced by B-0002']);
  });
  it('a batch that was rolled back replaces nothing, and items of the same name in two files are two items', () => {
    const second = batch(2, items({ group: 'masks', said: 'Masks', before: 'Hats' })); const first = batch(1, items({ group: 'hats', said: 'Hats' })); expect(rows(history([first, second], ['B-0001']), 'subcategory').map((r) => r.split(' = ')[1])).toEqual(['in effect', 'rolled back']);
    second.sorting![0]!.path = 'mods/y/types.xml'; expect(rows(history([first, second]), 'subcategory').map((r) => r.split(' = ')[1])).toEqual(['in effect', 'in effect']);
  });
});
