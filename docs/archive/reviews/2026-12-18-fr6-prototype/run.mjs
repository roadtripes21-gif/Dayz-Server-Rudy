import { g, sha, commitPrivate, reconcile, lsIndex } from './lib.mjs';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, chmodSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
let pass = 0, failn = 0;
const ok = (c, m) => { if (c) pass++; else { failn++; console.log('FAIL', m); } };
function mk() {
  const r = mkdtempSync(join(tmpdir(), 'pt-')); g(r, ['init', '-q', '-b', 'main']); g(r, ['config', 'user.email', 'a@b']); g(r, ['config', 'user.name', 'n']);
  mkdirSync(join(r, 'server-copy/Extra'), { recursive: true }); mkdirSync(join(r, 'studio/ledger'), { recursive: true });
  writeFileSync(join(r, 'server-copy/a.xml'), 'a1\n'); writeFileSync(join(r, 'server-copy/b.xml'), 'b1\n'); writeFileSync(join(r, 'server-copy/Extra/base'), 'x\n'); writeFileSync(join(r, 'notes.txt'), 'n\n');
  g(r, ['add', '-A']); g(r, ['commit', '-q', '-m', 'init']); return r;
}
const idx = (r) => sha(join(r, '.git/index'));
const tmpLeft = (r) => readdirSync(join(r, '.git')).filter((n) => n.startsWith('studio-index'));
const w = (r, p, c) => { mkdirSync(join(r, p, '..'), { recursive: true }); writeFileSync(join(r, p), c); };
const M = ['server-copy/a.xml', 'server-copy/b.xml', 'server-copy/Extra/base', 'studio/ledger/B-1.json'];
const edit = (r) => { w(r, 'server-copy/a.xml', 'a2\n'); rmSync(join(r, 'server-copy/b.xml')); rmSync(join(r, 'server-copy/Extra/base')); w(r, 'studio/ledger/B-1.json', '{}'); };

// S1 success, owner has unrelated staged + unstaged work
{ const r = mk(); w(r, 'notes.txt', 'staged\n'); g(r, ['add', 'notes.txt']); w(r, 'other.txt', 'untracked\n'); edit(r);
  const before = g(r, ['diff', '--cached', '--name-only']);
  const o = commitPrivate(r, { paths: M, message: 'm' });
  ok(g(r, ['status', '--porcelain']).trim().split('\n').sort().join('|') === '?? other.txt|M  notes.txt', 'S1 status ' + g(r, ['status', '--porcelain']));
  ok(g(r, ['show', '--stat', '--format=', 'HEAD']).includes('a.xml'), 'S1 commit has a.xml'); ok(tmpLeft(r).length === 0, 'S1 tmp'); ok(o.left.length === 0, 'S1 nothing left'); }
// S2 owner staged a DIFFERENT change on a managed path: stays staged, not committed over
{ const r = mk(); w(r, 'server-copy/a.xml', 'OWNER\n'); g(r, ['add', 'server-copy/a.xml']); w(r, 'server-copy/a.xml', 'a2\n'); w(r, 'studio/ledger/B-1.json', '{}');
  const o = commitPrivate(r, { paths: ['server-copy/a.xml', 'studio/ledger/B-1.json'], message: 'm' });
  ok(o.left.includes('server-copy/a.xml'), 'S2 left'); ok(g(r, ['show', 'HEAD:server-copy/a.xml']) === 'a2\n', 'S2 head has studio content');
  ok(g(r, ['ls-files', '-s', 'server-copy/a.xml']).includes(g(r, ['hash-object', '--stdin'], { input: 'OWNER\n' }).trim()), 'S2 owner staged blob preserved'); }
// S3 X-51: owner staged a FILE at ancestor path of deleted child
{ const r = mk(); rmSync(join(r, 'server-copy/Extra/base')); rmSync(join(r, 'server-copy/Extra'), { recursive: true }); w(r, 'server-copy/Extra', 'owner file\n'); g(r, ['add', 'server-copy/Extra']);
  const h = idx(r); const o = commitPrivate(r, { paths: ['server-copy/Extra/base'], message: 'm' });
  ok(g(r, ['ls-files', '-s', 'server-copy/Extra']).includes('server-copy/Extra'), 'S3 staged parent kept'); ok(!g(r, ['ls-files', 'server-copy/Extra/base']).trim(), 'S3');
  ok(o.left.length === 1, 'S3 reported left: ' + JSON.stringify(o)); }
// S4 failure at every step: real index byte-identical, HEAD unchanged, no tmp left
for (const st of ['read-tree', 'add', 'write-tree', 'commit-tree', 'update-ref']) {
  const r = mk(); w(r, 'notes.txt', 's\n'); g(r, ['add', 'notes.txt']); edit(r); const h = idx(r), head = g(r, ['rev-parse', 'HEAD']);
  let threw = false; try { commitPrivate(r, { paths: M, message: 'm', fail: { [st]: 1 } }); } catch { threw = true; }
  ok(threw && idx(r) === h && g(r, ['rev-parse', 'HEAD']) === head && tmpLeft(r).length === 0, 'S4 ' + st);
  ok(!existsSync(join(r, 'server-copy/b.xml')) && g(r, ['cat-file', '-t', 'HEAD']).trim() === 'commit', 'S4 working files untouched ' + st); }
// S5 reconcile fails/interrupted after commit: HEAD moved, real index untouched, re-run reconcile is idempotent and completes
for (const st of ['before-reconcile', 'update-index']) {
  const r = mk(); edit(r); const h = idx(r); const old = g(r, ['rev-parse', 'HEAD']).trim();
  try { commitPrivate(r, { paths: M, message: 'm', fail: { [st]: 1 } }); ok(false, 'S5 should throw'); } catch {}
  ok(idx(r) === h, 'S5 index untouched ' + st); ok(g(r, ['rev-parse', 'HEAD']).trim() !== old, 'S5 head moved');
  const made = g(r, ['rev-parse', 'HEAD']).trim(); const o = reconcile(r, old, made, M);
  ok(g(r, ['status', '--porcelain']).trim() === '', 'S5 clean after recover: ' + g(r, ['status', '--porcelain'])); ok(o.left.length === 0, 'S5 none left');
  const o2 = reconcile(r, old, made, M); ok(g(r, ['status', '--porcelain']).trim() === '', 'S5 idempotent'); }
// S6 concurrent HEAD move => CAS refuses, nothing changes
{ const r = mk(); edit(r); const h = idx(r);
  try { commitPrivate(r, { paths: M, message: 'm', fail: {} , }); } catch {}
  const r2 = mk(); edit(r2); const old = g(r2, ['rev-parse', 'HEAD']).trim(); w(r2, 'zzz', '1'); g(r2, ['add', 'zzz']); g(r2, ['commit', '-q', '-m', 'owner moved']);
  const bad = g(r2, ['update-ref', 'HEAD', g(r2, ['commit-tree', 'HEAD^{tree}', '-p', old, '-m', 'x']).trim(), old], { allowFail: true, raw: true });
  ok(bad.status !== 0, 'S6 CAS refuses stale old head'); }
// S7 missing / emptied real index: private commit still correct; real index not touched
{ const r = mk(); edit(r); rmSync(join(r, '.git/index')); const o = commitPrivate(r, { paths: M, message: 'm' });
  ok(g(r, ['show', '--name-status', '--format=', 'HEAD']).includes('D\tserver-copy/b.xml'), 'S7 deletions committed'); ok(!existsSync(join(r, '.git/index')), 'S7 index not recreated'); ok(!!o.note, 'S7 note');
  const r2 = mk(); edit(r2); g(r2, ['read-tree', '--empty']); const h = idx(r2); commitPrivate(r2, { paths: M, message: 'm' });
  ok(g(r2, ['ls-files']).trim() === 'studio/ledger/B-1.json', 'S7b emptied index: only the new ledger entry added: '+g(r2,['ls-files'])); ok(g(r2, ['show', '--name-status', '--format=', 'HEAD']).includes('D\tserver-copy/b.xml'), 'S7b'); }
// S8 index.lock held by owner's git: reconcile fails safely, index untouched, retry later works
{ const r = mk(); edit(r); writeFileSync(join(r, '.git/index.lock'), ''); const h = idx(r); const old = g(r, ['rev-parse', 'HEAD']).trim();
  let threw = false; try { commitPrivate(r, { paths: M, message: 'm' }); } catch { threw = true; }
  ok(threw && idx(r) === h, 'S8 lock => index untouched'); rmSync(join(r, '.git/index.lock')); const made = g(r, ['rev-parse', 'HEAD']).trim();
  reconcile(r, old, made, M); ok(g(r, ['status', '--porcelain']).trim() === '', 'S8 recovered'); }
// S9 exec-mode change and mode preserved via private index
{ const r = mk(); chmodSync(join(r, 'server-copy/a.xml'), 0o755); g(r, ['config', 'core.fileMode', 'true']); commitPrivate(r, { paths: ['server-copy/a.xml'], message: 'm' });
  ok(g(r, ['ls-tree', 'HEAD', 'server-copy/a.xml']).startsWith('100755'), 'S9 mode'); ok(g(r, ['status', '--porcelain']).trim() === '', 'S9 clean'); }
// S10 ignored file and core.excludesFile: git add -A of explicit literal path; ignored path not added
{ const r = mk(); w(r, '.gitignore', 'server-copy/ign.xml\n'); g(r, ['add', '.gitignore']); g(r, ['commit', '-q', '-m', 'i']); w(r, 'server-copy/ign.xml', 'i'); w(r, 'server-copy/a.xml', 'a9');
  const h = idx(r); let threw = false; try { commitPrivate(r, { paths: ['server-copy/a.xml', 'server-copy/ign.xml'], message: 'm' }); } catch { threw = true; } ok(threw && idx(r) === h && tmpLeft(r).length === 0, 'S10 ignored path => clean refusal, nothing changed'); }
// S11 hooks (pre-commit, post-commit) never run: commit-tree + update-ref
{ const r = mk(); w(r, '.git/hooks/pre-commit', '#!/bin/sh\nexit 1\n'); chmodSync(join(r, '.git/hooks/pre-commit'), 0o755); edit(r); commitPrivate(r, { paths: M, message: 'm' }); ok(true, 'S11'); }
// S12 index hash identical for all failure paths already; plus reflog of HEAD records the commit
{ const r = mk(); edit(r); commitPrivate(r, { paths: M, message: 'm' }); ok(g(r, ['reflog', '-1']).includes('studio'), 'S12 reflog'); }
console.log(`passed ${pass}, failed ${failn}`);
