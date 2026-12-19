// Starts Studio for the owner: the service on 127.0.0.1:4180 over the working copy, serving the built screens.
// `npm start` runs scripts/start.mjs, which builds the UI and then runs this file.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startService, type RunningService, type ServiceOptions } from './api/service';
import { assertRepo } from './batch/git';

export const STUDIO_HOST = '127.0.0.1';
export const STUDIO_PORT = 4180;

export type LaunchOptions = ServiceOptions & { staticDir: string; port: number; host: string };

/** The fixed settings for a project folder: the working copy is server-copy/, the screens come from packages/ui/dist. */
export function launchOptions(repoRoot: string): LaunchOptions {
  return { repoRoot, workDir: 'server-copy', port: STUDIO_PORT, host: STUDIO_HOST, staticDir: join(repoRoot, 'packages', 'ui', 'dist') };
}

/** Starts the service, turning the usual start-up problems into plain sentences. */
export async function startStudio(opts: LaunchOptions): Promise<RunningService> {
  if (!existsSync(join(opts.staticDir, 'index.html'))) {
    throw new Error('The screens have not been built yet. Run "npm start" (it builds them first) instead of starting the service on its own.');
  }
  try { await assertRepo(opts.repoRoot); }
  catch { throw new Error(`${opts.repoRoot} is not a Git working copy with at least one commit, so Studio cannot keep history there. Open PowerShell in the project folder and check "git status".`); }
  try { return await startService(opts); }
  catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EADDRINUSE') {
      throw new Error(`Port ${opts.port} is already in use. Studio may already be running (check your browser tabs), or close the other program that uses it, then run "npm start" again.`);
    }
    throw e;
  }
}

async function main() {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const svc = await startStudio(launchOptions(root));
  console.log(`\nStudio is running at http://${STUDIO_HOST}:${svc.port}\nIt edits the working copy in server-copy/ only. Press Ctrl+C in this window to stop it.\n`);
  const stop = () => { svc.close().finally(() => process.exit(0)); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => { console.error(`\nStudio could not start: ${e instanceof Error ? e.message : String(e)}\n`); process.exit(1); });
}
