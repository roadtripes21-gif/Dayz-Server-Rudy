// Automatic check 3 (step P2, item 9.3): no source or test code may mention the owner's game folders (steamapps\common\DayZServer, steamapps\workshop).
// Studio never touches the live server (D-026). The folders are named in a few places on purpose (the hook that protects them and the tests of that hook, which only
// contain them as text inside blocked or allowed example commands); each such file is listed in scripts/checks/live-server-allowed.json with its reason.
//
// WHAT IT CATCHES: a new file, or a new use, that names either folder in packages/*/src, packages/*/test, packages/*/browser or scripts/ (a path, a default setting, a test
//   writing there). In a file marked strict it also fails when a line names a folder AND calls a write function on that same line, because reading is the only allowed use. The hook tests are not strict: their example commands are text for the hook to block.
// WHAT IT DOES NOT CATCH: a path built at run time ('steam' + 'apps'), a different install folder (only the two fragments in .claude/protected-paths.txt are known),
//   a folder named through a setting or an environment variable, a write in a listed file on a different line from the path, text in docs/ or .github/ (not scanned).
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

export const FRAGMENTS = [/steamapps[\\/]+common[\\/]+dayzserver/i, /steamapps[\\/]+workshop/i];
const WRITES = /\b(writeFile|writeFileSync|appendFile|appendFileSync|rm|rmSync|rmdir|unlink|unlinkSync|rename|renameSync|copyFile|copyFileSync|cp|cpSync|mkdir|mkdirSync|createWriteStream|truncate)\s*\(|\bSet-Content\b|\bOut-File\b|\bRemove-Item\b|\bCopy-Item\b/;

/** files: [path, text][]; allowed: { path: { reason, strict? } }. A strict file may name the folders only on lines that call no write function. Returns problems. */
export function checkLiveServer(files, allowed) {
  const problems = [];
  for (const [path, src] of files) {
    const lines = src.split(/\r?\n/);
    const hits = lines.map((l, i) => [i + 1, l]).filter(([, l]) => FRAGMENTS.some((f) => f.test(l)));
    if (!hits.length) continue;
    if (!(path in allowed)) { problems.push(`${path}:${hits[0][0]} names the live server or workshop folder and is not in scripts/checks/live-server-allowed.json. Studio never touches the live server (D-026).`); continue; }
    if (allowed[path].strict) for (const [n, l] of hits) if (WRITES.test(l)) problems.push(`${path}:${n} names a game folder and calls a write function on the same line.`);
  }
  for (const path of Object.keys(allowed)) if (!files.some(([p]) => p === path)) problems.push(`${path} is listed in live-server-allowed.json but no longer exists. Remove it from the list.`);
  return problems;
}
export function liveServerFiles(root) {
  const out = [];
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const f = join(d, e.name); if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== 'dist') walk(f); } else if (/\.(ts|tsx|mjs|js|json)$/.test(e.name)) out.push([relative(root, f).replace(/\\/g, '/'), readFileSync(f, 'utf8')]); } };
  walk(join(root, 'packages')); walk(join(root, 'scripts'));
  return out;
}
