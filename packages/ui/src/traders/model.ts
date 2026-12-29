// Pure logic for the Traders screen (S-05). Every name, number and place comes from the data the service read from the
// server's own files (D-016). Manual and arithmetic only: no AI, no suggestions, no baselines (M1).
import type { MarketItemRow, TraderFile, TraderZoneRow, TradersMapData } from '../api';
import { ceilDiv, ceilPercent } from '../../../core/src/exact';
import { traderFileOf } from '../../../core/src/trader-line';

/** The same limit as the core market patcher (a test keeps the two equal; core's market.ts cannot go in the browser bundle). */
export const MAX_PRICE = 2_147_483_647;
export const PRICE_TEXT = `Use a whole number from 0 to ${MAX_PRICE.toLocaleString('en-GB')}.`;
/** Nobody knows whether what was found is the server's own MarketSettings.json (F-623). */
export const SETTINGS_UNSURE = (paths: readonly string[]): string => (paths.length === 1
  ? `The only MarketSettings.json in your working copy is ${paths[0]}. A server keeps its own in the settings folder beside the traders and traderzones folders, so this one can be an example that came with a mod. Studio does not show or change the global sell percentage. Put your server's own file in that folder. Studio saves again once that change is in Git.`
  : `MarketSettings.json is in your working copy ${paths.length === 2 ? 'twice' : `${paths.length} times`}: ${paths.join(', ')}. Studio does not know which one your server reads, so it does not show or change the global sell percentage. Take the one that is only an example out of your working copy. Studio saves again once that change is in Git.`);
/** What a trader is called in a list: by its file, and by its folder too where another one has that name (F-605). */
export function traderNames(traders: readonly TraderFile[]): (t: TraderFile) => string {
  const times = new Map<string, number>(); for (const t of traders) times.set(t.file.toLowerCase(), (times.get(t.file.toLowerCase()) ?? 0) + 1);
  return (t) => (times.get(t.file.toLowerCase())! > 1 ? `${t.file} (${t.path.split('/').slice(1, -1).join('/')})` : t.file);
}
/** Two trader files with one name: a line of traders.map gives only the name (F-605). */
export const SAME_NAME = (path: string, others: readonly string[]): string => `This is ${path}. ${others.length === 1 ? 'Another trader file has' : 'Other trader files have'} the same name: ${others.join(', ')}. Studio does not know which of them your server reads, so check that this is the right one before you change it.`;
/** Why such a file cannot be placed: the line would not say which of the two was chosen (F-661). Null: its name is its own. */
export function twinText(file: TraderFile | undefined, traders: readonly TraderFile[]): string | null {
  const twins = file ? traders.filter((t) => t.path !== file.path && t.file.toLowerCase() === file.file.toLowerCase()).map((t) => t.path).sort() : []; if (!twins.length) return null; const one = twins.length === 1;
  return `${file!.path} cannot be placed, because ${one ? 'another trader file has' : 'other trader files have'} the same name: ${twins.join(', ')}. A line of traders.map gives only that name, so it would not say which of them you chose. Take ${one ? 'the one that is' : 'those that are'} only an example out of your working copy first. Studio saves again once that change is in Git.`;
}
/** Under a zone, while a line of traders.map cannot be read: somebody may stand there (F-574). */
export const NOBODY_SEEN = 'No trader that Studio can read';
/** The place or the size of a zone could not be read, so nobody knows who stands in it (F-690). */
export const blindZone = (z: TraderZoneRow): boolean => !z.ok || !z.position || z.radius === null;
export const BLIND_ZONE = 'Where this zone is could not be read, so who stands in it is not known';
/** Said after what is only true as far as every zone and line could be read. */
export const AS_FAR = ', as far as Studio can read';

/** price x percent / 100, exact, rounded up (1.2 x 5 is 6). */
export const adjustPrice = (price: number, percent: number): number => {
  if (!Number.isSafeInteger(percent) || percent < 0) throw new RangeError('the percentage must be a whole number >= 0');
  return ceilPercent(price, percent);
};

export function parsePrice(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,10}$/.test(t)) return null;
  const n = Number(t);
  return n <= MAX_PRICE ? n : null;
}
const plain = (text: string, re: RegExp): number | null => {
  const t = text.trim();
  if (!re.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
export const parseCoordinate = (text: string) => plain(text, /^-?\d+(\.\d+)?$/);
export const parseSellPercent = (text: string) => plain(text, /^\d+(\.\d+)?$/);
/** The "Price adjustment %" box: a whole number 0 to 99999 (100 changes nothing). */
export const parsePercentOfPrice = (text: string) => plain(text, /^\d{1,5}$/);
export const PERCENT_ZERO_TEXT = 'Use a whole number from 1.';
export const PERCENT_HIGH_TEXT = "This is more than ten times today's price.";
/** What the box says about a whole number (F-132): 0 is refused, above 1000 is warned about and not blocked. */
export const percentNote = (percent: number | null): { refused: boolean; text: string } | null =>
  percent === 0 ? { refused: true, text: PERCENT_ZERO_TEXT } : percent !== null && percent > 1000 ? { refused: false, text: PERCENT_HIGH_TEXT } : null;

const fileName = (path: string) => path.split('/').pop()!;
export const categoryName = (path: string) => fileName(path).replace(/\.json$/i, '');
export { traderFileOf };

/** Expansion's World.json covers the whole map and carries the default buy percentage; it is not a trading place. */
export const isWorldZone = (path: string) => fileName(path).toLowerCase() === 'world.json';
/** The smallest trading zone whose sphere holds the position (the Expansion docs: zones are spheres, height counts). */
export function zoneOf(pos: [number, number, number], zones: TraderZoneRow[]): TraderZoneRow | null {
  let best: TraderZoneRow | null = null;
  for (const z of zones) {
    if (isWorldZone(z.path) || !z.position || z.radius === null) continue;
    const d = Math.hypot(pos[0] - z.position[0]!, pos[1] - z.position[1]!, pos[2] - z.position[2]!);
    if (d <= z.radius && (!best || z.radius < best.radius!)) best = z;
  }
  return best;
}

export function modeText(mode: number | null): string {
  switch (mode) {
    case 0: return 'Players can only buy from the trader, not sell';
    case 1: return 'Players can buy and sell';
    case 2: return 'Players can only sell to the trader, not buy';
    case 3: return 'Not shown in the trader menu; only as an attachment';
    default: return 'No number written: listed normally';
  }
}

// Warnings only: nothing is blocked. The service puts the same words in the proposal's notes (F-119, F-120).
export const CURRENCY_TEXT = 'Currency item: its price sets what the money is worth against every other price';
export const ABOVE_100_TEXT = 'Above 100 pays players more than they paid';

export const MARKET_LOCK_TEXT: Record<string, string> = {
  'duplicate-classname': 'This class name appears more than once in the market files, so it is not edited.',
  'missing-price-field': 'This entry is missing a price field, so it is not edited.',
  'non-integer-price': 'This entry has a price that is not a whole number, so it is not edited.',
  'odd-structure': 'This entry has an unusual layout, so it is not edited.',
};

export interface BulkResult {
  /** `base` is the number the percentage worked from; `to` becomes both Min and Max. */
  changes: { className: string; min: number; max: number; base: number; to: number }[];
  cannot: { className: string; reason: string }[];
  /** Min and Max already equal the result, or the percentage is 100. */
  unchanged: string[];
}
/** The middle of Min and Max, rounded up, in exact integer arithmetic (owner decision, 12 Dec 2026). Equal prices give that price. */
export const basePrice = (min: number, max: number): number => Number(ceilDiv(BigInt(min) + BigInt(max), 2n));
/**
 * New price = base x percent / 100, rounded up, for both Min and Max. 100 is the box's "off" position: nothing changes,
 * so a price range is not flattened to its middle just by being looked at.
 */
export function bulkAdjust(items: MarketItemRow[], percent: number, open: Set<string>): BulkResult {
  const out: BulkResult = { changes: [], cannot: [], unchanged: [] };
  for (const i of items) {
    const no = (reason: string) => out.cannot.push({ className: i.className, reason });
    if (i.locked) { no(MARKET_LOCK_TEXT[i.locked] ?? 'This entry is not edited.'); continue; }
    if (i.exchange) { no('It is a currency item (its market file is marked IsExchange), so a percentage does not change it. You can still type a price for it.'); continue; }
    if (i.minPrice === null || i.maxPrice === null) { no('This entry is missing a price field, so it is not edited.'); continue; }
    if (open.has(i.className.toLowerCase())) { no('It already has an open proposal.'); continue; }
    if (i.minPrice < 0 || i.maxPrice < 0) { no('Its price is below 0.'); continue; }
    if (percent === 100) { out.unchanged.push(i.className); continue; }
    const base = basePrice(i.minPrice, i.maxPrice);
    const to = adjustPrice(base, percent);
    if (to > MAX_PRICE) no(`The result would be above ${MAX_PRICE.toLocaleString('en-GB')}.`);
    else if (to === i.minPrice && to === i.maxPrice) out.unchanged.push(i.className);
    else out.changes.push({ className: i.className, min: i.minPrice, max: i.maxPrice, base, to });
  }
  return out;
}

/** What one edit would send; null when it changes nothing. */
export type Job = { valid: false; request?: undefined } | { valid: true; request: Record<string, unknown> };
const BAD: Job = { valid: false };

export function priceJob(item: MarketItemRow, text: string | undefined): Job | null {
  if (text === undefined || text.trim() === '' || item.locked) return null;
  const n = parsePrice(text);
  if (n === null) return BAD;
  return n === item.minPrice && n === item.maxPrice ? null : { valid: true, request: { kind: 'market-price', className: item.className, price: n } };
}
/** `file`: where the percentage on the screen came from, so that it is not written into another file (F-623). */
export function globalSellJob(current: number | null, text: string | undefined, file?: string): Job | null {
  if (text === undefined || current === null) return null;
  const n = parseSellPercent(text);
  if (n === null || n > SELL_MAX) return BAD; // the F-177 cap the service enforces (X-11)
  return n === current ? null : { valid: true, request: { kind: 'market-global-sell', value: n, ...(file ? { file } : {}) } };
}
/** F-177 caps (owner, 16 Dec 2026), the same numbers the service checks, so Send is never offered for a value it refuses (X-11). */
export const SELL_MAX = 100;
export const RADIUS_MIN = 1;
export const RADIUS_MAX = 2000;
/** `texts` = x, y, z, radius. */
export function zoneJob(z: TraderZoneRow, texts: string[] | undefined): Job | null {
  if (!texts || !z.position || z.radius === null) return null;
  const nums = texts.map(parseCoordinate);
  if (nums.some((n) => n === null) || (nums[3] !== z.radius && (nums[3]! < RADIUS_MIN || nums[3]! > RADIUS_MAX))) return BAD; // F-177 caps (X-11)
  const request: Record<string, unknown> = { kind: 'zone', file: z.path };
  if (z.position.some((v, i) => nums[i] !== v)) { request.position = nums.slice(0, 3); request.was = { position: z.position }; } // so that a number he did not touch stays as the file has it
  if (nums[3] !== z.radius) request.radius = nums[3];
  if (Object.keys(request).length === 2) return null; if (z.seen) request.seen = z.seen;
  return { valid: true, request };
}
export function positionJob(file: string, e: TradersMapData['entries'][number], texts: string[] | undefined): Job | null {
  if (!texts || e.locked) return null;
  const nums = texts.map(parseCoordinate);
  if (nums.some((n) => n === null)) return BAD;
  return e.position.some((v, i) => nums[i] !== v) ? { valid: true, request: { kind: 'trader-position', file, index: e.index, position: nums, was: seen(e) } } : null;
}
/** Two placed traders with the same name at the same place look the same in the list; then what each one wears tells them apart (F-468). Null = no other one like it. */
export function wears(e: TradersMapData['entries'][number], all: TradersMapData['entries']): string | null {
  if (e.locked || !e.clothes || !all.some((o) => o.index !== e.index && !o.locked && o.name === e.name && o.position.every((v, i) => v === e.position[i]))) return null;
  return e.clothes.length ? `Wearing ${e.clothes.join(', ')}` : 'With no clothes listed';
}

/** What the screen shows on a line of traders.map. It goes along with the number of the line, which can be another trader's after a save. */
export const seen = ({ name, position, mark }: TradersMapData['entries'][number]) => ({ name, position, ...(mark ? { mark } : {}) });

// ---- what a trader sells (step 8b). An offer edit lives in the same edits store as every other edit on the screen, so the busy lock,
// the leave warnings and the send snapshot work on it unchanged. The planner itself runs in the service; the screen only asks it.
export type OfferEditKind = 'cat' | 'item' | 'add-cat' | 'add-item';
export const offerKey = (path: string, kind: OfferEditKind, name: string) => `offer|${path}|${kind}|${name}`;
/** The marker for "this trader file has an open offer proposal". */
export const offerFileKey = (path: string) => `offerfile|${path}`;
export const isOfferKey = (key: string) => key.startsWith('offer|');
export const NO_NUMBER = 'none';
export const NO_NUMBER_TEXT = modeText(null);
export const MODE_VALUES = ['0', '1', '2', '3'] as const;
/** "0".."3" or "none" (categories only) to what the planner takes; undefined when it is neither. */
export const parseOfferMode = (text: string | undefined, allowNone: boolean): number | null | undefined => {
  if (text === NO_NUMBER) return allowNone ? null : undefined;
  return text !== undefined && (MODE_VALUES as readonly string[]).includes(text) ? Number(text) : undefined;
};
/**
 * Remove on a row: the row is going, and an earlier unsent mode edit is kept inside the removal (F-144) so Undo remove can give it back.
 * A removal is `['remove']`, or `['remove', <the mode text that was picked>]`.
 */
export const removeOfferEdit = (current: string[] | undefined): string[] => (current?.[0] === 'mode' && current[1] !== undefined ? ['remove', current[1]] : current?.[0] === 'remove' ? current : ['remove']);
/** Undo remove: back to the mode edit the row had before it was removed, or no edit at all. */
export const undoRemoveOfferEdit = (current: string[] | undefined): string[] | null => (current?.[0] === 'remove' && current[1] !== undefined ? ['mode', current[1]] : null);
export const modeValue = (mode: number | null): string => (mode === null ? NO_NUMBER : String(mode));

export interface OfferPlanUi {
  changes: ({ op: string; name: string } & Record<string, unknown>)[];
  /** The edit key each change came from, in the same order (so a note from the service can be put under its row). */
  keys: string[];
  sig: string;
}
/** The changes one trader file's edits add up to, in a steady order: its own rows as listed, then added categories, then added items. */
export function offerPlanFor(trader: TraderFile, edits: Record<string, string[]>): OfferPlanUi {
  const changes: OfferPlanUi['changes'] = [];
  const keys: string[] = [];
  const push = (key: string, c: OfferPlanUi['changes'][number]) => { keys.push(key); changes.push(c); };
  for (const [kind, rows] of [['cat', trader.categories], ['item', trader.items]] as const) {
    for (const r of rows) {
      const key = offerKey(trader.path, kind, r.name);
      const e = edits[key];
      if (!e || r.locked) continue;
      const word = kind === 'cat' ? 'category' : 'item';
      if (e[0] === 'remove') { push(key, { op: `remove-${word}`, name: r.name }); continue; }
      const mode = parseOfferMode(e[1], kind === 'cat');
      if (e[0] !== 'mode' || mode === undefined || mode === r.mode) continue;
      push(key, { op: `set-${word}-mode`, name: r.name, mode });
    }
  }
  for (const kind of ['add-cat', 'add-item'] as const) {
    const prefix = `offer|${trader.path}|${kind}|`;
    for (const key of Object.keys(edits)) {
      if (!key.startsWith(prefix)) continue;
      const mode = parseOfferMode(edits[key]![1], kind === 'add-cat');
      if (mode === undefined) continue;
      const name = key.slice(prefix.length);
      push(key, kind === 'add-cat' ? { op: 'add-category', name, mode } : { op: 'add-item', name, mode: mode! });
    }
  }
  return { changes, keys, sig: JSON.stringify(changes) };
}

/** What the service said about one set of changes. `sig` says which changes it was asked about. */
export interface OfferCheckState {
  sig: string; ok: boolean; issues: { change: number | null; level: 'error' | 'warning'; message: string }[];
  /** The check itself could not be done (service offline, an error). This is not an answer about the changes (F-145): it is never remembered. */
  failed?: true;
  /** The plain error to show when `failed`. */
  message?: string;
  /** The edits object at the time of the failed ask; a different object means some edit changed since, so ask again. */
  at?: unknown;
}
/** Does the screen need to ask the service about these changes? A failed check is asked again once any edit has changed (or by "Try again"). */
export const needsOfferCheck = (check: OfferCheckState | undefined, sig: string, edits: unknown): boolean =>
  !check || check.sig !== sig || (check.failed === true && check.at !== edits);
export const OFFER_BLOCKED = (ids: string[]) => `${ids.join(', ')} is already open on this trader file. Approve and apply it, or reject it, before sending more changes to this file.`;
/** The sendable job for one trader file's changes. It is valid only when the service's check of exactly these changes found no error. */
export function offerJob(plan: OfferPlanUi, path: string, check: OfferCheckState | undefined, blocking: string[] | undefined): Job & { count: number } {
  const ok = !!check && check.sig === plan.sig && check.ok && !blocking?.length;
  return { ...(ok ? { valid: true as const, request: { kind: 'trader-offer', file: path, changes: plan.changes } } : { valid: false as const }), count: plan.changes.length };
}
/** Notes for rows, from the service's check: per edit key, and the ones about the whole file. */
export function offerNotes(plan: OfferPlanUi, check: OfferCheckState | undefined): { byKey: Map<string, { level: 'error' | 'warning'; message: string }[]>; file: { level: 'error' | 'warning'; message: string }[] } {
  const byKey = new Map<string, { level: 'error' | 'warning'; message: string }[]>();
  const file: { level: 'error' | 'warning'; message: string }[] = [];
  if (!check || check.sig !== plan.sig || check.failed) return { byKey, file }; // a failed check says nothing about the rows: its error is shown under the tables
  for (const i of check.issues) {
    const key = i.change === null ? undefined : plan.keys[i.change];
    if (key === undefined) file.push({ level: i.level, message: i.message });
    else byKey.set(key, [...(byKey.get(key) ?? []), { level: i.level, message: i.message }]);
  }
  return { byKey, file };
}

// ---- T3, the blend v2 main screen (docs/design/traders-blend-v2/spec.md). Display only: every number comes from the files.
/** Short words for the "Players may" choice, from the trader's side as the files allow (0 to 3, or no number on a category). */
export function modeShort(mode: number | null): string {
  switch (mode) {
    case 0: return 'Only buy';
    case 1: return 'Buy and sell';
    case 2: return 'Only sell';
    case 3: return 'Attachment only';
    default: return 'Listed normally';
  }
}

/**
 * The "Mod" column (owner question 3 of block 2): the folder under mods/ of the first types file that lists the item;
 * "Vanilla" for the mission's own db/types.xml; the file name for any other types file in the mission; null when no types file lists it.
 */
export function modOf(typesFile: string | null): string | null {
  if (!typesFile) return null;
  const parts = typesFile.split('/');
  const at = parts.findIndex((p) => p.toLowerCase() === 'mods');
  if (at >= 0 && parts.length > at + 2) return parts[at + 1]!;
  const lower = typesFile.toLowerCase();
  if (/(^|\/)mpmissions\/[^/]+\/db\/types\.xml$/.test(lower)) return 'Vanilla';
  return `Mission file ${parts[parts.length - 1]}`;
}

/** "1,200" or "1,200 – 9,800" for a set of Market items, from the prices on file; null when none has both prices. */
export function priceRange(items: MarketItemRow[]): string | null {
  let lo: number | null = null; let hi: number | null = null;
  for (const i of items) {
    if (i.minPrice === null || i.maxPrice === null) continue;
    const a = Math.min(i.minPrice, i.maxPrice); const b = Math.max(i.minPrice, i.maxPrice);
    lo = lo === null ? a : Math.min(lo, a); hi = hi === null ? b : Math.max(hi, b);
  }
  if (lo === null || hi === null) return null;
  const f = (n: number) => n.toLocaleString('en-GB');
  return lo === hi ? f(lo) : `${f(lo)} – ${f(hi)}`;
}

/**
 * Which sell-back percentage applies (owner rule, 8 Dec 2026): the item's own if it is not -1, then the zone's if it is not -1,
 * then the global one. null when the level that applies cannot be read.
 */
export function sellBack(itemPercent: number | null, zonePercent: number | null | undefined, globalPercent: number | null): { percent: number; level: 'item' | 'zone' | 'global' } | null {
  if (itemPercent !== null && itemPercent !== -1) return { percent: itemPercent, level: 'item' };
  if (zonePercent !== null && zonePercent !== undefined && zonePercent !== -1) return { percent: zonePercent, level: 'zone' };
  return globalPercent === null ? null : { percent: globalPercent, level: 'global' };
}
/** price x percent / 100, shown exactly (up to two decimals, no rounding that the game may not do). */
export function backAmount(price: number, percent: number): string {
  const v = Math.round(price * percent) / 100;
  return v.toLocaleString('en-GB', { maximumFractionDigits: 2 });
}

/** "This trader today" in the side panel: plain words for what the file asks of players. */
export const NO_LIMIT = 2_147_483_647;
export function todayLines(t: { currencies: string[] | null; minReputation: number | null; maxReputation: number | null; faction: string | null; questId: number | null }): string[] {
  const out: string[] = [];
  out.push(t.currencies === null ? 'Currency: not stated in the file' : t.currencies.length ? `Currency: ${t.currencies.join(', ')}` : 'Currency: none listed');
  // X-9: a maximum the file does not state (or states in the wrong form) is said so; only the game's own largest number means "no upper limit"
  const upper = t.maxReputation === null ? 'upper limit not stated in the file' : t.maxReputation >= NO_LIMIT ? 'no upper limit' : `up to ${t.maxReputation.toLocaleString('en-GB')}`;
  out.push(t.minReputation === null ? `Reputation needed: not stated in the file (${upper})` : `Reputation needed: ${t.minReputation.toLocaleString('en-GB')} (${upper})`);
  out.push(t.faction === null ? 'Faction: not stated in the file' : t.faction === '' ? 'Faction: none' : `Faction: ${t.faction}`);
  out.push(t.questId === null ? 'Quest: not stated in the file' : t.questId === -1 ? 'Quest: none' : `Quest: number ${t.questId} must be done first`);
  return out;
}

/** The trader files whose traders.map positions are inside each trading zone, and the ones placed in none. */
export interface Placement { byZone: Map<string, string[]>; positions: Map<string, { map: string; index: number }[]>; unplaced: string[] }
export function placeTraders(traders: TraderFile[], maps: TradersMapData[], zones: TraderZoneRow[]): Placement {
  const byZone = new Map<string, string[]>();
  const positions = new Map<string, { map: string; index: number }[]>();
  const placed = new Set<string>();
  // a mod can bring an example: of two files with the same name nobody knows which one the server reads, so both stand where the line says (F-605)
  const files = new Map<string, string[]>(); for (const t of traders) { const k = t.file.toLowerCase(); files.set(k, [...(files.get(k) ?? []), t.path]); }
  for (const m of maps) for (const e of m.entries) {
    if (e.locked) continue;
    const z = zoneOf(e.position, zones);
    for (const path of files.get(traderFileOf(e.name)?.toLowerCase() ?? '') ?? []) {
      positions.set(path, [...(positions.get(path) ?? []), { map: m.path, index: e.index }]);
      if (!z) continue;
      const list = byZone.get(z.path) ?? [];
      if (!list.includes(path)) list.push(path);
      byZone.set(z.path, list);
      placed.add(path);
    }
  }
  return { byZone, positions, unplaced: traders.map((t) => t.path).filter((p) => !placed.has(p)) };
}
