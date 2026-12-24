// Economy percentages of the stock amounts, remembered (Ed, 22 and 23 Dec 2026), in real Chromium at 2560 x 1440 against the real service, on COPIES of the real
// server-copy/ types and limits files in a throw-away Git repo: the project repository is never written. Studio is really stopped and started again half way.
// Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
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
const TYPES = 'server-copy/mpmissions/empty.deerisle/db/types.xml';
const LIMITS = 'server-copy/mpmissions/empty.deerisle/cfglimitsdefinition.xml';
const bytes = (p: string) => new Uint8Array(readFileSync(join(root, p)));
const have = [TYPES, LIMITS].every((p) => existsSync(join(root, p)));

describe.skipIf(!existsSync(join(dist, 'index.html')) || !have)('Economy percentages of stock, in Chromium at 2560 x 1440', () => {
  let browser: any; let repo: TestRepo; let svc: RunningService; let page: any; const problems: string[] = [];
  /** Three unlocked weapons with a stock amount of 5 or more, chosen from the real file: [name, nominal, min]. */
  let picks: [string, number, number][] = [];
  const url = (hash: string) => `http://127.0.0.1:${svc.port}/#/${hash}`;
  const fits = () => page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
  const shot = (name: string) => page.screenshot({ path: join(shots, name) });
  const start = async () => { svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0, staticDir: dist }); };
  const pct = (c: string) => page.getByLabel(`Percentage for ${c}`, { exact: true });
  const nominal = (n: string) => page.getByLabel(`New nominal for ${n}`, { exact: true });
  const economy = async () => { await page.goto(url('proposals')); await page.goto(url('economy')); await page.getByTestId('category-weapons').waitFor(); await pct('weapons').focus(); };
  const send = async () => { await page.getByRole('button', { name: 'Send to Proposals' }).click(); await page.getByTestId('sent-banner').waitFor(); };
  const approve = async () => { await page.goto(url('proposals')); await page.getByRole('button', { name: /^Approve \d/ }).click(); await page.getByTestId('batch-banner').waitFor({ timeout: 60000 }); };
  const up = (n: number, percent: number) => Math.ceil((n * percent) / 100);
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    browser = await chromium.launch();
    repo = makeRepo({ attributes: true, files: { [TYPES]: bytes(TYPES), [LIMITS]: bytes(LIMITS) } });
    await start();
    const d = await (await fetch(`http://127.0.0.1:${svc.port}/api/types?file=${encodeURIComponent(TYPES)}`)).json() as any;
    picks = d.entries.filter((e: any) => e.category === 'weapons' && !e.locked && e.nominal >= 5 && e.nominal < 100).slice(0, 3).map((e: any) => [e.name, e.nominal, e.min]);
    page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(15000);
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
  });
  afterAll(async () => { await page?.close(); await svc?.close(); await repo?.removeWhenFree(); await browser?.close(); });

  it('120% approved, Studio closed and started again: the box says 120%, and 110% is 110% of stock', async () => {
    expect(picks).toHaveLength(3);
    await economy();
    await pct('weapons').fill('120'); await send(); await approve();
    await page.goto('about:blank'); await svc.close(); await start(); // a real restart; nothing is kept in the page or the database
    await economy();
    expect(await pct('weapons').inputValue()).toBe('120');
    expect(await pct('food').inputValue()).toBe('100');
    expect(await page.getByRole('button', { name: /^Send .*to Proposals$/ }).isDisabled()).toBe(true);
    await shot('1-remembered.png');
    await pct('weapons').fill('110');
    const [name, stock] = picks[0]!;
    await expect.poll(() => nominal(name).inputValue()).toBe(String(up(stock, 110)));
    expect(await page.getByTestId('category-weapons').textContent()).toContain('(was 120%)');
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await shot('2-110-of-stock.png');
    await send(); await page.goto(url('proposals')); await page.getByText('weapons: 110%').first().click();
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await shot('3-proposal.png');
    await approve();
  });

  it('an item typed by hand is left alone and marked; "Back to stock" gives it to the percentage again; a typed stock amount is used', async () => {
    const [[hand, handStock], [rare]] = [picks[1]!, picks[2]!];
    await economy();
    await nominal(hand).fill('77'); await page.getByRole('button', { name: /^Send .*to Proposals$/ }).click(); await page.getByTestId('sent-banner').waitFor(); await approve();
    await economy();
    await pct('weapons').fill('150');
    const row = page.getByTestId(`simple-${hand}`);
    await expect.poll(() => nominal(picks[0]![0]).inputValue()).toBe(String(up(picks[0]![1], 150)));
    expect(await nominal(hand).inputValue()).toBe('77');
    expect(await row.textContent()).toContain('Set by you');
    await page.getByLabel(`Stock for ${rare}`, { exact: true }).fill('40');
    await expect.poll(() => nominal(rare).inputValue()).toBe('60');
    await row.scrollIntoViewIfNeeded();
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await shot('4-set-by-you.png');
    await page.getByRole('button', { name: `Put ${hand} back to stock` }).click();
    await expect.poll(() => nominal(hand).inputValue()).toBe(String(up(handStock, 150)));
    await shot('5-back-to-stock.png');
    await page.getByRole('button', { name: /^Advanced/ }).click(); await page.getByLabel('Search items by name').fill(hand); await page.getByTestId(`item-${hand}`).waitFor();
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await shot('6-advanced.png');
    await page.getByRole('button', { name: /^Simple/ }).click();
    await send(); await page.goto(url('proposals')); await page.getByText('weapons: 150%').first().click();
    await page.getByText('Back to stock, so the percentage decides again').waitFor();
    await shot('7-proposal-back-to-stock.png');
    await approve();
    await economy();
    expect([await pct('weapons').inputValue(), await nominal(hand).inputValue(), await nominal(rare).inputValue()]).toEqual(['150', String(up(handStock, 150)), '60']);
    expect(await row.textContent()).not.toContain('Set by you');
  });

  it('100% puts the file back to the stock amounts, with only the typed stock amount different', async () => {
    await pct('weapons').fill('100'); await send(); await approve();
    const before = Buffer.from(bytes(TYPES)).toString('latin1').split('\n'); const after = Buffer.from(repo.read(TYPES)).toString('latin1').split('\n');
    expect(after.length).toBe(before.length);
    const moved = after.map((l, i) => [before[i]!, l] as const).filter(([a, b]) => a !== b).map(([, b]) => b.trim().replace(/\s+/g, ''));
    expect(moved[0]).toBe('<nominal>40</nominal>'); expect(moved.length).toBeLessThanOrEqual(2); // its nominal, and its min where that moves too
    await page.goto(url('history')); await page.getByRole('heading', { name: 'History and backups' }).waitFor(); await page.getByText('B-0005').first().waitFor();
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await shot('8-history.png');
  });

  it('nothing was logged as an error in the browser', () => { expect(problems).toEqual([]); });
});
