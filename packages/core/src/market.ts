import type { ByteEdit } from './edit';
import { itemSellPercentCheck } from './exact';
import { dec, isIntegerLexeme, member, numRef, numberEdit, parseVersioned, type NumRef } from './json-fields';
import type { Issue } from './types';

export type MarketLock = 'duplicate-classname' | 'missing-price-field' | 'non-integer-price' | 'odd-structure';
export interface MarketItem {
  className: string;
  index: number;
  min?: NumRef;
  max?: NumRef;
  sellPercent?: NumRef;
  variants: string[];
  locked?: MarketLock;
}
export interface MarketCategoryDoc {
  ok: boolean;
  issues: Issue[];
  items: MarketItem[];
}

export const MARKET_CATEGORY_VERSION = 12;
export const MARKET_SETTINGS_VERSION = 17;
/** The game's integer type for prices is not documented; Studio refuses anything beyond a 32-bit integer. */
export const MAX_PRICE = 2_147_483_647;

export function parseMarketCategory(buf: Uint8Array): MarketCategoryDoc {
  const r = parseVersioned(buf, MARKET_CATEGORY_VERSION, 'Market category');
  const doc: MarketCategoryDoc = { ok: false, issues: r.issues, items: [] };
  if (!r.ok || !r.root) return doc;
  const itemsNode = member(r.root, 'Items')?.value;
  if (!itemsNode || itemsNode.kind !== 'array') {
    doc.issues.push({ code: 'unsupported-schema', message: 'Market category: no Items array.' });
    return doc;
  }
  const items: MarketItem[] = [];
  for (const [index, n] of itemsNode.items!.entries()) {
    if (n.kind !== 'object') {
      doc.issues.push({ code: 'unsupported-schema', message: 'Market category: an Items entry is not an object.', offset: n.start });
      return doc;
    }
    const cn = member(n, 'ClassName')?.value;
    const item: MarketItem = { className: cn?.kind === 'string' ? (JSON.parse(dec(buf, cn.start, cn.end)) as string) : '', index, variants: [] };
    if (!cn || cn.kind !== 'string') item.locked = 'odd-structure';
    item.min = numRef(buf, member(n, 'MinPriceThreshold')?.value);
    item.max = numRef(buf, member(n, 'MaxPriceThreshold')?.value);
    item.sellPercent = numRef(buf, member(n, 'SellPricePercent')?.value);
    const vn = member(n, 'Variants')?.value;
    if (vn?.kind === 'array') item.variants = vn.items!.filter((v) => v.kind === 'string').map((v) => JSON.parse(dec(buf, v.start, v.end)) as string);
    if (!item.locked) {
      if (!item.min || !item.max) item.locked = 'missing-price-field';
      else if (!isIntegerLexeme(item.min.lexeme) || !isIntegerLexeme(item.max.lexeme)) item.locked = 'non-integer-price';
    }
    items.push(item);
  }
  const counts = new Map<string, number>();
  for (const i of items) counts.set(i.className.toLowerCase(), (counts.get(i.className.toLowerCase()) ?? 0) + 1);
  for (const i of items) if ((counts.get(i.className.toLowerCase()) ?? 0) > 1) i.locked = 'duplicate-classname';
  doc.items = items;
  doc.ok = doc.issues.length === 0;
  return doc;
}

export interface DocEdits {
  docIndex: number;
  edits: ByteEdit[];
}
export interface VariantSummary {
  following: number;
  own: number;
  followingNames: string[];
  ownNames: string[];
}
export interface FixedPricePlan {
  edits: DocEdits[];
  errors: string[];
  item?: {
    className: string;
    before: { min: number; max: number };
    after: { min: number; max: number };
    status: 'planned' | 'unchanged';
  };
  variants?: VariantSummary;
}

function locate(docs: MarketCategoryDoc[], className: string, errors: string[]): { docIndex: number; item: MarketItem } | null {
  const key = className.toLowerCase();
  const hits: { docIndex: number; item: MarketItem }[] = [];
  docs.forEach((d, docIndex) => {
    if (!d.ok) return;
    for (const item of d.items) if (item.className.toLowerCase() === key) hits.push({ docIndex, item });
  });
  if (hits.length === 0) { errors.push(`"${className}" was not found in the loaded market files.`); return null; }
  if (hits.length > 1 && new Set(hits.map((h) => h.docIndex)).size > 1) { errors.push(`"${className}" appears in more than one market file; it cannot be changed safely.`); return null; }
  const h = hits[0]!;
  if (h.item.locked) { errors.push(`"${className}" is locked (${h.item.locked}) and is not edited.`); return null; }
  return h;
}

function variantSummary(docs: MarketCategoryDoc[], base: MarketItem): VariantSummary {
  const have = new Set<string>();
  for (const d of docs) if (d.ok) for (const i of d.items) if (i !== base) have.add(i.className.toLowerCase());
  const s: VariantSummary = { following: 0, own: 0, followingNames: [], ownNames: [] };
  for (const v of base.variants) {
    if (have.has(v.toLowerCase())) { s.own++; s.ownNames.push(v); } else { s.following++; s.followingNames.push(v); }
  }
  return s;
}

/**
 * Fixed price: set MinPriceThreshold and MaxPriceThreshold to the same whole number. Only the base entry is written;
 * variants without their own entry follow it (per the Expansion docs) and are counted for the before-and-after.
 */
export function planFixedPrice(docs: MarketCategoryDoc[], className: string, price: number): FixedPricePlan {
  const plan: FixedPricePlan = { edits: [], errors: [] };
  if (!Number.isSafeInteger(price) || price < 0 || price > MAX_PRICE) {
    plan.errors.push(`The price must be a whole number from 0 to ${MAX_PRICE}.`);
    return plan;
  }
  const hit = locate(docs, className, plan.errors);
  if (!hit) return plan;
  const { item, docIndex } = hit;
  const min = item.min!;
  const max = item.max!;
  const edits: ByteEdit[] = [];
  if (max.value !== price) edits.push(numberEdit(max, price));
  if (min.value !== price) edits.push(numberEdit(min, price));
  plan.item = {
    className: item.className,
    before: { min: min.value, max: max.value },
    after: { min: price, max: price },
    status: edits.length ? 'planned' : 'unchanged',
  };
  plan.variants = variantSummary(docs, item);
  if (edits.length) plan.edits.push({ docIndex, edits });
  return plan;
}

export interface ItemSellPlan {
  edits: DocEdits[];
  errors: string[];
  requiresConfirmation: boolean;
  gameValue?: number;
}

/** Item-level SellPricePercent (normally left at -1.0). Values that bfloat16 cannot hold exactly need the owner's confirmation. */
export function planItemSellPercent(docs: MarketCategoryDoc[], className: string, value: number): ItemSellPlan {
  const plan: ItemSellPlan = { edits: [], errors: [], requiresConfirmation: false };
  if (!Number.isFinite(value) || (value !== -1 && value < 0)) {
    plan.errors.push('The sell percentage must be -1 (inherit) or a number from 0 up.');
    return plan;
  }
  const hit = locate(docs, className, plan.errors);
  if (!hit) return plan;
  const ref = hit.item.sellPercent;
  if (!ref) { plan.errors.push(`"${className}" has no SellPricePercent field.`); return plan; }
  const chk = itemSellPercentCheck(value);
  plan.gameValue = chk.gameValue;
  plan.requiresConfirmation = !chk.exact;
  if (ref.value !== value) plan.edits.push({ docIndex: hit.docIndex, edits: [numberEdit(ref, value)] });
  return plan;
}

// ---- MarketSettings.json (global sell percentage)
export interface MarketSettingsDoc {
  ok: boolean;
  issues: Issue[];
  sellPercent?: NumRef;
}
export function parseMarketSettings(buf: Uint8Array): MarketSettingsDoc {
  const r = parseVersioned(buf, MARKET_SETTINGS_VERSION, 'MarketSettings');
  const doc: MarketSettingsDoc = { ok: false, issues: r.issues };
  if (!r.ok || !r.root) return doc;
  doc.sellPercent = numRef(buf, member(r.root, 'SellPricePercent')?.value);
  if (!doc.sellPercent) doc.issues.push({ code: 'unsupported-schema', message: 'MarketSettings: no SellPricePercent number.' });
  doc.ok = doc.issues.length === 0;
  return doc;
}
export function planGlobalSellPercent(doc: MarketSettingsDoc, value: number): { edits: ByteEdit[]; errors: string[] } {
  const errors: string[] = [];
  if (!doc.ok || !doc.sellPercent) return { edits: [], errors: ['MarketSettings is read-only.'] };
  if (!Number.isFinite(value) || value < 0) return { edits: [], errors: ['The global sell percentage must be a number from 0 up.'] };
  return { edits: doc.sellPercent.value === value ? [] : [numberEdit(doc.sellPercent, value)], errors };
}

// ---- Trader zones
export interface TraderZoneDoc {
  ok: boolean;
  issues: Issue[];
  position?: NumRef[];
  radius?: NumRef;
  buyPercent?: NumRef;
  sellPercent?: NumRef;
}
export const TRADER_ZONE_VERSION = 6;
export function parseTraderZone(buf: Uint8Array): TraderZoneDoc {
  const r = parseVersioned(buf, TRADER_ZONE_VERSION, 'Trader zone');
  const doc: TraderZoneDoc = { ok: false, issues: r.issues };
  if (!r.ok || !r.root) return doc;
  const pos = member(r.root, 'Position')?.value;
  if (pos?.kind === 'array' && pos.items!.length === 3) {
    const refs = pos.items!.map((n) => numRef(buf, n));
    if (refs.every((x) => x)) doc.position = refs as NumRef[];
  }
  doc.radius = numRef(buf, member(r.root, 'Radius')?.value);
  doc.buyPercent = numRef(buf, member(r.root, 'BuyPricePercent')?.value);
  doc.sellPercent = numRef(buf, member(r.root, 'SellPricePercent')?.value);
  if (!doc.position || !doc.radius || !doc.buyPercent || !doc.sellPercent) {
    doc.issues.push({ code: 'unsupported-schema', message: 'Trader zone: Position, Radius, BuyPricePercent or SellPricePercent is missing or not numeric.' });
  }
  doc.ok = doc.issues.length === 0;
  return doc;
}
export function planZoneEdits(
  doc: TraderZoneDoc,
  change: { position?: [number, number, number]; radius?: number; buyPercent?: number },
): { edits: ByteEdit[]; errors: string[] } {
  const edits: ByteEdit[] = [];
  const errors: string[] = [];
  if (!doc.ok) return { edits, errors: ['This zone file is read-only.'] };
  const push = (ref: NumRef, v: number, label: string, min = -Infinity) => {
    if (!Number.isFinite(v) || v < min) { errors.push(`${label} is not a valid number.`); return; }
    if (ref.value !== v) edits.push(numberEdit(ref, v));
  };
  if (change.position) change.position.forEach((v, i) => push(doc.position![i]!, v, `Position[${i}]`));
  if (change.radius !== undefined) push(doc.radius!, change.radius, 'Radius', 0);
  if (change.buyPercent !== undefined) push(doc.buyPercent!, change.buyPercent, 'BuyPricePercent', 0);
  return errors.length ? { edits: [], errors } : { edits, errors };
}

