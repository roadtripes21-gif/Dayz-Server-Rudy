// Read-only PBO reader (step 6c). A PBO is an Arma/DayZ addon archive: an entry table, then the entries' data.
//   [optional header entry: empty name, packing method "Vers", then key/value properties such as "prefix", ended by an empty key]
//   [entry: name\0, packing method, original size, reserved, timestamp, data size] ... [terminator: empty name, 20 zero bytes]
//   [data of each entry, in table order] [optional 0x00 + 20-byte SHA-1 checksum]
// This module only reads bytes through a ByteSource that has no write method, so it cannot modify a PBO.
// Compressed entries ("Cprs", Arma-style LZSS) are decompressed under strict limits (see lzssDecompress). Encrypted entries ("Enco") are not
// supported (reported as a plain error, never guessed). A PBO whose header is deliberately obfuscated by its author is reported as protected.

export interface ByteSource { readonly size: number; read(offset: number, length: number): Uint8Array; }
export type PboErrorCode = 'damaged' | 'unsupported' | 'protected';
/** The most bytes one entry may decompress to: the same cap as a config file (64 MB). */
export const MAX_ENTRY_BYTES = 64 * 1024 * 1024;
export const PROTECTED_MESSAGE = 'This PBO is deliberately protected (obfuscated) by its author. Studio does not read protected PBOs, so any items in it are missing from the facts.';
export class PboError extends Error {
  constructor(public readonly code: PboErrorCode, message: string) { super(message); this.name = 'PboError'; }
}
export interface PboEntry { name: string; method: number; originalSize: number; timestamp: number; size: number; offset: number; }
export interface Pbo {
  readonly prefix: string | undefined;
  readonly properties: ReadonlyMap<string, string>;
  readonly entries: readonly PboEntry[];
  /** The root-level config.bin (preferred) or config.cpp, if there is one. */
  findConfig(): PboEntry | undefined;
  /** Every config.bin or config.cpp at any depth (names matched ignoring case; in a folder that has both, config.bin wins), sorted by name,
   *  at most `max` of them. `total` is how many there are. */
  findConfigs(max: number): { entries: PboEntry[]; total: number };
  /** A copy of an entry's bytes (a compressed entry is decompressed, to at most `maxBytes`). Throws PboError for an encrypted entry or a damaged one. */
  read(entry: PboEntry, maxBytes?: number): Uint8Array;
}

const VERS = 0x56657273, CPRS = 0x43707273, ENCO = 0x456e636f;
const MAX_NAME = 1024, MAX_TABLE = 64 * 1024 * 1024, MAX_ENTRIES = 1_000_000;

/** A source over bytes already in memory (reads return copies). */
export function bytesSource(bytes: Uint8Array): ByteSource {
  return { size: bytes.length, read: (o, n) => bytes.slice(o, o + n) };
}

export function readPbo(src: ByteSource): Pbo {
  if (src.size === 0) throw new PboError('damaged', 'The file is empty (0 bytes), so it is not a PBO.');
  let pos = 0;
  const cut = (what: string): never => { throw new PboError('damaged', `The file ends inside ${what}. It is damaged or not a PBO.`); };
  const asciiz = (what: string, inHeader = false): string => {
    const chunks: Uint8Array[] = []; let len = 0;
    for (;;) {
      if (pos + len >= src.size) cut(what);
      const take = Math.min(256, src.size - (pos + len));
      const buf = src.read(pos + len, take);
      const z = buf.indexOf(0);
      if (z >= 0) { chunks.push(buf.subarray(0, z)); len += z; break; }
      chunks.push(buf); len += take;
      if (len > MAX_NAME) { if (inHeader) throw new PboError('protected', PROTECTED_MESSAGE); throw new PboError('damaged', `A name in the entry table never ends (${what}). The file is damaged or not a PBO.`); }
    }
    if (len > MAX_NAME) { if (inHeader) throw new PboError('protected', PROTECTED_MESSAGE); throw new PboError('damaged', `A name in the entry table is far too long (${what}). The file is damaged or not a PBO.`); }
    const bytes = new Uint8Array(len); let o = 0; for (const c of chunks) { bytes.set(c, o); o += c.length; }
    pos += len + 1;
    return new TextDecoder('latin1').decode(bytes);
  };
  const fixed = (what: string) => {
    if (pos + 20 > src.size) cut(what);
    const dv = new DataView(src.read(pos, 20).buffer); pos += 20;
    return { method: dv.getUint32(0, true), originalSize: dv.getUint32(4, true), timestamp: dv.getUint32(12, true), size: dv.getUint32(16, true) };
  };

  const properties = new Map<string, string>();
  const table: Omit<PboEntry, 'offset'>[] = [];
  for (;;) {
    if (pos > MAX_TABLE || table.length > MAX_ENTRIES) throw new PboError('damaged', 'The entry table is far too large. The file is damaged or not a PBO.');
    const name = asciiz('the entry table');
    const f = fixed('the entry table');
    if (name === '') {
      if (f.method === VERS && table.length === 0 && properties.size === 0) {
        for (;;) {
          const key = asciiz('the header properties', true);
          if (key === '') break;
          const value = asciiz('the header properties', true);
          if (value.trim().toLowerCase() === 'obfuscated') throw new PboError('protected', PROTECTED_MESSAGE);
          properties.set(key, value);
        }
        continue;
      }
      break; // the terminator
    }
    table.push({ name, method: f.method, originalSize: f.originalSize, timestamp: f.timestamp, size: f.size });
  }
  const entries: PboEntry[] = []; let offset = pos;
  for (const t of table) {
    if (offset + t.size > src.size) throw new PboError('damaged', `The file ends before the data of '${t.name}' does. It looks cut short or damaged.`);
    entries.push({ ...t, offset }); offset += t.size;
  }
  const prefix = [...properties].find(([k]) => k.toLowerCase() === 'prefix')?.[1];
  return {
    prefix, properties, entries,
    findConfig() {
      const root = (n: string) => entries.find((e) => e.name.toLowerCase() === n);
      return root('config.bin') ?? root('config.cpp');
    },
    findConfigs(max) {
      const best = new Map<string, PboEntry>();
      for (const e of entries) {
        const parts = e.name.split(/[\\/]/); const file = parts.pop()!.toLowerCase();
        if (file !== 'config.bin' && file !== 'config.cpp') continue;
        const dir = parts.join('/').toLowerCase(); const cur = best.get(dir);
        if (!cur || (file === 'config.bin' && !cur.name.toLowerCase().endsWith('config.bin'))) best.set(dir, e);
      }
      const all = [...best.values()].sort((a, b) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : 0));
      return { entries: all.slice(0, max), total: all.length };
    },
    read(entry, maxBytes = MAX_ENTRY_BYTES) {
      if (entry.method === CPRS) {
        if (entry.originalSize > maxBytes) throw new PboError('damaged', `'${entry.name}' is stored compressed and says it is ${entry.originalSize.toLocaleString('en-US')} bytes when unpacked, which is larger than the ${maxBytes.toLocaleString('en-US')}-byte limit for one config (a real config is far smaller). It was not read.`);
        return lzssDecompress(src.read(entry.offset, entry.size), entry.originalSize, `'${entry.name}'`, maxBytes);
      }
      if (entry.method === ENCO) throw new PboError('unsupported', `'${entry.name}' is encrypted in this PBO, which Studio cannot read.`);
      if (entry.method !== 0) throw new PboError('unsupported', `'${entry.name}' uses an unknown packing method (${entry.method}), which Studio cannot read.`);
      return src.read(entry.offset, entry.size);
    },
  };
}

/** Arma-style LZSS, the packing of "Cprs" PBO entries. Layout (checked against two independent public implementations, see the 6d report):
 *  groups of up to 8 items led by a flag byte whose bits are read lowest first; a set bit is one literal byte; a clear bit is a two-byte back
 *  reference (low 8 bits of the distance, then a byte holding the distance's high 4 bits and, in its low 4 bits, the length minus 3), a window of
 *  4,095 bytes. A reference that reaches before the start of the output reads as spaces (0x20). The stream is followed by a 4-byte little-endian
 *  checksum, the plain (unsigned) sum of the output bytes; it is not part of the original size.
 *  Strict: the declared size is the exact output size, capped at `maxBytes`; input is never read past its end; output never goes past the declared
 *  size; truncated input, an output that does not reach the size, extra input, a distance of 0 and a wrong checksum are all plain errors. */
export function lzssDecompress(data: Uint8Array, originalSize: number, what: string, maxBytes = MAX_ENTRY_BYTES): Uint8Array {
  const bad = (why: string): never => { throw new PboError('damaged', `${what} is stored compressed and cannot be unpacked: ${why}`); };
  if (!Number.isSafeInteger(originalSize) || originalSize < 0) bad('its size is not a valid number. The file is damaged.');
  if (originalSize > maxBytes) bad(`it says it is ${originalSize.toLocaleString('en-US')} bytes when unpacked, which is larger than the ${maxBytes.toLocaleString('en-US')}-byte limit for one config (a real config is far smaller).`);
  // 8 items of at most 18 bytes each come from at least 9 input bytes (a flag byte and 8 two-byte references use 17): a claim beyond that is impossible
  if (originalSize > data.length * 9) bad(`it claims to unpack to ${originalSize.toLocaleString('en-US')} bytes from only ${data.length} bytes of data, which is impossible. The file is damaged.`);
  const out = new Uint8Array(originalSize); let pos = 0, ip = 0;
  while (pos < originalSize) {
    if (ip >= data.length) bad('the data ends too early (it is cut short or damaged).');
    const flags = data[ip++]!;
    for (let bit = 0; bit < 8 && pos < originalSize; bit++) {
      if (flags & (1 << bit)) {
        if (ip >= data.length) bad('the data ends too early (it is cut short or damaged).');
        out[pos++] = data[ip++]!;
      } else {
        if (ip + 1 >= data.length) bad('the data ends too early (it is cut short or damaged).');
        const b1 = data[ip]!, b2 = data[ip + 1]!; ip += 2;
        const dist = b1 | ((b2 & 0xf0) << 4); const len = (b2 & 0x0f) + 3;
        if (dist === 0) bad('it holds a back reference that points nowhere. The file is damaged.');
        for (let k = 0; k < len && pos < originalSize; k++, pos++) { const from = pos - dist; out[pos] = from >= 0 ? out[from]! : 0x20; }
      }
    }
  }
  if (data.length - ip < 4) bad('the data ends before its checksum (it is cut short or damaged).');
  if (data.length - ip > 4) bad('there is extra data after the packed data and its checksum. The file is damaged.');
  let sum = 0; for (let i = 0; i < out.length; i++) sum = (sum + out[i]!) >>> 0;
  const stored = new DataView(data.buffer, data.byteOffset + ip, 4).getUint32(0, true);
  if (stored !== sum) bad('it failed its checksum, so the data is damaged.');
  return out;
}
