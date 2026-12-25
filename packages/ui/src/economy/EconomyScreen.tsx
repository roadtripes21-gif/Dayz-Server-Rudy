// Economy: how much of each item spawns. This file puts the screen together. The parts:
//   useTypesFile.ts   the file on the screen, what it holds, and what is in Proposals for it
//   useChanges.ts     everything typed and not sent yet, and what the boxes and buttons do
//   states.ts         what each category's percentage does to its items (worked out only, nothing drawn)
//   jobs.ts           the proposals that Send makes
//   SimpleView.tsx    a percentage for each category; SimpleItems.tsx: the items of the chosen one
//   AdvancedView.tsx  every item, with useFilters.ts (filters and search) and ItemRow.tsx (one item)
//   SendBar.tsx, SidePanel.tsx   the bar at the bottom and the panel on the right
//   model.ts, percent.ts, filterMemory.ts   the rows and filters, the rules for percentages, and what is remembered between visits (no React)
import { useEffect, useMemo, useState } from 'react';
import type { Proposal, StudioApi } from '../api';
import { ModalDialog } from '../shell/ModalDialog';
import { Shell } from '../shell/Shell';
import { SEND_RUNNING, useLeaveProtection, useSender } from '../shell/unsent';
import { AdvancedView } from './AdvancedView';
import { editState } from './ItemRow';
import { sendJobs } from './jobs';
import { buildRows, isVanillaFile } from './model';
import { loadMode, saveMode, type EconomyMode } from './percent';
import { SendBar } from './SendBar';
import { SidePanel } from './SidePanel';
import { SimpleView } from './SimpleView';
import { useChanges } from './useChanges';
import { useFilters } from './useFilters';
import { useTypesFile } from './useTypesFile';

export function EconomyScreen({ api }: { api: StudioApi }) {
  const { busy, busyRef, send: runJobs } = useSender(api);
  const types = useTypesFile(api);
  const { files, file, fileRef, setFile, data, error, setError, open, openUnknown, looking, loadOpen, read, lookAgain } = types;
  const rows = useMemo(() => (data ? buildRows(data) : []), [data]);
  const filter = useFilters(file, data, rows);
  const changes = useChanges(api, types, rows, busyRef);
  const { edits, unsent } = changes;
  const [mode, setMode] = useState<EconomyMode>(loadMode);
  const [pendingFile, setPendingFile] = useState<string | null>(null);
  const [focusName, setFocusName] = useState<string | null>(null);
  const [chosenCat, setChosenCat] = useState('');
  const [sent, setSent] = useState<Proposal[] | null>(null);

  const clearFilters = filter.clear, clearChanges = changes.clear;
  useEffect(() => {
    if (!file) return;
    clearFilters(); clearChanges(); setChosenCat(''); setFocusName(null); setSent(null);
    return read(file);
  }, [file, read, clearFilters, clearChanges]);

  // Leaving with unsent edits or a running send asks first (steps 7c and 7d; shared with S-05 in shell/unsent).
  const leaveDialog = useLeaveProtection({ unsent: unsent.count, busy, otherDialogOpen: !!pendingFile });
  const canSend = !busy && !looking && unsent.dirty.length + unsent.planned + unsent.quiet > 0 && !unsent.badPercents && unsent.dirty.every((r) => { const s = editState(r, edits[r.name])!; return s.valid && !s.e.pending && !s.e.failed; });
  async function send() {
    if (!canSend || !file) return;
    const sendFile = file; // the file the send was started for: every proposal is made for it, whatever happens to the screen meanwhile
    await runJobs(sendJobs(sendFile, unsent, changes, open), {
      start: () => { setError(null); setSent(null); },
      error: setError,
      refresh: async () => { if (fileRef.current === sendFile) await loadOpen(sendFile); },
      done: (made) => { if (fileRef.current === sendFile && made.length) setSent(made); },
    });
  }
  const checkAgain = <button type="button" className="link" disabled={busy} onClick={() => { if (file) void lookAgain(file, changes.followNumbers); }}>Check again</button>;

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
                  <select value={file} disabled={busy} onChange={(e) => (unsent.count || busy ? setPendingFile(e.target.value) : setFile(e.target.value))} aria-label="Types file">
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
                    <SimpleView rows={rows} changes={changes} open={open} selected={chosenCat} busy={busy} onSelect={setChosenCat} onFocus={setFocusName} />
                  ) : <AdvancedView rows={rows} filter={filter} changes={changes} proposals={types} busy={busy} onFocus={setFocusName} />}
                  <SendBar unsent={unsent} sent={sent} canSend={canSend} onSend={() => void send()} checkAgain={checkAgain} />
                </>
              ) : !error ? <div className="card empty">Reading the types file…</div> : null}
            </>
          ) : null}
        </section>
        <SidePanel data={data} focusRow={focusName ? changes.byName.get(focusName) ?? null : null} />
      </div>
      {pendingFile ? (
        busy ? (
          <ModalDialog title="A send is still running" confirmLabel="Switch anyway" onCancel={() => setPendingFile(null)} onConfirm={() => { setFile(pendingFile); setPendingFile(null); }}>
            {SEND_RUNNING} Switching the Types file does not stop it. The rest are still made for this file.
          </ModalDialog>
        ) : (
          <ModalDialog title="Switch file and lose your edits?" confirmLabel="Discard the edits and switch" onCancel={() => setPendingFile(null)} onConfirm={() => { setFile(pendingFile); setPendingFile(null); }}>
            You have {unsent.count} unsent change{unsent.count === 1 ? '' : 's'}. Switching the Types file will discard {unsent.count === 1 ? 'it' : 'them'}. Nothing has been written or proposed.
          </ModalDialog>
        )
      ) : null}
      {leaveDialog}
    </Shell>
  );
}
