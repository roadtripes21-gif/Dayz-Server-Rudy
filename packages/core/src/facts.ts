// Item facts extractor (step 6c). Takes the class trees read from mods' own configs and, for every item class,
// walks its parent chain (inside the same config, then the same mod, then other mods) and records the properties
// that later steps need: slot, ammo, magazines, attachments, damage, protection, weight, size, capacity.
// A value that is not there stays empty. A base class that cannot be found is recorded as unresolved, not guessed.
// Nothing here names a mod or an item: the only built-in knowledge is how DayZ configs are laid out (the sections
// that hold items, and the engine's own property names).
import { sha256Hex } from './profile';
import { canonicalClass, countClasses, newClass, type CfgValue, type ConfigClass } from './config';

/** The config sections whose direct children are items (the engine's layout, not a mod list). */
export const ITEM_SECTIONS = ['CfgVehicles', 'CfgWeapons', 'CfgMagazines', 'CfgAmmo'] as const;

/** One CfgPatches class of a config: its name and the patch names it lists in requiredAddons (names only). */
export interface PatchInfo { name: string; requires: string[]; }
export interface ModConfig { mod: string; sourceFile: string; root: ConfigClass; /** Class count of the whole file when `root` was pruned to the item sections (F-024). */ classes?: number;
  /** The CfgPatches of this config (kept when the tree is cut down to the item sections). Worked out from `root` when left out. */ patches?: PatchInfo[]; }
/** The CfgPatches classes of a parsed config with their requiredAddons names (strings only). */
export function extractPatches(root: ConfigClass): PatchInfo[] {
  const sec = root.children.get('cfgpatches'); if (!sec || sec.external) return [];
  const out: PatchInfo[] = [];
  for (const k of sec.children.values()) {
    if (k.external) continue;
    const r = k.props.get('requiredaddons'); const requires = r && Array.isArray(r.value) ? r.value.filter((x): x is string => typeof x === 'string') : [];
    out.push({ name: k.name, requires });
  }
  return out;
}
/** A config file a class was defined in. */
export interface Definition { mod: string; sourceFile: string; }
/** A fact whose value differs between definitions that cannot be put in order: its value is left empty. */
export interface FactConflict { fact: string; mods: string[]; definitions: Definition[]; }
/** Most definitions merged into one class; past that the extras are not used (6e). */
export const MAX_DEFINITIONS_PER_CLASS = 500;
/** Most tree nodes merged into one class (the same size as the config.bin merge cost cap). */
export const MAX_MERGE_COST = 4_000_000;
export interface CappedClass { section: string; classname: string; definitions: number; used: number; reason: 'definitions' | 'cost'; }
export type ChainStatus = 'resolved' | 'unresolved' | 'ambiguous' | 'cycle';
export interface ItemFact {
  mod: string; sourceFile: string; section: string; classname: string;
  parent: string | null; parentChain: string[]; chainStatus: ChainStatus;
  unresolvedBase?: string; ambiguousMods?: string[]; baseMods: string[];
  /** Every config the class was defined in (empty declarations not counted), first in order first. */
  definedIn: Definition[];
  /** Facts whose value could not be decided (two definitions that cannot be put in order differ). Their value is left empty. */
  conflicts: FactConflict[];
  scope?: number; slot?: string[]; ammo?: string | string[]; magazines?: string[]; chamberableFrom?: string[]; attachments?: string[];
  damage: Record<string, number>; protection: Record<string, number>;
  weight?: number; itemSize?: number[]; capacity: Record<string, CfgValue>;
  /** For each fact read, the class in the chain that supplied it. */
  inheritedFrom: Record<string, string>;
  /** Facts whose value exists but could not be read (a macro, a word where a number belongs, an unusable array element). Left empty or partial, never passed off as clean. */
  unreadable: string[];
  entryHash: string;
}
export interface FactsResult {
  items: ItemFact[]; classesRead: number;
  /** Distinct base classes that could not be found, with how many items stop at each. */
  unresolvedBases: { base: string; items: number }[];
  chainCounts: Record<ChainStatus, number>;
  /** Classes that were defined in more than one config and merged into one. */
  mergedClasses: number;
  itemsWithConflicts: number;
  /** Classes where some definitions were not used (too many, or too large to merge). */
  cappedClasses: CappedClass[];
}

/** An effective class: every non-empty definition of one class (section and name, ignoring case) merged into one. */
interface Node { cls: ConfigClass; name: string; section: string; defs: Definition[]; /** Set when definitions that cannot be put in order name different parents. */ parentConflict?: Definition[]; }
const sectionSet = new Set(ITEM_SECTIONS.map((s) => s.toLowerCase()));
const PARENT = '\0parent';
/** Conflicts found while merging, per effective class (nested ones too): property key (or PARENT) -> the definitions involved. */
const conflictsOf = new WeakMap<ConfigClass, Map<string, Definition[]>>();
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const sortedKeys = (xs: Iterable<string>): string[] => [...new Set(xs)].sort(cmp);

interface Def extends Definition { cls: ConfigClass; cfg: number; section: string; }
/** The order the game loads configs in, from CfgPatches requiredAddons: A is later than B when A's patches require, directly or through other patches, a patch defined in B. */
class Order {
  private edges: number[][]; private memo = new Map<number, Set<number>>();
  constructor(configs: ModConfig[]) {
    const byName = new Map<string, number[]>();
    const patches = configs.map((c) => c.patches ?? extractPatches(c.root));
    patches.forEach((ps, i) => { for (const p of ps) { const k = p.name.toLowerCase(); const l = byName.get(k); if (l) l.push(i); else byName.set(k, [i]); } });
    this.edges = patches.map((ps, i) => { const out = new Set<number>(); for (const p of ps) for (const r of p.requires) for (const j of byName.get(r.toLowerCase()) ?? []) if (j !== i) out.add(j); return [...out]; });
  }
  /** Every config this one requires, directly or through others (not itself). */
  reach(i: number): Set<number> {
    const m = this.memo.get(i); if (m) return m;
    const seen = new Set<number>(); const stack = [...this.edges[i]!];
    while (stack.length) { const j = stack.pop()!; if (seen.has(j)) continue; seen.add(j); for (const k of this.edges[j]!) if (!seen.has(k)) stack.push(k); }
    seen.delete(i); this.memo.set(i, seen); return seen;
  }
  /** a is later than b: a requires b (somehow) and b does not require a. Inside a loop there is no order. */
  later(a: number, b: number): boolean { return a !== b && this.reach(a).has(b) && !this.reach(b).has(a); }
  rank(i: number): number { return this.reach(i).size; }
}
const sizeCache = new WeakMap<ConfigClass, number>();
const sizeOf = (c: ConfigClass): number => { const k = sizeCache.get(c); if (k !== undefined) return k; let n = 1 + c.props.size; for (const x of c.children.values()) n += sizeOf(x); sizeCache.set(c, n); return n; };
const same = (a: CfgValue, b: CfgValue): boolean => JSON.stringify(a) === JSON.stringify(b);
const defOf = (d: Def): Definition => ({ mod: d.mod, sourceFile: d.sourceFile });
const defSort = (a: Definition, b: Definition): number => cmp(a.mod, b.mod) || cmp(a.sourceFile, b.sourceFile);

/** Several definitions of one class, already in order, become one class (6e). A property one definition sets is used; += appends add; nested classes are merged the same way.
 *  Two definitions that set different values: the later one (by requiredAddons) wins, and if no one is later than all the others the property is a conflict: left out, and noted. */
function mergeDefs(defs: Def[], ord: Order, name: string): ConfigClass {
  if (defs.length === 1) return defs[0]!.cls;
  const out = newClass(name, null); const conf = new Map<string, Definition[]>();
  /** The definitions that nothing else in `from` overrides. */
  const top = (from: Def[]): Def[] => from.filter((d) => !from.some((o) => o !== d && ord.later(o.cfg, d.cfg)));
  // the parent: a definition that names none says nothing; a class naming itself says nothing either
  const named = defs.filter((d) => d.cls.parent && d.cls.parent.toLowerCase() !== name.toLowerCase());
  if (named.length) {
    const t = top(named);
    if (new Set(t.map((d) => d.cls.parent!.toLowerCase())).size > 1) conf.set(PARENT, t.map(defOf).sort(defSort));
    else out.parent = t[0]!.cls.parent;
  }
  for (const key of sortedKeys(defs.flatMap((d) => [...d.cls.props.keys()]))) {
    const sets = defs.filter((d) => { const p = d.cls.props.get(key); return p && !p.append; });
    const apps = defs.filter((d) => d.cls.props.get(key)?.append);
    const t = top(sets);
    if (new Set(t.map((d) => JSON.stringify(d.cls.props.get(key)!.value))).size > 1) { conf.set(key, t.map(defOf).sort(defSort)); continue; }
    // an append is lost when a later definition sets the property outright
    const added = apps.filter((a) => !sets.some((s) => ord.later(s.cfg, a.cfg))).flatMap((a) => { const v = a.cls.props.get(key)!.value; return Array.isArray(v) ? v : []; });
    const first = t[0]; const any = (first ?? apps[0]!).cls.props.get(key)!;
    if (first) out.props.set(key, added.length ? { name: any.name, value: [...(Array.isArray(any.value) ? any.value : [any.value]), ...added] } : { name: any.name, value: any.value });
    else if (added.length) out.props.set(key, { name: any.name, value: added, append: true });
  }
  for (const key of sortedKeys(defs.flatMap((d) => [...d.cls.children.keys()]))) {
    const sub: Def[] = [];
    for (const d of defs) { const c = d.cls.children.get(key); if (c && !c.external) sub.push({ ...d, cls: c }); }
    if (sub.length) out.children.set(key, mergeDefs(sub, ord, sub[0]!.cls.name));
    else out.children.set(key, defs.map((d) => d.cls.children.get(key)).find((c) => c)!);
  }
  if (conf.size) conflictsOf.set(out, conf);
  return out;
}

/** Looks a property up through the layers (most specific first). `+=` arrays add to what the layers below give. A property in conflict gives no value. */
function lookup(layers: ConfigClass[], name: string): { value: CfgValue; from: string } | { conflict: Definition[] } | undefined {
  const key = name.toLowerCase(); const added: CfgValue[][] = []; let from: string | undefined;
  for (const l of layers) {
    const c = conflictsOf.get(l)?.get(key); if (c) return { conflict: c };
    const p = l.props.get(key); if (!p) continue;
    from ??= l.name;
    if (p.append && Array.isArray(p.value)) { added.unshift(p.value); continue; }
    return { value: added.length ? [...(Array.isArray(p.value) ? p.value : [p.value]), ...added.flat()] : p.value, from };
  }
  return added.length ? { value: added.flat(), from: from! } : undefined;
}
/** The layers of a nested class. A nested class replaces the parent's one of the same name unless it extends it. */
function nested(layers: ConfigClass[], name: string): ConfigClass[] | undefined {
  const key = name.toLowerCase();
  for (let i = 0; i < layers.length; i++) {
    const k = layers[i]!.children.get(key);
    if (!k || k.external) continue;
    const out = [k]; let cur = k; let scope = layers.slice(i + 1); let guard = 0;
    while (cur.parent && guard++ < 64) {
      const pk = cur.parent.toLowerCase(); const j = scope.findIndex((l) => { const c = l.children.get(pk); return !!c && !c.external; });
      if (j < 0) break;
      cur = scope[j]!.children.get(pk)!; out.push(cur); scope = scope.slice(j + 1);
    }
    return out;
  }
  return undefined;
}
const path = (layers: ConfigClass[], ...names: string[]): ConfigClass[] | undefined => {
  let v: ConfigClass[] | undefined = layers; for (const n of names) { v = v && nested(v, n); } return v;
};
const num = (v: CfgValue | undefined): number | undefined => (typeof v === 'number' ? v : undefined);
const strs = (v: CfgValue | undefined): string[] | undefined => {
  if (typeof v === 'string') return [v];
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string');
  return undefined;
};
const nums = (v: CfgValue | undefined): number[] | undefined => (Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : undefined);
const names = (layers: ConfigClass[]): string[] => { const s = new Set<string>(); for (const l of layers) for (const k of l.props.keys()) s.add(k); return [...s]; };

export function buildFacts(configs: ModConfig[]): FactsResult {
  // 1. group every non-empty definition of an item class by section and name (ignoring case); empty declarations (class X;) say nothing
  const ord = new Order(configs); let classesRead = 0;
  const groups = new Map<string, Map<string, Def[]>>();
  configs.forEach((c, cfg) => {
    classesRead += c.classes ?? countClasses(c.root);
    for (const sec of c.root.children.values()) {
      if (sec.external || !sectionSet.has(sec.name.toLowerCase())) continue;
      const sk = sec.name.toLowerCase(); let m = groups.get(sk); if (!m) groups.set(sk, (m = new Map()));
      for (const k of sec.children.values()) {
        if (k.external) continue;
        const key = k.name.toLowerCase(); const d: Def = { cls: k, cfg, mod: c.mod, sourceFile: c.sourceFile, section: sec.name };
        const l = m.get(key); if (l) l.push(d); else m.set(key, [d]);
      }
    }
  });
  // 2. one effective class per group, built from the definitions in a fixed order (earlier configs first, then mod and file) so the result never depends on read order
  const index = new Map<string, Map<string, Node>>(); const all: Node[] = []; const capped: CappedClass[] = []; let mergedClasses = 0;
  for (const [sk, m] of groups) {
    const bySection = new Map<string, Node>(); index.set(sk, bySection);
    for (const [key, list] of m) {
      let defs = list.length === 1 ? list : [...list].sort((a, b) => ord.rank(a.cfg) - ord.rank(b.cfg) || defSort(a, b));
      if (defs.length > 1) {
        const total = defs.length; let use = Math.min(total, MAX_DEFINITIONS_PER_CLASS); let reason: CappedClass['reason'] = 'definitions';
        let cost = 0; for (let i = 0; i < use; i++) { cost += sizeOf(defs[i]!.cls); if (cost > MAX_MERGE_COST && i > 0) { use = i; reason = 'cost'; break; } }
        if (use < total) { defs = defs.slice(0, use); capped.push({ section: defs[0]!.section, classname: defs[0]!.cls.name, definitions: total, used: use, reason }); }
      }
      const cls = mergeDefs(defs, ord, defs[0]!.cls.name);
      const node: Node = { cls, name: defs[0]!.cls.name, section: defs[0]!.section, defs: defs.map(defOf) };
      const pc = conflictsOf.get(cls)?.get(PARENT); if (pc) node.parentConflict = pc;
      if (defs.length > 1) mergedClasses++;
      bySection.set(key, node); all.push(node);
    }
  }
  all.sort((a, b) => defSort(a.defs[0]!, b.defs[0]!) || cmp(a.section.toLowerCase(), b.section.toLowerCase()) || cmp(a.name.toLowerCase(), b.name.toLowerCase()));
  capped.sort((a, b) => cmp(a.section.toLowerCase(), b.section.toLowerCase()) || cmp(a.classname.toLowerCase(), b.classname.toLowerCase()));
  const items: ItemFact[] = [];
  for (const node of all) {
    const bySection = index.get(node.section.toLowerCase())!;
    const layers: Node[] = [node]; const chain = [node.name]; const seen = new Set<Node>([node]);
    let status: ChainStatus = 'resolved'; let unresolvedBase: string | undefined; let ambiguousMods: string[] | undefined;
    for (let cur = node; ;) {
      // the definitions of this class name different parents and nothing puts them in order: the chain stops here, never guessed
      if (cur.parentConflict) { status = 'ambiguous'; ambiguousMods = [...new Set(cur.parentConflict.map((d) => d.mod))].sort(cmp); break; }
      const pname = cur.cls.parent; if (!pname) break;
      const next = bySection.get(pname.toLowerCase());
      if (!next) { status = 'unresolved'; unresolvedBase = pname; chain.push(pname); break; }
      if (seen.has(next)) { status = 'cycle'; chain.push(next.name); break; }
      seen.add(next); layers.push(next); chain.push(next.name); cur = next;
    }
    const L = layers.map((l) => l.cls); const own = new Set(node.defs.map((d) => d.mod));
    const from: Record<string, string> = {}; const bad = new Set<string>(); const conf = new Map<string, Definition[]>();
    /** A property read through the layers; one that is in conflict is noted against the fact and gives nothing. */
    const look = (name: string, prop: string, ls = L): { value: CfgValue; from: string } | undefined => {
      const r = lookup(ls, prop); if (r && 'conflict' in r) { if (!conf.has(name)) conf.set(name, r.conflict); return undefined; } return r;
    };
    const fact: ItemFact = {
      mod: node.defs[0]!.mod, sourceFile: node.defs[0]!.sourceFile, section: node.section, classname: node.name,
      parent: node.parentConflict ? null : node.cls.parent, parentChain: chain, chainStatus: status,
      baseMods: [...new Set(layers.slice(1).flatMap((l) => l.defs.map((d) => d.mod)).filter((m) => !own.has(m)))].sort(cmp),
      definedIn: node.defs, conflicts: [],
      damage: {}, protection: {}, capacity: {}, inheritedFrom: from, unreadable: [], entryHash: '',
    };
    if (unresolvedBase !== undefined) fact.unresolvedBase = unresolvedBase;
    if (ambiguousMods) fact.ambiguousMods = ambiguousMods;
    // Each reader below: nothing there -> undefined and not flagged; there but unusable -> flagged in `unreadable`, not in `inheritedFrom`.
    const numF = (name: string, prop: string, ls = L): number | undefined => {
      const r = look(name, prop, ls); if (!r) return undefined;
      if (typeof r.value === 'number') { from[name] = r.from; return r.value; }
      bad.add(name); return undefined;
    };
    const strsF = (name: string, prop: string): string[] | undefined => {
      const r = look(name, prop); if (!r) return undefined; const v = r.value;
      let out: string[] = []; let broken = false;
      if (typeof v === 'string') out = [v]; else if (Array.isArray(v)) { out = v.filter((x): x is string => typeof x === 'string'); broken = out.length !== v.length; } else broken = true;
      if (broken) bad.add(name);
      if (!out.length && broken) return undefined;
      from[name] = r.from; return out;
    };
    const numsF = (name: string, prop: string): number[] | undefined => {
      const r = look(name, prop); if (!r) return undefined; const v = r.value;
      if (!Array.isArray(v)) { bad.add(name); return undefined; }
      // position means something here (itemSize is width then height): one unreadable element drops the whole array, never shifts the rest
      const out = v.filter((x): x is number => typeof x === 'number'); if (out.length !== v.length) { bad.add(name); return undefined; }
      from[name] = r.from; return out;
    };
    const scope = numF('scope', 'scope'); if (scope !== undefined) fact.scope = scope;
    const slot = strsF('slot', 'inventorySlot'); if (slot) fact.slot = slot;
    const ammo = strsF('ammo', 'ammo'); if (ammo) { const raw = look('ammo', 'ammo')!.value; fact.ammo = typeof raw === 'string' ? raw : ammo; }
    const mags = strsF('magazines', 'magazines'); if (mags) fact.magazines = mags;
    const cham = strsF('chamberableFrom', 'chamberableFrom'); if (cham) fact.chamberableFrom = cham;
    const att = strsF('attachments', 'attachments'); if (att) fact.attachments = att;
    const weight = numF('weight', 'weight'); if (weight !== undefined) fact.weight = weight;
    const size = numsF('itemSize', 'itemSize'); if (size) fact.itemSize = size;
    for (const k of ['count', 'itemsCargoSize', 'varQuantityMax']) {
      const r = look('capacity.' + k, k); if (!r) continue; const v = r.value;
      if (typeof v === 'number' || (Array.isArray(v) && v.every((x) => typeof x === 'number'))) { from['capacity.' + k] = r.from; fact.capacity[k] = v; } else bad.add('capacity.' + k);
    }
    for (const k of ['hit', 'indirectHit', 'indirectHitRange', 'explosive', 'typicalSpeed', 'initSpeed']) { const v = numF('damage.' + k, k); if (v !== undefined) fact.damage[k] = v; }
    const hp = path(L, 'DamageSystem', 'GlobalHealth', 'Health');
    if (hp) { const hpv = numF('DamageSystem.GlobalHealth.Health.hitpoints', 'hitpoints', hp); if (hpv !== undefined) fact.damage['DamageSystem.GlobalHealth.Health.hitpoints'] = hpv; delete from['DamageSystem.GlobalHealth.Health.hitpoints']; }
    const applied = nested(L, 'DamageApplied');
    if (applied) {
      const kids = new Set<string>(); for (const l of applied) for (const k of l.children.values()) if (!k.external) kids.add(k.name);
      for (const k of kids) { const key = `DamageApplied.${k}.damage`; const v = numF(key, 'damage', nested(applied, k) ?? []); if (v !== undefined) fact.damage[key] = v; delete from[key]; }
    }
    const prot = nested(L, 'Protection');
    if (prot) {
      const seenNames = new Map<string, string>(); for (const l of prot) for (const pr of l.props.values()) if (!seenNames.has(pr.name.toLowerCase())) seenNames.set(pr.name.toLowerCase(), pr.name);
      for (const l of prot) for (const k of conflictsOf.get(l)?.keys() ?? []) if (k !== PARENT && !seenNames.has(k)) seenNames.set(k, k);
      for (const [low, display] of seenNames) { const key = 'protection.' + display; const v = numF(key, low, prot); if (v !== undefined) fact.protection[display] = v; delete from[key]; }
    }
    fact.unreadable = [...bad];
    fact.conflicts = [...conf].map(([f, defs]) => ({ fact: f, mods: [...new Set(defs.map((d) => d.mod))].sort(cmp), definitions: defs })).sort((a, b) => cmp(a.fact, b.fact));
    fact.entryHash = sha256Hex(new TextEncoder().encode(JSON.stringify(canonicalClass(node.cls))));
    items.push(fact);
  }
  const counts = new Map<string, number>(); const chainCounts: Record<ChainStatus, number> = { resolved: 0, unresolved: 0, ambiguous: 0, cycle: 0 };
  for (const i of items) { chainCounts[i.chainStatus]++; if (i.unresolvedBase !== undefined) counts.set(i.unresolvedBase, (counts.get(i.unresolvedBase) ?? 0) + 1); }
  const unresolvedBases = [...counts].map(([base, n]) => ({ base, items: n })).sort((a, b) => a.base.localeCompare(b.base));
  return { items, classesRead, unresolvedBases, chainCounts, mergedClasses, itemsWithConflicts: items.filter((i) => i.conflicts.length).length, cappedClasses: capped };
}
