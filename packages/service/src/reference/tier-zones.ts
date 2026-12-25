// The zones of the map in the working copy: its areaflags.map, read with the names in the cfglimitsdefinition.xml beside it (core tier-map.ts). Read only.
import { posix } from 'node:path';
import { parseTierMap, tierGrid, zoneNames, type TierGrid, type TierZone } from '@studio/core';
import type { Workspace } from '../api/workspace';

/** How many squares the drawing has along its longer side: enough for a sharp picture on the screen, and a small answer. */
const SQUARES = 1024;

export type TierZones = { ok: false; message: string } | {
  ok: true; path: string; zones: TierZone[]; unused: string[]; noZoneKm2: number; sharedKm2: number; grid: TierGrid;
};

export async function tierZones(ws: Workspace): Promise<TierZones> {
  const no = (message: string): TierZones => ({ ok: false, message });
  const files = await ws.list();
  const maps = files.filter((f) => posix.basename(f).toLowerCase() === 'areaflags.map');
  if (!maps.length) return no('The working copy has no areaflags.map, so Studio does not know where the tier zones are. It is in the mission folder of the server, beside cfglimitsdefinition.xml.');
  if (maps.length > 1) return no(`The working copy has more than one areaflags.map (${maps.join(', ')}), so Studio does not know which map to read.`);
  const path = maps[0]!; const folder = posix.dirname(path);
  const limits = files.find((f) => posix.dirname(f) === folder && posix.basename(f).toLowerCase() === 'cfglimitsdefinition.xml');
  if (!limits) return no(`There is no cfglimitsdefinition.xml beside ${path}, so the zones have no names.`);
  const names = zoneNames(await ws.read(limits));
  if (!names.ok) return no(`${limits} could not be read: ${names.issues[0]?.message ?? 'unreadable'}`);
  const map = parseTierMap(await ws.read(path), names.names);
  if (!map.ok) return no(map.issues[0]!.message);
  const km2 = (cells: number) => (cells * map.cellMetres * map.cellMetres) / 1e6;
  return { ok: true, path, zones: map.zones, unused: map.unused, noZoneKm2: km2(map.noZone), sharedKm2: km2(map.shared), grid: tierGrid(map, SQUARES) };
}
