// F-079: directory links for the link tests. On Windows a 'junction' needs no special rights (a 'dir' symlink needs Developer Mode or admin);
// elsewhere an ordinary 'dir' symlink is used. Only a "not allowed / not supported" error means "this machine cannot link": any other error is thrown.
import { symlinkSync } from 'node:fs';

const CANNOT_LINK = new Set(['EPERM', 'EACCES', 'ENOSYS', 'ENOTSUP', 'EOPNOTSUPP']);
/** Makes a directory link at `path` pointing to `target` (absolute). Returns false only when this machine is not allowed to make links. */
export function makeDirLink(target: string, path: string): boolean {
  try { symlinkSync(target, path, process.platform === 'win32' ? 'junction' : 'dir'); return true; }
  catch (e) { if (CANNOT_LINK.has((e as NodeJS.ErrnoException).code ?? '')) return false; throw e; }
}
