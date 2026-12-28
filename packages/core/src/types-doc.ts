import { onlySpace, tokenizeXml, type XmlToken } from './xml';
import type { ByteEdit } from './edit';
import { utf8 } from './edit';
import { meaning } from './loot/lines';
import { proposeMin, type MinRule } from './exact';
import type { Issue } from './types';
import type { FileProfile } from './profile';

export interface NumField {
  value: number;
  start: number;
  end: number;
}
export type TypesLock = 'duplicate-name' | 'partial-entry' | 'unparseable-value' | 'duplicate-field' | 'odd-structure';
export interface TypesEntry {
  name: string;
  start: number;
  end: number;
  nominal?: NumField;
  min?: NumField;
  locked?: TypesLock;
  /** Read only (step 6b). Names as XML means them (`nameIn`), in the capitals of the file; nothing here is ever written back. */
  category: string | null;
  /** A <category name=""/> was present: treated as no category, and flagged. */
  blankCategory: boolean;
  /** Further <category> elements after the first (the game allows one; shown as a warning). */
  extraCategories: string[];
  /** <value name="..."/> (Tier1 to Tier9, Unique, any others in the file), in file order. */
  tiers: string[];
  /** <usage name="..."/>, in file order. */
  usages: string[];
  /** <value user="..."/> and <usage user="..."/>: references to groups in cfglimitsdefinitionuser.xml. */
  userTiers: string[];
  userUsages: string[];
  /** Studio gives this entry no other category or tiers, because something could be lost: a tier line holds more than its name or group (a comment, another field, an element), a tier or category line has no name or one that cannot be read, its own name is written with a &, or there are several categories. planNames (sorting/write.ts) refuses to write other tiers for all of these too. */
  oddNames?: true;
}
export interface TypesDoc {
  ok: boolean;
  issues: Issue[];
  entries: TypesEntry[];
  profile: FileProfile;
}

/** Match every start token with its end token (tokenizer already verified nesting). */
function pairTokens(tokens: XmlToken[]): Map<number, number> {
  const pairs = new Map<number, number>();
  const stack: number[] = [];
  tokens.forEach((t, i) => {
    if (t.kind === 'start') {
      if (t.selfClosing) pairs.set(i, i);
      else stack.push(i);
    } else if (t.kind === 'end') pairs.set(stack.pop()!, i);
  });
  return pairs;
}

/** The element from token `from` to token `to` says one thing, in its one attribute, and holds nothing but white space. */
export function saysOneThing(buf: Uint8Array, tokens: readonly XmlToken[], from: number, to: number): boolean {
  return tokens[from]!.attrs?.length === 1 && tokens.slice(from + 1, to).every((t) => t.kind === 'text' && onlySpace(buf, t.start, t.end));
}

const letters = new TextDecoder('utf-8', { ignoreBOM: true });
/**
 * A name in a loot file or a limits file, as XML means it: "a&#97;" is "aa" (F-552). Every part of Studio that reads one goes through here, so that an item, a category or a tier is the same one to all of
 * them. `plain`: false when it is not written the way it is meant. `clear`: false when a & stands there that means nothing; then it is given as it stands.
 */
export function nameIn(buf: Uint8Array, at: { valueStart: number; valueEnd: number }): { text: string; plain: boolean; clear: boolean } {
  const raw = letters.decode(buf.subarray(at.valueStart, at.valueEnd)); const { text, clear } = meaning(raw); return { text, clear, plain: clear && text === raw };
}

/**
 * Read a types.xml (or mod types file). Entries that cannot be edited safely are locked individually
 * (duplicate names, partial entries, unusual values); the file itself is only read-only if it is unsafe or another schema.
 */
export function parseTypes(buf: Uint8Array): TypesDoc {
  const x = tokenizeXml(buf);
  const issues = [...x.issues];
  const doc: TypesDoc = { ok: false, issues, entries: [], profile: x.profile };
  if (!x.ok) return doc;
  const tokens = x.tokens;
  const dec = new TextDecoder('utf-8');
  const rootIdx = tokens.findIndex((t) => t.kind === 'start');
  const root = tokens[rootIdx]!;
  if (root.name !== 'types') {
    issues.push({ code: 'unsupported-schema', message: `The root element is <${root.name}>, not <types>.` });
    return doc;
  }
  const pairs = pairTokens(tokens);
  const rootEnd = pairs.get(rootIdx)!;
  const entries: TypesEntry[] = [];
  for (let i = rootIdx + 1; i < rootEnd; i++) {
    const t = tokens[i]!;
    if (t.kind === 'comment') continue;
    if (t.kind === 'text') {
      if (dec.decode(buf.subarray(t.start, t.end)).trim() !== '') {
        issues.push({ code: 'unsupported-schema', message: 'Unexpected text directly inside <types>.', offset: t.start });
        return doc;
      }
      continue;
    }
    if (t.kind !== 'start' || t.name !== 'type') {
      issues.push({ code: 'unsupported-schema', message: `Unexpected element <${t.name ?? t.kind}> inside <types>.`, offset: t.start });
      return doc;
    }
    const endIdx = pairs.get(i)!;
    const nameAttr = t.attrs?.find((a) => a.name === 'name');
    const called = nameAttr ? nameIn(buf, nameAttr) : null;
    const entry: TypesEntry = {
      name: called?.text ?? '',
      start: t.start,
      end: tokens[endIdx]!.end,
      category: null, blankCategory: false, extraCategories: [], tiers: [], usages: [], userTiers: [], userUsages: [],
    };
    if (!called?.plain) { entry.locked = 'odd-structure'; entry.oddNames = true; }
    const seen = new Map<string, number>();
    const fields: Record<string, NumField | 'bad'> = {}; let categories = 0;
    for (let k = i + 1; k < endIdx; k++) {
      const c = tokens[k]!;
      if (c.kind !== 'start') continue;
      const cEnd = pairs.get(k)!;
      if (c.name === 'category' || c.name === 'usage' || c.name === 'value') {
        let unclear = false; const attr = (n: string) => {
          const a = c.attrs?.find((x) => x.name === n);
          if (!a) return null; const r = nameIn(buf, a); if (!r.clear) unclear = true; return r.text;
        };
        const nm = attr('name'), user = attr('user');
        if (c.name === 'category') {
          if (nm === '') entry.blankCategory = true;
          else if (nm !== null) { if (entry.category === null) entry.category = nm; else entry.extraCategories.push(nm); }
        } else if (nm !== null) (c.name === 'usage' ? entry.usages : entry.tiers).push(nm);
        else if (user !== null) (c.name === 'usage' ? entry.userUsages : entry.userTiers).push(user);
        if (c.name !== 'usage' && unclear) entry.oddNames = true;
        if (c.name === 'category' ? nm === null || categories++ > 0 : c.name === 'value' && (nm === null || !saysOneThing(buf, tokens, k, cEnd))) entry.oddNames = true;
      }
      if ((c.name === 'nominal' || c.name === 'min') && !c.selfClosing) {
        seen.set(c.name, (seen.get(c.name) ?? 0) + 1);
        const inner = tokens.slice(k + 1, cEnd);
        const only = inner.length === 1 && inner[0]!.kind === 'text' ? inner[0]! : null;
        const txt = only ? dec.decode(buf.subarray(only.start, only.end)) : '';
        if (only && /^\d{1,15}$/.test(txt)) fields[c.name] = { value: Number(txt), start: only.start, end: only.end };
        else fields[c.name] = 'bad';
      }
      k = cEnd;
    }
    if (!entry.locked) {
      if ((seen.get('nominal') ?? 0) > 1 || (seen.get('min') ?? 0) > 1) entry.locked = 'duplicate-field';
      else if (fields.nominal === 'bad' || fields.min === 'bad') entry.locked = 'unparseable-value';
      else if (!fields.nominal || !fields.min) entry.locked = 'partial-entry';
    }
    if (fields.nominal && fields.nominal !== 'bad') entry.nominal = fields.nominal;
    if (fields.min && fields.min !== 'bad') entry.min = fields.min;
    entries.push(entry);
    i = endIdx;
  }
  // without looking at capitals: it is not known whether the game does, so SomeGun and SOMEGUN may be one item to it, as they are on the Loot files tab (F-520)
  const counts = new Map<string, number>();
  for (const e of entries) counts.set(e.name.toLowerCase(), (counts.get(e.name.toLowerCase()) ?? 0) + 1);
  for (const e of entries) if (counts.get(e.name.toLowerCase())! > 1) e.locked = 'duplicate-name';
  doc.entries = entries;
  doc.ok = issues.length === 0;
  return doc;
}

export interface NominalProposal {
  oldNominal: number;
  oldMin: number;
  newNominal: number;
  newMin: number;
  rule: MinRule;
}

/** Owner rules for min when nominal changes (see proposeMin). Locked entries cannot be proposed for. */
export function proposeNominal(entry: TypesEntry, newNominal: number): NominalProposal {
  if (entry.locked || !entry.nominal || !entry.min) throw new Error(`Entry ${entry.name} is locked (${entry.locked ?? 'incomplete'})`);
  const { min, rule } = proposeMin(entry.nominal.value, entry.min.value, newNominal);
  return { oldNominal: entry.nominal.value, oldMin: entry.min.value, newNominal, newMin: min, rule };
}

export interface TypesChange {
  name: string;
  nominal?: number;
  min?: number;
}
export interface TypesPlanItem {
  name: string;
  field: 'nominal' | 'min' | 'entry';
  before: number | null;
  after: number | null;
  status: 'planned' | 'unchanged' | 'locked' | 'unknown-name' | 'invalid';
  reason?: string;
}
export interface TypesPlan {
  edits: ByteEdit[];
  items: TypesPlanItem[];
  errors: string[];
  warnings: string[];
}

const okInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

/** Plan edits to nominal and min only. All other bytes stay as they are. */
export function planTypesChanges(doc: TypesDoc, changes: TypesChange[]): TypesPlan {
  const plan: TypesPlan = { edits: [], items: [], errors: [], warnings: [] };
  if (!doc.ok) {
    plan.errors.push('This file is read-only (unsafe or not a types file).');
    return plan;
  }
  const requested = new Set<string>();
  const byName = new Map<string, TypesEntry>(); // a category percentage can change thousands of items in one plan
  for (const e of doc.entries) if (!byName.has(e.name)) byName.set(e.name, e);
  for (const c of changes) {
    if (requested.has(c.name)) { plan.errors.push(`More than one change was requested for "${c.name}".`); continue; }
    requested.add(c.name);
    const entry = byName.get(c.name);
    if (!entry) { plan.items.push({ name: c.name, field: 'entry', before: null, after: null, status: 'unknown-name' }); continue; }
    if (entry.locked) {
      plan.items.push({ name: c.name, field: 'entry', before: null, after: null, status: 'locked', reason: entry.locked });
      continue;
    }
    const bad = [c.nominal, c.min].some((v) => v !== undefined && !okInt(v));
    if (bad) {
      plan.errors.push(`"${c.name}": values must be whole numbers from 0 up.`);
      plan.items.push({ name: c.name, field: 'entry', before: null, after: null, status: 'invalid' });
      continue;
    }
    const newNominal = c.nominal ?? entry.nominal!.value;
    const newMin = c.min ?? entry.min!.value;
    if (c.min !== undefined && newMin > newNominal) plan.warnings.push(`"${c.name}": min (${newMin}) is above nominal (${newNominal}).`);
    // F-179: lowering nominal alone below the min that stays in place
    else if (c.min === undefined && c.nominal !== undefined && newNominal < newMin) plan.warnings.push(`"${c.name}": nominal (${newNominal}) is below the existing min (${newMin}).`);
    for (const [field, spanned, after] of [['nominal', entry.nominal!, c.nominal], ['min', entry.min!, c.min]] as const) {
      if (after === undefined) continue;
      if (after === spanned.value) {
        plan.items.push({ name: c.name, field, before: spanned.value, after, status: 'unchanged' });
      } else {
        plan.items.push({ name: c.name, field, before: spanned.value, after, status: 'planned' });
        plan.edits.push({ start: spanned.start, end: spanned.end, replacement: utf8(String(after)) });
      }
    }
  }
  return plan;
}
