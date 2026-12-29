// Where the map has buildings and other places that hold loot, for the white dots on the map: the positions in mapgrouppos.xml beside the map's limits file. Read only.
import { sha256Hex, tokenizeXml } from '@studio/core';
import { posix } from 'node:path';
import { gameMaps } from '../api/missions';
import type { Workspace } from '../api/workspace';

/** `points`: metres from the west and from the south, each spot once. `places`: how many places there are. */
export type LootPlaces = { ok: false; message: string } | { ok: true; path: string; places: number; points: [number, number][] };
let last: { key: string; found: LootPlaces } | null = null;

/** Metres. Places are rounded to it, so that many on one spot are one dot. */
const STEP = 16;
export async function lootPlaces(ws: Workspace): Promise<LootPlaces> {
  // the places of the map that Sorting is for and that the zones are drawn of, never those of another one (Codex X-10 of 29 December), nor the example a mod brings
  const all = gameMaps(await ws.list(), ws.workDir), maps = all.filter((m) => m.limits !== undefined); const path = maps[0]?.places;
  if (maps.length !== 1 || path === undefined) return { ok: false, message: maps.length > 1 ? 'The working copy has more than one map, so Studio does not know of which one to show the places that hold loot.' : maps[0] && all.some((m) => m.places !== undefined) ? `The map in ${posix.basename(maps[0].dir)} has no mapgrouppos.xml, so the places that hold loot are not shown.` : maps[0] || !all.some((m) => m.places !== undefined) ? 'The working copy has no mapgrouppos.xml, so the places that hold loot are not shown.' : 'The working copy has no map with a cfglimitsdefinition.xml, so Studio does not know which places that hold loot to show.' };
  const buf = await ws.read(path); const key = `${path} ${sha256Hex(buf)}`; if (last?.key === key) return last.found;
  const x = tokenizeXml(buf); if (!x.ok) return { ok: false, message: `${path} could not be read: ${x.issues[0]?.message ?? 'unreadable'}` };
  const dec = new TextDecoder(); const spots = new Set<string>(); let places = 0;
  for (const t of x.tokens) {
    if (t.kind !== 'start' || t.name !== 'group') continue;
    const a = t.attrs?.find((p) => p.name === 'pos'); const at = a ? dec.decode(buf.subarray(a.valueStart, a.valueEnd)).trim().split(/\s+/).map(Number) : [];
    if (at.length === 3 && at.every(Number.isFinite)) { places++; spots.add(`${Math.round(at[0]! / STEP) * STEP} ${Math.round(at[2]! / STEP) * STEP}`); }
  }
  const found: LootPlaces = { ok: true, path, places, points: [...spots].map((s) => s.split(' ').map(Number) as [number, number]) };
  last = { key, found }; return found;
}
