// Where the map has buildings and other places that hold loot, for the white dots on the map: the positions in mapgrouppos.xml beside the map's limits file. Read only.
import { sha256Hex, tokenizeXml } from '@studio/core';
import { mapFiles } from '../api/missions';
import type { Workspace } from '../api/workspace';

/** `points`: metres from the west and from the south, each spot once. `places`: how many places there are. */
export type LootPlaces = { ok: false; message: string } | { ok: true; path: string; places: number; points: [number, number][] };
let last: { key: string; found: LootPlaces } | null = null;

/** Metres. Places are rounded to it, so that many on one spot are one dot. */
const STEP = 16;
export async function lootPlaces(ws: Workspace): Promise<LootPlaces> {
  const files = mapFiles(await ws.list(), ws.workDir, 'mapgrouppos.xml'); // not the example a mod brings
  if (files.length !== 1) return { ok: false, message: files.length ? 'The working copy has more than one mapgrouppos.xml.' : 'The working copy has no mapgrouppos.xml, so the places that hold loot are not shown.' };
  const path = files[0]!; const buf = await ws.read(path); const key = `${path} ${sha256Hex(buf)}`; if (last?.key === key) return last.found;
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
