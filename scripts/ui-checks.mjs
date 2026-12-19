// Claude Code quality hooks H1 and H2 (tooling Task 6, owner 15 Dec 2026). A SAFETY NET, NOT A LOCK.
//   (Both do nothing when node_modules is missing: a fresh session before `npm ci`. Added after the first fresh-session gate, 15 Dec 2026.)
//   node scripts/ui-checks.mjs tsc    PostToolUse after Write|Edit|MultiEdit: if the edited file is TypeScript under packages/*/src, run
//                                      `tsc --noEmit -p .` and, on type errors, exit 2. Errors in the edited file are shown in full (first 20); errors in
//                                      other files are only counted (a multi-file change leaves callers broken until the last edit; step P2, A6.2).
//   node scripts/ui-checks.mjs tests  Stop: if TypeScript under packages/ui/src changed (git diff against HEAD plus new files), run
//                                      the type check, then the related tests once (`vitest related --run ...`); on failure exit 2 with the failing test lines.
//                                      Does nothing when stop_hook_active is true (no loop) or when only docs, scripts, tests or CSS changed.
//                                      Skips the whole run when the work tree is byte-for-byte what it was at the last passing run (T12); the record is
//                                      kept inside .git (a file in the work tree would change the hash) and is written only after a pass.
// FAILS OPEN: bad input, git or tools missing, a timeout, or any bug here exits 0. It blocks only on a real tsc or test failure.
// Env for tests: UI_CHECKS_DRY=1 prints the command instead of running it; UI_CHECKS_CHANGED="a\nb" replaces the git file list.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const slash = (p) => String(p).replace(/\\/g, '/');
const isSrcTs = (p) => /(^|\/)packages\/[^/]+\/src\/.+\.tsx?$/.test(slash(p));
const isUiTs = (p) => /(^|\/)packages\/ui\/src\/.+\.tsx?$/.test(slash(p));
const SAFE = /^[\w./@-]+$/;
const TIMEOUT = 110000; // settings.json allows 120 s

function sh(cmd, cwd) {
  return spawnSync(cmd, { shell: true, cwd, encoding: 'utf8', timeout: TIMEOUT, maxBuffer: 20 * 1024 * 1024 });
}
// Dependencies not installed (a fresh session before `npm ci`): not a code problem, so never block on it.
const installed = (cwd) => existsSync(join(cwd, 'node_modules', 'typescript')) && existsSync(join(cwd, 'node_modules', 'vitest'));
const first = (text, re, n = 20) => text.split(/\r?\n/).filter((l) => re.test(l)).slice(0, n).join('\n');

function changedFiles(cwd) {
  if (process.env.UI_CHECKS_CHANGED !== undefined) return process.env.UI_CHECKS_CHANGED.split('\n').map((s) => s.trim()).filter(Boolean);
  const a = spawnSync('git', ['diff', '--name-only', 'HEAD'], { cwd, encoding: 'utf8' });
  const b = spawnSync('git', ['ls-files', '--others', '--exclude-standard'], { cwd, encoding: 'utf8' });
  return `${a.stdout ?? ''}\n${b.stdout ?? ''}`.split('\n').map((s) => s.trim()).filter(Boolean);
}

// T12: a fingerprint of everything that differs from HEAD: the diff, the content of untracked files, and HEAD itself.
function fingerprint(cwd) {
  const g = (...a) => spawnSync('git', a, { cwd, encoding: 'buffer', maxBuffer: 50 * 1024 * 1024 });
  const head = g('rev-parse', 'HEAD'); const diff = g('diff', 'HEAD'); const others = g('ls-files', '--others', '--exclude-standard', '-z');
  if (head.status !== 0 || diff.status !== 0 || others.status !== 0) return null;
  const h = createHash('sha256'); h.update(head.stdout); h.update(diff.stdout);
  for (const f of others.stdout.toString('utf8').split('\0').filter(Boolean).sort()) { h.update(`\0${f}\0`); try { h.update(readFileSync(join(cwd, f))); } catch { /* vanished: still a change */ } }
  return h.digest('hex');
}
function recordPath(cwd) {
  const r = spawnSync('git', ['rev-parse', '--git-path', 'ui-checks-last-pass'], { cwd, encoding: 'utf8' });
  return r.status === 0 && r.stdout.trim() ? resolve(cwd, r.stdout.trim()) : null;
}
const sameFile = (errPath, file) => { const a = slash(errPath).replace(/^\.\//, ''); const b = slash(file); return b === a || b.endsWith('/' + a); };

function main(mode, input) {
  const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const dry = !!process.env.UI_CHECKS_DRY;
  if (mode === 'tsc') {
    const file = input?.tool_input?.file_path;
    if (typeof file !== 'string' || !isSrcTs(file)) return 0;
    const cmd = 'npx tsc --noEmit -p .';
    if (dry) { console.log(cmd); return 0; }
    if (!installed(cwd)) return 0;
    const r = sh(cmd, cwd);
    if (r.status === 0 || r.status === null || r.error) return 0;
    const all = `${r.stdout}\n${r.stderr}`.split(/\r?\n/).filter((l) => /error TS\d+/.test(l));
    if (all.some((l) => /error TS2688/.test(l))) return 0; // missing type definitions: an install problem, not an edit problem
    if (!all.length) return 0; // tsc failed but not with type errors: do not block
    const mine = all.filter((l) => { const m = /^(.*?)\(\d+,\d+\): error TS\d+/.exec(l); return m && sameFile(m[1], file); });
    const others = all.length - mine.length;
    if (!mine.length) { process.stderr.write(`Type check: ${others} type error${others === 1 ? '' : 's'} in other files (none in ${file}); finish the change first, then run npx tsc --noEmit -p . to see them.\n`); return 2; }
    const more = others ? `\nand ${others} more type error${others === 1 ? '' : 's'} in other files; finish the change first, then run npx tsc --noEmit -p . to see them.` : '';
    process.stderr.write(`Type check failed after editing ${file} (npx tsc --noEmit -p .). Fix these before going on:\n${mine.slice(0, 20).join('\n')}${more}\n`);
    return 2;
  }
  if (mode === 'tests') {
    if (input?.stop_hook_active === true) return 0;
    const files = [...new Set(changedFiles(cwd).map(slash).filter(isUiTs).filter((f) => SAFE.test(f)))];
    if (!files.length) return 0;
    const cmd = `npx vitest related --run ${files.join(' ')}`;
    if (dry) { console.log('npx tsc --noEmit -p .'); console.log(cmd); return 0; }
    if (!installed(cwd)) return 0;
    const fp = fingerprint(cwd); const rec = recordPath(cwd);
    if (fp && rec && existsSync(rec) && readFileSync(rec, 'utf8').trim() === fp) { console.log('ui-checks: unchanged since the last passing run; skipped.'); return 0; }
    const pass = () => { if (fp && rec) { try { writeFileSync(rec, fp + '\n'); } catch { /* cannot record: the next run just runs again */ } } return 0; };
    // Type check first: catches a type error however the file was changed (a Bash append skips H1) and vitest does not type-check.
    const t = sh('npx tsc --noEmit -p .', cwd);
    if (t.status !== 0 && t.status !== null && !t.error) {
      const errs = first(`${t.stdout}\n${t.stderr}`, /error TS\d+/);
      if (errs && !/error TS2688/.test(errs)) { process.stderr.write(`Type check failed on the UI source you changed (npx tsc --noEmit -p .). Fix these before stopping:\n${errs}\n`); return 2; }
    }
    const r = sh(cmd, cwd);
    if (r.status === 0) return pass(); // only a real pass is recorded; a timeout or a tool error is not
    if (r.status === null || r.error) return 0;
    const fails = first(`${r.stdout}\n${r.stderr}`, /\bFAIL\b|^\s*(×|✗)|AssertionError|Error:/);
    if (!fails) return 0;
    process.stderr.write(`Tests related to the UI source you changed are failing (${cmd}). Rerun the failing file once before calling it real (known flakes: see project-conventions). Failing:\n${fails}\n`);
    return 2;
  }
  return 0;
}

try {
  let input = null;
  try { input = JSON.parse(readFileSync(0, 'utf8')); } catch { /* no usable input */ }
  if (input === null || typeof input !== 'object' || Array.isArray(input)) process.exit(0);
  process.exit(main(process.argv[2], input));
} catch { process.exit(0); }
