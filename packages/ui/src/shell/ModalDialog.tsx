import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

let openCount = 0;
/** True while any modal dialog is open. Anything that could leave the screen checks this first. */
export const modalIsOpen = () => openCount > 0;

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * THE dialog for anything that could lose the owner's work (step 7c, M-06 and M-08). It is truly modal:
 * - everything behind it is inert (no clicks, no focus, hidden from screen readers) and a click on the dark area does nothing;
 * - keyboard focus is trapped: Tab and Shift+Tab cycle only between its own buttons, and focus starts on Cancel;
 * - Escape is Cancel; only the confirm button does the risky thing;
 * - when it closes, focus goes back to where it was.
 */
export function ModalDialog({ title, children, confirmLabel, cancelLabel = 'Cancel', onCancel, onConfirm, confirmDisabled = false, busy = false }: {
  title: string; children: ReactNode; confirmLabel: string; cancelLabel?: string; onCancel: () => void; onConfirm: () => void;
  /** The confirm button is off (for example while something is still being worked out). */
  confirmDisabled?: boolean;
  /** Something is running: Cancel and Escape do nothing until it is done. */
  busy?: boolean;
}) {
  const titleId = useId();
  const scrim = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    openCount += 1;
    const returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const made: Element[] = [];
    for (const el of Array.from(document.body.children)) {
      if (el === scrim.current || el.hasAttribute('inert')) continue;
      el.setAttribute('inert', ''); made.push(el);
    }
    cancel.current?.focus();
    const items = () => Array.from(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!busyRef.current) onCancelRef.current(); return; }
      if (e.key !== 'Tab') return;
      e.preventDefault();
      const list = items();
      if (!list.length) return;
      const i = list.indexOf(document.activeElement as HTMLElement);
      const next = i === -1 ? (e.shiftKey ? list[list.length - 1]! : list[0]!) : list[(i + (e.shiftKey ? -1 : 1) + list.length) % list.length]!;
      next.focus();
    };
    const onFocus = (e: FocusEvent) => { if (box.current && e.target instanceof Node && !box.current.contains(e.target)) (cancel.current ?? items()[0])?.focus(); };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('focusin', onFocus);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('focusin', onFocus);
      for (const el of made) el.removeAttribute('inert');
      openCount -= 1;
      if (returnTo?.isConnected) returnTo.focus();
    };
  }, []);

  return createPortal(
    <div className="scrim modal" ref={scrim} onClick={(e) => e.stopPropagation()}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={titleId} className="dialog">
        <h2 id={titleId} className="h2">{title}</h2>
        <div className="what">{children}</div>
        <div className="actions">
          <button type="button" ref={cancel} className="btn" onClick={onCancel} disabled={busy}>{cancelLabel}</button>
          <button type="button" className="btn danger" onClick={onConfirm} disabled={confirmDisabled || busy}>{confirmLabel}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
