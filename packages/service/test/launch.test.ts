// The one-command launcher (npm start): fixed address, the working copy, and plain errors. Uses a throw-away repo
// with SYNTHETIC data; the real project repository is never started or touched.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchOptions, startStudio, STUDIO_PORT, STUDIO_HOST } from '../src/launch';
import { folderWithoutGit, makeRepo, type TestRepo } from './helpers';
import { TYPES, typesXml } from './api-helpers';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => { while (cleanups.length) await cleanups.pop()!(); });

function rig(): { repo: TestRepo; ui: string; db: string } {
  const repo = makeRepo({ attributes: true, files: { [TYPES]: typesXml() } });
  const dir = mkdtempSync(join(tmpdir(), 'studio-launch-'));
  const ui = join(dir, 'dist'); mkdirSync(ui);
  writeFileSync(join(ui, 'index.html'), '<!doctype html><title>Studio</title><h1>History and backups</h1>');
  cleanups.push(() => { repo.cleanup(); rmSync(dir, { recursive: true, force: true }); });
  return { repo, ui, db: join(dir, 'pending.sqlite') };
}

describe('launcher settings', () => {
  it('uses the fixed address 127.0.0.1:4180, the working copy server-copy and the built UI', () => {
    expect(STUDIO_HOST).toBe('127.0.0.1');
    expect(STUDIO_PORT).toBe(4180);
    const o = launchOptions('/some/project');
    expect(o.host).toBe('127.0.0.1');
    expect(o.port).toBe(4180);
    expect(o.workDir).toBe('server-copy');
    expect(o.repoRoot).toBe('/some/project');
    expect(o.staticDir.replace(/\\/g, '/')).toBe('/some/project/packages/ui/dist');
  });
});

describe('startStudio', () => {
  it('serves the screens and the API from the working copy on one address', async () => {
    const r = rig();
    const s = await startStudio({ ...launchOptions(r.repo.root), staticDir: r.ui, dbPath: r.db, port: 0 });
    cleanups.push(() => s.close());
    const base = `http://127.0.0.1:${s.port}`;
    const page = await fetch(base + '/');
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('History and backups');
    const h = await fetch(base + '/api/health');
    expect(await h.json()).toEqual({ ok: true });
    const w = await (await fetch(base + '/api/workspace')).json() as { workDir: string };
    expect(w.workDir).toBe('server-copy');
  });
  it('says plainly that the screens are not built when the UI folder is missing', async () => {
    const r = rig();
    await expect(startStudio({ ...launchOptions(r.repo.root), staticDir: join(r.repo.root, 'nope'), dbPath: r.db, port: 0 }))
      .rejects.toThrow(/screens have not been built/i);
  });
  it('says plainly when the project folder is not a Git working copy', async () => {
    const r = rig();
    const plain = folderWithoutGit();
    cleanups.push(() => rmSync(plain, { recursive: true, force: true }));
    await expect(startStudio({ ...launchOptions(plain), staticDir: r.ui, dbPath: r.db, port: 0 }))
      .rejects.toThrow(/not a Git working copy/i);
  });
  it('does not say so when Git only gave no answer (F-521)', async () => {
    const r = rig(); const path = process.env.PATH; process.env.PATH = ''; // Git cannot start
    try { await expect(startStudio({ ...launchOptions(r.repo.root), staticDir: r.ui, dbPath: r.db, port: 0 })).rejects.toThrow(/^Git gave no answer\. Try again\. Is Git for Windows installed\?$/); } finally { process.env.PATH = path; }
  });
  it('says plainly when the port is already in use, and names the port', async () => {
    const r = rig();
    const blocker = createServer();
    await new Promise<void>((res) => blocker.listen(0, '127.0.0.1', res));
    cleanups.push(() => new Promise<void>((res) => blocker.close(() => res())));
    const port = (blocker.address() as { port: number }).port;
    await expect(startStudio({ ...launchOptions(r.repo.root), staticDir: r.ui, dbPath: r.db, port }))
      .rejects.toThrow(new RegExp(`port ${port} is already in use`, 'i'));
  });
});

describe('npm start wiring', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { scripts: Record<string, string>; dependencies?: unknown; devDependencies: Record<string, string> };
  it('has one start command that works the same on Windows PowerShell (plain node, no shell syntax)', () => {
    expect(pkg.scripts.start).toBe('node scripts/start.mjs');
    expect(existsSync(join(root, 'scripts', 'start.mjs'))).toBe(true);
    expect(pkg.scripts.start).not.toMatch(/&&|;|\||\$|\bsh\b|\bbash\b|\brm\b|\bcp\b/);
  });
  it('adds no runtime dependency at the project root', () => { expect(pkg.dependencies).toBeUndefined(); });
  it('records every dev tool in the licence list', () => {
    const licences = readFileSync(join(root, 'docs', 'records', 'dependency-licences.md'), 'utf8');
    for (const name of Object.keys(pkg.devDependencies)) expect(licences, name).toContain(`| ${name} |`);
  });
});
