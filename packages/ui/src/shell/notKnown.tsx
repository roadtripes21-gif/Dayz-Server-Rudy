// When a file could not be read, a screen may not say "none", "0" or "changed" about what is in it: it says that it does not know (F-685 to F-692). One place for the words and the numbers, for all screens.
export const NOT_KNOWN = 'not known just now';

/** A file that could not be read, with the reason. `own`: it is one of the map itself, so what it says of the map is not known either. */
export interface UnreadFile { path: string; message: string; own?: true }
/** The map's own loot file is what everything is compared with, and what says which tiers are places on the map. */
export const ownUnread = (files: readonly UnreadFile[]): boolean => files.some((f) => f.own);
/** Every loot file of the mods could be read, or every one of this mod (`unreadMods`: those that have one that could not). */
export const modsSure = ({ unread, unreadMods }: { unread: readonly UnreadFile[]; unreadMods?: readonly string[] }, mod?: string): boolean => unread.every((f) => f.own) || (mod !== undefined && !!unreadMods && !unreadMods.includes(mod));
export const OWN_UNREAD = "The map's own loot file could not be read";

const count = (n: number): string => n.toLocaleString('en-GB');
/** A number that was added up from files. When one of them could not be read it is only the least it can be: "3+", and "?" when nothing was found in the others. */
export const least = (n: number, all: boolean): string => (all ? count(n) : n ? `${count(n)}+` : '?');
export const leastItems = (n: number, all: boolean): string => (all || n ? `${least(n, all)} item${n === 1 && all ? '' : 's'}` : `items ${NOT_KNOWN}`);
/** What the two mean, beside the note that names the file. */
export const LEAST_MEANS = 'A number with a + can be higher, and a ? is not known, until every file can be read.';
