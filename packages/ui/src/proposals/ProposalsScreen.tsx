import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BatchResult, Proposal, StudioApi } from '../api';
import { Shell } from '../shell/Shell';
import { FixPanel, fixIdOf, plainOf } from '../shell/FixThisForMe';
import { bytesLines, basisLabel, changeText, countsByFilter, filterRows, groupItems, groupNotes, kindLabel, openProposals, rowState, ruleText, titleOf, type Filter } from './model';
import { fieldLabel } from '../history/model';
import { useLeaveProtection } from '../shell/unsent';

const Pill = ({ tone, children }: { tone: string; children: React.ReactNode }) => <span className={`pill ${tone}`}>{children}</span>;
const WHOLE = /^\d+$/;

export function ProposalsScreen({ api }: { api: StudioApi }) {
  const [all, setAll] = useState<Proposal[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** R1: bumped when a run failed and Studio kept a record, so the panel lists it. */
  const [failures, setFailures] = useState(0);
  const [hint, setHint] = useState<{ uid: string; plain: string } | null>(null);
  const fail = (e: unknown) => { if (fixIdOf(e)) { setError(null); setHint({ uid: fixIdOf(e)!, plain: plainOf(e) }); setFailures((n) => n + 1); } else setError(e instanceof Error ? e.message : 'Something went wrong.'); };
  const [filter, setFilter] = useState<Filter>('All');
  const [choice, setChoice] = useState<Record<string, boolean>>({});
  const [confirmed, setConfirmed] = useState<Record<string, string>>({}); // the revision the tick was given for: a changed proposal needs a new one
  const [changed, setChanged] = useState<Record<string, boolean>>({}); // changed in another window while it was on this screen: unticked until the owner has looked
  const [focusId, setFocusId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ result: BatchResult; count: number } | null>(null);
  const working = useRef(false);
  /** Numbers typed on the right and not saved yet, by proposal: kept while the owner looks at another row, and never approved over (W-1). */
  const [typed, setTyped] = useState<Record<string, Typed>>({});
  // the revision is made from the content, so an old one can come back: what was typed must go once it is saved, or once the proposal changed (Y-1)
  const forget = (ids: string[]) => setTyped((c) => Object.fromEntries(Object.entries(c).filter(([id]) => !ids.includes(id))));
  const typedIn = (p: Proposal) => typed[p.id] ?? savedNumbers(p);
  const notSaved = (p: Proposal) => { const t = typedIn(p); const s = savedNumbers(p); return t.nom !== s.nom || t.min !== s.min; };

  /** The revision of each proposal as the owner has seen it here: on the list, or as the owner's own change made it. */
  const shown = useRef(new Map<string, string>());
  const load = useCallback(async () => {
    try {
      const next = await api.listProposals();
      const other = next.filter((p) => shown.current.has(p.id) && shown.current.get(p.id) !== p.revision).map((p) => [p.id, false] as const);
      shown.current = new Map(next.map((p) => [p.id, p.revision]));
      if (other.length) { forget(other.map(([id]) => id)); setChoice((c) => ({ ...c, ...Object.fromEntries(other) })); setChanged((c) => ({ ...c, ...Object.fromEntries(other.map(([id]) => [id, true])) })); }
      setAll(next);
    } catch (e) { fail(e); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);

  const open = useMemo(() => (all ? openProposals(all) : []), [all]);
  const rows = filterRows(open, filter);
  const focus = open.find((p) => p.id === focusId) ?? rows[0] ?? null;
  const isSelected = (p: Proposal) => {
    const st = rowState(p);
    if (!st.selectable) return false;
    return choice[p.id] ?? !st.needsConfirm;
  };
  const selected = open.filter(isSelected);
  const isConfirmed = (p: Proposal) => confirmed[p.id] === p.revision;
  const unconfirmed = selected.filter((p) => rowState(p).needsConfirm && !isConfirmed(p));
  const unsaved = selected.filter(notSaved);
  // ticked or not, on the list or hidden by the filter: leaving would lose what was typed (Codex X-2 of 23 Dec)
  const toLose = open.filter(notSaved).length;
  const leaveDialog = useLeaveProtection({ unsent: toLose, busy: false, what: `You typed numbers for ${toLose === 1 ? 'a proposal' : `${toLose} proposals`} and did not save them. Leave and lose them? ${toLose === 1 ? 'The proposal stays' : 'The proposals stay'} as saved.` });
  const lookAgain = open.filter((p) => changed[p.id] && rowState(p).selectable);
  const openCount = all ? all.filter((p) => p.status === 'pending' || p.status === 'approved').length : undefined;

  async function approve() {
    if (working.current || !selected.length || unconfirmed.length || unsaved.length) return;
    working.current = true; setBusy(true); setError(null); setDone(null);
    try {
      for (const p of selected) {
        if (p.status === 'pending') await api.approveProposal(p.id, p.requiresConfirmation && isConfirmed(p), p.revision);
      }
      const result = await api.applyBatch(selected.map((p) => p.id));
      setDone({ result, count: selected.length });
      await load();
    } catch (e) { fail(e); await load(); }
    finally { working.current = false; setBusy(false); }
  }
  async function act(fn: () => Promise<unknown>) {
    if (working.current) return; // a second click must not send the same change again
    working.current = true; setBusy(true);
    try { setError(null); await fn(); } catch (e) { fail(e); }
    await load(); // also after a refusal: the list as it is now
    working.current = false; setBusy(false);
  }

  return (
    <Shell api={api} title="Review proposals" current="proposals" openCount={openCount}>
      <div className="body">
        <section className="pmain">
          {error ? <div role="alert" className="alert flat">{error}</div> : null}
          <FixPanel api={api} hint={hint} refresh={failures} onFixed={() => { setHint(null); return load(); }} />
          <div role="group" aria-label="Filter proposals" className="chips">
            {countsByFilter(open).map(([f, n]) => (
              <button key={f} type="button" className={`filter${f === filter ? ' on' : ''}`} onClick={() => setFilter(f)}><span>{f}</span><span>{n}</span></button>
            ))}
          </div>
          <div className="card table-card grow">
            {all && !open.length ? <div className="empty sub">No open proposals. Proposals appear here when they are made from the Economy and Traders screens.</div> : null}
            {open.length ? (
              <table aria-label="Open proposals">
                <thead><tr><th style={{ width: 80 }}><span className="sr">Select</span></th><th>Item</th><th>Type</th><th>Change</th><th>Basis</th><th>Status</th></tr></thead>
                <tbody>
                  {rows.map((p) => {
                    const st = rowState(p);
                    const item = titleOf(p);
                    return (
                      <tr key={p.id} data-testid={`proposal-${p.id}`} className={focus?.id === p.id ? 'pick' : ''}>
                        <td><input type="checkbox" className="chk" aria-label={`Select ${item} (${p.id})`} checked={isSelected(p)} disabled={!st.selectable || busy}
                          onChange={() => { setChoice((c) => ({ ...c, [p.id]: !isSelected(p) })); setChanged((c) => ({ ...c, [p.id]: false })); }} /></td>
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
              <b>{selected.length}</b> selected. A backup is taken before anything is written.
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
            <fieldset className="plain" disabled={busy}><Advisor key={`${focus.id}:${focus.revision}:${focus.status}`} p={focus} typed={typedIn(focus)} onType={(t) => setTyped((c) => ({ ...c, [focus.id]: t }))}
              confirmed={isConfirmed(focus)} onConfirm={(v) => setConfirmed((c) => ({ ...c, [focus.id]: v ? focus.revision : '' }))}
              onReject={() => void act(() => api.rejectProposal(focus.id))}
              onForget={() => forget([focus.id])}
              onRemake={() => void act(async () => {
                const next = await api.createProposal(focus.request);
                // what was typed goes along, still to be saved (Codex X-13 of 23 Dec); a box he did not touch shows the new proposal's own number
                const t = typedIn(focus); const was = savedNumbers(focus); const now = savedNumbers(next);
                if (notSaved(focus)) setTyped((c) => ({ ...c, [next.id]: { nom: t.nom === was.nom ? now.nom : t.nom, min: t.min === was.min ? now.min : t.min } }));
                setFocusId(next.id);
                await api.rejectProposal(focus.id);
              })}
              onChange={(changes) => act(async () => { const p = await api.changeProposal(focus.id, changes, focus.revision); shown.current.set(p.id, p.revision); forget([p.id]); setAll((l) => l && l.map((x) => (x.id === p.id ? p : x))); })} /></fieldset>
          ) : <div className="sub">Select a proposal to see why it was made and exactly what it changes.</div>}
        </aside>
      </div>
      {leaveDialog}
    </Shell>
  );
}

interface Typed { nom: string; min: string }
const savedNumbers = (p: Proposal): Typed => ({ nom: String(p.preview.minInfo?.nominalAfter ?? ''), min: String(p.preview.minInfo?.minProposed ?? '') });

const CLOSED: Partial<Record<Proposal['status'], string>> = { approved: 'Approved proposals cannot be edited.', stale: 'It is out of date, so it cannot be edited.' };

function Advisor({ p, typed: { nom, min }, onType, onForget, confirmed, onConfirm, onReject, onRemake, onChange }: {
  p: Proposal; typed: Typed; onType: (t: Typed) => void; onForget: () => void; confirmed: boolean; onConfirm: (v: boolean) => void; onReject: () => void; onRemake: () => void; onChange: (c: Record<string, unknown>) => Promise<void>;
}) {
  const st = rowState(p);
  const mi = p.preview.minInfo;
  const [formError, setFormError] = useState<string | null>(null);
  const item = titleOf(p);
  const group = p.preview.group;
  const paths = [...new Set(p.preview.fields.map((f) => f.path))];
  const was = savedNumbers(p);
  const typedOnly = [nom !== was.nom ? `nominal ${nom || '(empty)'}` : '', min !== was.min ? `min ${min || '(empty)'}` : ''].filter(Boolean).join(' and ');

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
                <label>Nominal<input inputMode="numeric" value={nom} onChange={(e) => onType({ nom: e.target.value, min })} /></label>
                <label>Min<input inputMode="numeric" value={min} onChange={(e) => onType({ nom, min: e.target.value })} /></label>
              </div>
              <div className="sub">Nominal was {mi.nominalBefore}. Min was {mi.minBefore}.</div>
            </>
          ) : (
            <>
              <div className="pnote">Nominal {mi.nominalBefore} → {mi.nominalAfter}. Min {mi.minBefore} → {mi.minProposed}. {CLOSED[p.status] ?? 'It cannot be edited.'}</div>
              {typedOnly ? (
                <div className="itemnote warntext" data-testid="typed-not-saved">You typed {typedOnly} here and did not save it. {p.status === 'stale' ? 'It goes along when you press "Make it again"; then press "Save change".' : ''} <button type="button" className="link" onClick={onForget}>Drop what I typed</button></div>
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

      <div>
        <div className="lab">Why</div>
        <div className="pnote">{group ? 'You set this percentage. Each nominal is worked out from its stock amount and rounded up, and each min keeps its ratio to the nominal. Studio remembers the percentage. There is no AI in this version, so there are no AI sources.' : basisLabel(p) === 'Arithmetic'
          ? 'The nominal was set by hand and the min was worked out by arithmetic from your rules. There is no AI in this version, so there are no AI sources.'
          : 'Made by hand. There is no AI in this version, so there are no AI sources.'}</div>
      </div>
      {(p.preview.notes.length && !st.needsConfirm) || p.preview.warnings.length ? (
        <div>
          <div className="lab">Notes</div>
          <ul className="notes">{[...(st.needsConfirm ? [] : p.preview.notes.filter((n) => !n.startsWith('Min rule:'))), ...p.preview.warnings].map((n, i) => <li key={i}>{n}</li>)}</ul>
        </div>
      ) : null}

      <div className="card tight dark" data-testid="exact-change">
        <div className="lab">Exact file change</div>
        <div className="mono exact">
          {paths.map((path) => <div key={path}>{path}</div>)}
          {group && !p.preview.fields.length ? <div className="exfield">Nothing in the file changes. Studio only remembers the percentage and the choices above.</div> : group ? <div className="exfield">Only the {p.preview.fields.length.toLocaleString('en-GB')} numbers in the list above. Nothing else in the file changes.</div> : p.preview.fields.map((f, i) => (
            <div key={i} className="exfield">field: {f.field} ({fieldLabel(f.field)})<br />old: {f.before === null ? '(none)' : String(f.before)}<br />new: {String(f.after)}</div>
          ))}
          {bytesLines(p).map((b, i) => <div key={i} className="exbytes">{b.range}: {b.around}</div>)}
        </div>
      </div>
    </>
  );
}
