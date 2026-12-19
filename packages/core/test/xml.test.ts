import { describe, it, expect } from 'vitest';
import { tokenizeXml } from '../src/index';
import { enc, withBom, expectTiles, dec } from './helpers';

const kinds = (buf: Uint8Array) => tokenizeXml(buf).tokens.map((t) => t.kind);

describe('tokenizeXml (synthetic fixtures)', () => {
  it('tiles the buffer exactly, byte for byte, for a types-like document', () => {
    const buf = withBom(
      '<?xml version="1.0" encoding="utf-8"?>\r\n<types>\r\n  <type name="A_B">\r\n    <nominal>15</nominal>\r\n' +
        '    <flags count_in_cargo="0" deloot="0" />\r\n    <category name="weapons" />\r\n  </type>\r\n</types>',
    );
    const r = tokenizeXml(buf);
    expect(r.ok).toBe(true);
    expect(r.issues).toEqual([]);
    expect(expectTiles(buf, r.tokens)).toBeNull();
  });
  it('tiles with LF, tabs, comments and no final newline', () => {
    const buf = enc('<types>\n\t<!-- keep me -->\n\t<type name="X"><nominal>1</nominal></type>\n</types>');
    const r = tokenizeXml(buf);
    expect(r.ok).toBe(true);
    expect(expectTiles(buf, r.tokens)).toBeNull();
  });
  it('treats <type ...> inside a comment as comment text, not an element', () => {
    const r = tokenizeXml(enc('<types><!-- <type name="ghost"><nominal>9</nominal></type> --><type name="real"/></types>'));
    expect(r.ok).toBe(true);
    const starts = r.tokens.filter((t) => t.kind === 'start').map((t) => t.name);
    expect(starts).toEqual(['types', 'type']);
    expect(r.tokens.filter((t) => t.kind === 'comment')).toHaveLength(1);
  });
  it('records tag names, self-closing and attribute value spans', () => {
    const buf = enc('<types><flags a="0" b="x>y" /></types>');
    const r = tokenizeXml(buf);
    expect(r.ok).toBe(true);
    const flags = r.tokens.find((t) => t.kind === 'start' && t.name === 'flags')!;
    expect(flags.selfClosing).toBe(true);
    expect(flags.attrs!.map((a) => a.name)).toEqual(['a', 'b']);
    const b = flags.attrs![1]!;
    expect(dec(buf.subarray(b.valueStart, b.valueEnd))).toBe('x>y');
  });
  it('emits start, text and end tokens in order', () => {
    expect(kinds(enc('<a>1</a>'))).toEqual(['start', 'text', 'end']);
  });
  it('keeps the XML declaration as its own token', () => {
    expect(kinds(enc('<?xml version="1.0"?><a/>'))).toEqual(['decl', 'start']);
  });
  it('flags unsupported constructs instead of tolerating them', () => {
    expect(tokenizeXml(enc('<a><![CDATA[x]]></a>')).issues.map((i) => i.code)).toContain('unsupported-xml-construct');
    expect(tokenizeXml(enc('<!DOCTYPE a [<!ENTITY e "x">]><a/>')).issues.map((i) => i.code)).toContain('unsupported-xml-construct');
  });
  it('flags malformed documents (mismatched, unclosed, stray)', () => {
    expect(tokenizeXml(enc('<a><b></a></b>')).ok).toBe(false);
    expect(tokenizeXml(enc('<a><b>')).ok).toBe(false);
    expect(tokenizeXml(enc('<a x=1/>')).ok).toBe(false);
    expect(tokenizeXml(enc('<a><!-- never closed </a>')).ok).toBe(false);
    expect(tokenizeXml(enc('text before <a/>')).ok).toBe(false);
  });
  it('flags an XML declaration naming a non UTF-8 encoding', () => {
    const r = tokenizeXml(enc('<?xml version="1.0" encoding="windows-1252"?><a/>'));
    expect(r.issues.map((i) => i.code)).toContain('unsupported-encoding');
    expect(r.ok).toBe(false);
  });
  it('accepts the declaration spellings seen in real files', () => {
    expect(tokenizeXml(enc('<?xml version="1.0" encoding="UTF-8" standalone="yes" ?><a/>')).ok).toBe(true);
    expect(tokenizeXml(enc('<?xml version="1.0" encoding="utf-8"?><a/>')).ok).toBe(true);
  });
  it('rejects mixed line endings and invalid UTF-8 through the profile', () => {
    expect(tokenizeXml(enc('<a>\r\n<b/>\n</a>')).ok).toBe(false);
    expect(tokenizeXml(new Uint8Array([0x3c, 0x61, 0x2f, 0x3e, 0xff])).ok).toBe(false);
  });
});
