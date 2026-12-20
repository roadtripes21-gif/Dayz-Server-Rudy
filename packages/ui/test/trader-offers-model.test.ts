// Step 8b: the pure logic behind the editable "what a trader sells" tab. SYNTHETIC data (GR-033).
// Ported unchanged from PR 48 (old repo, cff9c5e), with the T3 "today" field added to the fixture.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { params } from '../../core/test/property-helpers';
import type { TraderFile } from '../src/api';
import { offerKey, offerPlanFor, offerJob, offerNotes, parseOfferMode, modeValue, OFFER_BLOCKED, NO_NUMBER, removeOfferEdit, undoRemoveOfferEdit, needsOfferCheck } from '../src/traders/model';

const P = 'server-copy/mods/Demo/traders/Fishing.json';
const e = (raw: string, name: string, mode: number | null, locked = false) => ({ raw, name, mode, locked, reason: locked ? 'odd' : null });
const trader: TraderFile = {
  path: P, file: 'Fishing', ok: true, issues: [], displayName: 'x',
  categories: [e('Fishing', 'Fishing', null), e('Cars:3', 'Cars', 3), e('Cars:9', 'Cars:9', null, true)],
  items: [e('carp', 'carp', 1), e('worm', 'worm', 0)],
  today: { currencies: null, minReputation: null, maxReputation: null, faction: null, questId: null }, // T3 field, not used here
};

describe('what the edits add up to', () => {
  it('nothing for no edits, and for an edit that puts a row back where it was', () => {
    expect(offerPlanFor(trader, {}).changes).toEqual([]);
    expect(offerPlanFor(trader, { [offerKey(P, 'item', 'carp')]: ['mode', '1'], [offerKey(P, 'cat', 'Fishing')]: ['mode', NO_NUMBER] }).changes).toEqual([]);
  });
  it('mode changes, removals and additions in a steady order: rows as listed, then added categories, then added items', () => {
    const edits = {
      [offerKey(P, 'add-item', 'bandage')]: ['mode', '2'],
      [offerKey(P, 'item', 'worm')]: ['remove'],
      [offerKey(P, 'add-cat', 'Medical')]: ['mode', NO_NUMBER],
      [offerKey(P, 'cat', 'Cars')]: ['mode', '1'],
      [offerKey(P, 'cat', 'Fishing')]: ['mode', '2'],
    };
    const p = offerPlanFor(trader, edits);
    expect(p.changes).toEqual([
      { op: 'set-category-mode', name: 'Fishing', mode: 2 }, { op: 'set-category-mode', name: 'Cars', mode: 1 }, { op: 'remove-item', name: 'worm' },
      { op: 'add-category', name: 'Medical', mode: null }, { op: 'add-item', name: 'bandage', mode: 2 },
    ]);
    expect(p.keys).toHaveLength(5);
    expect(p.keys[0]).toBe(offerKey(P, 'cat', 'Fishing'));
  });
  it('a locked row is never sent, whatever is in the store; another trader\'s edits are ignored', () => {
    const edits = { [offerKey(P, 'cat', 'Cars:9')]: ['remove'], [offerKey('other.json', 'item', 'carp')]: ['remove'] };
    expect(offerPlanFor(trader, edits).changes).toEqual([]);
  });
  it('junk in the store is ignored, not sent', () => {
    expect(offerPlanFor(trader, { [offerKey(P, 'item', 'carp')]: ['mode', '9'], [offerKey(P, 'add-item', 'x')]: ['mode', NO_NUMBER], [offerKey(P, 'item', 'worm')]: ['nonsense'] }).changes).toEqual([]);
  });
  it('mode text: 0 to 3 and "none" for categories only', () => {
    expect([parseOfferMode('0', false), parseOfferMode('3', true), parseOfferMode(NO_NUMBER, true), parseOfferMode(NO_NUMBER, false), parseOfferMode('4', true), parseOfferMode(undefined, true)]).toEqual([0, 3, null, undefined, undefined, undefined]);
    expect([modeValue(null), modeValue(2)]).toEqual([NO_NUMBER, '2']);
  });
  it('the same edits always give the same signature (property)', () => {
    fc.assert(fc.property(fc.uniqueArray(fc.constantFrom('carp', 'worm'), { maxLength: 2 }), fc.constantFrom('0', '1', '2', '3'), (names, m) => {
      const edits = Object.fromEntries(names.map((n) => [offerKey(P, 'item', n), ['mode', m]]));
      expect(offerPlanFor(trader, edits).sig).toBe(offerPlanFor(trader, { ...edits }).sig);
    }), params(50));
  });
});

describe('when a job can be sent', () => {
  const plan = offerPlanFor(trader, { [offerKey(P, 'item', 'worm')]: ['remove'] });
  const ok = { sig: plan.sig, ok: true, issues: [] };
  it('only when the service checked exactly these changes and found no error, and no proposal is open on the file', () => {
    expect(offerJob(plan, P, ok, undefined)).toMatchObject({ valid: true, count: 1, request: { kind: 'trader-offer', file: P, changes: plan.changes } });
    expect(offerJob(plan, P, undefined, undefined).valid).toBe(false); // not checked yet
    expect(offerJob(plan, P, { ...ok, sig: 'old' }, undefined).valid).toBe(false); // checked for other changes
    expect(offerJob(plan, P, { ...ok, ok: false }, undefined).valid).toBe(false);
    expect(offerJob(plan, P, ok, ['P-0007']).valid).toBe(false);
    expect(OFFER_BLOCKED(['P-0007'])).toBe('P-0007 is already open on this trader file. Approve and apply it, or reject it, before sending more changes to this file.');
  });
  it('a warning does not block', () => {
    expect(offerJob(plan, P, { ...ok, issues: [{ change: 0, level: 'warning', message: 'w' }] }, undefined).valid).toBe(true);
  });
  it('notes go under the row they are about, and file-wide ones are kept apart; notes for other changes are not shown', () => {
    const two = offerPlanFor(trader, { [offerKey(P, 'item', 'worm')]: ['remove'], [offerKey(P, 'add-item', 'x')]: ['mode', '1'] });
    const n = offerNotes(two, { sig: two.sig, ok: false, issues: [{ change: 1, level: 'error', message: 'no' }, { change: null, level: 'warning', message: 'empty' }] });
    expect(n.byKey.get(offerKey(P, 'add-item', 'x'))).toEqual([{ level: 'error', message: 'no' }]);
    expect(n.file).toEqual([{ level: 'warning', message: 'empty' }]);
    expect(offerNotes(two, { sig: 'other', ok: false, issues: [{ change: 1, level: 'error', message: 'no' }] }).byKey.size).toBe(0);
  });
});

import { kindLabel } from '../src/proposals/model';
describe('Proposals screen', () => {
  it('files a trader-offer proposal under Traders, not Pricing', () => {
    expect(kindLabel('trader-offer')).toBe('Traders');
    expect(kindLabel('market-price')).toBe('Pricing');
  });
});

// F-144: Remove then Undo remove on a row with an unsent mode edit gives the mode edit back.
describe('Remove keeps an earlier mode edit while the row is going, and Undo remove gives it back', () => {
  it('a row with no edit: Remove is just a removal, Undo clears it', () => {
    expect(removeOfferEdit(undefined)).toEqual(['remove']);
    expect(undoRemoveOfferEdit(['remove'])).toBeNull();
  });
  it('a row with a mode edit: Remove keeps the mode, Undo restores exactly that mode edit', () => {
    const removed = removeOfferEdit(['mode', '2']);
    expect(removed[0]).toBe('remove');
    expect(removed[1]).toBe('2');
    expect(undoRemoveOfferEdit(removed)).toEqual(['mode', '2']);
  });
  it('the plan sends a removal while going, and the mode change again after Undo', () => {
    const key = offerKey(P, 'item', 'carp');
    const going = removeOfferEdit(['mode', '2']);
    expect(offerPlanFor(trader, { [key]: going }).changes).toEqual([{ op: 'remove-item', name: 'carp' }]);
    expect(offerPlanFor(trader, { [key]: undoRemoveOfferEdit(going)! }).changes).toEqual([{ op: 'set-item-mode', name: 'carp', mode: 2 }]);
  });
  it('removing twice does not lose the mode either', () => {
    expect(undoRemoveOfferEdit(removeOfferEdit(removeOfferEdit(['mode', '3'])))).toEqual(['mode', '3']);
  });
});

// F-145: a failed live check is never remembered as the answer for that edit.
describe('needsOfferCheck: when the screen asks the service about a trader file\'s changes', () => {
  const edits1 = {}; const edits2 = {};
  const good = { sig: 'S', ok: true, issues: [] };
  const failed = { sig: 'S', ok: false, issues: [], failed: true as const, message: 'Studio could not be reached.', at: edits1 };
  it('asks when nothing is known for these changes', () => {
    expect(needsOfferCheck(undefined, 'S', edits1)).toBe(true);
    expect(needsOfferCheck({ ...good, sig: 'OLD' }, 'S', edits1)).toBe(true);
  });
  it('does not ask again for an answer the service gave (ok or refused)', () => {
    expect(needsOfferCheck(good, 'S', edits1)).toBe(false);
    expect(needsOfferCheck({ ...good, ok: false }, 'S', edits2)).toBe(false);
  });
  it('a failed check is not the answer: it is asked again as soon as any edit changes, but not in a loop before that', () => {
    expect(needsOfferCheck(failed, 'S', edits1)).toBe(false);
    expect(needsOfferCheck(failed, 'S', edits2)).toBe(true);
  });
});
