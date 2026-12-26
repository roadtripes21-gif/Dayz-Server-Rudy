// The items of the game and the mods that a player can carry, from the item facts file, for the ones that have no entry in any loot file. Read only.
import { statSync } from 'node:fs';
import type { ItemFact } from '@studio/core';
import type { Workspace } from '../api/workspace';
import { readFacts } from '../lookup/facts-file';
import { knownItem, type LookupFiles, type SourceState } from '../lookup/items';

export interface CarriedItem { name: string; /** The folder of the mod that made it (for a workshop mod its number), or of the game. */ from: string; /** The mod's own file it is in. */ addon: string }
export interface Carried { state: SourceState; /** By name in small letters. */ items: ReadonlyMap<string, CarriedItem> }

const places = new WeakMap<Workspace, LookupFiles>();
/** The routes say where the file is when Studio starts; a proposal is made with the working copy alone. */
export const keepPlaces = (ws: Workspace, files: LookupFiles): void => { places.set(ws, files); };
let last: { key: string; carried: Carried } | null = null;

/** What fits in an inventory: the mods' files say it may be used (scope 2) and how much room it takes. That leaves out houses, vehicles, animals and the half-made classes a mod builds on. */
const carried = (f: ItemFact): boolean => f.scope === 2 && !!f.itemSize?.length;

export function carriedItems(ws: Workspace): Carried {
  const files = places.get(ws) ?? {}; const none = new Map<string, CarriedItem>(); let stamp: string;
  try { const s = statSync(files.factsPath!); stamp = `${files.factsPath}\0${s.size}\0${s.mtimeMs}`; } catch { return { state: { ok: false, message: 'There is no item facts file yet, so Studio does not know which items the mods have.' }, items: none }; }
  if (last?.key === stamp) return last.carried;
  try {
    const items = new Map(readFacts(files.factsPath!).filter(carried).map((f) => { const first = f.definedIn[0]; const file = first?.sourceFile ?? f.sourceFile; return [f.classname.toLowerCase(), { name: f.classname, from: first?.mod ?? f.mod, addon: file.split('!')[0]!.split('/').pop()!.replace(/\.pbo$/i, '') }] as const; }));
    last = { key: stamp, carried: { state: { ok: true }, items } }; return last.carried;
  } catch { const said = knownItem(files, '').sources.mods; return { state: said.ok ? { ok: false, message: 'The item facts file could not be read.' } : said, items: none }; }
}
