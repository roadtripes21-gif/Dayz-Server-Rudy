// Traders: what he changed about zones and placed traders, and how that goes along when the files are read again after a save (F-390, F-432).
import type { TradersMapData, TraderZoneRow } from '../api';
import { categoryName, zoneOf } from './model';

export type Edits = Record<string, string[]>;
type Line = TradersMapData['entries'][number];
interface Places { zones: TraderZoneRow[]; maps: TradersMapData[] }

export const zoneKey = (path: string) => `zone|${path}`;
export const posKey = (map: string, index: number) => `pos|${map}|${index}`;
// T6 (owner-approved mock-ups 7 and 8): a zone marked for deletion ([keep|remove] its traders) and a traders.map line marked for removal
export const zoneDelKey = (path: string) => `zdel|${path}`;
export const lineDelKey = (map: string, index: number) => `tdel|${map}|${index}`;
export const zoneTexts = (z: TraderZoneRow) => [...(z.position ?? []), z.radius].map((n) => String(n ?? ''));

/** The line of traders.map that has the trader seen on line `index`, looked up as the service does (`lineNow` there): by its mark. Without one, by its name and its place: the same number first, else the only one, and none when they differ. */
export function lineNow(maps: TradersMapData[], map: string, index: number, was: Pick<Line, 'name' | 'position' | 'mark'>): number | undefined {
  const same = (maps.find((m) => m.path === map)?.entries ?? []).filter((e) => !e.locked && spot(e) === spot(was) && (!was.mark || e.mark === was.mark)); if (new Set(same.map((e) => e.mark?.split(':')[0])).size > 1) return undefined;
  return (same.find((e) => e.index === index) ?? (same.length === 1 ? same[0] : undefined))?.index;
}
const spot = (e: Pick<Line, 'name' | 'position'>) => `${e.name} ${e.position.join(' ')}`;
const inside = (d: Places, z: TraderZoneRow) => d.maps.flatMap((m) => m.entries.filter((e) => !e.locked && zoneOf(e.position, d.zones) === z).map((e) => e.mark ?? spot(e))).sort().join('\n');
/** Whether that file still holds the zone he saw: another one can have its name after a save (F-461). */
export const sameZone = (a: TraderZoneRow, b: TraderZoneRow) => a.seen?.sha256 === b.seen?.sha256 && a.name === b.name && zoneTexts(a).join() === zoneTexts(b).join();

/**
 * A zone goes by its file: the boxes he did not touch follow the file. When a number he did change is another one in the file now, his change does not go along; nor does the mark to delete it, when anything in the file changed. A placed trader goes by its number in traders.map, and after a save that number can be another trader's: so it is looked up.
 * `gone`: whose change could not go along, because the files do not have that zone or that trader any more as he saw it. Every other change goes by a name.
 */
export function carryOver(edits: Edits, was: Places, now: Places): { edits: Edits; gone: string[] } {
  const out: Edits = {}; const gone = new Set<string>();
  for (const [key, texts] of Object.entries(edits)) {
    const [, kind, path, index] = /^(zone|zdel|pos|tdel)\|(.*?)(?:\|(\d+))?$/.exec(key) ?? []; if (!kind) { out[key] = texts; continue; }
    if (kind === 'zone' || kind === 'zdel') {
      const a = was.zones.find((z) => z.path === path), b = now.zones.find((z) => z.path === path); if (!a) continue;
      const old = zoneTexts(a), next = b && zoneTexts(b);
      if (kind === 'zone' && b && next && a.name === b.name && texts.every((t, i) => t === old[i] || old[i] === next[i])) out[key] = texts.map((t, i) => (t === old[i] ? next[i]! : t));
      else if (kind === 'zdel' && b && sameZone(a, b) && (texts[0] === 'keep' || inside(was, a) === inside(now, b))) out[key] = texts; // "with its traders" is about the ones he saw
      else gone.add(a.name ?? categoryName(a.path));
    } else {
      const a = was.maps.find((m) => m.path === path)?.entries[Number(index)]; if (!a) continue;
      const at = lineNow(now.maps, path!, a.index, a);
      if (at !== undefined) out[(kind === 'pos' ? posKey : lineDelKey)(path!, at)] = texts; else if (kind === 'tdel' || texts.join() !== a.position.map(String).join()) gone.add(a.name);
    }
  }
  return { edits: out, gone: [...gone] };
}
