// Step R1 in real Chromium at 2560 x 1440: a failed apply shows the plain message with "Fix this for me"; the confirmation lists the files and is modal;
// "Fix now" shows the result. The service answers are SIMULATED with page.route (the real fix is proven by the service tests on a throw-away Git repo).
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
const MESSAGE = 'Batch B-0001 failed (stop) and Studio could not put everything back as it was. What is left: these files could not be put back as they were and may still hold the new values: ' + TYPES + '. Studio kept the snapshot "studio/B-0001-before", so nothing is lost. What to do: close any program that may be holding the files. Then in a terminal in the project folder run these commands, one after the other:\n  git restore --source=studio/B-0001-before --staged --worktree -- "server-copy"\nAfter that Studio can work again.';

describe.skipIf(!existsSync(join(dist, 'index.html')))('R1 Fix this for me in Chromium at 2560 x 1440 (simulated service answers)', () => {
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    rig = await makeRig();
    await rig.post('/api/proposals', { kind: 'types', file: TYPES, name: 'Big', nominal: 200 });
    svc = await startService({ repoRoot: rig.repo.root, workDir: 'server-copy', dbPath: rig.db, port: 0, staticDir: dist });
    browser = await chromium.launch();
    page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type()) && !/409/.test(m.text())) problems.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
    page.on('request', (r: any) => { if (!r.url().startsWith(`http://127.0.0.1:${svc.port}`) && !r.url().startsWith('data:')) problems.push(`outside request: ${r.url()}`); });
    let open: unknown[] = [];
    const PLAIN = MESSAGE.split(' What to do:')[0];
    await page.route('**/api/batches', (route: any) => { if (route.request().method() !== 'POST') return route.continue(); open = [{ id: 'B-0001', uid: 'uid-1', kind: 'batch', plain: PLAIN, createdAt: 'x' }];
      return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: { code: 'restore-failed', message: MESSAGE, fixId: 'uid-1' } }) }); });
    await page.route('**/api/fixes/open', (route: any) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ failures: open }) }));
    await page.route('**/api/fixes/preview', (route: any) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'B-0001', uid: 'uid-1', kind: 'batch', snapshot: 'studio/B-0001-before', restore: [TYPES], remove: [], takesBackCommit: null, conflicts: [], cleanup: [], willLeave: [], token: 't' }) }));
    await page.route('**/api/fixes', (route: any) => { open = []; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'B-0001', uid: 'uid-1', kind: 'batch', restored: [TYPES], removed: [], commitTakenBack: false, untracked: [], leftovers: [], staged: [] }) }); });
  });
  afterAll(async () => { await browser?.close(); await svc?.close(); await rig?.cleanup(); });

  it('a failed apply shows the plain message and the button, and the page still fits 2560 x 1440', async () => {
    await page.goto(`http://127.0.0.1:${svc.port}/`);
    await page.getByTestId('proposal-P-0001').waitFor();
    await page.getByRole('button', { name: /^Approve \d+ selected$/ }).click();
    const alert = page.getByTestId('failure-B-0001');
    await alert.waitFor();
    expect(await alert.textContent()).not.toMatch(/terminal|git restore/);
    await alert.getByRole('button', { name: 'Fix this for me' }).waitFor();
    expect(await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }))).toEqual({ w: 2560, h: 1440 });
    await page.screenshot({ path: join(shots, 'r1-1-failed.png') });
  });
  it('the confirmation is modal, lists the files, and Cancel closes it', async () => {
    await page.getByRole('button', { name: 'Fix this for me' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByText(new RegExp(TYPES.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).waitFor();
    expect(await page.evaluate(() => document.querySelector('#root')?.hasAttribute('inert') ?? document.body.children[0]!.hasAttribute('inert'))).toBe(true);
    await page.screenshot({ path: join(shots, 'r1-2-confirm.png') });
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    expect(await page.getByRole('dialog').count()).toBe(0);
  });
  it('"Fix now" shows the result and the alert is gone', async () => {
    await page.getByRole('button', { name: 'Fix this for me' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Fix now' }).click();
    const done = page.getByTestId('fix-result');
    await done.waitFor();
    expect(await done.textContent()).toMatch(/Fixed\. 1 file was put back as they were before B-0001/);
    // the page says "Fixed" first and then asks for the list again: the button goes when that answer is in, a moment later on a slow machine
    await page.getByRole('button', { name: 'Fix this for me' }).waitFor({ state: 'detached' });
    expect(await page.getByRole('button', { name: 'Fix this for me' }).count()).toBe(0);
    await page.screenshot({ path: join(shots, 'r1-3-fixed.png') });
  });
  it('had no console errors, failed requests or outside requests', () => { expect(problems).toEqual([]); });
});
