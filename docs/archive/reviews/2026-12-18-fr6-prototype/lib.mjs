import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync, rmSync, mkdtempSync, writeFileSync, mkdirSync, chmodSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';

export const g = (cwd, args, o = {}) => {
  const r = spawnSync('git', args, { cwd, env: { ...process.env, ...(o.env || {}) }, input: o.input, encoding: 'utf8' });
  if (r.status !== 0 && !o.allowFail) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return o.raw ? r : r.stdout;
};
export const sha = (p) => (existsSync(p) ? createHash('sha256').update(readFileSync(p)).digest('hex') : 'ABSENT');

// entry of a path in a tree-ish / index: "mode oid" or null
const lsTree = (cwd, rev, path) => { const o = g(cwd, ['ls-tree', '-z', rev, '--', path]).split('\0')[0]; if (!o) return null; const [m, , rest] = o.split(' '); return `${m} ${rest.split('\t')[0]}`; };
const lsIndex = (cwd, path) => { const o = g(cwd, ['ls-files', '-s', '-z', '--', path]).split('\0').filter(Boolean); return o.map((l) => { const [m, oid, st] = l.split(/[ \t]/); return { entry: `${m} ${oid}`, stage: st, path: l.split('\t')[1] }; }); };

// The prototype. `paths` = managed paths whose working-tree state is the new state (add/modify/delete).
// hooks: failure injection by step name.
export function commitPrivate(repo, { paths, message, fail = {} }) {
  const gitDir = g(repo, ['rev-parse', '--absolute-git-dir']).trim();
  const priv = join(gitDir, `studio-index-${process.pid}-${Date.now()}`);
  const env = { GIT_INDEX_FILE: priv };
  const step = (n) => { if (fail[n]) throw new Error(`injected failure at ${n}`); };
  let oldHead;
  const out = { reconciled: [], left: [] };
  try {
    oldHead = g(repo, ['rev-parse', '--verify', 'HEAD']).trim();
    step('read-tree');
    g(repo, ['read-tree', oldHead], { env });
    step('add');
    g(repo, ['add', '-A', '--no-warn-embedded-repo', '--', ...paths.map((p) => `:(literal)${p}`)], { env });
    step('write-tree');
    const tree = g(repo, ['write-tree'], { env }).trim();
    step('commit-tree');
    const made = g(repo, ['commit-tree', tree, '-p', oldHead, '-m', message]).trim();
    step('update-ref');
    g(repo, ['update-ref', '-m', 'studio', 'HEAD', made, oldHead]); // compare-and-swap
    out.made = made; out.oldHead = oldHead;
  } finally { rmSync(priv, { force: true }); }
  step('before-reconcile');
  reconcile(repo, out.oldHead, out.made, paths, out, fail);
  return out;
}

// Idempotent: only touches a path whose real-index entry equals the OLD head's entry (or is absent where old head had none).
export function reconcile(repo, oldHead, made, paths, out = { reconciled: [], left: [] }, fail = {}) {
  const gitDir = g(repo, ['rev-parse', '--absolute-git-dir']).trim();
  if (!existsSync(join(gitDir, 'index'))) { out.left.push(...paths); out.note = 'no index file; not touched'; return out; }
  const lines = [];
  for (const p of paths) {
    const cur = lsIndex(repo, p);
    const was = lsTree(repo, oldHead, p), now = lsTree(repo, made, p);
    if (cur.some((c) => c.stage !== '0')) { out.left.push(p); continue; }
    // descendants / ancestors in index must also be absent or equal old head's
    const below = g(repo, ['ls-files', '-z', '--', `${p}/`]).split('\0').filter(Boolean);
    const belowOld = g(repo, ['ls-tree', '-r', '-z', '--name-only', oldHead, '--', `${p}/`]).split('\0').filter(Boolean);
    if (below.sort().join() !== belowOld.sort().join()) { out.left.push(p); continue; }
    const mine = cur.length === 0 ? null : cur.length === 1 && cur[0].path === p ? cur[0].entry : 'other';
    if (mine === 'other' || mine !== was) { out.left.push(p); continue; }
    if (now === was) { out.reconciled.push(p); continue; }
    lines.push(now === null ? `0 ${'0'.repeat(40)}\t${p}` : `${now.replace(' ', ' ')}\t${p}`.replace(/^(\d+) ([0-9a-f]+)\t/, '$1 $2\t'));
    out.reconciled.push(p);
  }
  if (lines.length) {
    step_(fail, 'update-index');
    const input = lines.map((l) => (l.startsWith('0 ') ? `0 ${'0'.repeat(40)}\t${l.split('\t')[1]}` : l)).join('\n') + '\n';
    g(repo, ['update-index', '--index-info'], { input }); // takes index.lock; all-or-nothing
  }
  return out;
}
const step_ = (fail, n) => { if (fail[n]) throw new Error(`injected failure at ${n}`); };
export { lsTree, lsIndex };
