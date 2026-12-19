// One screen at a time can hold unsent work. It registers here so the sidebar and the hash router can ask before leaving (step 7c, M-01).
/** How the owner tried to leave: a link click (nothing moved), or the browser's Back or Forward button (already undone, see App). */
export type LeaveHow = 'push' | 'back' | 'forward';
export interface LeaveGuard {
  /** True while the screen has unsent work: unsent edits, or a send that is still running. */
  dirty: () => boolean;
  /** Ask the owner whether to leave for `target` (a hash such as "#/history"). */
  ask: (target: string, how: LeaveHow) => void;
}
let guard: LeaveGuard | null = null;
export const setLeaveGuard = (g: LeaveGuard | null) => { guard = g; };
export const getLeaveGuard = () => guard;
