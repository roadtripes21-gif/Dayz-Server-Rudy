// Read only: the zones of a map, from its areaflags.map. A header of six 32-bit numbers (cells across, cells down, metres across, metres down, bits per cell, 0),
// then two blocks of one 16-bit number per cell, the usages first and then the zones. Bit k of a zone number is the k-th <value> of cfglimitsdefinition.xml (limits.ts,
// zoneNames), so no zone name is built in (D-016). The first row is the south edge of the map. Only this layout has been seen: any other is refused, never guessed.
import type { Issue } from './types';

const HEADER = 24;
/** Zones are the bits of a 16-bit number. */
const MOST_ZONES = 16;

export interface TierZone { name: string; /** Its place in cfglimitsdefinition.xml, from 0. */ index: number; cells: number; km2: number }
export interface TierMapDoc {
  ok: boolean; issues: Issue[];
  columns: number; rows: number; cellMetres: number;
  /** The zones that have at least one cell, in the order of cfglimitsdefinition.xml. */
  zones: TierZone[];
  /** Names without a cell on this map. */
  unused: string[];
  /** Cells in no zone at all, and cells in more than one (these count for each of their zones). */
  noZone: number; shared: number;
  /** One number per cell, first row south. */
  cells: Uint16Array;
}

const refused = (message: string): TierMapDoc => ({ ok: false, issues: [{ code: 'unsupported-schema', message }], columns: 0, rows: 0, cellMetres: 0, zones: [], unused: [], noZone: 0, shared: 0, cells: new Uint16Array(0) });

/** `names`: the zone names in the order of cfglimitsdefinition.xml. */
export function parseTierMap(buf: Uint8Array, names: readonly string[]): TierMapDoc {
  if (buf.length < HEADER) return refused('The map file is too short to be an areaflags.map.');
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const [columns, rows, metresX, metresZ, bits, last] = [0, 4, 8, 12, 16, 20].map((at) => view.getUint32(at, true)) as [number, number, number, number, number, number];
  if (!columns || !rows || !metresX || !metresZ || bits !== 16 || last !== 0) return refused('The start of the map file is not the kind Studio knows (16 bits for each cell).');
  if (buf.length !== HEADER + columns * rows * 4) return refused(`The map file does not have the size its start says: ${buf.length.toLocaleString('en-GB')} bytes, for ${columns} by ${rows} cells.`);
  const cellMetres = metresX / columns;
  if (metresZ / rows !== cellMetres) return refused('The cells of the map file are not square.');

  const start = HEADER + columns * rows * 2;
  const cells = new Uint16Array(columns * rows);
  // the file is little-endian; a copy made on any machine reads it the same way
  if (new Uint8Array(new Uint16Array([1]).buffer)[0] === 1) new Uint8Array(cells.buffer).set(buf.subarray(start));
  else for (let i = 0; i < cells.length; i++) cells[i] = view.getUint16(start + i * 2, true);

  // most maps use a handful of different numbers for millions of cells, so the numbers are counted first and taken apart after
  const seen = new Uint32Array(1 << MOST_ZONES);
  for (let i = 0; i < cells.length; i++) seen[cells[i]!]!++;
  const perZone = new Array<number>(MOST_ZONES).fill(0); let shared = 0;
  for (let value = 1; value < seen.length; value++) {
    const n = seen[value]!; if (!n) continue;
    let zones = 0;
    for (let k = 0; k < MOST_ZONES; k++) if (value & (1 << k)) { perZone[k]! += n; zones++; }
    if (zones > 1) shared += n;
  }
  const nameless = perZone.findIndex((n, k) => n > 0 && k >= names.length);
  if (nameless >= 0) return refused(`The map file uses zone number ${nameless + 1}, and cfglimitsdefinition.xml names only ${names.length}. The two files do not belong together.`);
  const km2 = (cellMetres * cellMetres) / 1e6;
  return {
    ok: true, issues: [], columns, rows, cellMetres,
    zones: names.slice(0, MOST_ZONES).flatMap((name, index) => (perZone[index] ? [{ name, index, cells: perZone[index]!, km2: perZone[index]! * km2 }] : [])),
    unused: names.filter((_, i) => !perZone[i]),
    noZone: seen[0]!, shared, cells,
  };
}

/** The map made smaller to draw it. North is the first row. Each row is a list of pairs: a zone's index (-1: no zone), and how many squares it goes on for. */
export interface TierGrid { columns: number; rows: number; runs: number[][]; /** For each zone, the square deepest inside it: where its name can stand. */ labels: { index: number; column: number; row: number }[] }

/** `longest`: how many squares the longer side may have. A square shows the zone at its middle; in a cell with several zones, the first of them. */
export function tierGrid(map: TierMapDoc, longest: number): TierGrid {
  const step = Math.max(1, Math.ceil(Math.max(map.columns, map.rows) / longest));
  const columns = Math.ceil(map.columns / step), rows = Math.ceil(map.rows / step);
  const middle = (i: number, size: number) => Math.min(size - 1, i * step + (step >> 1));
  const squares = new Int8Array(columns * rows);
  const runs: number[][] = [];
  for (let r = 0; r < rows; r++) {
    const line = middle(rows - 1 - r, map.rows) * map.columns; const run: number[] = [];
    for (let c = 0; c < columns; c++) {
      const value = map.cells[line + middle(c, map.columns)]!;
      const zone = value ? 31 - Math.clz32(value & -value) : -1;
      squares[r * columns + c] = zone;
      if (run.length && run[run.length - 2] === zone) run[run.length - 1]!++; else run.push(zone, 1);
    }
    runs.push(run);
  }
  return { columns, rows, runs, labels: deepest(squares, columns, rows) };
}

/** For each zone the square with the most of its own zone around it: how far every square is from another zone or the edge, in two passes over the grid. */
function deepest(squares: Int8Array, columns: number, rows: number): TierGrid['labels'] {
  const far = new Uint16Array(squares.length);
  const from = (r: number, c: number, zone: number) => (r < 0 || c < 0 || r >= rows || c >= columns || squares[r * columns + c] !== zone ? 0 : far[r * columns + c]!);
  const best = new Map<number, { far: number; at: number }>();
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
    const z = squares[r * columns + c]!;
    far[r * columns + c] = 1 + Math.min(from(r - 1, c - 1, z), from(r - 1, c, z), from(r - 1, c + 1, z), from(r, c - 1, z));
  }
  for (let r = rows - 1; r >= 0; r--) for (let c = columns - 1; c >= 0; c--) {
    const at = r * columns + c, z = squares[at]!;
    far[at] = Math.min(far[at]!, 1 + Math.min(from(r + 1, c - 1, z), from(r + 1, c, z), from(r + 1, c + 1, z), from(r, c + 1, z)));
    if (z >= 0 && far[at]! > (best.get(z)?.far ?? 0)) best.set(z, { far: far[at]!, at });
  }
  return [...best].sort((a, b) => a[0] - b[0]).map(([index, b]) => ({ index, column: b.at % columns, row: Math.floor(b.at / columns) }));
}
