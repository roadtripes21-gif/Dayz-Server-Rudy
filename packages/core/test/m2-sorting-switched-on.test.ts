// Codex X-6 of 26 December 2026. An item with a tier that is no place on the map ("Unique" on some) is left alone in its file until the owner switches it on: it has stock, and he picks its tiers himself.
import { describe, it, expect } from 'vitest';
import { changeFor, listNow, parseTypes, sortItems, type Chosen, type SortInput } from '../src/index';

const categories = new Set(['weapons', 'clothes', 'tools']); const tiers = new Set(['Tier1', 'Tier2', 'Tier3', 'Hidden']);
const type = (name: string, n: number, c: string, v: string[]) => `<type name="${name}"><nominal>${n}</nominal><min>1</min><category name="${c}"/>${v.map((t) => `<value name="${t}"/>`).join('')}</type>`;
const entries = (...t: string[]) => parseTypes(new TextEncoder().encode(`<types>${t.join('')}</types>`)).entries;
const own = [type('Place', 5, 'tools', ['Tier1', 'Tier2', 'Tier3']), type('Vest_Black', 5, 'clothes', ['Tier2']), type('Vest_Green', 5, 'clothes', ['Tier2'])];
const sort = (mod: string[], more: Partial<SortInput> = {}) => sortItems({ files: [{ path: 'own', mod: null, entries: entries(...own) }, { path: 'mod', mod: 'Mod', entries: entries(...mod) }], categories, tiers, list: listNow([], categories), published: null, factsOf: () => [], market: new Map(), chosen: new Map(), ...more }).families;
const HIS = { category: 'clothes', tiers: ['Tier1', 'Tier3'], own: true };

describe('an item with a tier that is no place on the map', () => {
  it('is written once it has stock and the owner picked its tiers himself', () => {
    const f = sort([type('X_Vest', 4, 'weapons', ['Hidden'])])[0]!; expect(f.items[0]!.aside).toBe('not a place'); expect(changeFor(f.items[0]!, HIS)).toEqual({ category: 'clothes', tiers: ['Tier1', 'Tier3'] });
  });
  it.each<[string, number, string[], Parameters<typeof changeFor>[1]]>([
    ['while it has no stock', 0, ['Hidden'], HIS], ['when he did not pick them himself', 4, ['Hidden'], { ...HIS, own: false }], ['when he only chose a category', 4, ['Hidden'], { ...HIS, tiers: null }], ['when he picked none', 4, ['Hidden'], { ...HIS, tiers: [] }],
  ])('stays as it is %s', (_when, n, v, want) => expect(changeFor(sort([type('X_Vest', n, 'weapons', v)])[0]!.items[0]!, want)).toBeNull());
  it('an entry Studio does not edit stays as it is, also when he picks its tiers himself', () => {
    const f = sort([type('X_Vest', 4, 'weapons', ['Hidden']).replace('</type>', '<value user="G"/></type>')])[0]!; expect(f.items[0]!.aside).toBe('layout'); expect(changeFor(f.items[0]!, HIS)).toBeNull();
  });
  it('gets no tiers from Studio once it has stock: the owner is asked, and "Tick every High" leaves it alone', () => {
    const f = sort([type('X_Vest', 4, 'clothes', ['Hidden'])])[0]!; expect(f).toMatchObject({ how: 'special', tiers: null, tiersSure: 'unknown', sure: 'unknown', note: 'Hidden', category: 'clothes', group: 'vests' });
    expect(sort([type('X_Vest', 0, 'clothes', ['Hidden'])])[0]).toMatchObject({ how: 'match', tiers: ['Tier2'] }); // without stock it is only sorted in Studio, as before
  });
  it('is a row of its own, so that the other colours of its family keep their suggestion', () => {
    const mod = [type('X_Vest_Black', 4, 'clothes', ['Hidden']), type('X_Vest_Green', 0, 'clothes', ['Hidden']), type('X_Vest_Red', 4, 'clothes', ['Tier1']), type('X_Vest_Blue', 4, 'clothes', ['Tier1'])]; const rows = sort(mod);
    expect(rows.map((f) => [f.items.map((i) => i.name), f.how, f.tiers])).toEqual([[['X_Vest_Blue', 'X_Vest_Green', 'X_Vest_Red'].sort(), 'match', ['Tier2']], [['X_Vest_Black'], 'special', null]].map(([n, ...r]) => [expect.arrayContaining(n as string[]), ...r])); expect(new Set(rows.map((f) => f.id)).size).toBe(2);
    expect(sort(mod.map((m) => m.replace('<nominal>4', '<nominal>0'))).map((f) => f.items.length)).toEqual([4]); // without stock nothing sets them apart
  });
  describe('keeps its own row once the owner switched it on, so that nothing offers to give it the tiers of its family, or them its own', () => {
    const colours = (gold: string[], rest = ['Tier1'], stock = 4) => [type('X_Vest_Gold', stock, 'clothes', gold), ...['Red', 'Blue', 'Black'].map((c) => type(`X_Vest_${c}`, 4, 'clothes', rest))]; const pick = (tiers: string[], given: string[]): Chosen => ({ category: 'clothes', group: 'vests', tiers, given });
    const seen = (mod: string[], chosen: [string, Chosen][]) => sort(mod, { chosen: new Map(chosen.map(([n, c]) => [`mod\0X_Vest_${n}`, c])) }).map((f) => [f.items.length, f.how, f.tiers, f.approved]); const GOLD: [string, Chosen] = ['Gold', pick(['Tier3'], ['Hidden'])];
    it('the rest not decided yet', () => expect(seen(colours(['Tier3']), [GOLD])).toEqual([[3, 'match', ['Tier2'], 'none'], [1, 'yours', ['Tier3'], 'all']]));
    it('the rest approved as Studio said', () => expect(seen(colours(['Tier3'], ['Tier2']), [GOLD, ...['Red', 'Blue', 'Black'].map((c): [string, Chosen] => [c, pick(['Tier2'], ['Tier1'])])])).toEqual([[3, 'yours', ['Tier2'], 'all'], [1, 'yours', ['Tier3'], 'all']]));
    it('its stock back at 0', () => expect(seen(colours(['Tier3'], ['Tier1'], 0), [GOLD])).toEqual([[3, 'match', ['Tier2'], 'none'], [1, 'yours', ['Tier3'], 'all']]));
    it('but not when he only sorted it in Studio, with its family, or when its mod gives it a place itself since', () => {
      expect(seen(colours(['Hidden'], ['Tier2'], 0), ['Gold', 'Red', 'Blue', 'Black'].map((c) => [c, pick(['Tier2'], c === 'Gold' ? ['Hidden'] : ['Tier1'])]))).toEqual([[4, 'yours', ['Tier2'], 'all']]); expect(seen(colours(['Tier1']), [GOLD]).map((r) => r[0])).toEqual([4]);
    });
  });
  it('also when its tier is misspelt too, and one alone has its own name', () => {
    const rows = sort([type('X_Vest_Gold', 4, 'clothes', ['hidden']), type('X_Vest_Red', 4, 'clothes', ['Tier1']), type('X_Vest_Blue', 4, 'clothes', ['Tier1'])]); expect(rows.map((f) => [f.name, f.differ, f.how, f.note])).toEqual([['X_Vest', 'colours', 'match', null], ['X_Vest_Gold', null, 'special', 'Hidden']]);
  });
  it('once he approved its tiers, those count', () => {
    const chosen = new Map<string, Chosen>([['mod\0X_Vest', { category: 'clothes', group: 'vests', tiers: ['Tier3'] }]]); expect(sort([type('X_Vest', 4, 'clothes', ['Hidden'])], { chosen })[0]).toMatchObject({ how: 'yours', tiers: ['Tier3'], approved: 'all', instead: null });
  });
});
