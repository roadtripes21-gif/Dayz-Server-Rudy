import { HELPER } from '@studio/core/src/words';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ModalDialog } from './ModalDialog';
import type { FixOpen, FixPreview, FixResult, StudioApi } from '../api';

/** The id of the recorded failure an error belongs to, when Studio kept a record and "Fix this for me" can be offered (R1). */
export const fixIdOf = (e: unknown): string | undefined => (e instanceof Error && typeof (e as unknown as { fixId?: unknown }).fixId === 'string' ? (e as unknown as { fixId: string }).fixId : undefined);
/** FR2 (X-10): the failure text without terminal commands when the service sent it; the full message only as the last resort. */
export const plainOf = (e: unknown): string => (e instanceof Error && typeof (e as unknown as { plain?: unknown }).plain === 'string' ? (e as unknown as { plain: string }).plain : e instanceof Error ? e.message : 'Something went wrong.');

/** A failure of which nothing is left to put back after all: what went wrong stays on the screen, without the words about the button (F-330). */
const LOOKED_AGAIN = 'Studio has looked again since, and nothing of it is left to put back.';
export const nothingLeftText = (plain: string): string => `${plain.split(' The "Fix this for me" button')[0]} ${LOOKED_AGAIN}`;

const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');
const list = (l: string[]) => l.join(', ');
/** F-334: of a save or restore that was complete before Studio was stopped. */
const stays = (r: { kind: 'batch' | 'rollback'; id: string }) => (r.kind === 'batch' ? `${r.id} stays saved` : `The restore ${r.id} stays as it is`);

/** What to tell the owner after a fix: success, and plainly everything that is still theirs to deal with (every file named, none cut off). */
export function fixedText(r: FixResult): { text: string; warn: boolean } {
  const n = r.restored.length + r.removed.length;
  const text = r.saved ? `Fixed. ${stays(r)}, none of your files was changed, and Git is up to date again.` : r.putBack ? 'Fixed. What Git had left behind is gone, and none of your files was changed.' : `Fixed. ${n} ${n === 1 ? 'file was' : 'files were'} put back as they were before ${r.id}, and the kept snapshot was deleted.`;
  const notStudio = [...new Set([...r.untracked, ...r.leftovers])];
  const staged = [...new Set(r.staged ?? [])];
  const parts: string[] = [];
  if (notStudio.length) parts.push(`these files are not Studio's, so Studio left them: ${list(notStudio)}. The next change is refused while ${notStudio.length === 1 ? 'it is' : 'they are'} there. Ask ${HELPER}, before you move or delete ${notStudio.length === 1 ? 'it' : 'them'}`);
  if (staged.length) parts.push(`these changes are staged in Git and are not Studio's, so Studio left them: ${list(staged)}. The next change is refused while ${staged.length === 1 ? 'it is' : 'they are'} staged. Ask ${HELPER}`);
  const locked = r.locked ?? []; const one = locked.length === 1;
  if (locked.length) parts.push(`${one ? 'a lock file of Git is' : 'lock files of Git are'} still in the way: ${list(locked)}. Another program that uses Git is busy, or it stopped and left ${one ? 'that' : 'those'} behind. Close every program that uses Git (GitHub Desktop, an editor). If ${one ? 'it is' : 'they are'} still there then, close Studio, delete only ${one ? 'that lock file' : 'those lock files'}, and start Studio again`);
  if (r.noteKept) parts.push('Studio could not clear its own note about this failure; press "Fix this for me" once more to finish');
  const last = `${r.capitals ? ` ${r.capitals}` : ''}${r.more ? ' There is one more thing to put right: press "Fix this for me" in the other box too.' : ''}`; // F-695, F-483
  if (parts.length) return { text: `${text} But ${parts.join('. And ')}.${last}`, warn: true };
  return { text: `${text}${last || (r.waits ? '' : ' Studio can work again.')}`, warn: !!r.capitals };
}

/**
 * R1 (DV-060, option B): every failed run Studio kept a record of, shown in the usual alert place with a "Fix this for me" button. The list comes from the
 * service (so it survives a reload and leaving the screen); `refresh` is bumped when a screen has just seen a failure, and `hint` is that failure itself, so
 * the button stays on screen even if the list cannot be fetched (X-24); when the list then does not have it, `onNothingLeft` gets what to say instead. A late
 * answer from an older request is ignored. The button opens the shared confirmation, which lists the files first. Nothing is fixed until "Fix now".
 */
export function FixPanel({ api, refresh, onFixed, onNothingLeft, hint }: { api: StudioApi; refresh: number; onFixed: () => unknown; onNothingLeft?: (text: string) => void; hint?: { uid: string; id?: string; plain: string } | null }) {
  const [open, setOpen] = useState<FixOpen[]>([]);
  const [gone, setGone] = useState<string[]>([]); // fallback buttons the service has said it does not know (retired or never kept)
  const [listError, setListError] = useState<string | null>(null);
  const [notes, setNotes] = useState<{ id: string; text: string; warn: boolean }[]>([]);
  const [dialogFor, setDialogFor] = useState<string | null>(null);
  const seq = useRef(0);
  const fixed = useRef<string[]>([]); // what the button has put right here: nothing more needs saying about it
  const nothingLeft = useRef(onNothingLeft); nothingLeft.current = onNothingLeft;
  const load = useCallback(() => {
    const mine = ++seq.current;
    api.listFailures().then((l) => { if (mine === seq.current) { setOpen(l); setListError(null); if (hint && !l.some((f) => f.uid === hint.uid)) { setGone((g) => (g.includes(hint.uid) ? g : [...g, hint.uid])); if (!fixed.current.includes(hint.uid)) nothingLeft.current?.(nothingLeftText(hint.plain)); } } }).catch((e) => { if (mine === seq.current) setListError(errText(e)); });
  }, [api, hint]);
  useEffect(() => { load(); }, [load, refresh]);
  const rows: { uid: string; id: string; plain: string; saved?: FixOpen; putBack?: true }[] = [...open.map((f) => ({ uid: f.uid, id: f.id, plain: f.plain, saved: f.saved && f, putBack: f.putBack })), ...(hint && !gone.includes(hint.uid) && !open.some((f) => f.uid === hint.uid) ? [{ uid: hint.uid, id: hint.id ?? '', plain: hint.plain }] : [])];
  return (
    <>
      {notes.map((n) => <div key={n.id} role="status" className={`card tight ${n.warn ? 'badbox' : 'good'}`} data-testid="fix-result">{n.text}</div>)}
      {listError ? (
        <div role="alert" className="alert flat" data-testid="fix-list-error">
          Studio could not check whether a failed run is waiting to be fixed ({listError}). A failed run that is waiting would not show here until this works.
          <div className="fixrow"><button type="button" className="btn" onClick={load}>Check again</button></div>
        </div>
      ) : null}
      {rows.map((f) => (
        <div key={f.uid} role="alert" className="alert flat" data-testid={`failure-${f.id || f.uid}`}>
          {f.plain}
          <div className="fixrow">
            <span className="sub">{f.saved ? `Studio can take that lock file away and finish. ${stays(f.saved)}. If another program that uses Git is open (GitHub Desktop, an editor), close it first.` : f.putBack ? 'Studio can take that lock file away. If another program that uses Git is open (GitHub Desktop, an editor), close it first.' : 'Studio kept a snapshot from before this, so the files can be put back. If a program may be holding them (an editor, antivirus, backup or sync tool), close it first.'}</span>
            <button type="button" className="btn pri" onClick={() => setDialogFor(f.uid)}>Fix this for me</button>
          </div>
        </div>
      ))}
      {dialogFor ? <FixDialog api={api} uid={dialogFor} only={open.find((f) => f.uid === dialogFor && (f.saved || f.putBack))} onCancel={() => { setDialogFor(null); load(); }} onFixed={(r) => {
        const t = fixedText(r); fixed.current.push(dialogFor);
        setDialogFor(null); setNotes((n) => [...n, { id: `${r.id}-${n.length}`, ...t }]); load(); void onFixed();
      }} /> : null}
    </>
  );
}

function FixDialog({ api, uid, only, onCancel, onFixed }: { api: StudioApi; uid: string; only?: FixOpen; onCancel: () => void; onFixed: (r: FixResult) => void }) {
  const [preview, setPreview] = useState<FixPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const look = useCallback(async (pressed = false) => {
    try { const p = await api.previewFix(uid); if (alive.current) setPreview(p); }
    // after a press that did not finish: that nothing more is left to put back is said after why it stopped, and does not take that away, or the lock file it named (F-345)
    catch (e) { if (alive.current) { setPreview(null); const after = pressed && (e as { code?: string }).code === 'nothing-to-fix'; setError((was) => (after ? `${was} ${LOOKED_AGAIN}` : errText(e))); } }
  }, [api, uid]);
  useEffect(() => { void look(); }, [look]);
  async function go() {
    if (running.current || !preview || preview.conflicts.length) return;
    running.current = true; setBusy(true); setError(null);
    try { onFixed(await api.fix(uid, preview.token)); }
    catch (e) {
      // X-26: whatever stopped it, the owner confirms again on what is true NOW: the list is looked at afresh, never the old one
      setError(errText(e)); setBusy(false); setPreview(null); await look(true);
    }
    finally { running.current = false; }
  }
  const id = preview?.id ?? 'the failed run';
  const [locks, own] = [true, false].map((git) => (preview?.cleanup ?? []).filter((f) => f.startsWith('.git/') === git)) as [string[], string[]];
  const nothing = preview ?? only; // of a run that is complete, or was put back already, only Git's lock files go
  const files = preview ? [...preview.restore.map((f) => ({ f, what: 'put back' })), ...preview.remove.map((f) => ({ f, what: 'removed: the failed run added it' }))] : [];
  return (
    <ModalDialog title={nothing?.saved ? `Finish ${nothing.kind === 'batch' ? 'saving' : 'the restore'} ${nothing.id}?` : nothing?.putBack ? `Delete the lock ${locks.length > 1 ? 'files' : 'file'} that Git left?` : `Put the files back from before ${id}?`} confirmLabel={busy ? 'Fixing…' : 'Fix now'} onCancel={onCancel} onConfirm={() => void go()} confirmDisabled={!preview || preview.conflicts.length > 0} busy={busy}>
      {!preview && !error ? <p>Working out what would change…</p> : null}
      {preview?.saved || preview?.putBack ? (
        <>
          <p className="what">{preview.saved ? `${stays(preview)}, and none` : 'None'} of your files is changed. {locks.length ? 'Studio only deletes these lock files of Git, because Git saves nothing while they are there:' : 'The lock file that was in the way is gone already, so Studio only brings Git up to date.'}</p>
          {locks.length ? <ul className="files mono">{locks.map((f) => <li key={f}>{f}</li>)}</ul> : null}
          <p className="safe">Each lock file is deleted only while it is still the one listed here. After that Studio brings Git up to date.</p>
        </>
      ) : preview ? (
        <>
          <p className="what">{files.length ? `${files.length} ${files.length === 1 ? 'file' : 'files'} will be put back as they were in the kept snapshot "${preview.snapshot}", taken before ${id}:` : `No file needs changing. Studio will only finish tidying up and delete the kept snapshot "${preview.snapshot}".`}</p>
          <ul className="files mono">{files.map(({ f, what }) => <li key={f}>{f} <span className="sub">({what})</span></li>)}</ul>
          {preview.takesBackCommit ? <p className="what">Studio's own unfinished save ({preview.takesBackCommit}) is taken back too.</p> : null}
          {own.length ? <><p className="what">Studio's own leftovers that are deleted too, because each holds exactly what Studio wrote:</p><ul className="files mono">{own.map((f) => <li key={f}>{f}</li>)}</ul></> : null}
          {locks.length ? <><p className="what">Lock files that Git left when it was stopped together with Studio. They are deleted too, because Git saves nothing while they are there:</p><ul className="files mono">{locks.map((f) => <li key={f}>{f}</li>)}</ul></> : null}
          {preview.willLeave.length ? <><p className="what">These are not provably Studio's, so Studio leaves them (the next change is refused while they are there; ask {HELPER}, before you move or delete them):</p><ul className="files mono">{preview.willLeave.map((f) => <li key={f}>{f}</li>)}</ul></> : null}
          {preview.conflicts.length ? (
            <div role="alert" className="alert inline">
              Studio will not fix this yet, because {preview.conflicts.length === 1 ? 'a file' : 'files'} changed after the failure and may hold your work:
              <ul className="files mono">{preview.conflicts.map((c) => <li key={c.path}>{c.path} <span className="sub">({c.why})</span></li>)}</ul>
              Nothing was changed. Look at {preview.conflicts.length === 1 ? 'it' : 'them'} first.
            </div>
          ) : <p className="safe">Only the files listed are touched, and only because Studio recorded that the failed run changed them. Each file is checked again just before it is written, read back afterwards, and the kept snapshot is deleted only when everything is correct.</p>}
        </>
      ) : null}
      {error ? <div role="alert" className="alert inline">{error}</div> : null}
    </ModalDialog>
  );
}
