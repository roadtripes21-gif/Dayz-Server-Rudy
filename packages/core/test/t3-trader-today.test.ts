// T3 (Traders main screen, "This trader today" in the side panel): the trader reader also reports, read only, the
// currency, the reputation range, the faction and the quest a trader file asks for. SYNTHETIC files in the real files'
// style (m_Version 13); the reader writes nothing and an odd or missing field is shown as unknown, never guessed.
import { describe, it, expect } from 'vitest';
import { parseTrader } from '../src';

const enc = (s: string) => new TextEncoder().encode(s);
const file = (extra: string) => enc(`{\n    "m_Version": 13,\n    "DisplayName": "#STR_DEMO",\n${extra}    "Categories": [],\n    "Items": {}\n}`);

describe('T3: what a trader file asks of players, read only', () => {
  it('reads the currency list, the reputation range, the faction and the quest', () => {
    const d = parseTrader(file('    "MinRequiredReputation": 0,\n    "MaxRequiredReputation": 2147483647,\n    "RequiredFaction": "",\n    "RequiredCompletedQuestID": -1,\n    "Currencies": [\n        "expansionbanknotehryvnia"\n    ],\n'));
    expect(d.ok).toBe(true);
    expect(d.today).toEqual({ currencies: ['expansionbanknotehryvnia'], minReputation: 0, maxReputation: 2147483647, faction: '', questId: -1 });
  });
  it('a missing field is null (unknown), and the file still reads', () => {
    const d = parseTrader(file(''));
    expect(d.ok).toBe(true);
    expect(d.today).toEqual({ currencies: null, minReputation: null, maxReputation: null, faction: null, questId: null });
  });
  it('a field of the wrong kind is null, never a guess; a currency list with a non-text entry is null as a whole', () => {
    const d = parseTrader(file('    "MinRequiredReputation": "low",\n    "RequiredFaction": 3,\n    "RequiredCompletedQuestID": 1.5,\n    "Currencies": ["a", 2],\n'));
    expect(d.ok).toBe(true);
    expect(d.today).toEqual({ currencies: null, minReputation: null, maxReputation: null, faction: null, questId: null });
  });
  it('a read-only file has no reading of these fields either', () => {
    const d = parseTrader(enc('{"m_Version": 14, "DisplayName": "Old", "Categories": [], "Items": {}, "Currencies": ["x"]}'));
    expect(d.ok).toBe(false);
    expect(d.today).toEqual({ currencies: null, minReputation: null, maxReputation: null, faction: null, questId: null });
  });
});
