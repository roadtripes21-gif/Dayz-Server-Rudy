// Public repo guard: other people's server and mod files live in the private fixtures repo (docs/records/public-repo-ci.md).
// (CI first run on the public repo, 19 Dec 2026.)
// Fails if Git tracks any path that has a folder named server-copy or reference at ANY depth (e.g. golden-test input copies), or any mod/game binary.
// Plain Node (runs on Windows too).
import { execFileSync } from 'node:child_process';
const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\0').filter(Boolean);
const bad = files.filter((f) => /(^|\/)(server-copy|reference)\//.test(f) || /\.(pbo|ebo|bikey|bisign)$/i.test(f));
if (bad.length) {
  console.error(`FAIL: ${bad.length} tracked file(s) that must stay out of the public repo (third-party server/mod files). First: ${bad[0]}`);
  process.exit(1);
}
console.log('OK: no server-copy/, reference/ or mod binaries tracked at any depth.');
