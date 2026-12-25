// Goal 2 of milestone 2, "Done means" (docs/records/milestone-2.md, section 5), on the owner's own files (private test files, never in this repository).
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyEdits, changeFor, compareSorting, listNow, mostlySame, parseItemList, parseLimits, parseMarketCategory, parseTypes, planNames, sortItems, verifyEdits, type FamilySort, type ItemFact, type SortFile, type SortInput, type TypesEntry } from '../src/index';

const root = fileURLToPath(new URL('../../..', import.meta.url)); const copy = join(root, 'server-copy');
const bytes = (p: string) => new Uint8Array(readFileSync(join(copy, p)));
const OWN = 'mpmissions/empty.deerisle/db/types.xml';
const FOG = 'mods/Forward Operator Gear/FOG_Types.xml', SNAFU = 'mods/SNAFU Weapons/SNAFU_types.xml';
const MODS = readdirSync(join(copy, 'mods')).flatMap((mod) => readdirSync(join(copy, 'mods', mod)).filter((f) => /types.*\.xml$/i.test(f) && !/spawnable/i.test(f)).map((f) => `mods/${mod}/${f}`));
const COLLECTIBLES = MODS.find((p) => p.includes('Collectibles'))!;
const limits = parseLimits(bytes('mpmissions/empty.deerisle/cfglimitsdefinition.xml'));
const published = parseItemList(new Uint8Array(gunzipSync(readFileSync(join(root, 'reference/brazz-items/2026-12-18/data.json.gz')))));
const market = new Map<string, string>(); const shelf = 'mods/DayZ-Expansion-Bundle/Market';
for (const f of readdirSync(join(copy, shelf))) for (const i of parseMarketCategory(bytes(`${shelf}/${f}`)).items) for (const n of [i.className, ...i.variants]) if (!market.has(n.toLowerCase())) market.set(n.toLowerCase(), f.replace(/\.json$/i, ''));
const file = (path: string): SortFile => ({ path, mod: path === OWN ? null : path.split('/')[1]!, entries: parseTypes(bytes(path)).entries });
const own = file(OWN);
const input = (files: SortFile[], more: Partial<SortInput> = {}): SortInput => ({ files, categories: limits.categories, tiers: limits.values, list: listNow([], limits.categories), published, factsOf: () => [], market, chosen: new Map(), ...more });
const all = sortItems(input([own, ...MODS.map(file)]));
const of = (path: string) => all.families.filter((f) => f.path === path);
const change = (f: FamilySort) => f.items.map((i) => changeFor(i, f));

describe("the owner's files, sorted", () => {
  it('1: the 2,021 Forward Operator Gear entries show as no more than 350 families', () => {
    expect(of(FOG).reduce((n, f) => n + f.items.reduce((m, i) => m + i.copies, 0), 0)).toBe(2021);
    expect(of(FOG).length).toBeLessThanOrEqual(350);
    expect(of(FOG).find((f) => f.name === 'FOG_Vest_FCPC')!.items).toHaveLength(16);
  });

  it('2: all 16 colours of the FCPC vest are clothes, vests, also the four the mod files under weapons', () => {
    const f = of(FOG).find((x) => x.name === 'FOG_Vest_FCPC')!;
    expect(f.items.filter((i) => i.category === 'weapons')).toHaveLength(4);
    expect([f.category, f.group, f.differ]).toEqual(['clothes', 'vests', 'colours']);
  });

  it("3: the SNAFU AK-103 gets the AKM's tiers, and Why? names the AKM and how sure Studio is", () => {
    const f = of(SNAFU).find((x) => x.name === 'SNAFU_AK103A')!;
    expect(f.items[0]!.tiers).toEqual(['Tier4']);
    expect(f.tiers).toEqual(['Tier4', 'Tier5', 'Tier6', 'Tier8']);
    expect([f.category, f.group, f.how, f.based]).toEqual(['weapons', 'assault-rifles', 'match', 'AKM']);
    expect(['high', 'medium']).toContain(f.sure);
    const why = all.why(f.id)!;
    expect(why.match).toMatchObject({ to: 'AKM', used: true, sure: f.tiersSure });
    expect(why.match!.likeness!.sameRounds).toBe(true);
    expect(why.match!.likeness!.compared).toContainEqual({ measure: 'damage', mine: 110, theirs: 110 });
  });

  it('4: what has no good evidence is unknown and left alone', () => {
    const unknown = all.families.filter((f) => f.sure === 'unknown'); expect(unknown.length).toBeGreaterThan(50);
    for (const f of unknown) expect(change(f).every((c) => c === null)).toBe(true);
    expect(of(FOG).find((x) => x.name === 'FOG_NavBoard')).toMatchObject({ category: null, group: null, tiers: null, sure: 'unknown', how: 'none' });
  });

  it('4: with the item facts the sorting is run again and lists what changed', () => {
    const lead = 'FOG_NavBoard';
    const fact: ItemFact = { mod: 'x', sourceFile: 'x', section: 'CfgVehicles', classname: lead, parent: 'PlateCarrierPouches', parentChain: [lead, 'PlateCarrierPouches'], chainStatus: 'resolved', baseMods: [], definedIn: [], conflicts: [], slot: ['Vest'], damage: {}, protection: {}, capacity: {}, inheritedFrom: {}, unreadable: [], entryHash: 'x' };
    const files = [own, file(FOG)]; const before = sortItems(input(files)); const after = sortItems(input(files, { factsOf: (n) => (n === lead ? [fact] : []) }));
    const changed = compareSorting(before, after);
    expect(changed.map((c) => c.name)).toEqual([lead]);
    expect(changed[0]!.from.category).toBeNull(); expect(changed[0]!.to).toMatchObject({ category: 'clothes', group: 'vests' });
    expect(compareSorting(before, sortItems(input(files)))).toEqual([]);
  });

  it('5: the 319 Mega Collectibles entries spelt tier1 are one change to Tier1', () => {
    const rows = of(COLLECTIBLES); expect(rows).toHaveLength(1); const [f] = rows as [FamilySort];
    expect(f.items.reduce((n, i) => n + i.copies, 0)).toBe(319);
    expect([f.how, f.sure, f.differ]).toEqual(['spelling', 'high', 'all']); expect(f.tiers).toEqual(['Tier1']);
    const buf = bytes(COLLECTIBLES);
    const plan = planNames(buf, f.items.flatMap((i) => { const c = changeFor(i, f); return c ? [{ name: i.name, ...c }] : []; }), { categories: limits.categories, tiers: limits.values });
    expect(plan.errors).toEqual([]); expect(plan.edits).toHaveLength(319);
    const after = applyEdits(buf, plan.edits); expect(verifyEdits(buf, after, plan.edits)).toBeNull();
    const text = (b: Uint8Array) => new TextDecoder().decode(b);
    expect(text(after)).toBe(text(buf).replaceAll('<value name="tier1"', '<value name="Tier1"'));
  });

  it('6: nothing with a stock of 0, and nothing marked with a tier that is no place on the map, gets a change to its file entry', () => {
    let aside = 0;
    for (const f of all.families) for (const i of f.items) if (i.stock === 0 || i.tiers.includes('Unique')) { aside++; expect(i.aside).not.toBeNull(); expect(changeFor(i, f)).toBeNull(); }
    expect(aside).toBeGreaterThan(2500);
    expect(of(FOG).flatMap(change).every((c) => c === null)).toBe(true);
  });

  it('7: no suggestion names a category or tier the map does not define', () => {
    for (const f of all.families) { if (f.category !== null) expect(limits.categories.has(f.category)).toBe(true); for (const t of f.tiers ?? []) expect(all.zones).toContain(t); }
    expect(all.zones).toEqual([...limits.values].filter((t) => t !== 'Unique'));
    const rpg = all.families.find((f) => f.name === 'ExpansionRPG7')!;
    expect(rpg.items[0]!.tiers).toEqual(['Tier13']); expect([rpg.group, rpg.tiers, rpg.sure, rpg.how, rpg.note]).toEqual(['launchers', null, 'unknown', 'undefined', 'Tier13']);
  });
});

describe('8: 200 items of the map with their answers hidden', () => {
  // the 200 are taken out of the map's file and given back as the items of an unknown mod, without category and tiers; drawn anew for each number, always the same for one number
  const pool = own.entries.filter((e) => e.category !== null && e.tiers.some((t) => all.zones.includes(t)));
  const draw = (seed: number): TypesEntry[] => { let x = seed; const next = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648; const a = [...pool]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a.slice(0, 200); };
  const score = (seed: number) => {
    const hidden = draw(seed); const out = new Set(hidden);
    const s = sortItems(input([{ ...own, entries: own.entries.filter((e) => !out.has(e)) }, { path: 'mods/hidden/types.xml', mod: 'Hidden', entries: hidden.map((e) => ({ ...e, category: null, tiers: [] })) }]));
    const by = new Map(s.families.flatMap((f) => f.items.map((i) => [i.name, f] as const))); let category = 0, tiers = 0, high = 0, highRight = 0;
    for (const e of hidden) {
      const f = by.get(e.name)!; const right = f.tiers !== null && mostlySame(e.tiers, f.tiers);
      if (f.category === e.category) category++; if (right) tiers++; if (f.tiers && f.tiersSure === 'high') { high++; if (right) highRight++; }
    }
    return { category, tiers, high, highRight };
  };
  const runs = [1, 2, 3, 4, 5].map(score); const mean = (pick: (r: (typeof runs)[number]) => number) => runs.reduce((n, r) => n + pick(r), 0) / runs.length;

  it('puts at least 180 of 200 in the right category (the target)', () => expect(mean((r) => r.category)).toBeGreaterThanOrEqual(180));
  // the target is 140. It is not met, and the owner is told so: docs/records/milestone-2/goal-2.md, G2-1. These two keep the score from getting worse without anyone seeing it
  it('gets most of the tiers right for at least 90 of 200 (the target of 140 is not met)', () => expect(mean((r) => r.tiers)).toBeGreaterThanOrEqual(90));
  it('is right in at least three of four when it says it is very sure', () => expect(mean((r) => r.highRight) / mean((r) => r.high)).toBeGreaterThanOrEqual(0.75));
});
