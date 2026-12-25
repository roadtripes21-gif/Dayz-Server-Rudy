// Codex X-3 of 24 Dec 2026: the list of open proposals comes in after the owner has typed. Real Chromium at 2560 x 1440 against the real service, on SYNTHETIC files in a
// throw-away Git repo; GET /api/proposals is held back with page.route. Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync } from 'node:fs';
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
const t = (name: string, nominal: number, min: number, category: string) => `  <type name="${name}">\n    <nominal>${nominal}</nominal>\n    <min>${min}</min>\n    <category name="${category}"/>\n  </type>\n`;

describe.skipIf(!existsSync(join(dist, 'index.html')))('Economy: the open proposals come in late, in Chromium at 2560 x 1440', () => {
  let browser: any; let repo: TestRepo; let svc: RunningService; let page: any; const problems: string[] = [];
  const url = (hash: string) => `http://127.0.0.1:${svc.port}/#/${hash}`;
  const call = async (method: string, path: string, body?: unknown): Promise<any> => (await ownerFetch(`http://127.0.0.1:${svc.port}${path}`, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })).json();
  const shot = async (name: string) => { expect(await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }))).toEqual({ w: 2560, h: 1440 }); await page.screenshot({ path: join(shots, name) }); };
  const go = (name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: new RegExp(`^${name}`) }).click();
  const pct = (c: string) => page.getByLabel(`Percentage for ${c}`, { exact: true });
  const line = (c: string) => page.getByTestId(`category-${c}`).textContent();
  const send = () => page.getByRole('button', { name: /^Send .*to Proposals$/ });
  /** From `hold` on every question for the open proposals waits, until `answer` lets them go. */
  let holding = false; const waiting: (() => void)[] = [];
  const hold = () => { holding = true; };
  const answer = async () => { await expect.poll(() => waiting.length, { timeout: 15000 }).toBeGreaterThan(0); holding = false; for (const go of waiting.splice(0)) go(); };
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    browser = await chromium.launch();
    repo = makeRepo({ attributes: true, files: {
      [TYPES]: `<?xml version="1.0" encoding="UTF-8"?>\n<types>\n${t('Demo_Rifle', 15, 10, 'weapons') + t('Demo_Pistol', 20, 12, 'weapons') + t('Demo_Rare', 1, 1, 'tools') + t('Demo_Bread', 40, 20, 'food')}</types>\n`,
      [LIMITS]: '<?xml version="1.0" encoding="UTF-8"?>\n<lists>\n  <categories>\n    <category name="weapons"/>\n    <category name="tools"/>\n    <category name="food"/>\n  </categories>\n</lists>\n' } });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0, staticDir: dist });
    page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(15000);
    await page.route('**/api/proposals', async (r: any) => { if (holding && r.request().method() === 'GET') await new Promise<void>((go) => { waiting.push(go); }); await r.continue(); });
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
  });
  afterAll(async () => { await page?.close(); await svc?.close(); await repo?.removeWhenFree(); await browser?.close(); });

  it('the percentage he typed first survives, half typed or whole, with the reason beside it; the menu, Back and a reload all ask', async () => {
    await call('POST', '/api/proposals', { kind: 'types-percent', file: TYPES, category: 'weapons', percent: 120 }); // P-0001
    await page.goto(url('proposals')); await page.getByRole('heading', { name: 'Review proposals' }).waitFor();
    hold(); await go('Economy'); await page.getByTestId('category-weapons').waitFor();
    await pct('weapons').click(); await page.keyboard.press('Control+A'); await page.keyboard.type('13');
    await answer(); await page.getByTestId('held-line').waitFor();
    await page.keyboard.type('5'); // he is still in the box
    expect(await pct('weapons').inputValue()).toBe('135');
    expect(await line('weapons')).toContain('In Proposals: P-0001');
    expect(await line('weapons')).toContain('There is already a proposal for this category (120%), so your 135% cannot be sent. Reject that proposal first, or drop your number.');
    expect(await page.getByTestId('held-line').textContent()).toContain('2 unsent changes in weapons cannot be sent, because there is already a proposal.');
    expect(await send().isDisabled()).toBe(true);
    await shot('14-late-proposal-number-kept.png');
    const ask = page.getByRole('dialog');
    await go('History'); await ask.waitFor(); expect(await ask.textContent()).toContain('You have 2 unsent changes. Leave and lose them?');
    await ask.getByRole('button', { name: 'Cancel' }).click();
    await page.evaluate(() => window.history.back()); await ask.waitFor(); await ask.getByRole('button', { name: 'Cancel' }).click();
    const asked = page.waitForEvent('dialog').then(async (d: any) => { const type = d.type(); await d.dismiss(); return type; }); // Chromium's own question
    await page.evaluate(() => { setTimeout(() => window.location.reload(), 0); });
    expect(await asked).toBe('beforeunload');
    expect([await pct('weapons').inputValue(), page.url()]).toEqual(['135', url('economy')]);
  });

  it('that proposal rejected in a second window: "Check again", and the number can be sent', async () => {
    const second = await browser.newPage({ viewport: { width: 2560, height: 1440 } }); second.setDefaultTimeout(15000);
    await second.goto(url('proposals')); await second.getByTestId('focus-P-0001').click();
    await second.getByRole('complementary', { name: 'Advisor' }).getByRole('button', { name: /^Reject/ }).click(); await second.getByTestId('proposal-P-0001').waitFor({ state: 'detached' }); await second.close();
    await page.getByTestId('held-line').getByRole('button', { name: 'Check again' }).click(); await page.getByTestId('held-line').waitFor({ state: 'detached' });
    expect(await pct('weapons').inputValue()).toBe('135'); expect(await line('weapons')).not.toContain('Proposal');
    await expect.poll(() => page.getByLabel('New nominal for Demo_Pistol', { exact: true }).inputValue(), { timeout: 15000 }).toBe('27');
    await send().click(); await page.getByTestId('sent-banner').waitFor();
    const open = (await call('GET', '/api/proposals')).proposals.filter((p: any) => p.status === 'pending');
    expect(open.map((p: any) => [p.request.category, p.request.percent])).toEqual([['weapons', 135]]);
    expect([await pct('weapons').inputValue(), await pct('weapons').isDisabled()]).toEqual(['100', true]); // sent: as any category in Proposals
  });

  it('a stock amount and an item number typed before the answer stay too, and the way to give them up works', async () => {
    await call('POST', '/api/proposals', { kind: 'types', file: TYPES, name: 'Demo_Bread', nominal: 60 }); // P-0003
    await go('Proposals'); await page.getByRole('heading', { name: 'Review proposals' }).waitFor();
    hold(); await go('Economy'); await page.getByTestId('category-weapons').waitFor(); await pct('weapons').focus();
    const stock = page.getByLabel('Stock for Demo_Rifle', { exact: true }); await stock.fill('30');
    await page.getByRole('button', { name: 'food', exact: true }).click(); const bread = page.getByTestId('simple-Demo_Bread'); await bread.waitFor();
    await page.getByLabel('New nominal for Demo_Bread', { exact: true }).fill('50');
    await answer(); await page.getByTestId('held-line').waitFor();
    expect(await page.getByLabel('New nominal for Demo_Bread', { exact: true }).inputValue()).toBe('50');
    expect(await bread.textContent()).toContain('There is already a proposal for this item. You can send your number too, but only one of them can be approved.');
    await shot('15-late-proposal-item-number.png');
    await bread.getByRole('button', { name: 'Undo' }).click(); await expect.poll(() => page.getByLabel('New nominal for Demo_Bread', { exact: true }).inputValue(), { timeout: 15000 }).toBe('40');
    await page.getByRole('button', { name: 'weapons', exact: true }).click(); await stock.waitFor(); expect(await stock.inputValue()).toBe('30');
    const rifle = page.getByTestId('simple-Demo_Rifle'); expect(await rifle.textContent()).toContain('There is already a proposal for this category, so this stock amount cannot be sent. Reject that proposal first, or press Undo.');
    await shot('16-late-proposal-stock-kept.png');
    await page.getByRole('button', { name: /^Advanced/ }).click(); const adv = page.getByTestId('item-Demo_Rifle'); await adv.waitFor(); expect(await adv.textContent()).toContain('so this stock amount cannot be sent');
    await shot('17-late-proposal-advanced.png');
    await go('History'); const ask = page.getByRole('dialog'); await ask.waitFor(); await ask.getByRole('button', { name: 'Cancel' }).click();
    await adv.getByRole('button', { name: 'Undo' }).click(); await page.getByTestId('held-line').waitFor({ state: 'detached' });
    await go('History'); await page.getByRole('heading', { name: 'History and backups' }).waitFor(); // nothing is left to lose: no question
  });

  it('nothing was logged as an error in the browser', () => { expect(problems).toEqual([]); });

  it('the list cannot be read: that is said, and "Check again" takes it away', async () => {
    await page.unroute('**/api/proposals'); await page.route('**/api/proposals', (r: any) => (r.request().method() === 'GET' ? r.abort() : r.continue()));
    await go('Economy'); await page.getByRole('button', { name: /^Simple/ }).click(); const note = page.getByTestId('proposals-unknown'); await note.waitFor();
    expect(await note.textContent()).toContain('Studio could not check what is already in Proposals, so a change you send may be there twice.');
    await shot('18-proposals-unknown.png');
    await page.unroute('**/api/proposals'); await note.getByRole('button', { name: 'Check again' }).click(); await note.waitFor({ state: 'detached' });
    expect(await pct('weapons').isDisabled()).toBe(true);
  });
});
