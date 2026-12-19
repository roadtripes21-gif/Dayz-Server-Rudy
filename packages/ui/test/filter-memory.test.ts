// @vitest-environment jsdom
// Step T2 (DV-058): Economy's "Show filters / Hide filters" memory. Kept per types file in the browser's localStorage under one versioned key.
import { describe, it, expect, beforeEach } from 'vitest';
import { FILTER_MEMORY_KEY, loadFilters, saveFilters, DEFAULT_FILTERS } from '../src/economy/filterMemory';

const A = 'server-copy/mpmissions/empty.deerisle/db/types.xml';
const B = 'server-copy/mpmissions/empty.deerisle/expansion_ce/expansion_types.xml';
const known = { groups: ['all', 'c:weapons', 'c:food', 'none'], tiers: ['All', 'Tier1', 'Tier3', 'Unique'], usages: ['All', 'Military', 'Town'] };

beforeEach(() => { localStorage.clear(); });

describe('filterMemory (DV-058)', () => {
  it('nothing stored: folded, every filter All', () => {
    expect(DEFAULT_FILTERS).toEqual({ open: false, group: 'all', tier: 'All', usage: 'All' });
    expect(loadFilters(A, known)).toEqual(DEFAULT_FILTERS);
  });
  it('saves and loads per types file: each file keeps its own choice', () => {
    saveFilters(A, { open: true, group: 'c:weapons', tier: 'Tier3', usage: 'Military' });
    saveFilters(B, { open: false, group: 'all', tier: 'Unique', usage: 'All' });
    expect(loadFilters(A, known)).toEqual({ open: true, group: 'c:weapons', tier: 'Tier3', usage: 'Military' });
    expect(loadFilters(B, known)).toEqual({ open: false, group: 'all', tier: 'Unique', usage: 'All' });
  });
  it('one versioned key holds everything (nothing else is written)', () => {
    saveFilters(A, { open: true, group: 'c:food', tier: 'All', usage: 'All' });
    expect(FILTER_MEMORY_KEY).toMatch(/v1$/);
    expect(Object.keys(localStorage)).toEqual([FILTER_MEMORY_KEY]);
    expect(JSON.parse(localStorage.getItem(FILTER_MEMORY_KEY)!)).toEqual({ files: { [A]: { open: true, group: 'c:food', tier: 'All', usage: 'All' } } });
  });
  it('a remembered name that no longer exists in that file is dropped (back to All); the rest is kept', () => {
    saveFilters(A, { open: true, group: 'c:gone', tier: 'Tier9', usage: 'Town' });
    expect(loadFilters(A, known)).toEqual({ open: true, group: 'all', tier: 'All', usage: 'Town' });
  });
  it('corrupt, wrong-shaped or other-version data is ignored, never an error', () => {
    for (const bad of ['{not json', 'null', '7', '[]', '{"files":3}', `{"files":{"${A}":"x"}}`, `{"files":{"${A}":{"open":"yes","group":5,"tier":null}}}`]) {
      localStorage.setItem(FILTER_MEMORY_KEY, bad);
      const got = loadFilters(A, known);
      expect(got.group, bad).toBe('all');
      expect(got.tier, bad).toBe('All');
      expect(got.usage, bad).toBe('All');
      expect(got.open, bad).toBe(false);
    }
    // saving over corrupt data replaces it cleanly
    localStorage.setItem(FILTER_MEMORY_KEY, '{not json');
    saveFilters(A, { open: true, group: 'all', tier: 'Tier1', usage: 'All' });
    expect(loadFilters(A, known).tier).toBe('Tier1');
    // an older or newer version under another key is not read
    localStorage.clear();
    localStorage.setItem('studio.economy.filters.v0', JSON.stringify({ files: { [A]: { open: true, group: 'c:food', tier: 'All', usage: 'All' } } }));
    expect(loadFilters(A, known)).toEqual(DEFAULT_FILTERS);
  });
  it('a browser that refuses storage (private mode, full, blocked) never breaks the screen', () => {
    const real = Object.getOwnPropertyDescriptor(Storage.prototype, 'setItem')!;
    const realGet = Object.getOwnPropertyDescriptor(Storage.prototype, 'getItem')!;
    Object.defineProperty(Storage.prototype, 'setItem', { configurable: true, value: () => { throw new Error('QuotaExceededError'); } });
    Object.defineProperty(Storage.prototype, 'getItem', { configurable: true, value: () => { throw new Error('SecurityError'); } });
    try {
      expect(() => saveFilters(A, { open: true, group: 'all', tier: 'All', usage: 'All' })).not.toThrow();
      expect(loadFilters(A, known)).toEqual(DEFAULT_FILTERS);
    } finally {
      Object.defineProperty(Storage.prototype, 'setItem', real);
      Object.defineProperty(Storage.prototype, 'getItem', realGet);
    }
  });
  it('search text is not part of what is remembered', () => {
    saveFilters(A, { open: true, group: 'all', tier: 'All', usage: 'All', query: 'rifle' } as never);
    expect(JSON.stringify(JSON.parse(localStorage.getItem(FILTER_MEMORY_KEY)!))).not.toContain('rifle');
  });
});
