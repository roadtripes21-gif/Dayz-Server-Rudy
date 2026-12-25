// The zones of a map from areaflags.map: made-up little maps first, then the owner's own map (private test files) against the known answer in docs/research/tier-map.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTierMap, tierGrid, zoneNames } from '../src/index';

/** A map as DayZ stores it: `zones[row][column]`, first row south. The usages are filled with 0xffff, so a mix-up of the two blocks shows. */
function map(zones: number[][], over: { header?: Partial<Record<number, number>>; metres?: number } = {}): Uint8Array {
  const rows = zones.length, columns = zones[0]!.length, metres = over.metres ?? 4;
  const head = [columns, rows, columns * metres, rows * metres, 16, 0];
  for (const [at, value] of Object.entries(over.header ?? {})) head[Number(at)] = value!;
  const buf = new Uint8Array(24 + columns * rows * 4); const v = new DataView(buf.buffer);
  head.forEach((n, i) => v.setUint32(i * 4, n, true));
  buf.fill(0xff, 24, 24 + columns * rows * 2);
  zones.flat().forEach((n, i) => v.setUint16(24 + columns * rows * 2 + i * 2, n, true));
  return buf;
}
const names = ['Near', 'Middle', 'Far', 'Never'];

describe('zoneNames', () => {
  const file = (values: string) => new TextEncoder().encode(`<?xml version="1.0"?>\n<lists>\n<usageflags><usage name="Town"/></usageflags>\n<valueflags>${values}</valueflags>\n</lists>\n`);
  it('gives the names in the order of the file, because the place of a name is its number in the map file', () => {
    expect(zoneNames(file('<value name="B"/><value name="A"/><value name="C"/>'))).toEqual({ ok: true, issues: [], names: ['B', 'A', 'C'] });
  });
  it('keeps a name that stands there twice, so that the names after it keep their own number', () => {
    expect(zoneNames(file('<value name="B"/><value name="B"/><value name="C"/>')).names).toEqual(['B', 'B', 'C']);
  });
  it('gives no names from a file it cannot read', () => {
    const z = zoneNames(new TextEncoder().encode('<lists><valueflags><value name="A">'));
    expect(z.ok).toBe(false); expect(z.names).toEqual([]); expect(z.issues.length).toBeGreaterThan(0);
  });
});

describe('parseTierMap', () => {
  it('counts the cells of each zone, from the second block, and works out the area', () => {
    const m = parseTierMap(map([[1, 1, 2], [4, 4, 4]], { metres: 500 }), names);
    expect(m.ok).toBe(true);
    expect(m.zones).toEqual([{ name: 'Near', index: 0, cells: 2, km2: 0.5 }, { name: 'Middle', index: 1, cells: 1, km2: 0.25 }, { name: 'Far', index: 2, cells: 3, km2: 0.75 }]);
    expect(m.unused).toEqual(['Never']);
    expect([m.columns, m.rows, m.cellMetres, m.noZone, m.shared]).toEqual([3, 2, 500, 0, 0]);
  });
  it('says how many cells are in no zone and in more than one, and counts a shared cell for each of its zones', () => {
    const m = parseTierMap(map([[0, 3, 1]]), names);
    expect([m.noZone, m.shared]).toEqual([1, 1]);
    expect(m.zones.map((z) => [z.name, z.cells])).toEqual([['Near', 2], ['Middle', 1]]);
  });
  it('reads a file that does not start at the beginning of its memory', () => {
    const file = map([[1, 2]]); const inside = new Uint8Array(file.length + 3); inside.set(file, 3);
    expect(parseTierMap(inside.subarray(3), names).zones.map((z) => z.cells)).toEqual([1, 1]);
  });
  it.each([
    ['a file that is too short', new Uint8Array(10), /too short/],
    ['an empty file', new Uint8Array(0), /too short/],
    ['a file that was cut off', map([[1, 2], [1, 2]]).subarray(0, -1), /size its start says/],
    ['a file with something after its end', new Uint8Array([...map([[1, 2]]), 0]), /size its start says/],
    ['another number of bits for each cell', map([[1, 2]], { header: { 4: 32 } }), /16 bits/],
    ['a last number in the start that is not 0', map([[1, 2]], { header: { 5: 1 } }), /not the kind Studio knows/],
    ['a map without columns', map([[1, 2]], { header: { 0: 0 } }), /not the kind Studio knows/],
    ['cells that are not square', map([[1, 2]], { header: { 2: 80 } }), /not square/],
    ['a zone that has no name', map([[1, 16]]), /zone number 5, and cfglimitsdefinition\.xml names only 4/],
  ])('refuses %s in plain words, with no zones', (_what, buf, message) => {
    const m = parseTierMap(buf, names);
    expect(m.ok).toBe(false); expect(m.zones).toEqual([]); expect(m.issues[0]!.message).toMatch(message);
  });
});

describe('tierGrid', () => {
  const m = parseTierMap(map([[1, 1, 1, 2], [1, 1, 1, 2], [4, 4, 4, 0], [4, 4, 4, 0]]), names);
  it('draws north at the top, and each row as "this zone, so many squares"', () => {
    expect(tierGrid(m, 4)).toMatchObject({ columns: 4, rows: 4, runs: [[2, 3, -1, 1], [2, 3, -1, 1], [0, 3, 1, 1], [0, 3, 1, 1]] });
  });
  it('makes a big map smaller, so that the longer side fits', () => {
    expect(tierGrid(m, 2)).toMatchObject({ columns: 2, rows: 2, runs: [[2, 1, -1, 1], [0, 1, 1, 1]] });
    const wide = parseTierMap(map([[1, 1, 1, 1, 2, 2, 2]]), names);
    const g = tierGrid(wide, 3);
    expect([g.columns, g.rows]).toEqual([3, 1]);
    for (const run of g.runs) expect(run.filter((_, i) => i % 2).reduce((a, b) => a + b, 0)).toBe(g.columns);
  });
  it('puts each name deepest inside its own zone, and gives none to land in no zone', () => {
    const block = Array.from({ length: 9 }, (_, r) => Array.from({ length: 9 }, (_, c) => (r >= 2 && r <= 6 && c >= 2 && c <= 6 ? 2 : 0)));
    expect(tierGrid(parseTierMap(map(block), names), 9).labels).toEqual([{ index: 1, column: 4, row: 4 }]);
  });
  it('shows the first of the zones where a cell has several', () => {
    expect(tierGrid(parseTierMap(map([[6]]), names), 1).runs).toEqual([[1, 1]]);
  });
});

describe("the owner's own map (private test files)", () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const known = JSON.parse(readFileSync(join(root, 'docs/research/tier-map/deer-isle-tier-counts.json'), 'utf8')) as { tiers: Record<string, { bit: number; cells: number; km2: number }> };
  const zones = zoneNames(new Uint8Array(readFileSync(join(root, 'server-copy/mpmissions/empty.deerisle/cfglimitsdefinition.xml'))));
  const m = parseTierMap(gunzipSync(readFileSync(join(root, 'reference/deer-isle-map/areaflags.map.gz'))), zones.names);
  it('gives the known answer: nine tiers, Tier3 the largest at 138.68 square kilometres and Tier7 the smallest at 0.07', () => {
    expect(m.issues).toEqual([]);
    expect(m.zones).toHaveLength(9);
    const bySize = [...m.zones].sort((a, b) => b.km2 - a.km2);
    expect([bySize[0]!.name, bySize[0]!.km2.toFixed(2)]).toEqual(['Tier3', '138.68']);
    expect([bySize[8]!.name, bySize[8]!.km2.toFixed(2)]).toEqual(['Tier7', '0.07']);
    expect([m.noZone, m.shared]).toEqual([0, 0]);
  });
  it('agrees, zone by zone, with the count that another program made', () => {
    expect(Object.fromEntries(m.zones.map((z) => [z.name, { bit: z.index, cells: z.cells, km2: Number(z.km2.toFixed(3)) }]))).toEqual(known.tiers);
  });
});
