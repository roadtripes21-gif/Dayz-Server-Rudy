// F-079: directory links for the link tests. On Windows a 'junction' needs no special rights (a 'dir' symlink needs Developer Mode or admin);
// elsewhere an ordinary 'dir' symlink is used. Only a "not allowed / not supported" error means "this machine cannot link": any other error is thrown.
import { symlinkSync } from 'node:fs';

const CANNOT_LINK = new Set(['EPERM', 'EACCES', 'ENOSYS', 'ENOTSUP', 'EOPNOTSUPP']);
/** Makes a directory link at `path` pointing to `target` (absolute). Returns false only when this machine is not allowed to make links. */
export function makeDirLink(target: string, path: string): boolean {
  try { symlinkSync(target, path, process.platform === 'win32' ? 'junction' : 'dir'); return true; }
  catch (e) { if (CANNOT_LINK.has((e as NodeJS.ErrnoException).code ?? '')) return false; throw e; }
}
/** A 'dir' symbolic link wherever this machine may make one (Linux, GitHub), so those tests check what they checked before. Only when Windows says this account may not (Ed's PC, 28 Dec 2026),
 *  a junction, which needs no special rights and which Studio sees as a link too. Never gives up quietly: when neither can be made, the test fails. */
export function symlinkOrJunction(target: string, path: string): void {
  try { symlinkSync(target, path, 'dir'); }
  catch (e) {
    if (process.platform !== 'win32' || !CANNOT_LINK.has((e as NodeJS.ErrnoException).code ?? '')) throw e;
    symlinkSync(target, path, 'junction');
  }
}
