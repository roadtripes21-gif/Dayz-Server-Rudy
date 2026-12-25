import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Proposal, StudioApi, TypesData } from '../api';
import { Shell } from '../shell/Shell';
import { ModalDialog } from '../shell/ModalDialog';
import { errorText as msg, SEND_RUNNING, SentBanner, useLeaveProtection, useSender, type SendJob } from '../shell/unsent';
import { ItemRow, editState, sameEditText, type Edit } from './ItemRow';
import { ruleText } from '../proposals/model';
import { loadFilters, saveFilters } from './filterMemory';
import { SimpleView, type CategoryState } from './SimpleView';
import { buildCategories, catKey, loadMode, parsePercent, planCategory, saveMode, waitText, type Category, type CategoryPlan, type EconomyMode, type Release } from './percent';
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
  // E1: the percentages typed or dragged since the file was read (every other box shows the remembered one), and the categories with an open percentage proposal
  const [mode, setMode] = useState<EconomyMode>(loadMode);
  const [percents, setPercents] = useState<Record<string, string>>({});
  /** Items put back to stock, and stock amounts typed, that go with the next percentage proposal. */
  const [released, setReleased] = useState<Record<string, Release>>({});
  const [openGroups, setOpenGroups] = useState<Record<string, { id: string; percent: number }[]>>({});
  /** The last question for the open proposals failed: what is locked or marked here may be out of date. */
  const [openUnknown, setOpenUnknown] = useState(false);
  /** "Check again" is reading: what would be sent may be about to change, so Send waits for it. */
  const [looking, setLooking] = useState(false);
  const lookSeq = useRef(0);
  const [chosenCat, setChosenCat] = useState('');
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

  /** Only the answer to the latest question counts: one for the file that was open before must not touch what is typed for this one (Codex X-3 of 23 Dec). */
  const openSeq = useRef(0);
  const loadOpen = useCallback(async (path: string) => {
    const mine = ++openSeq.current;
    try {
      const all = await api.listProposals();
      if (mine !== openSeq.current) return;
      const map: Record<string, string[]> = {}; const groups: typeof openGroups = {};
      for (const p of all) {
        if (!['pending', 'approved', 'stale', 'unconfirmed'].includes(p.status) || p.request.file !== path) continue;
        if (p.kind === 'types') (map[String(p.request.name)] ??= []).push(p.id);
        if (p.kind === 'types-percent') {
          (groups[catKey(p.request.category as string | null)] ??= []).push({ id: p.id, percent: Number(p.request.percent) });
          for (const name of new Set(p.preview.fields.map((f) => f.item))) (map[name] ??= []).push(p.id);
        }
      }
      setOpen(map); setOpenGroups(groups); setOpenUnknown(false);
    } catch { if (mine === openSeq.current) setOpenUnknown(true); } // what was known stays, and the screen says so: without the list he could send the same thing twice
  }, [api]);

  useEffect(() => {
    if (!file) return;
    let live = true;
    lookSeq.current++; setLooking(false);
    seqs.current = {}; // a price preview still on its way for the old file must be ignored (F-007)
    setData(null); setEdits({}); setPercents({}); setReleased({}); setChosenCat(''); setOpen({}); setOpenGroups({}); setOpenUnknown(false); setQuery(''); setGroup(ALL); setTier('All'); setUsage('All'); setFiltersOpen(false); setRestoredFor(null); setFocusName(null); setSent(null);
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
  const byNameRef = useRef(byName); byNameRef.current = byName;
  const editsRef = useRef(edits); editsRef.current = edits;
  const state = (r: EcoRow) => editState(r, edits[r.name]);
  // Only rows that have an edit are looked at (not all 2,000+ rows on every keystroke).
  const dirty = useMemo(() => Object.keys(edits).map((n) => byName.get(n)).filter((r): r is EcoRow => !!r && r.editable && !!editState(r, edits[r.name])).sort((a, b) => a.id - b.id), [edits, byName]);

  // E1: what each category's percentage does to its items' stock amounts. Items the owner set himself, and items already in an open proposal, are left out of it.
  const remembered = useMemo(() => new Map((data?.remembered.percents ?? []).map((p) => [catKey(p.category), p.percent])), [data]);
  const categories = useMemo(() => buildCategories(rows), [rows]);
  const planMemo = useRef(new Map<string, { cat: Category; sig: string; plan: CategoryPlan }>()); // the same rows (of this file, as read now: Codex X-3), percentage and items give the same objects, so unchanged rows are not drawn again
  const states = useMemo((): CategoryState[] => categories.map((cat) => {
    // Codex X-3 of 24 Dec: the open proposals can come in late, or change. What he typed or chose is worked out as if this category had none, so that it stays, is counted
    // and is said; `plan` (what is shown for the items, and sent) stays empty while it has one.
    const proposals = openGroups[cat.key]?.map((p) => p.id);
    const waits = (r: EcoRow) => !!open[r.name]?.some((id) => !proposals?.includes(id)); // a proposal of its own, not the category's
    const waiting = cat.rows.filter((r) => r.editable && waits(r)).map((r) => r.name);
    const was = remembered.get(cat.key) ?? 100;
    const text = percents[cat.key] ?? String(was);
    const percent = parsePercent(text);
    const touched = cat.rows.filter((r) => r.editable && !waits(r) && r.name in released);
    const follow = touched.filter((r) => released[r.name]!.back).map((r) => r.name);
    /** Its percentage was set just now, or one of its items put back to stock or given another stock amount. Only then does an item typed back to today's number hold something off. */
    const active = percents[cat.key] !== undefined || touched.length > 0;
    const typedRows = cat.rows.filter((r) => r.editable && !waits(r) && ((active && edits[r.name]?.keep) || editState(r, edits[r.name])));
    const badStock = touched.some((r) => released[r.name]!.stock !== null && parseWhole(released[r.name]!.stock!) === null);
    let plan: CategoryPlan | null = null; let behind = 0; let ready = false; let held = 0; let tooHigh: CategoryState['tooHigh'] = new Map();
    const keep = typedRows.filter((r) => !editState(r, edits[r.name])).map((r) => r.name);
    if (percent !== null && !badStock) {
      const except = [...typedRows.map((r) => r.name), ...waiting];
      const stock = Object.fromEntries(touched.flatMap((r) => (released[r.name]!.stock === null ? [] : [[r.name, parseWhole(released[r.name]!.stock!)!]])));
      const sig = JSON.stringify([percent, except, follow, stock]); const hit = planMemo.current.get(cat.key);
      const p = hit?.cat === cat && hit.sig === sig ? hit.plan : planCategory(cat, percent, { except, follow, stock });
      planMemo.current.set(cat.key, { cat, sig, plan: p });
      ready = active && (p.plan.changed.length > 0 || percent !== was || p.plan.stock.length > 0 || touched.some((r) => r.own && follow.includes(r.name)) || typedRows.some((r) => r.own !== 'hand' && keep.includes(r.name)));
      tooHigh = proposals ? new Map([...p.tooHigh].filter(([x]) => !ready && !open[x])) : p.tooHigh;
      if (ready && proposals) held = Math.max(1, p.plan.changed.length); else if (ready) plan = p; else behind = p.plan.changed.length; // untouched: how many items are not at the remembered percentage
    } else if (proposals) held = 1;
    const heldNumber = held > 0 && percents[cat.key] !== undefined && (percent !== was || !touched.length);
    const heldText = held ? waitText('category', !heldNumber ? 'what you chose for its items' : percent === null ? 'what you typed' : `your ${percent}%`, !heldNumber ? 'undo it in the list below' : percent === null ? 'drop what you typed' : 'drop your number', proposals!.length, openGroups[cat.key]!.map((p) => p.percent)) : null;
    // for an item with a proposal of its own: a typed stock amount, or "Kept as it is". ("Back to stock" is said on its row but not counted: finding A-9.)
    held += cat.rows.filter((r) => r.editable && waits(r) && (released[r.name] ? released[r.name]!.stock !== null : active && !!edits[r.name]?.keep && !editState(r, edits[r.name]))).length;
    const byHand = cat.rows.reduce((sum, r) => { const s = r.editable ? editState(r, edits[r.name]) : null; return s?.valid ? sum + s.n! - r.nominal! : sum; }, 0);
    const left = proposals ? [] : cat.rows.filter((r) => r.own && !typedRows.includes(r) && !follow.includes(r.name) && !open[r.name]);
    return { cat, text, was, plan, behind, tooHigh, badStock, active, keep: plan ? keep : [], own: left.filter((r) => r.own === 'hand').length, outside: left.filter((r) => r.own === 'outside').length, after: (plan?.plan.totals.after ?? cat.total) + byHand, typed: typedRows.length, waiting: waiting.length, proposals, set: percents[cat.key] !== undefined, held, heldText, heldNumber };
  }), [categories, edits, open, openGroups, percents, released, remembered]);
  const plannedOf = useCallback((r: EcoRow) => states.find((s) => s.cat.key === catKey(r.category))?.plan?.items.get(r.name), [states]);
  const plannedRef = useRef(plannedOf);
  plannedRef.current = plannedOf;
  const groupsReady = states.filter((s) => s.plan);
  const plannedCount = groupsReady.reduce((sum, s) => sum + s.plan!.plan.changed.length, 0);
  const badPercents = states.filter((s) => !s.proposals && (parsePercent(s.text) === null || s.badStock)).length;
  /** Percentages to remember that change no number now. */
  const quiet = groupsReady.filter((s) => !s.plan!.plan.changed.length).length;
  const heldIn = states.filter((s) => s.held);
  const held = heldIn.reduce((sum, s) => sum + s.held, 0);
  const unsent = dirty.length + plannedCount + badPercents + quiet + held;
  const readyIn = [...groupsReady.map((s) => s.cat.key), ...dirty.map((r) => catKey(r.category))];
  const changedCategories = new Set(readyIn).size;
  const canSend = !busy && !looking && dirty.length + plannedCount + quiet > 0 && !badPercents && dirty.every((r) => { const s = state(r)!; return s.valid && !s.e.pending && !s.e.failed; });

  const pinned = useMemo(() => new Set(dirty.map((r) => r.id)), [dirty]);
  const sel = { group, tier, usage, query };
  const visible = useMemo(() => applyFilters(rows, sel, pinned), [rows, group, tier, usage, query, pinned]); // eslint-disable-line react-hooks/exhaustive-deps
  const sections = useMemo(() => sectionsOf(visible), [visible]);
  const keptByEdit = useMemo(() => keptOnlyByEdit(rows, sel, pinned), [rows, group, tier, usage, query, pinned]); // eslint-disable-line react-hooks/exhaustive-deps
  // Leaving with unsent edits or a running send asks first (steps 7c and 7d; shared with S-05 in shell/unsent).
  const leaveDialog = useLeaveProtection({ unsent, busy, otherDialogOpen: !!pendingFile });
  const patch = useCallback((name: string, f: (e: Edit) => Edit, r: EcoRow) =>
    setEdits((cur) => {
      // E1: the first edit of an item starts from the numbers on the screen, which are the percentage's when it changes the item
      const p = plannedRef.current(r);
      const from = cur[name] && (cur[name].keep || editState(r, cur[name]) || !p) ? cur[name] : { nominal: String(p?.newNominal ?? r.nominal), min: String(p?.newMin ?? r.min), minTouched: false, hint: null, pending: false };
      return { ...cur, [name]: f(from) };
    }), []);
  const activeRef = useRef(new Set<string>());
  activeRef.current = new Set(states.filter((s) => s.active).map((s) => s.cat.key));
  /** Is this item's category being worked out now (its percentage was set, or one of its items put back to stock)? Then its own number, even today's, holds the percentage off. */
  const underPercent = (r: EcoRow) => activeRef.current.has(catKey(r.category));
  const releasedRef = useRef(released);
  releasedRef.current = released;
  /** Puts an item back to stock (null), so that the category's percentage decides its number again; or gives it another stock amount (text), which never does that for an item the owner set himself (Codex X-6 of 23 Dec). The last thing done to an item counts. */
  const onRelease = useCallback((r: EcoRow, text: string | null) => {
    if (busyRef.current) return;
    const same = text !== null && parseWhole(text) === r.stock?.nominal; // the stock amount it has: nothing is asked
    if (same && !(r.name in releasedRef.current)) return;
    onDrop(r);
    setReleased((cur) => {
      const { [r.name]: was = { stock: null, back: false }, ...rest } = cur;
      const next: Release = text === null ? { ...was, back: true } : { ...was, stock: same ? null : text };
      return next.back || next.stock !== null ? { ...cur, [r.name]: next } : rest;
    });
  }, [busyRef]); // eslint-disable-line react-hooks/exhaustive-deps
  const onUnrelease = useCallback((r: EcoRow) => { if (!busyRef.current) setReleased((cur) => { if (!(r.name in cur)) return cur; const { [r.name]: _gone, ...rest } = cur; return rest; }); }, [busyRef]);
  const onPercent = useCallback((key: string, text: string) => { if (!busyRef.current) setPercents((cur) => ({ ...cur, [key]: text })); }, [busyRef]);
  const onDropPercent = useCallback((key: string) => { if (!busyRef.current) setPercents((cur) => { const { [key]: _gone, ...rest } = cur; return rest; }); }, [busyRef]);
  const onDrop = useCallback((r: EcoRow) => {
    if (busyRef.current) return;
    seqs.current[r.name] = ++seqNext.current; // an answer still on its way for the dropped number is ignored
    setEdits((cur) => { const { [r.name]: _gone, ...rest } = cur; return rest; });
  }, [busyRef]);

  const onNominal = useCallback((r: EcoRow, text: string) => {
    if (busyRef.current) return; // nothing can be typed while a send runs
    const reqFile = file;
    const seq = (seqs.current[r.name] = ++seqNext.current); // this edit is now the latest; every older answer for the item is stale (also when the text is invalid or the original)
    onUnrelease(r);
    const n = parseWhole(text);
    if (n === null || n === r.nominal) {
      patch(r.name, (e) => ({ ...e, nominal: text, hint: null, pending: false, failed: false, keep: n !== null && underPercent(r), min: e.minTouched ? e.min : String(r.min) }), r);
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
  const onMin = useCallback((r: EcoRow, text: string) => { if (busyRef.current) return; onUnrelease(r); patch(r.name, (e) => ({ ...e, min: text, keep: e.keep || underPercent(r), minTouched: e.minTouched || e.pending || text.trim() !== String(e.hint ? e.hint.computed : r.min) }), r); }, [patch]);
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
    // E1: one proposal for each category percentage; the items left out are the ones with their own number or their own open proposal
    for (const { cat, plan, keep } of groupsReady) {
      const names = cat.rows.map((r) => r.name).filter((x) => x in released && !open[x]);
      const follow = names.filter((x) => released[x]!.back); const stock = Object.fromEntries(names.filter((x) => released[x]!.stock !== null).map((x) => [x, parseWhole(released[x]!.stock!)!]));
      const sentPercent = percents[cat.key]; const sentBack = released;
      jobs.push({
        request: { kind: 'types-percent', file: sendFile, category: cat.category, percent: plan!.percent, except: plan!.plan.excepted.filter((x) => !keep.includes(x)),
          ...(keep.length ? { keep } : {}), ...(follow.length ? { follow } : {}), ...(Object.keys(stock).length ? { stock } : {}) },
        onSent: () => {
          setPercents((cur) => { if (cur[cat.key] !== sentPercent) return cur; const { [cat.key]: _gone, ...rest } = cur; return rest; });
          setReleased((cur) => Object.fromEntries(Object.entries(cur).filter(([x, v]) => !names.includes(x) || sentBack[x] !== v)));
          setEdits((cur) => Object.fromEntries(Object.entries(cur).filter(([x]) => !keep.includes(x)))); // kept as it is: that went with the percentage
        },
      });
    }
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

  /**
   * He may have rejected or approved a proposal in another window, and nothing else looks again while the screen is open. The numbers are read again too: a proposal that is gone may
   * have been approved, and then they are other numbers (fresh review, R-4). What he typed stays.
   */
  async function lookAgain(path: string) {
    const mine = ++lookSeq.current; const latest = () => fileRef.current === path && mine === lookSeq.current; // only the last press counts
    setLooking(true);
    try {
      await loadOpen(path); // first: a proposal that is not in this list any more is in the numbers that are read after it
      const d = await api.getTypes(path);
      if (latest()) { setData(d); followNumbers(d); }
    } catch { if (latest()) setOpenUnknown(true); }
    finally { if (latest()) setLooking(false); }
  }
  /** An edit holds the text of both boxes. A box that still held the old number was not a change, so it shows the new one: otherwise the old number would go along as if he had typed it (second review, 1). */
  function followNumbers(d: TypesData) {
    for (const r of buildRows(d)) {
      const e = editsRef.current[r.name]; const was = byNameRef.current.get(r.name);
      if (!e || !was || (was.nominal === r.nominal && was.min === r.min)) continue;
      if (e.nominal.trim() !== String(was.nominal)) onNominal(r, e.nominal); // his nominal stays; the min that goes with it is worked out again, unless he typed that too
      else setEdits((cur) => ({ ...cur, [r.name]: { ...e, nominal: String(r.nominal), ...(e.min.trim() === String(was.min) ? { min: String(r.min), minTouched: false } : {}) } }));
    }
  }
  const checkAgain = <button type="button" className="link" disabled={busy} onClick={() => { if (file) void lookAgain(file); }}>Check again</button>;

  return (
    <Shell api={api} title="Economy: how much spawns" current="economy">
      <div className="body">
        <section className="pmain eco">
          {error ? <div role="alert" className="alert flat">{error}</div> : null}
          {files && files.length === 0 ? <div className="card empty">No readable types file was found in the working copy.</div> : null}
          {file ? (
            <>
              <div className="eco-head">
                <div className="modes" role="group" aria-label="View">
                  {([['simple', 'Simple', 'Percent of stock, per category'], ['later', 'Intermediate', 'Later, needs subcategories'], ['advanced', 'Advanced', 'Every item: nominal and min']] as const).map(([key, label, sub]) => (
                    <button key={key} type="button" className={`mode${mode === key ? ' on' : ''}`} aria-pressed={mode === key} disabled={key === 'later'} title={key === 'later' ? 'Not built yet' : undefined}
                      onClick={() => { if (key !== 'later') { setMode(key); saveMode(key); } }}><b>{label}</b><span>{sub}</span></button>
                  ))}
                </div>
                <label className="filebox">Types file
                  <select value={file} disabled={busy} onChange={(e) => (unsent || busy ? setPendingFile(e.target.value) : setFile(e.target.value))} aria-label="Types file">
                    {files!.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </label>
              </div>
              {mode === 'advanced' ? <div className="eco-intro"><b>Nominal</b> is how many of an item the economy aims to keep on the map and <b>min</b> is when it spawns more. Change a number and send it as a proposal. Nothing is written until you approve it.</div> : null}
              {!isVanillaFile(file) ? (
                <div role="note" aria-label="Mod file" className="note warn" data-testid="mod-notice">
                  <b>This is a mod file.</b> A mod update may overwrite edits made here. Studio's plan after a mod update (D-018) is to re-read the mod config and report what changed before suggesting anything; that part is not built yet. You can still edit and send changes.
                </div>
              ) : null}
              {data && !data.ok ? <div role="alert" className="alert flat">This file is read-only: {data.issues.join(' ')}</div> : null}
              {data?.ok ? (
                <>
                  {data.remembered.note ? <div role="note" className="note warn" data-testid="renamed-note">{data.remembered.note}</div> : null}
                  {openUnknown ? <div role="note" className="note warn" data-testid="proposals-unknown">Studio could not check what is already in Proposals, so a change you send may be there twice. {checkAgain}</div> : null}
                  {mode === 'simple' && !data.remembered.ok ? (
                    <div role="alert" className="alert flat">Percentages cannot be used right now. {data.remembered.message} You can still change items one by one in Advanced.</div>
                  ) : mode === 'simple' ? (
                    <SimpleView states={states} selected={chosenCat} busy={busy} onSelect={setChosenCat} onPercent={onPercent} onDropPercent={onDropPercent}
                      onFill={(p) => { if (!busyRef.current) setPercents((cur) => ({ ...cur, ...Object.fromEntries(states.filter((s) => !s.proposals).map((s) => [s.cat.key, String(p)])) })); }}
                      tiles={{ items: rows.length, locked: rows.filter((r) => !r.editable).length, tiers: new Set(rows.flatMap((r) => r.tiers.map((t) => t.key))).size, changes: dirty.length + plannedCount + held, categories: new Set([...readyIn, ...heldIn.map((s) => s.cat.key)]).size,
                        before: states.reduce((sum, s) => sum + s.cat.total, 0), after: states.reduce((sum, s) => sum + s.after, 0), rounded: Math.round(states.reduce((sum, s) => sum + (s.plan?.roundedHundredths ?? 0), 0) / 100) }}
                      item={{ edits, open, released, onNominal, onMin, onDrop, onRelease, onUnrelease, onFocus: setFocusName }}
                      onRelease={(rows) => { if (!busyRef.current) for (const r of rows) onRelease(r, null); }} />
                  ) : <>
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
                              {(r) => { const planned = plannedOf(r); return <ItemRow key={r.id} r={r} e={planned ? undefined : edits[r.name]} planned={planned} back={released[r.name]} canRelease={!openGroups[catKey(r.category)] && !open[r.name]} shut={!!openGroups[catKey(r.category)]} onRelease={onRelease} onUnrelease={onUnrelease} proposals={open[r.name]} kept={!!edits[r.name]?.keep && activeRef.current.has(catKey(r.category))} onDrop={onDrop} locked={busy} onNominal={onNominal} onMin={onMin} onUseComputed={useComputed} onFocus={setFocusName} />; }}
                            </SectionRows>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                  </>}
                  <div className="card foot ecofoot">
                    {sent ? <SentBanner made={sent.made} /> : null}
                    <div className="selected-line">
                    {sent || (held && !dirty.length && !plannedCount && !quiet) ? null : <div>{quiet && !plannedCount && !dirty.length ? `No number changes now. Studio will remember what you chose for ${quiet} categor${quiet === 1 ? 'y' : 'ies'}.` : plannedCount ? `${(dirty.length + plannedCount).toLocaleString('en-GB')} item change${dirty.length + plannedCount === 1 ? '' : 's'} ready, in ${changedCategories} categor${changedCategories === 1 ? 'y' : 'ies'}. Nothing is written until you approve them.`
                      : dirty.length ? `${dirty.length} change${dirty.length === 1 ? '' : 's'} ready to send${quiet ? `. Studio will also remember what you chose for ${quiet} categor${quiet === 1 ? 'y' : 'ies'}` : ''}` : 'No changes yet'}</div>}
                    {held ? <div data-testid="held-line">{held.toLocaleString('en-GB')} unsent change{held === 1 ? '' : 's'} in {heldIn.length === 1 ? heldIn[0]!.cat.label : `${heldIn.length} categories`} cannot be sent, because there is already a proposal. {checkAgain}</div> : null}
                    </div>
                    <button type="button" className="btn pri" disabled={!canSend} onClick={() => void send()}>{plannedCount || quiet ? 'Send to Proposals' : dirty.length ? `Send ${dirty.length} change${dirty.length === 1 ? '' : 's'} to Proposals` : 'Send changes to Proposals'}</button>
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
              {focusRow.stock ? <div className="what">Stock: {focusRow.stock.nominal}, min {focusRow.stock.min}{focusRow.stock.first !== focusRow.stock.nominal ? ` (typed by you; it came in as ${focusRow.stock.first})` : ''}</div> : null}
              {focusRow.own ? <div className="what">{focusRow.own === 'hand' ? 'Set by you' : 'Changed outside Studio'}, so percentages leave it alone.</div> : null}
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
            <div className="lab">What stock means</div>
            <div className="what">An item's stock is the amount in the file when it first came into Studio, or the one you type for it. A percentage is always of the stock, so 100% puts a category back to it. Items you set yourself stay as they are until you press "Back to stock".</div>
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
            You have {unsent} unsent change{unsent === 1 ? '' : 's'}. Switching the Types file will discard {unsent === 1 ? 'it' : 'them'}. Nothing has been written or proposed.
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
