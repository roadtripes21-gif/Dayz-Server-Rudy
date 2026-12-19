// Drives the built History screen in real Chromium at 2560 x 1440 against the real service on a throw-away repo with
// SYNTHETIC data (labelled). Screenshots go to $STUDIO_SHOTS (default: the OS temp folder). Run `npx vite build` in
// packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRig, TYPES, MARKET, type Rig } from '../../service/test/api-helpers';
import { startService, type RunningService } from '../../service/src/index';

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
let rig: Rig; let svc: RunningService; let browser: any; let page: any; const problems: string[] = [];

async function batch(body: object, summary: string) {
  const p = (await rig.post('/api/proposals', body)).body;
  await rig.post(`/api/proposals/${p.id}/approve`, {});
  return (await rig.post('/api/batches', { proposalIds: [p.id], summary })).body;
}

describe.skipIf(!existsSync(join(dist, 'index.html')))('S-06 History in Chromium at 2560 x 1440', () => {
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    rig = await makeRig();
    await batch({ kind: 'market-price', className: 'ratio', price: 9000 }, 'Priced Ratio');
    await batch({ kind: 'market-price', className: 'ratio', price: 7500 }, 'Priced Ratio again');
    await batch({ kind: 'types', file: TYPES, name: 'Zero', nominal: 10 }, 'Raised Zero nominal');
    await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Big', nominal: 200 }); // one open proposal for the badge
    svc = await startService({ repoRoot: rig.repo.root, workDir: 'server-copy', dbPath: rig.db, port: 0, staticDir: dist });
    browser = await chromium.launch();
    page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
    page.on('requestfailed', (r: any) => problems.push(`requestfailed: ${r.url()}`));
    page.on('request', (r: any) => { if (!r.url().startsWith(`http://127.0.0.1:${svc.port}`) && !r.url().startsWith('data:')) problems.push(`outside request: ${r.url()}`); });
  });
  afterAll(async () => { await browser?.close(); await svc?.close(); await rig?.cleanup(); });

  it('loads, lays out inside 2560 x 1440 with no page scroll, and makes no outside requests', async () => {
    await page.goto(`http://127.0.0.1:${svc.port}/#/history`);
    await page.getByTestId('batch-B-0003').waitFor();
    await page.getByText('Backup checked: it restores cleanly.').waitFor();
    const m = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, h1: document.querySelector('h1')!.textContent }));
    expect(m).toEqual({ w: 2560, h: 1440, h1: 'History and backups' });
    expect(await page.getByTestId('proposal-badge').textContent()).toBe('1');
    expect(await page.getByText('£0.00 of £20.00').count()).toBe(1);
    await page.screenshot({ path: join(shots, 's06-1-overview.png') });
  });
  it('shows before and after, the field history and the snapshot tags for a selected batch', async () => {
    await page.getByTestId('batch-B-0002').click();
    await page.getByRole('table', { name: /B-0002 changes/ }).waitFor();
    expect(await page.getByRole('table', { name: /B-0002 changes/ }).textContent()).toContain('9,000');
    await page.getByRole('button', { name: 'ratio', exact: true }).first().click();
    await page.getByTestId('field-history').waitFor();
    expect(await page.getByTestId('snapshots').textContent()).toContain('studio/B-0002-before');
    await page.getByText('Backup checked: it restores cleanly.').waitFor();
    await page.screenshot({ path: join(shots, 's06-2-selected.png') });
  });
  it('restore: confirmation first, Cancel changes nothing, "Restore now" restores and the list shows the rollback', async () => {
    const head = rig.repo.git('rev-parse', 'HEAD').trim();
    await page.getByRole('button', { name: /Review restore/ }).click();
    const dlg = page.getByRole('dialog');
    await dlg.waitFor();
    expect(await dlg.textContent()).toMatch(/Restore to before B-0002/);
    await dlg.getByText(/files? change/).waitFor();
    await dlg.getByText('Restoring undoes every later change, not just this one.').waitFor(); // the screenshot must show the loaded preview, not the spinner text
    await page.screenshot({ path: join(shots, 's06-3-confirm.png') });
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    expect(await page.getByRole('dialog').count()).toBe(0);
    expect(rig.repo.git('rev-parse', 'HEAD').trim()).toBe(head);
    await page.getByRole('button', { name: /Review restore/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Restore now' }).click();
    await page.getByTestId('restore-result').waitFor();
    expect(await page.getByTestId('restore-result').textContent()).toMatch(/R-0001 restored and read back/);
    await page.getByTestId('rollback-R-0001').waitFor();
    expect(rig.repo.git('rev-list', '--count', 'HEAD').trim()).toBe(String(Number(rig.repo.git('rev-list', '--count', `${head}`).trim()) + 1));
    const market = new TextDecoder().decode(rig.repo.read(MARKET));
    expect(market).toContain('9000'); // B-0001's price is back
    expect(market).not.toContain('7500'); // B-0002's price (and B-0003) are undone
    await page.screenshot({ path: join(shots, 's06-4-restored.png') });
  });
  it('had no console errors or warnings, failed requests or requests outside Studio', () => { expect(problems).toEqual([]); });
});
