// Step 7d, F-013, real Chromium at 2560 x 1440 with a real service over COPIES of the real Deer Isle files.
// ACOGOptic is planted with nominal 2000 and min 1500. Run `npx vite build` in packages/ui first.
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
const REAL = { types: `${MISSION}/db/types.xml`, limits: `${MISSION}/cfglimitsdefinition.xml`, user: `${MISSION}/cfglimitsdefinitionuser.xml` };
const haveReal = Object.values(REAL).every((p) => existsSync(join(root, p)));
const bytes = (p: string) => new Uint8Array(readFileSync(join(root, p)));
const planted = () => {
  const text = new TextDecoder().decode(bytes(REAL.types));
  const out = text.replace(/(<type name="ACOGOptic">\s*<nominal>)\d+(<\/nominal>[\s\S]*?<min>)\d+(<\/min>)/, '$12000$21500$3');
  if (out === text) throw new Error('could not plant the values');
  return out;
};

let repo: TestRepo; let svc: RunningService; let browser: any; const problems: string[] = [];
const url = (h = '') => `http://127.0.0.1:${svc.port}/${h}`;
const proposals = async (): Promise<any[]> => (await (await fetch(url('api/proposals'))).json()).proposals;

describe.skipIf(!existsSync(join(dist, 'index.html')) || !haveReal)('F-013 in Chromium (planted nominal 2000, min 1500)', () => {
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    repo = makeRepo({ attributes: true, files: { [REAL.types]: planted(), [REAL.limits]: bytes(REAL.limits), [REAL.user]: bytes(REAL.user) } as any });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0, staticDir: dist });
    browser = await chromium.launch();
  });
  afterAll(async () => { await browser?.close(); await svc?.close(); await repo?.removeWhenFree(); });

  it('type min 1, nominal 40, min back to 1500: Send is off with a clear message, and no refused request is possible; a fixed min then sends', async () => {
    const ctx = await browser.newContext({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.addInitScript(() => { try { localStorage.setItem('studio.economy.mode.v1', 'advanced'); } catch { /* no storage on a blank page */ } }); // E1: these tests are about the item list, which is now the Advanced view
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
    const posts: string[] = [];
    page.on('request', (r: any) => { if (r.method() === 'POST' && r.url().endsWith('/api/proposals')) posts.push(r.postData()); });
    await page.goto(url('#/economy'));
    const row = page.getByTestId('item-ACOGOptic').first(); await row.waitFor();
    const nom = page.getByLabel('Nominal for ACOGOptic', { exact: true }); const min = page.getByLabel('Min for ACOGOptic', { exact: true });
    expect([await nom.inputValue(), await min.inputValue()]).toEqual(['2000', '1500']);
    await min.fill('1'); await nom.fill('40');
    await row.getByText(/Computed min/).first().waitFor();
    await min.fill('1500');
    const send = page.getByRole('button', { name: /^Send/ });
    expect(await send.isDisabled()).toBe(true);
    expect(await row.textContent()).toMatch(/The min \(1500\) is above the 0 to 999 limit and goes with the nominal change/);
    await row.scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(shots, 's04-17-min-over-limit-with-nominal.png') });
    expect(posts).toEqual([]);
    const before = (await proposals()).length;
    await min.fill('30');
    expect(await send.isEnabled()).toBe(true);
    await send.click(); await page.getByTestId('sent-banner').waitFor();
    const made = (await proposals()).slice(before);
    expect(made).toHaveLength(1);
    expect(made[0].request).toEqual({ kind: 'types', file: REAL.types, name: 'ACOGOptic', nominal: 40, min: 30 });
    await ctx.close();
  });

  it('edit only the min of the planted row, and only the nominal, still send; a typed value above 999 is refused', async () => {
    const ctx = await browser.newContext({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.addInitScript(() => { try { localStorage.setItem('studio.economy.mode.v1', 'advanced'); } catch { /* no storage on a blank page */ } }); // E1: these tests are about the item list, which is now the Advanced view
    await page.goto(url('#/economy'));
    const row = page.getByTestId('item-ACOGOptic').first(); await row.waitFor();
    const nom = page.getByLabel('Nominal for ACOGOptic', { exact: true }); const min = page.getByLabel('Min for ACOGOptic', { exact: true });
    const send = page.getByRole('button', { name: /^Send/ });
    let before = (await proposals()).length;
    await min.fill('9'); expect(await send.isEnabled()).toBe(true);
    await send.click(); await page.getByTestId('sent-banner').waitFor();
    expect((await proposals()).slice(before).map((p) => p.request)).toEqual([{ kind: 'types', file: REAL.types, name: 'ACOGOptic', min: 9 }]);
    await page.reload(); await row.waitFor();
    before = (await proposals()).length;
    await nom.fill('40'); await row.getByText(/Computed min/).first().waitFor();
    expect(await send.isEnabled()).toBe(true);
    expect(await row.textContent()).not.toMatch(/goes with the nominal change/); // the computed min is in range
    await send.click(); await page.getByTestId('sent-banner').waitFor();
    const r = (await proposals()).slice(before).map((p) => p.request)[0];
    expect(r).toMatchObject({ name: 'ACOGOptic', nominal: 40 }); expect(r.min).toBeLessThanOrEqual(999);
    await page.reload(); await row.waitFor();
    await nom.fill('1001'); expect(await send.isDisabled()).toBe(true);
    expect(await row.textContent()).toMatch(/Use a whole number from 0 to 999/);
    await ctx.close();
  });
  // F-033 (DV-053): the over-limit message must not offer "the computed min" when none exists. The nominal is changed and the min left
  // alone, so the planted min 1500 is over the limit; the min-preview request is delayed or answered with an error.
  const OVER = 'The min (1500) is above the 0 to 999 limit and goes with the nominal change.';
  it('F-033 pending: while the price preview is delayed the message says the computed min is being worked out, and Send is off', async () => {
    const ctx = await browser.newContext({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.addInitScript(() => { try { localStorage.setItem('studio.economy.mode.v1', 'advanced'); } catch { /* no storage on a blank page */ } }); // E1: these tests are about the item list, which is now the Advanced view
    await page.route('**/api/types/min-preview', async (route: any) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
    await page.goto(url('#/economy'));
    const row = page.getByTestId('item-ACOGOptic').first(); await row.waitFor();
    await page.getByLabel('Nominal for ACOGOptic', { exact: true }).fill('40');
    const note = row.getByText(`${OVER} The computed min is being worked out.`, { exact: true });
    await note.waitFor({ timeout: 1400 });
    expect(await page.getByRole('button', { name: /^Send/ }).isDisabled()).toBe(true);
    expect(await row.textContent()).not.toMatch(/or use the computed min/);
    await row.getByText(/Computed min/).first().waitFor(); // when the answer arrives the message is gone (the computed min is in range)
    expect(await row.textContent()).not.toMatch(/goes with the nominal change/);
    await ctx.close();
  });
  it('F-033 failed: when the price preview fails the message says only "Type a min from 0 to 999.", Send is off, and a screenshot is taken', async () => {
    const ctx = await browser.newContext({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.addInitScript(() => { try { localStorage.setItem('studio.economy.mode.v1', 'advanced'); } catch { /* no storage on a blank page */ } }); // E1: these tests are about the item list, which is now the Advanced view
    await page.route('**/api/types/min-preview', (route: any) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'internal', message: 'The price preview failed.' } }) }));
    await page.goto(url('#/economy'));
    const row = page.getByTestId('item-ACOGOptic').first(); await row.waitFor();
    await page.getByLabel('Nominal for ACOGOptic', { exact: true }).fill('40');
    await row.getByText(`${OVER} Type a min from 0 to 999.`, { exact: true }).waitFor();
    expect(await page.getByRole('button', { name: /^Send/ }).isDisabled()).toBe(true);
    expect(await row.textContent()).not.toMatch(/computed min/i);
    await row.scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(shots, 's04-18-min-over-limit-no-computed-min.png') });
    await ctx.close();
  });
  it('had no console errors or warnings', () => { expect(problems).toEqual([]); });
});
