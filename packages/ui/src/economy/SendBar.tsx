// Economy: the bar at the bottom. What waits to be sent, in words, and the button that makes the proposals.
import type { ReactNode } from 'react';
import type { Proposal } from '../api';
import { SentBanner } from '../shell/unsent';
import type { Unsent } from './states';

/** `sent`: the proposals the last send made. */
export function SendBar({ unsent, sent, canSend, onSend, checkAgain }: { unsent: Unsent; sent: Proposal[] | null; canSend: boolean; onSend: () => void; checkAgain: ReactNode }) {
  const { dirty, planned, quiet, held, heldIn, changedCategories } = unsent;
  return (
    <div className="card foot ecofoot">
      {sent ? <SentBanner made={sent} /> : null}
      <div className="selected-line">
      {sent || (held && !dirty.length && !planned && !quiet) ? null : <div>{quiet && !planned && !dirty.length ? `No number changes now. Studio will remember what you chose for ${quiet} categor${quiet === 1 ? 'y' : 'ies'}.` : planned ? `${(dirty.length + planned).toLocaleString('en-GB')} item change${dirty.length + planned === 1 ? '' : 's'} ready, in ${changedCategories} categor${changedCategories === 1 ? 'y' : 'ies'}. Nothing is written until you approve them.`
        : dirty.length ? `${dirty.length} change${dirty.length === 1 ? '' : 's'} ready to send${quiet ? `. Studio will also remember what you chose for ${quiet} categor${quiet === 1 ? 'y' : 'ies'}` : ''}` : 'No changes yet'}</div>}
      {held ? <div data-testid="held-line">{held.toLocaleString('en-GB')} unsent change{held === 1 ? '' : 's'} in {heldIn.length === 1 ? heldIn[0]!.cat.label : `${heldIn.length} categories`} cannot be sent, because there is already a proposal. {checkAgain}</div> : null}
      </div>
      <button type="button" className="btn pri" disabled={!canSend} onClick={onSend}>{planned || quiet ? 'Send to Proposals' : dirty.length ? `Send ${dirty.length} change${dirty.length === 1 ? '' : 's'} to Proposals` : 'Send changes to Proposals'}</button>
    </div>
  );
}
