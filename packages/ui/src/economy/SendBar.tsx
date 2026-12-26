// Economy: the bar at the bottom. What waits to be sent, in words, and the button that makes the proposals.
import type { ReactNode } from 'react';
import type { Proposal } from '../api';
import { SentBanner } from '../shell/unsent';
import { placesText, type Unsent } from './states';

/** Where a number cannot be used. That can be out of sight: only the items of one category are on the screen, and in Advanced they can be filtered away. */
const badText = (all: Unsent['bad']) => { const said = all.map(({ cat, item }) => { const where = cat.part ? `${cat.category}, ${cat.label}` : cat.label; return item ? `${item} (${where})` : where; }); return `${said.slice(0, 3).join('; ')}${said.length > 3 ? `; and ${said.length - 3} more` : ''}`; };

/** `sent`: the proposals the last send made. */
export function SendBar({ unsent, sent, canSend, onSend, checkAgain }: { unsent: Unsent; sent: Proposal[] | null; canSend: boolean; onSend: () => void; checkAgain: ReactNode }) {
  const { dirty, planned, quiet, held, heldIn } = unsent; const remembers = `remember what you chose for ${placesText(unsent.quietIn)}`;
  return (
    <div className="card foot ecofoot">
      {sent ? <SentBanner made={sent} /> : null}
      <div className="selected-line">
      {sent || (held && !dirty.length && !planned && !quiet) ? null : <div>{quiet && !planned && !dirty.length ? `No number changes now. Studio will ${remembers}.` : planned ? `${(dirty.length + planned).toLocaleString('en-GB')} item change${dirty.length + planned === 1 ? '' : 's'} ready, in ${placesText(unsent.readyIn)}. Nothing is written until you approve them.`
        : dirty.length ? `${dirty.length} change${dirty.length === 1 ? '' : 's'} ready to send${quiet ? `. Studio will also ${remembers}` : ''}` : 'No changes yet'}</div>}
      {unsent.bad.length ? <div className="warntext" data-testid="bad-line">Send is off: {badText(unsent.bad)} {unsent.bad.length === 1 ? 'has' : 'have'} a number that Studio cannot use.</div> : null}
      {held ? <div data-testid="held-line">{held.toLocaleString('en-GB')} unsent change{held === 1 ? '' : 's'} in {heldIn.length === 1 ? heldIn[0]!.cat.label : placesText(heldIn.map((s) => s.cat))} cannot be sent, because there is already a proposal. {checkAgain}</div> : null}
      </div>
      <button type="button" className="btn pri" disabled={!canSend} onClick={onSend}>{planned || quiet ? 'Send to Proposals' : dirty.length ? `Send ${dirty.length} change${dirty.length === 1 ? '' : 's'} to Proposals` : 'Send changes to Proposals'}</button>
    </div>
  );
}
