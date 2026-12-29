import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiFailure, type BatchResult, type Proposal, type StudioApi } from '../api';
import { Shell } from '../shell/Shell';
import { FixPanel, fixIdOf, plainOf } from '../shell/FixThisForMe';
import { runningSave, shown, startSave, type RunningSave } from './running';
import { bytesLines, basisLabel, changedText, changeText, countsByFilter, decidedItems, drop, EMPTY_DESK, filterRows, groupItems, groupNotes, kindLabel, listArrived, listOf, openProposals, remade, rowState, ruleText, saved, savedNumbers, sortedItems, titleOf, typedWords, typeIn, unsavedNumbers, type Box, type Decided, type Desk, type Filter } from './model';
import { fieldLabel } from '../history/model';
import { sortingOf } from '../sorting/api';
import { Name } from '../sorting/parts';
import { onChangeHere } from '../shell/otherWindows';
import { useLeaveProtection } from '../shell/unsent';

const Pill = ({ tone, children }: { tone: string; children: React.ReactNode }) => <span className={`pill ${tone}`}>{children}</span>;
const WHOLE = /^\d+$/;

export function ProposalsScreen({ api }: { api: StudioApi }) {
  const [desk, setDesk] = useState<Desk>(EMPTY_DESK);
  const { all, typed, choice, changed } = desk;
  const [error, setError] = useState<string | null>(null);
  /** R1: bumped when a run failed and Studio kept a record, so the panel lists it. */
  const [failures, setFailures] = useState(0);
  const [hint, setHint] = useState<{ uid: string; plain: string } | null>(null);
  const fail = (e: unknown) => { if (fixIdOf(e)) { setError(null); setHint({ uid: fixIdOf(e)!, plain: plainOf(e) }); setFailures((n) => n + 1); } else setError(e instanceof Error ? e.message : 'Something went wrong.'); };
  const [filter, setFilter] = useState<Filter>('All');
  const [confirmed, setConfirmed] = useState<Record<string, string>>({}); // the revision the tick was given for: a changed proposal needs a new one
  const [focusId, setFocusId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Approving writes files, and many at once can take a minute: it is said, and leaving asks (F-390). */
  const [saving, setSaving] = useState(0);
  const [done, setDone] = useState<{ result: BatchResult; count: number } | null>(null);
  const working = useRef(false);
  const notSaved = (p: Proposal) => Object.keys(unsavedNumbers(p, typed[p.id])).length > 0;

  const asked = useRef(0);
  const load = useCallback(async () => {
    const mine = ++asked.current; // a list that something newer has overtaken tells of an older time, and would look like a change in another window
    try { const next = await api.listProposals(); if (mine === asked.current) setDesk((d) => listArrived(d, next)); } catch (e) { if (mine === asked.current) fail(e); }
  }, [api]);
  /** Shows a save that runs until it ends, and then how it ended. */
  const follow = useCallback(async (save: RunningSave, here: () => boolean) => {
    working.current = true; asked.current++; setBusy(true); setSaving(save.count); setError(null); setDone(null); // a list still under way would be from before this
    const end = await save.end; if (!here()) return; shown(api, save);
    setSaving(0); if ('error' in end) fail(end.error); else setDone(end);
    await load(); working.current = false; setBusy(false);
  }, [api, load]);
  const mounted = useRef(true);
  useEffect(() => {
    let live = true; mounted.current = true; const save = runningSave(api);
    if (save) void follow(save, () => live); // he started it here, left, and came back while it runs, or after it failed (F-390)
    void load(); return () => { live = false; mounted.current = false; };
  }, [api, load, follow]);
  useEffect(() => onChangeHere(() => { if (!working.current) void load(); }), [load]);

  const open = useMemo(() => (all ? openProposals(all) : []), [all]);
  const rows = filterRows(open, filter);
  const focus = open.find((p) => p.id === focusId) ?? rows[0] ?? null;
  const tickedInSight = (p: Proposal) => { const st = rowState(p); return st.selectable && (choice[p.id] ?? !st.needsConfirm); };
  /** F-293: what was ticked when the screen was last drawn. A row the filter hides keeps its tick, but never gets one: the owner would not see it. */
  const ticked = useRef(new Set<string>());
  const inSight = new Set(rows.map((p) => p.id));
  const isSelected = (p: Proposal) => tickedInSight(p) && (inSight.has(p.id) || ticked.current.has(p.id));
  const selected = open.filter(isSelected);
  useEffect(() => { ticked.current = new Set(selected.map((p) => p.id)); });
  const isConfirmed = (p: Proposal) => confirmed[p.id] === p.revision;
  const unconfirmed = selected.filter((p) => rowState(p).needsConfirm && !isConfirmed(p));
  const unsaved = open.filter((p) => tickedInSight(p) && notSaved(p)); // also of a row that only the filter keeps from being ticked: a typed number is never passed over without a word
  // ticked or not, on the list or hidden by the filter: leaving would lose what was typed (Codex X-2 of 23 Dec)
  const toLose = open.filter(notSaved).length;
  const leaveDialog = useLeaveProtection({ unsent: toLose, busy: false, saving: saving > 0, what: `You typed numbers for ${toLose === 1 ? 'a proposal' : `${toLose} proposals`} and did not save them. Leave and lose them? ${toLose === 1 ? 'The proposal stays' : 'The proposals stay'} as saved.` });
  const lookAgain = open.filter((p) => changed[p.id] && rowState(p).selectable);
  const openCount = all ? all.filter((p) => p.status === 'pending' || p.status === 'approved').length : undefined;

  async function approve() {
    if (working.current || !selected.length || unconfirmed.length || unsaved.length) return;
    const chosen = selected.map((p) => ({ p, sure: p.requiresConfirmation && isConfirmed(p) }));
    await follow(startSave(api, chosen.length, async () => {
      for (const { p, sure } of chosen) if (p.status === 'pending') await api.approveProposal(p.id, sure, p.revision);
      return api.applyBatch(chosen.map(({ p }) => p.id));
    }), () => mounted.current);
  }
  async function act(fn: () => Promise<unknown>) {
    if (working.current) return; // a second click must not send the same change again
    working.current = true; asked.current++; setBusy(true); // as in approve
    try { setError(null); await fn(); } catch (e) { fail(e); }
    await load(); // also after a refusal: the list as it is now
    working.current = false; setBusy(false);
  }

  return (
    <Shell api={api} title="Review proposals" current="proposals" openCount={openCount}>
      <div className="body">
        <section className="pmain">
          {error ? <div role="alert" className="alert flat">{error}</div> : null}
          <FixPanel api={api} hint={hint} refresh={failures} onNothingLeft={(text) => { setHint(null); setError(text); }} onFixed={() => { setHint(null); return load(); }} />
          {desk.gone.map((g) => (
            <div key={g.key} className="donebar">
              <div role="alert" className="banner warnbanner" data-testid="typed-gone"><span>{g.text}</span><button type="button" className="btn" onClick={() => setDesk((d) => ({ ...d, gone: d.gone.filter((x) => x.key !== g.key) }))}>Close</button></div>
            </div>
          ))}
          <div role="group" aria-label="Filter proposals" className="chips">
            {countsByFilter(open).map(([f, n]) => (
              <button key={f} type="button" className={`filter${f === filter ? ' on' : ''}`} onClick={() => setFilter(f)}><span>{f}</span><span>{n}</span></button>
            ))}
          </div>
          <div className="card table-card grow">
            {all && !open.length ? <div className="empty sub">No open proposals. Proposals appear here when they are made from the Sorting, Suggestions, Economy and Traders screens.</div> : null}
            {open.length ? (
              <table aria-label="Open proposals">
                <thead><tr><th style={{ width: 80 }}><span className="sr">Select</span></th><th>Item</th><th>Type</th><th>Change</th><th>Basis</th><th>Status</th></tr></thead>
                <tbody>
                  {rows.map((p) => {
                    const st = rowState(p);
                    const item = titleOf(p);
                    const on = isSelected(p);
                    return (
                      <tr key={p.id} data-testid={`proposal-${p.id}`} className={focus?.id === p.id ? 'pick' : ''}>
                        <td><input type="checkbox" className="chk" aria-label={`Select ${item} (${p.id})`} checked={on} disabled={!st.selectable || busy}
                          onChange={() => setDesk((d) => ({ ...d, choice: { ...d.choice, [p.id]: !on }, changed: { ...d.changed, [p.id]: false } }))} /></td>
                        <td><button type="button" className="fl mono" data-testid={`focus-${p.id}`} onClick={() => setFocusId(p.id)}>{item}</button></td>
                        <td><Pill tone="mute">{kindLabel(p.kind)}</Pill></td>
                        <td>{changeText(p)}</td>
                        <td>{basisLabel(p)}</td>
                        <td>{changed[p.id] && st.selectable ? <Pill tone="warn">Changed, look again</Pill> : <Pill tone={st.tone}>{st.label}</Pill>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : null}
          </div>
          {done ? (
            <div className="donebar">
              <div className={`banner${done.result.snapshotsVerified ? '' : ' warnbanner'}`} data-testid="batch-banner" role="status">
                Batch {done.result.batch} applied. {done.result.snapshotsVerified
                  ? <>Backup taken and verified, {done.count} {done.count === 1 ? 'proposal' : 'proposals'} applied and read back.</>
                  : <>The changes are written, but the backup check did not pass. Look at History before going on.</>}
                {done.result.stagingNote ? <> {done.result.stagingNote}</> : null}
              </div>
              <a className="btn" href="#/history">See in history</a>
            </div>
          ) : null}
          <div className="foot">
            <div className="selected-line" data-testid="selected-line">
              {saving ? <span role="status">Saving {saving} {saving === 1 ? 'proposal' : 'proposals'}, with a backup before and after. Many at once can take a minute or more.</span> : <><b>{selected.length}</b> selected. A backup is taken before anything is written.</>}
              {unconfirmed.length ? <span className="badtext"> {unconfirmed.length} {unconfirmed.length === 1 ? 'needs' : 'need'} your confirmation first (tick it on the right).</span> : null}
              {unsaved.length ? <span className="badtext"> {titleOf(unsaved[0]!)} ({unsaved[0]!.id}) has a number you typed but did not save. Press "Save change" on the right, or put the old number back. <button type="button" className="btn" onClick={() => { setFilter('All'); setFocusId(unsaved[0]!.id); }}>Show it</button></span> : null}
              {lookAgain.length ? <span className="badtext" data-testid="look-again"> {titleOf(lookAgain[0]!)} ({lookAgain[0]!.id}){lookAgain.length > 1 ? ` and ${lookAgain.length - 1} more` : ''} changed after you looked, so {lookAgain.length > 1 ? 'they are' : 'it is'} not ticked. Look again, then tick {lookAgain.length > 1 ? 'them' : 'it'}. <button type="button" className="btn" onClick={() => { setFilter('All'); setFocusId(lookAgain[0]!.id); }}>Show it</button></span> : null}
            </div>
            <button type="button" className="btn pri" disabled={!selected.length || !!unconfirmed.length || !!unsaved.length || busy} onClick={() => void approve()}>Approve {selected.length} selected</button>
          </div>
        </section>
        <aside className="adv wide" aria-label="Advisor">
          <div className="adv-title">Advisor</div>
          {focus ? (
            // nothing in here can be pressed while something runs: a click must never be dropped without a sign (re-check V-1)
            <fieldset className="plain" disabled={busy}><Advisor key={`${focus.id}:${focus.revision}:${focus.status}`} p={focus} desk={desk} onType={(box, text) => setDesk((d) => typeIn(d, focus, box, text))}
              confirmed={isConfirmed(focus)} onConfirm={(v) => setConfirmed((c) => ({ ...c, [focus.id]: v ? focus.revision : '' }))}
              onReject={() => void act(() => { setDesk((d) => ({ ...d, rejected: { ...d.rejected, [focus.id]: d.typed[focus.id] } })); return api.rejectProposal(focus.id); })}
              onForget={() => setDesk((d) => drop(d, focus.id))}
              onRemake={() => void act(async () => {
                const next = await api.createProposal(focus.request);
                setDesk((d) => remade(d, focus, next)); setFocusId(next.id);
                await api.rejectProposal(focus.id);
              })}
              onChange={(changes) => act(async () => {
                try { const p = await api.changeProposal(focus.id, changes, focus.revision); setDesk((d) => saved(d, p)); }
                catch (e) { if (!(e instanceof ApiFailure && e.code)) setDesk((d) => ({ ...d, sent: { ...d.sent, [focus.id]: [...(d.sent[focus.id] ?? []), changes] } })); throw e; } // no refusal, so it may be saved all the same (F-296)
              })} /></fieldset>
          ) : <div className="sub">Select a proposal to see why it was made and exactly what it changes.</div>}
        </aside>
      </div>
      {leaveDialog}
    </Shell>
  );
}

/** What the owner decides for each item, all of it: he approves nothing he cannot read here. */
function DecidedCard({ id, title, about, rows }: { id: string; title: string; about?: string; rows: readonly Decided[] }) {
  const files = new Set(rows.map((r) => r.path)).size > 1; const under = (text: string) => <div className="item-note">{text}</div>;
  return (
    <div className="card tight dark" data-testid={id}>
      <div className="lab">{title}</div>
      {about ? <div className="pnote">{about}</div> : null}
      <div className="group-list sorted-list">
        <table>
          <thead><tr><th>Item</th><th>Category</th><th>Tiers</th></tr></thead>
          <tbody>{rows.map((r, k) => <tr key={k}><td className="mono"><Name of={r.item} />{r.why ? under(r.why) : null}{files ? under(r.path) : null}</td><td>{r.category}{r.group === null ? null : under(`Subcategory: ${r.group}`)}</td><td>{r.tiers}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}

const CLOSED: Partial<Record<Proposal['status'], string>> = { approved: 'Approved proposals cannot be edited.', stale: 'It is out of date, so it cannot be edited.' };

function Advisor({ p, desk, onType, onForget, confirmed, onConfirm, onReject, onRemake, onChange }: {
  p: Proposal; desk: Desk; onType: (box: Box, text: string) => void; onForget: () => void; confirmed: boolean; onConfirm: (v: boolean) => void; onReject: () => void; onRemake: () => void; onChange: (c: Record<string, unknown>) => Promise<void>;
}) {
  const st = rowState(p);
  const mi = p.preview.minInfo;
  const [formError, setFormError] = useState<string | null>(null);
  const item = titleOf(p);
  const group = p.preview.group; const sorting = sortingOf(p); const decided = decidedItems(p); const sorted = sorting && !decided ? sortedItems(p) : []; const list = listOf(p);
  const paths = [...new Set(p.preview.fields.map((f) => f.path))];
  const mine = unsavedNumbers(p, desk.typed[p.id]);
  const { nominal: nom, min } = { ...savedNumbers(p), ...mine };
  const typedOnly = typedWords(mine); const warnings = p.preview.warnings.filter((w) => w !== p.unsure); // the box says that one
  const other = changedText(p, desk.was[p.id]);
  const forget = <button type="button" className="link" onClick={onForget}>Drop what I typed</button>;

  async function save() {
    if (!mi) return;
    if (!WHOLE.test(nom) || !WHOLE.test(min)) { setFormError('Use a whole number from 0 up in both boxes.'); return; }
    const nChanged = nom !== String(mi.nominalAfter);
    const mChanged = min !== String(mi.minProposed);
    if (!nChanged && !mChanged) { setFormError('Nothing was changed.'); return; }
    setFormError(null);
    await onChange(nChanged && mChanged ? { nominal: Number(nom), min: Number(min) } : nChanged ? { nominal: Number(nom) } : { min: Number(min) });
  }

  return (
    <>
      <div className="card tight">
        <div className="lab">Proposal</div>
        <div className="mono ptitle">{item}</div>
        <div className="pchange">{changeText(p)}</div>
        <div className="sub" style={{ marginTop: 6 }}>{p.id} · {kindLabel(p.kind)}</div>
      </div>

      {p.status === 'unconfirmed' ? (
        <div className="card tight badbox" role="status">
          Studio started saving this but did not record that the save finished, so it cannot be applied again. Open History to see whether it was saved, and do not make it again until you have looked. You can discard it.
          <div className="actions-row"><button type="button" className="btn" onClick={onReject}>Discard</button></div>
        </div>
      ) : p.status === 'stale' ? (
        <div className="card tight badbox" role="status">
          What this was made from has changed since, so it cannot be approved. Make it again, or discard it.
          <div className="actions-row"><button type="button" className="btn" onClick={onRemake}>Make it again</button><button type="button" className="btn" onClick={onReject}>Discard</button></div>
        </div>
      ) : p.unsure ? (
        <div className="card tight warnbox" role="status" data-testid="unsure">
          {p.unsure} Until Studio can tell, this cannot be approved or saved. To check it again, open this screen again.
          <div className="actions-row"><button type="button" className="btn" onClick={onReject}>Reject this proposal</button></div>
        </div>
      ) : p.conflictsWith.length ? (
        <div className="card tight badbox" role="status">
          This changes the same value as {p.conflictsWith.join(', ')}. Reject one before approving.
          <div className="actions-row"><button type="button" className="btn" onClick={onReject}>Reject this proposal</button></div>
        </div>
      ) : (
        <div className="actions-row"><button type="button" className="btn" onClick={onReject}>Reject this proposal</button></div>
      )}

      {st.needsConfirm ? (
        <div className="card tight warnbox">
          <div className="lab">Needs your confirmation</div>
          <div className="pnote">{p.preview.notes.join(' ')}</div>
          <label className="confirm"><input type="checkbox" checked={confirmed} onChange={(e) => onConfirm(e.target.checked)} /> I confirm the game will use this value</label>
        </div>
      ) : null}

      {mi ? (
        <div className="card tight">
          <div className="lab">Nominal and min</div>
          {p.status === 'pending' ? (
            <>
              <div className="fields">
                <label>Nominal<input inputMode="numeric" value={nom} onChange={(e) => onType('nominal', e.target.value)} /></label>
                <label>Min<input inputMode="numeric" value={min} onChange={(e) => onType('min', e.target.value)} /></label>
              </div>
              <div className="sub">Nominal was {mi.nominalBefore}. Min was {mi.minBefore}.</div>
              {typedOnly && other ? <div role="status" className="itemnote warntext" data-testid="changed-note">{other} Your {typedOnly} {Object.keys(mine).length > 1 ? 'are' : 'is'} kept but not saved.{desk.changed[p.id] ? ' Look again before you approve.' : ''} {forget}</div> : null}
            </>
          ) : (
            <>
              <div className="pnote">Nominal {mi.nominalBefore} → {mi.nominalAfter}. Min {mi.minBefore} → {mi.minProposed}. {CLOSED[p.status] ?? 'It cannot be edited.'}</div>
              {typedOnly ? (
                <div className="itemnote warntext" data-testid="typed-not-saved">{other ? `${other} ` : ''}You typed {typedOnly} here and did not save it. {p.status === 'stale' ? 'It goes along when you press "Make it again"; then press "Save change".' : ''} {forget}</div>
              ) : null}
            </>
          )}
          {mi.minComputed !== null ? (
            <div className="pnote">The computed min is {mi.minComputed} (was {mi.minBefore}). {ruleText(mi.rule)}{mi.overridden ? ` You have set your own min, ${mi.minProposed}.` : ''}</div>
          ) : <div className="pnote">Only the min is changing, so no min is worked out.</div>}
          {formError ? <div role="alert" className="alert inline">{formError}</div> : null}
          {p.status === 'pending' ? (
            <div className="actions-row">
              <button type="button" className="btn" onClick={() => void save()}>Save change</button>
              {mi.overridden && mi.minComputed !== null ? <button type="button" className="btn" onClick={() => (WHOLE.test(nom) ? void onChange({ nominal: Number(nom) }) : setFormError('Use a whole number from 0 up in both boxes.'))}>Use the computed min</button> : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {group ? (
        <div className="card tight dark" data-testid="group-items">
          <div className="lab">{group.items ? 'Items it changes' : 'It changes no number now'}</div>
          <div className="group-list" hidden={!group.items}>
            <table>
              <thead><tr><th>Item</th><th>Nominal</th><th>Min</th></tr></thead>
              <tbody>{groupItems(p).map((i) => <tr key={i.item}><td className="mono">{i.item}</td><td>{i.nominal ?? 'stays'}</td><td>{i.min ?? 'stays'}</td></tr>)}</tbody>
            </table>
          </div>
          {groupNotes(group).map((t) => <div key={t} className="pnote">{t}</div>)}
        </div>
      ) : null}

      {decided?.inFile.length ? <DecidedCard id="sorted-items" title="Items it changes in the file" rows={decided.inFile} /> : null}
      {decided?.inStudio.length ? <DecidedCard id="sorted-in-studio" title="Items sorted in Studio only" about="Their entry in the file stays as it is. Studio remembers what you decide here." rows={decided.inStudio} /> : null}
      {sorted.length ? (
        <div className="card tight dark" data-testid="sorted-items">
          <div className="lab">Items it changes in the file</div>
          <div className="group-list sorted-list">
            <table>
              <thead><tr><th>Item</th><th>Category</th><th>Tiers</th></tr></thead>
              <tbody>{sorted.map((i, k) => <tr key={k}><td className="mono"><Name of={i.item} /></td><td>{i.category ?? 'stays'}</td><td>{i.tiers ?? 'stays'}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      ) : null}

      {list?.rows.length ? (
        <div className="card tight dark" data-testid="listed-items">
          <div className="lab">Items it changes</div>
          {list.added ? <div className="pnote">{list.added.toLocaleString('en-GB')} of them {list.added === 1 ? 'is' : 'are'} new.</div> : null}
          <div className="group-list sorted-list">
            <table>
              <thead><tr><th>Item</th><th>{list.columns?.before ?? 'Before'}</th><th>{list.columns?.after ?? 'After'}</th></tr></thead>
              <tbody>{list.rows.map((r, k) => <tr key={k}><td><span className="mono"><Name of={r.item} /></span>{r.note ? <div className="item-note">{r.note}</div> : null}</td><td>{r.before ?? 'new'}</td><td>{r.after}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      ) : null}

      <div>
        <div className="lab">Why</div>
        <div className="pnote">{list ? list.made : sorting ? `${sorting.suggested ? 'You ticked these on the Sorting screen, as Studio suggested them. What each suggestion rests on is there under "Why?".' : 'You chose this on the Sorting screen.'} ${sorting.byAi ? `Claude suggested ${sorting.byAi.toLocaleString('en-GB')} of the ${sorting.rows.toLocaleString('en-GB')} famil${sorting.rows === 1 ? 'y' : 'ies'}, with its sources there.${sorting.changedAi ? (sorting.byAi === sorting.changedAi ? ' You changed what it said.' : ` You changed ${sorting.changedAi.toLocaleString('en-GB')} of those.`) : ''}` : 'No AI was used.'}` : group ? 'You set this percentage. Each nominal is worked out from its stock amount and rounded up, and each min keeps its ratio to the nominal. Studio remembers the percentage. No AI was used.' : basisLabel(p) === 'Arithmetic'
          ? 'The nominal was set by hand and the min was worked out by arithmetic from your rules. No AI was used.'
          : 'Made by hand. No AI was used.'}</div>
      </div>
      {(p.preview.notes.length && !st.needsConfirm) || warnings.length ? (
        <div>
          <div className="lab">Notes</div>
          <ul className="notes">{[...(st.needsConfirm ? [] : p.preview.notes.filter((n) => !n.startsWith('Min rule:'))), ...warnings].map((n, i) => <li key={i}>{n}</li>)}</ul>
        </div>
      ) : null}

      <div className="card tight dark" data-testid="exact-change">
        <div className="lab">Exact file change</div>
        <div className="mono exact">
          {paths.map((path) => <div key={path}>{path}</div>)}
          {list ? <div className="exfield" style={{ wordBreak: 'normal', overflowWrap: 'anywhere' }}>{list.writes}</div> : sorting ? <div className="exfield" style={{ wordBreak: 'normal' }}>{decided?.inFile.length && decided.inStudio.length ? 'Only the category and tier lines of the items under "Items it changes in the file". Nothing else in the file changes.' : sorted.length || decided?.inFile.length ? 'Only the category and tier lines of the items in the list above. Nothing else in the file changes.' : 'Nothing in a server file changes. Studio only remembers what you chose.'}</div> : group && !p.preview.fields.length ? <div className="exfield">Nothing in the file changes. Studio only remembers the percentage and the choices above.</div> : group ? <div className="exfield">Only the {p.preview.fields.length.toLocaleString('en-GB')} numbers in the list above. Nothing else in the file changes.</div> : p.preview.fields.map((f, i) => (
            <div key={i} className="exfield">field: {f.field} ({fieldLabel(f.field)})<br />old: {f.before === null ? '(none)' : String(f.before)}<br />new: {String(f.after)}</div>
          ))}
          {bytesLines(p).map((b, i) => <div key={i} className="exbytes">{b.range}: {b.around}</div>)}
        </div>
      </div>
    </>
  );
}
