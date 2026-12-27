// The tier zones of the map, drawn from what the service read in the map file (GET /api/tier-zones). North is at the top.
import type { ReactNode } from 'react';
import './tier-map.css';

export interface TierZone { name: string; index: number; cells: number; km2: number }
/** Each row is a list of pairs: the index of a zone (-1: no zone), and how many squares it goes on for. */
export interface TierGrid { columns: number; rows: number; runs: number[][]; labels: { index: number; column: number; row: number }[] }
export type TierZones = { ok: false; message: string } | { ok: true; path: string; zones: TierZone[]; unused: string[]; noZoneKm2: number; sharedKm2: number; grid: TierGrid };

/** The colours of the approved picture, by the place of the zone in cfglimitsdefinition.xml. A map with more than nine zones starts again at the first. */
const COLOURS = ['#6fd6a4', '#a3d96a', '#d9d35f', '#eab254', '#ee8c58', '#ef7272', '#e072b8', '#a98bf0', '#74abf0'];
export const tierColour = (index: number): string => COLOURS[index % COLOURS.length]!;
/** What stands on the map for a zone: its number, or its whole name when it has none. */
export const tierLabel = (name: string): string => /\d+$/.exec(name)?.[0] ?? name;

/** One outline per zone: a rectangle for each run of its squares. */
function outlines(grid: TierGrid): Map<number, string> {
  const out = new Map<number, string>();
  grid.runs.forEach((run, row) => {
    for (let i = 0, column = 0; i < run.length; i += 2) {
      const zone = run[i]!, squares = run[i + 1]!;
      if (zone >= 0) out.set(zone, `${out.get(zone) ?? ''}M${column} ${row}h${squares}v1h-${squares}z`);
      column += squares;
    }
  });
  return out;
}

/** `bright`: the names of the zones that stand out, the others are dimmed; left out, they all do. `children` are drawn on top, in the squares of the grid. */
export function TierMap({ zones, grid, size, bright, label = 'The tier zones of the map', children }: { zones: TierZone[]; grid: TierGrid; size: number; bright?: ReadonlySet<string>; label?: string; children?: ReactNode }) {
  const paths = outlines(grid); const longest = Math.max(grid.columns, grid.rows); const letters = (longest / size) * 20; // 20 pixels high at any size
  const dim = (z: TierZone) => (bright && !bright.has(z.name) ? 'dim' : undefined);
  return (
    <svg className="tier-map" role="img" aria-label={label} width={(size * grid.columns) / longest} height={(size * grid.rows) / longest} viewBox={`0 0 ${grid.columns} ${grid.rows}`}>
      <g shapeRendering="crispEdges">{zones.map((z) => <path key={z.index} data-zone={z.name} className={dim(z)} fill={tierColour(z.index)} d={paths.get(z.index) ?? ''} />)}</g>
      {children}
      {zones.map((z) => { const at = grid.labels.find((l) => l.index === z.index); return at && <text key={z.index} className={dim(z)} x={at.column} y={at.row} fontSize={letters} strokeWidth={letters / 6}>{tierLabel(z.name)}</text>; })}
    </svg>
  );
}
