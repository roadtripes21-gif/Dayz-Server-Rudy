// Step C2: repeatable timing of the service on a copy of the real working copy (about 411 files), 250 types proposals and 30 batches.
// Run from the project folder:   npx tsx packages/service/test/perf/measure.ts [--proposals 250] [--batches 30] [--out result.json]
// Everything happens in a throw-away folder under the system temp folder. The real server-copy/ is only READ (copied); no real repository, the facts
// database or the live server is touched. Besides the timings it prints a digest of the RESULTS (verify results, history statuses, approve
// decisions, effective values), so a run before and a run after a speed change can be compared: the digests must be equal.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, rmSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { makeGitConfigDir } from '../gitcfg';
import { ownerFetch } from '../seen';

const arg = (name: string, d: string) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1]! : d; };
const PROPOSALS = Number(arg('proposals', '250'));
const BATCHES = Number(arg('batches', '30'));
const OUT = arg('out', '');
const REAL = resolve(fileURLToPath(new URL('../../../../', import.meta.url)), 'server-copy');
const TYPES = 'server-copy/mpmissions/empty.deerisle/db/types.xml';
const FIXED = new Date('2026-12-17T10:00:00.000Z');

// the owner's own Git settings are not read (same isolation as the tests)
const gitcfg = makeGitConfigDir(tmpdir());
Object.assign(process.env, { GIT_CONFIG_GLOBAL: gitcfg.config, GIT_CONFIG_NOSYSTEM: '1', HOME: gitcfg.home, XDG_CONFIG_HOME: gitcfg.home, USERPROFILE: gitcfg.home });
Object.assign(process.env, { GIT_AUTHOR_NAME: 'Perf', GIT_AUTHOR_EMAIL: 'perf@example.invalid', GIT_COMMITTER_NAME: 'Perf', GIT_COMMITTER_EMAIL: 'perf@example.invalid' });

const { startService, readLedger, computeStatuses, effectiveValue } = await import('../../src/index');

const root = mkdtempSync(join(tmpdir(), 'studio-perf-'));
const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const countFiles = (d: string): number => readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? countFiles(join(d, e.name)) : 1), 0);

const times: Record<string, number | string> = {};
const timed = async <T>(label: string, fn: () => Promise<T> | T): Promise<T> => {
  const t0 = performance.now(); const r = await fn(); times[label] = Math.round(performance.now() - t0); console.log(`${label}: ${times[label]} ms`); return r;
};

let svc: Awaited<ReturnType<typeof startService>> | undefined;
const dbDir = mkdtempSync(join(tmpdir(), 'studio-perf-db-'));
try {
  cpSync(REAL, join(root, 'server-copy'), { recursive: true });
  const files = countFiles(join(root, 'server-copy'));
  const bytes = (function size(d: string): number { return readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(join(d, e.name)) : statSync(join(d, e.name)).size), 0); })(join(root, 'server-copy'));
  writeFileSync(join(root, '.gitattributes'), 'server-copy/** -text\n');
  writeFileSync(join(root, 'README.md'), 'perf fixture\n');
  git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-q', '-m', 'initial');
  console.log(`fixture: ${files} files, ${(bytes / 1e6).toFixed(1)} MB, in ${root}`);
  times.files = files;

  svc = await startService({ repoRoot: root, workDir: 'server-copy', dbPath: join(dbDir, 'pending.sqlite'), port: 0, now: () => FIXED });
  const base = `http://127.0.0.1:${svc.port}`;
  const call = async (method: string, p: string, body?: unknown) => {
    const r = await ownerFetch(base + p, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    return { status: r.status, body: text ? JSON.parse(text) : null };
  };
  const results: Record<string, unknown> = {};

  // candidates: editable types entries
  const typesList = (await call('GET', `/api/types?file=${encodeURIComponent(TYPES)}`)).body;
  const cand = (typesList.entries as { name: string; nominal: number | null; min: number | null; locked: string | null }[]).filter((e) => !e.locked && e.nominal && e.min && e.nominal < 900);
  if (cand.length < PROPOSALS + 1 + 8 * BATCHES) throw new Error(`only ${cand.length} editable entries, need ${PROPOSALS + 1 + 8 * BATCHES}`);
  const create = async (e: (typeof cand)[number]) => (await call('POST', '/api/proposals', { kind: 'types', file: TYPES, name: e.name, nominal: e.nominal! + 1 })).body.id as string;

  // 1. one-edit apply and the snapshot verify, as the owner sees them
  const one = await create(cand[0]!);
  await call('POST', `/api/proposals/${one}/approve`, {});
  const b1 = await timed('apply one edit (B-0001)', () => call('POST', '/api/batches', { proposalIds: [one], summary: 'one edit' }));
  results.b1 = [b1.status, b1.body.batch, b1.body.snapshotsVerified];
  const v1 = await timed('GET /api/snapshots/verify (B-0001)', () => call('GET', '/api/snapshots/verify?batch=B-0001'));
  results.verify1 = [v1.status, v1.body.ok, v1.body.before, v1.body.after];

  // 2. many pending proposals
  const ids: string[] = [];
  const createMs: number[] = [];
  for (let i = 0; i < PROPOSALS; i++) { const t0 = performance.now(); ids.push(await create(cand[i + 1]!)); createMs.push(performance.now() - t0); }
  times[`create ${PROPOSALS} proposals, total`] = Math.round(createMs.reduce((a, b) => a + b, 0));
  times['create, first / last (ms)'] = `${Math.round(createMs[0]!)} / ${Math.round(createMs[createMs.length - 1]!)}`;
  console.log(`create ${PROPOSALS}: total ${times[`create ${PROPOSALS} proposals, total`]} ms, first/last ${times['create, first / last (ms)']}`);
  const list = await timed(`GET /api/proposals (${PROPOSALS} pending)`, () => call('GET', '/api/proposals'));
  results.listPending = list.body.proposals.map((p: any) => [p.id, p.status, p.conflictsWith]);
  const approveMs: number[] = []; const decisions: unknown[] = [];
  for (const id of ids) { const t0 = performance.now(); const r = await call('POST', `/api/proposals/${id}/approve`, {}); approveMs.push(performance.now() - t0); decisions.push([id, r.status, r.body?.error?.code ?? r.body?.status]); }
  times[`approve ${PROPOSALS} proposals, total`] = Math.round(approveMs.reduce((a, b) => a + b, 0));
  times['approve, first / last (ms)'] = `${Math.round(approveMs[0]!)} / ${Math.round(approveMs[approveMs.length - 1]!)}`;
  console.log(`approve ${PROPOSALS}: total ${times[`approve ${PROPOSALS} proposals, total`]} ms, first/last ${times['approve, first / last (ms)']}`);
  results.decisions = decisions;

  // 3. all the pending proposals go into one big batch (they were all made against the same file, so only one batch can take them)
  const big1 = await timed(`apply ${PROPOSALS} proposals as one batch`, () => call('POST', '/api/batches', { proposalIds: ids, summary: 'many' }));
  const applied: unknown[] = [[big1.status, big1.body.batch, big1.body.snapshotsVerified, ids.length]];
  // 4. the rest of the 30 batches: a few fresh proposals each (made, approved, applied)
  const nBatches = Math.max(0, BATCHES - 2); const applyMs: number[] = []; let at = PROPOSALS + 1; const PER = 8;
  for (let b = 0; b < nBatches; b++) {
    const mine: string[] = [];
    for (let k = 0; k < PER; k++) { const id = await create(cand[at++]!); await call('POST', `/api/proposals/${id}/approve`, {}); mine.push(id); }
    const t0 = performance.now(); const r = await call('POST', '/api/batches', { proposalIds: mine, summary: `batch ${b + 3}` }); applyMs.push(performance.now() - t0);
    applied.push([r.status, r.body.batch, r.body.snapshotsVerified, PER]);
  }
  results.applied = applied;
  times[`apply ${nBatches} small batches (${PER} edits each), total`] = Math.round(applyMs.reduce((a, b) => a + b, 0));
  times['apply small batch, average (ms)'] = Math.round(applyMs.reduce((a, b) => a + b, 0) / Math.max(1, applyMs.length));
  times['apply small batch, first / last (ms)'] = `${Math.round(applyMs[0] ?? 0)} / ${Math.round(applyMs[applyMs.length - 1] ?? 0)}`;
  console.log(`apply ${nBatches} small batches: avg ${times['apply small batch, average (ms)']} ms, first/last ${times['apply small batch, first / last (ms)']}`);

  // 5. history, verify, rollback with 30 batches behind it
  const h0 = await timed(`GET /api/history (${BATCHES} batches)`, () => call('GET', '/api/history'));
  const v30 = await timed(`GET /api/snapshots/verify (B-${String(BATCHES).padStart(4, '0')})`, () => call('GET', `/api/snapshots/verify?batch=B-${String(BATCHES).padStart(4, '0')}`));
  const target = `studio/B-${String(Math.floor(BATCHES / 2)).padStart(4, '0')}-after`;
  const pv = await timed('POST /api/rollbacks/preview (half way back)', () => call('POST', '/api/rollbacks/preview', { target }));
  const rb = await timed('POST /api/rollbacks (half way back)', () => call('POST', '/api/rollbacks', { target }));
  const h1 = await timed('GET /api/history (after the rollback)', () => call('GET', '/api/history'));
  const listAfter = await timed('GET /api/proposals (all applied)', () => call('GET', '/api/proposals'));

  // 6. the status computation alone, on a ledger of 30 batches x 2000 entries with rollbacks in the middle (F-173)
  const big = {
    batches: Array.from({ length: 30 }, (_, b) => ({
      batch: `B-${String(b + 1).padStart(4, '0')}`, createdAt: 'x', summary: 's', files: [], tags: { before: 'a', after: 'b' },
      entries: Array.from({ length: 2000 }, (_, e) => ({ batch: `B-${String(b + 1).padStart(4, '0')}`, path: `f${e % 5}.xml`, item: `i${(b * 31 + e * 7) % 2600}`, field: e % 2 ? 'nominal' : 'min', oldValue: '1', newValue: '2', proposal: 'P-1', source: 'manual' as const })),
    })),
    rollbacks: [], inEffect: Array.from({ length: 30 }, (_, i) => `B-${String(i + 1).padStart(4, '0')}`).filter((_, i) => i % 5 !== 3),
  };
  const st = await timed('computeStatuses, 30 batches x 2000 entries', () => computeStatuses(big as never));

  // results digest
  const order = git('rev-list', '--reverse', 'HEAD').trim().split('\n');
  const ledger = readLedger(root);
  const hist = (h: any) => ({ batches: h.body.batches, rollbacks: h.body.rollbacks.map((r: any) => ({ ...r, targetCommit: order.indexOf(r.targetCommit) })), entries: h.body.entries.map((e: any) => [e.batch, e.path, e.item, e.field, e.newValue, e.status]), snapshots: h.body.snapshots.map((s: any) => [s.tag, order.indexOf(s.commit)]) });
  results.history0 = hist(h0); results.history1 = hist(h1);
  results.verify30 = [v30.status, v30.body.ok, v30.body.before, v30.body.after];
  results.preview = pv.body; results.rollback = [rb.status, rb.body.id, rb.body.undoneBatches, rb.body.restoreVerified];
  results.listAfter = listAfter.body.proposals.map((p: any) => [p.id, p.status, p.batch, p.conflictsWith]);
  results.statusesDigest = createHash('sha256').update(JSON.stringify(st.map((r) => [r.entry.batch, r.entry.item, r.entry.field, r.status]))).digest('hex').slice(0, 16);
  results.effective = ledger.batches.flatMap((b) => b.entries.map((e) => [e.path, e.item, e.field])).slice(0, 400).map(([p, i, f]) => effectiveValue(ledger, p!, i!, f!) ?? null);
  const digest = createHash('sha256').update(JSON.stringify(results)).digest('hex').slice(0, 16);
  console.log(`\nRESULTS DIGEST: ${digest}  (must be equal before and after a speed change)`);
  times['results digest'] = digest;
  if (OUT) writeFileSync(OUT, JSON.stringify({ times, digest, results }, null, 1));
  console.log('\n| Step | ms |\n|---|---|\n' + Object.entries(times).map(([k, v]) => `| ${k} | ${v} |`).join('\n'));
} finally {
  await svc?.close();
  // block 4 W1 (C2b pre-mortem 1): each folder is removed on its own, with retries, so one that Windows holds (a scanner) neither stops the others nor hides the real error
  const gone = (dir: string) => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch (e) { console.warn(`Could not remove ${dir}: ${(e as Error).message}`); } };
  gone(dbDir); // F-237: the pending-proposals database folder, after the service has closed it
  gone(root);
  gone(gitcfg.dir);
}
