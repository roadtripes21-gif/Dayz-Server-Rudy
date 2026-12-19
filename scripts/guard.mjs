// Claude Code PreToolUse guard (tooling Stage 3, D-027). A SAFETY NET, NOT A LOCK.
// Reads the tool call as JSON on stdin and blocks (exit code 2, plain message on stderr) in only two cases:
//   1. A write-type action aimed at the live server or mod files: a path containing a fragment listed in .claude/protected-paths.txt,
//      or a path ending in .pbo outside a temporary folder (owner, 12 Dec 2026). Reading is always allowed.
//   2. Deleting, moving, overwriting or truncating studio/item-facts.sqlite (or its -journal/-wal/-shm files), or `git clean` with -x or -X.
//      `npm run facts` is the only thing that should change that file, and it never names the file on a command line, so it passes.
// Everything else passes: commits, pushes, docs-only review pull requests, tests, reads.
// FAILS OPEN: if the guard itself breaks (bad input, a bug, a missing file) it prints a warning on stderr and lets the action through (exit 0).
// Known gaps: a text check on the command can be got round (a script that builds the path at run time, a program that writes a file by itself,
// an interpreter one-liner it does not recognise). Switch it off by deleting .claude/settings.json.
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const DEFAULT_FRAGMENTS = ['steamapps\\common\\DayZServer', 'steamapps\\workshop'];
const SQLITE = /(^|[\\/])studio[\\/]item-facts\.sqlite(-journal|-wal|-shm)?$/i;
const SQLITE_ANY = /item-facts(\.sqlite|\.?[*?])/i;

const norm = (s) => String(s).replace(/\\/g, '/').replace(/\/{2,}/g, '/').toLowerCase();
export function parseFragments(text) {
  return String(text).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map(norm);
}

// Temporary folders, where a .pbo may be written (owner, 12 Dec 2026: reviewers fetch real mod files into a scratch folder). Only the
// .pbo rule is relaxed: a protected fragment still blocks there. The system temp folder (also in Git Bash form), /tmp and the temp variables.
const slashed = (p) => norm(p.trim()).replace(/^\/([a-z])\//, '$1:/');
const TEMP_DIRS = ['/tmp', tmpdir()].map((d) => slashed(d).replace(/\/$/, '')).filter((d) => d && !/^[a-z]:$/.test(d)); // never a whole drive
const TEMP_VAR = /^(\$env:(temp|tmp)|\$(temp|tmp|tmpdir)|\$\{(temp|tmp|tmpdir)\}|%(temp|tmp)%)\//;
const inTemp = (p) => { const x = slashed(p); return !/(^|\/)\.\.(\/|["')]*$)/.test(x) && (TEMP_VAR.test(x) || TEMP_DIRS.some((d) => x.startsWith(d + '/'))); };
const isGuardedPbo = (p) => /\.pbo["')]*$/i.test(p.trim()) && !inTemp(p);

// ---- a small shell-ish reader: words, operators, quotes and PowerShell here-strings. Heredoc bodies are data, not commands, and are
// taken out first (also inside "$(cat <<'EOF' ... )"), except when they are fed to a shell.
export function stripHeredocs(cmd) {
  const lines = cmd.split('\n'); const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]; out.push(line);
    for (const m of line.matchAll(/(?<!<)<<(-?)[ \t]*(['"]?)([A-Za-z_][\w.-]*)\2/g)) {
      let e = i + 1; while (e < lines.length && (m[1] ? lines[e].trim() : lines[e].replace(/\r$/, '')) !== m[3]) e++;
      if (e >= lines.length || /\b(bash|sh|zsh|pwsh|powershell)\b[^|;&]*$/.test(line.slice(0, m.index))) continue;
      i = e;
    }
  }
  return out.join('\n');
}
// With ps set, PowerShell rules apply: the backtick escapes (backslash does not), '' and "" are literal quotes, # and <# #> are
// comments, a brace always starts a new command, and a comma separates words.
// With sub set, parentheses (and, outside PowerShell, backticks) also end a command: $( ), ( ) and `...` run their contents as commands.
// Exported for scripts/git-rules.mjs, which must split commands exactly as the guard does (step P2).
export function scan(cmd, ps = false, sub = false) {
  const segs = [[]]; let cur = null;
  const push = () => { if (cur !== null) { segs[segs.length - 1].push({ w: cur }); cur = null; } };
  const cut = () => { push(); if (segs[segs.length - 1].length) segs.push([]); };
  let i = 0; const n = cmd.length;
  while (i < n) {
    const c = cmd[i];
    if (ps) {
      if (c === '`') { if (/^\r?\n/.test(cmd.slice(i + 1, i + 3))) { push(); i += cmd[i + 1] === '\r' ? 3 : 2; } else { cur = (cur ?? '') + (cmd[i + 1] ?? ''); i += 2; } continue; }
      if (c === '#' && cur === null) { while (i < n && cmd[i] !== '\n') i++; continue; }
      if (c === '<' && cmd[i + 1] === '#' && cur === null) { const end = cmd.indexOf('#>', i + 2); i = end < 0 ? n : end + 2; continue; }
      if (c === '{' && cur?.endsWith('$')) { const end = cmd.indexOf('}', i); const to = end < 0 ? n : end + 1; cur += cmd.slice(i, to); i = to; continue; } // ${name}
      if (c === '{' || c === '}') { cut(); i++; continue; }
      if (c === ',') { push(); i++; continue; }
      if (c === '>' && cur === '*') cur = null; // *> redirects every stream
    }
    if (c === "'" || c === '"') {
      const q = c; i++; cur ??= '';
      while (i < n) {
        if (ps && cmd[i] === q && cmd[i + 1] === q) { cur += q; i += 2; continue; }
        if (cmd[i] === q) break;
        if (q === '"' && cmd[i] === (ps ? '`' : '\\') && cmd[i + 1] === '"') { cur += '"'; i += 2; continue; }
        cur += cmd[i++];
      }
      i++; continue;
    }
    if (c === '@' && (cmd[i + 1] === "'" || cmd[i + 1] === '"') && /^[ \t]*\r?\n/.test(cmd.slice(i + 2)) && cur === null) {
      const end = cmd.indexOf('\n' + cmd[i + 1] + '@', i + 2); i = end < 0 ? n : end + 3; cur = ''; continue;
    }
    if (sub && (c === '(' || c === ')' || (!ps && c === '`'))) { cut(); i++; continue; }
    if (c === '\n' || c === '\r') { cut(); i++; continue; }
    if ((c === '{' || c === '}') && cur === null && /^(\s|$)/.test(cmd.slice(i + 1, i + 2))) { cut(); i++; continue; }
    if (c === ' ' || c === '\t') { push(); i++; continue; }
    if (c === ';' || c === '|' || c === '&') {
      if (c === '&' && cmd[i + 1] !== '&' && /^\d*$/.test(cur ?? '') && cmd[i - 1] === '>') { i++; continue; }
      push(); cut(); while (i < n && (cmd[i] === c)) i++; continue;
    }
    if (c === '>') {
      let k = i + 1; if (cmd[k] === '>') k++;
      if (cmd[k] === '|') k++; // `>|` (clobber) is a redirect too, not a pipe (F-112)
      if (cmd[k] === '&') { i = k + 1; while (/[\d-]/.test(cmd[i] ?? '')) i++; if (cur !== null && /^\d+$/.test(cur)) cur = null; continue; }
      if (cur !== null && /^\d+$/.test(cur)) cur = null; push(); segs[segs.length - 1].push({ op: '>' }); i = k; continue;
    }
    cur = (cur ?? '') + c; i++;
  }
  push();
  return segs.filter((s) => s.length);
}

const DEL = new Set(['rm', 'rimraf', 'del', 'erase', 'rmdir', 'rd', 'remove-item', 'ri', 'mv', 'move', 'move-item', 'mi', 'ren', 'rename', 'rename-item', 'rni', 'shred', 'unlink']);
const MOVES = new Set(['mv', 'move', 'move-item', 'mi']);
const CONTENT = new Set(['set-content', 'sc', 'add-content', 'ac', 'clear-content', 'clc', 'out-file', 'export-csv', 'export-clixml']);
const ALL = new Set([...DEL, ...CONTENT, 'tee', 'tee-object', 'truncate', 'touch', 'mkdir', 'md', 'new-item', 'ni', 'set-itemproperty', 'sp', 'attrib', 'icacls', 'takeown', 'chmod', 'chown']);
const DEST = new Set(['cp', 'copy', 'copy-item', 'cpi', 'xcopy', 'robocopy', 'install', 'ln', 'mklink', 'rsync', 'scp', 'curl', 'wget', 'invoke-webrequest', 'iwr', 'invoke-restmethod', 'irm']);
const ARCHIVE = new Set(['tar', 'unzip', '7z', 'expand-archive', 'compress-archive']);
const SAFEVAR = /^\$(env:(temp|tmp)\b|null$)/i; // a variable target known not to be a protected folder
const NETCALL = /^\[(?:System\.)?IO\.(?:File|Directory)\]::(Delete|Move|Copy|Replace|Write\w*|Append\w*|Create\w*|OpenWrite)\((.*)\)/i;
const LISTS_STUDIO = /\b(Get-ChildItem|gci|ls|dir)\s+(-Path\s+)?['"]?(\.[\\/])?studio([\\/'"\s|;]|$)/i;
const WINVERB = new Set(['copy', 'xcopy', 'robocopy', 'del', 'erase', 'rmdir', 'rd', 'move', 'ren', 'attrib', 'icacls', 'takeown']); // only these take /X switches
const GIT_READ = new Set(['status', 'log', 'diff', 'show', 'ls-files', 'ls-tree', 'rev-parse', 'rev-list', 'cat-file', 'describe', 'blame', 'shortlog', 'grep', 'remote', 'branch', 'tag', 'fetch', 'for-each-ref', 'name-rev', 'merge-base', 'diff-tree', 'diff-index', 'ls-remote', 'version', 'help', 'reflog', 'show-ref', 'count-objects', 'check-ignore', 'whatchanged', 'symbolic-ref']);
// SQL that changes a database, in a statement, a dot-command or a PRAGMA that sets something. `-readonly` makes sqlite3 refuse writes, so it is let through.
const SQLWRITE = /(^|[\s;(`"'])(drop|delete|update|insert|alter|vacuum|create|reindex|attach|detach)\b|(^|[\s"'])\.(restore|import|read|clone)\b|\bpragma\s+\w+\s*=/i;
const SHELLS = new Set(['bash', 'sh', 'zsh', 'pwsh', 'powershell', 'cmd', 'wsl']);
const INTERP = new Set(['node', 'python', 'python3', 'py', 'perl', 'ruby', 'deno', 'bun']);
const CD = new Set(['cd', 'chdir', 'set-location', 'sl', 'pushd', 'push-location']);
const WRITEY = /(writeFile|appendFile|unlink|rmSync|rmdir|rename|copyFile|createWriteStream|truncate|open(Sync)?\s*\([^)]*,\s*(mode\s*=\s*)?['"][rbt]*[wax+]|shutil|os\.remove|os\.rename|Remove-Item|Set-Content|Out-File|File\.Delete|File\.Move)/i;
const SKIP = new Set(['sudo', 'command', 'env', 'time', 'nohup', 'call', 'start', 'exec', 'builtin', 'nice', 'do', 'then', 'else', 'if', 'elif', 'while', '!', '&', '.', '']);
const VALUEFLAG = /^-(value|inputobject|encoding|itemtype|filter|include|exclude|erroraction|ea)$/i; // the word after one of these is not a target

const base = (w) => w.replace(/^.*[\\/]/, '').replace(/\.(exe|cmd|bat|ps1)$/i, '').toLowerCase();
const absolute = (p) => /^([a-z]:|[\\/~$%])/i.test(p);
const STUDIO_DIR = norm(join(dirname(fileURLToPath(import.meta.url)), '..', 'studio'));
/** The studio folder itself, or a glob over it: deleting or moving that takes the facts database with it. */
function isDbFolder(p) {
  const x = norm(p).replace(/^\/([a-z])\//, '$1:/').replace(/\)+$/, '').replace(/\/$/, '');
  const [, dir, glob] = /^(.*?)(\/\*[^/]*)?$/.exec(x) ?? [];
  if (glob && !/^\/\*(\.sqlite\*?|\.\*)?$/.test(glob)) return false;
  return dir === 'studio' || dir === './studio' || dir === STUDIO_DIR;
}
/** Values of the parameters matching re, written as `-x value`, `-x:value` or `--x=value`. */
function valueAfter(args, re) {
  const out = [];
  args.forEach((a, k) => { const m = /^(--?[\w-]+)[:=](.+)$/.exec(a); if (m && re.test(m[1])) out.push(m[2]); else if (re.test(a) && args[k + 1] !== undefined) out.push(args[k + 1]); });
  return out;
}

/** Returns nothing when the command may run; throws GuardBlock when it must not. */
function checkCommand(command, frags, depth = 0, ps = false) {
  const cmd = ps ? command : stripHeredocs(command);
  const hitFrag = (p) => { const x = norm(p); return frags.some((f) => x.includes(f)); };
  const live = (p) => hitFrag(p) || isGuardedPbo(p);
  const mentions = hitFrag(cmd);
  let inLive = false; let inStudio = false; // set by cd into a protected folder or into studio/
  // Bash drops a backslash in front of an ordinary character (`item-facts.sql\ite` is `item-facts.sqlite`), so a word is judged as written and unescaped (F-113).
  const unescaped = (p) => (ps ? p : p.replace(/\\(.)/g, '$1'));
  // The .pbo and temp-folder rules read the word as written only: `%TEMP%\a.pbo` in Git Bash is a Windows path, not an escape.
  const check = (p) => { for (const q of new Set([p, unescaped(p)])) { if (SQLITE_ANY.test(q)) throw block2(q); if (hitFrag(q) || (inLive && !absolute(q) && !/^nul$/i.test(q))) throw block1(q); } if (isGuardedPbo(p)) throw block1(p); };
  const liveDir = (d) => hitFrag(d) || hitFrag(unescaped(d)) || (inLive && !absolute(d));
  for (const seg of scan(cmd, ps)) {
    // redirects: the word after > or >> is written to
    seg.forEach((t, k) => { if (t.op === '>') { const target = seg[k + 1]?.w; if (target !== undefined) check(target); } });
    const words = seg.filter((t) => t.w !== undefined).map((t) => t.w.replace(/^\(+/, ''));
    let v = 0; while (v < words.length && (/^\w+=/.test(words[v]) || SKIP.has(words[v]) || SKIP.has(base(words[v])))) v++;
    if (ps) { // `$x = <command>`: judge the command
      while (/^\$[\w:]+$/.test(words[v] ?? '') && /^\+?=$/.test(words[v + 1] ?? '')) v += 2;
      if (/^\$[\w:]+\+?=./.test(words[v] ?? '')) words[v] = words[v].replace(/^\$[\w:]+\+?=/, '');
    }
    if (v >= words.length) continue;
    let verb; let args;
    for (;;) { // npx / npm exec / xargs run another command: judge that one
      verb = base(words[v]); args = words.slice(v + 1);
      const skip = verb === 'npx' || verb === 'xargs' ? 0 : ['npm', 'pnpm', 'yarn'].includes(verb) && ['exec', 'x', 'dlx'].includes(args[0]) ? 1 : -1;
      if (skip < 0) break;
      let k = v + 1 + skip; while (k < words.length && /^(-|\{\}$|\d+$)/.test(words[k])) k++;
      if (k >= words.length) break;
      v = k;
    }
    if (['npm', 'npx', 'pnpm', 'yarn', 'gh'].includes(verb)) continue;
    if (verb === 'sqlite3') { // A4.3: reading the facts database is fine; a statement that changes it is not. The whole command is read, so a heredoc or a pipe is seen too.
      if (SQLITE_ANY.test(unescaped(command)) && !args.some((a) => /^-readonly$/i.test(a)) && SQLWRITE.test(command)) throw block2('sqlite3 with a statement that changes the database');
      continue;
    }
    if (verb === 'git') {
      // Global options first: -C, --work-tree and --git-dir name the folder git works in; -c takes a value. A git command that is not a read,
      // aimed at the live server folder (by those options, or after cd into it), writes there (A4.1, step P2).
      const dirs = []; let k = 0;
      while (k < args.length && /^-/.test(args[k])) {
        const a = args[k]; const m = /^--(work-tree|git-dir)=(.*)$/.exec(a);
        if (a === '-C' || a === '--work-tree' || a === '--git-dir') { if (args[k + 1] !== undefined) dirs.push(args[k + 1]); k += 2; } else if (m) { dirs.push(m[2]); k++; } else if (a === '-c' || a === '--namespace' || a === '--exec-path') k += 2; else k++;
      }
      const sub = (args[k] ?? '').toLowerCase(); const rest = args.slice(k + 1);
      if (sub && !GIT_READ.has(sub)) {
        const hit = dirs.find(liveDir); if (hit !== undefined) throw block1(`git ${sub} in ${hit}`);
        if (inLive && !dirs.some(absolute)) throw block1(`git ${sub} inside the live server folder`);
      }
      if (sub === 'clone') {
        const valued = new Set(['--depth', '-b', '--branch', '--origin', '-o', '--reference', '--template', '-c', '--config', '-j', '--jobs', '--filter', '--shallow-since', '--upload-pack', '-u']);
        const pos = []; for (let q = 0; q < rest.length; q++) { if (/^-/.test(rest[q])) { if (valued.has(rest[q])) q++; } else pos.push(rest[q]); }
        for (const sg of valueAfter(rest, /^--separate-git-dir$/)) check(sg);
        if (pos[1] !== undefined) check(pos[1]); else if (inLive) throw block1('git clone into the live server folder');
      }
      if (sub === 'clean') {
        const dry = rest.some((a) => a === '--dry-run' || (/^-[a-zA-Z]+$/.test(a) && a.includes('n')));
        if (!dry && rest.some((a) => (/^-[a-zA-Z]+$/.test(a) && /[xX]/.test(a)))) throw new GuardBlock('git clean with -x or -X would delete ignored files, including studio/item-facts.sqlite and the facts database. Blocked by the guard hook. Ask the owner.');
      }
      if (sub === 'stash' && !['list', 'show', 'pop', 'apply'].includes(rest[0]) && rest.some((a) => a === '--all' || /^-[a-z]*a[a-z]*$/.test(a))) throw block2('git stash --all takes ignored files, including studio/item-facts.sqlite');
      if (['rm', 'mv', 'checkout', 'restore', 'reset', 'stash'].includes(sub) && rest.some((a) => SQLITE_ANY.test(a))) throw block2(rest.find((a) => SQLITE_ANY.test(a)));
      continue;
    }
    if (ps) { // .NET file calls and .Delete() do not look like commands. git and gh were dealt with above, so messages are not read here.
      const call = NETCALL.exec(words.slice(v).join(','));
      if (call) {
        const method = call[1].toLowerCase(); const parts = call[2].split(',').map((x) => x.trim()).filter(Boolean);
        // Copy reads its first path; the writers' later arguments are content, not paths
        const targets = method === 'copy' ? parts.slice(1, 2) : method === 'move' || method === 'replace' ? parts : parts.slice(0, 1);
        for (const t of targets) { check(t); if ((method === 'delete' || method === 'move') && isDbFolder(t)) throw block2(t); }
        if (mentions && targets.some((t) => /\$/.test(t) && !SAFEVAR.test(t))) throw block1('.NET file call on a variable');
        continue;
      }
      if (words.some((w) => /\.(Delete|MoveTo)\(/i.test(w))) {
        if (SQLITE_ANY.test(cmd)) throw block2('.Delete() or .MoveTo() call');
        if (mentions) throw block1('.Delete() or .MoveTo() call');
      }
      if (verb === 'start-process') { checkCommand(args.filter((a) => !/^-(filepath|argumentlist|wait|nonewwindow|passthru)$/i.test(a)).join(' '), frags, depth + 1, ps); continue; }
      if ((verb === 'iex' || verb === 'invoke-expression') && depth < 3) { checkCommand(args.join(' '), frags, depth + 1, ps); continue; }
    }
    const isSwitch = (a) => /^-/.test(a) || (WINVERB.has(verb) && /^\/[a-z]{1,8}([:=].*)?$/i.test(a));
    const plain = args.filter((a, k) => !isSwitch(a) && !VALUEFLAG.test(args[k - 1] ?? ''));
    if (CD.has(verb)) {
      const to = args.find((a) => !a.startsWith('-') && !/^\/d$/i.test(a));
      if (to !== undefined) {
        if (hitFrag(to)) { inLive = true; inStudio = false; } else if (/(^|[\\/])studio[\\/]?\)?$/i.test(to)) { inStudio = true; inLive = false; } else if (absolute(to) || to.startsWith('..')) { inLive = false; inStudio = false; }
      }
      continue;
    }
    if (verb === 'find') {
      if (args.some((a, k) => a === '-delete' || (/^-exec(dir)?$/.test(a) && ALL.has(base(args[k + 1] ?? ''))))) {
        const first = args.findIndex((a) => a.startsWith('-'));
        for (const root of args.slice(0, first)) { check(root); if (isDbFolder(root)) throw block2(root); }
      }
      continue;
    }
    const sed = verb === 'sed' && args.some((a) => /^-[a-z]*i/.test(a) || a.startsWith('--in-place'));
    if (ALL.has(verb) || sed) {
      let targets;
      if (sed) targets = args.some((a) => a === '-e' || a === '-f') ? args.filter((a, k) => !a.startsWith('-') && args[k - 1] !== '-e' && args[k - 1] !== '-f') : plain.slice(1); // the sed script is not a path
      else if (CONTENT.has(verb)) { const named = valueAfter(args, /^-(path|literalpath|filepath)$/i); targets = named.length ? named : plain.slice(0, 1); }
      else targets = [...plain, ...valueAfter(args, /^-(path|literalpath|destination)$/i)];
      for (const t of targets) check(t);
      if (DEL.has(verb)) for (const t of MOVES.has(verb) && targets.length > 1 ? targets.slice(0, -1) : targets) if (isDbFolder(t) || (inStudio && /[*?]/.test(t))) throw block2(t);
      // the target comes from a pipe or a variable: the command names a protected folder and deletes or overwrites something
      const indirect = targets.length === 0 || targets.some((t) => /[$%]|\{\}/.test(t) && !SAFEVAR.test(t));
      if ((DEL.has(verb) || CONTENT.has(verb) || verb === 'truncate') && mentions && indirect) throw block1(`${verb}, target taken from a pipe or a variable`);
      if (DEL.has(verb) && indirect && (SQLITE_ANY.test(cmd) || LISTS_STUDIO.test(cmd))) throw block2(`${verb}, target taken from a pipe or a variable`);
      continue;
    }
    if (verb === 'dd') { for (const a of args) if (/^of=/i.test(a)) check(a.slice(3)); continue; }
    if (DEST.has(verb)) {
      if (verb === 'curl' || verb === 'wget' || verb.startsWith('invoke-') || verb === 'iwr' || verb === 'irm') { for (const t of valueAfter(args, /^-{1,2}(o|output|outfile|output-document)$/i)) check(t); continue; }
      const explicit = valueAfter(args, ['cp', 'ln', 'install'].includes(verb) ? /^(-t|--target-directory)$/ : /^-(destination|dest|dst|target|to)$/i);
      const pos = plain;
      const pick = verb === 'robocopy' ? pos[1] : pos[pos.length - 1];
      if (explicit.length) explicit.forEach(check); else if (pick !== undefined) check(pick);
      if (verb === 'robocopy' && pos[0] !== undefined && args.some((a) => /^\/{1,2}move?$/i.test(a))) check(pos[0]); // /MOV and /MOVE delete the source
      continue;
    }
    if (ARCHIVE.has(verb)) { // listing and testing an archive is reading; only what gets written is checked
      if (verb === 'tar') {
        const letters = args.filter((a, k) => /^-[A-Za-z]+$/.test(a) || (k === 0 && /^[A-Za-z]+$/.test(a))).join('').replace(/-/g, '');
        if (letters.includes('x') || args.includes('--extract')) { const to = valueAfter(args, /^(-C|--directory)$/); (to.length ? to : ['.']).forEach(check); }
        else if (/[cru]/.test(letters) || args.includes('--create')) { args.forEach((a, k) => { if ((/^-?[A-Za-z]*f$/.test(a) && (a.startsWith('-') || k === 0)) && args[k + 1]) check(args[k + 1]); }); valueAfter(args, /^--file$/).forEach(check); }
      } else if (verb === 'unzip') {
        if (!args.some((a) => /^-[lptvZ]/.test(a))) { const to = valueAfter(args, /^-d$/); (to.length ? to : ['.']).forEach(check); }
      } else if (verb === '7z') {
        const mode = (args[0] ?? '').toLowerCase();
        if (['a', 'u', 'd', 'rn'].includes(mode) && args[1]) check(args[1]);
        if (mode === 'x' || mode === 'e') { const to = args.filter((a) => a.startsWith('-o')).map((a) => a.slice(2)); (to.length ? to : ['.']).forEach(check); }
      } else { const to = valueAfter(args, /^-destinationpath$/i); (to.length ? to : [plain[1] ?? '.']).forEach(check); } // expand- and compress-archive
      continue;
    }
    if (SHELLS.has(verb) && depth < 3) {
      const inner = verb === 'powershell' || verb === 'pwsh'; // the inner text is read by that shell's rules
      for (const a of args) if (/[\s;|&<>]/.test(a)) checkCommand(a, frags, depth + 1, inner);
      const c = args.findIndex((a) => /^(-c|-lc|-command|\/{1,2}[ck])$/i.test(a));
      if (c >= 0 && args.length > c + 2) checkCommand(args.slice(c + 1).join(' '), frags, depth + 1, inner);
      continue;
    }
    if (INTERP.has(verb)) { for (const a of args) if (SQLITE_ANY.test(a) && /sqlite/i.test(a) && SQLWRITE.test(a)) throw block2('a script that changes the database'); for (const a of args) if (WRITEY.test(a)) { if (SQLITE_ANY.test(a)) throw block2(a); if (hitFrag(a) || /\.pbo\b/i.test(a)) throw block1(a); } continue; }
  }
}
class GuardBlock extends Error {}
const block1 = (p) => new GuardBlock(`This would write to the live server or mod files (${p}). Studio never touches the live server (D-026): it edits the working copy in this repo and the owner copies files across by hand. Blocked by the guard hook. Ask the owner.`);
const block2 = (p) => new GuardBlock(`This would delete, move, overwrite or truncate the facts database (${p}). Only 'npm run facts' may change it. Blocked by the guard hook. Ask the owner.`);

/** The decision for one tool call: { block: false } or { block: true, message }. Throws only on a bug (the caller fails open). */
export function evaluate(toolName, toolInput, fragments = parseFragments(DEFAULT_FRAGMENTS.join('\n'))) {
  const frags = fragments.filter(Boolean);
  const input = toolInput ?? {};
  try {
    if (toolName === 'Bash' || toolName === 'PowerShell') { if (typeof input.command === 'string') checkCommand(input.command, frags, 0, toolName === 'PowerShell'); return { block: false }; }
    if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(toolName)) {
      const p = input.file_path ?? input.notebook_path; if (typeof p !== 'string') return { block: false };
      if (SQLITE.test(p.trim())) throw block2(p);
      if (frags.some((f) => norm(p).includes(f)) || isGuardedPbo(p)) throw block1(p);
    }
    return { block: false };
  } catch (e) { if (e instanceof GuardBlock) return { block: true, message: e.message }; throw e; }
}

function main() {
  let raw = '';
  try { raw = readFileSync(0, 'utf8'); } catch { /* no stdin */ }
  try {
    const call = JSON.parse(raw);
    if (!call || typeof call !== 'object' || typeof call.tool_name !== 'string') throw new Error('the input is not a tool call');
    const file = join(dirname(fileURLToPath(import.meta.url)), '..', '.claude', 'protected-paths.txt');
    const frags = existsSync(file) ? parseFragments(readFileSync(file, 'utf8')) : parseFragments(DEFAULT_FRAGMENTS.join('\n'));
    const r = evaluate(call.tool_name, call.tool_input, frags);
    if (r.block) { process.stderr.write(r.message + '\n'); process.exit(2); }
  } catch (e) {
    process.stderr.write(`guard.mjs: the guard failed and let the action through (fail open): ${e instanceof Error ? e.message : e}\n`);
  }
  process.exit(0);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
