// Studio can be open in two windows, and the owner works in Windows Explorer beside it: what a window shows can go out of date without anything happening in it (Codex X-1 of 24 Dec).
// Two ways to find out: a window that saved something tells the others of the same browser, and a window he comes back to looks again.
import { useEffect, useState } from 'react';

const CHANNEL = 'studio-changes';
/** Tells this window from the others. */
const ME = `${Date.now()}-${Math.random()}`;

/** The request at `path` was answered, or its answer was lost. Without this channel, or when the browser refuses it, coming back to a window still makes it look again. */
export function tellWindows(path: string): void {
  try { const c = new BroadcastChannel(CHANNEL); c.postMessage({ path, from: ME }); c.close(); } catch { /* see above */ }
}
/** `heard` gets the address of each such request, and whether this very window sent it. Returns how to stop. */
export function onTold(heard: (path: string, own: boolean) => void): () => void {
  try {
    const c = new BroadcastChannel(CHANNEL);
    c.onmessage = (e: MessageEvent) => { const m = e.data as { path?: unknown; from?: unknown } | null; heard(String(m?.path), m?.from === ME); };
    return () => c.close();
  } catch { return () => {}; }
}

// Within this window: a save goes on when he leaves the screen that started it, and the screen he is on by then shows what was there before (F-390).
const HERE = 'studio-here';
/** The request at `path` was answered, or its answer was lost. */
export function tellHere(path: string): void { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(HERE, { detail: path })); }
/** `heard` runs when files were saved, restored or repaired from this window. Export is told in its own way (onTold). Returns how to stop. */
export function onChangeHere(heard: () => void): () => void {
  const on = (e: Event) => { if (['/api/batches', '/api/rollbacks', '/api/fixes'].includes((e as CustomEvent<string>).detail)) heard(); };
  window.addEventListener(HERE, on); return () => window.removeEventListener(HERE, on);
}

/** Whether this window has the focus. `back` runs when the owner comes back to it or it is seen again: once, although the browser sends two events for one return. */
export function useInFront(back: () => void): boolean {
  const [front, setFront] = useState(() => document.hasFocus());
  useEffect(() => {
    let last = -Infinity;
    const left = () => { last = -Infinity; };
    const came = () => { const now = performance.now(); if (now - last < 1000) return; last = now; back(); };
    const focus = () => { setFront(true); came(); };
    const blur = () => { setFront(false); left(); };
    const seen = () => { if (document.visibilityState === 'visible') came(); else left(); };
    window.addEventListener('focus', focus); window.addEventListener('blur', blur); document.addEventListener('visibilitychange', seen);
    return () => { window.removeEventListener('focus', focus); window.removeEventListener('blur', blur); document.removeEventListener('visibilitychange', seen); };
  }, [back]);
  return front;
}
