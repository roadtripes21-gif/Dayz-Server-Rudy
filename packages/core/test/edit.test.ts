import { describe, it, expect } from 'vitest';
import { applyEdits, verifyEdits, type ByteEdit } from '../src/index';
import { enc, dec } from './helpers';

const e = (start: number, end: number, text: string): ByteEdit => ({ start, end, replacement: enc(text) });

describe('applyEdits / verifyEdits (synthetic)', () => {
  it('splices replacements and leaves every other byte untouched', () => {
    const orig = enc('<a>10</a><b>20</b>');
    const edits = [e(3, 5, '1000'), e(12, 14, '7')];
    const out = applyEdits(orig, edits);
    expect(dec(out)).toBe('<a>1000</a><b>7</b>');
    expect(verifyEdits(orig, out, edits)).toBeNull();
  });
  it('accepts edits in any order', () => {
    const orig = enc('aaXXbbYYcc');
    expect(dec(applyEdits(orig, [e(6, 8, 'y'), e(2, 4, 'x')]))).toBe('aaxbbycc');
  });
  it('rejects overlapping and out-of-range edits', () => {
    const orig = enc('abcdef');
    expect(() => applyEdits(orig, [e(1, 4, 'x'), e(3, 5, 'y')])).toThrow(/overlap/i);
    expect(() => applyEdits(orig, [e(2, 99, 'x')])).toThrow(/range/i);
    expect(() => applyEdits(orig, [e(4, 2, 'x')])).toThrow(/range/i);
  });
  it('verifyEdits catches a change outside the approved ranges', () => {
    const orig = enc('<a>10</a><b>20</b>');
    const edits = [e(3, 5, '11')];
    const tampered = enc('<a>11</a><b>21</b>');
    expect(verifyEdits(orig, tampered, edits)).not.toBeNull();
  });
  it('verifyEdits catches a missing edit and a length mismatch', () => {
    const orig = enc('<a>10</a>');
    expect(verifyEdits(orig, enc('<a>10</a>x'), [e(3, 5, '10')])).not.toBeNull();
  });
  it('a deletion whose text starts like the text after it passes; a change after it is still caught (block 4 review, R-11)', () => {
    // every traders.map line starts "ExpansionTrader": taking out a middle line leaves a common prefix that runs on past the edit
    const orig = enc('ExpansionTraderA.W|1|\nExpansionTraderB.W|2|\nExpansionTraderC.W|3|\n');
    const del = [e(22, 44, '')];
    const out = applyEdits(orig, del);
    expect(dec(out)).toBe('ExpansionTraderA.W|1|\nExpansionTraderC.W|3|\n');
    expect(verifyEdits(orig, out, del)).toBeNull();
    const tampered = enc('ExpansionTraderA.W|1|\nExpansionTraderC.W|4|\n');
    expect(verifyEdits(orig, tampered, del)).toMatch(/after the last approved edit|outside the approved ranges/);
    const before = enc('ExpansionTraderX.W|1|\nExpansionTraderC.W|3|\n');
    expect(verifyEdits(orig, before, del)).not.toBeNull();
  });
  it('an empty edit list returns identical bytes', () => {
    const orig = enc('anything \r\n at all');
    const out = applyEdits(orig, []);
    expect(Array.from(out)).toEqual(Array.from(orig));
    expect(verifyEdits(orig, out, [])).toBeNull();
  });
});
