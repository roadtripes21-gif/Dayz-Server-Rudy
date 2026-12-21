// T3: the pure helpers behind the blend v2 Traders screen. SYNTHETIC data (GR-033).
import { describe, it, expect } from 'vitest';
import { backAmount, modeShort, modOf, placeTraders, priceRange, sellBack, todayLines } from '../src/traders/model';
import { marketItem, traders, tradersMap, zones } from './traders-fixtures';

describe('the Mod column (owner question 3)', () => {
  it('is the folder under mods/, "Vanilla" for the mission db/types.xml, the file name for another mission file, null when no types file lists it', () => {
    expect(modOf('server-copy/mods/SNAFU Weapons/SNAFU_types.xml')).toBe('SNAFU Weapons');
    expect(modOf('server-copy/mods/DayZ-Expansion-Bundle/sub/expansion_types.xml')).toBe('DayZ-Expansion-Bundle');
    expect(modOf('server-copy/mpmissions/empty.deerisle/db/types.xml')).toBe('Vanilla');
    expect(modOf('server-copy/mpmissions/empty.deerisle/custom/FOG_Types.xml')).toBe('Mission file FOG_Types.xml');
    expect(modOf(null)).toBeNull();
  });
});

describe('price range, sell-back level and amount', () => {
  it('the range is from the lowest to the highest price on file; one price shows once; none is null', () => {
    expect(priceRange([marketItem('a', 1200, 1200), marketItem('b', 350, 9800)])).toBe('350 – 9,800');
    expect(priceRange([marketItem('a', 5, 5)])).toBe('5');
    expect(priceRange([marketItem('a', null, 5)])).toBeNull();
    expect(priceRange([])).toBeNull();
  });
  it('item first if not -1, then zone if not -1, then global (owner rule, 8 Dec 2026)', () => {
    expect(sellBack(80, 50, 65)).toEqual({ percent: 80, level: 'item' });
    expect(sellBack(-1, 50, 65)).toEqual({ percent: 50, level: 'zone' });
    expect(sellBack(-1, -1, 65)).toEqual({ percent: 65, level: 'global' });
    expect(sellBack(null, null, 65)).toEqual({ percent: 65, level: 'global' });
    expect(sellBack(-1, undefined, null)).toBeNull();
    expect(sellBack(0, 50, 65)).toEqual({ percent: 0, level: 'item' }); // 0 is a real value, not "unset"
  });
  it('the amount is shown exactly, never rounded to a whole number the game may not use', () => {
    expect(backAmount(1300, 65)).toBe('845');
    expect(backAmount(25, 65)).toBe('16.25');
    expect(backAmount(2147483647, 100)).toBe('2,147,483,647');
  });
});

describe('words', () => {
  it('Players may in short words', () => {
    expect([0, 1, 2, 3, null].map(modeShort)).toEqual(['Only buy', 'Buy and sell', 'Only sell', 'Attachment only', 'Listed normally']);
  });
  it('"This trader today" lines', () => {
    expect(todayLines({ currencies: ['a', 'b'], minReputation: 5, maxReputation: 100, faction: 'West', questId: 12 }))
      .toEqual(['Currency: a, b', 'Reputation needed: 5 (up to 100)', 'Faction: West', 'Quest: number 12 must be done first']);
    expect(todayLines({ currencies: [], minReputation: 0, maxReputation: 2147483647, faction: '', questId: -1 }))
      .toEqual(['Currency: none listed', 'Reputation needed: 0 (no upper limit)', 'Faction: none', 'Quest: none']);
  });
  it('X-9: a maximum the file does not state is not called "no upper limit", and a maximum without a minimum is shown', () => {
    const base = { currencies: null, faction: null, questId: null };
    expect(todayLines({ ...base, minReputation: 5, maxReputation: null })[1]).toBe('Reputation needed: 5 (upper limit not stated in the file)');
    expect(todayLines({ ...base, minReputation: null, maxReputation: 300 })[1]).toBe('Reputation needed: not stated in the file (up to 300)');
    expect(todayLines({ ...base, minReputation: null, maxReputation: null })[1]).toBe('Reputation needed: not stated in the file (upper limit not stated in the file)');
  });
});

describe('placing traders in zones', () => {
  it('by their traders.map positions, compared without regard to letter case; unplaced files and every position are kept', () => {
    const map = tradersMap();
    map.entries.push({ index: 2, name: 'ExpansionTraderDemo.ARMOURER', position: [120, 2, 300], locked: null }, { index: 3, name: 'Line 4', position: [0, 0, 0], locked: 'odd' });
    const p = placeTraders(traders(), [map], zones().slice(0, 1));
    expect(p.byZone.get(zones()[0]!.path)).toEqual(['server-copy/mods/Demo/traders/Armourer.json']);
    expect(p.unplaced).toEqual(['server-copy/mods/Demo/traders/Medic.json']);
    expect(p.positions.get('server-copy/mods/Demo/traders/Armourer.json')).toHaveLength(2);
    expect(p.positions.get('server-copy/mods/Demo/traders/Medic.json')).toHaveLength(1);
  });
});
