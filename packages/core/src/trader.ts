// Read-only reader for Expansion trader files (traders/<name>.json, m_Version 13) and the zone's display name.
// Nothing here plans or writes an edit: changing what a trader sells is a later step. Every entry keeps its byte span.
// Entry format per the Expansion documentation: Categories are "Name" or "Name:mode", Items map a class name to a mode,
// where mode is 0 (can only be bought from the trader), 1 (buy and sell), 2 (can only be sold to it) or 3 (not shown,
// attachment only). An odd entry is locked on its own; an odd file or an unverified version is read-only as a whole.
import { parseJson } from './json';
import { dec, member, parseVersioned } from './json-fields';
import type { FileProfile } from './profile';
import type { Issue, Span } from './types';

export const TRADER_VERSION = 13;

export type TraderLock = 'bad-entry';
export interface TraderEntry {
  /** As written: the whole "Name:3" string for a category, the class name for an item. */
  raw: string;
  name: string;
  /** 0 to 3; null for a category with no suffix, and for a locked entry. */
  mode: number | null;
  /** The category string, or the item's value. */
  span: Span;
  locked?: TraderLock;
  reason?: string;
}
/** What players can do with something a trader lists: buy it, only sell it, get it only as an attachment, or not known (a number Studio does not know). F-600 */
export type Way = 'buy' | 'sell' | 'part' | 'unsure';
export const wayOf = (e: Pick<TraderEntry, 'mode' | 'locked'>): Way => (e.locked ? 'unsure' : e.mode === 2 ? 'sell' : e.mode === 3 ? 'part' : 'buy');
export interface TraderDoc {
  ok: boolean;
  issues: Issue[];
  profile: FileProfile;
  displayName: string | null;
  categories: TraderEntry[];
  items: TraderEntry[];
  /** T3, read only: what the file asks of players. A field that is missing or of an unexpected kind is null, never guessed. */
  today: TraderToday;
}
export interface TraderToday { currencies: string[] | null; minReputation: number | null; maxReputation: number | null; faction: string | null; questId: number | null }
const NO_TODAY = (): TraderToday => ({ currencies: null, minReputation: null, maxReputation: null, faction: null, questId: null });

const locked = (raw: string, name: string, span: Span, reason: string): TraderEntry => ({ raw, name, mode: null, span, locked: 'bad-entry', reason });

export function parseTrader(buf: Uint8Array): TraderDoc {
  const r = parseVersioned(buf, TRADER_VERSION, 'Trader');
  const doc: TraderDoc = { ok: false, issues: r.issues, profile: r.profile, displayName: null, categories: [], items: [], today: NO_TODAY() };
  if (!r.ok || !r.root) return doc;
  const odd = (message: string): TraderDoc => {
    doc.issues.push({ code: 'unsupported-schema', message: `Trader: ${message}` });
    return doc;
  };
  const name = member(r.root, 'DisplayName')?.value;
  if (name?.kind !== 'string') return odd('DisplayName is missing or is not text.');
  const cats = member(r.root, 'Categories')?.value;
  if (cats?.kind !== 'array') return odd('Categories is missing or is not a list.');
  const items = member(r.root, 'Items')?.value;
  if (items?.kind !== 'object') return odd('Items is missing or is not a list of names with numbers.');
  doc.displayName = JSON.parse(dec(buf, name.start, name.end)) as string;
  doc.categories = cats.items!.map((n) => {
    const span = { start: n.start, end: n.end };
    const text = dec(buf, n.start, n.end);
    if (n.kind !== 'string') return locked(text, text, span, 'This category entry is not text.');
    const raw = JSON.parse(text) as string;
    const m = /^([^:]+)(?::([0-3]))?$/.exec(raw);
    if (!m) return locked(raw, raw, span, 'This category entry is not "Name" or "Name:0" to "Name:3".');
    return { raw, name: m[1]!, mode: m[2] === undefined ? null : Number(m[2]), span };
  });
  doc.items = items.members!.map((m) => {
    const span = { start: m.value.start, end: m.value.end };
    const value = dec(buf, m.value.start, m.value.end);
    if (!m.key || m.value.kind !== 'number' || !/^[0-3]$/.test(value)) return locked(m.key, m.key, span, `The value ${value} is not 0, 1, 2 or 3.`);
    return { raw: m.key, name: m.key, mode: Number(value), span };
  });
  const whole = (key: string): number | null => {
    const v = member(r.root!, key)?.value;
    if (v?.kind !== 'number') return null;
    const t = dec(buf, v.start, v.end);
    return /^-?\d+$/.test(t) && Number.isSafeInteger(Number(t)) ? Number(t) : null;
  };
  const text = (key: string): string | null => {
    const v = member(r.root!, key)?.value;
    return v?.kind === 'string' ? (JSON.parse(dec(buf, v.start, v.end)) as string) : null;
  };
  const cur = member(r.root, 'Currencies')?.value;
  doc.today = {
    currencies: cur?.kind === 'array' && cur.items!.every((n) => n.kind === 'string') ? cur.items!.map((n) => JSON.parse(dec(buf, n.start, n.end)) as string) : null,
    minReputation: whole('MinRequiredReputation'), maxReputation: whole('MaxRequiredReputation'), faction: text('RequiredFaction'), questId: whole('RequiredCompletedQuestID'),
  };
  doc.ok = true;
  return doc;
}

/** A market file marked "IsExchange": 1 holds currency items (Expansion documentation). */
export function isExchangeCategory(buf: Uint8Array): boolean {
  const v = member(parseJson(buf).root, 'IsExchange')?.value;
  return v?.kind === 'number' && dec(buf, v.start, v.end) === '1';
}

/** The name a trader zone file gives itself, for display only. */
export function zoneDisplayName(buf: Uint8Array): string | null {
  const r = parseJson(buf);
  const v = member(r.root, 'm_DisplayName')?.value;
  return v?.kind === 'string' ? (JSON.parse(dec(buf, v.start, v.end)) as string) : null;
}
