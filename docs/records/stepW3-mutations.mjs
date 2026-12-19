// Step W3 mutation check. Run from the project folder: node docs/records/stepW3-mutations.mjs
// Each mutation breaks one rule, runs the W3 tests and their neighbours, and expects at least one failure. Each file is restored after its run.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const FILES = ['.gitignore', 'packages/service/src/batch/git.ts', 'packages/service/test/helpers.ts', 'packages/service/test/gitcfg.ts', 'packages/service/test/global-setup.ts'];
const dirty = execFileSync('git', ['status', '--porcelain', '--', ...FILES], { encoding: 'utf8' }).trim();
if (dirty) { console.error('These files have uncommitted changes; commit them first.\n' + dirty); process.exit(2); }
const TESTS = ['packages/service/test/w3-hardening.test.ts', 'packages/service/test/w2-hardening.test.ts', 'packages/service/test/batch.test.ts', 'packages/service/test/api.test.ts', 'packages/service/test/history-api.test.ts'];
const G = '.gitignore', GIT = 'packages/service/src/batch/git.ts', H = 'packages/service/test/helpers.ts', C = 'packages/service/test/gitcfg.ts', S = 'packages/service/test/global-setup.ts';
const M = [
  ['M1 remove the desktop.ini line from .gitignore', G, 'desktop.ini\n', ''],
  ['M2 remove the *.bak line', G, '*.bak\n', ''],
  ['M3 remove the *.swp line', G, '*.swp\n', ''],
  ['M4 remove the *.tmp line', G, '*.tmp\n', ''],
  ['M5 remove the *~ line', G, '*~\n', ''],
  ['M6 remove the *.orig line', G, '*.orig\n', ''],
  ['M7 revert the message advice ("Commit or discard them first")', GIT, "If Studio did not make ${files.length === 1 ? 'it' : 'them'}", 'Commit or discard them first. If Studio did not make ${files.length === 1 ? \'it\' : \'them\'}'],
  ['M8 name only the first file (no "and N more")', GIT, 'files.slice(0, 5).join', 'files.slice(0, 1).join'],
  ['M9 revert the XDG_CONFIG_HOME isolation in the helper', H, 'HOME: p.home, XDG_CONFIG_HOME: p.home, USERPROFILE: p.home', 'HOME: p.home, USERPROFILE: p.home'],
  ['M10 revert the HOME isolation in the helper', H, 'HOME: p.home, XDG_CONFIG_HOME: p.home, USERPROFILE: p.home', 'XDG_CONFIG_HOME: p.home, USERPROFILE: p.home'],
  ['M11 the helper no longer fails when the global setup is missing', H, "if (!v || !v.config || !v.home || !existsSync(v.config) || !existsSync(v.home)) {", 'if (false) {'],
  ['M12 leftover clean-up removes nothing', C, 'rmSync(dir, { recursive: true, force: true }); removed++;', 'removed++;'],
  ['M13 leftover clean-up also removes the folder of a run that is still alive', C, 'if (Number.isInteger(pid) && pid > 0 && isAlive(pid)) continue;', ''],
  ['M14 the global setup no longer cleans leftovers', S, 'removeLeftoverGitConfigs(tmpdir());', ''],
  ['M15 the global setup no longer removes its own folder at the end', S, "return () => { rmSync(g.dir, { recursive: true, force: true }); };", 'return () => {};'],
  ['M16 the app Git calls no longer switch off the ignore file (hostile XDG ignore)', GIT, "'-c', 'core.excludesFile=', ", ''],
];
let missed = 0;
for (const [name, file, from, to] of M) {
  const orig = readFileSync(file, 'utf8'); const crlf = orig.includes('\r\n'); const text = orig.replace(/\r\n/g, '\n');
  if (!text.includes(from)) { console.log(`?? ${name}: text to break not found in ${file}`); missed++; continue; }
  writeFileSync(file, text.replace(from, to).replace(/\n/g, crlf ? '\r\n' : '\n'));
  let out = 'PASSED';
  try { execFileSync('npx', ['vitest', 'run', ...TESTS], { encoding: 'utf8', shell: true, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { out = String(e.stdout ?? '') + String(e.stderr ?? ''); }
  finally { writeFileSync(file, orig); }
  if (out === 'PASSED') { console.log(`NOT CAUGHT  ${name}`); missed++; } else console.log(`caught (${/Tests\s+(\d+) failed/.exec(out)?.[1] ?? 'some'} failed)  ${name}`);
}
console.log(missed ? `\n${missed} mutation(s) not caught` : `\nAll ${M.length} mutations caught`);
process.exit(missed ? 1 : 0);
