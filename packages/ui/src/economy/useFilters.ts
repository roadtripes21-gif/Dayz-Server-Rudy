// Economy, Advanced: the Group, Tier and Usage filters and the search box. The filters are remembered for each types file (T2, DV-058).
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import type { TypesData } from '../api';
import { loadFilters, saveFilters } from './filterMemory';
import { ALL, buildFilters, buildGroups, type EcoRow } from './model';

export function useFilters(file: string | null, data: TypesData | null, rows: EcoRow[]) {
  const [group, setGroup] = useState(ALL);
  const [tier, setTier] = useState('All');
  const [usage, setUsage] = useState('All');
  const [query, setQuery] = useState('');
  // T2 (DV-058): whether the Group, Tier and Usage rows are showing, and the types file whose remembered choice has been put back.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [restoredFor, setRestoredFor] = useState<string | null>(null);
  const groups = useMemo(() => buildGroups(rows), [rows]);
  const filters = useMemo(() => (data ? buildFilters(rows, data) : { tiers: [], usages: [] }), [rows, data]);

  // T2 (DV-058): once a file's items are read, put back what was remembered for that file (names it no longer has are dropped), and open the
  // filters by themselves when any of them is on. From then on every change is remembered for that file. Search text is never remembered.
  // A layout effect, so the choice is in place before the items can be clicked: a plain effect could run after a quick "Show filters"
  // click and fold the filters again (seen as a CI test failure on Windows, block 3).
  useLayoutEffect(() => {
    if (!file || !data?.ok || data.path !== file || restoredFor === file) return;
    const c = loadFilters(file, { groups: [ALL, ...groups.map((g) => g.key)], tiers: ['All', ...filters.tiers.map((t) => t.key)], usages: ['All', ...filters.usages.map((u) => u.key)] });
    setGroup(c.group); setTier(c.tier); setUsage(c.usage);
    setFiltersOpen(c.open || c.group !== ALL || c.tier !== 'All' || c.usage !== 'All');
    setRestoredFor(file);
  }, [file, data, groups, filters, restoredFor]);
  useEffect(() => {
    if (!file || restoredFor !== file) return;
    saveFilters(file, { open: filtersOpen, group, tier, usage });
  }, [file, restoredFor, filtersOpen, group, tier, usage]);

  const clear = useCallback(() => { setQuery(''); setGroup(ALL); setTier('All'); setUsage('All'); setFiltersOpen(false); setRestoredFor(null); }, []);
  return { group, setGroup, tier, setTier, usage, setUsage, query, setQuery, filtersOpen, setFiltersOpen, groups, filters, clear };
}
export type Filters = ReturnType<typeof useFilters>;
