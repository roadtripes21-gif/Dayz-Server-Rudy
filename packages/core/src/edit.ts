/** Byte-range edits. Nothing is ever re-serialised: only the approved ranges are replaced (GR-099). */
export interface ByteEdit {
  start: number;
  end: number;
  replacement: Uint8Array;
}

const sorted = (edits: ByteEdit[]) => [...edits].sort((a, b) => a.start - b.start || a.end - b.end);

function checkRanges(len: number, edits: ByteEdit[]): ByteEdit[] {
  const s = sorted(edits);
  let prevEnd = 0;
  for (const e of s) {
    if (!(Number.isInteger(e.start) && Number.isInteger(e.end)) || e.start < 0 || e.end < e.start || e.end > len) {
      throw new RangeError(`Edit out of range: ${e.start}-${e.end} (file is ${len} bytes)`);
    }
    if (e.start < prevEnd) throw new RangeError(`Edits overlap at byte ${e.start}`);
    prevEnd = e.end;
  }
  return s;
}

export function applyEdits(original: Uint8Array, edits: ByteEdit[]): Uint8Array {
  const s = checkRanges(original.length, edits);
  let size = original.length;
  for (const e of s) size += e.replacement.length - (e.end - e.start);
  const out = new Uint8Array(size);
  let from = 0;
  let to = 0;
  for (const e of s) {
    out.set(original.subarray(from, e.start), to);
    to += e.start - from;
    out.set(e.replacement, to);
    to += e.replacement.length;
    from = e.end;
  }
  out.set(original.subarray(from), to);
  return out;
}

/**
 * Independent check that `edited` differs from `original` only inside the approved ranges (GR-099).
 * Returns null when fine, otherwise a description of the first problem.
 */
export function verifyEdits(original: Uint8Array, edited: Uint8Array, edits: ByteEdit[]): string | null {
  let s: ByteEdit[];
  try { s = checkRanges(original.length, edits); } catch (e) { return (e as Error).message; }
  let expected = original.length;
  for (const e of s) expected += e.replacement.length - (e.end - e.start);
  if (edited.length !== expected) return `Length is ${edited.length}, expected ${expected}`;
  let from = 0;
  let to = 0;
  for (const e of s) {
    for (let i = 0; i < e.start - from; i++) if (original[from + i] !== edited[to + i]) return `Byte ${from + i} changed outside the approved ranges`;
    to += e.start - from;
    for (let i = 0; i < e.replacement.length; i++) if (e.replacement[i] !== edited[to + i]) return `Replacement at byte ${e.start} is wrong`;
    to += e.replacement.length;
    from = e.end;
  }
  for (let i = 0; i < original.length - from; i++) if (original[from + i] !== edited[to + i]) return `Byte ${from + i} changed outside the approved ranges`;
  // second, independent view: the changed region must lie inside the approved span
  if (s.length > 0) {
    let p = 0;
    while (p < original.length && p < edited.length && original[p] === edited[p]) p++;
    if (p < s[0]!.start) return `A change was found at byte ${p}, before the first approved edit`;
    // the suffix scan stops at the first approved edit, not at p: with a pure deletion whose text starts like the text after it (every traders.map
    // line starts "ExpansionTrader"), the common prefix runs on past the edit, and stopping the suffix at p gave a false alarm (block 4 review, R-11)
    const stop = Math.min(p, s[0]!.start);
    let q = 0;
    while (q < original.length - stop && q < edited.length - stop && original[original.length - 1 - q] === edited[edited.length - 1 - q]) q++;
    if (q < original.length - s[s.length - 1]!.end) return 'A change was found after the last approved edit';
  } else if (original.length !== edited.length || original.some((b, i) => b !== edited[i])) return 'Bytes differ although no edit was approved';
  return null;
}

export const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);
