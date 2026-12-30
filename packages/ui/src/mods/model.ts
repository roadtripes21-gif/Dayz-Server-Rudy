// Pure logic for the Mods screen (V1): the words and the order.
import { HELPER } from '@studio/core/src/words';
import type { ModHealth } from '../api';
import type { Tone } from '../history/model';

const n = (v: number) => v.toLocaleString('en-GB');
const s = (v: number, one: string, more = `${one}s`) => `${n(v)} ${v === 1 ? one : more}`;
type State = ModHealth['state'];

export const STATE: Record<State, { label: string; tone: Tone }> = {
  broken: { label: 'Broken file', tone: 'bad' }, 'no-files': { label: 'No files', tone: 'warn' }, look: { label: 'Look', tone: 'warn' }, unchecked: { label: 'Not checked', tone: 'mute' }, ok: { label: 'OK', tone: 'ok' },
};
const ORDER: State[] = ['broken', 'no-files', 'look', 'unchecked', 'ok'];
/** What needs attention first; within that, the order the service gave (by name). */
export const inOrder = (mods: ModHealth[]): ModHealth[] => [...mods].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state));

export function healthText(m: ModHealth): string {
  const broken = m.problems.filter((p) => p.level === 'broken').length; const look = m.problems.length - broken;
  const left = m.files - m.checked;
  switch (m.state) {
    case 'broken': return `${s(broken, 'file is', 'files are')} not valid.${look ? ` ${n(look)} more to look at.` : ''}`;
    case 'look': return `${s(look, 'file')} Studio cannot read fully or edit.`;
    case 'no-files': return `No files in its folder. Many mods have none. If this one had settings, or should have, ask ${HELPER}: a copy from your server can be older than what you approved.`;
    case 'unchecked': return 'Only files of a kind Studio does not check.';
    case 'ok': return left ? `${s(m.checked, 'file')} can be read. ${n(left)} ${left === 1 ? 'is' : 'are'} of a kind Studio does not check.` : m.files === 1 ? 'Its 1 file can be read.' : `All ${n(m.files)} files can be read.`;
  }
}

export function holdsText(h: ModHealth['holds']): string {
  return [h.items ? s(h.items, 'item') : '', h.traderFiles ? s(h.traderFiles, 'trader file') : '', h.other ? s(h.other, 'other file') : ''].filter(Boolean).join(', ');
}
