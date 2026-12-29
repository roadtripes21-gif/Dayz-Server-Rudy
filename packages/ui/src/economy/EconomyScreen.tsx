// Economy: how much of each item spawns. This file puts the screen together. The parts:
//   useTypesFile.ts   the file on the screen, what it holds, and what is in Proposals for it
//   useChanges.ts     everything typed and not sent yet, and what the boxes and buttons do
//   states.ts         what each category's percentage does to its items (worked out only, nothing drawn)
//   jobs.ts           the proposals that Send makes
//   units.ts          which items share one percentage: a category, or each of its subcategories
//   SimpleView.tsx    a percentage for each category; IntermediateView.tsx: for each subcategory of one; SimpleItems.tsx: the items of the chosen one
//   PercentRow.tsx, Tiles.tsx   the slider, the box and the line of one percentage; the five numbers at the top
//   AdvancedView.tsx  every item, with useFilters.ts (filters and search) and ItemRow.tsx (one item)
//   SendBar.tsx, SidePanel.tsx   the bar at the bottom and the panel on the right
//   model.ts, percent.ts, filterMemory.ts   the rows and filters, the rules for percentages, and what is remembered between visits (no React)
import { useEffect, useMemo, useState } from 'react';
import type { Proposal, StudioApi } from '../api';
import { ModalDialog } from '../shell/ModalDialog';
import { Shell } from '../shell/Shell';
import { onChangeHere } from '../shell/otherWindows';
import { SEND_RUNNING, useLeaveProtection, useSender } from '../shell/unsent';
import { AdvancedView } from './AdvancedView';
import { IntermediateView } from './IntermediateView';
import { sendJobs } from './jobs';
import { buildRows, isStudioFile, isVanillaFile, ofMod } from './model';
import { loadMode, saveMode, type EconomyMode } from './percent';
import { SendBar } from './SendBar';
import { SidePanel } from './SidePanel';
import { SimpleView } from './SimpleView';
import { isPartKey } from './units';
import { useChanges } from './useChanges';
import { useFilters } from './useFilters';
import { useSubcategories, useTypesFile } from './useTypesFile';

export function EconomyScreen({ api }: { api: StudioApi }) {
  const { busy, busyRef, send: runJobs } = useSender(api);
  const types = useTypesFile(api);
  const { files, left, file, fileRef, setFile, data, error, setError, open, openUnknown, looking, loadOpen, read, lookAgain } = types;
  const rows = useMemo(() => (data ? buildRows(data) : []), [data]);
  const filter = useFilters(file, data, rows);
  const hasParts = !!api.getSubcategories; const [chosenMode, setMode] = useState<EconomyMode>(loadMode); const mode = chosenMode === 'intermediate' && !hasParts ? 'simple' : chosenMode;
  // sorting every item takes a few seconds, so it is asked for only where it matters: in Intermediate, and when a subcategory has a percentage of its own
  const parts = useSubcategories(api, data, mode === 'intermediate' || !!data?.remembered.parts?.length || Object.keys(types.openGroups).some(isPartKey));
  const changes = useChanges(api, types, rows, busyRef, parts.subs);
  const { edits, unsent } = changes;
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
  const canSend = !busy && !looking && unsent.dirty.length + unsent.planned + unsent.quiet > 0 && !unsent.bad.length && !unsent.dirty.some((r) => edits[r.name]!.pending);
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
  // a save, restore or repair from this window ended: he may have come here while it ran (F-390). A send of his own is waited for
  const [late, setLate] = useState(false); useEffect(() => onChangeHere(() => setLate(true)), []);
  useEffect(() => { if (late && !busy && file) { setLate(false); void lookAgain(file, changes.followNumbers); } }, [late, busy, file]); // eslint-disable-line react-hooks/exhaustive-deps
  const checkAgain = <button type="button" className="link" disabled={busy} onClick={() => { if (file) void lookAgain(file, changes.followNumbers); }}>Check again</button>;

  return (
    <Shell api={api} title="Economy: how much spawns" current="economy">
      <div className="body">
        <section className="pmain eco">
          {error ? <div role="alert" className="alert flat">{error}</div> : null}
          {files && files.length === 0 ? <div className="card empty">No readable types file was found in the working copy.</div> : null}
          {left.map((f) => <div key={f.path} role="note" className="note warn" data-testid="types-unread">{f.path} could not be read, so it is not in the list of types files{isVanillaFile(f.path) && !ofMod(f.path) ? `. It is the map's own file: its amounts are not known just now${file ? ', and what you see here is another file' : ''}` : ''}. {f.issues[0] ?? ''}</div>)}
          {file ? (
            <>
              <div className="eco-head">
                <div className="modes" role="group" aria-label="View">
                  {([['simple', 'Simple', 'Percent of stock, per category'], ['intermediate', 'Intermediate', 'Percent of stock, per subcategory'], ['advanced', 'Advanced', 'Every item: nominal and min']] as const).map(([key, label, sub]) => (
                    <button key={key} type="button" className={`mode${mode === key ? ' on' : ''}`} aria-pressed={mode === key} disabled={key === 'intermediate' && !hasParts} title={key === 'intermediate' && !hasParts ? 'There are no subcategories here' : undefined}
                      onClick={() => { setMode(key); saveMode(key); }}><b>{label}</b><span>{sub}</span></button>
                  ))}
                </div>
                <label className="filebox">Types file
                  <select value={file} disabled={busy} onChange={(e) => (unsent.count || busy ? setPendingFile(e.target.value) : setFile(e.target.value))} aria-label="Types file">
                    {files!.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </label>
              </div>
              {mode === 'advanced' ? <div className="eco-intro"><b>Nominal</b> is how many of an item the economy aims to keep on the map and <b>min</b> is when it spawns more. Change a number and send it as a proposal. Nothing is written until you approve it.</div> : null}
              {isStudioFile(file) ? (
                <div role="note" className="eco-intro" data-testid="own-file-notice"><b>This is Studio's own loot file,</b> with the items you gave an entry on Sorting, Items without an entry. No mod update changes it.</div>
              ) : !isVanillaFile(file) ? (
                <div role="note" aria-label="Mod file" className="note warn" data-testid="mod-notice">
                  <b>This is a mod file.</b> A mod update may overwrite edits made here. Studio's plan after a mod update (D-018) is to re-read the mod config and report what changed before suggesting anything; that part is not built yet. You can still edit and send changes.
                </div>
              ) : null}
              {data && !data.ok ? <div role="alert" className="alert flat">This file is read-only: {data.issues.join(' ')}</div> : null}
              {data?.ok ? (
                <>
                  {data.remembered.note ? <div role="note" className="note warn" data-testid="renamed-note">{data.remembered.note}</div> : null}
                  {openUnknown ? <div role="note" className="note warn" data-testid="proposals-unknown">Studio could not check what is already in Proposals, so a change you send may be there twice. {checkAgain}</div> : null}
                  {parts.message ? <div role="alert" className="alert flat">Your subcategories could not be read: {parts.message.replace(' Nothing was changed.', '')} Nothing was changed. Categories whose subcategories have different percentages cannot be changed until then. <button type="button" className="link" onClick={parts.again}>Try again</button></div> : null}
                  {parts.subs?.unsure?.map((t) => <div key={t} role="note" className="note warn">{t}</div>)}
                  {mode !== 'advanced' && !data.remembered.ok ? (
                    <div role="alert" className="alert flat">Percentages cannot be used right now. {data.remembered.message} You can still change items one by one in Advanced.</div>
                  ) : mode === 'simple' ? (
                    <SimpleView rows={rows} changes={changes} open={open} selected={chosenCat} busy={busy} onSelect={setChosenCat} onFocus={setFocusName} />
                  ) : mode === 'intermediate' && !parts.subs ? (parts.message ? null
                    : <div className="card empty" role="status">Studio is reading which item is in which subcategory. That can take a few seconds…</div>
                  ) : mode === 'intermediate' ? (
                    <IntermediateView rows={rows} data={data} subs={parts.subs!} changes={changes} open={open} selected={chosenCat} busy={busy} onSelect={setChosenCat} onFocus={setFocusName} />
                  ) : <AdvancedView rows={rows} filter={filter} changes={changes} proposals={types} busy={busy} onFocus={setFocusName} />}
                  <SendBar unsent={unsent} sent={sent} canSend={canSend} onSend={() => void send()} checkAgain={checkAgain} />
                </>
              ) : !error ? <div className="card empty">Reading the types file…</div> : null}
            </>
          ) : null}
        </section>
        <SidePanel data={data} percents={mode === 'intermediate' ? { ...changes, selected: chosenCat } : null} focusRow={focusName ? changes.byName.get(focusName) ?? null : null} />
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
