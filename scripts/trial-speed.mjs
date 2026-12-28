// TRIAL, never to be merged.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, cpSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir, availableParallelism } from 'node:os';
const now = () => performance.now(); const say = (...a) => console.log('TRIAL', ...a);
say('temp', tmpdir(), 'cpus', availableParallelism(), 'cwd', process.cwd());
say('where git', spawnSync('where', ['git'], { encoding: 'utf8' }).stdout.replace(/\r?\n/g, ' | '));
const exec = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim(); say('exec path', exec);
const direct = join(exec, '..', '..', 'bin'); // ...\mingw64\bin
mkdirSync('D:\\t', { recursive: true });
const FS = ['-c', 'core.fsync=objects,reference,index', '-c', 'core.fsyncMethod=fsync'];
function micro(name, base, path) {
  const env = { ...process.env }; const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH'); if (path) env[key] = `${path};${env[key]}`;
  const d = mkdtempSync(join(base, 'micro-')); const g = (...a) => execFileSync('git', a, { cwd: d, env, encoding: 'utf8', windowsHide: true }); g('init', '-q'); g('config', 'user.name', 'x'); g('config', 'user.email', 'x@example.invalid');
  for (let i = 0; i < 30; i++) writeFileSync(join(d, `f${i}`), `x${i}`); g('add', '-A'); g('commit', '-q', '-m', 'a');
  let t = now(); for (let i = 0; i < 60; i++) g('rev-parse', 'HEAD'); const read = (now() - t) / 60;
  t = now(); for (let i = 0; i < 30; i++) g(...FS, 'tag', '-m', 'x', `t${i}`); const write = (now() - t) / 30;
  t = now(); for (let i = 0; i < 10; i++) cpSync(d, `${d}-copy${i}`, { recursive: true, preserveTimestamps: true }); const copy = (now() - t) / 10;
  say(name, `rev-parse ${read.toFixed(0)} ms, tag with fsync ${write.toFixed(0)} ms, copying the folder ${copy.toFixed(0)} ms`);
}
const variants = { 'C, as now': {}, 'D': { TEMP: 'D:\\t', TMP: 'D:\\t' }, 'C, git direct': { direct }, 'D, git direct': { TEMP: 'D:\\t', TMP: 'D:\\t', direct } };
for (let round = 1; round <= 2; round++) for (const [name, v] of Object.entries(variants)) micro(`micro ${round} ${name}:`, v.TEMP ?? tmpdir(), v.direct);
for (let round = 1; round <= 2; round++) for (const [name, { direct: p, ...v }] of Object.entries(variants)) {
  const env = { ...process.env }; for (const [k, x] of Object.entries(v)) { for (const o of Object.keys(env)) if (o.toUpperCase() === k) delete env[o]; env[k] = x; }
  if (p) { const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH'); env[key] = `${p};${env[key]}`; }
  spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', 'packages/service/test/x1-export.test.ts', '-t', 'copy of a "copied" mark', '--reporter=json', '--outputFile=trial.json'], { env, stdio: 'ignore' });
  try { const d = JSON.parse(readFileSync('trial.json', 'utf8')); const a = d.testResults[0].assertionResults.filter((x) => x.status === 'passed'); say(`tests ${round} ${name}: ${a.length} passed, ${(a.reduce((n, x) => n + x.duration, 0) / 1000).toFixed(1)} s`); } catch (e) { say(`tests ${round} ${name}: ${e.message}`); }
}
