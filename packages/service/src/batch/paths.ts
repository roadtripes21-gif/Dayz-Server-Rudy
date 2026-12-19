import { BatchError } from './errors';

/** Repo-relative, forward-slash path that lies inside one of the managed roots. Throws bad-path otherwise. */
export function checkManagedPath(p: string, managedRoots: string[]): string {
  if (!p || p.includes('\\') || p.includes('\0') || p.startsWith('/') || /^[A-Za-z]:/.test(p)) throw new BatchError('bad-path', `Not a safe relative path: ${p}`);
  const parts = p.split('/');
  if (parts.some((s) => s === '' || s === '.' || s === '..')) throw new BatchError('bad-path', `Not a safe relative path: ${p}`);
  if (!managedRoots.some((r) => p.startsWith(r.replace(/\/+$/, '') + '/'))) throw new BatchError('bad-path', `${p} is outside the managed folders.`);
  return p;
}
export function checkRoots(roots: string[]): string[] {
  if (!roots.length) throw new BatchError('bad-path', 'No managed folders given.');
  for (const r of roots) if (!r || r.startsWith('/') || r.includes('..') || r.includes('\\') || r.startsWith('studio')) throw new BatchError('bad-path', `Bad managed folder: ${r}`);
  return roots.map((r) => r.replace(/\/+$/, ''));
}
