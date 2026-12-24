// The screen faults of the Codex review of 23 Dec 2026 (X-2, X-3, X-5, X-6, X-13, X-14), as the owner meets them: real Chromium at 2560 x 1440 against the real service,
// on SYNTHETIC files in a throw-away Git repo. Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRepo, type TestRepo } from '../../service/test/helpers';
import { startService, type RunningService } from '../../service/src/index';
import { ownerFetch } from '../../service/test/seen';

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const TYPES = 'server-copy/mpmissions/demo.map/db/types.xml'; const MOD = 'server-copy/mods/Demo/demo_types.xml'; const LIMITS = 'server-copy/mpmissions/demo.map/cfglimitsdefinition.xml';
const t = (name: string, nominal: number, min: number, category: string) => `  <type name="${name}">\n    <nominal>${nominal}</nominal>\n    <min>${min}</min>\n    <category name="${category}"/>\n  </type>\n`;
const types = (body: string) => `<?xml version="1.0" encoding="UTF-8"?>\n<types>\n${body}</types>\n`;

describe.skipIf(!existsSync(join(dist, 'index.html')))('Codex review of 23 Dec 2026, in Chromium at 2560 x 1440', () => {
  let browser: any; let repo: TestRepo; let svc: RunningService; let page: any; const problems: string[] = [];
  const url = (hash: string) => `http://127.0.0.1:${svc.port}/#/${hash}`;
  const call = async (method: string, path: string, body?: unknown): Promise<any> => (await ownerFetch(`http://127.0.0.1:${svc.port}${path}`, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })).json();
  const single = async (page: any) => page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
  const shot = async (name: string) => { expect(await single(page)).toEqual({ w: 2560, h: 1440 }); await page.screenshot({ path: join(shots, name) }); };
  const adv = () => page.getByRole('complementary', { name: 'Advisor' });
  const box = (n: string) => adv().getByLabel(n, { exact: true });
  const go = (name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: new RegExp(`^${name}`) }).click();
  const approve = async () => { await page.getByRole('button', { name: /^Approve \d/ }).click(); await page.getByTestId('batch-banner').waitFor({ timeout: 60000 }); };
  const pct = (c: string) => page.getByLabel(`Percentage for ${c}`, { exact: true });
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    browser = await chromium.launch();
    repo = makeRepo({ attributes: true, files: {
      [TYPES]: types(t('Demo_Rifle', 15, 10, 'weapons') + t('Demo_Pistol', 20, 12, 'weapons') + t('Demo_Rare', 1, 1, 'tools') + t('Demo_Bread', 40, 20, 'food')),
      [MOD]: types(t('Mod_Bow', 10, 5, 'weapons') + t('Mod_Axe', 8, 4, 'tools')),
      [LIMITS]: '<?xml version="1.0" encoding="UTF-8"?>\n<lists>\n  <categories>\n    <category name="weapons"/>\n    <category name="tools"/>\n    <category name="food"/>\n  </categories>\n</lists>\n' } });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0, staticDir: dist });
    page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(15000);
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
  });
  afterAll(async () => { await page?.close(); await svc?.close(); await repo?.removeWhenFree(); await browser?.close(); });

  it('X-2: a number typed on Proposals and not saved is not lost by leaving: the menu, Back and a reload all ask first', async () => {
    await call('POST', '/api/proposals', { kind: 'types', file: TYPES, name: 'Demo_Rifle', nominal: 30 }); // P-0001, min 20
    await call('POST', '/api/proposals', { kind: 'types', file: TYPES, name: 'Demo_Bread', nominal: 60 }); // P-0002
    await page.goto(url('economy')); await page.getByTestId('category-weapons').waitFor();
    await go('Proposals'); await page.getByTestId('focus-P-0001').click();
    await box('Min').fill('25');
    const ask = page.getByRole('dialog');
    await go('Economy'); await ask.waitFor();
    expect(await ask.textContent()).toContain('You typed numbers for a proposal and did not save them. Leave and lose them? The proposal stays as saved.');
    await shot('9-leave-question.png');
    await ask.getByRole('button', { name: 'Cancel' }).click(); expect(await box('Min').inputValue()).toBe('25');
    await page.evaluate(() => window.history.back()); await ask.waitFor(); await ask.getByRole('button', { name: 'Cancel' }).click();
    expect(await box('Min').inputValue()).toBe('25'); expect(page.url()).toBe(url('proposals'));
    const asked = page.waitForEvent('dialog').then(async (d: any) => { const type = d.type(); await d.dismiss(); return type; }); // Chromium's own question
    await page.evaluate(() => { setTimeout(() => window.location.reload(), 0); });
    expect(await asked).toBe('beforeunload'); expect(await box('Min').inputValue()).toBe('25');
  });

  it('X-13: another approval makes that proposal out of date: the typed number stays, and goes along when it is made again', async () => {
    await page.getByTestId('proposal-P-0001').getByRole('checkbox').uncheck();
    await approve(); // the bread, in the same file
    await page.getByTestId('proposal-P-0001').getByText('Stale').waitFor();
    expect(await page.getByTestId('typed-not-saved').textContent()).toContain('You typed min 25 here and did not save it.');
    expect(await adv().textContent()).toContain('It is out of date, so it cannot be edited.');
    await shot('10-typed-number-kept.png');
    await adv().getByRole('button', { name: 'Make it again' }).click();
    await page.getByTestId('proposal-P-0001').waitFor({ state: 'detached' }); await page.getByTestId('proposal-P-0003').waitFor();
    expect([await box('Nominal').inputValue(), await box('Min').inputValue()]).toEqual(['30', '25']);
    await adv().getByRole('button', { name: 'Save change' }).click(); await adv().getByText(/You have set your own min, 25/).waitFor();
    expect(await page.getByTestId('selected-line').textContent()).not.toContain('did not save');
  });

  it('X-14: a proposal that changed in another window is named below the list, also when a filter hides it', async () => {
    for (const nominal of [70, 80]) await call('POST', '/api/proposals', { kind: 'types', file: TYPES, name: 'Demo_Bread', nominal }); // P-0004 and P-0005 cannot both be approved
    await go('Economy'); await go('Proposals'); await page.getByTestId('proposal-P-0005').waitFor();
    const p = (await call('GET', '/api/proposals')).proposals.find((x: any) => x.id === 'P-0003');
    await call('PATCH', '/api/proposals/P-0003', { nominal: 45, min: 30, revision: p.revision });
    await page.getByRole('button', { name: /^Needs attention/ }).click(); await page.getByTestId('proposal-P-0003').waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Approve 1 selected' }).click();
    const line = page.getByTestId('look-again'); await line.waitFor();
    expect(await line.textContent()).toContain('Demo_Rifle (P-0003) changed after you looked, so it is not ticked.');
    await shot('11-changed-look-again.png');
    await line.getByRole('button', { name: 'Show it' }).click();
    await page.getByTestId('proposal-P-0003').getByRole('checkbox').check(); expect(await line.count()).toBe(0);
    await approve();
    for (const id of ['P-0004', 'P-0005']) await call('POST', `/api/proposals/${id}/reject`, {});
  });

  it('X-6: an amount typed in Stock for an item set by the owner leaves his number and his mark; only "Back to stock" gives it to the percentage', async () => {
    await go('Economy'); const row = page.getByTestId('simple-Demo_Rifle'); await pct('weapons').focus(); await row.waitFor();
    expect(await row.textContent()).toContain('Set by you');
    const stock = page.getByLabel('Stock for Demo_Rifle', { exact: true }); const nominal = page.getByLabel('New nominal for Demo_Rifle', { exact: true });
    await stock.fill('15 '); expect(await page.getByRole('button', { name: /^Send .*to Proposals$/ }).isDisabled()).toBe(true);
    await pct('weapons').fill('120'); await stock.fill('20');
    expect([await nominal.inputValue(), await page.getByLabel('New nominal for Demo_Pistol', { exact: true }).inputValue()]).toEqual(['45', '24']);
    expect(await row.textContent()).toContain('Set by you'); expect(await row.textContent()).toContain('New stock amount');
    await shot('12-stock-typed-still-set-by-you.png');
    await page.getByRole('button', { name: 'Put Demo_Rifle back to stock' }).click(); await expect.poll(() => nominal.inputValue()).toBe('24');
  });

  it('X-3: the late answer about the file open before does not take away a percentage typed for this one', async () => {
    await go('Proposals'); await page.getByRole('dialog').getByRole('button', { name: /^Leave/ }).click(); await page.getByRole('heading', { name: 'Review proposals' }).waitFor();
    await call('POST', '/api/proposals', { kind: 'types-percent', file: TYPES, category: 'tools', percent: 150 });
    let release: (() => void) | null = null; let held = 0; // the next question for the open proposals is the Economy screen's own, for the first file
    await page.route('**/api/proposals', async (r: any) => { if (r.request().method() === 'GET' && !held++) await new Promise<void>((go) => { release = go; }); await r.continue(); });
    await go('Economy'); await page.getByTestId('category-weapons').waitFor(); await expect.poll(() => !!release).toBe(true);
    const files = page.getByRole('combobox').first(); const first = await files.inputValue();
    await files.selectOption(first === MOD ? TYPES : MOD); await page.getByTestId('category-weapons').waitFor();
    await expect.poll(() => files.inputValue()).not.toBe(first);
    await pct('tools').fill('135'); release!(); await page.waitForTimeout(400);
    expect(await pct('tools').inputValue()).toBe('135'); expect(await page.getByRole('button', { name: /^Send .*to Proposals$/ }).isDisabled()).toBe(false);
    await page.unroute('**/api/proposals');
    const open = (await call('GET', '/api/proposals')).proposals.find((x: any) => x.status === 'pending'); await call('POST', `/api/proposals/${open.id}/reject`, {});
    await go('Proposals'); await page.getByRole('dialog').getByRole('button', { name: /^Leave/ }).click();
  });

  it('X-5: History shows a percentage that changed no number, with what it was before', async () => {
    for (const percent of [150, 160]) {
      const p = await call('POST', '/api/proposals', { kind: 'types-percent', file: TYPES, category: 'tools', percent });
      await call('POST', `/api/proposals/${p.id}/approve`, {}); expect((await call('POST', '/api/batches', { proposalIds: [p.id], summary: `tools: ${percent}% of stock` })).batch).toBeTruthy();
    }
    await go('History and backups'); await page.getByText('tools: 160% of stock').first().waitFor();
    const text = await page.locator('main, .body').first().textContent();
    expect(text).toContain('Percentage of stock'); expect(text).toContain('150%'); expect(text).toContain('160%'); expect(text).toContain('No file changed');
    await shot('13-history-percentage.png');
  });

  it('X-11: a types file with a new name that is not saved in Git yet says so, in Simple and in Advanced', async () => {
    renameSync(join(repo.root, MOD), join(repo.root, MOD.replace('demo_types', 'new_types')));
    await go('Economy'); await page.getByTestId('category-weapons').waitFor();
    const files = page.getByRole('combobox').first(); await files.selectOption(MOD.replace('demo_types', 'new_types')); await page.getByTestId('renamed-note').waitFor();
    expect(await page.getByTestId('renamed-note').textContent()).toContain('This file is not saved in Git yet');
    await shot('14-renamed-note.png');
    await page.getByRole('button', { name: /^Advanced/ }).click(); await page.getByTestId('item-Mod_Bow').waitFor(); await page.getByTestId('renamed-note').waitFor();
    expect(await single(page)).toEqual({ w: 2560, h: 1440 });
  });

  it('nothing was logged as an error in the browser', () => { expect(problems.filter((p) => !/409 \(Conflict\)/.test(p))).toEqual([]); }); // the refused approval of X-14 is Chromium's own line about a 409
});
