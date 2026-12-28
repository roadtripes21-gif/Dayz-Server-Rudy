// Planner for what an existing trader sells (step 8b). It turns a list of changes into byte edits for one trader file and never
// re-serialises anything (GR-099): a mode change replaces only the digit (or the ":N"); an addition or removal inserts or deletes whole
// entry lines, copying the indent and line ending of the neighbouring entries. Nothing is guessed: a shape whose style cannot be told
// is refused with a plain reason. After planning, the result is re-parsed and must hold exactly the intended offer and nothing else.
// Allowed changes, and no others: set the mode of an existing item or category, remove one, add an item that has a Market entry, add a
// category that is a Market category file. Prices, Market entries, traders and zones are never touched here.
import { applyEdits, verifyEdits, utf8, type ByteEdit } from './edit';
import { jsonNodeToValue, parseJson, type JsonNode } from './json';
import { dec, member } from './json-fields';
import { parseTrader, TRADER_VERSION, type TraderEntry } from './trader';

export type TraderChange =
  | { op: 'set-item-mode'; name: string; mode: number }
  | { op: 'set-category-mode'; name: string; mode: number | null }
  | { op: 'remove-item'; name: string }
  | { op: 'remove-category'; name: string }
  | { op: 'add-item'; name: string; mode: number }
  | { op: 'add-category'; name: string; mode?: number | null };

/** What the planner needs to know about one Market category file (a plain description: no bytes). */
export interface MarketFileInput {
  /** The file name without ".json": this is how a trader names a category. */
  name: string;
  path: string;
  /** The file is marked "IsExchange": 1 (currency items). */
  exchange: boolean;
  items: { className: string; min: number | null; max: number | null }[];
}
export interface MarketCategoryInfo { name: string; path: string; exchange: boolean; count: number; itemKeys: Set<string> }
export interface MarketItemInfo { className: string; categoryName: string; path: string; exchange: boolean; min: number | null; max: number | null; copies: number }
export interface MarketIndex {
  /** Keyed by the exact file name, as a trader writes it. */
  categories: Map<string, MarketCategoryInfo>;
  /** Keyed by the lower-case class name, the way market.ts already compares class names. */
  items: Map<string, MarketItemInfo>;
  /** The names of the Market files that cannot be read: what is in neither map can be in one of them (F-574). */
  unread: string[];
}

export function marketIndexOf(files: MarketFileInput[], unread: string[] = []): MarketIndex {
  const idx: MarketIndex = { categories: new Map(), items: new Map(), unread };
  for (const f of files) {
    const keys = new Set<string>();
    for (const i of f.items) {
      const k = i.className.toLowerCase();
      keys.add(k);
      const seen = idx.items.get(k);
      if (seen) seen.copies++;
      else idx.items.set(k, { className: i.className, categoryName: f.name, path: f.path, exchange: f.exchange, min: i.min, max: i.max, copies: 1 });
    }
    idx.categories.set(f.name, { name: f.name, path: f.path, exchange: f.exchange, count: f.items.length, itemKeys: keys });
  }
  return idx;
}

export interface OfferIssue { /** Index into the change list; null when it is about the file or the whole list. */ change: number | null; level: 'error' | 'warning'; message: string }
/** One net change to the trader's offer, after changes to the same entry have been worked out together. */
export interface PlannedChange {
  action: 'add' | 'remove' | 'set';
  kind: 'item' | 'category';
  name: string;
  /** Mode before (null: no number written, or not applicable for an addition). */
  before: number | null;
  after: number | null;
}
export interface OfferPlan {
  ok: boolean;
  edits: ByteEdit[];
  /** The same change written as whole lines for the byte preview: applying these gives exactly the same bytes as `edits`. */
  previewEdits: ByteEdit[];
  errors: string[];
  warnings: string[];
  issues: OfferIssue[];
  planned: PlannedChange[];
  /** The offer the re-parse was checked against: category strings as written, and item names with their modes. */
  result: { categories: string[]; items: [string, number | null][] } | null;
}

export const MODE_WORDS: Record<number, string> = { 0: 'only buy', 1: 'buy and sell', 2: 'only sell', 3: 'not shown (attachment only)' };
const modeWord = (m: number | null) => (m === null ? 'no number written' : MODE_WORDS[m] ?? String(m));
/** One plain line for the before-and-after. */
export function offerLine(fileName: string, c: PlannedChange): string {
  const what = `the ${c.kind} ${c.name}`;
  if (c.action === 'add') return `${fileName}: add ${what}${c.kind === 'category' && c.after === null ? '' : `, ${modeWord(c.after)}`}`;
  if (c.action === 'remove') return `${fileName}: remove ${what}`;
  return `${fileName}: change ${what} from ${modeWord(c.before)} to ${modeWord(c.after)}`;
}

/** What players can do already with an item that is on the trader through categories with these numbers. Nothing is said when the numbers do not agree: which one counts is not known (F-601). */
function canAlready(modes: (number | null)[]): string {
  const all = [...new Set(modes.map((m) => m ?? 1))];
  if (all.length !== 1) return '';
  const can = ['buy it there, but not sell it', 'buy or sell it there', 'sell it there, but not buy it', 'get it there, but only as an attachment'][all[0]!];
  return ` Players can already ${can}.`;
}
const isMode = (m: unknown): m is number => typeof m === 'number' && Number.isInteger(m) && m >= 0 && m <= 3;
const MODE_TEXT = 'The mode must be 0, 1, 2 or 3.';

interface Span { start: number; end: number }
interface Entry extends Span { /** Items only: where the text between the key and the value is. */ sepStart?: number; sepEnd?: number }
interface Container { open: number; close: number; entries: Entry[]; label: string }
interface Slot {
  kind: 'item' | 'category';
  /** The name as the trader file writes it, without any ":N". */
  name: string;
  mode: number | null;
  orig: number | null;
  origMode: number | null;
  alive: boolean;
  locked: TraderEntry | null;
  /** Written ":N" or not at all, for the expected result. */
  raw: string;
  /** The first change in the list that touched this entry (orders the plain lines). */
  at: number;
}

const eolOf = (e: string) => (e === 'lf' ? '\n' : e === 'crlf' ? '\r\n' : null);
const lineStart = (buf: Uint8Array, pos: number, floor: number): number => { let i = pos; while (i > floor && buf[i - 1] !== 10) i--; return i; };
const WS = /^[ \t]*$/;

interface Layout { eol: string; indents: string[]; closeIndent: string; starts: number[] }

/** One entry per line, a comma straight after each entry, the same line ending throughout. Anything else is refused, not guessed. */
function layoutOf(buf: Uint8Array, c: Container, eol: string, floor: number): Layout | string {
  const refuse = `The ${c.label} list is not laid out with one entry per line, so Studio will not add or remove entries in it.`;
  const eolRe = eol === '\n' ? '\\n' : '\\r\\n';
  const starts = c.entries.map((e) => lineStart(buf, e.start, floor));
  const indents: string[] = [];
  for (const [i, e] of c.entries.entries()) {
    const ind = dec(buf, starts[i]!, e.start);
    if (!WS.test(ind)) return refuse;
    indents.push(ind);
  }
  if (!new RegExp(`^[ \\t]*${eolRe}$`).test(dec(buf, c.open + 1, starts[0]!))) return refuse;
  const between = new RegExp(`^[ \\t]*,[ \\t]*${eolRe}$`);
  for (let i = 0; i + 1 < c.entries.length; i++) if (!between.test(dec(buf, c.entries[i]!.end, starts[i + 1]!))) return refuse;
  const tail = new RegExp(`^[ \\t]*${eolRe}([ \\t]*)$`).exec(dec(buf, c.entries[c.entries.length - 1]!.end, c.close));
  if (!tail) return refuse;
  return { eol, indents, closeIndent: tail[1]!, starts };
}

const SEP = /^[ \t]*:[ \t]*$/;

/** The offer a planned result must hold: category strings as written, and item names with their modes. */
export type OfferResult = { categories: string[]; items: [string, number | null][] };

/**
 * Safety check 1 (F-150): the edited file is read again and must hold exactly the intended offer: the same categories as written, the
 * same items and modes, in the same order. Returns a plain refusal, or null when it matches.
 */
export function verifyOfferResult(out: Uint8Array, expected: OfferResult): string | null {
  const again = parseTrader(out);
  if (!again.ok) return `The edited file would not read back cleanly (${again.issues.map((i) => i.message).join(' ')}). Nothing was changed.`;
  const got: OfferResult = { categories: again.categories.map((c) => c.raw), items: again.items.map((i): [string, number | null] => [i.name, i.mode]) };
  if (JSON.stringify(got) !== JSON.stringify(expected)) return 'The edited file would not hold exactly the offer you asked for. Nothing was changed.';
  return null;
}

/**
 * Safety check 2 (F-150): apart from the Categories and Items lists, the edited file must be the same as the original (every other
 * field, including DisplayName and m_Version, with the same values). Returns a plain refusal, or null when nothing else changed.
 */
export function verifyNothingElseChanged(before: Uint8Array, after: Uint8Array): string | null {
  const rest = (b: Uint8Array) => { const v = jsonNodeToValue(b, parseJson(b).root as JsonNode) as Record<string, unknown>; delete v.Categories; delete v.Items; return JSON.stringify(v); };
  if (rest(before) !== rest(after)) return 'Something outside the Categories and Items lists would change. Nothing was changed.';
  return null;
}

/** The two checks, as the planner calls them. Production always uses the real ones; a test passes its own to prove the planner calls and obeys each. */
export interface OfferChecks { result: typeof verifyOfferResult; rest: typeof verifyNothingElseChanged }
const REAL_CHECKS: OfferChecks = { result: verifyOfferResult, rest: verifyNothingElseChanged };

function fail(errors: OfferIssue[], warnings: OfferIssue[] = []): OfferPlan {
  const issues = [...errors, ...warnings];
  return { ok: false, edits: [], previewEdits: [], errors: errors.map((i) => i.message), warnings: warnings.map((i) => i.message), issues, planned: [], result: null };
}

/**
 * Plan the changes for one trader file. Returns byte edits, or plain errors (all of them) and no edits. Changes are worked out in order
 * against the offer as the earlier changes leave it, then turned into one set of non-overlapping edits.
 */
export function planTraderOffers(buf: Uint8Array, changes: TraderChange[], market: MarketIndex, checks: OfferChecks = REAL_CHECKS): OfferPlan {
  const errs: OfferIssue[] = [];
  const warns: OfferIssue[] = [];
  const err = (change: number | null, message: string) => { errs.push({ change, level: 'error', message }); };
  const warn = (change: number | null, message: string) => { if (!warns.some((w) => w.message === message)) warns.push({ change, level: 'warning', message }); };

  if (!Array.isArray(changes)) { err(null, 'The list of changes is not a list.'); return fail(errs); }
  const doc = parseTrader(buf);
  if (!doc.ok) { err(null, `This trader file is read-only: ${doc.issues.map((i) => i.message).join(' ') || 'it cannot be read safely.'}`); return fail(errs); }
  const json = parseJson(buf);
  const root = json.root!;
  const catNode = member(root, 'Categories')!.value;
  const itemNode = member(root, 'Items')!.value;
  const catBox: Container = { open: catNode.start, close: catNode.end - 1, entries: catNode.items!.map((n) => ({ start: n.start, end: n.end })), label: 'Categories' };
  const itemBox: Container = {
    open: itemNode.start, close: itemNode.end - 1, label: 'Items',
    entries: itemNode.members!.map((m) => ({ start: m.keyStart, end: m.value.end, sepStart: m.keyEnd, sepEnd: m.value.start })),
  };

  const slots: Slot[] = [
    ...doc.categories.map((c, i): Slot => ({ kind: 'category', name: c.name, mode: c.mode, orig: i, origMode: c.mode, alive: true, locked: c.locked ? c : null, raw: c.raw, at: Infinity })),
    ...doc.items.map((c, i): Slot => ({ kind: 'item', name: c.name, mode: c.mode, orig: i, origMode: c.mode, alive: true, locked: c.locked ? c : null, raw: c.raw, at: Infinity })),
  ];
  const find = (kind: Slot['kind'], name: string) => slots.find((s) => s.alive && s.kind === kind && s.name === name);
  const dupOf = (kind: Slot['kind'], name: string) => slots.find((s) => s.alive && s.kind === kind
    && (s.name.toLowerCase() === name.toLowerCase() || (s.locked !== null && kind === 'category' && s.name.toLowerCase().startsWith(`${name.toLowerCase()}:`)))); // an odd "Cars:9" still counts as Cars
  const dead = (kind: Slot['kind'], name: string) => slots.find((s) => !s.alive && s.orig !== null && s.kind === kind && s.name.toLowerCase() === name.toLowerCase());
  const aliveCats = () => slots.filter((s) => s.alive && s.kind === 'category' && !s.locked);
  const aliveItems = () => slots.filter((s) => s.alive && s.kind === 'item');
  const hadOffer = slots.length > 0;
  /** The first add or remove in each list: a refusal about the list's layout is said under that change. */
  const firstTouch: Partial<Record<Slot['kind'], number>> = {};

  changes.forEach((c, n) => {
    if (!c || typeof c !== 'object' || typeof (c as { op?: unknown }).op !== 'string') return err(n, 'This change is not understood.');
    if (!['set-item-mode', 'set-category-mode', 'remove-item', 'remove-category', 'add-item', 'add-category'].includes(c.op)) return err(n, 'This change is not understood.');
    const name = (c as { name?: unknown }).name;
    if (typeof name !== 'string' || !name) return err(n, 'This change needs a name.');
    const kind: Slot['kind'] = c.op.endsWith('item') || c.op.endsWith('item-mode') ? 'item' : 'category';
    if (/^(add|remove)-/.test(c.op)) firstTouch[kind] ??= n;
    const label = `the ${kind} ${name}`;
    const lockedMsg = (s: Slot) => `${label} is not edited: ${s.locked!.reason ?? 'it is not in the expected form.'} It stays as it is.`;
    switch (c.op) {
      case 'set-item-mode':
      case 'set-category-mode': {
        const mode = c.mode;
        if (!(isMode(mode) || (c.op === 'set-category-mode' && mode === null))) return err(n, MODE_TEXT);
        const s = find(kind, name);
        if (!s) return err(n, `${label} is not on this trader.`);
        if (s.locked) return err(n, lockedMsg(s));
        if (s.mode === mode) return warn(n, `${label} is already set to ${modeWord(mode)}; nothing to change.`);
        s.mode = mode;
        s.at = Math.min(s.at, n);
        return;
      }
      case 'remove-item':
      case 'remove-category': {
        const s = find(kind, name);
        if (!s) return err(n, `${label} is not on this trader.`);
        if (s.locked) return err(n, lockedMsg(s));
        if (s.orig === null) slots.splice(slots.indexOf(s), 1);
        else { s.alive = false; s.at = Math.min(s.at, n); }
        return;
      }
      case 'add-item': {
        if (!isMode(c.mode)) return err(n, MODE_TEXT);
        const info = market.items.get(name.toLowerCase());
        if (!info && market.unread.length) return err(n, `"${name}" is in no Market file that Studio can read, so it cannot be added. Studio cannot read ${market.unread.map((f) => `${f}.json`).join(', ')}.`);
        if (!info) return err(n, `"${name}" is not in the Market, so it cannot be added. An item gets its Market entry on the page Suggestions, trader prices.`);
        const have = dupOf('item', info.className);
        if (have) return err(n, `${info.className} is already on this trader.`);
        const back = dead('item', info.className);
        if (back && !back.locked) { back.alive = true; back.mode = c.mode; } // removed and added again: it stays where it was
        else slots.push({ kind: 'item', name: info.className, mode: c.mode, orig: null, origMode: null, alive: true, locked: null, raw: info.className, at: n });
        if (info.exchange) warn(n, `${info.className} is a currency item (its Market file ${info.categoryName}.json is marked as currency). Offering it as goods is allowed but unusual.`);
        if (info.min !== null && info.max !== null && info.min !== info.max) warn(n, `${info.className}: its Min price ${info.min} and Max price ${info.max} differ (Studio sets fixed prices, where both are equal).`);
        if (info.copies > 1) warn(n, `${info.className} appears ${info.copies} times in the Market files; the first one, in ${info.path}, is used for these checks.`);
        return;
      }
      case 'add-category': {
        const mode = c.mode ?? null;
        if (!(mode === null || isMode(mode))) return err(n, MODE_TEXT);
        const info = market.categories.get(name);
        if (!info) {
          const other = [...market.categories.keys()].find((k) => k.toLowerCase() === name.toLowerCase());
          const unread = market.unread.find((k) => k.toLowerCase() === name.toLowerCase());
          return err(n, unread !== undefined ? `Studio cannot read the Market file ${unread}.json, so it cannot be added.` : other
            ? `There is no Market category file named ${name}. The file is named ${other}, and the letter case must match exactly.`
            : `There is no Market category file named ${name}, so it cannot be added.`);
        }
        const have = dupOf('category', info.name);
        if (have) return err(n, `The category ${info.name} is already on this trader.`);
        const back = dead('category', info.name);
        if (back && !back.locked) { back.alive = true; back.mode = mode; }
        else slots.push({ kind: 'category', name: info.name, mode, orig: null, origMode: null, alive: true, locked: null, raw: info.name, at: n });
        if (info.exchange) warn(n, `The category ${info.name} is a currency category (its Market file is marked as currency). Offering it as goods is allowed but unusual.`);
        for (const it of aliveItems()) if (info.itemKeys.has(it.name.toLowerCase())) warn(n, `This trader already lists ${it.name} on its own; ${mode === 2 ? `it would also be listed through ${info.name}, where players can only sell it` : mode === 3 ? `it would also be listed through ${info.name}, only as an attachment` : `it would also be sold through ${info.name}`}.`);
        return;
      }
      default:
        return err(n, 'This change is not understood.');
    }
  });
  // Block 4 T7 (owner, 21 Dec 2026: refuse, not warn; block 2 X-2): an item ADDED on its own that the trader would also offer through one of its
  // categories is refused, whichever order the changes come in. Items the file already lists are left alone; a category added over them only warns.
  changes.forEach((c, n) => {
    if (!c || typeof c !== 'object' || c.op !== 'add-item' || typeof c.name !== 'string') return;
    const info = market.items.get(c.name.toLowerCase());
    const s = info && slots.find((x) => x.alive && x.kind === 'item' && x.orig === null && x.name === info.className);
    if (!info || !s) return;
    const via = slots.filter((x) => x.alive && x.kind === 'category' && market.categories.get(x.name)?.itemKeys.has(info.className.toLowerCase()));
    if (via.length) err(n, `This trader already offers ${info.className} through its ${via.length === 1 ? 'category' : 'categories'} ${via.map((x) => x.name).join(', ')}, so it is not added again on its own.${canAlready(via.map((x) => x.mode))}`);
  });
  if (errs.length) return fail(errs, warns);

  // ---- the net offer, in the file's own order, then additions in the order given
  const suffix = (s: Slot) => (s.kind === 'category' && s.mode !== null ? `:${s.mode}` : '');
  const finalCats = slots.filter((s) => s.kind === 'category' && s.alive);
  const finalItems = slots.filter((s) => s.kind === 'item' && s.alive);
  const expected = {
    categories: finalCats.map((s) => (s.orig !== null && s.mode === s.origMode ? s.raw : `${s.name}${suffix(s)}`)),
    items: finalItems.map((s): [string, number | null] => [s.name, s.mode]),
  };
  // X-14 (Codex, block 1): built once, in the order the changes were asked for
  const planned: PlannedChange[] = [];
  for (const s of [...slots].sort((a, b) => a.at - b.at)) {
    if (s.orig === null) { if (s.alive) planned.push({ action: 'add', kind: s.kind, name: s.name, before: null, after: s.mode }); }
    else if (!s.alive) planned.push({ action: 'remove', kind: s.kind, name: s.name, before: s.origMode, after: null });
    else if (s.mode !== s.origMode) planned.push({ action: 'set', kind: s.kind, name: s.name, before: s.origMode, after: s.mode });
  }
  if (hadOffer && !finalCats.length && !finalItems.length) warn(null, 'This would leave an empty trader (no categories and no items): it would sell nothing.');
  if (!planned.length) return { ok: true, edits: [], previewEdits: [], errors: [], warnings: warns.map((w) => w.message), issues: warns, planned, result: expected };

  // ---- byte edits
  const edits: ByteEdit[] = [];
  const profile = doc.profile;
  const floor = profile.bodyStart;
  const needLayout = planned.some((p) => p.action !== 'set');
  const eol = eolOf(profile.eol);
  const stop = (message: string, change: number | null = null): OfferPlan => { err(change, message); return fail(errs, warns); };
  const firstAny = Math.min(firstTouch.item ?? Infinity, firstTouch.category ?? Infinity);
  if (needLayout && !eol) return stop('The file has no line breaks, so Studio cannot tell its style and will not add or remove entries in it.', Number.isFinite(firstAny) ? firstAny : null);

  // mode changes: the digit only, or the ":N" only
  for (const s of slots) {
    if (s.orig === null || !s.alive || s.mode === s.origMode) continue;
    if (s.kind === 'item') {
      const span = doc.items[s.orig]!.span;
      edits.push({ start: span.start, end: span.end, replacement: utf8(String(s.mode)) });
    } else {
      const span = doc.categories[s.orig]!.span;
      if (dec(buf, span.start, span.end).includes('\\')) return stop(`The category ${s.name} is written with an escape sequence, so Studio will not change its number byte-exactly.`);
      const had = s.origMode !== null;
      if (had && s.mode === null) edits.push({ start: span.end - 3, end: span.end - 1, replacement: new Uint8Array() });
      else if (had) edits.push({ start: span.end - 2, end: span.end - 1, replacement: utf8(String(s.mode)) });
      else edits.push({ start: span.end - 1, end: span.end - 1, replacement: utf8(`:${s.mode}`) });
    }
  }

  // additions and removals, one list at a time
  const rootMembers = root.members ?? [];
  const indentOf = (pos: number): string | null => { const t = dec(buf, lineStart(buf, pos, floor), pos); return WS.test(t) ? t : null; };
  const lay: Record<string, Layout | string | undefined> = {};
  const layout = (c: Container): Layout | string => (lay[c.label] ??= layoutOf(buf, c, eol!, floor));
  /** Entry indent and closing indent for an empty list: the member's own indent plus the file's indent step, agreed with a laid-out sibling. */
  const emptyStyle = (c: Container, other: Container): { entry: string; close: string; sep: string } | string => {
    const unclear = `The ${c.label} list is empty and the file's style cannot be told (no indent to copy), so Studio will not add to it.`;
    if (c.open + 1 !== c.close) return `The ${c.label} list is empty but is not written exactly as "${c.label === 'Items' ? '{}' : '[]'}", so Studio cannot tell its style and will not add to it.`;
    const m = rootMembers.find((x) => x.value.start === c.open);
    const first = rootMembers[0];
    if (!m || !first) return unclear;
    const parent = indentOf(m.keyStart);
    const rootIndent = indentOf(root.start);
    if (parent === null || rootIndent === null || !parent.startsWith(rootIndent) || parent.length === rootIndent.length) return unclear;
    const entry = parent + parent.slice(rootIndent.length);
    if (other.entries.length) {
      const o = layout(other);
      if (typeof o !== 'string' && o.indents[0] !== entry) return `The ${c.label} list is empty and its indent could not be told for certain (the other list indents differently), so Studio will not add to it.`;
    }
    const sep = dec(buf, first.keyEnd, first.value.start);
    if (!SEP.test(sep)) return unclear;
    return { entry, close: parent, sep };
  };
  const planList = (c: Container, other: Container, slotsOf: Slot[]): string | null => {
    const removed = slotsOf.filter((s) => s.orig !== null).map((s) => !s.alive);
    const adds = slotsOf.filter((s) => s.orig === null && s.alive);
    const n = c.entries.length;
    if (!removed.some(Boolean) && !adds.length) return null;
    const text = (s: Slot, sep: string) => (c.label === 'Items' ? `${JSON.stringify(s.name)}${sep}${s.mode}` : JSON.stringify(`${s.name}${suffix(s)}`));
    if (n === 0) {
      const st = emptyStyle(c, other);
      if (typeof st === 'string') return st;
      const body = adds.map((s) => text(s, st.sep)).join(`,${eol}${st.entry}`);
      edits.push({ start: c.open + 1, end: c.open + 1, replacement: utf8(`${eol}${st.entry}${body}${eol}${st.close}`) });
      return null;
    }
    const l = layout(c);
    if (typeof l === 'string') return l;
    let sep = ': ';
    if (c.label === 'Items') {
      const last = c.entries[n - 1]!;
      sep = dec(buf, last.sepStart!, last.sepEnd!);
      if (!SEP.test(sep)) return `The ${c.label} list is not written as "name": number, so Studio will not add or remove entries in it.`;
    }
    const survivors = removed.filter((r) => !r).length;
    if (survivors === 0) {
      const body = adds.length ? `${eol}${l.indents[0]}${adds.map((s) => text(s, sep)).join(`,${eol}${l.indents[0]}`)}${eol}${l.closeIndent}` : '';
      edits.push({ start: c.open + 1, end: c.close, replacement: utf8(body) });
      return null;
    }
    const lastSurvivor = removed.lastIndexOf(false);
    const insert = adds.length ? `,${eol}${l.indents[lastSurvivor]}${adds.map((s) => text(s, sep)).join(`,${eol}${l.indents[lastSurvivor]}`)}` : '';
    let mergedAtEnd = false;
    for (let i = 0; i < n;) {
      if (!removed[i]) { i++; continue; }
      let j = i;
      while (j + 1 < n && removed[j + 1]) j++;
      if (j < n - 1) edits.push({ start: l.starts[i]!, end: l.starts[j + 1]!, replacement: new Uint8Array() });
      else { edits.push({ start: c.entries[i - 1]!.end, end: c.entries[j]!.end, replacement: utf8(insert) }); mergedAtEnd = true; }
      i = j + 1;
    }
    if (insert && !mergedAtEnd) edits.push({ start: c.entries[n - 1]!.end, end: c.entries[n - 1]!.end, replacement: utf8(insert) });
    return null;
  };
  // the slots of one list in the order of planList: originals by index, then additions in the order given
  const inOrder = (kind: Slot['kind']) => [...slots.filter((s) => s.kind === kind && s.orig !== null).sort((a, b) => a.orig! - b.orig!), ...slots.filter((s) => s.kind === kind && s.orig === null)];
  const eC = planList(catBox, itemBox, inOrder('category'));
  if (eC) return stop(eC, firstTouch.category ?? null);
  const eI = planList(itemBox, catBox, inOrder('item'));
  if (eI) return stop(eI, firstTouch.item ?? null);

  // A pure deletion can be written as several byte-identical ranges when the deleted text starts with the same bytes as the text after
  // it (an indent and a quote). verifyEdits used to refuse such a range (fixed in block 4, review R-11); each deletion is still slid right to
  // the equivalent range, which is harmless: the bytes written are the same either way. See the step 8b report (finding on verifyEdits).
  const original = edits.map((e) => ({ ...e }));
  for (const e of edits) {
    if (e.replacement.length || e.end === e.start) continue;
    const box = [catBox, itemBox].find((c) => e.start > c.open && e.end <= c.close)!;
    const wall = Math.min(box.close, ...edits.filter((o) => o !== e && o.start >= e.end).map((o) => o.start));
    while (e.end < wall && buf[e.start] === buf[e.end]) { e.start++; e.end++; }
  }

  let out: Uint8Array;
  try { out = applyEdits(buf, edits); } catch { return stop('Two of the changes overlap and cannot both be written. Nothing was changed.'); }
  const bad = verifyEdits(buf, out, edits);
  if (bad) return stop(`The edit did not pass the byte check (${bad}). Nothing was changed.`);
  const inside = (e: ByteEdit) => [catBox, itemBox].some((c) => e.start >= c.open && e.end <= c.close + 1);
  if (!edits.every(inside)) return stop('An edit fell outside the Categories and Items lists. Nothing was changed.');
  const wrongOffer = checks.result(out, expected);
  if (wrongOffer) return stop(wrongOffer);
  const wrongRest = checks.rest(buf, out);
  if (wrongRest) return stop(wrongRest);
  const v = member(parseJson(out).root, 'm_Version')?.value;
  if (!v || dec(out, v.start, v.end) !== String(TRADER_VERSION)) return stop('The version number would change. Nothing was changed.');

  return { ok: true, edits, previewEdits: original, errors: [], warnings: warns.map((w) => w.message), issues: warns, planned, result: expected };
}
