// What Studio's own records say about a line in cfgeconomycore.xml: whether Studio wrote it, and for which mod's loot file the owner approved it. The note stands in the record of the batch that added the line, so
// it is saved with the line in one step, and what counts is what the batches in effect say: a restore brings both back or takes both away (docs/records/milestone-2/loot-files.md, R-8). Read only.
import { lineKey, LOOT_FOLDER, OWN_PLACE, type EconomyCore, type LootLine } from '@studio/core';
import { wholeRecords } from '../batch/changes';
import { BatchError } from '../batch/errors';
import { gitText } from '../batch/git';

type Line = Pick<LootLine, 'folder' | 'file'>;
/** The field under which a line stands in Studio's records: "no" before and "yes" after for one that was added. The item of the record is the line itself. */
export const READ_FIELD = 'read by the game';
/** The key of the line such a record is about. */
export const recordedLine = (item: string): string | null => { const at = item.lastIndexOf('/'); return lineKey(item.slice(0, at), item.slice(at + 1)); };

const OWN_KEY = lineKey(OWN_PLACE.folder, OWN_PLACE.file);
/** A line for the place of a mod's file: only of these it matters which file was approved. */
export const isForMod = (key: string | null): key is string => !!key?.startsWith(`${LOOT_FOLDER}/`) && key !== OWN_KEY;

/** The file he approved for the line with this key in this cfgeconomycore.xml. Null: there is no note of that. Undefined: the notes cannot be read now, so nobody knows; that is never said as "no note" (F-631). */
export type Approved = (core: string, key: string) => string | null | undefined;
export interface LineRecords { /** Did Studio write this line, now or in a change that was undone since? */ wrote: (l: Line) => boolean; /** Was taking it out the last thing Studio did with it? */ tookOut: (l: Line) => boolean; approved: Approved; /** Is adding it the last word of the changes that are in effect? Then he approved it, and never had it taken out since. */ stands: (core: string, l: Line) => boolean }

/** Stops when the records are damaged or held: then nobody knows. */
export async function recordOfLines(repoRoot: string): Promise<LineRecords> {
  const { ledger } = await wholeRecords(repoRoot, (await gitText(repoRoot, ['rev-parse', 'HEAD'])).trim(), 'tell which lines of cfgeconomycore.xml are its own'); if (ledger.unavailable || !ledger.inEffect) throw new BatchError('history-unavailable', ledger.unavailable ?? 'Studio cannot tell which of its changes are in the files right now. Nothing was changed.');
  const all = ledger.batches.flatMap((b) => b.entries.filter((e) => e.field === READ_FIELD).map((e) => ({ batch: b.batch, core: e.path.toLowerCase(), key: recordedLine(e.item), now: e.newValue, file: e.file ?? null }))); const made = new Set(all.filter((e) => e.now === 'yes').map((e) => e.key)); const last = new Map(all.map((e) => [e.key, e.now]));
  // by the file the line stands in, the last word of the batches that are in effect
  const effect = new Set(ledger.inEffect); const notes = new Map<string, Map<string, string | null>>(); for (const e of all) if (effect.has(e.batch) && e.key !== null) (notes.get(e.key) ?? notes.set(e.key, new Map()).get(e.key)!).set(e.core, e.now === 'yes' ? e.file : null);
  const word = new Map(all.filter((e) => effect.has(e.batch)).map((e) => [`${e.core}|${e.key}`, e.now]));
  return {
    stands: (core, l) => word.get(`${core.toLowerCase()}|${lineKey(l.folder, l.file)}`) === 'yes',
    wrote: (l) => made.has(lineKey(l.folder, l.file)), tookOut: (l) => last.get(lineKey(l.folder, l.file)) === 'no',
    // the folder of a map that got another name, or was copied, has its lines from the one before: no two files get one place, so a note for this very place is still about this very line
    approved: (core, key) => { const by = notes.get(key); if (!by) return null; const own = by.get(core.toLowerCase()); return own !== undefined ? own : [...by.values()].find((f) => f !== null) ?? null; },
  };
}
export const writtenByStudio = async (repoRoot: string): Promise<(l: Line) => boolean> => (await recordOfLines(repoRoot)).wrote;

const NONE: Approved = () => null; const NOT_KNOWN: Approved = () => undefined;
/** The notes, where one of these files has a line that needs one. `unread`: what to do when Studio's records cannot be read. A screen says that it does not know; everything that writes or copies stops. */
export async function approvedFor(repoRoot: string, docs: readonly (Pick<EconomyCore, 'lines'> | null)[], unread: 'not known' | 'stop' = 'stop'): Promise<Approved> {
  if (!docs.some((d) => d?.lines.some((l) => isForMod(lineKey(l.folder, l.file))))) return NONE;
  try { return (await recordOfLines(repoRoot)).approved; } catch (e) { if (unread === 'not known' && e instanceof BatchError && e.code === 'history-unavailable') return NOT_KNOWN; throw e; }
}
