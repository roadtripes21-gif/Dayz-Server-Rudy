// Saving what the owner decides for Studio alone: his list of subcategories and his table of tiers. Where that alters no server file it is saved at once; where it does, or where something else has to be decided first, it waits in Proposals.
import { useEffect, useRef, type RefObject } from 'react';
import type { Proposal, StudioApi } from '../api';
import { listOf } from '../proposals/model';
import { errorText } from '../shell/unsent';
import { sortingOf } from './api';
import { items } from './model';

export type Saved = { is: 'saved' | 'waits'; proposal: Proposal } | { is: 'failed'; error: string; /** Saving stopped halfway: it is in Proposals. */ waits: boolean };
/** `load`: reads the screen again; it is done before the answer comes, whatever that is. */
export async function saveList(api: StudioApi, request: Record<string, unknown>, load: () => Promise<void>): Promise<Saved> {
  let made: Proposal | null = null;
  try {
    made = await api.createProposal({ kind: 'sorting-list', ...request }); const waits = sortingOf(made)?.inFile !== 0 || made.requiresConfirmation || made.conflictsWith.length > 0;
    if (!waits) await api.applyBatch([(await api.approveProposal(made.id, false, made.revision)).id]);
    await load(); return { is: waits ? 'waits' : 'saved', proposal: made };
  } catch (e) {
    await load(); if (!made) return { is: 'failed', error: errorText(e), waits: false };
    // the answer can get lost after all was saved, so ask how the proposal stands before saying anything about it
    const id = made.id; const now = await api.listProposals().then((all) => all.find((p) => p.id === id)?.status, () => undefined); if (now === 'applied') return { is: 'saved', proposal: made }; const waits = now === 'pending' || now === 'approved' || now === 'stale';
    return { is: 'failed', waits, error: `${errorText(e)} ${waits ? `The change is not saved. It is in Proposals as ${id}.` : 'Look in History to see whether the change was saved before you make it again.'}` };
  }
}

/** While it saves everything is locked, and that takes the keyboard away from the button that was pressed. */
export function useKeyboardBack(busy: boolean, panel: RefObject<HTMLElement | null>): void {
  const was = useRef(false); useEffect(() => { if (was.current && !busy && document.activeElement === document.body) panel.current?.focus(); was.current = busy; }, [busy, panel]);
}

export function SavedNotes({ busy, done, left }: { busy: boolean; done: string | null; /** What waits in Proposals instead. */ left: Proposal | null }) {
  return <>
    {busy ? <div className="srt-note" role="status">Saving…</div> : done ? <div className="srt-note" role="status">{done}</div> : null}
    {left ? <div className="srt-note warn" role="status"><span>{waitsFor(left)}</span><a className="link" href="#/proposals">Open Proposals</a></div> : null}
  </>;
}
/** Why a change was not saved at once. */
function waitsFor(p: Proposal): string {
  const n = sortingOf(p)?.inFile ?? listOf(p)?.rows.length ?? 0; const other = p.conflictsWith.join(', ');
  return `${n ? `This changes ${items(n)} in your files, so it waits for your yes in Proposals (${p.id}).` : `This waits in Proposals (${p.id}).`}${other ? ` It cannot go together with ${other}, which waits there too: approve or reject that first.` : ''} Nothing is changed yet.`;
}
