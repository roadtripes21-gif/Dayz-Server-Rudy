import { describe, it, expect } from 'vitest';
import { parseTradersMap, planTraderPosition, applyEdits, verifyEdits } from '../src/index';
import { enc, dec } from './helpers';

// SYNTHETIC lines modelled on the reference traders.map layout.
const text =
  'ExpansionTraderMirek.Weapons|5129.500000 59.479023 7988.390137|94.491951 0.000000 -0.000000|GorkaEJacket_Flat,HikingBoots_Black\r\n' +
  'ExpansionTraderMirek.Weapons|7489.82 87.682 4595.8|94.491951 0.000000 -0.000000|GorkaEJacket_Flat\r\n' +
  'broken line without pipes\r\n';

describe('traders.map (synthetic)', () => {
  it('parses name, position and orientation; locks malformed lines', () => {
    const d = parseTradersMap(enc(text));
    expect(d.ok).toBe(true);
    expect(d.entries).toHaveLength(3);
    expect(d.entries[0]).toMatchObject({ name: 'ExpansionTraderMirek.Weapons', position: [5129.5, 59.479023, 7988.390137] });
    expect(d.entries[1]!.position).toEqual([7489.82, 87.682, 4595.8]);
    expect(d.entries[2]!.locked).toBe('malformed-line');
  });
  it('changes only the three position numbers, keeping each coordinate decimal style and CRLF', () => {
    const buf = enc(text);
    const d = parseTradersMap(buf);
    const plan = planTraderPosition(d, 0, [5130.25, 60, 7990]);
    expect(plan.errors).toEqual([]);
    const out = applyEdits(buf, plan.edits);
    expect(verifyEdits(buf, out, plan.edits)).toBeNull();
    const lines = dec(out).split('\r\n');
    expect(lines[0]).toBe('ExpansionTraderMirek.Weapons|5130.250000 60.000000 7990.000000|94.491951 0.000000 -0.000000|GorkaEJacket_Flat,HikingBoots_Black');
    expect(lines[1]).toBe(text.split('\r\n')[1]);
    expect(dec(out).endsWith('\r\n')).toBe(true);
  });
  it('refuses locked lines, bad indexes and non-finite coordinates', () => {
    const d = parseTradersMap(enc(text));
    expect(planTraderPosition(d, 2, [1, 2, 3]).errors.length).toBeGreaterThan(0);
    expect(planTraderPosition(d, 9, [1, 2, 3]).errors.length).toBeGreaterThan(0);
    expect(planTraderPosition(d, 0, [NaN, 2, 3]).errors.length).toBeGreaterThan(0);
  });
});
