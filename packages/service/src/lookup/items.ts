// What is known about an item, and who says so: the owner's own mod files first (item-facts.sqlite), and where they do not say it, the list another server publishes
// (core item-list.ts). Both can be missing: that is said, and nothing is guessed. Read only.
import { existsSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseItemList, type ItemFact, type ItemList, type ListItem } from '@studio/core';
import { FactsSchemaError } from '../facts/store';
import { readFacts } from './facts-file';

export interface LookupFiles { /** studio/item-facts.sqlite, made by `npm run facts`. */ factsPath?: string; /** Another server's list of items (JSON). */ itemListPath?: string; /** Where that list is fetched, when the owner asks for it. */ itemListUrl?: string; /** Where the AI part keeps its own files (Goal 6). Missing: AI is off. */ aiFolder?: string }
export type SourceState = { ok: true } | { ok: false; message: string; /** It is there and could not be read, so what is in it is not known: that is not the same as none (F-692). */ unread?: true };
export interface KnownItem {
  className: string;
  /** The ammunition it takes, by class name, and which of the two sources says so. Null: neither does. */
  takes: { from: 'mods' | 'list'; ammunition: string[] } | null;
  facts: ItemFact[]; list: ListItem | null;
  sources: { mods: SourceState; list: SourceState & { madeBy?: string; date?: string } };
}

const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));
/** A file of another version says so itself. Anything else is a damaged or half written file, or `npm run facts` is writing it just now: the owner reads what to do about it. */
const factsProblem = (e: unknown): string => (e instanceof FactsSchemaError && e.found !== undefined ? `The item facts file could not be read: ${why(e)}`
  : 'The item facts file could not be read. If "npm run facts" is running, wait until it is done. If not, run it again, and if that fails too, delete the file studio/item-facts.sqlite first, and no other: it is made again from the mods.');

/** The item facts file is not there. It has a folder of its own (the program's, not the data folder's, where the map and the older tiers go), so it is named (F-389). */
export const noFacts = (files: LookupFiles, so: string): string => `There is no item facts file yet, so ${so}.${files.factsPath ? ` Copy item-facts.sqlite into the folder ${dirname(files.factsPath)}, and open this page again.` : ''}`;

export function readItemList(path: string | undefined): { state: KnownItem['sources']['list']; list: ItemList | null } {
  if (!path || !existsSync(path)) return { state: { ok: false, message: 'There is no list of items from another server yet. You can fetch one on Suggestions, Trader prices.' }, list: null };
  try {
    const list = parseItemList(readFileSync(path));
    return list.ok ? { state: { ok: true, madeBy: list.madeBy, date: list.date }, list } : { state: { ok: false, message: list.issues[0]!.message, unread: true }, list: null };
  } catch (e) { return { state: { ok: false, message: `The list of items could not be opened: ${why(e)}`, unread: true }, list: null }; }
}

export function knownItem(files: LookupFiles, className: string): KnownItem {
  let facts: ItemFact[] = []; let mods: SourceState = { ok: true };
  if (!files.factsPath || !existsSync(files.factsPath)) mods = { ok: false, message: noFacts(files, "nothing is known from the mods' own files") };
  else try { facts = readFacts(files.factsPath, className); } catch (e) { mods = { ok: false, message: factsProblem(e), ...(e instanceof FactsSchemaError && e.found !== undefined ? {} : { unread: true as const }) }; }

  const { state, list } = readItemList(files.itemListPath);
  const listed = list?.find(className) ?? null;
  return { className: facts[0]?.classname ?? listed?.className ?? className, takes: ammunition(facts, listed, list), facts, list: listed, sources: { mods, list: state } };
}

/** A weapon's own file names the rounds that go into it (chamberableFrom). The list names them for a weapon as "Rounds" and for a magazine as "Takes Rounds". */
function ammunition(facts: ItemFact[], listed: ListItem | null, list: ItemList | null): KnownItem['takes'] {
  const own = [...new Set(facts.flatMap((f) => f.chamberableFrom ?? []))];
  if (own.length) return { from: 'mods', ammunition: own };
  const line = listed?.facts['Rounds'] ?? listed?.facts['Takes Rounds'];
  const named = line && list ? list.named(line).flatMap((n) => n.classNames) : [];
  return named.length ? { from: 'list', ammunition: named } : null;
}
