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
import { PartScreens, type PartScreen } from './shell/partScreens';
import { SCREENS } from './screens';

const MAIN = { proposals: ProposalsScreen, economy: EconomyScreen, traders: TradersScreen, history: HistoryScreen, export: ExportScreen, mods: ModsScreen };
type MainScreen = keyof typeof MAIN;
const mainScreen = (): MainScreen => (Object.keys(MAIN) as MainScreen[]).find((s) => window.location.hash === `#/${s}`) ?? 'proposals';

/** Six screens so far, and those of milestone 2 (screens.ts); the hash (#/mods, #/proposals, #/economy, #/traders, #/history, #/export) picks one. Unknown addresses open Proposals. */
export function App({ api, screens = SCREENS }: { api: StudioApi; screens?: readonly PartScreen[] }) {
  const route = (): string => screens.find((s) => s.href === window.location.hash)?.href ?? mainScreen();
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
  const Screen = screens.find((s) => s.href === screen)?.Screen ?? MAIN[screen as MainScreen];
  return <PartScreens value={screens}><Screen api={api} /></PartScreens>;
}
