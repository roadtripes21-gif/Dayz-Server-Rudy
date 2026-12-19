// The ONLY way golden files are rewritten (Stage 1, D-027). Run it on purpose, then read the diff in git before committing:
//   node scripts/golden-update.mjs --confirm
// It runs the golden tests with STUDIO_GOLDEN_UPDATE=1, which makes them write their own golden files under packages/*/test/golden/.
// Nothing is ever written into server-copy/ or reference/ (the helper refuses any other folder).
import { spawnSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

if (!process.argv.includes('--confirm')) {
  console.error('This rewrites the golden files under packages/*/test/golden/. Run it only on purpose:\n  node scripts/golden-update.mjs --confirm\nThen look at "git diff" for those files before committing.');
  process.exit(1);
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const r = spawnSync(process.execPath, [resolve(root, 'node_modules', 'vitest', 'vitest.mjs'), 'run', 'packages/core/test/golden.test.ts', 'packages/service/test/golden.test.ts'], { cwd: root, stdio: 'inherit', env: { ...process.env, STUDIO_GOLDEN_UPDATE: '1' } });
process.exit(r.status ?? 1);
