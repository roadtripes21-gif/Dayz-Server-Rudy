// Step 6e mutation check. Run from the project folder: node docs/records/step6e-mutations.mjs
// Each mutation breaks one rule, runs the 6e tests and their neighbours, and expects a failure. Each file is restored after its run.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const F = 'packages/core/src/facts.ts', S = 'packages/service/src/facts/store.ts', SC = 'packages/service/src/facts/scan.ts', R = 'packages/service/src/facts/run.ts';
const dirty = execFileSync('git', ['status', '--porcelain', '--', F, S, SC, R], { encoding: 'utf8' }).trim();
if (dirty) { console.error('These files have uncommitted changes; commit them first.\n' + dirty); process.exit(2); }
const TESTS = ['packages/core/test/step6e.test.ts', 'packages/core/test/facts.test.ts', 'packages/core/test/facts-hardening.test.ts', 'packages/service/test/facts-6e.test.ts', 'packages/service/test/facts-6d.test.ts', 'packages/service/test/facts-hardening.test.ts', 'packages/service/test/w2-hardening.test.ts'];
const M = [
  ['M1 ignore += appends', F, 'const added = apps.filter(', 'const added = [].filter(', 'x', [['.flatMap((a) =>', '.flatMap((a: never) =>']]],
  ['M2 treat empty declarations as definitions', F, '        if (k.external) continue;\n        const key = k.name.toLowerCase(); const d: Def', '        const key = k.name.toLowerCase(); const d: Def'],
  ['M3 make the order depend on read order', F, 'let defs = list.length === 1 ? list : [...list].sort((a, b) => ord.rank(a.cfg) - ord.rank(b.cfg) || defSort(a, b));', 'let defs = list;'],
  ['M4 treat any difference as a conflict (ignore the order)', F, "const t = top(sets);\n    if (new Set(t.map(", "const t = sets;\n    if (new Set(t.map("],
  ['M5 drop the transitive step (only direct requirements order)', F, 'while (stack.length) { const j = stack.pop()!; if (seen.has(j)) continue; seen.add(j); for (const k of this.edges[j]!) if (!seen.has(k)) stack.push(k); }', 'for (const j of stack) seen.add(j);'],
  ['M6 guess a winner when unordered (first definition wins)', F, "if (new Set(t.map((d) => JSON.stringify(d.cls.props.get(key)!.value))).size > 1) { conf.set(key, t.map(defOf).sort(defSort)); continue; }", "if (false) { conf.set(key, []); continue; }"],
  ['M7 lose nested merging (a nested class comes from the first definition only)', F, 'if (sub.length) out.children.set(key, mergeDefs(sub, ord, sub[0]!.cls.name));', 'if (sub.length) out.children.set(key, sub[0]!.cls);'],
  ['M8 drop the 500 cap', F, 'let use = Math.min(total, MAX_DEFINITIONS_PER_CLASS);', 'let use = total;'],
  ['M9 treat a loop as an order (either direction wins)', F, 'later(a: number, b: number): boolean { return a !== b && this.reach(a).has(b) && !this.reach(b).has(a); }', 'later(a: number, b: number): boolean { return a !== b && this.reach(a).has(b); }'],
  ['M10 ignore the case of requiredAddons names', F, 'for (const j of byName.get(r.toLowerCase()) ?? [])', 'for (const j of byName.get(r) ?? [])'],
  ['M11 a parent disagreement picks the first parent', F, "if (new Set(t.map((d) => d.cls.parent!.toLowerCase())).size > 1) conf.set(PARENT, t.map(defOf).sort(defSort));\n    else out.parent = t[0]!.cls.parent;", "out.parent = t[0]!.cls.parent;"],
  ['M12 a conflict also hides the facts around it (drop every property of a conflicted class)', F, "if (new Set(t.map((d) => JSON.stringify(d.cls.props.get(key)!.value))).size > 1) { conf.set(key, t.map(defOf).sort(defSort)); continue; }", "if (new Set(t.map((d) => JSON.stringify(d.cls.props.get(key)!.value))).size > 1) { conf.set(key, t.map(defOf).sort(defSort)); out.props.clear(); break; }"],
  ['M13 let a reader drop an old database (the reader drops on a schema mismatch)', S, "try { const v = schemaOf(db); if (v !== SCHEMA) throw new FactsSchemaError(v); return new FactsReader(db, v); }", "try { const v = schemaOf(db); if (v !== SCHEMA) { for (const t of TABLES) db.exec(`DROP TABLE IF EXISTS ${t}`); throw new FactsSchemaError(v); } return new FactsReader(db, v); }", 'rw'],
  ['M14 rewrite the file on open (the reader opens read-write and writes a meta row)', S, "const db = new DatabaseSync(path, { readOnly: true });\n    try { const v = schemaOf(db);", "const db = new DatabaseSync(path);\n    try { db.exec(\"CREATE TABLE IF NOT EXISTS touched (x)\"); const v = schemaOf(db);"],
  ['M15 discard old rows when a rebuild fails (no transaction rollback)', S, "      try { this.db.exec('ROLLBACK'); } catch { /* already rolled back */ }\n      throw e;", "      try { this.db.exec('COMMIT'); } catch { /* nothing to commit */ }\n      throw e;"],
  ['M16 drop the old schema before the transaction (so a failed rebuild loses it)', S, "    this.db.exec('BEGIN');\n    try {\n      // A database from another schema", "    if (schemaOf(this.db) !== SCHEMA) for (const t of TABLES) this.db.exec(`DROP TABLE IF EXISTS ${t}`);\n    this.db.exec('BEGIN');\n    try {\n      // A database from another schema"],
  ['M17 the scan forgets CfgPatches', SC, ', patches: extractPatches(parsed.root) });', ' });'],
  ['M18 a reader creates a missing database', S, "if (path !== ':memory:' && !existsSync(path)) throw new Error('There is no facts database yet. Run npm run facts first.');", "if (path !== ':memory:' && !existsSync(path)) { new DatabaseSync(path).close(); }"],
];
let missed = 0;
for (const [name, file, from, to, , extra] of M) {
  const orig = readFileSync(file, 'utf8'); const crlf = orig.includes('\r\n'); let text = orig.replace(/\r\n/g, '\n');
  if (!text.includes(from)) { console.log(`?? ${name}: text to break not found in ${file}`); missed++; continue; }
  text = text.replace(from, to); for (const [a, b] of extra ?? []) text = text.replace(a, b);
  writeFileSync(file, text.replace(/\n/g, crlf ? '\r\n' : '\n'));
  let out = 'PASSED';
  try { execFileSync('npx', ['vitest', 'run', ...TESTS], { encoding: 'utf8', shell: true, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { out = String(e.stdout ?? '') + String(e.stderr ?? ''); }
  finally { writeFileSync(file, orig); }
  if (out === 'PASSED') { console.log(`NOT CAUGHT  ${name}`); missed++; } else console.log(`caught (${/Tests\s+(\d+) failed/.exec(out)?.[1] ?? 'some'} failed)  ${name}`);
}
console.log(missed ? `\n${missed} mutation(s) not caught` : `\nAll ${M.length} mutations caught`);
process.exit(missed ? 1 : 0);
