// Starts Studio for the owner: the service on 127.0.0.1:4180 over the working copy, serving the built screens.
// `npm start` runs scripts/start.mjs, which builds the UI and then runs this file.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startService, type RunningService, type ServiceOptions } from './api/service';
import { BatchError } from './batch/errors';
import { assertRepo, git } from './batch/git';
import { ITEM_LIST_URL } from './prices/item-list';
import { folderState, readSettings } from './setup/data-folder';
import { startSetupService } from './setup/setup-service';

export const STUDIO_HOST = '127.0.0.1';
export const STUDIO_PORT = 4180;

export type LaunchOptions = ServiceOptions & { staticDir: string; port: number; host: string };

/**
 * The fixed settings: the working copy is server-copy/ in the data folder (block 4 D1; the project folder itself when no data folder is given), the screens come
 * from packages/ui/dist in the project folder. `npm run facts` writes the item facts file into the project folder.
 */
export function launchOptions(projectRoot: string, dataFolder: string = projectRoot): LaunchOptions {
  return { repoRoot: dataFolder, workDir: 'server-copy', port: STUDIO_PORT, host: STUDIO_HOST, staticDir: join(projectRoot, 'packages', 'ui', 'dist'),
    factsPath: join(projectRoot, 'studio', 'item-facts.sqlite'), itemListPath: join(dataFolder, 'studio', 'item-list.json'), itemListUrl: ITEM_LIST_URL };
}

/**
 * Block 4 D1: which folder Studio works in. The data folder when one is set up (STUDIO_DATA_FOLDER, or the one saved by the first-start page). With none saved, a
 * project folder whose own Git history holds server-copy/ (an older copy of the project, where Studio worked before) is still used as it was. Otherwise the
 * first-start page runs. Nothing here writes.
 */
export async function chooseFolder(projectRoot: string, env: Record<string, string | undefined> = process.env): Promise<{ mode: 'ready'; dataFolder: string } | { mode: 'setup' }> {
  const s = await folderState(projectRoot, env);
  if (s.state === 'ready') return { mode: 'ready', dataFolder: s.dataFolder };
  if (s.state === 'needs-folder' && !env.STUDIO_DATA_FOLDER && !readSettings(projectRoot)) {
    const tracked = await git(projectRoot, ['ls-files', '-z', '--', 'server-copy'], { allowFail: true });
    if (tracked.code === 0 && tracked.stdout.length) return { mode: 'ready', dataFolder: projectRoot };
  }
  return { mode: 'setup' };
}

/** Starts the service, turning the usual start-up problems into plain sentences. */
export async function startStudio(opts: LaunchOptions): Promise<RunningService> {
  if (!existsSync(join(opts.staticDir, 'index.html'))) {
    throw new Error('The screens have not been built yet. Run "npm start" (it builds them first) instead of starting the service on its own.');
  }
  try { await assertRepo(opts.repoRoot); }
  catch (e) {
    if (e instanceof BatchError && e.code === 'git-failed' && existsSync(opts.repoRoot)) throw new Error('Git gave no answer. Try again. Is Git for Windows installed?');
    throw new Error(`${opts.repoRoot} is not a Git working copy with at least one commit, so Studio cannot keep history there. Check that this is the right folder, or ask for help.`);
  }
  try { return await startService(opts); }
  catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EADDRINUSE') {
      throw new Error(`Port ${opts.port} is already in use. Studio may already be running (check your browser tabs), or close the other program that uses it, then run "npm start" again.`);
    }
    throw e;
  }
}

/**
 * Ctrl+C, or closing the window: a save or restore that is going on is finished first (service.ts, close), then Studio stops. One key press can arrive twice (npm hands it on too);
 * a second one later means: do not wait.
 * SIGHUP is the window being closed. Windows then gives Studio a few seconds and ends it itself, so it never shortens the wait; what is not finished by then is found at the next start
 * (batch/stopped.ts).
 */
export function stopOnSignals(running: () => { close(): Promise<void> } | undefined): void {
  let first = 0;
  const stop = (signal: string) => {
    if (first) { if (signal !== 'SIGHUP' && Date.now() - first > 1000) process.exit(1); return; }
    first = Date.now();
    const told = setTimeout(() => console.log('\nStudio is finishing a save or restore first, and then it stops. Please wait...\n'), 500);
    (running()?.close() ?? Promise.resolve()).finally(() => { clearTimeout(told); process.exit(0); });
  };
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'] as const) process.on(s, stop);
}

/** Goal 6: outside the data folder, so that the AI key never travels with it and a new data folder does not start the count of spending again. Not in launchOptions: tests call that. */
const aiFolder = () => join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'DayZ Server Studio');

async function main() {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  let running: { close(): Promise<void> } | undefined;
  stopOnSignals(() => running);
  const go = async (dataFolder: string) => {
    const svc = await startStudio({ ...launchOptions(root, dataFolder), aiFolder: aiFolder() });
    running = svc;
    console.log(`\nStudio is running at http://${STUDIO_HOST}:${svc.port}\nIt edits the working copy in ${join(dataFolder, 'server-copy')} only. Press Ctrl+C in this window to stop it.\n`);
  };
  const choice = await chooseFolder(root);
  if (choice.mode === 'ready') return go(choice.dataFolder);
  // block 4 D1: the first-start page; once the starting point is saved, the main service takes over on the same port
  const opts = launchOptions(root);
  if (!existsSync(join(opts.staticDir, 'index.html'))) throw new Error('The screens have not been built yet. Run "npm start" (it builds them first) instead of starting the service on its own.');
  const setup = await startSetupService({ projectRoot: root, staticDir: opts.staticDir, port: opts.port, host: opts.host, aiFolder: aiFolder(), onReady: (dataFolder) => {
    void setup.close().then(() => go(dataFolder)).catch((e) => { console.error(`\nStudio could not start: ${e instanceof Error ? e.message : String(e)}\n`); process.exit(1); });
  } }).catch((e) => {
    if ((e as NodeJS.ErrnoException).code === 'EADDRINUSE') throw new Error(`Port ${opts.port} is already in use. Studio may already be running (check your browser tabs), or close the other program that uses it, then run "npm start" again.`);
    throw e;
  });
  running = setup;
  console.log(`\nStudio is running at http://${STUDIO_HOST}:${setup.port}\nFirst start: open it in your browser to set up the Studio data folder. Press Ctrl+C in this window to stop it.\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => { console.error(`\nStudio could not start: ${e instanceof Error ? e.message : String(e)}\n`); process.exit(1); });
}
