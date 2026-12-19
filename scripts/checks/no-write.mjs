// Automatic check 1 (step P2, item 9.1): the test run must not write to server-copy/ or studio/item-facts.sqlite, and source code may
// only write through approved sites. Used by packages/service/test/global-setup.ts (before and after the whole run) and by packages/service/test/automatic-checks.test.ts.
//
// WHAT IT CATCHES: any change in the bytes, names or number of files under server-copy/ (and in studio/item-facts.sqlite) between the start and the end of one test run;
//   a new call of a Node file-writing function (writeFile, rm, rename, mkdir, copyFile ...) in packages/*/src outside scripts/checks/approved-write-sites.json, or more calls than approved.
// WHAT IT DOES NOT CATCH: a write that is undone before the run ends; a write made by git or another program the code starts; SQL written through node:sqlite; a write
//   by a test to a path outside those two (it is not looking there); WHERE an approved site writes (the scan sees the call, not its target path: the reason in the JSON file says
//   what the target is, and a reviewer reads it); a write function reached through an alias or a computed name; a change made after the run.
import { readFileSync, readdirSync, lstatSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';

// F-195 (step P2b): on Windows a file can be locked for a moment (a virus scan, a program that has it open). A read that fails with one of these codes is tried again,
// 5 tries in all, waiting 100 ms and then 200, 300, 400. Then a clear error names the file. ENOENT is not retried: the file is gone, which is itself a change.
const LOCKED = new Set(['EBUSY', 'EPERM', 'EACCES']);
const TRIES = 5;
const sleepSync = (ms) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };
function readRetry(file, io = {}) {
  const read = io.read ?? readFileSync, sleep = io.sleep ?? sleepSync;
  for (let n = 1; ; n++) {
    try { return read(file); } catch (e) {
      if (e?.code === 'ENOENT') return null;
      if (!LOCKED.has(e?.code)) throw e;
      if (n >= TRIES) throw new Error(`could not read ${file} (${e.code}) after ${TRIES} tries; another program may have it open. Close it and run the tests again.`);
      sleep(100 * n);
    }
  }
}

/** sha256 over every entry under dir (relative path, kind, and content for a file). A missing folder gives 'absent'. io = { read, sleep } lets a test replace the file reader and the wait. */
export function hashTree(dir, io) {
  if (!existsSync(dir)) return 'absent';
  const h = createHash('sha256');
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      const full = join(d, name); const st = lstatSync(full); const rel = relative(dir, full).replace(/\\/g, '/');
      if (st.isDirectory()) { h.update(`D\0${rel}\0`); walk(full); } else if (st.isSymbolicLink()) h.update(`L\0${rel}\0`);
      else { h.update(`F\0${rel}\0${st.size}\0`); const body = readRetry(full, io); h.update(body ?? `gone\0`); }
    }
  };
  walk(dir);
  return h.digest('hex');
}
const hashFile = (f, io) => { if (!existsSync(f)) return 'absent'; const body = readRetry(f, io); return body === null ? 'absent' : createHash('sha256').update(body).digest('hex'); };

/** What must not change during a test run. */
export function snapshot(root, io) {
  return { 'server-copy/': hashTree(join(root, 'server-copy'), io), 'studio/item-facts.sqlite': hashFile(join(root, 'studio', 'item-facts.sqlite'), io) };
}
/** A snapshot that never throws: { snap } or { problem } with a plain sentence (used by the test run's setup and teardown, so a locked file fails the run clearly instead of crashing it). */
export function trySnapshot(root, io) {
  try { return { snap: snapshot(root, io), problem: null }; } catch (e) { return { snap: null, problem: `The no-write check ${e instanceof Error ? e.message : String(e)}` }; }
}
/** The differences between two snapshots, as plain sentences (empty when nothing changed). */
export function differences(before, after) {
  return Object.keys(before).filter((k) => before[k] !== after[k]).map((k) => `${k} changed during the test run (${before[k] === 'absent' ? 'it did not exist before' : after[k] === 'absent' ? 'it was removed' : 'its content changed'}). Tests may write only to temporary copies.`);
}

const WRITE_CALL = /\b(writeFile|writeFileSync|appendFile|appendFileSync|rm|rmSync|rmdir|rmdirSync|unlink|unlinkSync|rename|renameSync|copyFile|copyFileSync|cp|cpSync|mkdir|mkdirSync|mkdtemp|mkdtempSync|createWriteStream|truncate|truncateSync|ftruncate|ftruncateSync|symlink|symlinkSync|utimes|utimesSync|chmod|chmodSync|chown|chownSync)\s*\(|\bopen(?:Sync)?\s*\([^)]*,\s*['"](?:w|a|r\+)/g;
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

/** Every file-writing call in the source files, as { 'path': { name: count } }. */
export function scanWriteCalls(files) {
  const out = {};
  for (const [path, src] of files) {
    for (const m of stripComments(src).matchAll(WRITE_CALL)) { const name = m[1] ?? 'open(write)'; ((out[path] ??= {})[name] ??= 0); out[path][name]++; }
  }
  return out;
}
/** Problems: a write site that is not approved, or more calls than approved. Approved sites that disappeared are reported too, so the list stays honest. */
export function checkWriteCalls(found, approved) {
  const problems = [];
  for (const [path, names] of Object.entries(found)) for (const [name, n] of Object.entries(names)) {
    const ok = approved[path]?.calls?.[name] ?? 0;
    if (n > ok) problems.push(`${path}: ${n} call(s) of ${name}, ${ok} approved. A new write site needs the owner's review: add it to scripts/checks/approved-write-sites.json with its reason in the same commit.`);
  }
  for (const [path, a] of Object.entries(approved)) for (const [name, ok] of Object.entries(a.calls ?? {})) if ((found[path]?.[name] ?? 0) < ok) problems.push(`${path}: ${ok} call(s) of ${name} approved but only ${found[path]?.[name] ?? 0} found. Update scripts/checks/approved-write-sites.json.`);
  return problems;
}
/** Read the source files of every package (packages/<name>/src, .ts and .tsx) under root. */
export function sourceFiles(root) {
  const out = [];
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const f = join(d, e.name); if (e.isDirectory()) walk(f); else if (/\.(ts|tsx|mjs|js)$/.test(e.name)) out.push([relative(root, f).replace(/\\/g, '/'), readFileSync(f, 'utf8')]); } };
  for (const p of readdirSync(join(root, 'packages'), { withFileTypes: true })) if (p.isDirectory() && existsSync(join(root, 'packages', p.name, 'src'))) walk(join(root, 'packages', p.name, 'src'));
  return out;
}
