// Studio was stopped dead in the middle of a save (F-316), on the real screens: what the owner sees at the next start, and one press that puts it right. Real Chromium at
// 2560 x 1440, the real service on a data folder exactly as the stop left it, SYNTHETIC files. Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRig, TYPES, type Rig } from '../../service/test/api-helpers';
import { cleanUp, nominal, ready, startOn, stoppedAt, type Studio } from '../../service/test/stopping';

vi.mock('node:child_process', async (original) => (await import('../../service/test/step-mocks')).childProcessWithSteps(original));
vi.mock('node:fs/promises', async (original) => (await import('../../service/test/step-mocks')).fsWithSteps(original));

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const WORDS = 'Studio was stopped while it was saving B-0001, so that save is not finished. Nothing is lost';

describe.skipIf(!existsSync(join(dist, 'index.html')))('Studio starts again after it was stopped during a save, in Chromium at 2560 x 1440', () => {
  let rig: Rig; let s: Studio; let browser: any; let page: any; let before: string; const problems: string[] = [];
  const shot = async (name: string) => { expect(await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }))).toEqual({ w: 2560, h: 1440 }); await page.screenshot({ path: join(shots, name) }); };
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    rig = await makeRig(); before = Buffer.from(rig.repo.read(TYPES)).toString('utf8');
    const id = await ready(rig, nominal(40)); await ready(rig, { kind: 'market-global-sell', value: 60 });
    // the new number is in the file and Studio's record is written; Git has nothing yet
    const [stop] = await stoppedAt(rig, () => rig.post('/api/batches', { proposalIds: [id] }), (n) => n.startsWith('before git add'));
    writeFileSync(join(stop!.dir, 'data', '.git', 'HEAD.lock'), ''); // and Git was stopped with it (F-319)
    s = await startOn(stop!.dir, dist); expect(s.read(TYPES)).not.toBe(before);
    browser = await chromium.launch(); page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type()) && !/409/.test(m.text())) problems.push(`${m.type()}: ${m.text()}`); });
    page.on('response', async (r: any) => { if (r.status() >= 500) problems.push(`${r.status()} ${r.request().method()} ${r.url()} ${await r.text().catch(() => '')}`); });
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
  });
  afterAll(async () => { await browser?.close(); await cleanUp(); await rig?.cleanup(); });
  const box = () => page.getByTestId('failure-B-0001');

  it('History says what happened, with the button, and why the list is not there', async () => {
    await page.goto(`${s.url}/#/history`); await box().waitFor();
    expect(await box().textContent()).toContain(WORDS); await page.getByText('The status of the changes is not known until').first().waitFor(); expect(await page.getByText('Unavailable').count()).toBe(0);
    await shot('stopped-1-history.png');
  });
  it('Export makes nothing, and says where the button is', async () => {
    await page.goto(`${s.url}/#/export`); await page.getByText('Open Proposals or History and press "Fix this for me".').first().waitFor();
    await shot('stopped-2-export.png');
  });
  it('Proposals: approving another change is refused with the same words, and one press puts the file back', async () => {
    await page.goto(`${s.url}/#/proposals`); await box().waitFor();
    await page.getByRole('button', { name: /^Approve \d+ selected$/ }).click();
    await expect.poll(() => box().count()).toBe(1); expect(await box().textContent()).toContain(WORDS); expect(s.git('rev-list', '--count', 'HEAD').trim()).toBe('1');
    await shot('stopped-3-proposals.png');
    await box().getByRole('button', { name: 'Fix this for me' }).click(); const dlg = page.getByRole('dialog'); await dlg.getByText(TYPES).first().waitFor(); expect(await dlg.textContent()).toMatch(/Lock files that Git left.*\.git\/HEAD\.lock/s); await shot('stopped-4-confirm.png');
    await dlg.getByRole('button', { name: 'Fix now' }).click(); await page.getByTestId('fix-result').waitFor(); expect(await page.getByTestId('fix-result').textContent()).toContain('Studio can work again.');
    expect(existsSync(join(s.root, '.git', 'HEAD.lock'))).toBe(false);
    expect(s.read(TYPES)).toBe(before); expect(await box().count()).toBe(0); await shot('stopped-5-fixed.png');
  });
  it('after that the other change is saved, and History shows it', async () => {
    await page.getByRole('button', { name: /^Approve \d+ selected$/ }).click();
    await expect.poll(async () => (await s.get('/api/history')).body.batches.length, { timeout: 15_000 }).toBe(1);
    await page.goto(`${s.url}/#/history`); await page.getByText('B-0001').first().waitFor(); expect(problems).toEqual([]);
  });
});
