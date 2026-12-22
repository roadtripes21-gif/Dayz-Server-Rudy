// Step PW: one scripted click-through of the whole loop in real Chromium at 2560 x 1440 against the real service on a
// throw-away repo with SYNTHETIC data: Economy edit -> Send -> Proposals approve -> History -> Restore -> files back.
// It does what the owner's manual functional checks do (the clicks and the file results); the owner still judges the look.
// Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first, or use `npm run clickthrough`.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRig, TYPES, type Rig } from '../../service/test/api-helpers';
import { startService, type RunningService } from '../../service/src/index';

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
let rig: Rig; let svc: RunningService; let browser: any; let page: any; const problems: string[] = [];
const text = (p: string) => new TextDecoder().decode(rig.repo.read(p));
/** X-12: the real bytes, never decoded text (decoding drops a leading BOM, so two different files can decode the same). */
const bytes = (p: string) => Buffer.from(rig.repo.read(p));

describe.skipIf(!existsSync(join(dist, 'index.html')))('Click-through: Economy to Proposals to History and back (synthetic data)', () => {
  let original = '';
  let originalBytes: Buffer;
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    rig = await makeRig();
    original = text(TYPES);
    originalBytes = bytes(TYPES);
    expect(originalBytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(true); // the synthetic file starts with a BOM, which text comparison cannot see
    svc = await startService({ repoRoot: rig.repo.root, workDir: 'server-copy', dbPath: rig.db, port: 0, staticDir: dist });
    browser = await chromium.launch();
    page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
    await page.addInitScript(() => { try { localStorage.setItem('studio.economy.mode.v1', 'advanced'); } catch { /* no storage on a blank page */ } }); // E1: these tests are about the item list, which is now the Advanced view
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
    page.on('requestfailed', (r: any) => problems.push(`requestfailed: ${r.url()}`));
    page.on('request', (r: any) => { if (!r.url().startsWith(`http://127.0.0.1:${svc.port}`) && !r.url().startsWith('data:')) problems.push(`outside request: ${r.url()}`); });
  });
  afterAll(async () => { await browser?.close(); await svc?.close(); await rig?.cleanup(); });

  it('1. Economy: an edit shows the computed min and a leave-warning, and Send makes one proposal without writing a file', async () => {
    await page.goto(`http://127.0.0.1:${svc.port}/#/economy`);
    const nb = page.getByLabel('Nominal for Big', { exact: true });
    await nb.waitFor();
    await nb.fill('120');
    await page.getByTestId('item-Big').getByText(/computed min/i).waitFor();
    await page.screenshot({ path: join(shots, 'pw-1-economy-edit.png') });
    await page.getByRole('button', { name: 'Send 1 change to Proposals' }).click();
    await page.getByTestId('sent-banner').waitFor();
    expect(bytes(TYPES).equals(originalBytes)).toBe(true); // nothing is written before approval, byte for byte
  });
  it('2. Proposals: approving applies ONE batch, writes only the changed values and shows the batch id', async () => {
    await page.getByTestId('sent-banner').getByRole('link', { name: 'Open Proposals' }).click();
    await page.getByTestId('proposal-P-0001').waitFor();
    await page.getByRole('button', { name: /^Approve 1 selected$/ }).click();
    const banner = page.getByTestId('batch-banner');
    await banner.waitFor();
    expect(await banner.textContent()).toMatch(/Batch B-0001 applied/);
    expect(text(TYPES)).toMatch(/<type name="Big">[\s\S]*?<nominal>120<\/nominal>/);
    expect(text(TYPES)).not.toBe(original);
    await page.screenshot({ path: join(shots, 'pw-2-applied.png') });
  });
  it('3. History: the batch is listed, and Restore asks first (Cancel changes nothing), then puts the old file back', async () => {
    await page.getByRole('link', { name: 'See in history' }).click();
    await page.getByTestId('batch-B-0001').click();
    const after = bytes(TYPES);
    await page.getByRole('button', { name: /Review restore/ }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByText('Restoring undoes every later change, not just this one.').waitFor();
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    expect(await page.getByRole('dialog').count()).toBe(0);
    expect(bytes(TYPES).equals(after)).toBe(true);
    await page.getByRole('button', { name: /Review restore/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Restore now' }).click();
    await page.getByTestId('restore-result').waitFor();
    expect(await page.getByTestId('restore-result').textContent()).toMatch(/R-0001 restored and read back/);
    expect(bytes(TYPES).equals(originalBytes)).toBe(true); // byte for byte as before the batch (BOM, line endings and all)
    await page.screenshot({ path: join(shots, 'pw-3-restored.png') });
  });
  it('4. Reload keeps the history, and the whole journey had no console errors, failed requests or outside requests', async () => {
    await page.reload();
    await page.getByTestId('rollback-R-0001').waitFor();
    expect(problems).toEqual([]);
  });
});
