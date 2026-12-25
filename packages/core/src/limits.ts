// Read-only: the valid category, usage and tier names a server defines (cfglimitsdefinition.xml and its user file).
// Nothing is built in (D-016): every name comes from the files given. Used only to warn, never to block or invent.
import { tokenizeXml } from './xml';
import type { Issue } from './types';
import type { TypesDoc } from './types-doc';

export interface LimitsDoc {
  ok: boolean;
  issues: Issue[];
  categories: Set<string>;
  tags: Set<string>;
  usages: Set<string>;
  /** Tier values (<valueflags>), for example Tier1 to Tier9 and Unique. */
  values: Set<string>;
  /** Group names from cfglimitsdefinitionuser.xml. */
  userUsages: Set<string>;
  userValues: Set<string>;
}

/** Collect the `name` of each element called `leaf`, by the section (parent element) it sits in. */
function collect(buf: Uint8Array, root: string, sections: Record<string, { leaf: string; into: { add(name: string): unknown } }>, issues: Issue[], user = false): boolean {
  const x = tokenizeXml(buf);
  issues.push(...x.issues);
  if (!x.ok) return false;
  const dec = new TextDecoder('utf-8');
  const stack: string[] = [];
  let seenRoot = false;
  for (const t of x.tokens) {
    if (t.kind === 'end') { stack.pop(); continue; }
    if (t.kind !== 'start') continue;
    if (!seenRoot) {
      seenRoot = true;
      if (t.name !== root) { issues.push({ code: 'unsupported-schema', message: `The root element is <${t.name}>, not <${root}>.` }); return false; }
    }
    // definition file: lists > section > leaf. user file: user_lists > section > user (the group name is the valid name).
    const sec = stack.length === 2 ? sections[stack[1]!] : undefined;
    if (!user && sec && t.name === sec.leaf) {
      const a = t.attrs?.find((q) => q.name === 'name');
      if (a) sec.into.add(dec.decode(buf.subarray(a.valueStart, a.valueEnd)));
    }
    if (user && sec && t.name === 'user') {
      const a = t.attrs?.find((q) => q.name === 'name');
      if (a) sec.into.add(dec.decode(buf.subarray(a.valueStart, a.valueEnd)));
    }
    if (!t.selfClosing) stack.push(t.name!);
  }
  return true;
}

/** Read cfglimitsdefinition.xml, and optionally cfglimitsdefinitionuser.xml. Unreadable files give ok=false and no names. */
export function parseLimits(definition: Uint8Array, userFile?: Uint8Array): LimitsDoc {
  const doc: LimitsDoc = {
    ok: false, issues: [], categories: new Set(), tags: new Set(), usages: new Set(), values: new Set(), userUsages: new Set(), userValues: new Set(),
  };
  const issues: Issue[] = [];
  const main = collect(definition, 'lists', {
    categories: { leaf: 'category', into: doc.categories }, tags: { leaf: 'tag', into: doc.tags },
    usageflags: { leaf: 'usage', into: doc.usages }, valueflags: { leaf: 'value', into: doc.values },
  }, issues);
  if (!main) { doc.issues = issues; doc.categories.clear(); doc.tags.clear(); doc.usages.clear(); doc.values.clear(); return doc; }
  if (userFile) {
    const ok = collect(userFile, 'user_lists', { usageflags: { leaf: 'usage', into: doc.userUsages }, valueflags: { leaf: 'value', into: doc.userValues } }, issues, true);
    if (!ok) { doc.userUsages.clear(); doc.userValues.clear(); doc.issues = issues; return doc; }
  }
  doc.issues = issues;
  doc.ok = issues.length === 0;
  return doc;
}

/**
 * The names of the map's zones (<valueflags>) in the order of the file, a name that stands there twice included: the k-th name is bit k of areaflags.map (tier-map.ts).
 */
export function zoneNames(definition: Uint8Array): { ok: boolean; issues: Issue[]; names: string[] } {
  const names: string[] = []; const issues: Issue[] = [];
  const ok = collect(definition, 'lists', { valueflags: { leaf: 'value', into: { add: (n) => names.push(n) } } }, issues) && !issues.length;
  return { ok, issues, names: ok ? names : [] };
}

export interface NameWarning {
  entry: string;
  kind: 'category' | 'usage' | 'tier' | 'extra-category';
  name: string;
  /** The defined name this one matches when case is ignored (for example `tier1` for `Tier1`), if any. */
  caseOf?: string;
  message: string;
}

/** Warnings (never errors) for names an entry uses that the limits files do not define. Case sensitive. */
export function checkTypesNames(doc: TypesDoc, limits: LimitsDoc): NameWarning[] {
  const out: NameWarning[] = [];
  const lower = (set: Set<string>) => new Map([...set].map((n) => [n.toLowerCase(), n]));
  const cats = lower(limits.categories), uses = lower(limits.usages), vals = lower(limits.values);
  const add = (entry: string, kind: NameWarning['kind'], name: string, what: string, defined?: Map<string, string>) => {
    const caseOf = defined?.get(name.toLowerCase());
    const tail = caseOf ? ` (it differs from "${caseOf}" only by case)` : '';
    out.push({ entry, kind, name, ...(caseOf ? { caseOf } : {}), message: `"${entry}": ${what} "${name}" is not defined in cfglimitsdefinition.xml${tail} (warning only).` });
  };
  for (const e of doc.entries) {
    if (e.blankCategory) out.push({ entry: e.name, kind: 'category', name: '', message: `"${e.name}": the category name is empty, so it counts as no category (warning only).` });
    if (e.category !== null && !limits.categories.has(e.category)) add(e.name, 'category', e.category, 'the category', cats);
    for (const c of e.extraCategories) out.push({ entry: e.name, kind: 'extra-category', name: c, message: `"${e.name}": has more than one category; "${c}" is not shown (warning only).` });
    for (const u of e.usages) if (!limits.usages.has(u)) add(e.name, 'usage', u, 'the usage', uses);
    for (const v of e.tiers) if (!limits.values.has(v)) add(e.name, 'tier', v, 'the tier', vals);
    for (const u of e.userUsages) if (!limits.userUsages.has(u)) add(e.name, 'usage', u, 'the usage group');
    for (const v of e.userTiers) if (!limits.userValues.has(v)) add(e.name, 'tier', v, 'the tier group');
  }
  return out;
}
