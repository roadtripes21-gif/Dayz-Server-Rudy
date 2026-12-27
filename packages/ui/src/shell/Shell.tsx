import { useContext, useEffect, useState, type ReactNode } from 'react';
import type { AiSpend, StudioApi } from '../api';
import { getLeaveGuard } from './leaveGuard';
import { modalIsOpen } from './ModalDialog';
import { onChangeHere } from './otherWindows';
import { PartScreens, type PartScreen } from './partScreens';

const NAV = ['Home', 'Mods', 'Mod settings', 'Sorting', 'Suggestions', 'Proposals', 'Economy', 'Traders', 'History and backups', 'Export and Validate', 'AI settings'] as const;
/** Milestone 2: in the menu only once a screen for it exists. */
const PARTS: readonly string[] = ['Sorting', 'Suggestions', 'AI settings'] satisfies PartScreen['menu'][];
/** The screens that exist. Everything else in the navigation is shown but not clickable. */
const BUILT: Record<string, { key: 'proposals' | 'history' | 'economy' | 'traders' | 'export' | 'mods'; href: string }> = {
  Mods: { key: 'mods', href: '#/mods' },
  Proposals: { key: 'proposals', href: '#/proposals' },
  Economy: { key: 'economy', href: '#/economy' },
  Traders: { key: 'traders', href: '#/traders' },
  'History and backups': { key: 'history', href: '#/history' },
  'Export and Validate': { key: 'export', href: '#/export' },
};
const gbp = (n: number) => `£${n.toFixed(2)}`;

/** Navigation, header and AI-spend widget, as in the v0.8 mock-ups. Screens that are not built yet are shown but not clickable. */
export function Shell({ api, title, children, current = 'history', openCount }: { api: StudioApi; title: string; children: ReactNode; current?: 'proposals' | 'history' | 'economy' | 'traders' | 'export' | 'mods' | 'setup' | PartScreen['menu']; /** When the screen knows the open-proposal count it passes it, so the badge follows what the screen shows. */ openCount?: number }) {
  const parts = useContext(PartScreens);
  const [open, setOpen] = useState<number | null>(null);
  const [spend, setSpend] = useState<AiSpend | null>(null);
  useEffect(() => {
    let live = true, asked = 0;
    const count = () => { const mine = ++asked; api.getOpenProposalCount().then((n) => live && mine === asked && setOpen(n)).catch(() => {}); };
    count(); const stop = onChangeHere(count); // F-390: also after a save that was still running when he came to this page
    api.getAiSpend().then((s) => live && setSpend(s)).catch(() => {});
    return () => { live = false; stop(); };
  }, [api]);
  return (
    <div className="app">
      <aside className="nav">
        <div className="brand">DayZ Server Studio</div>
        <div className="brand-sub">Deer Isle Hardcore PvE</div>
        <nav aria-label="Main">
          <ul>
            {NAV.map((n) => {
              const part = parts.find((s) => s.menu === n);
              if (PARTS.includes(n) && !part) return null;
              const built = part ? { key: part.menu, href: part.href } : BUILT[n];
              const on = built?.key === current;
              const badge = n === 'Proposals' ? openCount ?? open : null;
              const inner = (<><span>{n}</span>{badge ? <span className="badge" data-testid="proposal-badge">{badge}</span> : null}</>);
              return (
                <li key={n} className={`item${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} aria-disabled={built ? undefined : true} title={built ? undefined : 'Not built yet'}>
                  {built ? <a href={built.href} className="navlink" onClick={(e) => {
                    if (modalIsOpen()) { e.preventDefault(); return; } // a dialog is open: nothing behind it works
                    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return; // X-14: a new tab or window keeps this page and its edits as they are
                    const g = getLeaveGuard();
                    if (!on && g?.dirty()) { e.preventDefault(); g.ask(built.href, 'push'); } // unsent edits: ask first
                  }}>{inner}</a> : inner}
                </li>
              );
            })}
          </ul>
        </nav>
        <div style={{ flex: 1 }} />
        <div className="spend">
          AI spend this month<br />
          <b>{spend ? `${gbp(spend.spent)} of ${gbp(spend.cap)}` : '…'}</b>
          <div className="bar"><div style={{ width: `${spend ? Math.min(100, (spend.spent / spend.cap) * 100) : 0}%` }} /></div>
        </div>
      </aside>
      <div className="main">
        <header className="top"><h1 className="h1">{title}</h1></header>
        {children}
      </div>
    </div>
  );
}
