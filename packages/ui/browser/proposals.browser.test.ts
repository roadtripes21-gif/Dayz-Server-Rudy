// Drives the built Proposals screen (S-03) in real Chromium at 2560 x 1440 against the real service on a throw-away repo
// with SYNTHETIC data (labelled). Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRig, TYPES, MARKET, ZONE, type Rig } from '../../service/test/api-helpers';
import { startService, type RunningService } from '../../service/src/index';

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
let rig: Rig; let svc: RunningService; let browser: any; let page: any; const problems: string[] = [];
const text = (p: string) => new TextDecoder().decode(rig.repo.read(p));
const make = async (body: object) => (await rig.post('/api/proposals', body)).body;

describe.skipIf(!existsSync(join(dist, 'index.html')))('S-03 Proposals in Chromium at 2560 x 1440', () => {
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    rig = await makeRig();
    // a stale proposal: made against the zone file, which then changes under it
    await make({ kind: 'zone', file: ZONE, radius: 200 });                       // P-0001 (becomes stale)
    const pz = await make({ kind: 'zone', file: ZONE, position: [1000, 0, 2000] }); // P-0002 (applied now)
    await rig.post(`/api/proposals/${pz.id}/approve`, {});
    await rig.post('/api/batches', { proposalIds: [pz.id], summary: 'Moved the zone' });
    await make({ kind: 'types', file: TYPES, name: 'Ratio', nominal: 30 });       // ready, arithmetic min
    await make({ kind: 'market-price', className: 'ratio', price: 9000 });         // ready
    await make({ kind: 'market-item-sell', className: 'ratio_own', value: 33.3 });  // needs confirmation (bfloat16); caps agreed 16 Dec stop values above 100
    await make({ kind: 'types', file: TYPES, name: 'Big', nominal: 200 });        // conflict pair
    await make({ kind: 'types', file: TYPES, name: 'Big', nominal: 300 });
    const ap = await make({ kind: 'types', file: TYPES, name: 'Same', nominal: 40 }); // already approved
    await rig.post(`/api/proposals/${ap.id}/approve`, {});
    svc = await startService({ repoRoot: rig.repo.root, workDir: 'server-copy', dbPath: rig.db, port: 0, staticDir: dist });
    browser = await chromium.launch();
    page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
    page.on('requestfailed', (r: any) => problems.push(`requestfailed: ${r.url()}`));
    page.on('request', (r: any) => { if (!r.url().startsWith(`http://127.0.0.1:${svc.port}`) && !r.url().startsWith('data:')) problems.push(`outside request: ${r.url()}`); });
  });
  afterAll(async () => { await browser?.close(); await svc?.close(); await rig?.cleanup(); });

  it('loads at /, fits 2560 x 1440 with no page scroll, shows every open proposal, and makes no outside requests', async () => {
    await page.goto(`http://127.0.0.1:${svc.port}/`);
    await page.getByTestId('proposal-P-0003').waitFor();
    const m = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, h1: document.querySelector('h1')!.textContent }));
    expect(m).toEqual({ w: 2560, h: 1440, h1: 'Review proposals' });
    expect(await page.getByTestId(/^proposal-P/).count()).toBe(7); // P-0002 was applied, so it is not open
    expect(await page.getByTestId('proposal-badge').textContent()).toBe('6'); // 7 open rows less the stale one
    expect(await page.getByRole('link', { name: 'Proposals' }).getAttribute('href')).toBe('#/proposals');
    await page.screenshot({ path: join(shots, 's03-1-overview.png') });
  });
  it('shows the min with the rule, lets the owner change it, and shows the exact bytes', async () => {
    await page.getByTestId('focus-P-0003').click();
    const adv = page.getByRole('complementary', { name: 'Advisor' });
    expect(await adv.textContent()).toMatch(/computed min is 20/i);
    expect(await adv.getByTestId('exact-change').textContent()).toContain('<nominal>[15 → 30]</nominal>');
    // what was typed is forgotten once saved, also when the proposal is back as it was (re-check Y-1), and holds Approve until then (W-1)
    const approve = page.getByRole('button', { name: /^Approve \d+ selected$/ });
    const min = adv.getByLabel('Min', { exact: true });
    await min.fill('25');
    expect(await approve.isDisabled()).toBe(true);
    await page.screenshot({ path: join(shots, 'w1-1-typed.png') });
    await adv.getByRole('button', { name: 'Save change' }).click();
    await adv.getByRole('button', { name: 'Use the computed min' }).click();
    await adv.getByRole('button', { name: 'Use the computed min' }).waitFor({ state: 'detached' });
    expect(await min.inputValue()).toBe('20');
    expect(await page.getByTestId('selected-line').textContent()).not.toContain('did not save');
    await adv.getByLabel('Min', { exact: true }).fill('25');
    await adv.getByRole('button', { name: 'Save change' }).click();
    await adv.getByText(/You have set your own min, 25/).waitFor();
    await page.screenshot({ path: join(shots, 's03-2-min.png') });
  });
  it('shows conflicts and stale proposals clearly and will not let them be selected', async () => {
    await page.getByTestId('focus-P-0006').click();
    await page.getByText(/changes the same value as P-0007/).waitFor();
    expect(await page.getByTestId('proposal-P-0006').getByRole('checkbox').isDisabled()).toBe(true);
    await page.screenshot({ path: join(shots, 's03-3-conflict.png') });
    await page.getByTestId('focus-P-0001').click();
    await page.getByText(/files changed after this was made/).waitFor();
    expect(await page.getByTestId('proposal-P-0001').getByRole('checkbox').isDisabled()).toBe(true);
    await page.screenshot({ path: join(shots, 's03-4-stale.png') });
  });
  it('needs a ticked confirmation for the sell percentage before it can be approved', async () => {
    await page.getByTestId('focus-P-0005').click();
    await page.getByTestId('proposal-P-0005').getByRole('checkbox').check();
    expect(await page.getByRole('button', { name: /^Approve \d+ selected$/ }).isDisabled()).toBe(true);
    await page.getByRole('complementary', { name: 'Advisor' }).getByText(/33\.3 would become 33\.25/).waitFor();
    await page.screenshot({ path: join(shots, 's03-5-confirm.png') });
    await page.getByRole('checkbox', { name: /I confirm/ }).check();
    expect(await page.getByRole('button', { name: /^Approve \d+ selected$/ }).isDisabled()).toBe(false);
  });
  it('approves the selected proposals as ONE batch, shows the batch id, and the link opens History', async () => {
    const head = rig.repo.git('rev-list', '--count', 'HEAD').trim();
    await page.getByRole('button', { name: /^Approve \d+ selected$/ }).click();
    const banner = page.getByTestId('batch-banner');
    await banner.waitFor();
    expect(await banner.textContent()).toMatch(/Batch B-0002 applied\. Backup taken and verified, 4 proposals applied and read back\./);
    expect(rig.repo.git('rev-list', '--count', 'HEAD').trim()).toBe(String(Number(head) + 1)); // one commit for the whole batch
    expect(text(TYPES)).toMatch(/<type name="Ratio">[\s\S]*?<nominal>30<\/nominal>[\s\S]*?<min>25<\/min>/); // the owner's min, not the computed 20
    expect(text(MARKET)).toContain('33.3');
    await page.screenshot({ path: join(shots, 's03-6-applied.png') });
    await page.getByRole('link', { name: 'See in history' }).click();
    await page.getByTestId('batch-B-0002').waitFor();
    expect(await page.locator('h1').textContent()).toBe('History and backups');
    await page.getByRole('link', { name: 'Proposals' }).click();
    await page.getByText('Review proposals').waitFor();
  });
  it('had no console errors or warnings, failed requests or requests outside Studio', () => { expect(problems).toEqual([]); });
});
