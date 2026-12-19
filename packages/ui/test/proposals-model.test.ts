import { describe, it, expect } from 'vitest';
import { kindLabel, basisLabel, rowState, changeText, countsByFilter, ruleText, openProposals, filterRows, bytesLines } from '../src/proposals/model';
import { openSet, typesProposal, sellProposal } from './proposal-fixtures';

const byId = (id: string) => openSet().find((p) => p.id === id)!;

describe('S-03 model', () => {
  it('shows only open proposals: pending, approved and stale (not applied or rejected)', () => {
    expect(openProposals(openSet()).map((p) => p.id)).toEqual(['P-0001', 'P-0002', 'P-0003', 'P-0004', 'P-0005', 'P-0006', 'P-0007']);
  });
  it('names kinds in the owner\'s words', () => {
    expect(kindLabel('types')).toBe('Economy');
    expect(kindLabel('market-price')).toBe('Pricing');
    expect(kindLabel('market-item-sell')).toBe('Pricing');
    expect(kindLabel('market-global-sell')).toBe('Pricing');
    expect(kindLabel('zone')).toBe('Traders');
    expect(kindLabel('trader-position')).toBe('Traders');
  });
  it('states what a proposal rests on: arithmetic for a nominal change (min rule), otherwise made by hand; never a confidence score', () => {
    expect(basisLabel(byId('P-0001'))).toBe('Arithmetic');
    expect(basisLabel(byId('P-0002'))).toBe('Manual');
  });
  it('decides the state of each row: stale beats conflict beats needs-confirmation; approved and ready are selectable', () => {
    expect(rowState(byId('P-0001'))).toMatchObject({ label: 'Ready', tone: 'ok', selectable: true, attention: false });
    expect(rowState(byId('P-0003'))).toMatchObject({ label: 'Needs confirmation', tone: 'warn', selectable: true, attention: true, needsConfirm: true });
    expect(rowState(byId('P-0004'))).toMatchObject({ label: 'Conflict', tone: 'bad', selectable: false, attention: true });
    expect(rowState(byId('P-0006'))).toMatchObject({ label: 'Stale', tone: 'warn', selectable: false, attention: true });
    expect(rowState({ ...byId('P-0006'), status: 'unconfirmed' })).toMatchObject({ label: 'Save not confirmed', tone: 'warn', selectable: false, attention: true }); // FR7 (X-75)
    expect(rowState(byId('P-0007'))).toMatchObject({ label: 'Approved', tone: 'info', selectable: true, attention: false });
    expect(rowState({ ...byId('P-0006'), conflictsWith: ['P-0001'] })).toMatchObject({ label: 'Stale' });
    expect(rowState({ ...byId('P-0003'), confirmed: true })).toMatchObject({ label: 'Ready', needsConfirm: false }); // already confirmed
  });
  it('writes the change in plain words with the min shown, even when the min stays', () => {
    expect(changeText(byId('P-0001'))).toBe('Nominal: 15 → 30, Min: 10 → 20');
    expect(changeText(byId('P-0002'))).toBe('Min price: 900 → 1,150, Max price: 900 → 1,150');
    const stays = typesProposal('P-0010', 'Ratio', [15, 30], [10, 20]);
    stays.preview.fields = stays.preview.fields.filter((f) => f.field === 'nominal');
    stays.preview.minInfo = { ...stays.preview.minInfo!, minProposed: 10, overridden: true };
    expect(changeText(stays)).toBe('Nominal: 15 → 30, Min: stays 10');
  });
  it('explains each min rule in plain words, and says so when the min is the owner\'s own', () => {
    expect(ruleText('raise-from-zero-60pct')).toMatch(/from 0.*60%.*rounded up/i);
    expect(ruleText('keep-ratio')).toMatch(/same ratio.*rounded up/i);
    expect(ruleText('keep-ratio-clipped')).toMatch(/never above nominal/i);
    expect(ruleText('zero')).toMatch(/nominal is 0.*min is 0/i);
    expect(ruleText(null)).toBe('');
  });
  it('counts the filter chips, hides empty kinds, and "Needs attention" covers conflict, stale and needs-confirmation', () => {
    const c = countsByFilter(openProposals(openSet()));
    expect(c).toEqual([['All', 7], ['Economy', 3], ['Pricing', 4], ['Needs attention', 4]]);
    const rows = openProposals(openSet());
    expect(filterRows(rows, 'Pricing').map((p) => p.id)).toEqual(['P-0002', 'P-0003', 'P-0006', 'P-0007']);
    expect(filterRows(rows, 'Needs attention').map((p) => p.id)).toEqual(['P-0003', 'P-0004', 'P-0005', 'P-0006']);
    expect(filterRows(rows, 'All')).toHaveLength(7);
  });
  it('lists the exact bytes: file, offsets, the text before and after, and the text around it', () => {
    expect(bytesLines(byId('P-0001'))[0]).toEqual({ path: 'server-copy/db/types.xml', range: 'bytes 120 to 122', before: '15', after: '30', around: '<nominal>[15 → 30]</nominal>' });
  });
});
