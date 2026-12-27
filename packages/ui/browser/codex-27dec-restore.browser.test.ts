// The findings of Codex of 27 Dec 2026 about restore recovery and Export (X-7, X-15) on the real screens. Real Chromium at 2560 x 1440, the real service, SYNTHETIC files in a throw-away Git
// repo. Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRig, rollBack, MARKET, TYPES, ZONE, type Rig } from '../../service/test/api-helpers';
import { cleanUp, nominal, photograph, ready, save, startOn, type Studio } from '../../service/test/stopping';
import { step } from '../../service/test/step-mocks';

vi.mock('node:child_process', async (original) => (await import('../../service/test/step-mocks')).childProcessWithSteps(original));
vi.mock('node:fs/promises', async (original) => (await import('../../service/test/step-mocks')).fsWithSteps(original));

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const LOCK = '.git/refs/tags/studio/R-0001-before.lock';

describe.skipIf(!existsSync(join(dist, 'index.html')))('a failed restore, and Export while it checks (Codex, 27 Dec), in Chromium at 2560 x 1440', () => {
  let rig: Rig; let s: Studio; let browser: any; let page: any; const problems: string[] = [];
  const shot = async (name: string) => { expect(await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }))).toEqual({ w: 2560, h: 1440 }); await page.screenshot({ path: join(shots, name) }); };
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true }); rig = await makeRig(); await save(rig, nominal(20));
    // Git dies alone at the first snapshot of a restore; he saves something else after that, and then Studio is started again
    const file = join(rig.repo.root, LOCK); step.at = (n) => { if (n === 'before git tag studio/R-0001-before') { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, ''); } };
    expect((await rollBack(rig.post, 'studio/B-0001-before')).status).toBe(500); step.at = null; expect((await save(rig, nominal(40))).status).toBe(201);
    s = await startOn(photograph(rig), dist);
    browser = await chromium.launch(); page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(30000);
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type()) && !/ 409 /.test(m.text())) problems.push(`${m.type()}: ${m.text()}`); });
    page.on('response', async (r: any) => { if (r.status() >= 500) problems.push(`${r.status()} ${r.request().method()} ${r.url()} ${await r.text().catch(() => '')}`); });
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
  });
  afterAll(async () => { step.at = null; await browser?.close(); await cleanUp(); await rig?.cleanup(); });

  it('X-7: the box is still there after the save, one press takes only the lock file away, and the restore works', async () => {
    await page.goto(`${s.url}/#/history`); const box = page.getByTestId('failure-R-0001'); await box.waitFor();
    expect(await box.textContent()).toContain('Restoring an earlier state (R-0001) failed, and everything of it was put back. What you saved or restored after that stays. But Git left a lock file behind.'); await page.getByText('B-0002').first().waitFor(); await shot('27dec-1-lock-after-a-save.png');
    await box.getByRole('button', { name: 'Fix this for me' }).click(); const dlg = page.getByRole('dialog', { name: 'Delete the lock file that Git left?' }); await dlg.getByText(LOCK).waitFor(); await shot('27dec-2-delete-the-lock-file.png');
    await dlg.getByRole('button', { name: 'Fix now' }).click(); await page.getByTestId('fix-result').waitFor(); expect(await page.getByTestId('fix-result').textContent()).toContain('none of your files was changed');
    expect(existsSync(join(s.root, LOCK))).toBe(false); expect(s.read(TYPES)).toContain('<nominal>40</nominal>'); expect((await rollBack(s.post, 'studio/B-0001-before')).status).toBe(201);
  });
  it('two boxes at once: the answer to the first press points to the other box, and the last one says that Studio can work again', async () => {
    const file = join(rig.repo.root, LOCK); const id = await ready(rig, nominal(41)); let dir = ''; step.at = (n) => { if (!dir && n === 'before git update-ref -m') dir = photograph(rig); }; await rig.post('/api/batches', { proposalIds: [id] }); step.at = null; expect(existsSync(file)).toBe(true);
    writeFileSync(join(dir, 'data', '.git', 'HEAD.lock'), ''); const t = await startOn(dir, dist); await page.goto(`${t.url}/#/history`); const said = page.getByTestId('fix-result');
    await page.getByTestId('failure-R-0001').getByRole('button', { name: 'Fix this for me' }).click(); await page.getByRole('dialog').getByText(LOCK).waitFor(); await page.getByRole('button', { name: 'Fix now' }).click(); await said.waitFor();
    expect(await said.textContent()).toBe('Fixed. What Git had left behind is gone, and none of your files was changed. There is one more thing to put right: press "Fix this for me" in the other box too.'); await page.getByTestId('failure-R-0001').waitFor({ state: 'detached' }); await shot('27dec-5-one-more-box.png');
    await page.getByTestId('failure-B-0003').getByRole('button', { name: 'Fix this for me' }).click(); await page.getByRole('dialog').getByText('.git/HEAD.lock').waitFor(); await page.getByRole('button', { name: 'Fix now' }).click(); await said.nth(1).waitFor();
    expect(await said.nth(1).textContent()).toMatch(/ Studio can work again\.$/); expect(t.read(TYPES)).toContain('<nominal>40</nominal>');
  });
  it('X-15: while Export checks again, a "Fix" line stays without its number, and nothing under it moves', async () => {
    writeFileSync(join(s.root, MARKET), '{}'); writeFileSync(join(s.root, ZONE), '{}'); await page.goto(`${s.url}/#/export`); const line = page.getByTestId('check-outside'); await line.getByText('2 files were changed outside Studio.').waitFor(); await shot('27dec-3-export-answered.png');
    const next = page.getByTestId('check-changed-readable'); const at = await next.boundingBox();
    let go!: () => void; const wait = new Promise<void>((r) => { go = r; }); await page.route('**/api/export**', async (r: any) => { await wait; await r.continue(); });
    await page.evaluate(() => { window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('focus')); }); await line.getByText('Some files were changed outside Studio.').waitFor(); await line.getByText(MARKET).waitFor();
    expect((await next.boundingBox()).y).toBe(at.y); await shot('27dec-4-export-checking.png'); go(); await line.getByText('2 files were changed outside Studio.').waitFor(); await page.unroute('**/api/export**');
  });
  it('nothing went wrong on the way', () => { expect(problems).toEqual([]); });
});
