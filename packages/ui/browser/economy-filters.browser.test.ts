// Step T2 (DV-058): "Show filters / Hide filters" on Economy in real Chromium at 2560 x 1440, against the real service, on COPIES of the
// real Deer Isle files (a throw-away Git repo; the project repository is never written). A real reload, real localStorage.
// Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRepo, type TestRepo } from '../../service/test/helpers';
import { startService, type RunningService } from '../../service/src/index';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../../../', import.meta.url));
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const MISSION = 'server-copy/mpmissions/empty.deerisle';
const REAL = { types: `${MISSION}/db/types.xml`, limits: `${MISSION}/cfglimitsdefinition.xml`, user: `${MISSION}/cfglimitsdefinitionuser.xml`,
  expansion: 'server-copy/mods/DayZ-Expansion-Bundle/expansion_types.xml' };
const haveReal = Object.values(REAL).every((p) => existsSync(join(root, p)));

let repo: TestRepo; let svc: RunningService; let browser: any; let page: any; const problems: string[] = [];

describe.skipIf(!existsSync(join(dist, 'index.html')) || !haveReal)('Economy filters fold and memory (DV-058) in Chromium at 2560 x 1440', () => {
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    const files: Record<string, Uint8Array> = {};
    for (const p of Object.values(REAL)) files[p] = new Uint8Array(readFileSync(join(root, p)));
    repo = makeRepo({ attributes: true, files });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0, staticDir: dist });
    browser = await chromium.launch();
    page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
    await page.addInitScript(() => { try { localStorage.setItem('studio.economy.mode.v1', 'advanced'); } catch { /* no storage on a blank page */ } }); // E1: these tests are about the item list, which is now the Advanced view
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
  });
  afterAll(async () => { await browser?.close(); await svc?.close(); await repo?.removeWhenFree(); });
  const toggle = () => page.getByRole('button', { name: /^(Show|Hide) filters$/ });
  const summary = () => page.getByTestId('filter-summary');
  const count = async () => Number(/Showing (\d+) of/.exec((await summary().textContent()) ?? '')![1]);
  const loaded = async () => { await page.getByText(/^Showing \d+ of \d+ items/).waitFor(); await page.waitForTimeout(150); };
  /** X-6 (Codex, block 1): every case sets up its own state (nothing remembered, or the choice it needs), so each one runs on its own. */
  const fresh = async (remembered?: Record<string, unknown>) => {
    await page.goto(`http://127.0.0.1:${svc.port}/#/economy`);
    await page.evaluate((m: unknown) => { localStorage.clear(); if (m) localStorage.setItem('studio.economy.filters.v1', JSON.stringify(m)); }, remembered ?? null);
    await page.reload();
    await loaded();
  };
  const tier3Remembered = (open: boolean) => ({ files: { [REAL.types]: { open, group: 'all', tier: 'Tier3', usage: 'All' } } });
  const fits = () => page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));

  it('starts folded: the bar shows Group All, Tier All, Usage All and the count line; Search is visible; the page fits 2560 x 1440', async () => {
    await fresh();
    expect(await toggle().textContent()).toBe('Show filters');
    expect(await toggle().getAttribute('aria-expanded')).toBe('false');
    expect(await page.getByRole('group', { name: 'Tier', exact: true }).count()).toBe(0);
    const text = (await summary().textContent()) ?? '';
    for (const s of ['GroupAll', 'TierAll', 'UsageAll']) expect(text).toContain(s);
    expect(await page.getByRole('searchbox', { name: 'Search items by name' }).isVisible()).toBe(true);
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await page.screenshot({ path: join(shots, 't2-economy-folded.png') });
  });
  it('Show filters opens the rows; a Tier filter narrows the list; after a real reload the choice and the open rows come back', async () => {
    await fresh();
    await toggle().click();
    expect(await toggle().textContent()).toBe('Hide filters');
    await page.screenshot({ path: join(shots, 't2-economy-open.png') });
    const all = await count();
    await page.getByRole('group', { name: 'Tier', exact: true }).getByRole('button', { name: 'Tier3', exact: true }).click();
    const tier3 = await count();
    expect(tier3).toBeLessThan(all);
    await page.screenshot({ path: join(shots, 't2-economy-filter-on.png') });
    await page.reload();
    await loaded();
    expect(await toggle().textContent()).toBe('Hide filters');
    expect(await page.getByRole('group', { name: 'Tier', exact: true }).getByRole('button', { name: 'Tier3', exact: true }).getAttribute('aria-pressed')).toBe('true');
    expect(await count()).toBe(tier3);
  });
  it('folded with a filter on: after a reload it opens by itself', async () => {
    await fresh(tier3Remembered(true));
    await toggle().click();
    expect(await toggle().textContent()).toBe('Show filters');
    expect((await summary().textContent()) ?? '').toContain('TierTier3');
    await page.reload();
    await loaded();
    expect(await toggle().textContent()).toBe('Hide filters');
  });
  it('each types file keeps its own choice', async () => {
    await fresh(tier3Remembered(false));
    await page.getByLabel('Types file').selectOption(REAL.expansion);
    await page.waitForFunction(() => /Showing \d+ of \d+ items/.test(document.body.textContent ?? '') && !document.body.textContent!.includes('TierTier3'));
    await page.waitForTimeout(150);
    expect(await toggle().textContent()).toBe('Show filters');
    await page.getByLabel('Types file').selectOption(REAL.types);
    await page.waitForFunction(() => document.body.textContent!.includes('TierTier3'));
    expect(await toggle().textContent()).toBe('Hide filters');
    expect(problems).toEqual([]);
  });
});
