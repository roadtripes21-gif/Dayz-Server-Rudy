// SYNTHETIC fixtures for the mod config reader (step 6c). Everything here is made by the tests themselves:
// a tiny PBO writer and a tiny rapified (raP) config.bin writer. No real mod data is used or committed.
const enc = new TextEncoder();
const u32 = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0, true); return b; };
const f32 = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, n, true); return b; };
const i32 = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, n, true); return b; };
/** An 8-byte signed little-endian whole number (raP value subtype 6). */
export const i64 = (n: bigint): Uint8Array => { const b = new Uint8Array(8); new DataView(b.buffer).setBigInt64(0, n, true); return b; };
const asciiz = (s: string) => enc.encode(s + '\0');
export const cat = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

export interface FixtureEntry { name: string; data: Uint8Array | string; method?: 'raw' | 'Cprs' | 'Enco'; /** The declared original size of an entry (defaults to the data length; set it for a compressed entry). */ originalSize?: number; }
export interface PboOptions { prefix?: string; props?: [string, string][]; versHeader?: boolean; checksum?: boolean; }
const METHOD = { raw: 0, Cprs: 0x43707273, Enco: 0x456e636f } as const;

/** Builds a PBO: optional "Vers" header entry with a prefix property, the entry table, a zero terminator, the data, an optional checksum. */
export function buildPbo(entries: FixtureEntry[], opts: PboOptions = {}): Uint8Array {
  const withVers = opts.versHeader ?? true;
  const parts: Uint8Array[] = [];
  if (withVers) {
    parts.push(asciiz(''), u32(0x56657273), u32(0), u32(0), u32(0), u32(0));
    if (opts.prefix !== undefined) parts.push(asciiz('prefix'), asciiz(opts.prefix));
    for (const [k, v] of opts.props ?? []) parts.push(asciiz(k), asciiz(v));
    parts.push(asciiz(''));
  }
  const datas = entries.map((e) => (typeof e.data === 'string' ? enc.encode(e.data) : e.data));
  entries.forEach((e, i) => parts.push(asciiz(e.name), u32(METHOD[e.method ?? 'raw']), u32(e.originalSize ?? datas[i]!.length), u32(0), u32(0), u32(datas[i]!.length)));
  parts.push(asciiz(''), u32(0), u32(0), u32(0), u32(0), u32(0));
  for (const d of datas) parts.push(d);
  if (opts.checksum) parts.push(new Uint8Array([0]), new Uint8Array(20).fill(7));
  return cat(...parts);
}

// ---- rapified config.bin writer -------------------------------------------------------------------------
export type RapValue = string | number | { int: number } | { int64: bigint } | RapValue[];
export type RapEntry =
  | { t: 'class'; name: string; parent?: string; entries: RapEntry[] }
  | { t: 'extern'; name: string }
  | { t: 'delete'; name: string }
  | { t: 'prop'; name: string; value: string | number | { int: number } | { int64: bigint } }
  | { t: 'array'; name: string; values: RapValue[]; append?: boolean; remove?: boolean };

const cint = (n: number): Uint8Array => {
  const out: number[] = [];
  do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; out.push(b); } while (n);
  return new Uint8Array(out);
};
const arrayValue = (v: RapValue): Uint8Array => {
  if (Array.isArray(v)) return cat(new Uint8Array([3]), cint(v.length), ...v.map(arrayValue));
  if (typeof v === 'string') return cat(new Uint8Array([0]), asciiz(v));
  if (typeof v === 'number') return cat(new Uint8Array([1]), f32(v));
  if ('int64' in v) return cat(new Uint8Array([6]), i64(v.int64));
  return cat(new Uint8Array([2]), i32(v.int));
};
function body(parent: string, entries: RapEntry[], base: number): Uint8Array {
  const kids = entries.filter((e): e is Extract<RapEntry, { t: 'class' }> => e.t === 'class');
  const head = (offsets: number[]): Uint8Array => {
    let k = 0; const parts: Uint8Array[] = [asciiz(parent), cint(entries.length)];
    for (const e of entries) {
      if (e.t === 'class') parts.push(new Uint8Array([0]), asciiz(e.name), u32(offsets[k++]!));
      else if (e.t === 'extern') parts.push(new Uint8Array([3]), asciiz(e.name));
      else if (e.t === 'delete') parts.push(new Uint8Array([4]), asciiz(e.name));
      else if (e.t === 'prop') {
        const v = e.value;
        if (typeof v === 'string') parts.push(new Uint8Array([1, 0]), asciiz(e.name), asciiz(v));
        else if (typeof v === 'number') parts.push(new Uint8Array([1, 1]), asciiz(e.name), f32(v));
        else if ('int64' in v) parts.push(new Uint8Array([1, 6]), asciiz(e.name), i64(v.int64));
        else parts.push(new Uint8Array([1, 2]), asciiz(e.name), i32(v.int));
      } else {
        const inner = cat(asciiz(e.name), cint(e.values.length), ...e.values.map(arrayValue));
        parts.push(e.remove ? cat(new Uint8Array([5]), u32(2), inner) : e.append ? cat(new Uint8Array([5]), u32(1), inner) : cat(new Uint8Array([2]), inner));
      }
    }
    return cat(...parts);
  };
  const headLen = head(kids.map(() => 0)).length;
  let cursor = base + headLen; const offsets: number[] = []; const childBytes: Uint8Array[] = [];
  for (const kid of kids) { offsets.push(cursor); const b = body(kid.parent ?? '', kid.entries, cursor); childBytes.push(b); cursor += b.length; }
  return cat(head(offsets), ...childBytes);
}
/** A rapified config.bin for the given top-level entries. */
export function rapify(entries: RapEntry[]): Uint8Array {
  const rootBody = body('', entries, 16);
  return cat(new Uint8Array([0, 0x72, 0x61, 0x50]), u32(0), u32(8), u32(16 + rootBody.length), rootBody, u32(0));
}

/** Items every test shares: a tiny "mod" with a base weapon, a child weapon, a magazine, an ammo and a vest. */
export const SAMPLE_CPP = `
// a SYNTHETIC config
class CfgPatches { class TestMod_Data { units[] = {}; weapons[] = {"TestRifle"}; requiredAddons[] = {"DZ_Data"}; }; };
class CfgWeapons {
  class Rifle_Base;
  class TestBase: Rifle_Base {
    scope = 0; weight = 3000; itemSize[] = {9,3}; inventorySlot[] = {"Shoulder","Melee"};
    magazines[] = {"TestMag_10"}; chamberableFrom[] = {"TestAmmo_A"};
    attachments[] = {"TestOptic","TestSuppressor"};
    class DamageSystem { class GlobalHealth { class Health { hitpoints = 100; healthLevels[] = {{1.0,{}},{0.5,{}}}; }; }; };
  };
  class TestRifle: TestBase { scope = 2; weight = 3200; displayName = "Test ""Rifle"""; attachments[] += {"TestBipod"}; };
};
class CfgMagazines {
  class Magazine_Base;
  class TestMag_10: Magazine_Base { scope = 2; ammo = "TestAmmo_A"; count = 10; weight = 150; itemSize[] = {1,2}; };
};
class CfgAmmo { class Bullet_Base; class TestAmmo_A: Bullet_Base { hit = 12.5; indirectHit = 0; typicalSpeed = 800; class DamageApplied { type = "Projectile"; class Health { damage = 12.5; }; class Shock { damage = 25; }; }; }; };
class CfgVehicles {
  class Clothing_Base;
  class TestVest: Clothing_Base { scope = 2; weight = 900; itemSize[] = {3,3}; inventorySlot[] = {"Vest"}; itemsCargoSize[] = {5,5};
    class Protection { melee = 0.5; bullet = 0.25; };
    class DamageSystem { class GlobalHealth { class Health { hitpoints = 200; }; }; };
  };
};
`;
export const SAMPLE_TREE: RapEntry[] = [
  { t: 'class', name: 'CfgPatches', entries: [{ t: 'class', name: 'TestMod_Data', entries: [
    { t: 'array', name: 'units', values: [] }, { t: 'array', name: 'weapons', values: ['TestRifle'] }, { t: 'array', name: 'requiredAddons', values: ['DZ_Data'] }] }] },
  { t: 'class', name: 'CfgWeapons', entries: [
    { t: 'extern', name: 'Rifle_Base' },
    { t: 'class', name: 'TestBase', parent: 'Rifle_Base', entries: [
      { t: 'prop', name: 'scope', value: { int: 0 } }, { t: 'prop', name: 'weight', value: { int: 3000 } },
      { t: 'array', name: 'itemSize', values: [{ int: 9 }, { int: 3 }] }, { t: 'array', name: 'inventorySlot', values: ['Shoulder', 'Melee'] },
      { t: 'array', name: 'magazines', values: ['TestMag_10'] }, { t: 'array', name: 'chamberableFrom', values: ['TestAmmo_A'] },
      { t: 'array', name: 'attachments', values: ['TestOptic', 'TestSuppressor'] },
      { t: 'class', name: 'DamageSystem', entries: [{ t: 'class', name: 'GlobalHealth', entries: [{ t: 'class', name: 'Health', entries: [
        { t: 'prop', name: 'hitpoints', value: { int: 100 } }, { t: 'array', name: 'healthLevels', values: [[1, []], [0.5, []]] }] }] }] }] },
    { t: 'class', name: 'TestRifle', parent: 'TestBase', entries: [
      { t: 'prop', name: 'scope', value: { int: 2 } }, { t: 'prop', name: 'weight', value: { int: 3200 } }, { t: 'prop', name: 'displayName', value: 'Test "Rifle"' },
      { t: 'array', name: 'attachments', values: ['TestBipod'], append: true }] }] },
];

// ---- raw raP builders for shared-body and doubling-chain files (SYNTHETIC) ------------------------------------
/** Root has one class "A" with N entries that all point at one body "B" holding M string properties (the review's slow case). */
export function sharedBodyBin(M: number, N: number): Uint8Array {
  const props: Uint8Array[] = []; for (let i = 0; i < M; i++) props.push(new Uint8Array([1, 0, 0x61, 0, 0]));
  const Bbody = cat(new Uint8Array([0]), cint(M), ...props);
  const rootLen = 1 + 1 + (1 + 2 + 4);
  const aOff = 16 + rootLen; const aLen = 1 + cint(N).length + N * (1 + 2 + 4);
  const bOff = aOff + aLen;
  const A = cat(new Uint8Array([0]), cint(N), ...Array.from({ length: N }, () => cat(new Uint8Array([0, 0x62, 0]), u32(bOff))));
  const root = cat(new Uint8Array([0]), cint(1), new Uint8Array([0, 0x41, 0]), u32(aOff));
  return cat(new Uint8Array([0, 0x72, 0x61, 0x50]), u32(0), u32(8), u32(0), root, A, Bbody);
}
/** A chain of `levels` bodies; each has two class entries that both point at the next body. Tiny file, 2^levels classes if read as a tree. */
export function doublingChainBin(levels: number): Uint8Array {
  const bodyLen = 1 + 1 + 2 * (1 + 2 + 4); const root = cat(new Uint8Array([0]), cint(1), new Uint8Array([0, 0x41, 0]), u32(16 + 1 + 1 + 7));
  const bodies: Uint8Array[] = [];
  for (let k = 0; k < levels; k++) {
    const next = 16 + root.length + (k + 1) * bodyLen;
    bodies.push(k === levels - 1 ? cat(new Uint8Array([0]), cint(0), new Uint8Array(14)) : cat(new Uint8Array([0]), cint(2), new Uint8Array([0, 0x62, 0]), u32(next), new Uint8Array([0, 0x63, 0]), u32(next)));
  }
  return cat(new Uint8Array([0, 0x72, 0x61, 0x50]), u32(0), u32(8), u32(0), root, ...bodies);
}

// ---- step 6c-fix2 builders (SYNTHETIC), adapted from the review's scripts ---------------------------------------
const zs = (s: string): Uint8Array => cat(enc.encode(s), new Uint8Array([0]));
const i32le = (v: number): Uint8Array => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, v, true); return b; };
const intProp = (n: string, v: number): Uint8Array => cat(new Uint8Array([1, 2]), zs(n), i32le(v));
const RAP = (...parts: Uint8Array[]): Uint8Array => cat(new Uint8Array([0, 0x72, 0x61, 0x50]), u32(0), u32(8), u32(0), ...parts);
/** F-035 case (a): root entries in `order`, each "AX" = class A pointing at body X (prop v), "AY" = class A at body Y (prop w), "BX" = class B at X. */
export function sharedLeakBin(order: string[]): Uint8Array {
  const X = cat(zs(''), cint(1), intProp('v', 1)), Y = cat(zs(''), cint(1), intProp('w', 2));
  const rootLen = 1 + 1 + order.length * (1 + 2 + 4); const offX = 16 + rootLen, offY = offX + X.length;
  const ents = order.map((o) => cat(new Uint8Array([0]), zs(o[0]!), u32(o[1] === 'X' ? offX : offY)));
  return RAP(cat(zs(''), cint(order.length), ...ents), X, Y);
}
/** F-035 case (b): bodies X and Y each hold a child class C (C has v in X, w in Y); root entries in `order` as above. */
export function sharedChildBin(order: string[]): Uint8Array {
  const clsBody = (child: string, off: number) => cat(zs(''), cint(1), new Uint8Array([0]), zs(child), u32(off));
  const propBody = (n: string, v: number) => cat(zs(''), cint(1), intProp(n, v));
  const rootLen = 1 + 1 + order.length * (1 + 2 + 4);
  const Xlen = clsBody('C', 0).length, Cvlen = propBody('v', 1).length, Ylen = Xlen;
  const offX = 16 + rootLen, offCv = offX + Xlen, offY = offCv + Cvlen, offCw = offY + Ylen;
  const ents = order.map((o) => cat(new Uint8Array([0]), zs(o[0]!), u32(o[1] === 'X' ? offX : offY)));
  return RAP(cat(zs(''), cint(order.length), ...ents), clsBody('C', offCv), propBody('v', 1), clsBody('C', offCw), propBody('w', 2));
}
/** F-036: class A has N entries named "b" that all point at one body with N different properties (about 19 bytes per entry). */
export function mergeBombBin(N: number): Uint8Array {
  const props = Array.from({ length: N }, (_, i) => cat(new Uint8Array([1, 2]), zs('p' + i), u32(i)));
  const Bb = cat(zs(''), cint(N), ...props);
  const rootLen = 1 + 1 + (1 + 2 + 4); const aOff = 16 + rootLen; const Alen = 1 + cint(N).length + N * (1 + 2 + 4); const bOff = aOff + Alen;
  const A = cat(zs(''), cint(N), ...Array.from({ length: N }, () => cat(new Uint8Array([0]), zs('b'), u32(bOff))));
  return RAP(cat(zs(''), cint(1), new Uint8Array([0, 0x41, 0]), u32(aOff)), A, Bb);
}

// ---- step 6d: a test-only LZSS compressor (the format of "Cprs" PBO entries) -----------------------------------
/** The unsigned sum of the bytes, as the 4-byte little-endian trailer that follows a compressed stream. */
export const lzssChecksum = (data: Uint8Array): Uint8Array => { let s = 0; for (const b of data) s = (s + b) >>> 0; return u32(s); };
/** Flag byte first (bits read lowest first); bit set = one literal byte, bit clear = two bytes (offset low 8 bits, then offset high 4 bits and length - 3 in the low 4). Greedy matching, window 4,095. Trailer = checksum. */
export function lzssCompress(data: Uint8Array, opts: { checksum?: boolean } = {}): Uint8Array {
  const out: number[] = []; let i = 0;
  while (i < data.length) {
    const flagAt = out.length; out.push(0); let flags = 0;
    for (let bit = 0; bit < 8 && i < data.length; bit++) {
      let bestLen = 0, bestOff = 0;
      for (let off = 1; off <= Math.min(i, 4095); off++) {
        let l = 0; while (l < 18 && i + l < data.length && data[i + l - off] === data[i + l]) l++;
        if (l > bestLen) { bestLen = l; bestOff = off; }
      }
      if (bestLen >= 3) { out.push(bestOff & 0xff, ((bestOff >> 8) << 4) | (bestLen - 3)); i += bestLen; }
      else { flags |= 1 << bit; out.push(data[i]!); i++; }
    }
    out[flagAt] = flags;
  }
  return opts.checksum === false ? new Uint8Array(out) : cat(new Uint8Array(out), lzssChecksum(data));
}
