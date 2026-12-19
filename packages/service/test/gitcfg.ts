// F-083 / F-084: the empty Git config and the empty home folder the tests use to keep the owner's own Git settings out.
// One folder per run, made by the vitest global setup and removed by its teardown. A run that is interrupted (Ctrl-C) cannot remove it,
// so the next run's setup removes such leftovers first: a folder counts as left over when the process that made it (owner.pid) is gone.
import { mkdtempSync, writeFileSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export const GITCFG_PREFIX = 'studio-gitcfg-';
export interface GitConfigDir { dir: string; config: string; home: string }

export const isProcessAlive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };

/** Removes studio-gitcfg-* folders under `base` whose owning process is gone (or that name none). Returns how many were removed. Never throws. */
export function removeLeftoverGitConfigs(base: string, isAlive: (pid: number) => boolean = isProcessAlive): number {
  let names: string[]; try { names = readdirSync(base); } catch { return 0; }
  let removed = 0;
  for (const n of names) {
    if (!n.startsWith(GITCFG_PREFIX)) continue;
    const dir = join(base, n); let pid = NaN;
    try { pid = Number.parseInt(readFileSync(join(dir, 'owner.pid'), 'utf8'), 10); } catch { /* none: a leftover */ }
    if (Number.isInteger(pid) && pid > 0 && isAlive(pid)) continue;
    try { rmSync(dir, { recursive: true, force: true }); removed++; } catch { /* in use or not ours to remove: leave it */ }
  }
  return removed;
}

export function makeGitConfigDir(base: string): GitConfigDir {
  const dir = mkdtempSync(join(base, GITCFG_PREFIX));
  writeFileSync(join(dir, 'owner.pid'), String(process.pid));
  const config = join(dir, 'empty.gitconfig'); writeFileSync(config, '');
  const home = join(dir, 'home'); mkdirSync(home);
  return { dir, config, home };
}
