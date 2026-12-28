// Step 8b: the planner for what an existing trader sells (core only; nothing here touches the service or a real file in place).
// Every file here is SYNTHETIC (GR-033) unless it says it copies a real trader file into memory first. The real files are LF with no
// final newline, so the CRLF cases are made by converting a copy.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { planTraderOffers, marketIndexOf, offerLine, verifyOfferResult, verifyNothingElseChanged, parseTrader, applyEdits, verifyEdits, type TraderChange, type MarketIndex, type MarketFileInput, type OfferPlan } from '../src/index';
import { enc, dec } from './helpers';
import { params, attempt } from './property-helpers';

/** SYNTHETIC trader file in the real files' style: LF, four-space indent, no final newline. */
function file(o: { cats?: string[]; items?: [string, number][]; eol?: string; version?: string; indent?: string; emptyCats?: string; emptyItems?: string; tail?: string } = {}): string {
  const eol = o.eol ?? '\n';
  const ind = o.indent ?? '    ';
  const cats = o.cats ?? ['Fishing'];
  const items = o.items ?? [];
  const list = (open: string, close: string, rows: string[], empty: string) => (rows.length ? `${open}${eol}${rows.map((r) => ind + ind + r).join(`,${eol}`)}${eol}${ind}${close}` : empty);
  return [
    '{',
    `${ind}"m_Version": ${o.version ?? '13'},`,
    `${ind}"DisplayName": "#STR_DEMO",`,
    `${ind}"Currencies": [`,
    `${ind}${ind}"expansionbanknotehryvnia"`,
    `${ind}],`,
    `${ind}"Categories": ${list('[', ']', cats.map((c) => JSON.stringify(c)), o.emptyCats ?? '[]')},`,
    `${ind}"Items": ${list('{', '}', items.map(([k, m]) => `${JSON.stringify(k)}: ${m}`), o.emptyItems ?? '{}')}`,
    '}',
  ].join(eol) + (o.tail ?? '');
}
const lf2crlf = (s: string) => s.replace(/\n/g, '\r\n');

/**
 * SYNTHETIC market: Fishing (carp, mackerel), Bait (worm, Min and Max differ), Cars, Exchange (currency), Boats, Medical. Block 4 T7: worm moved from Fishing to
 * its own Bait file, so the many tests that add worm to a trader listing Fishing still add it (an item a listed category offers is now refused).
 */
const files: MarketFileInput[] = [
  { name: 'Fishing', path: 'm/Fishing.json', exchange: false, items: [{ className: 'carp', min: 100, max: 100 }, { className: 'mackerel', min: 50, max: 50 }] },
  { name: 'Bait', path: 'm/Bait.json', exchange: false, items: [{ className: 'worm', min: 5, max: 9 }] },
  { name: 'Cars', path: 'm/Cars.json', exchange: false, items: [{ className: 'offroad_02', min: 9000, max: 9000 }] },
  { name: 'Exchange', path: 'm/Exchange.json', exchange: true, items: [{ className: 'expansionbanknotehryvnia', min: 1, max: 1 }] },
  { name: 'Boats', path: 'm/Boats.json', exchange: false, items: [{ className: 'boat_01', min: 3000, max: 3000 }] },
  { name: 'Medical', path: 'm/Medical.json', exchange: false, items: [{ className: 'bandage', min: 10, max: 10 }, { className: 'Mixed_Case', min: 1, max: 1 }] },
];
const market: MarketIndex = marketIndexOf(files);

const plan = (text: string, changes: TraderChange[], m: MarketIndex = market): OfferPlan => planTraderOffers(enc(text), changes, m);
/** The text after a plan that must have worked. */
function run(text: string, changes: TraderChange[], m: MarketIndex = market): string {
  const p = plan(text, changes, m);
  expect(p.errors).toEqual([]);
  expect(p.ok).toBe(true);
  return dec(applyEdits(enc(text), p.edits));
}
const offer = (text: string) => { const d = parseTrader(enc(text)); return { cats: d.categories.map((c) => c.raw), items: d.items.map((i) => [i.name, i.mode]) }; };

describe('mode changes replace only the digit (or the :N)', () => {
  const t = file({ cats: ['Fishing', 'Cars:3', 'Boats'], items: [['carp', 1], ['worm', 0]] });
  it('an item: one edit, one byte', () => {
    const p = plan(t, [{ op: 'set-item-mode', name: 'worm', mode: 2 }]);
    expect(p.edits).toHaveLength(1);
    expect(p.edits[0]!.end - p.edits[0]!.start).toBe(1);
    expect(dec(p.edits[0]!.replacement)).toBe('2');
    expect(run(t, [{ op: 'set-item-mode', name: 'worm', mode: 2 }])).toBe(t.replace('"worm": 0', '"worm": 2'));
  });
  it('a category with a number: only the digit', () => {
    expect(run(t, [{ op: 'set-category-mode', name: 'Cars', mode: 1 }])).toBe(t.replace('"Cars:3"', '"Cars:1"'));
  });
  it('a category with no number gets ":N" inserted before the closing quote, and nothing else', () => {
    const p = plan(t, [{ op: 'set-category-mode', name: 'Fishing', mode: 3 }]);
    expect(p.edits).toHaveLength(1);
    expect(p.edits[0]!.end - p.edits[0]!.start).toBe(0);
    expect(dec(p.edits[0]!.replacement)).toBe(':3');
    expect(run(t, [{ op: 'set-category-mode', name: 'Fishing', mode: 3 }])).toBe(t.replace('"Fishing"', '"Fishing:3"'));
  });
  it('a category can be set back to no number, because the real files show that is a valid form', () => {
    expect(run(t, [{ op: 'set-category-mode', name: 'Cars', mode: null }])).toBe(t.replace('"Cars:3"', '"Cars"'));
  });
  it('mode 0 is a real choice (only buy), not "nothing"', () => {
    expect(run(t, [{ op: 'set-category-mode', name: 'Boats', mode: 0 }])).toBe(t.replace('"Boats"', '"Boats:0"'));
  });
  it('setting the value it already has changes nothing and says so', () => {
    const p = plan(t, [{ op: 'set-item-mode', name: 'carp', mode: 1 }]);
    expect(p.ok).toBe(true);
    expect(p.edits).toEqual([]);
    expect(p.warnings.join(' ')).toMatch(/already/);
  });
});

describe('removing an entry deletes its whole line and its comma', () => {
  const t = file({ cats: ['Fishing', 'Cars:3', 'Boats'], items: [['carp', 1], ['worm', 0], ['bandage', 2]] });
  it('first, middle and last category', () => {
    expect(run(t, [{ op: 'remove-category', name: 'Fishing' }])).toBe(file({ cats: ['Cars:3', 'Boats'], items: [['carp', 1], ['worm', 0], ['bandage', 2]] }));
    expect(run(t, [{ op: 'remove-category', name: 'Cars' }])).toBe(file({ cats: ['Fishing', 'Boats'], items: [['carp', 1], ['worm', 0], ['bandage', 2]] }));
    expect(run(t, [{ op: 'remove-category', name: 'Boats' }])).toBe(file({ cats: ['Fishing', 'Cars:3'], items: [['carp', 1], ['worm', 0], ['bandage', 2]] }));
  });
  it('first, middle and last item', () => {
    expect(run(t, [{ op: 'remove-item', name: 'carp' }])).toBe(file({ cats: ['Fishing', 'Cars:3', 'Boats'], items: [['worm', 0], ['bandage', 2]] }));
    expect(run(t, [{ op: 'remove-item', name: 'worm' }])).toBe(file({ cats: ['Fishing', 'Cars:3', 'Boats'], items: [['carp', 1], ['bandage', 2]] }));
    expect(run(t, [{ op: 'remove-item', name: 'bandage' }])).toBe(file({ cats: ['Fishing', 'Cars:3', 'Boats'], items: [['carp', 1], ['worm', 0]] }));
  });
  it('the only item leaves "{}", which is how the real files write an empty list', () => {
    const one = file({ items: [['carp', 1]] });
    expect(run(one, [{ op: 'remove-item', name: 'carp' }])).toBe(file({ items: [] }));
  });
  it('the only category leaves "[]" (and warns that the trader is then empty if no item is left)', () => {
    const p = plan(file({ cats: ['Fishing'] }), [{ op: 'remove-category', name: 'Fishing' }]);
    expect(dec(applyEdits(enc(file()), p.edits))).toBe(file({ cats: [] }));
    expect(p.warnings.join(' ')).toMatch(/empty trader|sells nothing/i);
  });
  it('a run of neighbours, including the last one, is one clean deletion', () => {
    expect(run(t, [{ op: 'remove-category', name: 'Cars' }, { op: 'remove-category', name: 'Boats' }])).toBe(file({ cats: ['Fishing'], items: [['carp', 1], ['worm', 0], ['bandage', 2]] }));
    expect(run(t, [{ op: 'remove-category', name: 'Fishing' }, { op: 'remove-category', name: 'Boats' }])).toBe(file({ cats: ['Cars:3'], items: [['carp', 1], ['worm', 0], ['bandage', 2]] }));
  });
});

describe('adding appends one whole line after the last entry, copying its indent and line ending', () => {
  it('to a list that has entries (the real files are not in alphabetical order, so the end is the only place that invents nothing)', () => {
    const t = file({ cats: ['Fishing', 'Cars:3'], items: [['carp', 1]] });
    expect(run(t, [{ op: 'add-item', name: 'bandage', mode: 2 }])).toBe(file({ cats: ['Fishing', 'Cars:3'], items: [['carp', 1], ['bandage', 2]] }));
    expect(run(t, [{ op: 'add-category', name: 'Boats' }])).toBe(file({ cats: ['Fishing', 'Cars:3', 'Boats'], items: [['carp', 1]] }));
    expect(run(t, [{ op: 'add-category', name: 'Medical', mode: 3 }])).toBe(file({ cats: ['Fishing', 'Cars:3', 'Medical:3'], items: [['carp', 1]] }));
  });
  it('to an empty Items "{}" as the real files have it, using the file\'s own indent', () => {
    const t = file({ cats: ['Boats'], items: [] });
    expect(run(t, [{ op: 'add-item', name: 'carp', mode: 1 }])).toBe(file({ cats: ['Boats'], items: [['carp', 1]] }));
  });
  it('to an empty Categories "[]" when a multi-line sibling agrees on the indent', () => {
    const t = file({ cats: [], items: [['carp', 1]] });
    expect(run(t, [{ op: 'add-category', name: 'Fishing' }])).toBe(file({ cats: ['Fishing'], items: [['carp', 1]] }));
  });
  it('two additions to one list become one insertion, in the order given', () => {
    const t = file({ items: [['carp', 1]] });
    const p = plan(t, [{ op: 'add-item', name: 'worm', mode: 0 }, { op: 'add-item', name: 'bandage', mode: 2 }]);
    expect(p.edits).toHaveLength(1);
    expect(dec(applyEdits(enc(t), p.edits))).toBe(file({ items: [['carp', 1], ['worm', 0], ['bandage', 2]] }));
  });
  it('two additions to an empty list', () => {
    const t = file({ items: [] });
    expect(run(t, [{ op: 'add-item', name: 'bandage', mode: 1 }, { op: 'add-item', name: 'worm', mode: 0 }])).toBe(file({ items: [['bandage', 1], ['worm', 0]] }));
  });
  it('the name is written in the Market file\'s own spelling', () => {
    const t = file({ items: [] });
    expect(offer(run(t, [{ op: 'add-item', name: 'MIXED_CASE', mode: 1 }])).items).toEqual([['Mixed_Case', 1]]);
  });
});

describe('changes to one file are worked out together', () => {
  const t = file({ cats: ['Fishing', 'Cars:3', 'Boats'], items: [['carp', 1], ['worm', 0]] });
  it('removing the last entry and adding one is one edit and the right bytes', () => {
    const changes: TraderChange[] = [{ op: 'remove-item', name: 'worm' }, { op: 'add-item', name: 'bandage', mode: 2 }];
    expect(plan(t, changes).edits).toHaveLength(1);
    expect(run(t, changes)).toBe(file({ cats: ['Fishing', 'Cars:3', 'Boats'], items: [['carp', 1], ['bandage', 2]] }));
  });
  it('removing everything and adding something', () => {
    expect(run(t, [{ op: 'remove-item', name: 'carp' }, { op: 'remove-item', name: 'worm' }, { op: 'add-item', name: 'bandage', mode: 2 }]))
      .toBe(file({ cats: ['Fishing', 'Cars:3', 'Boats'], items: [['bandage', 2]] }));
  });
  it('an add and a remove of the same new entry cancel out and write nothing', () => {
    const p = plan(t, [{ op: 'add-item', name: 'bandage', mode: 2 }, { op: 'remove-item', name: 'bandage' }]);
    expect(p.ok).toBe(true);
    expect(p.edits).toEqual([]);
  });
  it('a remove and an add of the same existing entry keeps it where it is with the new mode (nothing is moved)', () => {
    const changes: TraderChange[] = [{ op: 'remove-item', name: 'carp' }, { op: 'add-item', name: 'carp', mode: 2 }];
    expect(run(t, changes)).toBe(file({ cats: ['Fishing', 'Cars:3', 'Boats'], items: [['carp', 2], ['worm', 0]] }));
  });
  it('a mode change, a removal and an addition together', () => {
    const changes: TraderChange[] = [{ op: 'set-category-mode', name: 'Fishing', mode: 2 }, { op: 'remove-category', name: 'Cars' }, { op: 'add-category', name: 'Medical' }, { op: 'set-item-mode', name: 'carp', mode: 0 }, { op: 'add-item', name: 'offroad_02', mode: 1 }];
    // block 4 T7: offroad_02 can be added on its own because Cars is removed in the same changes
    expect(run(t, changes)).toBe(file({ cats: ['Fishing:2', 'Boats', 'Medical'], items: [['carp', 0], ['worm', 0], ['offroad_02', 1]] }));
  });
  it('a change to an entry that an earlier change removed is refused', () => {
    const p = plan(t, [{ op: 'remove-item', name: 'carp' }, { op: 'set-item-mode', name: 'carp', mode: 2 }]);
    expect(p.ok).toBe(false);
    expect(p.edits).toEqual([]);
  });
  it('the same entry changed twice: the last value wins and it is one edit', () => {
    const p = plan(t, [{ op: 'set-item-mode', name: 'carp', mode: 2 }, { op: 'set-item-mode', name: 'carp', mode: 3 }]);
    expect(p.edits).toHaveLength(1);
    expect(dec(applyEdits(enc(t), p.edits))).toBe(t.replace('"carp": 1', '"carp": 3'));
  });
});

describe('CRLF and LF files give the same result (the real files are LF; the CRLF cases are made by converting a copy)', () => {
  const cases: [string, string, TraderChange[]][] = [
    ['mode changes', file({ cats: ['Fishing', 'Cars:3'], items: [['carp', 1]] }), [{ op: 'set-item-mode', name: 'carp', mode: 0 }, { op: 'set-category-mode', name: 'Fishing', mode: 2 }]],
    ['removals', file({ cats: ['Fishing', 'Cars:3'], items: [['carp', 1], ['worm', 0]] }), [{ op: 'remove-category', name: 'Fishing' }, { op: 'remove-item', name: 'worm' }]],
    ['additions', file({ cats: ['Fishing'], items: [['carp', 1]] }), [{ op: 'add-category', name: 'Cars', mode: 3 }, { op: 'add-item', name: 'worm', mode: 0 }]],
    ['additions to empty lists', file({ cats: [], items: [] }), [{ op: 'add-category', name: 'Cars', mode: 3 }, { op: 'add-item', name: 'worm', mode: 0 }]],
    ['all removed', file({ cats: ['Fishing'], items: [['carp', 1]] }), [{ op: 'remove-category', name: 'Fishing' }, { op: 'remove-item', name: 'carp' }]],
  ];
  it.each(cases)('%s', (_n, lf, changes) => {
    // an empty list on its own cannot show the style, so the two sibling lists are given a shape that does
    const a = plan(lf, changes);
    const b = plan(lf2crlf(lf), changes);
    expect(a.errors).toEqual([]);
    expect(b.errors).toEqual([]);
    expect(a.edits.length).toBeGreaterThan(0);
    expect(dec(applyEdits(enc(lf2crlf(lf)), b.edits))).toBe(lf2crlf(dec(applyEdits(enc(lf), a.edits))));
  });
  it('a CRLF file keeps CRLF on every inserted line (no bare LF is ever written)', () => {
    const t = lf2crlf(file({ items: [['carp', 1]] }));
    const out = run(t, [{ op: 'add-item', name: 'worm', mode: 0 }]);
    expect(out.split('\n').length).toBe(out.split('\r\n').length);
  });
  it('a file with a final newline and one without both keep their ending', () => {
    for (const tail of ['', '\n', '\r\n']) {
      const t = file({ items: [['carp', 1]], tail, eol: tail === '\r\n' ? '\r\n' : '\n' });
      expect(run(t, [{ op: 'add-item', name: 'worm', mode: 0 }]).endsWith(tail === '' ? '}' : `}${tail}`)).toBe(true);
    }
  });
  it('tabs and a different indent are copied as they are', () => {
    const t = file({ items: [['carp', 1]], indent: '\t' });
    expect(run(t, [{ op: 'add-item', name: 'worm', mode: 0 }])).toBe(file({ items: [['carp', 1], ['worm', 0]], indent: '\t' }));
    const t2 = file({ items: [], indent: '  ' });
    expect(run(t2, [{ op: 'add-item', name: 'worm', mode: 0 }])).toBe(file({ items: [['worm', 0]], indent: '  ' }));
  });
  it('a UTF-8 byte order mark stays', () => {
    const bytes = Uint8Array.from([0xef, 0xbb, 0xbf, ...enc(file({ items: [['carp', 1]] }))]);
    const p = planTraderOffers(bytes, [{ op: 'add-item', name: 'worm', mode: 0 }], market);
    expect(p.errors).toEqual([]);
    const out = applyEdits(bytes, p.edits);
    expect([...out.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(out).slice(1)).toBe(file({ items: [['carp', 1], ['worm', 0]] }));
  });
});

describe('refusals, in plain words, and nothing is written', () => {
  const t = file({ cats: ['Fishing', 'Cars:3'], items: [['carp', 1]] });
  const refused = (changes: TraderChange[], re: RegExp, text = t) => {
    const p = plan(text, changes);
    expect(p.ok).toBe(false);
    expect(p.edits).toEqual([]);
    expect(p.errors.join(' ')).toMatch(re);
    return p;
  };
  it('an item that is not in the Market', () => refused([{ op: 'add-item', name: 'no_such_thing', mode: 1 }], /not in the Market/));
  it('a category that is not a Market category file', () => refused([{ op: 'add-category', name: 'Nope' }], /no Market category file named Nope/));
  it('a category name in the wrong letter case (the Market file name must match exactly)', () => refused([{ op: 'add-category', name: 'boats' }], /Boats/));
  it('an item or category already on the trader, exactly or in other letter case', () => {
    refused([{ op: 'add-item', name: 'carp', mode: 1 }], /already/);
    refused([{ op: 'add-item', name: 'CARP', mode: 1 }], /already/);
    refused([{ op: 'add-category', name: 'Fishing' }], /already/);
    refused([{ op: 'add-category', name: 'Cars', mode: 1 }], /already/);
  });
  it('a mode outside 0 to 3, or not a whole number', () => {
    for (const mode of [4, -1, 1.5, NaN, Infinity]) {
      refused([{ op: 'add-item', name: 'worm', mode }], /0, 1, 2 or 3/);
      refused([{ op: 'set-item-mode', name: 'carp', mode }], /0, 1, 2 or 3/);
      refused([{ op: 'set-category-mode', name: 'Fishing', mode }], /0, 1, 2 or 3/);
    }
    refused([{ op: 'add-category', name: 'Boats', mode: 7 }], /0, 1, 2 or 3/);
  });
  it('a name that is not on the trader', () => {
    refused([{ op: 'remove-item', name: 'worm' }], /not on this trader/);
    refused([{ op: 'set-item-mode', name: 'worm', mode: 1 }], /not on this trader/);
    refused([{ op: 'remove-category', name: 'Boats' }], /not on this trader/);
    refused([{ op: 'set-category-mode', name: 'Boats', mode: 1 }], /not on this trader/);
  });
  it('a locked (odd) entry: it cannot be changed or removed, and it still counts as present', () => {
    const odd = t.replace('"Cars:3"', '"Cars:9"').replace('"carp": 1', '"carp": 7');
    refused([{ op: 'set-category-mode', name: 'Cars:9', mode: 1 }], /not edited|cannot/i, odd);
    refused([{ op: 'remove-category', name: 'Cars:9' }], /not edited|cannot/i, odd);
    refused([{ op: 'set-item-mode', name: 'carp', mode: 1 }], /not edited|cannot/i, odd);
    refused([{ op: 'remove-item', name: 'carp' }], /not edited|cannot/i, odd);
    refused([{ op: 'add-item', name: 'carp', mode: 1 }], /already/, odd);
    refused([{ op: 'add-category', name: 'Cars' }], /already/, odd); // an odd "Cars:9" still counts as Cars
  });
  it('a file that is read-only, or has a version other than 13', () => {
    for (const v of ['12', '14', '13.0']) refused([{ op: 'add-item', name: 'worm', mode: 1 }], /m_Version|read-only/, file({ version: v }));
    refused([{ op: 'add-item', name: 'worm', mode: 1 }], /read-only|syntax|Unexpected|Expected/i, '{ not json');
  });
  it('a category name with an escape in it is not edited byte-exactly', () => {
    const esc = t.replace('"Cars:3"', '"Ca\\u0072s:3"');
    refused([{ op: 'set-category-mode', name: 'Cars', mode: 1 }], /escape/, esc);
  });
  it('every refusal lists all the problems, not just the first', () => {
    const p = plan(t, [{ op: 'add-item', name: 'no_such_thing', mode: 1 }, { op: 'add-item', name: 'worm', mode: 9 }]);
    expect(p.errors).toHaveLength(2);
    expect(p.issues.map((i) => i.change)).toEqual([0, 1]);
  });
});

describe('block 4 T7: an item added on its own that a category of the trader already offers is REFUSED (owner, 21 Dec 2026)', () => {
  const t = file({ cats: ['Fishing', 'Cars:3'], items: [['carp', 1]] });
  it('through a category the file lists', () => {
    const p = plan(t, [{ op: 'add-item', name: 'mackerel', mode: 1 }]);
    expect(p.ok).toBe(false);
    expect(p.edits).toEqual([]);
    expect(p.issues).toEqual([expect.objectContaining({ change: 0, level: 'error', message: expect.stringMatching(/already offers mackerel through its category Fishing, so it is not added again/) })]);
  });
  it('through a category added in the same changes, in either order', () => {
    const t2 = file({ cats: ['Cars:3'], items: [] });
    for (const ch of [[{ op: 'add-item', name: 'mackerel', mode: 1 }, { op: 'add-category', name: 'Fishing' }], [{ op: 'add-category', name: 'Fishing' }, { op: 'add-item', name: 'mackerel', mode: 1 }]]) {
      const p = plan(t2, ch as never);
      expect(p.ok).toBe(false);
      expect(p.errors.join(' ')).toMatch(/through its category Fishing/);
    }
  });
  it('not when that category is removed in the same changes', () => {
    const p = plan(t, [{ op: 'remove-category', name: 'Fishing' }, { op: 'add-item', name: 'mackerel', mode: 1 }]);
    expect(p.ok).toBe(true);
  });
  it('an item the file already lists on its own is left alone (no new refusal), and a category added over it only warns', () => {
    const t3 = file({ cats: [], items: [['mackerel', 1]] });
    const p = plan(t3, [{ op: 'add-category', name: 'Fishing' }]);
    expect(p.ok).toBe(true);
    expect(p.warnings.join(' ')).toMatch(/already lists mackerel on its own/);
  });
});

describe('what is said about an item the trader has through a category goes by the number of that category (F-601)', () => {
  it.each([['Fishing', 'buy or sell it there.'], ['Fishing:0', 'buy it there, but not sell it.'], ['Fishing:1', 'buy or sell it there.'], ['Fishing:2', 'sell it there, but not buy it.'], ['Fishing:3', 'get it there, but only as an attachment.']])('%s, and the item is added by itself', (cat, can) => {
    expect(plan(file({ cats: [cat], items: [] }), [{ op: 'add-item', name: 'mackerel', mode: 1 }]).errors).toEqual([`This trader already offers mackerel through its category Fishing, so it is not added again on its own. Players can already ${can}`]);
  });
  it('two categories that do not agree: nothing is said', () => {
    const two = marketIndexOf([...files, { name: 'Food', path: 'm/Food.json', exchange: false, items: [{ className: 'mackerel', min: 1, max: 1 }] }]); const said = (a: string, b: string) => plan(file({ cats: [a, b], items: [] }), [{ op: 'add-item', name: 'mackerel', mode: 1 }], two).errors.join(' ');
    expect(said('Fishing', 'Food:2')).toBe('This trader already offers mackerel through its categories Fishing, Food, so it is not added again on its own.'); expect(said('Fishing', 'Food:1')).toContain('Players can already buy or sell it there.');
  });
  it.each<[number | null, string]>([[null, 'it would also be sold through Fishing.'], [0, 'it would also be sold through Fishing.'], [2, 'it would also be listed through Fishing, where players can only sell it.'], [3, 'it would also be listed through Fishing, only as an attachment.']])('the category is added with %s', (mode, also) => {
    expect(plan(file({ cats: [], items: [['mackerel', 1]] }), [{ op: 'add-category', name: 'Fishing', mode }]).warnings).toEqual([`This trader already lists mackerel on its own; ${also}`]);
  });
});

describe('warnings never block', () => {
  const t = file({ cats: ['Fishing', 'Cars:3'], items: [['carp', 1]] });
  it('an item whose Min and Max price differ', () => {
    const p = plan(t, [{ op: 'add-item', name: 'worm', mode: 1 }]);
    expect(p.ok).toBe(true);
    expect(p.warnings.join(' ')).toMatch(/Min price 5 and Max price 9 differ/);
  });
  it('a currency item or category offered as goods', () => {
    const a = plan(t, [{ op: 'add-item', name: 'expansionbanknotehryvnia', mode: 1 }]);
    expect(a.ok).toBe(true);
    expect(a.warnings.join(' ')).toMatch(/currency/i);
    const b = plan(t, [{ op: 'add-category', name: 'Exchange' }]);
    expect(b.ok).toBe(true);
    expect(b.warnings.join(' ')).toMatch(/currency/i);
  });
  it('removing the last category and the last item leaves an empty trader', () => {
    const p = plan(file({ cats: ['Fishing'], items: [['carp', 1]] }), [{ op: 'remove-category', name: 'Fishing' }, { op: 'remove-item', name: 'carp' }]);
    expect(p.ok).toBe(true);
    expect(p.warnings.join(' ')).toMatch(/empty trader/);
  });
  it('a category that holds an item the trader already lists on its own', () => {
    const p = plan(file({ cats: ['Cars'], items: [['carp', 1]] }), [{ op: 'add-category', name: 'Fishing' }]);
    expect(p.ok).toBe(true);
    expect(p.warnings.join(' ')).toMatch(/carp/);
  });
  it('nothing warns about a clean addition', () => {
    expect(plan(t, [{ op: 'add-item', name: 'bandage', mode: 2 }]).warnings).toEqual([]);
  });
});

describe('shapes that cannot be edited byte-exactly are refused with a reason', () => {
  const add: TraderChange[] = [{ op: 'add-item', name: 'worm', mode: 0 }];
  const rm: TraderChange[] = [{ op: 'remove-item', name: 'carp' }];
  const cases: [string, string, RegExp][] = [
    ['entries on one line', file({ items: [['carp', 1]] }).replace(/"Items": \{[\s\S]*\n    \}/, '"Items": { "carp": 1 }'), /one entry per line|laid out/],
    ['a comma at the start of the next line', file({ items: [['carp', 1], ['mackerel', 1]] }).replace('1,\n', '1\n').replace('        "mackerel"', '       ,"mackerel"'), /one entry per line|laid out/],
    ['an empty list that is not exactly {}', file({ items: [], emptyItems: '{ }' }), /empty list|style/],
    ['mixed line endings', file({ items: [['carp', 1], ['mackerel', 1]] }).replace('1,\n        "mackerel"', '1,\r\n        "mackerel"'), /line-ending/],
    ['a file with no line breaks at all', '{"m_Version":13,"DisplayName":"x","Categories":[],"Items":{}}', /style|laid out|line/],
  ];
  it.each(cases)('%s', (_n, text, re) => {
    for (const changes of [add, rm]) {
      const p = plan(text, changes);
      if (changes === rm && !text.includes('"carp"')) continue;
      expect(p.ok).toBe(false);
      expect(p.edits).toEqual([]);
      expect(p.errors.join(' ')).toMatch(re);
    }
  });
  it('a mode change is still possible in a file whose layout forbids adding and removing', () => {
    const text = file({ items: [['carp', 1]] }).replace(/"Items": \{[\s\S]*\n    \}/, '"Items": { "carp": 1 }');
    const p = plan(text, [{ op: 'set-item-mode', name: 'carp', mode: 2 }]);
    expect(p.ok).toBe(true);
    expect(dec(applyEdits(enc(text), p.edits))).toBe(text.replace('"carp": 1', '"carp": 2'));
  });
  it('adding to an empty list when nothing can tell the file\'s style is refused (no indent to copy)', () => {
    const flat = '{\n"m_Version": 13,\n"DisplayName": "x",\n"Categories": [],\n"Items": {}\n}';
    const p = plan(flat, [{ op: 'add-item', name: 'carp', mode: 1 }]);
    expect(p.ok).toBe(false);
    expect(p.errors.join(' ')).toMatch(/style|indent/);
  });
  it('an empty-list indent that the sibling list does not agree with is refused rather than guessed', () => {
    const odd = file({ cats: ['Fishing'], items: [] }).replace('        "Fishing"', '      "Fishing"');
    const p = plan(odd, [{ op: 'add-item', name: 'carp', mode: 1 }]);
    expect(p.ok).toBe(false);
  });
});

describe('what the planner reports for each change', () => {
  it('plain lines, with the file name, for add, remove and change', () => {
    const t = file({ cats: ['Fishing', 'Cars:3'], items: [['carp', 0]] });
    const p = plan(t, [{ op: 'add-item', name: 'worm', mode: 1 }, { op: 'remove-category', name: 'Cars' }, { op: 'set-item-mode', name: 'carp', mode: 1 }, { op: 'add-category', name: 'Boats', mode: 3 }]);
    expect(p.planned.map((c) => offerLine('Fishing.json', c))).toEqual([
      'Fishing.json: add the item worm, buy and sell',
      'Fishing.json: remove the category Cars',
      'Fishing.json: change the item carp from only buy to buy and sell',
      'Fishing.json: add the category Boats, not shown (attachment only)',
    ]);
  });
  it('gives the result it checked: the same items and modes, minus removals, plus additions', () => {
    const t = file({ cats: ['Fishing', 'Cars:3'], items: [['carp', 0]] });
    const p = plan(t, [{ op: 'add-item', name: 'worm', mode: 1 }, { op: 'remove-category', name: 'Cars' }, { op: 'set-item-mode', name: 'carp', mode: 2 }]);
    expect(p.result).toEqual({ categories: ['Fishing'], items: [['carp', 2], ['worm', 1]] });
  });
});

describe('odd inputs never throw anything but a plain refusal', () => {
  const ch: TraderChange[] = [{ op: 'add-item', name: 'worm', mode: 0 }, { op: 'remove-category', name: 'Fishing' }, { op: 'set-item-mode', name: 'carp', mode: 2 }];
  const huge = file({ cats: ['Fishing'], items: Array.from({ length: 20000 }, (_, i) => [`item_${i}`, i % 4] as [string, number]) });
  const table: [string, Uint8Array][] = [
    ['empty', new Uint8Array()],
    ['not JSON', enc('hello')],
    ['truncated', enc(file().slice(0, 60))],
    ['JSON but not an object', enc('[1,2]')],
    ['missing Items', enc(file().replace(/"Items": \{\}/, '"Zzz": 1'))],
    ['Items is a list', enc(file().replace('"Items": {}', '"Items": []'))],
    ['duplicate keys', enc(file({ items: [['carp', 1], ['carp', 2]] }))],
    ['a trailing comma', enc(file({ items: [['carp', 1]] }).replace('1\n', '1,\n'))],
    ['a comment', enc(file().replace('{\n', '{\n// hi\n'))],
    ['UTF-16', Uint8Array.from([0xff, 0xfe, 0x7b, 0x00, 0x7d, 0x00])],
    ['invalid UTF-8', Uint8Array.from([0x7b, 0xc3, 0x28, 0x7d])],
    ['a category that is not text', enc(file().replace('"Fishing"', '5'))],
    ['an item that is not a number', enc(file({ items: [['carp', 1]] }).replace('"carp": 1', '"carp": "1"'))],
    ['deeply nested', enc('['.repeat(2000) + ']'.repeat(2000))],
    ['a huge file (20 000 items)', enc(huge)],
  ];
  it.each(table)('%s', (_n, bytes) => {
    const r = attempt(() => planTraderOffers(bytes, ch, market), []);
    expect(r.ok).toBe(true);
  });
  it('a huge file is still edited byte-exactly', () => {
    const out = run(huge, [{ op: 'add-item', name: 'worm', mode: 0 }, { op: 'remove-item', name: 'item_7' }]);
    expect(offer(out).items.length).toBe(20000);
    expect(out.includes('"item_7"')).toBe(false);
    expect(out.includes('"worm": 0')).toBe(true);
  });
  it('a change list that is not a list, or has junk in it, is refused plainly', () => {
    const junk = [null, 5, 'x', {}, { op: 'nope' }, { op: 'add-item' }, { op: 'add-item', name: 5, mode: 1 }, { op: 'add-item', name: 'worm', mode: '1' }] as unknown as TraderChange[];
    for (const j of junk) {
      const p = attempt(() => planTraderOffers(enc(file()), [j], market), []);
      expect(p.ok).toBe(true);
      if (p.ok) { expect(p.value.ok).toBe(false); expect(p.value.edits).toEqual([]); }
    }
    expect(attempt(() => planTraderOffers(enc(file()), null as unknown as TraderChange[], market), []).ok).toBe(true);
  });
  it('an empty change list writes nothing', () => {
    const p = plan(file(), []);
    expect(p.edits).toEqual([]);
  });
});

describe('the real trader files (copied into memory; nothing is written to server-copy/)', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const dir = `${root}server-copy/mods/DayZ-Expansion-Bundle/traders`;
  const mdir = `${root}server-copy/mods/DayZ-Expansion-Bundle/Market`;
  const have = existsSync(dir) && existsSync(mdir);
  it.skipIf(!have)('every allowed change on every real file keeps every other byte, and re-parses', () => {
    const idx = marketIndexOf(readdirSync(mdir).filter((f) => f.endsWith('.json')).sort().map((f) => {
      const text = readFileSync(`${mdir}/${f}`, 'utf8');
      const j = JSON.parse(text) as { IsExchange?: number; Items: { ClassName: string; MinPriceThreshold: number; MaxPriceThreshold: number }[] };
      return { name: f.replace(/\.json$/, ''), path: `Market/${f}`, exchange: j.IsExchange === 1, items: j.Items.map((i) => ({ className: i.ClassName, min: i.MinPriceThreshold, max: i.MaxPriceThreshold })) };
    }));
    const pick = (cat: string, n: number) => [...idx.items.values()].filter((i) => i.categoryName === cat)[n]!.className;
    const [a1, a2] = [pick('Medical', 0), pick('Medical', 1)];
    let checked = 0;
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
      for (const eol of ['\n', '\r\n']) {
        const text = readFileSync(`${dir}/${f}`, 'utf8');
        const t = eol === '\n' ? text : lf2crlf(text);
        const d = parseTrader(enc(t));
        expect(d.ok, f).toBe(true);
        const tries: TraderChange[][] = [
          ...d.items.map((i): TraderChange[] => [{ op: 'set-item-mode', name: i.name, mode: (i.mode! + 1) % 4 }]),
          ...d.items.map((i): TraderChange[] => [{ op: 'remove-item', name: i.name }]),
          ...d.categories.map((c): TraderChange[] => [{ op: 'set-category-mode', name: c.name, mode: c.mode === null ? 2 : null }]),
          ...d.categories.map((c): TraderChange[] => [{ op: 'remove-category', name: c.name }]),
          [{ op: 'add-item', name: a1, mode: 1 }],
          [{ op: 'add-item', name: a1, mode: 1 }, { op: 'add-item', name: a2, mode: 0 }],
          [{ op: 'add-category', name: 'Medical' }],
          [{ op: 'add-category', name: 'Medical', mode: 3 }, { op: 'add-item', name: a2, mode: 2 }],
          [...d.items.map((i): TraderChange => ({ op: 'remove-item', name: i.name })), ...d.categories.map((c): TraderChange => ({ op: 'remove-category', name: c.name }))],
        ];
        for (const changes of tries) {
          const p = planTraderOffers(enc(t), changes, idx);
          const dupe = p.errors.some((e) => /already on this trader|already offers .* through its categor/.test(e)); // block 4 T7: refused, nothing to check
          if (dupe) continue;
          expect(p.errors, `${f} ${JSON.stringify(changes)}`).toEqual([]);
          const out = applyEdits(enc(t), p.edits);
          const e = parseTrader(out);
          expect(e.ok, f).toBe(true);
          expect(verifyEdits(enc(t), out, p.edits), `${f} ${JSON.stringify(changes)}`).toBeNull(); // the very check the batch runs
          const o = dec(out);
          expect(eol === '\r\n' ? o.split('\n').length === o.split('\r\n').length : !o.includes('\r')).toBe(true);
          // independent of the planner's own check: every byte before the first edit and after the last edit is unchanged
          if (p.edits.length) {
            const first = Math.min(...p.edits.map((e) => e.start));
            const tail = enc(t).length - Math.max(...p.edits.map((e) => e.end));
            expect(out.subarray(0, first)).toEqual(enc(t).subarray(0, first));
            expect(out.subarray(out.length - tail)).toEqual(enc(t).subarray(enc(t).length - tail));
          }
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(200);
  });
});

describe('properties (fixed seed)', () => {
  const names = ['carp', 'mackerel', 'worm', 'bandage', 'boat_01', 'offroad_02'];
  const catNames = ['Fishing', 'Cars', 'Boats', 'Medical'];
  const modeArb = fc.integer({ min: 0, max: 3 });
  const stateArb = fc.record({
    cats: fc.uniqueArray(fc.constantFrom(...catNames), { maxLength: 4 }).chain((c) => fc.tuple(fc.constant(c), fc.array(fc.option(modeArb, { nil: null }), { minLength: c.length, maxLength: c.length }))),
    items: fc.uniqueArray(fc.constantFrom(...names), { maxLength: 6 }).chain((i) => fc.tuple(fc.constant(i), fc.array(modeArb, { minLength: i.length, maxLength: i.length }))),
    eol: fc.constantFrom('\n', '\r\n'),
    indent: fc.constantFrom('    ', '  ', '\t'),
    tail: fc.constantFrom('', '\n'),
  });
  const build = (s: { cats: [string[], (number | null)[]]; items: [string[], number[]]; eol: string; indent: string; tail: string }) => file({
    cats: s.cats[0].map((c, i) => (s.cats[1][i] === null ? c : `${c}:${s.cats[1][i]}`)),
    items: s.items[0].map((n, i) => [n, s.items[1][i]!] as [string, number]),
    eol: s.eol, indent: s.indent, tail: s.tail === '\n' ? s.eol : '',
  });

  it('add then remove, set then set back, give back the original bytes; the result always re-parses; only the plan\'s own errors appear', () => {
    fc.assert(fc.property(stateArb, fc.constantFrom(...names), modeArb, fc.constantFrom(...catNames), (s, name, mode, cat) => {
      const text = build(s);
      // add an item then remove it
      const a = attempt(() => planTraderOffers(enc(text), [{ op: 'add-item', name, mode }], market), []);
      if (!a.ok) throw new Error('unreachable');
      if (a.value.ok && a.value.edits.length) {
        const out = applyEdits(enc(text), a.value.edits);
        expect(parseTrader(out).ok).toBe(true);
        const back = planTraderOffers(out, [{ op: 'remove-item', name }], market);
        expect(back.errors).toEqual([]);
        expect(dec(applyEdits(out, back.edits))).toBe(text);
      }
      // add a category then remove it
      const c = planTraderOffers(enc(text), [{ op: 'add-category', name: cat, mode }], market);
      if (c.ok && c.edits.length) {
        const out = applyEdits(enc(text), c.edits);
        expect(parseTrader(out).ok).toBe(true);
        const back = planTraderOffers(out, [{ op: 'remove-category', name: cat }], market);
        expect(back.errors).toEqual([]);
        expect(dec(applyEdits(out, back.edits))).toBe(text);
      }
      // change an item's mode and back
      const d = parseTrader(enc(text));
      for (const it of d.items) {
        const m2 = (it.mode! + 1) % 4;
        const f = planTraderOffers(enc(text), [{ op: 'set-item-mode', name: it.name, mode: m2 }], market);
        const out = applyEdits(enc(text), f.edits);
        const back = planTraderOffers(out, [{ op: 'set-item-mode', name: it.name, mode: it.mode! }], market);
        expect(dec(applyEdits(out, back.edits))).toBe(text);
      }
      for (const cc of d.categories) {
        const f = planTraderOffers(enc(text), [{ op: 'set-category-mode', name: cc.name, mode: cc.mode === null ? 1 : null }], market);
        const out = applyEdits(enc(text), f.edits);
        const back = planTraderOffers(out, [{ op: 'set-category-mode', name: cc.name, mode: cc.mode }], market);
        expect(dec(applyEdits(out, back.edits))).toBe(text);
      }
      // removing the last entry and putting it back (appended) gives the same bytes
      if (d.items.length) {
        const last = d.items[d.items.length - 1]!;
        const f = planTraderOffers(enc(text), [{ op: 'remove-item', name: last.name }], market);
        const out = applyEdits(enc(text), f.edits);
        const back = planTraderOffers(out, [{ op: 'add-item', name: last.name, mode: last.mode! }], market);
        // block 4 T7: once removed, adding it back on its own is refused while a listed category offers it
        const viaCat = d.categories.some((c) => market.categories.get(c.name)?.itemKeys.has(last.name.toLowerCase()));
        if (viaCat) expect(back.errors.join(' ')).toMatch(/already offers/);
        else if (d.items.length > 1) expect(dec(applyEdits(out, back.edits))).toBe(text);
      }
    }), params(150));
  });

  it('any sequence of changes either refuses plainly or produces a file that re-parses to exactly the expected offer, with every other byte unchanged', () => {
    const opArb: fc.Arbitrary<TraderChange> = fc.oneof(
      fc.record({ op: fc.constant('add-item' as const), name: fc.constantFrom(...names), mode: fc.integer({ min: -1, max: 4 }) }),
      fc.record({ op: fc.constant('set-item-mode' as const), name: fc.constantFrom(...names), mode: modeArb }),
      fc.record({ op: fc.constant('remove-item' as const), name: fc.constantFrom(...names) }),
      fc.record({ op: fc.constant('add-category' as const), name: fc.constantFrom(...catNames), mode: fc.option(modeArb, { nil: undefined }) }),
      fc.record({ op: fc.constant('set-category-mode' as const), name: fc.constantFrom(...catNames), mode: fc.option(modeArb, { nil: null }) }),
      fc.record({ op: fc.constant('remove-category' as const), name: fc.constantFrom(...catNames) }),
    );
    fc.assert(fc.property(stateArb, fc.array(opArb, { maxLength: 8 }), (s, changes) => {
      const text = build(s);
      const r = attempt(() => planTraderOffers(enc(text), changes, market), []);
      if (!r.ok) throw new Error('unreachable');
      const p = r.value;
      if (!p.ok) { expect(p.edits).toEqual([]); expect(p.errors.length).toBeGreaterThan(0); return; }
      const out = applyEdits(enc(text), p.edits);
      const e = parseTrader(out);
      expect(e.ok).toBe(true);
      expect({ categories: e.categories.map((c) => c.raw), items: e.items.map((i) => [i.name, i.mode]) }).toEqual(p.result);
      // everything outside the two lists is untouched
      const strip = (b: string) => b.replace(/"Categories": \[[\s\S]*?\],\r?\n/, '').replace(/"Items": \{[\s\S]*\}\r?\n\}/, '');
      expect(strip(dec(out))).toBe(strip(text));
      // the EOL style never changes
      expect(dec(out).includes('\r\n')).toBe(text.includes('\r\n'));
      expect(/(^|[^\r])\n/.test(dec(out))).toBe(/(^|[^\r])\n/.test(text));
    }), params(300));
  });
});

describe('previewEdits', () => {
  it('give exactly the same bytes as the edits that are written', () => {
    const text = file({ cats: ['Fishing', 'Cars:3'], items: [['carp', 1], ['bandage', 2]] });
    const p = plan(text, [{ op: 'remove-category', name: 'Fishing' }, { op: 'remove-item', name: 'carp' }]);
    expect(p.ok).toBe(true);
    expect(Buffer.from(applyEdits(enc(text), p.previewEdits))).toEqual(Buffer.from(applyEdits(enc(text), p.edits)));
  });
});

// F-150: the two safety checks the planner runs on its own result, tested directly with results that must be refused.
describe('verifyOfferResult: the re-parsed file must hold exactly the intended offer', () => {
  const base = file({ cats: ['Fishing', 'Cars:3'], items: [['carp', 1], ['worm', 2]] });
  const want = { categories: ['Fishing', 'Cars:3'], items: [['carp', 1], ['worm', 2]] as [string, number | null][] };
  it('accepts a file that holds the intended offer', () => { expect(verifyOfferResult(enc(base), want)).toBeNull(); });
  it('refuses a result with an extra item', () => { expect(verifyOfferResult(enc(file({ cats: ['Fishing', 'Cars:3'], items: [['carp', 1], ['worm', 2], ['rag', 1]] })), want)).toMatch(/exactly the offer/); });
  it('refuses a result with a missing item', () => { expect(verifyOfferResult(enc(file({ cats: ['Fishing', 'Cars:3'], items: [['carp', 1]] })), want)).toMatch(/exactly the offer/); });
  it('refuses a result with a missing category', () => { expect(verifyOfferResult(enc(file({ cats: ['Fishing'], items: [['carp', 1], ['worm', 2]] })), want)).toMatch(/exactly the offer/); });
  it('refuses a result with an extra category', () => { expect(verifyOfferResult(enc(file({ cats: ['Fishing', 'Cars:3', 'Boats'], items: [['carp', 1], ['worm', 2]] })), want)).toMatch(/exactly the offer/); });
  it('refuses a wrong item mode', () => { expect(verifyOfferResult(enc(file({ cats: ['Fishing', 'Cars:3'], items: [['carp', 2], ['worm', 2]] })), want)).toMatch(/exactly the offer/); });
  it('refuses a wrong category mode (and a number that should not be there)', () => {
    expect(verifyOfferResult(enc(file({ cats: ['Fishing', 'Cars:2'], items: [['carp', 1], ['worm', 2]] })), want)).toMatch(/exactly the offer/);
    expect(verifyOfferResult(enc(file({ cats: ['Fishing:1', 'Cars:3'], items: [['carp', 1], ['worm', 2]] })), want)).toMatch(/exactly the offer/);
  });
  it('refuses the right entries in a different order', () => { expect(verifyOfferResult(enc(file({ cats: ['Cars:3', 'Fishing'], items: [['carp', 1], ['worm', 2]] })), want)).toMatch(/exactly the offer/); });
  it('refuses a result that cannot be read back', () => { expect(verifyOfferResult(enc('{ not json'), want)).toMatch(/read back cleanly/); });
});

describe('verifyNothingElseChanged: only Categories and Items may differ', () => {
  const before = file({ cats: ['Fishing'], items: [['carp', 1]] });
  it('accepts a change to Categories and Items only', () => { expect(verifyNothingElseChanged(enc(before), enc(file({ cats: ['Cars'], items: [['carp', 3], ['worm', 1]] })))).toBeNull(); });
  it('accepts an identical file', () => { expect(verifyNothingElseChanged(enc(before), enc(before))).toBeNull(); });
  it('refuses a changed DisplayName', () => { expect(verifyNothingElseChanged(enc(before), enc(before.replace('#STR_DEMO', '#STR_OTHER')))).toMatch(/outside the Categories and Items/); });
  it('refuses a changed m_Version', () => { expect(verifyNothingElseChanged(enc(before), enc(before.replace('"m_Version": 13', '"m_Version": 14')))).toMatch(/outside the Categories and Items/); });
  it('refuses a changed other field (Currencies)', () => { expect(verifyNothingElseChanged(enc(before), enc(before.replace('expansionbanknotehryvnia', 'something_else')))).toMatch(/outside the Categories and Items/); });
  it('refuses a removed other field', () => { expect(verifyNothingElseChanged(enc(before), enc(before.replace(/ {4}"DisplayName": "#STR_DEMO",\n/, '')))).toMatch(/outside the Categories and Items/); });
  it('refuses an added other field', () => { expect(verifyNothingElseChanged(enc(before), enc(before.replace('"m_Version": 13,', '"m_Version": 13,\n    "Extra": 1,')))).toMatch(/outside the Categories and Items/); });
});

describe('the planner calls both safety checks and obeys them (F-150)', () => {
  const text = file({ cats: ['Fishing'], items: [['carp', 1]] });
  const changes: TraderChange[] = [{ op: 'set-item-mode', name: 'carp', mode: 2 }];
  const real = { result: verifyOfferResult, rest: verifyNothingElseChanged };
  it('the offer check: called with the edited bytes and the intended offer; its refusal becomes the plan\'s refusal and no edits are returned', () => {
    let seen: { out: string; expected: unknown } | null = null;
    const p = planTraderOffers(enc(text), changes, market, { ...real, result: (out, expected) => { seen = { out: dec(out), expected }; return 'REFUSED BY OFFER CHECK'; } });
    expect(p.ok).toBe(false);
    expect(p.errors).toEqual(['REFUSED BY OFFER CHECK']);
    expect(p.edits).toEqual([]);
    expect(seen!.out).toBe(text.replace('"carp": 1', '"carp": 2'));
    expect(seen!.expected).toEqual({ categories: ['Fishing'], items: [['carp', 2]] });
  });
  it('the rest-of-file check: called with the original and the edited bytes; its refusal becomes the plan\'s refusal and no edits are returned', () => {
    let seen: { before: string; after: string } | null = null;
    const p = planTraderOffers(enc(text), changes, market, { ...real, rest: (before, after) => { seen = { before: dec(before), after: dec(after) }; return 'REFUSED BY REST CHECK'; } });
    expect(p.ok).toBe(false);
    expect(p.errors).toEqual(['REFUSED BY REST CHECK']);
    expect(p.edits).toEqual([]);
    expect(seen).toEqual({ before: text, after: text.replace('"carp": 1', '"carp": 2') });
  });
  it('with the real checks the same plan is fine', () => { expect(planTraderOffers(enc(text), changes, market).ok).toBe(true); });
});
