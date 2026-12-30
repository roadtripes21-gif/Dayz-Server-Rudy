// Codex X-1 of 24 Dec 2026, as Codex played it: an Export window stays open while another Studio window saves a newer change. Real Chromium at 2560 x 1440, two windows of one
// browser, the real service, SYNTHETIC files in a throw-away Git repo. Chromium under Playwright always believes that every page has the focus, so leaving and coming back are
// sent as events. Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRepo, type TestRepo } from '../../service/test/helpers';
import { startService, type RunningService } from '../../service/src/index';
import { ownerFetch } from '../../service/test/seen';

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const TYPES = 'server-copy/mpmissions/demo.map/db/types.xml'; const LIMITS = 'server-copy/mpmissions/demo.map/cfglimitsdefinition.xml';
const types = '<?xml version="1.0" encoding="UTF-8"?>\n<types>\n  <type name="Demo_Rifle">\n    <nominal>15</nominal>\n    <min>10</min>\n    <category name="weapons"/>\n  </type>\n</types>\n';
const IDENTICAL = 'Made and checked: 1 file, identical to your working copy.';

describe.skipIf(!existsSync(join(dist, 'index.html')))('Export goes out of date in an open window (Codex X-1 of 24 Dec), in Chromium at 2560 x 1440', () => {
  let browser: any; let context: any; let repo: TestRepo; let svc: RunningService; let page: any; let other: any; const problems: string[] = [];
  const url = (hash: string) => `http://127.0.0.1:${svc.port}/#/${hash}`;
  const call = async (method: string, path: string, body?: unknown): Promise<any> => (await ownerFetch(`http://127.0.0.1:${svc.port}${path}`, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })).json();
  const shot = async (name: string) => { expect(await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }))).toEqual({ w: 2560, h: 1440 }); await page.screenshot({ path: join(shots, name) }); };
  const propose = (nominal: number) => call('POST', '/api/proposals', { kind: 'types', file: TYPES, name: 'Demo_Rifle', nominal });
  /** Saved without any window knowing: a plain request to the service. */
  const saveUnseen = async (nominal: number) => { const p = await propose(nominal); await call('POST', `/api/proposals/${p.id}/approve`, {}); expect((await call('POST', '/api/batches', { proposalIds: [p.id] })).batch).toBeTruthy(); };
  const made = () => page.getByTestId('made');
  const leave = () => page.evaluate(() => { window.dispatchEvent(new Event('blur')); });
  const comeBack = () => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); });
  /** How often a window asked for the Export list since this was called. */
  const counted = (p: any) => { const c = { n: 0 }; p.on('request', (r: any) => { if (r.method() === 'GET' && r.url().includes('/api/export')) c.n++; }); return c; };
  /** Holds the answers to this window's checks until `go` is called. */
  const hold = async () => {
    let go!: () => void; const wait = new Promise<void>((r) => { go = r; }); const held: Promise<void>[] = [];
    await page.route('**/api/export', (r: any) => { const p = (r.request().method() === 'GET' ? wait : Promise.resolve()).then(() => r.continue()); held.push(p); return p; });
    return async () => { go(); await Promise.all(held); await page.unroute('**/api/export'); };
  };
  const newFolder = async () => {
    await page.getByRole('button', { name: 'Make a new folder' }).click(); await page.getByRole('button', { name: 'No, or only part of it' }).click();
    await page.getByText(IDENTICAL).waitFor({ timeout: 60000 });
  };
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    browser = await chromium.launch(); context = await browser.newContext({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); context.setDefaultTimeout(15000);
    repo = makeRepo({ attributes: true, files: { [TYPES]: types, 'server-copy/mpmissions/demo.map/cfgeconomycore.xml': '<economycore>\n</economycore>\n', [LIMITS]: '<?xml version="1.0" encoding="UTF-8"?>\n<lists>\n  <categories>\n    <category name="weapons"/>\n  </categories>\n</lists>\n' } });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0, staticDir: dist });
    [page, other] = [await context.newPage(), await context.newPage()];
    for (const p of [page, other]) {
      p.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
      p.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
    }
  });
  afterAll(async () => { await context?.close(); await svc?.close(); await repo?.removeWhenFree(); await browser?.close(); });

  it('another window approves a newer value: nobody touches the Export window, and it stops saying "identical" and says that the folder is not current', async () => {
    await saveUnseen(30);
    await page.goto(url('export')); await page.getByRole('button', { name: 'Make the export folder' }).click(); await page.getByText(IDENTICAL).waitFor({ timeout: 60000 });
    await propose(45); await other.goto(url('proposals')); const asked = counted(page); const release = await hold();
    await other.getByRole('button', { name: /^Approve 1/ }).click(); await other.getByTestId('batch-banner').waitFor({ timeout: 60000 });
    await page.getByTestId('checking-again').waitFor();
    expect(await page.getByTestId('checking-again').textContent()).toBe('Checking again whether this folder is still right…');
    for (const gone of ['identical', 'Stop the server first', 'Copy each file']) expect(await page.locator('body').textContent()).not.toContain(gone);
    await shot('24dec-x1-1-checking.png');
    await release(); await page.getByTestId('not-current').waitFor({ timeout: 60000 });
    expect((await call('GET', '/api/export')).latest.current).toBe(false);
    expect(await made().textContent()).toMatch(/^E-0001, made .*: 1 file, as Studio made it\./); expect(await page.locator('body').textContent()).not.toContain('identical');
    await shot('24dec-x1-2-not-current.png');
    await page.waitForTimeout(500); expect(asked.n).toBe(1);
  });

  it('two Export windows: making a folder in one shows it in the other after one check, and they do not keep each other busy', async () => {
    await other.goto(url('export')); await other.getByTestId('not-current').waitFor({ timeout: 60000 });
    const [here, there] = [counted(page), counted(other)];
    await newFolder(); await other.getByText(IDENTICAL).waitFor({ timeout: 60000 });
    await page.waitForTimeout(1000); expect([here.n, there.n]).toEqual([0, 1]);
    await other.close();
  });

  it('something saved it without telling any window: while he is in another program the sentence says when it was true, and on coming back Studio checks once', async () => {
    await saveUnseen(60); await leave();
    expect(await made().textContent()).toMatch(/^Checked at \d\d:\d\d: 1 file, identical to your working copy at that moment\. Studio checks again when you come back to this window\./);
    expect(await page.getByText('Stop the server first.').isVisible()).toBe(true); expect(await page.getByText('Copy each file to the same place you took it from.').isVisible()).toBe(true);
    await shot('24dec-x1-3-away.png');
    const asked = counted(page); await comeBack();
    await page.getByTestId('not-current').waitFor({ timeout: 60000 }); expect(await page.locator('body').textContent()).not.toContain('identical');
    await page.waitForTimeout(500); expect(asked.n).toBe(1);
  });

  it('he comes back by clicking on the tick box: it has not moved while Studio checks, the click counts, and the tick is still there afterwards', async () => {
    await newFolder(); await leave();
    const tick = page.getByRole('checkbox'); const at = await tick.boundingBox(); const release = await hold();
    await comeBack(); await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    await page.getByTestId('checking-again').waitFor(); expect(Math.abs((await tick.boundingBox()).y - at.y)).toBeLessThan(1); expect(await tick.isChecked()).toBe(true);
    await release(); await page.getByText(IDENTICAL).waitFor({ timeout: 60000 }); expect(await tick.isChecked()).toBe(true);
    await shot('24dec-x1-4-tick-kept.png');
  });

  it('something has to be put right first: the steps of the older folder are gone, and "I\'ve copied them" is still possible', async () => {
    const extra = join(repo.root, 'server-copy/mpmissions/demo.map/db/by-hand.xml'); writeFileSync(extra, '<types/>');
    await leave(); await comeBack(); await page.getByText(/^1 to fix/).waitFor({ timeout: 60000 });
    for (const gone of ['Stop the server first', 'Copy each file', 'Start the server.']) expect(await page.locator('body').textContent()).not.toContain(gone);
    expect(await page.getByRole('checkbox', { name: 'I had already copied everything E-0003 held (1 file, as Studio made it), while the server was stopped' }).isChecked()).toBe(true);
    await shot('24dec-x2-1-fix-no-steps.png');
    rmSync(extra);
    await page.getByRole('button', { name: "I've copied them" }).click(); await page.getByTestId('copied-banner').waitFor({ timeout: 60000 }); await page.getByText('Nothing to copy').waitFor();
    expect(problems).toEqual([]);
  });
});
