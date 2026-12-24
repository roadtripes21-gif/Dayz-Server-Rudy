// V1 (Mods health) in real Chromium at 2560 x 1440 against the real service, on COPIES of the real server-copy/ files plus three SYNTHETIC mod folders, in a
// throw-away Git repo: the project repository is never written. Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRepo, type TestRepo } from '../../service/test/helpers';
import { startService, type RunningService } from '../../service/src/index';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../../../', import.meta.url));
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');

describe.skipIf(!existsSync(join(dist, 'index.html')) || !existsSync(join(root, 'server-copy/mods')))('V1: the Mods screen in Chromium at 2560 x 1440', () => {
  let browser: any; let repo: TestRepo; let svc: RunningService; let page: any; const problems: string[] = [];
  const fits = () => page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    browser = await chromium.launch();
    repo = makeRepo({ attributes: true, files: { 'server-copy/mods/Demo Notes Only/notes.txt': 'x', 'server-copy/mods/Demo Broken/Settings.json': '{\n  "a": 1\n  "b": 2\n}' } });
    cpSync(join(root, 'server-copy'), join(repo.root, 'server-copy'), { recursive: true });
    mkdirSync(join(repo.root, 'server-copy/mods/Demo Empty Mod'));
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0, staticDir: dist });
    page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(30000);
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
  });
  afterAll(async () => { await page?.close(); await svc?.close(); await repo?.removeWhenFree(); await browser?.close(); });

  it('lists every mod folder, what needs attention first, and fits the screen', async () => {
    const before = repo.git('status', '--porcelain');
    await page.goto(`http://127.0.0.1:${svc.port}/#/proposals`);
    await page.getByRole('link', { name: 'Mods' }).click();
    await page.getByTestId('mod-Demo Empty Mod').waitFor();
    const api: any = await (await fetch(`http://127.0.0.1:${svc.port}/api/mods`)).json();
    expect(await page.getByTestId(/^mod-/).count()).toBe(api.mods.length);
    expect(await page.getByTestId('mod-Demo Notes Only').textContent()).toContain('Not checked');
    expect(await page.getByTestId('mod-Demo Empty Mod').textContent()).toContain('No files');
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await page.screenshot({ path: join(shots, 'v1-1-mods.png') });
    expect(repo.git('status', '--porcelain')).toBe(before);
  });
  it('Show names the file, the line and what is wrong', async () => {
    await page.getByRole('button', { name: 'Show the files of Demo Broken' }).click();
    expect(await page.getByTestId('mod-Demo Broken').getByRole('listitem').textContent()).toBe('Settings.json, line 3: Expected "," or "}".');
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await page.screenshot({ path: join(shots, 'v1-2-open.png') });
    expect(problems).toEqual([]);
  });
});
