// The zones of the map: its areaflags.map, read with the names in the cfglimitsdefinition.xml of the working copy (core tier-map.ts). Read only.
// The map file is large (67 MB for Deer Isle) and never changes, so it does not have to be in the working copy, where each save would check it: it can lie in Studio's own folder instead.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { parseTierMap, tierGrid, zoneNames, type TierGrid, type TierZone } from '@studio/core';
import { mapFiles, missionLimits } from '../api/missions';
import type { Workspace } from '../api/workspace';

/** How many squares the drawing has along its longer side: enough for a sharp picture on the screen, and a small answer. */
const SQUARES = 1024;
/** Where the map file lies when it is not in the working copy, from the data folder. */
export const STUDIO_MAP = 'studio/areaflags.map';

export type TierZones = { ok: false; message: string } | {
  ok: true; path: string; zones: TierZone[]; unused: string[]; noZoneKm2: number; sharedKm2: number; grid: TierGrid;
  /** How far the drawing goes from the west to the east side, and from the south to the north. */ metres: { east: number; north: number };
};

export async function tierZones(ws: Workspace): Promise<TierZones> {
  const no = (message: string): TierZones => ({ ok: false, message });
  const files = await ws.list();
  const maps = mapFiles(files, ws.workDir, 'areaflags.map'); // not the example a mod brings
  if (maps.length > 1) return no(`The working copy has more than one areaflags.map (${maps.join(', ')}), so Studio does not know which map to read.`);
  const isLimits = (f: string) => posix.basename(f).toLowerCase() === 'cfglimitsdefinition.xml'; const outside = join(ws.repoRoot, STUDIO_MAP);
  let path = maps[0]; let limits: string | undefined;
  if (path) {
    limits = files.find((f) => posix.dirname(f) === posix.dirname(path!) && isLimits(f));
    if (!limits) return no(`There is no cfglimitsdefinition.xml beside ${path}, so the zones have no names.`);
  } else {
    if (!existsSync(outside)) return no(`There is no areaflags.map yet, so Studio does not know where the tier zones are. Put a copy of your map's file here: ${outside}`);
    const all = missionLimits(files, ws.workDir); path = STUDIO_MAP; limits = all[0];
    if (all.length !== 1) return no(all.length ? `The working copy has more than one cfglimitsdefinition.xml (${all.join(', ')}), so Studio does not know which map ${STUDIO_MAP} belongs to.` : `The working copy has no cfglimitsdefinition.xml, so the zones of ${STUDIO_MAP} have no names.`);
  }
  const names = zoneNames(await ws.read(limits!));
  if (!names.ok) return no(`${limits} could not be read: ${names.issues[0]?.message ?? 'unreadable'}`);
  let bytes: Uint8Array; // it is large: while it is still being copied, Windows does not let it be read
  try { bytes = path === STUDIO_MAP ? new Uint8Array(await readFile(outside)) : await ws.read(path); }
  catch (e) { return no(`${path === STUDIO_MAP ? outside : path} is there but could not be read just now (${(e as Error).message}). Is it still being copied? Load this screen again in a moment.`); }
  const map = parseTierMap(bytes, names.names);
  if (!map.ok) return no(map.issues[0]!.message);
  // a copy that is going on can have its full size already, with nothing in it yet
  if (!map.zones.length) return no(`${path === STUDIO_MAP ? outside : path} has no tier zones in it. Is it still being copied? Load this screen again when that is done.`);
  const km2 = (cells: number) => (cells * map.cellMetres * map.cellMetres) / 1e6;
  return { ok: true, path, zones: map.zones, unused: map.unused, noZoneKm2: km2(map.noZone), sharedKm2: km2(map.shared), grid: tierGrid(map, SQUARES), metres: { east: map.columns * map.cellMetres, north: map.rows * map.cellMetres } };
}
