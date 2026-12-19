// Compares the RESULTS of two runs of measure.ts (--out files), for example one before and one after a speed change.
// Commit ids change with the clock, so a rollback's targetCommit is replaced by the place of its target snapshot in the history before comparing.
//   node packages/service/test/perf/compare.mjs before.json after.json
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const norm = (file) => {
  const r = JSON.parse(readFileSync(file, 'utf8')).results;
  for (const h of ['history0', 'history1']) {
    const place = Object.fromEntries(r[h].snapshots);
    r[h].rollbacks = r[h].rollbacks.map((x) => ({ ...x, targetCommit: Number.isInteger(x.targetCommit) ? x.targetCommit : place[x.target] }));
  }
  return r;
};
const [a, b] = [norm(process.argv[2]), norm(process.argv[3])];
const digest = (r) => createHash('sha256').update(JSON.stringify(r)).digest('hex').slice(0, 16);
let same = true;
for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
  const eq = JSON.stringify(a[k]) === JSON.stringify(b[k]);
  console.log(`${eq ? 'same     ' : 'DIFFERENT'} ${k}`);
  same &&= eq;
}
console.log(`normalised digests: ${digest(a)} and ${digest(b)}: ${same ? 'EQUAL' : 'NOT EQUAL'}`);
process.exit(same ? 0 : 1);
