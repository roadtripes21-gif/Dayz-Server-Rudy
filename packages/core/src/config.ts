// Readers for a mod's config: plain config.cpp text and rapified config.bin (raP binary). Both give the same class tree:
// every class with its parent (extends) name, its own properties and its nested classes. Nothing is resolved here;
// walking parents across files and mods is the facts extractor's job. Read-only: these only parse bytes or text.
//
// Known limits (reported as warnings, never guessed): #include and #define lines are not expanded, so a value that
// uses a macro is kept as { raw: "text" }. Array -= entries in config.bin are ignored. A class defined twice in one
// body is merged (later values win).
export type CfgValue = string | number | CfgValue[] | { raw: string };
export interface ConfigProp { name: string; value: CfgValue; append?: boolean; }
export interface ConfigClass {
  name: string;
  parent: string | null;
  /** True for a forward declaration (`class X;`) that has no body here. */
  external: boolean;
  props: Map<string, ConfigProp>;
  children: Map<string, ConfigClass>;
}
export interface ParsedConfig { root: ConfigClass; warnings: string[]; }
export class ConfigError extends Error { constructor(message: string) { super(message); this.name = 'ConfigError'; } }

const MAX_DEPTH = 128, MAX_NODES = 2_000_000;
export const newClass = (name: string, parent: string | null = null, external = false): ConfigClass =>
  ({ name, parent, external, props: new Map(), children: new Map() });

/** Sets a property. A `+=` array added to a property of the same class adds to it, in order; a plain `=` replaces it. */
function setProp(into: ConfigClass, p: ConfigProp): void {
  const key = p.name.toLowerCase(); const old = into.props.get(key);
  if (p.append && old && Array.isArray(old.value) && Array.isArray(p.value)) { into.props.set(key, { ...old, value: [...old.value, ...p.value] }); return; }
  into.props.set(key, p);
}
/** For config.bin, where class bodies are shared: objects this body made itself (safe to change) and a budget for merge work. */
interface MergeCtx { owned: Set<ConfigClass>; spend: (n: number) => void; }
/** Adds class `k` to `into`. A same-name class is merged. With a MergeCtx an object that anything else might see is never changed:
 *  it is copied first (once per body), and the copy replaces it in `into`. Without a ctx (config.cpp, all objects are fresh) it merges in place. */
function addClass(into: ConfigClass, k: ConfigClass, ctx?: MergeCtx): void {
  const key = k.name.toLowerCase(); const old = into.children.get(key);
  if (!old) { into.children.set(key, k); return; }
  if (k.external) return;
  let m = old;
  if (ctx) {
    if (!ctx.owned.has(old)) { ctx.spend(old.props.size + old.children.size); m = { ...old, props: new Map(old.props), children: new Map(old.children) }; ctx.owned.add(m); into.children.set(key, m); }
    ctx.spend(k.props.size + k.children.size + 1);
  }
  m.external = false; if (k.parent !== null) m.parent = k.parent;
  for (const p of k.props.values()) setProp(m, p);
  for (const c of k.children.values()) addClass(m, c, ctx);
}

/** A stable, JSON-able picture of one class (its own entry only), used for hashing and for comparing the two readers. */
export function canonicalClass(c: ConfigClass): unknown {
  return { n: c.name, p: c.parent, x: c.external,
    props: [...c.props.values()].map((p) => (p.append ? [p.name, p.value, 'append'] : [p.name, p.value])),
    kids: [...c.children.values()].map(canonicalClass) };
}
/** How many classes (nested ones and forward declarations included) a parsed tree holds, not counting the root. */
export function countClasses(c: ConfigClass): number {
  let n = 0; for (const k of c.children.values()) n += 1 + countClasses(k); return n;
}

// ---------------------------------------------------------------- config.cpp
interface Tok { t: 'id' | 'num' | 'str' | 'sym'; v: string; line: number; start: number; end: number; }

function tokenize(src: string, warnings: string[]): Tok[] {
  const toks: Tok[] = []; let i = 0, line = 1; const n = src.length;
  let lineStart = true;
  const warned = new Set<string>();
  while (i < n) {
    const ch = src[i]!;
    if (ch === '\n') { line++; i++; lineStart = true; continue; }
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '﻿') { i++; continue; }
    if (ch === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (ch === '/' && src[i + 1] === '*') {
      const e = src.indexOf('*/', i + 2); const stop = e < 0 ? n : e + 2;
      for (let k = i; k < stop; k++) if (src[k] === '\n') line++;
      i = stop; continue;
    }
    if (ch === '\\') { // a backslash at the end of a line continues it (LF or CRLF): skip it and the line break
      let k = i + 1; if (src[k] === '\r') k++;
      if (src[k] === '\n') { line++; i = k + 1; continue; }
    }
    if (ch === '#' && lineStart) {
      const startLine = line; const from = i;
      while (i < n) {
        const c = src[i]!;
        if (c === '\\') { let k = i + 1; if (src[k] === '\r') k++; if (src[k] === '\n') { line++; i = k + 1; continue; } }
        if (c === '\n') break;
        i++;
      }
      const word = /^#\s*(\w+)/.exec(src.slice(from, i))?.[1] ?? '';
      const key = word.toLowerCase();
      if (!warned.has(key)) { warned.add(key); warnings.push(`line ${startLine}: #${word} is not processed (macros and includes are not expanded; later #${word} lines are not listed)`); }
      continue;
    }
    lineStart = false;
    if (ch === '"') {
      let j = i + 1, out = '';
      for (;;) {
        if (j >= n || src[j] === '\n') throw new ConfigError(`line ${line}: a text value is never closed`);
        if (src[j] === '"') { if (src[j + 1] === '"') { out += '"'; j += 2; continue; } break; }
        out += src[j]; j++;
      }
      toks.push({ t: 'str', v: out, line, start: i, end: j + 1 }); i = j + 1; continue;
    }
    const num = /^(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/.exec(src.slice(i, i + 40));
    if (num && !/[A-Za-z_]/.test(src[i + num[0].length] ?? '')) { toks.push({ t: 'num', v: num[0], line, start: i, end: i + num[0].length }); i += num[0].length; continue; }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1; while (j < n && /[A-Za-z0-9_$.\\]/.test(src[j]!)) j++;
      toks.push({ t: 'id', v: src.slice(i, j), line, start: i, end: j }); i = j; continue;
    }
    toks.push({ t: 'sym', v: ch, line, start: i, end: i + 1 }); i++;
  }
  return toks;
}

export function parseConfigCpp(text: string): ParsedConfig {
  const warnings: string[] = [];
  const toks = tokenize(text, warnings);
  let p = 0; let nodes = 0; let removed = 0;
  const peek = () => toks[p]; const lineOf = () => (toks[p] ?? toks[toks.length - 1])?.line ?? 1;
  const fail = (msg: string): never => { throw new ConfigError(`line ${lineOf()}: ${msg}`); };
  const isSym = (v: string) => peek()?.t === 'sym' && peek()!.v === v;
  const expectSym = (v: string) => { if (!isSym(v)) fail(peek() ? `expected '${v}' but found '${peek()!.v}'` : `the file ends where '${v}' was expected`); p++; };
  const ident = (what: string): string => { const t = peek(); if (!t || t.t !== 'id') return fail(`expected ${what}`); p++; return t.v; };

  /** Evaluates a token run made only of numbers, + - * / and brackets; undefined if it is anything else. */
  const arith = (ts: Tok[]): number | undefined => {
    if (!ts.length || ts.some((t) => !(t.t === 'num' || (t.t === 'sym' && '+-*/()'.includes(t.v))))) return undefined;
    let k = 0;
    const prim = (): number => {
      const t = ts[k++]; if (!t) throw 0;
      if (t.t === 'num') return Number(t.v);
      if (t.v === '-') return -prim(); if (t.v === '+') return prim();
      if (t.v === '(') { const v = sum(); if (ts[k++]?.v !== ')') throw 0; return v; }
      throw 0;
    };
    const prod = (): number => { let v = prim(); while (ts[k] && (ts[k]!.v === '*' || ts[k]!.v === '/')) { const op = ts[k++]!.v; const r = prim(); v = op === '*' ? v * r : v / r; } return v; };
    const sum = (): number => { let v = prod(); while (ts[k] && (ts[k]!.v === '+' || ts[k]!.v === '-')) { const op = ts[k++]!.v; const r = prod(); v = op === '+' ? v + r : v - r; } return v; };
    try { const v = sum(); return k === ts.length && Number.isFinite(v) ? v : undefined; } catch { return undefined; }
  };
  /** One scalar value: tokens up to (not including) a ';' or, inside an array, a ',' or '}'. */
  const scalar = (inArray: boolean): CfgValue => {
    const run: Tok[] = []; let depth = 0;
    for (;;) {
      const t = peek(); if (!t) return fail('the file ends inside a value');
      if (t.t === 'sym' && depth === 0 && (t.v === ';' || (inArray && (t.v === ',' || t.v === '}')))) break;
      if (t.t === 'sym' && t.v === '(') depth++; if (t.t === 'sym' && t.v === ')') depth--;
      if (t.t === 'sym' && (t.v === '{' || t.v === '}')) return fail(`unexpected '${t.v}' in a value`);
      run.push(t); p++;
    }
    if (!run.length) return fail('a value is missing');
    if (run.length === 1 && run[0]!.t === 'str') return run[0]!.v;
    const v = arith(run); if (v !== undefined) return v;
    return { raw: text.slice(run[0]!.start, run[run.length - 1]!.end) };
  };
  const array = (depth = 0): CfgValue[] => {
    if (depth >= MAX_DEPTH) fail('arrays are nested too deeply');
    expectSym('{'); const out: CfgValue[] = [];
    if (isSym('}')) { p++; return out; }
    for (;;) {
      out.push(isSym('{') ? array(depth + 1) : scalar(true));
      if (isSym(',')) { p++; if (isSym('}')) { p++; return out; } continue; }
      if (isSym('}')) { p++; return out; }
      return fail(peek() ? `expected ',' or '}' but found '${peek()!.v}'` : 'the file ends inside an array');
    }
  };
  const skipBraces = () => { let d = 0; do { const t = toks[p++]; if (!t) return fail('the file ends inside { }'); if (t.v === '{' && t.t === 'sym') d++; if (t.v === '}' && t.t === 'sym') d--; } while (d > 0); };

  const body = (into: ConfigClass, depth: number, top: boolean): void => {
    if (depth > MAX_DEPTH) fail('classes are nested too deeply');
    for (;;) {
      const t = peek();
      if (!t) { if (top) return; return fail(`the file ends inside class ${into.name}`); }
      if (t.t === 'sym' && t.v === '}') { if (top) return fail("unexpected '}'"); return; }
      if (t.t === 'sym' && t.v === ';') { p++; continue; }
      if (t.t !== 'id') return fail(`unexpected '${t.v}'`);
      const word = t.v.toLowerCase();
      if (word === 'class') {
        p++; const name = ident('a class name'); let parent: string | null = null;
        if (isSym(':')) { p++; parent = ident('the parent class name'); }
        if (++nodes > MAX_NODES) fail('too many classes');
        if (isSym('{')) {
          p++; const k = newClass(name, parent); body(k, depth + 1, false); expectSym('}'); if (isSym(';')) p++; addClass(into, k);
        } else { expectSym(';'); addClass(into, newClass(name, parent, true)); }
        continue;
      }
      if (word === 'delete') { p++; ident('a class name'); expectSym(';'); continue; }
      if (word === 'enum') { p++; if (peek()?.t === 'id') p++; skipBraces(); if (isSym(';')) p++; continue; }
      p++; const name = t.v;
      if (isSym('(')) { // a macro call such as M(Foo), M(Foo); or M(Foo) { ... }; is not expanded: skip it and say so
        const callLine = t.line; let d = 0;
        do { const x = toks[p++]; if (!x) return fail('the file ends inside a macro call'); if (x.t === 'sym' && x.v === '(') d++; if (x.t === 'sym' && x.v === ')') d--; } while (d > 0);
        if (isSym('{')) { skipBraces(); if (isSym(';')) p++; } else if (isSym(';')) p++;
        warnings.push(`line ${callLine}: macro call ${name}(...) was skipped (macros are not expanded)`); continue;
      }
      if (isSym('[')) {
        p++; expectSym(']'); let append = false; let remove = false;
        if (isSym('+')) { p++; append = true; } else if (isSym('-')) { p++; remove = true; }
        expectSym('=');
        const value = array(); expectSym(';');
        if (remove) { removed++; continue; }
        const prop: ConfigProp = { name, value }; if (append) prop.append = true;
        setProp(into, prop); continue;
      }
      expectSym('=');
      const value = scalar(false); expectSym(';');
      into.props.set(name.toLowerCase(), { name, value });
    }
  };
  const root = newClass('');
  body(root, 0, true);
  if (removed) warnings.push(`${removed} array entr${removed === 1 ? 'y' : 'ies'} that remove values (-=) were ignored`);
  return { root, warnings };
}

// ---------------------------------------------------------------- config.bin (raP)
class Reader {
  pos = 0;
  constructor(readonly b: Uint8Array, readonly dv = new DataView(b.buffer, b.byteOffset, b.byteLength)) {}
  need(n: number): void { if (this.pos + n > this.b.length) throw new ConfigError('The config.bin ends in the middle of an entry. It is damaged or cut short.'); }
  u8(): number { this.need(1); return this.b[this.pos++]!; }
  u32(): number { this.need(4); const v = this.dv.getUint32(this.pos, true); this.pos += 4; return v; }
  i32(): number { this.need(4); const v = this.dv.getInt32(this.pos, true); this.pos += 4; return v; }
  /** Subtype 6: an 8-byte signed little-endian whole number. A normal number if it is exactly representable, else its plain digits in the raw form. */
  i64(): CfgValue {
    this.need(8); const v = this.dv.getBigInt64(this.pos, true); this.pos += 8;
    return v >= -MAX_SAFE_BIG && v <= MAX_SAFE_BIG ? Number(v) : { raw: v.toString() };
  }
  f32(): number { this.need(4); const v = this.dv.getFloat32(this.pos, true); this.pos += 4; return v; }
  cint(): number {
    let v = 0, shift = 0;
    for (let i = 0; i < 5; i++) { const x = this.u8(); v += (x & 0x7f) * 2 ** shift; if (!(x & 0x80)) return v; shift += 7; }
    throw new ConfigError('The config.bin has an invalid number in it. It is damaged.');
  }
  asciiz(): string {
    const z = this.b.indexOf(0, this.pos);
    if (z < 0) throw new ConfigError('The config.bin ends in the middle of a name. It is damaged or cut short.');
    const s = new TextDecoder('latin1').decode(this.b.subarray(this.pos, z)); this.pos = z + 1; return s;
  }
}

const MAX_SAFE_BIG = BigInt(Number.MAX_SAFE_INTEGER);
const unknownType = (sub: number): ConfigError => new ConfigError(`The config.bin has a value of type ${sub}, which public descriptions of the config.bin format do not list. The file is damaged, or it comes from a game version Studio does not know.`);
const TOO_BIG = 'This config.bin is far larger or more tangled than a real config; it is damaged or not a config.';
const MAX_WORK = 50_000_000;
/** Cost of merging same-named classes (each property or child moved or copied counts 1). Real configs use a tiny fraction of this. */
const MAX_MERGE = 4_000_000;

/** The shortest decimal that reads back as the same float32 (so 0.3 stored as float32 reads as 0.3, not 0.30000001192092896). */
export function shortestFloat32(x: number): number {
  if (!Number.isFinite(x) || x === 0) return x;
  for (let d = 1; d <= 9; d++) { const c = Number(x.toPrecision(d)); if (Math.fround(c) === x) return c; }
  return x;
}

export function parseConfigBin(bytes: Uint8Array): ParsedConfig {
  const warnings: string[] = [];
  if (bytes.length < 16 || bytes[0] !== 0 || bytes[1] !== 0x72 || bytes[2] !== 0x61 || bytes[3] !== 0x50) {
    throw new ConfigError('This is not a rapified config.bin (the "raP" header is missing).');
  }
  const r = new Reader(bytes);
  r.pos = 4; r.u32(); const version = r.u32();
  if (version !== 8) throw new ConfigError(`This config.bin has version ${version}; only version 8 is supported.`);
  let logical = 0; let work = 0; let ignored = 0; let merged = 0;
  const spend = (n: number) => { merged += n; if (merged > MAX_MERGE) throw new ConfigError(TOO_BIG); };
  const arrayItem = (rd: Reader, depth: number): CfgValue => {
    const sub = rd.u8();
    if (sub === 0) return rd.asciiz();
    if (sub === 1) return shortestFloat32(rd.f32());
    if (sub === 2) return rd.i32();
    if (sub === 3) return arrayBody(rd, depth + 1);
    if (sub === 4) return { raw: rd.asciiz() };
    if (sub === 6) return rd.i64();
    throw unknownType(sub);
  };
  const arrayBody = (rd: Reader, depth: number): CfgValue[] => {
    if (depth > MAX_DEPTH) throw new ConfigError('The config.bin has arrays nested too deeply.');
    const count = rd.cint(); if (count > rd.b.length - rd.pos) throw new ConfigError('The config.bin has an array longer than the file. It is damaged.');
    const out: CfgValue[] = []; for (let i = 0; i < count; i++) { if (++work > MAX_WORK) throw new ConfigError(TOO_BIG); out.push(arrayItem(rd, depth)); }
    return out;
  };
  /** Each body is parsed once, however many entries point at it; `size` is how many classes it holds if read as a tree. */
  const bodies = new Map<number, { cls: ConfigClass; size: number }>();
  const classBody = (name: string, offset: number, depth: number, path: Set<number>): { cls: ConfigClass; size: number } => {
    if (depth > MAX_DEPTH) throw new ConfigError('The config.bin has classes nested too deeply.');
    if (offset < 16 || offset >= bytes.length) throw new ConfigError('The config.bin points to a class outside the file. It is damaged.');
    if (path.has(offset)) throw new ConfigError('The config.bin has a class that contains itself. It is damaged.');
    const seen = bodies.get(offset);
    if (seen) { logical += seen.size; if (logical > MAX_NODES) throw new ConfigError(TOO_BIG); return { cls: { ...seen.cls, name }, size: seen.size }; }
    path.add(offset);
    const rd = new Reader(bytes); rd.pos = offset;
    const parent = rd.asciiz(); const cls = newClass(name, parent === '' ? null : parent); const ctx: MergeCtx = { owned: new Set(), spend };
    const count = rd.cint(); if (count > bytes.length - rd.pos) throw new ConfigError('The config.bin has a class with more entries than the file has bytes. It is damaged.');
    let size = 1;
    for (let i = 0; i < count; i++) {
      if (++work > MAX_WORK) throw new ConfigError(TOO_BIG);
      const type = rd.u8();
      if (type === 0) {
        const n = rd.asciiz(); const off = rd.u32();
        const k = classBody(n, off, depth + 1, path); size += k.size; addClass(cls, k.cls, ctx);
      }
      else if (type === 1) {
        const sub = rd.u8(); const n = rd.asciiz(); let v: CfgValue;
        if (sub === 0) v = rd.asciiz(); else if (sub === 1) v = shortestFloat32(rd.f32()); else if (sub === 2) v = rd.i32(); else if (sub === 4) v = { raw: rd.asciiz() }; else if (sub === 6) v = rd.i64();
        else if (sub === 3) throw new ConfigError('The config.bin has an array where a single value belongs. It is damaged.');
        else throw unknownType(sub);
        cls.props.set(n.toLowerCase(), { name: n, value: v });
      }
      else if (type === 2) { const n = rd.asciiz(); cls.props.set(n.toLowerCase(), { name: n, value: arrayBody(rd, depth) }); }
      else if (type === 3) { const n = rd.asciiz(); addClass(cls, newClass(n, null, true), ctx); size++; }
      else if (type === 4) { rd.asciiz(); }
      else if (type === 5) {
        const flags = rd.u32(); const n = rd.asciiz(); const v = arrayBody(rd, depth);
        if (flags === 1) setProp(cls, { name: n, value: v, append: true }); else ignored++;
      }
      else throw new ConfigError(`The config.bin has an unknown entry type (${type}). It is damaged or newer than Studio understands.`);
    }
    path.delete(offset);
    logical += 1; if (logical > MAX_NODES) throw new ConfigError(TOO_BIG);
    const done = { cls, size }; bodies.set(offset, done);
    return done;
  };
  const root = classBody('', 16, 0, new Set()).cls;
  if (ignored) warnings.push(`${ignored} array entr${ignored === 1 ? 'y' : 'ies'} that remove values (-=) were ignored`);
  return { root, warnings };
}
