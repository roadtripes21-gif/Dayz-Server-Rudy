import { useEffect, useRef, useState } from 'react';
import type { StudioApi } from './api';
import { HistoryScreen } from './history/HistoryScreen';
import { EconomyScreen } from './economy/EconomyScreen';
import { ExportScreen } from './export/ExportScreen';
import { ModsScreen } from './mods/ModsScreen';
import { TradersScreen } from './traders/TradersScreen';
import { ProposalsScreen } from './proposals/ProposalsScreen';
import { getLeaveGuard } from './shell/leaveGuard';
import { modalIsOpen } from './shell/ModalDialog';

const route = () => (window.location.hash === '#/history' ? 'history' : window.location.hash === '#/economy' ? 'economy' : window.location.hash === '#/traders' ? 'traders' : window.location.hash === '#/export' ? 'export' : window.location.hash === '#/mods' ? 'mods' : 'proposals');

/** Six screens so far; the hash (#/mods, #/proposals, #/economy, #/traders, #/history, #/export) picks one. Unknown addresses open Proposals. */
export function App({ api }: { api: StudioApi }) {
  const [screen, setScreen] = useState(route());
  // Every history entry the app lands on is numbered (history.state.studioIdx), so a Back or Forward that is refused can be undone
  // with history.go in the right direction. The stack is never rewritten (step 7c follow-up, F-003, M-16).
  const idx = useRef(0);
  const undoing = useRef(false); // a refused move is being undone: a second event for the same move must not undo it twice
  useEffect(() => {
    const s = (window.history.state as { studioIdx?: number } | null)?.studioIdx;
    if (s === undefined) window.history.replaceState({ studioIdx: 0 }, '', window.location.href);
    idx.current = s ?? 0;
  }, []);
  useEffect(() => {
    const on = () => {
      // The back button or an edited address must not lose unsent work, and must not work behind an open dialog.
      const landed = (window.history.state as { studioIdx?: number } | null)?.studioIdx;
      const g = getLeaveGuard();
      if (route() !== screen && (modalIsOpen() || g?.dirty())) {
        if (undoing.current) return;
        undoing.current = true;
        window.setTimeout(() => { undoing.current = false; }, 1000); // never stay stuck if the browser had nowhere to go
        const target = window.location.hash;
        const how = landed === undefined || landed > idx.current ? 'forward' : 'back';
        window.history.go(how === 'forward' ? -1 : 1); // undo the move: go back to the entry we left
        if (!modalIsOpen()) g?.ask(target, how);
        return;
      }
      undoing.current = false;
      if (landed === undefined) { idx.current += 1; window.history.replaceState({ studioIdx: idx.current }, '', window.location.href); } // a new entry: number it, same address
      else idx.current = landed;
      setScreen(route());
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, [screen]);
  if (screen === 'history') return <HistoryScreen api={api} />;
  if (screen === 'export') return <ExportScreen api={api} />;
  if (screen === 'mods') return <ModsScreen api={api} />;
  if (screen === 'traders') return <TradersScreen api={api} />;
  return screen === 'economy' ? <EconomyScreen api={api} /> : <ProposalsScreen api={api} />;
}
