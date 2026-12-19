// Claude Code PreToolUse hook H4 (tooling Task 5, owner 15 Dec 2026; hardened in step P2, 16 Dec 2026). A SAFETY NET, NOT A LOCK.
// Reads the tool call as JSON on stdin. For a Bash or PowerShell command it blocks (exit 2, plain message on stderr) when it
//   - runs `git push` to main or master (named ref, HEAD:main, refs/heads/main, :main, --delete main, or HEAD / @ while main is checked out), or
//   - forces the push (-f, --force, --force-with-lease, --force-if-includes, +ref) or uses --mirror, or
//   - changes main through the GitHub API or gh: merging a pull request, writing the main ref, a merge into main, or a contents commit with no
//     branch (which lands on the default branch).
// Commands are split with the guard's own splitter (scripts/guard.mjs: quotes, heredocs, ; & | newline, parentheses, backticks, PowerShell rules), then
// wrapper words in front of git are skipped (VAR=x, env, sudo, command, time, nohup, nice, xargs, wsl ...), and the text inside `bash -c`, `sh -c`,
// `eval`, `powershell -Command`, `-EncodedCommand`, `cmd /c`, `iex` and `Start-Process git -ArgumentList` is read the same way.
// FAILS OPEN: bad input or a bug in this script lets the action through (exit 0).
// A push that names no branch (`git push`, `git push origin`) is blocked only while main or master is checked out; --all is blocked.
// `git -C <dir>` and `cd <dir>` change which repository is asked for the checked-out branch.
// Known gaps (accepted): a script or alias that builds the command at run time; glob refspecs (`refs/heads/*:refs/heads/*`); `--repo=`; a push by curl or
// another HTTP client; GitHub API calls other than those listed; main changed on GitHub's side. Only GitHub branch protection is a real lock.
// Switch it off by removing its entry from .claude/settings.json.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { posix, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scan, stripHeredocs } from './guard.mjs';

const PROTECTED = /^(refs\/heads\/)?(main|master)$/;
const base = (w) => String(w).replace(/^.*[\\/]/, '').replace(/\.(exe|cmd|bat|ps1)$/i, '').toLowerCase();

/** Split a command line into commands, each a list of words (quotes honoured; the word after a redirect is not a word). */
export function commands(cmd, ps = false) {
  const out = [];
  for (const seg of scan(ps ? cmd : stripHeredocs(cmd), ps, true)) {
    const words = [];
    seg.forEach((t, k) => { if (t.w !== undefined && seg[k - 1]?.op !== '>') words.push(t.w); });
    if (words.length) out.push(words);
  }
  return out;
}

// Words that may stand in front of the real command, and the options of those that take a value.
const SKIP = new Set(['then', 'do', 'else', 'elif', 'if', 'while', 'until', '!', '.', '', 'call', 'exec', 'builtin', 'command']);
const VALOPT = {
  sudo: new Set(['-u', '-g', '-h', '-p', '-C', '-U', '-r', '-t']), env: new Set(['-u', '-C', '-S']), nice: new Set(['-n']), xargs: new Set(['-I', '-n', '-P', '-d', '-L', '-s', '-E', '-a']),
  wsl: new Set(['-d', '-u', '--distribution', '--user', '--cd']), time: new Set(['-f', '-o']), stdbuf: new Set(['-i', '-o', '-e']), timeout: new Set(['-s', '-k']),
};
const WRAP = new Set(['sudo', 'env', 'nice', 'time', 'nohup', 'xargs', 'wsl', 'stdbuf', 'timeout', 'setsid', 'doas']);
const CD = new Set(['cd', 'chdir', 'pushd', 'set-location', 'sl', 'push-location']);
const BASH_LIKE = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh', 'fish']);
const PS_LIKE = new Set(['powershell', 'pwsh']);

// The index of the command word: skips VAR=x, wrapper words and their options.
function commandStart(words) {
  let i = 0;
  for (;;) {
    const w = words[i]; if (w === undefined) return i;
    const b = base(w);
    if (/^[A-Za-z_]\w*=/.test(w) || SKIP.has(b)) { i++; continue; }
    if (WRAP.has(b)) {
      i++;
      while (i < words.length) {
        const a = words[i];
        if (a.startsWith('-')) { i += VALOPT[b]?.has(a) ? 2 : 1; continue; }
        if ((b === 'env' && /^[A-Za-z_]\w*=/.test(a)) || (b === 'timeout' && /^\d/.test(a)) || (b === 'nice' && /^\d+$/.test(a))) { i++; continue; }
        break;
      }
      continue;
    }
    return i;
  }
}

/** A directory word from cd or git -C, made into the path the platform's own tools use (F-194). On Windows a Git Bash style /c/Users/x (or /mnt/c/Users/x) is C:\Users\x; anything else is resolved against dir the usual way.
 *  The platform is a parameter so the tests can prove the Windows behaviour on Linux. */
export function resolveDir(dir, to, platform = process.platform) {
  if (platform !== 'win32') return posix.resolve(dir, to); // the injected platform decides the path rules, not the machine the tests run on
  const m = /^(?:\/mnt)?\/([a-zA-Z])(?:[\\/](.*))?$/.exec(to);
  if (m) return win32.resolve(`${m[1].toUpperCase()}:\\`, m[2] ?? '');
  return win32.resolve(dir, to);
}

const ARG_OPTS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path']);
// The checked-out branch of the repository in dir, or null when it cannot be read (not a repository, git missing): then fail open.
function currentBranch(dir) {
  const r = spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: dir, encoding: 'utf8', timeout: 5000 });
  return r.status === 0 ? r.stdout.trim() : null;
}

function pushReason(words, dir, o) {
  let i = 1;
  while (i < words.length && words[i].startsWith('-')) { if (words[i] === '-C' && words[i + 1] !== undefined) dir = resolveDir(dir, words[i + 1], o.platform); i += ARG_OPTS.has(words[i]) ? 2 : 1; }
  if (words[i] !== 'push') return null;
  const positional = [];
  let deleting = false, tags = false, all = false;
  for (const a of words.slice(i + 1)) {
    if (a === '--force' || a === '--mirror' || a === '--force-if-includes' || a.startsWith('--force-with-lease')) return 'a force push';
    if (a === '--delete' || a === '-d') { deleting = true; continue; }
    if (a === '--tags') tags = true;
    if (a === '--all') all = true;
    if (/^-[A-Za-z]+$/.test(a) && a.includes('f')) return 'a force push';
    if (a.startsWith('-')) continue;
    positional.push(a);
  }
  const refs = positional.slice(1); // first positional is the remote
  for (const r of refs) {
    if (r.startsWith('+')) return 'a force push';
    const dst = r.includes(':') ? r.slice(r.lastIndexOf(':') + 1) : r;
    if (PROTECTED.test(dst)) return deleting ? 'deleting main' : 'a push to main';
    if (dst === 'HEAD' || dst === '@') { const b = o.branchOf(dir); if (b && PROTECTED.test(b)) return `a push of the checked-out branch, ${b}`; }
  }
  // No branch named: git pushes the checked-out branch (or every branch with --all). Block that only when it is main or master.
  if (!refs.length && !(tags && !all)) {
    if (all) return 'a push of every branch, which includes main';
    const b = o.branchOf(dir);
    if (b && PROTECTED.test(b)) return `a push of the checked-out branch, ${b}`;
  }
  return null;
}

const FIELD = new Set(['-f', '-F', '--field', '--raw-field']);
const GH_VALUE = new Set(['-H', '--header', '-q', '--jq', '-t', '--template', '--cache', '--hostname', '-p', '--preview', '--input']);
function ghReason(words) {
  const args = words.slice(1);
  const names = args.filter((a) => !a.startsWith('-'));
  if (names[0] === 'pr' && names[1] === 'merge') return 'merging a pull request with gh';
  if (names[0] !== 'api') return null;
  let method = null, path = null, body = false; const fields = {};
  for (let k = names.indexOf('api') >= 0 ? args.indexOf('api') + 1 : 0; k < args.length; k++) {
    const a = args[k];
    if (a === '-X' || a === '--method') { method = args[++k] ?? null; continue; }
    if (a.startsWith('--method=')) { method = a.slice(9); continue; }
    if (/^-X./.test(a)) { method = a.slice(2); continue; }
    if (FIELD.has(a)) { body = true; const f = args[++k] ?? ''; const e = f.indexOf('='); if (e > 0) fields[f.slice(0, e)] = f.slice(e + 1); continue; }
    const fe = /^--(?:raw-)?field=([^=]+)=(.*)$/s.exec(a); if (fe) { body = true; fields[fe[1]] = fe[2]; continue; }
    if (a === '--input' || a.startsWith('--input=')) { body = true; if (a === '--input') k++; continue; }
    if (GH_VALUE.has(a)) { k++; continue; }
    if (a.startsWith('-')) continue;
    if (path === null) path = a;
  }
  const m = String(method ?? (body ? 'POST' : 'GET')).toUpperCase();
  if (m === 'GET' || m === 'HEAD' || path === null) return null;
  const p = path.replace(/^\/+/, '').split('?')[0].replace(/\/+$/, '');
  const main = (v) => typeof v === 'string' && /^(refs\/heads\/)?(main|master)$/.test(v.trim());
  if (/\/git\/refs\/(heads\/)?(main|master)$/.test(p)) return 'a change to the main branch ref through the GitHub API';
  if (/\/pulls\/\d+\/(merge|ccr\/auto_merge)$/.test(p)) return 'merging a pull request through the GitHub API';
  if (/\/branches\/(main|master)\/(rename|protection)/.test(p)) return 'a change to the main branch settings through the GitHub API';
  if (/\/merges$/.test(p) && main(fields.base)) return 'a merge into main through the GitHub API';
  if (/\/contents\//.test(p) && (fields.branch === undefined || main(fields.branch))) return 'a commit on main through the GitHub contents API (no branch named, so the default branch)';
  return null;
}

function startProcessCommand(args) {
  const drop = /^-(filepath|argumentlist|args|wait|nonewwindow|passthru|windowstyle|verb|workingdirectory|usenewenvironment)$/i;
  return args.filter((a) => !drop.test(a)).join(' ');
}

export function check(cmd, ps = false, dir = process.env.CLAUDE_PROJECT_DIR || process.cwd(), depth = 0, opts = {}) {
  const o = { platform: opts.platform ?? process.platform, branchOf: opts.branchOf ?? currentBranch };
  for (const all of commands(cmd, ps)) {
    const i = commandStart(all);
    const words = all.slice(i); if (!words.length) continue;
    const verb = base(words[0]), args = words.slice(1);
    if (CD.has(verb)) { const to = args.find((a) => !a.startsWith('-') && !/^\/d$/i.test(a)); if (to !== undefined) dir = resolveDir(dir, to, o.platform); continue; }
    if (verb === 'git') { const why = pushReason(words, dir, o); if (why) return why; continue; }
    if (verb === 'gh') { const why = ghReason(words); if (why) return why; continue; }
    if (depth >= 4) continue;
    let inner = null, innerPs = ps;
    if (BASH_LIKE.has(verb)) { const c = args.findIndex((a) => /^-[a-zA-Z]*c[a-zA-Z]*$/.test(a)); if (c >= 0 && args[c + 1] !== undefined) { inner = args.slice(c + 1).join(' '); innerPs = false; } }
    else if (PS_LIKE.has(verb)) {
      const c = args.findIndex((a) => /^-(c|command)$/i.test(a)); const e = args.findIndex((a) => /^-(e|ec|enc|encodedcommand)$/i.test(a));
      innerPs = true;
      if (c >= 0 && args[c + 1] !== undefined) inner = args.slice(c + 1).join(' ');
      else if (e >= 0 && args[e + 1] !== undefined) inner = Buffer.from(args[e + 1], 'base64').toString('utf16le');
    } else if (verb === 'cmd') { const c = args.findIndex((a) => /^\/[ck]$/i.test(a)); if (c >= 0) { inner = args.slice(c + 1).join(' '); innerPs = false; } }
    else if (verb === 'eval') inner = args.join(' ');
    else if (verb === 'iex' || verb === 'invoke-expression') { inner = args.join(' '); innerPs = true; }
    else if (verb === 'start-process') { inner = startProcessCommand(args); innerPs = true; }
    if (inner) { const why = check(inner, innerPs, dir, depth + 1, opts); if (why) return why; }
  }
  return null;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const input = JSON.parse(readFileSync(0, 'utf8'));
    const tool = input?.tool_name;
    const cmd = tool === 'Bash' || tool === 'PowerShell' ? input?.tool_input?.command : null;
    const why = typeof cmd === 'string' ? check(cmd, tool === 'PowerShell') : null;
    if (why) {
      process.stderr.write(`Blocked by the project's git rules: ${why}. Pushes to main, force pushes and changes to main through GitHub are for the owner only. Push your own branch (git push -u origin <branch>) and let the owner merge the pull request.\n`);
      process.exit(2);
    }
  } catch { /* fail open */ }
  process.exit(0);
}
