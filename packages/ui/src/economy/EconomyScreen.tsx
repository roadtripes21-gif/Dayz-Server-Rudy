import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Proposal, StudioApi, TypesData } from '../api';
import { Shell } from '../shell/Shell';
import { ModalDialog } from '../shell/ModalDialog';
import { errorText as msg, SEND_RUNNING, SentBanner, useLeaveProtection, useSender, type SendJob } from '../shell/unsent';
import { ItemRow, editState, sameEditText, type Edit } from './ItemRow';
import { ruleText } from '../proposals/model';
import { loadFilters, saveFilters } from './filterMemory';
import { ALL, applyFilters, buildFilters, buildGroups, buildRows, isVanillaFile, keptOnlyByEdit, parseWhole, sectionsOf, warningSummary, type EcoRow } from './model';

const Pill = ({ tone, children, title }: { tone: string; children: React.ReactNode; title?: string }) => <span className={`pill ${tone}`} title={title}>{children}</span>;

const defaultFile = (files: { path: string }[]) => (files.find((f) => isVanillaFile(f.path)) ?? files[0])?.path ?? null;

export function EconomyScreen({ api }: { api: StudioApi }) {
  const [files, setFiles] = useState<string[] | null>(null);
  const [file, setFile] = useState<string | null>(null);
  const [data, setData] = useState<TypesData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [group, setGroup] = useState(ALL);
  const [tier, setTier] = useState('All');
  const [usage, setUsage] = useState('All');
  const [query, setQuery] = useState('');
  // T2 (DV-058): whether the Group, Tier and Usage rows are showing, and the types file whose remembered choice has been put back.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [restoredFor, setRestoredFor] = useState<string | null>(null);
  const [pendingFile, setPendingFile] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [focusName, setFocusName] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, string[]>>({});
  const [sent, setSent] = useState<{ made: Proposal[] } | null>(null);
  const { busy, busyRef, send: sendJobs } = useSender(api);
  // F-158: every edit of an item's nominal box takes a new number; a price-preview answer counts only while its number is still the item's latest.
  const seqs = useRef<Record<string, number>>({});
  const seqNext = useRef(0);
  const fileRef = useRef<string | null>(null);
  fileRef.current = file;

  useEffect(() => {
    let live = true;
    api.listTypesFiles().then((l) => {
      if (!live) return;
      const ok = l.filter((f) => f.ok !== false);
      setFiles(ok.map((f) => f.path));
      setFile(defaultFile(ok));
    }).catch((e) => live && setError(msg(e)));
    return () => { live = false; };
  }, [api]);

  const loadOpen = useCallback(async (path: string) => {
    try {
      const all = await api.listProposals();
      const map: Record<string, string[]> = {};
      for (const p of all) {
        if (!['pending', 'approved', 'stale', 'unconfirmed'].includes(p.status) || p.kind !== 'types' || p.request.file !== path) continue;
        (map[String(p.request.name)] ??= []).push(p.id);
      }
      setOpen(map);
    } catch { /* the list is only a hint */ }
  }, [api]);

  useEffect(() => {
    if (!file) return;
    let live = true;
    seqs.current = {}; // a price preview still on its way for the old file must be ignored (F-007)
    setData(null); setEdits({}); setQuery(''); setGroup(ALL); setTier('All'); setUsage('All'); setFiltersOpen(false); setRestoredFor(null); setFocusName(null); setSent(null);
    api.getTypes(file).then((d) => live && setData(d)).catch((e) => live && setError(msg(e)));
    void loadOpen(file);
    return () => { live = false; };
  }, [api, file, loadOpen]);

  const rows = useMemo(() => (data ? buildRows(data) : []), [data]);
  const groups = useMemo(() => buildGroups(rows), [rows]);
  const filters = useMemo(() => (data ? buildFilters(rows, data) : { tiers: [], usages: [] }), [rows, data]);
  const warnings = useMemo(() => (data ? warningSummary(data) : []), [data]);
  const current = groups.find((g) => g.key === group);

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

  const byName = useMemo(() => new Map(rows.map((r) => [r.name, r])), [rows]);
  const state = (r: EcoRow) => editState(r, edits[r.name]);
  // Only rows that have an edit are looked at (not all 2,000+ rows on every keystroke).
  const dirty = useMemo(() => Object.keys(edits).map((n) => byName.get(n)).filter((r): r is EcoRow => !!r && r.editable && !!editState(r, edits[r.name])).sort((a, b) => a.id - b.id), [edits, byName]);
  const canSend = !busy && dirty.length > 0 && dirty.every((r) => { const s = state(r)!; return s.valid && !s.e.pending && !s.e.failed; });

  const pinned = useMemo(() => new Set(dirty.map((r) => r.id)), [dirty]);
  const sel = { group, tier, usage, query };
  const visible = useMemo(() => applyFilters(rows, sel, pinned), [rows, group, tier, usage, query, pinned]); // eslint-disable-line react-hooks/exhaustive-deps
  const sections = useMemo(() => sectionsOf(visible), [visible]);
  const keptByEdit = useMemo(() => keptOnlyByEdit(rows, sel, pinned), [rows, group, tier, usage, query, pinned]); // eslint-disable-line react-hooks/exhaustive-deps
  // Leaving with unsent edits or a running send asks first (steps 7c and 7d; shared with S-05 in shell/unsent).
  const leaveDialog = useLeaveProtection({ unsent: dirty.length, busy, otherDialogOpen: !!pendingFile });
  const patch = useCallback((name: string, f: (e: Edit) => Edit, r: EcoRow) =>
    setEdits((cur) => ({ ...cur, [name]: f(cur[name] ?? { nominal: String(r.nominal), min: String(r.min), minTouched: false, hint: null, pending: false }) })), []);

  const onNominal = useCallback((r: EcoRow, text: string) => {
    if (busyRef.current) return; // nothing can be typed while a send runs
    const reqFile = file;
    const seq = (seqs.current[r.name] = ++seqNext.current); // this edit is now the latest; every older answer for the item is stale (also when the text is invalid or the original)
    const n = parseWhole(text);
    if (n === null || n === r.nominal) {
      patch(r.name, (e) => ({ ...e, nominal: text, hint: null, pending: false, failed: false, min: e.minTouched ? e.min : String(r.min) }), r);
      return;
    }
    patch(r.name, (e) => ({ ...e, nominal: text, pending: true, failed: false, hint: null }), r); // no computed min from an older nominal while this one loads (F-157)
    api.previewMin(file!, r.name, n).then((p) => {
      if (fileRef.current !== reqFile || seqs.current[r.name] !== seq) return; // the file changed, or a newer edit of this box was made, since the question was asked
      patch(r.name, (e) => ({ ...e, pending: false, failed: false, hint: { computed: p.minComputed, rule: p.rule }, min: e.minTouched ? e.min : String(p.minComputed) }), r);
    }).catch((err) => {
      if (fileRef.current !== reqFile || seqs.current[r.name] !== seq) return;
      patch(r.name, (e) => ({ ...e, pending: false, failed: true, hint: null }), r);
      setError(msg(err));
    });
  }, [api, file, patch]);
  const onMin = useCallback((r: EcoRow, text: string) => { if (busyRef.current) return; patch(r.name, (e) => ({ ...e, min: text, minTouched: e.minTouched || e.pending || text.trim() !== String(e.hint ? e.hint.computed : r.min) }), r); }, [patch]);
  const useComputed = useCallback((r: EcoRow) => { if (busyRef.current) return; patch(r.name, (e) => (e.hint ? { ...e, min: String(e.hint.computed), minTouched: false } : e), r); }, [patch]);

  async function send() {
    if (!canSend || !file) return;
    const sendFile = file; // the file the send was started for: every proposal is made for it, whatever happens to the screen meanwhile
    const jobs: SendJob[] = dirty.map((r) => {
      const st = state(r)!; const snap = edits[r.name]!;
      const request: Record<string, unknown> = { kind: 'types', file: sendFile, name: r.name };
      if (st.nominalChanged) request.nominal = st.n;
      if (st.nominalChanged || st.minChanged) request.min = st.m;
      // only this row's edit goes, and only if its text is still what was sent
      return { request, onSent: () => setEdits((cur) => { if (!sameEditText(snap, cur[r.name])) return cur; const { [r.name]: _gone, ...rest } = cur; return rest; }) };
    });
    await sendJobs(jobs, {
      start: () => { setError(null); setSent(null); },
      error: setError,
      refresh: async () => { if (fileRef.current === sendFile) await loadOpen(sendFile); },
      done: (made) => { if (fileRef.current === sendFile && made.length) setSent({ made }); },
    });
  }

  const focusRow = focusName ? byName.get(focusName) ?? null : null;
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
    <Shell api={api} title="Economy: how much spawns" current="economy">
      <div className="body">
        <section className="pmain eco">
          {error ? <div role="alert" className="alert flat">{error}</div> : null}
          {files && files.length === 0 ? <div className="card empty">No readable types file was found in the working copy.</div> : null}
          {file ? (
            <>
              <div className="eco-head">
                <div className="eco-intro"><b>Nominal</b> is how many of an item the economy aims to keep on the map and <b>min</b> is when it spawns more. Change a number and send it as a proposal. Nothing is written until you approve it.</div>
                <label className="filebox">Types file
                  <select value={file} disabled={busy} onChange={(e) => (dirty.length || busy ? setPendingFile(e.target.value) : setFile(e.target.value))} aria-label="Types file">
                    {files!.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </label>
              </div>
              {!isVanillaFile(file) ? (
                <div role="note" aria-label="Mod file" className="note warn" data-testid="mod-notice">
                  <b>This is a mod file.</b> A mod update may overwrite edits made here. Studio's plan after a mod update (D-018) is to re-read the mod config and report what changed before suggesting anything; that part is not built yet. You can still edit and send changes.
                </div>
              ) : null}
              {data && !data.ok ? <div role="alert" className="alert flat">This file is read-only: {data.issues.join(' ')}</div> : null}
              {data?.ok ? (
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
                              {(r) => <ItemRow key={r.id} r={r} e={edits[r.name]} proposals={open[r.name]} locked={busy} onNominal={onNominal} onMin={onMin} onUseComputed={useComputed} onFocus={setFocusName} />}
                            </SectionRows>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                  <div className="card foot ecofoot">
                    {sent ? <SentBanner made={sent.made} /> : <span className="selected-line">{dirty.length ? `${dirty.length} change${dirty.length === 1 ? '' : 's'} ready to send` : 'No changes yet'}</span>}
                    <button type="button" className="btn pri" disabled={!canSend} onClick={() => void send()}>{dirty.length ? `Send ${dirty.length} change${dirty.length === 1 ? '' : 's'} to Proposals` : 'Send changes to Proposals'}</button>
                  </div>
                </>
              ) : !error ? <div className="card empty">Reading the types file…</div> : null}
            </>
          ) : null}
        </section>
        <aside className="adv wide" aria-label="Advisor">
          {focusRow ? (
            <div className="card tight" data-testid="item-detail">
              <div className="adv-title mono">{focusRow.name}</div>
              <div className="what">Category: {focusRow.category ?? 'No category'}</div>
              <div className="what">Tiers: {focusRow.tiers.length ? focusRow.tiers.map((t) => t.label).join(', ') : 'none'}</div>
              <div className="what">Usages: {focusRow.usages.length ? focusRow.usages.map((t) => t.label).join(', ') : 'none'}</div>
              {focusRow.locked ? <div className="what">Locked: {focusRow.lockedReason}</div> : null}
            </div>
          ) : null}
          <div className="card tight">
            <div className="lab">Names this file uses</div>
            {data?.limits?.ok ? <div className="what">Checked against {data.limits.path}.</div> : null}
            {data && !data.limits?.ok ? <div className="what">{data.warnings[0] ?? 'Names were not checked.'}</div> : null}
            {data?.limits?.ok && warnings.length === 0 ? <div className="what">Every category, tier and usage in this file is defined.</div> : null}
            {warnings.length ? <ul className="notes">{warnings.map((w) => <li key={w.key}>{w.text}</li>)}</ul> : null}
            {warnings.length ? <div className="sub">These are warnings only. Studio does not change names in this version.</div> : null}
          </div>
          <div className="card tight dark">
            <div className="lab">How the min is chosen</div>
            <div className="what">Raising a nominal from 0: min is 60% of the new nominal, rounded up. Otherwise the min keeps its ratio to the nominal, rounded up, never above it. You can always change it.</div>
          </div>
        </aside>
      </div>
      {pendingFile ? (
        busy ? (
          <ModalDialog title="A send is still running" confirmLabel="Switch anyway" onCancel={() => setPendingFile(null)} onConfirm={() => { setFile(pendingFile); setPendingFile(null); }}>
            {SEND_RUNNING} Switching the Types file does not stop it. The rest are still made for this file.
          </ModalDialog>
        ) : (
          <ModalDialog title="Switch file and lose your edits?" confirmLabel="Discard the edits and switch" onCancel={() => setPendingFile(null)} onConfirm={() => { setFile(pendingFile); setPendingFile(null); }}>
            You have {dirty.length} unsent change{dirty.length === 1 ? '' : 's'}. Switching the Types file will discard {dirty.length === 1 ? 'it' : 'them'}. Nothing has been written or proposed.
          </ModalDialog>
        )
      ) : null}
      {leaveDialog}
    </Shell>
  );
}

function SectionRows({ label, rows, undef, children }: { label: string; rows: EcoRow[]; undef: boolean; children: (r: EcoRow) => React.ReactNode }) {
  return (
    <>
      <tr className="sect" data-testid={`section-${label}`}>
        <td colSpan={5}><b>{label}</b> <span className="sub">{rows.length} item{rows.length === 1 ? '' : 's'}</span>{undef ? <> <Pill tone="warn">not defined in cfglimitsdefinition</Pill></> : null}</td>
      </tr>
      {rows.map(children)}
    </>
  );
}
