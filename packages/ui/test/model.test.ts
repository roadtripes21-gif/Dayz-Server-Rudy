import { describe, it, expect } from 'vitest';
import { timeline, batchRows, fieldLabel, formatValue, statusView, fieldHistory, formatWhen, restoreSentence, snapshotsOf, shortCommit } from '../src/history/model';
import { history, preview } from './fixtures';

describe('labels and values', () => {
  it('turns field names into plain words', () => {
    expect(fieldLabel('MaxPriceThreshold')).toBe('Max price');
    expect(fieldLabel('MinPriceThreshold')).toBe('Min price');
    expect(fieldLabel('nominal')).toBe('Nominal');
    expect(fieldLabel('min')).toBe('Min');
    expect(fieldLabel('SellPricePercent')).toBe('Sell percentage');
    expect(fieldLabel('BuyPricePercent')).toBe('Buy percentage');
    expect(fieldLabel('Position[0]')).toBe('Position X');
    expect(fieldLabel('Position[2]')).toBe('Position Z');
    expect(fieldLabel('Radius')).toBe('Radius');
    expect(fieldLabel('SomethingNew')).toBe('SomethingNew'); // never hide an unknown field
  });
  it('formats numbers with thousands separators and leaves other text alone', () => {
    expect(formatValue('1150')).toBe('1,150');
    expect(formatValue('-1')).toBe('-1');
    expect(formatValue('75')).toBe('75');
    expect(formatValue('10511.400390625')).toBe('10,511.400390625');
    expect(formatValue('abc')).toBe('abc');
    expect(formatValue('')).toBe('');
  });
  it('maps ledger statuses to a label and a tone', () => {
    expect(statusView('in effect')).toEqual({ label: 'In effect', tone: 'ok' });
    expect(statusView('replaced by B-0004')).toEqual({ label: 'Replaced by B-0004', tone: 'warn' });
    expect(statusView('rolled back')).toEqual({ label: 'Rolled back', tone: 'bad' });
  });
  it('formats times the way the mock-up does (Just now, Today, Yesterday, date)', () => {
    const now = new Date(2026, 11, 9, 14, 5);
    expect(formatWhen(new Date(2026, 11, 9, 14, 4, 40).toISOString(), now)).toBe('Just now');
    expect(formatWhen(new Date(2026, 11, 9, 9, 2).toISOString(), now)).toBe('Today 09:02');
    expect(formatWhen(new Date(2026, 11, 8, 17, 40).toISOString(), now)).toBe('Yesterday 17:40');
    expect(formatWhen(new Date(2026, 11, 3, 9, 30).toISOString(), now)).toBe('3 Dec 09:30');
    expect(formatWhen(new Date(2025, 11, 3, 9, 30).toISOString(), now)).toBe('3 Dec 2025 09:30');
  });
  it('shortens commits', () => { expect(shortCommit('abcdef1234567890')).toBe('abcdef1'); });
});

describe('timeline and rows', () => {
  it('lists batches and rollbacks newest first', () => {
    const h = history();
    h.rollbacks = [{ id: 'R-0001', createdAt: '2026-12-09T15:00:00', target: 'studio/B-0003-before', targetCommit: 'c', undone: ['B-0003'], tags: { before: 'studio/R-0001-before', after: 'studio/R-0001-after' } }];
    expect(timeline(h).map((t) => t.id)).toEqual(['R-0001', 'B-0003', 'B-0002', 'B-0001']);
    expect(timeline(h)[0]).toMatchObject({ kind: 'rollback' });
  });
  it('builds the before-and-after rows of one batch in ledger order, with plain labels and statuses', () => {
    const rows = batchRows(history(), 'B-0002');
    expect(rows.map((r) => [r.item, r.fieldLabel, r.before, r.after, r.status.label])).toEqual([
      ['demo_carbine_01', 'Max price', '1,050', '1,150', 'In effect'],
      ['demo_carbine_02', 'Max price', '900', '1,090', 'In effect'],
      ['demo_carbine_03', 'Max price', '900', '760', 'Replaced by B-0004'],
    ]);
  });
  it('finds everything that happened to one field, oldest first, starting from the original value', () => {
    const h = fieldHistory(history(), 'server-copy/mods/Demo/Market/Demo.json', 'demo_carbine_01', 'MaxPriceThreshold');
    expect(h.start).toBe('900');
    expect(h.steps.map((s) => [s.batch, s.value, s.status.label])).toEqual([['B-0001', '1,050', 'Replaced by B-0002'], ['B-0002', '1,150', 'In effect']]);
  });
  it('finds the snapshot tags and commits of a batch', () => {
    expect(snapshotsOf(history(), 'B-0002')).toEqual({
      before: { tag: 'studio/B-0002-before', commit: 'bbbbbbb2222222222222222222222222222222222' },
      after: { tag: 'studio/B-0002-after', commit: 'ccccccc3333333333333333333333333333333333' },
    });
  });
});

describe('restoreSentence', () => {
  it('names the selected batch first, then the ones undone because they came later', () => {
    const s = restoreSentence(preview(), 'B-0002');
    expect(s).toContain('B-0002');
    expect(s).toMatch(/3 changes from B-0002 go back to their old values/);
    expect(s).toMatch(/2 changes in B-0003 are undone too, because they came later/);
  });
  it('says that what is remembered for Economy goes back too, and nothing about "0 changes" (review A-5)', () => {
    const back = 'What Studio remembers for Economy (percentages, stock amounts and "set by you") goes back to how it was then.';
    const u = (batch: string, entryCount: number) => ({ batch, summary: 'x', entryCount });
    expect(restoreSentence(preview({ economy: true, undone: [u('B-0002', 0), u('B-0003', 0)] }), 'B-0002')).toBe(back);
    expect(restoreSentence(preview({ economy: true, undone: [u('B-0002', 2), u('B-0003', 0)] }), 'B-0002')).toBe(`2 changes from B-0002 go back to their old values. ${back}`);
  });
  it('uses singular words for one change', () => {
    const s = restoreSentence(preview({ undone: [{ batch: 'B-0003', summary: 'x', entryCount: 1 }] }), 'B-0003');
    expect(s).toMatch(/1 change from B-0003 goes back to its old value/);
  });
});
