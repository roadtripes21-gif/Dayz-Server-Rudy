// What the loot part of the service answers (packages/service/src/loot/routes.ts) and how the two screens ask for it. api.ts in the folder above holds what all screens share.
import { call } from '../api';
import type { UnreadFile } from '../shell/notKnown';

export interface Place { folder: string; file: string }
/** `ready`: one line and the game reads it. `look`: the same, but there is something to look at first. */
export type LootStatus = 'base' | 'loaded' | 'ready' | 'look' | 'unreadable' | 'no place' | 'unknown';
export interface LootFile {
  path: string; mod: string | null; status: LootStatus; items: number; /** Where a line says it lies, inside the mission folder. */ place: Place | null; /** Lines that may mean this file already. */ maybe: Place[];
  /** It lies in that place in the working copy as well. */ inPlace: boolean; /** Which line names it, from 0. */ line: number | null; /** That line is for a folder the working copy does not have, and only the name of the file is the same: not proved. */ guess: boolean; why: string | null;
  /** Categories, tiers and places the map does not define. `idle`: how many of the items have no stock: sorting those changes nothing in the file. `stuck`: how many Studio cannot put right at all. */ strange: { name: string; items: number; idle?: number; stuck?: number }[]; twice: string[]; /** Its items that the map's own file has too. */ inMap: string[]; /** Other files with some of the same items, read or not: Studio adds no line for both. */ clashes: { path: string; items: string[] }[];
  /** He had Studio take its line out before. */ stopped: boolean; /** Git was told to pass over it, so Studio can neither save it nor copy it. */ passed?: boolean; /** It lies in the folder of another map, or is the whole loot file of a map that a mod brought as an example. */ otherMap?: boolean;
}
export interface LootLine extends Place { /** Its file is gone, he approved it, and taking it out is a way that Export names too (loot/routes.ts). */ stands?: boolean; type: string; path: string | null; /** `unclear`: the files it can mean. */ could: string[]; how: 'here' | 'planned' | 'by name' | 'unclear' | /** Studio has no note that he approved the file in `could` for it. */ 'unapproved' | /** Studio cannot read its own records now, so it does not know whether he approved the file in `could`. */ 'no records' | /** The place of a mod's loot file, named as something else than loot. */ 'other kind' | 'outside' | 'missing'; again: boolean; /** Studio takes it out when he asks. */ canStop: boolean }
export interface LootData { core: { path: string | null; /** Why Studio cannot change it. */ problem: string | null; /** It can still be read, so what the game reads is known. */ known?: boolean }; lines: LootLine[]; own: { path: string; there: boolean }; files: LootFile[]; /** Why Studio's own records cannot be read just now. Then nobody knows which lines are Studio's, which files he approved, or which he had Studio stop. */ unread?: string | null }

export type Sure = 'high' | 'medium' | 'low' | 'unknown';
/** Items that get the same entry, and the item of the map it would be written like. */
export interface NewFamily { name: string; names: string[]; like: string | null; sure: Sure; category: string | null; tiers: string[] | null }
export interface MapItem { name: string; category: string | null; tiers: string[]; usages: string[]; /** In seconds. */ lifetime: number | null; nominal: number | null; /** Marked in the map's file as crafted, or as loot of events only. */ marked: boolean }
export interface ItemsData {
  facts: { ok: boolean; message?: string }; unread: UnreadFile[]; /** Why no entry can be written at all. */ problem: string | null; /** Studio's own loot file, inside the mission folder. */ own: string; /** It is there and a line names it. */ ownRead: boolean;
  tiers: string[]; /** The tiers that are places on the map. */ zones: string[]; map: MapItem[]; from: { from: string; game: boolean; mod: string | null; items: number; families: NewFamily[] }[];
}
export interface LootApi { files(): Promise<LootData>; items(): Promise<ItemsData> }
export const httpLootApi: LootApi = { files: () => call('GET', '/api/loot'), items: () => call('GET', '/api/loot/items') };
