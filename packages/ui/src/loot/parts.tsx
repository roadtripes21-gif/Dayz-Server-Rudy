// The small parts both loot screens draw.
import type { ReactNode } from 'react';
import type { Proposal } from '../api';
import { SentBanner } from '../shell/unsent';

export const Tile = ({ lab, n, sub }: { lab: string; n: ReactNode; sub: string }) => <div className="card tile"><span className="lab">{lab}</span><span className="tile-n">{n}</span><span className="sub">{sub}</span></div>;
export const Lit = ({ on, children }: { on: boolean; children: ReactNode }) => <span style={on ? { color: 'var(--acc)' } : undefined}>{children}</span>;
/** A card in the panel on the right: a heading and what it says. */
export const Card = ({ lab, warn = false, children }: { lab: string; warn?: boolean; children: ReactNode }) => <div className={`card ${warn ? 'warnbox' : 'dark'}`}><div className="lab">{lab}</div><div className="what">{children}</div></div>;
export const Waits = ({ id }: { id: string }) => <span className="pill info" title={`It is in ${id}. Approve or reject that first.`}>In Proposals</span>;

/** The bar at the bottom: what is ticked, and the two buttons. */
export function Foot({ sent, line, some, locked, busy, onNone, onSend }: { sent: Proposal[] | null; line: ReactNode; some: boolean; locked: boolean; busy: boolean; onNone: () => void; onSend: () => void }) {
  return (
    <div className="card foot ecofoot">
      {sent ? <SentBanner made={sent} /> : null}
      {sent && !some ? null : <span className="selected-line" data-testid="ticked-line">{line}</span>}
      <span style={{ display: 'flex', gap: 14, flex: 'none' }}>
        <button type="button" className="btn" disabled={busy || !some} onClick={onNone}>Untick all</button>
        <button type="button" className="btn pri" disabled={locked || !some} onClick={onSend}>{busy ? 'Sending…' : 'Send to Proposals'}</button>
      </span>
    </div>
  );
}
