// For the tests of a Studio that is stopped dead. "Stopped" is played by copying the data folder and Studio's database at an exact moment of a real save or restore, and starting
// Studio on that copy: that is what is on the disk when the process is killed there. SYNTHETIC files only, through the real HTTP service.
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { expect } from 'vitest';
import { TYPES, type Api, type Rig } from './api-helpers';
import { isolatedGitEnv } from './helpers';
import { startService, type RunningService } from '../src/index';
import { ownerFetch } from './seen';
import { step } from './step-mocks';

const places: string[] = []; const started: RunningService[] = [];
export async function cleanUp(): Promise<void> { step.at = null; step.read = null; step.look = null; step.git = null; for (const s of started.splice(0)) await s.close(); for (const d of places.splice(0)) await rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }

export interface Studio { root: string; url: string; get(p: string): Promise<Api>; post(p: string, b?: unknown): Promise<Api>; read(rel: string): string; git(...a: string[]): string; stop(): Promise<void> }
type Asks = Pick<Studio, 'get' | 'post'>;
/** Studio started on a folder as it was left, a moment later: in the same thousandth of a second a file can look newer than the start on Windows, whose clocks are finer. */
export async function startOn(dir: string, staticDir?: string): Promise<Studio> {
  const root = join(dir, 'data'); await new Promise((r) => setTimeout(r, 50));
  const svc = await startService({ repoRoot: root, workDir: 'server-copy', dbPath: join(dir, 'pending.sqlite'), port: 0, staticDir }); started.push(svc);
  const url = `http://127.0.0.1:${svc.port}`;
  return { root, url, ...asks(url), read: (rel) => readFileSync(join(root, rel), 'utf8'), git: (...a) => execFileSync('git', a, { cwd: root, env: isolatedGitEnv(), encoding: 'utf8' }), stop: () => svc.close() };
}
export function asks(base: string): Asks {
  const call = async (method: string, p: string, body?: unknown): Promise<Api> => { const r = await ownerFetch(base + p, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null }; };
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b ?? {}) };
}
/** Everything on the disk now: the data folder with its Git folder, and Studio's database. With the times the files have: a stop does not make them newer, and Studio tells its own lock files from later ones by them too. */
export function photograph(rig: Pick<Rig, 'repo' | 'db'>): string {
  const dir = mkdtempSync(join(tmpdir(), 'studio-stopped-')); places.push(dir);
  cpSync(rig.repo.root, join(dir, 'data'), { recursive: true, preserveTimestamps: true });
  for (const f of readdirSync(dirname(rig.db))) cpSync(join(dirname(rig.db), f), join(dir, f));
  return dir;
}
export interface Shot { name: string; dir: string }
/** What a stop at this moment would leave: every file but Git's stored objects, and the notes in Studio's database. */
function leaves(rig: Rig): string {
  const h = createHash('sha256'); const db = new DatabaseSync(rig.db, { readOnly: true });
  try { h.update(JSON.stringify(db.prepare('SELECT record FROM failed_runs').all())); } finally { db.close(); }
  const walk = (dir: string) => { for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const full = join(dir, e.name); if (e.isDirectory()) { if (e.name !== 'objects' && e.name !== 'logs') walk(full); } else if (e.name !== 'index') h.update(`\0${full}\0`).update(readFileSync(full)); } };
  walk(rig.repo.root); return h.digest('hex');
}
/** Runs `what` and photographs the disk at every step of it that leaves something new, or only at the steps `when` picks. */
export async function stoppedAt(rig: Rig, what: () => Promise<unknown>, when: (name: string) => boolean = () => true): Promise<Shot[]> {
  const shots: Shot[] = []; let last = '';
  step.at = (name) => { if (!when(name)) return; const now = leaves(rig); if (now !== last) { last = now; shots.push({ name, dir: photograph(rig) }); } };
  try { await what(); } finally { step.at = null; }
  return shots;
}

export const nominal = (n: number, name = 'Ratio') => ({ kind: 'types', file: TYPES, name, nominal: n });
/** Made and approved: ready to be saved. */
export async function ready(s: Asks, req: unknown): Promise<string> {
  const p = await s.post('/api/proposals', req); expect(p.status, JSON.stringify(p.body)).toBe(201);
  expect((await s.post(`/api/proposals/${p.body.id}/approve`, { revision: p.body.revision })).status).toBe(200);
  return p.body.id as string;
}
export const save = async (s: Asks, req: unknown): Promise<Api> => s.post('/api/batches', { proposalIds: [await ready(s, req)] });
export const offered = async (s: Asks) => (await s.get('/api/fixes/open')).body.failures as { uid: string; id: string; kind: string; plain: string }[];
/** "Fix this for me": look, then press. */
export async function press(s: Asks, uid: string): Promise<Api> { const pv = await s.post('/api/fixes/preview', { uid }); expect(pv.status, JSON.stringify(pv.body)).toBe(200); expect(pv.body.conflicts).toEqual([]); return s.post('/api/fixes', { uid, token: pv.body.token }); }
export const status = (s: Pick<Studio, 'git'>) => s.git('status', '--porcelain', '--untracked-files=all').trim();
