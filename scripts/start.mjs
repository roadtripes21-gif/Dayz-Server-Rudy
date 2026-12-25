// npm start: build the screens, then start the Studio service. Plain Node, so it runs the same in Windows PowerShell.
import { build } from 'vite';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const ui = join(root, 'packages', 'ui');

console.log('Building the screens...');
try {
  await build({ root: ui, logLevel: 'warn' });
} catch (e) {
  console.error(`\nThe screens could not be built: ${e instanceof Error ? e.message : String(e)}\nIf this is a fresh download, run "npm install" once first.\n`);
  process.exit(1);
}

console.log('Starting Studio...');
const child = spawn(process.execPath, ['--import', 'tsx', join(root, 'packages', 'service', 'src', 'launch.ts')], { cwd: root, stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 0));
// Ctrl+C, or closing the window, reaches the service directly; it finishes a save or restore that is going on, stops cleanly, and this script then ends
for (const s of ['SIGINT', 'SIGHUP', 'SIGBREAK']) process.on(s, () => {});
