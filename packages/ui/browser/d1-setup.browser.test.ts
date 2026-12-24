// Block 4 D1: the first-start page in real Chromium at 2560 x 1440, against the real first-start service, with a pretend program folder and a data folder in the
// system temp folder (never D:\ and never the project). The page makes the folder; SYNTHETIC server files are copied in (as the owner would, by hand); "I've copied
// them" saves the starting point, and the main service takes over on the same port, as the launcher does. Screenshots go to $STUDIO_SHOTS.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startSetupService } from '../../service/src/setup/setup-service';
import { startService } from '../../service/src/index';

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const put = (root: string, rel: string, text: string) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), text); };

describe.skipIf(!existsSync(join(dist, 'index.html')))('D1: the first-start page, in Chromium at 2560 x 1440', () => {
  let browser: any; let page: any; let base: string; let project: string; let data: string; let port = 0;
  const closers: (() => Promise<void>)[] = []; const problems: string[] = [];
  const fits = () => page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    base = mkdtempSync(join(tmpdir(), 'studio-d1b-')); project = join(base, 'program'); data = join(base, 'DayZ-Studio-Data'); mkdirSync(project);
    const setup = await startSetupService({ projectRoot: project, staticDir: dist, port: 0, env: {}, onReady: (d) => {
      void setup.close().then(async () => { const svc = await startService({ repoRoot: d, workDir: 'server-copy', dbPath: ':memory:', port, staticDir: dist }); closers.push(() => svc.close()); });
    } });
    port = setup.port; closers.push(() => setup.close());
    browser = await chromium.launch();
    page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
    page.on('console', (m: any) => { if (m.type() === 'error' && !/503|Service Unavailable/.test(m.text())) problems.push(m.text()); });
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
  });
  afterAll(async () => { await page?.close(); await browser?.close(); for (const c of closers.reverse()) await c().catch(() => {}); await rm(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

  it('shows the page and fits the screen; Use another folder; Make the folder makes it', async () => {
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.getByTestId('setup').waitFor();
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await page.screenshot({ path: join(shots, 'd1-1-first-start.png') });
    await page.getByRole('button', { name: 'Use another folder' }).click();
    await page.getByLabel('Data folder').fill(data);
    await page.getByRole('button', { name: 'Make the folder' }).click();
    await page.getByTestId('setup-made').waitFor();
    expect(existsSync(join(data, '.git'))).toBe(true);
    expect(existsSync(join(data, 'server-copy', 'mods'))).toBe(true);
  });

  it('I\'ve copied them: with nothing there it says so; with the files there it lists them, saves them and opens Studio', async () => {
    await page.getByRole('button', { name: "I've copied them" }).click();
    expect(await page.getByTestId('setup-found').textContent()).toMatch(/Nothing has been copied into server-copy yet/);
    put(data, 'server-copy/mpmissions/empty.deerisle/db/types.xml', '<types>\r\n  <type name="Apple">\r\n    <nominal>10</nominal>\r\n    <min>6</min>\r\n  </type>\r\n</types>\r\n');
    put(data, 'server-copy/mods/DayZ-Expansion-Bundle/traderzones/World.json', '{\n    "m_Version": 6\n}');
    // the page reloads into Studio as soon as the main service answers; a screenshot taken during that reload hangs, so hold the answer back until it is taken
    await page.route('**/api/health', (r: any) => r.fulfill({ json: { ok: true, setup: true } }));
    await page.getByRole('button', { name: "I've copied them" }).click();
    await page.getByTestId('setup-ready').waitFor();
    expect(await page.getByTestId('setup-found').textContent()).toMatch(/Mission empty\.deerisle: 1 file, with db\\types\.xml/);
    await page.screenshot({ path: join(shots, 'd1-2-saved.png') });
    await page.unroute('**/api/health');
    await page.getByRole('heading', { name: 'Proposals' }).waitFor({ timeout: 20000 }); // the page reloads into Studio
    expect(execFileSync('git', ['log', '--format=%s'], { cwd: data, encoding: 'utf8' }).trim()).toBe('Studio starting point: 2 server files copied in by hand');
    expect(problems).toEqual([]);
  });
});
