// What a strict XML 1.0 reader refuses but Studio's own tokenizer lets pass, because editing around it is safe (block 6 review R-1, Codex X-4).
// Without this a badly written file would be called OK. Checked against an independent reader (Expat) on the real files and on made-up ones.
import { tokenizeXml, type Issue } from '@studio/core';

const NAME_START = ':A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\u{10000}-\\u{EFFFF}';
const NAME = new RegExp(`^[${NAME_START}][${NAME_START}\\-.0-9\\u00B7\\u0300-\\u036F\\u203F\\u2040]*$`, 'u');
const DECL = /^<\?xml[ \t\r\n]+version[ \t\r\n]*=[ \t\r\n]*(["'])1\.[0-9]+\1([ \t\r\n]+encoding[ \t\r\n]*=[ \t\r\n]*(["'])[A-Za-z][A-Za-z0-9._-]*\3)?([ \t\r\n]+standalone[ \t\r\n]*=[ \t\r\n]*(["'])(yes|no)\5)?[ \t\r\n]*\?>$/;
/** The two prefixes XML keeps for itself, each with the only address it may stand for. */
const XML_ADDRESS = 'http://www.w3.org/XML/1998/namespace';
const XMLNS_ADDRESS = 'http://www.w3.org/2000/xmlns/';
/** The characters XML allows, written out or as a number. */
const allowed = (c: number) => c === 9 || c === 10 || c === 13 || (c >= 0x20 && c <= 0xd7ff) || (c >= 0xe000 && c <= 0xfffd) || (c >= 0x10000 && c <= 0x10ffff);

/** The faults, in the order they stand in the file. Empty when the tokenizer already refused the file: its own issue says why. */
export function strictXmlFaults(buf: Uint8Array): Issue[] {
  const { tokens, issues } = tokenizeXml(buf);
  if (issues.some((i) => i.code !== 'mixed-eol')) return [];
  const out: Issue[] = [];
  const fault = (message: string, offset: number) => { out.push({ code: 'syntax', message, offset }); };
  const dec = new TextDecoder('utf-8', { ignoreBOM: true });
  const text = (s: number, e: number) => dec.decode(buf.subarray(s, e));

  // characters that may stand nowhere in the file, comments included; U+FFFE and U+FFFF are EF BF BE and EF BF BF
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i]!;
    if ((b < 0x20 && b !== 9 && b !== 10 && b !== 13) || (b === 0xef && buf[i + 1] === 0xbf && buf[i + 2]! >= 0xbe)) fault('There is a hidden control character here, which XML does not allow. Delete it.', i);
  }
  const references = (start: number, end: number) => {
    for (let i = start; i < end; i++) {
      if (buf[i] !== 0x26) continue;
      let e = i + 1; while (e < end && buf[e] !== 0x3b && buf[e] !== 0x26) e++;
      const m = e < end && buf[e] === 0x3b && e - i < 200 ? /^&(?:(amp|lt|gt|quot|apos)|#(\d+)|#x([0-9a-fA-F]+))$/.exec(text(i, e)) : null;
      if (!m) fault('An & on its own is not correct XML. It should be written as &amp;.', i);
      else if (!m[1] && !allowed(m[2] ? parseInt(m[2], 10) : parseInt(m[3]!, 16))) fault(`${text(i, e + 1)} stands for a character that XML does not allow.`, i);
    }
  };
  const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  /** The address a declaration gives, as an XML reader sees it: characters written as a number or a name count as themselves, and a line break or a tab as a space (Codex X-13 of 24 Dec). */
  const address = (s: number, e: number) => text(s, e).replace(/\r\n|[\t\r\n]/g, ' ').replace(/&(?:#(\d+)|#x([0-9a-fA-F]+)|(amp|lt|gt|quot|apos));/g, (whole, dec10?: string, hex?: string, named?: string) => {
    if (named) return NAMED[named]!;
    const c = dec10 ? parseInt(dec10, 10) : parseInt(hex!, 16);
    return allowed(c) ? String.fromCodePoint(c) : whole; // said below, as a character XML does not allow
  });
  const name = (n: string, offset: number) => { if (!NAME.test(n)) fault(`"${n}" is not a name XML allows for a tag or a setting.`, offset); };

  /** Prefixes (the part before a colon) each open tag declares, with the address each one stands for; xml is always known. */
  const scopes: Map<string, string>[] = [new Map([['xml', XML_ADDRESS]])];
  const prefix = (n: string, offset: number, tag = false) => {
    const parts = n.split(':');
    if (parts.length === 1) return;
    if (parts.length > 2 || !parts[0] || !parts[1] || !NAME.test(parts[1])) fault(`"${n}" has a colon in the wrong place.`, offset);
    else if (parts[0] === 'xmlns' && tag) fault(`"${n}" uses the prefix "xmlns", which XML keeps for itself.`, offset);
    else if (parts[0] !== 'xmlns' && !scopes.some((s) => s.has(parts[0]!))) fault(`"${n}" uses the prefix "${parts[0]}", which the file never explains.`, offset);
  };

  for (const t of tokens) {
    if (t.kind === 'text') {
      references(t.start, t.end);
      for (let i = t.start; i + 2 < t.end; i++) if (buf[i] === 0x5d && buf[i + 1] === 0x5d && buf[i + 2] === 0x3e) fault('"]]>" may not stand in ordinary text. The > should be written as &gt;.', i);
    } else if (t.kind === 'decl') {
      if (t.start !== (tokens[0]!.kind === 'bom' ? 3 : 0)) fault('Something comes before the <?xml line. It must be the very first thing in the file.', t.start);
      if (!DECL.test(text(t.start, t.end))) fault('The <?xml line is not written correctly. It should look like <?xml version="1.0" encoding="UTF-8"?>.', t.start);
    } else if (t.kind === 'comment') {
      if (text(t.start + 4, t.end - 3).replace(/-$/, '--').includes('--')) fault('A comment has two dashes (--) inside it, which is not correct XML.', t.start);
    } else if (t.kind === 'start') {
      const attrs = t.attrs ?? [];
      const declares = attrs.filter((a) => a.name.startsWith('xmlns:'));
      scopes.push(new Map(declares.map((a) => [a.name.slice(6), address(a.valueStart, a.valueEnd)])));
      for (const a of attrs.filter((x) => x.name === 'xmlns' || x.name.startsWith('xmlns:'))) {
        const own = a.name.slice(6); const to = address(a.valueStart, a.valueEnd);
        if (own === 'xmlns') fault(`"${a.name}" explains the prefix "xmlns", which XML keeps for itself.`, a.nameStart);
        else if ((own === 'xml') !== (to === XML_ADDRESS) || to === XMLNS_ADDRESS) fault(`"${a.name}" gives a prefix or an address that XML keeps for itself another meaning.`, a.nameStart);
      }
      for (const a of declares) if (a.valueStart === a.valueEnd) fault(`"${a.name}" is empty, so the prefix "${a.name.slice(6)}" stands for nothing. XML does not allow that.`, a.nameStart);
      name(t.name!, t.start); prefix(t.name!, t.start, true);
      const seen = new Set<string>(); const same = new Map<string, string>();
      for (const a of attrs) {
        name(a.name, a.nameStart); prefix(a.name, a.nameStart);
        if (seen.has(a.name)) fault(`"${a.name}" is given twice in the same tag, which is not correct XML.`, a.nameStart);
        seen.add(a.name); references(a.valueStart, a.valueEnd);
        // two prefixes that stand for the same address give the same setting twice (Codex X-18 of 23 Dec)
        const at = a.name.indexOf(':'); const to = at > 0 && !a.name.startsWith('xmlns:') ? [...scopes].reverse().find((s) => s.has(a.name.slice(0, at)))?.get(a.name.slice(0, at)) : undefined;
        if (to === undefined) continue;
        const full = `${to} ${a.name.slice(at + 1)}`;
        if (same.has(full) && same.get(full) !== a.name) fault(`"${same.get(full)}" and "${a.name}" are the same setting given twice in one tag, which is not correct XML.`, a.nameStart);
        same.set(full, a.name);
      }
      if (t.selfClosing) scopes.pop();
    } else if (t.kind === 'end') scopes.pop();
  }
  return out.sort((a, b) => a.offset! - b.offset!);
}
