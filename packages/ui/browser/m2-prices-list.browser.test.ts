// Milestone 2, Goal 5, line 1 in real Chromium at 2560 x 1440 against the real service, on SYNTHETIC files and a MADE-UP list. "BRAZZ & BLOOD's site" is a small server in this test: the real one is
// never asked. Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { typesXml, TYPES } from '../../service/test/api-helpers';
import { makeRepo, type TestRepo } from '../../service/test/helpers';
import { startService, type RunningService } from '../../service/src/index';

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const demo = JSON.stringify({
  meta: { madeBy: 'Made-up list', date: '2026-12-18' }, mods: ['Game'], cats: ['Things'], fields: ['Rounds'], prices: { demorifle: [900, 1000, 41, 1] },
  items: [{ c: 0, m: 0, k: 'DemoRifle', n: 'Demo Rifle', s: {} }, { c: 0, m: 0, k: 'DemoHat', n: 'Demo Hat', s: {} }],
});

describe.skipIf(!existsSync(join(dist, 'index.html')))("Goal 5: BRAZZ & BLOOD's list in Chromium at 2560 x 1440", () => {
  let browser: any; let repo: TestRepo; let svc: RunningService; let page: any; let site: Server; let up = true; let slow = 0; const problems: string[] = [];
  const fits = () => page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
  const file = () => join(repo.root, 'studio', 'item-list.json');
  /** The menu opens "Loot on the map"; the button beside it opens this page. */ const toPrices = async () => { await page.getByRole('link', { name: 'Suggestions' }).click(); await page.getByRole('button', { name: /^Trader prices/ }).click(); };
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    site = createServer((_q, r) => { setTimeout(() => { if (up) r.end(demo); else r.destroy(); }, slow); });
    await new Promise<void>((r) => { site.listen(0, '127.0.0.1', r); });
    browser = await chromium.launch();
    repo = makeRepo({ attributes: true, files: { [TYPES]: typesXml(), [TYPES.replace('db/types.xml', 'cfglimitsdefinition.xml')]: '<lists><categories><category name="weapons"/></categories><usageflags/><valueflags><value name="Tier1"/></valueflags></lists>\n' } });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', port: 0, staticDir: dist, itemListPath: file(), itemListUrl: `http://127.0.0.1:${(site.address() as AddressInfo).port}/data.json`, now: () => new Date('2026-12-25T12:00:00') });
    page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(30000);
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
  });
  afterAll(async () => { await page?.close(); await svc?.close(); await repo?.removeWhenFree(); await browser?.close(); site?.closeAllConnections(); site?.close(); });

  it('from the menu: no list yet, and one press of the button brings it with its date and credit', async () => {
    await page.goto(`http://127.0.0.1:${svc.port}/#/proposals`);
    await toPrices();
    await page.getByTestId('no-list').waitFor(); expect(existsSync(file())).toBe(false);
    expect(await fits()).toEqual({ w: 2560, h: 1440 }); await page.screenshot({ path: join(shots, 'm2-prices-1-no-list.png') });
    await page.getByRole('button', { name: 'Fetch the newest list' }).click();
    await page.getByTestId('list-credit').waitFor();
    expect(await page.getByTestId('list-credit').innerText()).toBe("brazzblood's list of 18 December 2026\nby BRAZZ & BLOOD, kept on this PC only");
    expect(readFileSync(file(), 'utf8')).toBe(demo); expect(repo.git('status', '--porcelain', '--', 'server-copy')).toBe('');
    expect(await fits()).toEqual({ w: 2560, h: 1440 }); await page.screenshot({ path: join(shots, 'm2-prices-2-fetched.png') });
  });
  it('going to another screen while it is fetched, and back, again and again: it still says how it ended', async () => {
    slow = 8000; await page.getByRole('button', { name: 'Fetch the newest list' }).click();
    for (let i = 0; i < 6; i++) { // more often than the browser has connections to Studio
      await page.getByRole('link', { name: 'Mods' }).click(); await page.getByRole('heading', { level: 1, name: 'Mods' }).waitFor();
      await toPrices(); await page.getByRole('button', { name: 'Fetching…' }).waitFor();
    }
    await page.getByText('Their list has not changed').waitFor(); slow = 0;
  });
  it('their site is down: the list of before stays, also after opening the page again, and its age is said', async () => {
    up = false; await page.getByRole('button', { name: 'Fetch the newest list' }).click();
    expect(await page.getByRole('alert').innerText()).toMatch(/could not be reached[^]*of 18 December 2026, which is 7 days old\.$/);
    expect(await fits()).toEqual({ w: 2560, h: 1440 }); await page.screenshot({ path: join(shots, 'm2-prices-3-site-down.png') });
    await page.reload(); await page.getByTestId('list-credit').waitFor(); expect(await page.getByTestId('list-credit').getAttribute('title')).toContain('7 days old');
    expect(readFileSync(file(), 'utf8')).toBe(demo); expect(problems).toEqual([]);
  });
});
