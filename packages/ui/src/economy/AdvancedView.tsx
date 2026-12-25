// Economy, Advanced: every item of the file under its group, with the filters and the search box.
import { useMemo, type ReactNode } from 'react';
import { ItemRow, Pill } from './ItemRow';
import { ALL, applyFilters, keptOnlyByEdit, sectionsOf, type EcoRow } from './model';
import { catKey } from './percent';
import type { InProposals } from './states';
import type { Changes } from './useChanges';
import type { Filters } from './useFilters';

export function AdvancedView({ rows, filter, changes, proposals: { open, openGroups }, busy, onFocus }: { rows: EcoRow[]; filter: Filters; changes: Changes; proposals: InProposals; busy: boolean; onFocus: (name: string) => void }) {
  const { group, setGroup, tier, setTier, usage, setUsage, query, setQuery, filtersOpen, setFiltersOpen, groups, filters } = filter;
  const { edits, released } = changes; const { dirty } = changes.unsent;
  const current = groups.find((g) => g.key === group);
  const pinned = useMemo(() => new Set(dirty.map((r) => r.id)), [dirty]);
  const sel = { group, tier, usage, query };
  const visible = useMemo(() => applyFilters(rows, sel, pinned), [rows, group, tier, usage, query, pinned]); // eslint-disable-line react-hooks/exhaustive-deps
  const sections = useMemo(() => sectionsOf(visible), [visible]);
  const keptByEdit = useMemo(() => keptOnlyByEdit(rows, sel, pinned), [rows, group, tier, usage, query, pinned]); // eslint-disable-line react-hooks/exhaustive-deps
  const chips = (label: string, list: { key: string; label: string; warn?: string }[], value: string, set: (k: string) => void) => (
    <div className="chiprow" role="group" aria-label={label}>
      <span className="lab chiplab">{label}</span>
      {[{ key: 'All', label: 'All' }, ...list].map((c) => (
        <button key={c.key} type="button" className={`chp${value === c.key ? ' on' : ''}${(c as { warn?: string }).warn ? ' warnchip' : ''}`} aria-pressed={value === c.key}
          title={(c as { warn?: string }).warn} onClick={() => set(c.key)}>{(c as { warn?: string }).warn ? <span aria-hidden="true">⚠ </span> : null}{c.label}</button>
      ))}
    </div>
  );

  return (
    <>
      <div className="chipbox">
        <div className={`filters${filtersOpen ? ' open' : ''}`}>
          <div className="filterbar" data-testid="filter-summary">
            <button type="button" className="fold" aria-expanded={filtersOpen} aria-controls="eco-filter-rows" onClick={() => setFiltersOpen((o) => !o)}>{filtersOpen ? 'Hide filters' : 'Show filters'}</button>
            <span className="active">
              <span className="chp static"><b>Group</b>{group === ALL ? 'All' : current?.label ?? group}</span>
              <span className="chp static"><b>Tier</b>{filters.tiers.find((t) => t.key === tier)?.label ?? tier}</span>
              <span className="chp static"><b>Usage</b>{filters.usages.find((u) => u.key === usage)?.label ?? usage}</span>
            </span>
            <span className="sub">Showing {visible.length} of {rows.length} items. An item with several tiers or usages shows under each of them.</span>
          </div>
          {filtersOpen ? (
        <div className="filterrows" id="eco-filter-rows">
        <div className="chiprow" role="group" aria-label="Group">
          <span className="lab chiplab">Group</span>
          {[{ key: ALL, label: 'All', count: rows.length, warning: undefined as string | undefined }, ...groups].map((g) => (
            <button key={g.key} type="button" className={`chp${group === g.key ? ' on' : ''}`} aria-pressed={group === g.key} onClick={() => setGroup(g.key)}>
              {g.label}<span className="cnt">{g.count}</span>
            </button>
          ))}
        </div>
        {chips('Tier', filters.tiers, tier, setTier)}
        {chips('Usage', filters.usages, usage, setUsage)}
        </div>
          ) : null}
        </div>
        <div className="searchrow">
          <span className="lab chiplab">Search</span>
          <input type="search" className="searchbox" aria-label="Search items by name" placeholder="Part of an item name" value={query} autoComplete="off" spellCheck={false}
            onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape' && query) { e.preventDefault(); setQuery(''); } }} />
          {query ? <button type="button" className="btn" aria-label="Clear search" onClick={() => setQuery('')}>Clear</button> : null}
        </div>
        {keptByEdit ? <div role="note" className="note warn" data-testid="kept-note">{keptByEdit} shown only because of unsent edits.</div> : null}
        {current?.warning ? <div role="note" className="note warn">{current.warning}</div> : null}
      </div>
      <div className="card grow table-card eco-table">
        {visible.length === 0 ? <div className="empty">No items match these filters.</div> : (
          <table>
            <thead><tr><th>Item</th><th>Nominal</th><th>Min</th><th>Tier</th><th>Usage</th></tr></thead>
            <tbody>
              {sections.map((s) => (
                <SectionRows key={s.label} label={s.label} rows={s.rows} undef={s.rows[0]!.groupKey === 'undef'}>
                  {(r) => { const planned = changes.plannedOf(r); return <ItemRow key={r.id} r={r} e={planned ? undefined : edits[r.name]} planned={planned} back={released[r.name]} canRelease={!openGroups[catKey(r.category)] && !open[r.name]} shut={!!openGroups[catKey(r.category)]} onRelease={changes.onRelease} onUnrelease={changes.onUnrelease} proposals={open[r.name]} kept={!!edits[r.name]?.keep && changes.activeRef.current.has(catKey(r.category))} onDrop={changes.onDrop} locked={busy} onNominal={changes.onNominal} onMin={changes.onMin} onUseComputed={changes.onUseComputed} onFocus={onFocus} />; }}
                </SectionRows>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

function SectionRows({ label, rows, undef, children }: { label: string; rows: EcoRow[]; undef: boolean; children: (r: EcoRow) => ReactNode }) {
  return (
    <>
      <tr className="sect" data-testid={`section-${label}`}>
        <td colSpan={5}><b>{label}</b> <span className="sub">{rows.length} item{rows.length === 1 ? '' : 's'}</span>{undef ? <> <Pill tone="warn">not defined in cfglimitsdefinition</Pill></> : null}</td>
      </tr>
      {rows.map(children)}
    </>
  );
}
