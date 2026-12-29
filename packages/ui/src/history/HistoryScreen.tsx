import { useCallback, useEffect, useRef, useState } from 'react';
import type { HistoryData, RollbackPreview, RollbackResult, StudioApi, VerifyResult } from '../api';
import { Shell } from '../shell/Shell';
import { ModalDialog } from '../shell/ModalDialog';
import { FixPanel, fixIdOf, plainOf } from '../shell/FixThisForMe';
import { onChangeHere } from '../shell/otherWindows';
import { batchRows, filesText, onlyRemembers, fieldHistory, fieldLabel, formatWhen, restoreSentence, shortCommit, snapshotsOf, timeline, type Tone } from './model';
import { NOT_KNOWN } from '../shell/notKnown';

const Pill = ({ tone, children }: { tone: Tone; children: React.ReactNode }) => <span className={`pill ${tone}`}>{children}</span>;
const msg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');
const OLD_LIST = 'The list below could not be read again just now, so it is still the old one. Go to another screen and come back here to see how it is.';
type Check = { state: 'checking' } | { state: 'done'; result: VerifyResult } | { state: 'error'; message: string };

export function HistoryScreen({ api, now }: { api: StudioApi; now?: () => Date }) {
  const clock = now ?? (() => new Date());
  const [data, setData] = useState<HistoryData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [field, setField] = useState<{ path: string; item: string; field: string } | null>(null);
  const [checks, setChecks] = useState<Record<string, Check>>({});
  const [panel, setPanel] = useState<RollbackPreview | null>(null);
  /** F-174: the dialog keeps the batch it was opened for (its snapshot name and time), whatever is selected behind it later. */
  const [dialog, setDialog] = useState<null | { target: { batch: string; tag: string; when: string }; loading: boolean; preview: RollbackPreview | null; busy: boolean; error: string | null }>(null);
  const [result, setResult] = useState<RollbackResult | null>(null);
  /** R1: bumped when a restore failed and Studio kept a record of it, so the panel lists it (never inside the restore dialog, so only one dialog is ever open). */
  const [failures, setFailures] = useState(0);
  const [hint, setHint] = useState<{ uid: string; plain: string } | null>(null);
  const restoring = useRef(false);
  /** FR2 (X-6): which restore dialog a preview answer belongs to. Every opening, cancel and new preview takes a new number; an answer that carries an older one is ignored. */
  const dialogSeq = useRef(0);

  const asked = useRef(0);
  const load = useCallback(async () => {
    const mine = ++asked.current; // an answer that a newer one has overtaken tells of an older time
    try { const h = await api.getHistory(); if (mine === asked.current) { setData(h); setError(null); } return h; } catch (e) { if (mine === asked.current) setError(msg(e)); return null; }
  }, [api]);
  useEffect(() => { void load(); }, [load]);
  // a save that was still running when he came here (F-390), and what is left to put right if it failed. A restore from this screen reads both itself
  useEffect(() => onChangeHere(() => { if (restoring.current) return; void load(); setFailures((n) => n + 1); }), [load]);

  const list = data ? timeline(data) : [];
  const newestBatch = list.find((t) => t.kind === 'batch')?.id ?? null;
  const sel = selected && data?.batches.some((b) => b.batch === selected) ? selected : newestBatch;
  const batch = data?.batches.find((b) => b.batch === sel) ?? null;

  // check the selected batch's backups, and preview what a restore to before it would do
  useEffect(() => {
    if (!sel) return;
    let live = true;
    setChecks((c) => ({ ...c, [sel]: { state: 'checking' } }));
    api.verifyBatch(sel).then((result) => live && setChecks((c) => ({ ...c, [sel]: { state: 'done', result } })))
      .catch((e) => live && setChecks((c) => ({ ...c, [sel]: { state: 'error', message: msg(e) } })));
    return () => { live = false; };
  }, [api, sel, data]);
  useEffect(() => {
    if (!batch) { setPanel(null); return; }
    let live = true;
    setPanel(null);
    api.previewRollback(batch.tags.before).then((p) => live && setPanel(p)).catch(() => live && setPanel(null));
    return () => { live = false; };
  }, [api, batch?.batch, data]);

  async function openDialog() {
    if (!batch) return;
    setResult(null);
    const target = { batch: batch.batch, tag: batch.tags.before, when: formatWhen(batch.createdAt, clock()) };
    const mine = ++dialogSeq.current;
    setDialog({ target, loading: true, preview: null, busy: false, error: null });
    await showPreview(target.tag, mine);
  }
  async function showPreview(tag: string, mine: number) {
    try { const p = await api.previewRollback(tag); if (mine === dialogSeq.current) setDialog((d) => (d && d.target.tag === tag ? { ...d, loading: false, preview: p } : d)); }
    catch (e) { if (mine === dialogSeq.current) setDialog((d) => (d && d.target.tag === tag ? { ...d, loading: false, error: msg(e) } : d)); }
  }
  function closeDialog() { dialogSeq.current++; setDialog(null); }
  async function restore(target: { tag: string }, token: string) {
    if (restoring.current) return;
    restoring.current = true;
    setDialog((d) => d && { ...d, busy: true, error: null });
    try {
      const r = await api.rollback(target.tag, token);
      dialogSeq.current++; setResult(r); setDialog(null);
      await load();
    } catch (e) {
      if (fixIdOf(e)) { dialogSeq.current++; setDialog(null); setHint({ uid: fixIdOf(e)!, plain: plainOf(e) }); setFailures((n) => n + 1); } else if ((e as { code?: string })?.code === 'plan-changed') { const mine = ++dialogSeq.current; setDialog((d) => d && { ...d, busy: false, loading: true, preview: null, error: msg(e) }); void showPreview(target.tag, mine); } else if ((e as { code?: string })?.code === 'snapshot-verify-failed') { dialogSeq.current++; setDialog(null); const list = await load(); setError(list ? msg(e) : `${msg(e)} ${OLD_LIST}`); } // the restore can be saved all the same (F-328): the list as it is now, and what was said
      else setDialog((d) => d && { ...d, busy: false, error: msg(e) });
    }
    finally { restoring.current = false; }
  }

  const check = sel ? checks[sel] : undefined;
  const rows = sel && data ? batchRows(data, sel) : [];
  const snaps = sel && data ? snapshotsOf(data, sel) : null;
  const fh = field && data ? fieldHistory(data, field.path, field.item, field.field) : null;

  return (
    <Shell api={api} title="History and backups">
      {error ? <div role="alert" className="alert">{error}</div> : null}
      {data?.unavailable ? <div role="alert" className="alert">{data.unavailable}</div> : null}
      <FixPanel api={api} hint={hint} refresh={failures} onNothingLeft={(text) => { setHint(null); setError(text); }} onFixed={() => { setHint(null); return load(); }} />
      <div className="body">
        <section className="list" aria-label="Approved batches">
          <div className="lab">Approved batches, newest first</div>
          {data && !list.length ? <div className="sub">{data.unavailable ? `What was saved before is ${NOT_KNOWN}.` : 'No changes have been applied yet.'}</div> : null}
          {list.map((t) => t.kind === 'batch' ? (
            <button key={t.id} type="button" data-testid={`batch-${t.id}`} className={`bt${t.id === sel ? ' sel' : ''}`} aria-current={t.id === sel ? 'true' : undefined}
              onClick={() => { setSelected(t.id); setField(null); setResult(null); }}>
              <div className="row"><b className="mono big">{t.id}</b><span className="sub">{formatWhen(t.createdAt, clock())}</span></div>
              <div className="summary">{t.batch.summary}</div>
              <Pill tone="mute">{filesText(t.batch)}</Pill>
            </button>
          ) : (
            <div key={t.id} data-testid={`rollback-${t.id}`} className="bt rb">
              <div className="row"><b className="mono big">{t.id}</b><span className="sub">{formatWhen(t.createdAt, clock())}</span></div>
              <div className="summary">Restored to {t.rollback.target.replace(/^studio\/(B-\d+)-before$/, 'before $1').replace(/^studio\/(B-\d+)-after$/, 'after $1')}</div>
              <div className="sub">{t.rollback.undone.length ? `undid ${t.rollback.undone.join(', ')}` : 'no batches undone'}</div>
            </div>
          ))}
          <div className="sub note">Git history is the backup: every batch has a before and an after snapshot, and none of them expire.</div>
        </section>

        <section className="detail">
          {batch ? (
            <>
              <div className="card table-card">
                <h2 className="h2">{batch.batch} · what changed</h2>
                <table aria-label={`${batch.batch} changes`}>
                  <thead><tr><th>Item</th><th>Field</th><th>Before → after</th><th>Status now</th></tr></thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={i} className={field && field.item === r.item && field.field === r.field && field.path === r.path ? 'pick' : ''}>
                        <td className="mono"><button type="button" className="link" onClick={() => setField({ path: r.path, item: r.item, field: r.field })}>{r.item}</button></td>
                        <td>{r.fieldLabel}</td>
                        <td><span className="old">{r.before}</span> → <span className="new">{r.after}</span></td>
                        <td><Pill tone={r.status.tone}>{r.status.label}</Pill></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {onlyRemembers(batch) ? <div className="sub nochange">No file changed. Studio only remembers what you chose ({batch.summary}).</div> : null}
              </div>
              {fh && field ? (
                <div className="card" data-testid="field-history">
                  <h2 className="h2 small">Everything that has happened to {field.item} · {fieldLabel(field.field)}</h2>
                  <div className="chain">
                    <span className="mono">{fh.start}</span>
                    {fh.steps.map((s) => (
                      <span key={s.batch} className="step"><span>→</span> <span className={`mono${s.status.tone === 'warn' ? ' old' : ''}`}>{s.value}</span>
                        <Pill tone={s.status.tone}>{`${s.batch} · ${s.status.label.replace(/ by B-\d+$/, '').toLowerCase()}`}</Pill></span>
                    ))}
                  </div>
                </div>
              ) : null}
              {snaps ? (
                <div className="card" data-testid="snapshots">
                  <h2 className="h2 small">Snapshots (Git tags)</h2>
                  <table aria-label="Snapshots"><tbody>
                    {([['Before', snaps.before], ['After', snaps.after]] as const).map(([l, s]) => (
                      <tr key={l}><td>{l}</td><td className="mono">{s.tag}</td><td className="mono sub">{shortCommit(s.commit)}</td></tr>
                    ))}
                  </tbody></table>
                </div>
              ) : null}
            </>
          ) : null}
        </section>

        <aside className="adv" aria-label="Restore">
          <div className="adv-title">Restore</div>
          {batch ? (
            <>
              <div className="card tight">
                <div className="lab">Go back to</div>
                <div className="go">Before {batch.batch} ({formatWhen(batch.createdAt, clock()).toLowerCase().replace(/^./, (c) => c)})</div>
                <div className="sub" data-testid="backup-status" role="status" style={{ marginTop: 6 }}>
                  {!check || check.state === 'checking' ? 'Checking the backup…'
                    : check.state === 'error' ? `Could not check the backup: ${check.message}`
                    : check.result.ok ? 'Backup checked: it restores cleanly.'
                    : <span className="badtext">{`This backup does not restore cleanly: ${[...check.result.before.mismatches, ...check.result.after.mismatches].join(', ')}`}</span>}
                </div>
              </div>
              <div>
                <div className="lab">What would change</div>
                <div className="what">{panel ? (panel.nothingToDo ? 'Nothing: the working copy is already at this point.' : restoreSentence(panel, batch.batch) || 'Files are put back as they were at that point.') : 'Working this out…'}</div>
              </div>
              <div className="card tight dark"><div className="lab">Safety</div><div className="safe">Studio takes a new backup of today's state first, then restores, then reads the files back to confirm.</div></div>
              {result ? (
                <div className={`card tight ${result.restoreVerified ? 'good' : 'badbox'}`} data-testid="restore-result" role="status">
                  {result.restoreVerified
                    ? <>Done. {result.id} restored and read back: the files match the chosen point. Undid {result.undoneBatches.join(', ') || 'no batches'}.</>
                    : <>{result.id} restored, but the read-back check did not pass. Do not trust the files until this is looked at.</>}
                  {result.stagingNote ? <> {result.stagingNote}</> : null}{result.capitals ? <> {result.capitals}</> : null}
                </div>
              ) : null}
              <button type="button" className="btn pri" disabled={panel?.nothingToDo === true} onClick={() => void openDialog()}>
                {panel?.nothingToDo ? 'Already at this point' : 'Review restore (nothing changes yet)'}
              </button>
            </>
          ) : data || error ? <div className="sub">{data && !data.unavailable ? 'Nothing to restore yet.' : `What you can go back to is ${NOT_KNOWN}.`}</div> : null}
        </aside>
      </div>

      {dialog ? <ConfirmDialog d={dialog} onCancel={closeDialog} onRestore={() => { if (dialog.preview) void restore(dialog.target, dialog.preview.token); }} /> : null}
    </Shell>
  );
}

function ConfirmDialog({ d, onCancel, onRestore }: { d: { target: { batch: string; when: string }; loading: boolean; preview: RollbackPreview | null; busy: boolean; error: string | null }; onCancel: () => void; onRestore: () => void }) {
  const p = d.preview;
  const batch = d.target.batch;
  const blocked = !!p?.blocked || !p || d.loading || !!p?.nothingToDo;
  return (
    <ModalDialog title={`Restore to before ${batch}?`} confirmLabel={d.busy ? 'Restoring…' : 'Restore now'} onCancel={onCancel} onConfirm={onRestore} confirmDisabled={blocked} busy={d.busy}>
      <div className="sub">{d.target.when}</div>
      {d.loading ? <p>Working out what would change…</p> : null}
      {p ? (
        <>
          <p className="what">{restoreSentence(p, batch) || 'Files are put back as they were at that point.'}</p>
          <p className="what">Restoring undoes every later change, not just this one.</p>
          <p>{p.files.length ? `${p.files.length} ${p.files.length === 1 ? 'file changes' : 'files change'}:` : 'No file changes.'}</p>
          <ul className="files mono">{p.files.map((f) => <li key={f.path}>{f.path} <span className="sub">({f.change})</span></li>)}</ul>
          <p className="safe">Studio takes a new backup of today's state first, so this can itself be undone. Then it restores and reads the files back to confirm.</p>
          {p.blocked ? <p className="badtext">{p.blocked}</p> : null}
        </>
      ) : null}
      {d.error ? <div role="alert" className="alert inline">{d.error}</div> : null}
    </ModalDialog>
  );
}
