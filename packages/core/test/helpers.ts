// Test helpers. All fixtures built from these are SYNTHETIC (GR-033), not copies of real server files.
export const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
export const withBom = (s: string): Uint8Array => {
  const body = enc(s);
  const out = new Uint8Array(body.length + 3);
  out.set([0xef, 0xbb, 0xbf], 0);
  out.set(body, 3);
  return out;
};
export const dec = (b: Uint8Array): string => new TextDecoder('utf-8').decode(b);
export const slice = (b: Uint8Array, s: number, e: number): Uint8Array => b.subarray(s, e);
export function concatSpans(buf: Uint8Array, spans: { start: number; end: number }[]): Uint8Array {
  const total = spans.reduce((n, s) => n + (s.end - s.start), 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const s of spans) { out.set(buf.subarray(s.start, s.end), o); o += s.end - s.start; }
  return out;
}
/** Spans must be contiguous, start at 0 and end at buf.length (no gaps, no overlaps). */
export function expectTiles(buf: Uint8Array, spans: { start: number; end: number }[]): string | null {
  let pos = 0;
  for (const s of spans) {
    if (s.start !== pos) return `gap/overlap at ${pos} (span starts ${s.start})`;
    if (s.end < s.start) return `negative span at ${s.start}`;
    pos = s.end;
  }
  if (pos !== buf.length) return `spans end at ${pos}, buffer is ${buf.length}`;
  const rebuilt = concatSpans(buf, spans);
  if (rebuilt.length !== buf.length) return 'rebuilt length differs';
  for (let i = 0; i < buf.length; i++) if (rebuilt[i] !== buf[i]) return `byte ${i} differs`;
  return null;
}
