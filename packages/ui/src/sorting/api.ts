// What the sorting part of the service answers (packages/service/src/sorting) and how the screens ask for it. api.ts in the folder above holds what all screens share, and stays as it is.
import { call, type Proposal, type RollbackPreview } from '../api';
import type { UnreadFile } from '../shell/notKnown';
import type { TierZones } from '../tier-map/TierMap';

export type Sure = 'high' | 'medium' | 'low' | 'unknown';
/** Why an entry in a loot file is left alone, and its item sorted inside Studio only. */
export type Aside = 'no stock' | 'not a place' | 'layout';
/** Items of a family whose entries in the file say the same. */
export interface NowRow { category: string | null; tiers: string[]; aside: Aside | null; /** It has stock, so it is in the game. */ spawns: boolean; entries: number; names: string[] }
export interface Choice { category: string | null; group: string | null; tiers: string[] | null }
export interface Family extends Choice {
  id: string; path: string; mod: string | null; name: string; differ: 'colours' | 'designs' | 'all' | null; now: NowRow[];
  kindSure: Sure; tiersSure: Sure; sure: Sure; how: 'parent' | 'match' | 'spelling' | 'undefined' | 'rule' | 'group' | 'older' | 'special' | 'ammo' | 'ai' | 'yours' | 'none'; /** Claude's answer is used, for what Studio itself was unsure of. */ ai?: { id: number; claude: string }; based: string | null; note: string | null;
  approved: 'all' | 'some' | 'none'; /** What Studio would say without the approval, when that is something else. */ instead: (Choice & { /** How sure it is of what differs. */ sure: Sure }) | null;
}
export interface OwnFamily { path: string; name: string; differ: 'colours' | 'designs' | null; category: string | null; group: string | null; items: string[] }
export interface Group { id: string; category: string; name: string; rule: string[]; /** What its items get when nothing else fits; empty: the owner gave none. */ tiers: string[]; own: boolean }
export interface LostRow extends Choice { names: string[]; now: { category: string | null; tiers: string[] }; was: { category: string | null; tiers: string[] } }
/** Approved choices a file does not have (any more). `back`: it says what it said before; `ready`: they had no stock then, and have now; `both`: the maker of the mod changed them too. */
export interface LostFile { path: string; mod: string | null; back: LostRow[]; ready: LostRow[]; both: LostRow[] }
/** A line of the owner's table of tiers by ammunition. `rest`: magazines and ammunition. */
export interface AmmoTiers { guns: string[]; rest: string[] }
export interface AmmoLine extends AmmoTiers { ammo: string; name: string; /** He did not touch it: it is Studio's draft, and takes no place of a line that was saved in the meantime. */ draft?: true }
export interface AmmoRow {
  ammo: string; name: string; mods: { mod: string; guns: number; rest: number }[]; /** The tiers every one of these items has now; null: not all the same. */ today: string[] | null;
  /** How many of the map's own the draft follows. */ own: { guns: number; rest: number }; /** The map has none for it: the ammunition the draft follows instead; null: there is nothing to compare. */ near: string | null; draft: AmmoTiers; /** Null: not in the table yet. */ saved: AmmoTiers | null;
}
/** `unused`: the names of the owner's lines for ammunition none of the items takes now. */
export interface AmmoTable { rows: AmmoRow[]; unused: string[] }
export interface ListChange { id: string; at: string; batch: string; said: string; /** Not undone. */ counts: boolean; /** It is an undo itself. */ undo: boolean }
export interface SortingData {
  counts: { items: number; files: number; spawning: number; noTier: number; misspelt: number; own: number };
  /** The tiers that are places on the map, and every one the map defines, in its own order. */ zones: string[]; tiers: string[]; categories: string[]; families: Family[]; own: OwnFamily[]; groups: Group[]; lost: LostFile[];
  unread: UnreadFile[]; /** The mods that have a loot file like that. */ unreadMods?: string[]; /** Market files that could not be read, and what that means here (F-696). */ elsewhere?: string[]; /** The same for the item facts and brazzblood's list, when one is there and cannot be used (F-693). */ without?: string[]; /** The file with Claude's answers could not be read (F-686). */ claudeUnread?: true; sources: Record<'facts' | 'list', { ok: boolean; message?: string }> & { /** The tier numbers of an older version of the map; missing while there is no such file and no mod seems to need one. */ older?: { ok: boolean; message?: string } };
  /** The items about which the item facts file changed something; null while there is none. */ fromFacts: { path: string; name: string }[] | null;
  changes: ListChange[]; ammo?: AmmoTable;
  /** By family: what Claude suggests for what Studio itself was unsure of. Only the first tab shows it. */ claude?: Record<string, Choice & Pick<Family, 'kindSure' | 'tiersSure' | 'sure'> & { id: number; claude: string; like: string | null }>;
}
export interface Why {
  item: string; shown: string | null;
  clues: { from: 'mods' | 'list' | 'market' | 'name' | 'stats' | 'mod name'; group: string | null; saw: string }[];
  parent: { name: string | null; used: boolean; note: string };
  match: { to: string; toShown: string | null; tiers: string[]; mine: string[]; theirs: string[]; likeness: { compared: { measure: string; mine: number; theirs: number }[]; sameRounds: boolean | null } | null; sure: Sure; used: boolean } | null;
  rule: { word: string; group: string } | null; /** The line of the owner's table it goes by. */ ammo?: { name: string; part: keyof AmmoTiers } | null; /** Null: Claude was never asked, and it is no question for it. */ ai?: AiWhy | null;
  /** Its mod uses the tier numbers of an older version of the map: each of them, and what that place is called today. */ older?: { map: string; tiers: { was: string; now: string[] }[] } | null;
}
export type Zones = TierZones | (Extract<TierZones, { ok: true }> & { metres: { east: number; north: number } });
export type Places = { ok: false; message: string } | { ok: true; places: number; points: [number, number][] };

/** One answer of Claude about a family. `used`: the one that counts. `but`: why it is unsure, or why Studio refused it. */
export interface ClaudeAnswer {
  id: number; claude: string; job: string; at: string; state: 'kept' | 'unsure' | 'refused' | 'missing'; used: boolean; /** It counts no more: the family has changed since. */ old: boolean; category: string | null; subcategory: string | null; tiers: string[]; like: string | null; sure: 'medium' | 'low' | null; why: string | null;
  sources: { what: string; url?: string }[]; but: string | null; sent: string; got: string | null;
}
export interface AiWhy { /** The answers could not be read, so nobody knows whether there are any. */ unread?: true; answers: ClaudeAnswer[]; /** A second opinion can be asked for. */ can: boolean; /** It waits on the AI settings. */ asked: boolean; /** Which answer the table shows. */ row: number | null; /** What it does not show of that answer, and why. */ left: string | null; /** He approved it, or Studio is sure itself now. */ over: 'approved' | 'sure' | null }

export interface SortingApi { get(): Promise<SortingData>; why(family: string): Promise<Why>; words(names: string[]): Promise<string[]>; zones(): Promise<Zones>; places(): Promise<Places>; second?(family: string, want: boolean): Promise<AiWhy> }
export const httpSortingApi: SortingApi = {
  get: () => call('GET', '/api/sorting'),
  why: (family) => call('GET', `/api/sorting/why?family=${encodeURIComponent(family)}`),
  words: async (names) => (await call<{ words: string[] }>('POST', '/api/sorting/words', { names })).words,
  zones: () => call('GET', '/api/tier-zones'),
  places: () => call('GET', '/api/sorting/places'),
  second: (family, want) => call('POST', '/api/ai/second', { family, want }),
};

/** What a proposal of this part adds to its preview: the words the Proposals screen shows for it. */
export interface SortingPreview { title: string; change: string; rows: number; inFile: number; inStudio: number; /** Every row is as Studio suggested it. */ suggested: boolean; /** So many of the rows began as a suggestion of Claude, and so many of those he changed. */ byAi?: number; changedAi?: number }
/** What the owner decides for some items of one loot file, in the same words as the service (api/proposals.ts). `after` null: he leaves it as it is. `only`: why it is kept in Studio only; null: it goes into the file. */
export interface SortedRow {
  path: string; names: string[]; category: { before: string | null; after: string | null }; group: { before: string; after: string }; tiers: { before: string[]; after: string[] | null }; only: Aside | 'the same' | null;
}
export const sortedOf = (p: Proposal): SortedRow[] | undefined => (p.preview as { sorted?: SortedRow[] }).sorted;
export const sortingOf = (p: Proposal): SortingPreview | undefined => (p.preview as { sorting?: SortingPreview }).sorting;
/** What the owner sorted inside Studio changes with this restore too. */
export const restoresSorting = (p: RollbackPreview): boolean => (p as { sorting?: true }).sorting === true;
