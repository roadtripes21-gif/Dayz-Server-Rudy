// Pure logic for the Traders screen (S-05). Every name, number and place comes from the data the service read from the
// server's own files (D-016). Manual and arithmetic only: no AI, no suggestions, no baselines (M1).
import type { MarketItemRow, TraderZoneRow, TradersMapData } from '../api';
import { ceilDiv, ceilPercent } from '../../../core/src/exact';

/** The same limit as the core market patcher (a test keeps the two equal; core's market.ts cannot go in the browser bundle). */
export const MAX_PRICE = 2_147_483_647;
export const PRICE_TEXT = `Use a whole number from 0 to ${MAX_PRICE.toLocaleString('en-GB')}.`;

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
/** traders.map lines are <NPC class>.<trader file>, per the Expansion documentation. */
export const traderFileOf = (mapName: string): string | null => {
  const i = mapName.lastIndexOf('.');
  return i > 0 && i < mapName.length - 1 ? mapName.slice(i + 1) : null;
};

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
export function globalSellJob(current: number | null, text: string | undefined): Job | null {
  if (text === undefined || current === null) return null;
  const n = parseSellPercent(text);
  if (n === null) return BAD;
  return n === current ? null : { valid: true, request: { kind: 'market-global-sell', value: n } };
}
/** `texts` = x, y, z, radius. */
export function zoneJob(z: TraderZoneRow, texts: string[] | undefined): Job | null {
  if (!texts || !z.position || z.radius === null) return null;
  const nums = texts.map(parseCoordinate);
  if (nums.some((n) => n === null) || nums[3]! < 0) return BAD;
  const request: Record<string, unknown> = { kind: 'zone', file: z.path };
  if (z.position.some((v, i) => nums[i] !== v)) request.position = nums.slice(0, 3);
  if (nums[3] !== z.radius) request.radius = nums[3];
  return Object.keys(request).length > 2 ? { valid: true, request } : null;
}
export function positionJob(file: string, e: TradersMapData['entries'][number], texts: string[] | undefined): Job | null {
  if (!texts || e.locked) return null;
  const nums = texts.map(parseCoordinate);
  if (nums.some((n) => n === null)) return BAD;
  return e.position.some((v, i) => nums[i] !== v) ? { valid: true, request: { kind: 'trader-position', file, index: e.index, position: nums } } : null;
}
