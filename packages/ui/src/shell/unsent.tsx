// What every screen with unsent work shares (S-04 and S-05): the send lock, the leave dialogs, the browser's own
// leave prompt and the "proposals made" banner. Lifted from the Economy screen as built in steps 7c and 7d.
import { useEffect, useRef, useState } from 'react';
import type { Proposal, StudioApi } from '../api';
import { ModalDialog } from './ModalDialog';
import { setLeaveGuard, type LeaveHow } from './leaveGuard';

export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');
export const SEND_RUNNING = 'A send is still in progress. Some proposals may already exist.';

export interface SendJob { request: Record<string, unknown>; /** The proposal exists: drop the edit it came from. */ onSent: () => void }
export interface SendHooks {
  start: () => void;
  error: (message: string) => void;
  /** Reload the open proposals. The send counts as unsent work until this is done. */
  refresh: () => Promise<void>;
  done: (made: Proposal[]) => void;
}

/** One send at a time; `busy` locks the screen. busyRef is for handlers that must see it before the next render. */
export function useSender(api: StudioApi) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  busyRef.current = busy;
  const sending = useRef(false);
  async function send(jobs: SendJob[], hooks: SendHooks) {
    if (sending.current || !jobs.length) return;
    sending.current = true; busyRef.current = true;
    setBusy(true); hooks.start();
    const made: Proposal[] = [];
    try {
      for (const job of jobs) {
        made.push(await api.createProposal(job.request));
        job.onSent();
      }
    } catch (e) { hooks.error(errorText(e)); }
    finally {
      try { await hooks.refresh(); }
      finally {
        sending.current = false; busyRef.current = false; setBusy(false);
        hooks.done(made);
      }
    }
  }
  return { busy, busyRef, send };
}

/**
 * Leaving with unsent work: the sidebar and the browser's Back button ask first; reload and closing the tab get the
 * browser's own prompt. A send that is still running counts as unsent work. Returns the dialog to draw (or null).
 */
export function useLeaveProtection({ unsent, busy, saving = false, otherDialogOpen = false, what }: { unsent: number; busy: boolean; /** What runs is a save of approved proposals, not a send */ saving?: boolean; otherDialogOpen?: boolean; /** What would be lost, when it is not a change waiting to be sent */ what?: string }) {
  const [leaveTo, setLeaveTo] = useState<{ target: string; how: LeaveHow; /** It was asked because a save ran */ saving: boolean } | null>(null);
  const hasWork = unsent > 0 || busy || saving;
  const state = useRef({ hasWork, saving, dialog: false });
  state.current = { hasWork, saving, dialog: otherDialogOpen || !!leaveTo };
  useEffect(() => {
    setLeaveGuard({ dirty: () => state.current.hasWork, ask: (target, how) => { if (!state.current.dialog) setLeaveTo({ target, how, saving: state.current.saving }); } });
    return () => setLeaveGuard(null);
  }, []);
  useEffect(() => {
    if (!hasWork) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasWork]);

  if (!leaveTo) return null;
  const leave = () => { setLeaveTo(null); leaveNow(leaveTo); };
  const lost = unsent && what ? what : unsent
    ? <>You have {unsent} unsent change{unsent === 1 ? '' : 's'}. Leave and lose {unsent === 1 ? 'it' : 'them'}? {unsent === 1 ? 'It has' : 'They have'} not been written or proposed.</>
    : null;
  return saving ? (
    <ModalDialog title="A save is still running" confirmLabel={lost ? 'Leave and discard the edits' : 'Leave anyway'} onCancel={() => setLeaveTo(null)} onConfirm={leave}>
      <p>Leaving does not stop it. History shows the batch as soon as it is saved. If it could not be saved, the proposals are still in Proposals, and it says there why.</p>
      {lost ? <p>{lost}</p> : null}
    </ModalDialog>
  ) : leaveTo.saving && !lost ? (
    <ModalDialog title="The save has ended" confirmLabel="Leave" onCancel={() => setLeaveTo(null)} onConfirm={leave}>
      It ended while this question was open, and nothing is left to lose. Press Cancel to see on this page how it went.
    </ModalDialog>
  ) : busy ? (
    <ModalDialog title="A send is still running" confirmLabel="Leave anyway" onCancel={() => setLeaveTo(null)} onConfirm={leave}>
      {SEND_RUNNING} Leaving does not stop it. The rest are still made. Check Proposals afterwards.
    </ModalDialog>
  ) : (
    <ModalDialog title="Leave this screen and lose your edits?" confirmLabel="Leave and discard the edits" onCancel={() => setLeaveTo(null)} onConfirm={leave}>
      {lost ?? <>The send has finished and nothing is left to lose.</>}
    </ModalDialog>
  );
}

/** Leave for where the owner was heading: Back and Forward go back to the history entry that was undone, a link click goes to its address. */
function leaveNow({ target, how }: { target: string; how: LeaveHow }) {
  setLeaveGuard(null);
  if (how === 'back') window.history.go(-1);
  else if (how === 'forward') window.history.go(1);
  else window.location.hash = target;
}

export function SentBanner({ made }: { made: Proposal[] }) {
  return (
    <div className="banner" data-testid="sent-banner">
      <span>
        {made.length} proposal{made.length === 1 ? '' : 's'} made. Nothing is written until you approve {made.length === 1 ? 'it' : 'them'}.
        {made.filter((p) => p.conflictsWith.length).map((p) => ` ${p.id} conflicts with ${p.conflictsWith.join(', ')}.`).join('')}
      </span>
      <a className="btn" href="#/proposals">Open Proposals</a>
    </div>
  );
}
