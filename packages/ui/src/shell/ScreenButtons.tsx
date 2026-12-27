// The buttons at the top of screens that share one menu entry ("Loot on the map" and "Trader prices" under Suggestions).
import { useContext } from 'react';
import { getLeaveGuard } from './leaveGuard';
import { PartScreens, type PartScreen } from './partScreens';

export function ScreenButtons({ menu, href }: { menu: PartScreen['menu']; /** The screen it stands on. */ href: PartScreen['href'] }) {
  const screens = useContext(PartScreens);
  const go = (to: string) => {
    if (to === href) return;
    const g = getLeaveGuard();
    if (g?.dirty()) g.ask(to, 'push'); else window.location.hash = to; // unsent edits: ask first
  };
  return (
    <div className="modes" role="group" aria-label={menu}>
      {screens.filter((s) => s.menu === menu && s.button).map((s) => (
        <button key={s.href} type="button" className={`mode${s.href === href ? ' on' : ''}`} aria-pressed={s.href === href} onClick={() => go(s.href)}><b>{s.button!.title}</b><span>{s.button!.about}</span></button>
      ))}
    </div>
  );
}
