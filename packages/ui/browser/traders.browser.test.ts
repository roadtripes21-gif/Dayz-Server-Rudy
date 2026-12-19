// Drives the built Traders screen (S-05) in real Chromium at 2560 x 1440 against the real service, on COPIES of files
// in a throw-away Git repo (the project repository is never written):
//   - "empty state": the real server-copy/ files (only the World zone, no traders.map);
//   - "populated": the reference copy's traders, zones, positions and market files (someone else's server, reference only).
// Expected values are read from the files in this test. Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRepo, type TestRepo } from '../../service/test/helpers';
import { startService, type RunningService } from '../../service/src/index';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../../../', import.meta.url));
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const BUNDLE = 'server-copy/mods/DayZ-Expansion-Bundle';
const REF = 'reference/expansion-deerisle';
const bytes = (p: string) => new Uint8Array(readFileSync(join(root, p)));
const json = (p: string) => JSON.parse(readFileSync(join(root, p), 'utf8').replace(/^﻿/, ''));
const list = (dir: string) => readdirSync(join(root, dir)).filter((f) => f.endsWith('.json')).map((f) => `${dir}/${f}`);
const typesFiles = (dir: string): string[] => readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
  .map((f) => `${dir}/${f.replace(/\\/g, '/')}`).filter((f) => /types[^/]*\.xml$/i.test(f) && !/spawnabletypes/i.test(f));
const have = existsSync(join(root, `${BUNDLE}/Market`)) && existsSync(join(root, `${REF}/config/ExpansionMod/Traders`));

interface Rig { repo: TestRepo; svc: RunningService; page: any }
let browser: any; const problems: string[] = [];
async function rig(files: Record<string, Uint8Array>): Promise<Rig> {
  const repo = makeRepo({ attributes: true, files });
  const svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0, staticDir: dist });
  const page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
  page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
  page.on('request', (r: any) => { if (!r.url().startsWith(`http://127.0.0.1:${svc.port}`) && !r.url().startsWith('data:')) problems.push(`outside request: ${r.url()}`); });
  return { repo, svc, page };
}
const done = async (r: Rig | undefined) => { await r?.page.close(); await r?.svc.close(); r?.repo.cleanup(); };
const fits = (page: any) => page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
const open = async (r: Rig) => { await r.page.goto(`http://127.0.0.1:${r.svc.port}/#/traders`); await r.page.getByText('Trader files', { exact: true }).waitFor(); };
const unloadBlocked = (page: any) => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });

describe.skipIf(!existsSync(join(dist, 'index.html')) || !have)('S-05 Traders in Chromium at 2560 x 1440', () => {
  beforeAll(async () => { mkdirSync(shots, { recursive: true }); browser = await chromium.launch(); });
  afterAll(async () => { await browser?.close(); });

  describe('empty state: the real server-copy files', () => {
    let r: Rig;
    const paths = [...list(`${BUNDLE}/Market`), ...list(`${BUNDLE}/traders`), ...list(`${BUNDLE}/traderzones`), `${BUNDLE}/settings/MarketSettings.json`,
      ...typesFiles('server-copy')];
    const items = () => list(`${BUNDLE}/Market`).flatMap((p) => json(p).Items as { ClassName: string; MinPriceThreshold: number; MaxPriceThreshold: number }[]);
    beforeAll(async () => { r = await rig(Object.fromEntries(paths.map((p) => [p, bytes(p)]))); });
    afterAll(async () => { await done(r); });

    it('says "No trader zones yet", shows the World zone as the default-buy zone, and lists the 17 trader files', async () => {
      await open(r);
      await r.page.getByText('No trader zones yet').waitFor();
      expect(await r.page.getByTestId('world-zone').textContent()).toContain('default buy percentage: 100%');
      expect(await r.page.getByRole('group', { name: 'Trader files' }).getByRole('button').count()).toBe(list(`${BUNDLE}/traders`).length);
      expect(await fits(r.page)).toEqual({ w: 2560, h: 1440 });
      await r.page.screenshot({ path: join(shots, 's05-1-empty.png') });
    });
    it('shows what a trader sells, read only', async () => {
      await r.page.getByRole('button', { name: /^Weapons/ }).click();
      await r.page.getByRole('tab', { name: 'What Weapons sells and buys' }).click();
      const t = json(`${BUNDLE}/traders/Weapons.json`);
      expect(await r.page.getByRole('tabpanel').locator('tbody tr').count()).toBe(t.Categories.length + Object.keys(t.Items).length);
      expect(await r.page.getByRole('tabpanel').locator('input').count()).toBe(0);
      await r.page.screenshot({ path: join(shots, 's05-2-sells.png') });
    });
    it('lists every market item under Prices, fits the screen, and shows the types duplicate', async () => {
      await r.page.getByRole('tab', { name: 'Prices' }).click();
      expect(await r.page.getByTestId(/^price-/).count()).toBe(items().length);
      expect(await r.page.getByTestId('dup-notice').textContent()).toContain('tantosword_Simple'); // one note, however many names
      expect(await r.page.getByRole('tabpanel').textContent()).toContain("43 market items have no entry in any types file"); // the count the M1 plan records
      expect(await fits(r.page)).toEqual({ w: 2560, h: 1440 });
      expect(await r.page.locator('.trd-list').evaluate((e: any) => e.scrollTop)).toBe(0); // the categories start at the top
      await r.page.screenshot({ path: join(shots, 's05-3-prices.png') });
    });
    it('the bulk preview shows Min to Max, base and new price for every changeable item and lists the rest', async () => {
      // Changeable: not in a currency file (IsExchange), class name used once, both prices whole numbers.
      type It = { ClassName: string; MinPriceThreshold: number; MaxPriceThreshold: number };
      const files = list(`${BUNDLE}/Market`).map((p) => json(p) as { IsExchange?: number; Items: It[] });
      const seen = new Map<string, number>();
      for (const i of files.flatMap((f) => f.Items)) seen.set(i.ClassName.toLowerCase(), (seen.get(i.ClassName.toLowerCase()) ?? 0) + 1);
      const open = files.filter((f) => f.IsExchange !== 1).flatMap((f) => f.Items).filter((i) => seen.get(i.ClassName.toLowerCase()) === 1
        && Number.isInteger(i.MinPriceThreshold) && Number.isInteger(i.MaxPriceThreshold));
      expect(open.length).toBeGreaterThan(900); // the point of the owner's decision: ranged items are included
      for (const percent of [110, 120]) {
        const want = open.map((i) => {
          const base = (BigInt(i.MinPriceThreshold) + BigInt(i.MaxPriceThreshold) + 1n) / 2n;
          const to = (base * BigInt(percent) + 99n) / 100n;
          const same = to === BigInt(i.MinPriceThreshold) && to === BigInt(i.MaxPriceThreshold);
          return { id: i.ClassName, same, text: same ? 'Stays the same' : `${i.MinPriceThreshold} to ${i.MaxPriceThreshold}, base ${base}, new ${to}` };
        });
        await r.page.getByLabel('Price adjustment %').fill(String(percent));
        await r.page.getByTestId('bulk-cannot').waitFor();
        expect(await r.page.getByTestId('bulk-cannot').locator('li').count()).toBe(items().length - open.length);
        const shown: Record<string, string> = Object.fromEntries(await r.page.getByTestId(/^price-/).evaluateAll((rows: any[]) => rows.map((e) => [e.dataset.testid.slice(6), e.lastElementChild.textContent])));
        expect(want.filter((w) => shown[w.id] !== w.text).map((w) => w.id)).toEqual([]);
        const changed = want.filter((w) => !w.same).length;
        expect(await r.page.getByRole('button', { name: `Put ${changed} new prices in the boxes` }).count()).toBe(1);
        if (percent === 110) expect(shown['ammo_22']).toBe('30 to 50, base 40, new 44'); // the owner's example, on the real file
      }
      expect(await fits(r.page)).toEqual({ w: 2560, h: 1440 });
      await r.page.getByTestId('bulk-cannot').locator('summary').click();
      await r.page.screenshot({ path: join(shots, 's05-4-bulk.png') });
      await r.page.getByLabel('Price adjustment %').fill('100');
      expect(await r.page.getByTestId('bulk-cannot').count()).toBe(0);
    });
    it('an unsent price is protected: beforeunload, sidebar and Back ask; the dialog holds the keyboard', async () => {
      const it0 = items()[0]!;
      await r.page.getByLabel(`New price for ${it0.ClassName}`, { exact: true }).fill(String(it0.MaxPriceThreshold + 1));
      expect(await unloadBlocked(r.page)).toBe(true);
      await r.page.getByRole('navigation').getByRole('link', { name: /^Economy/ }).click();
      const dialog = r.page.getByRole('dialog');
      await dialog.waitFor();
      const focused = () => r.page.evaluate(() => document.activeElement!.textContent);
      expect(await focused()).toBe('Cancel');
      await r.page.keyboard.press('Tab');
      expect(await focused()).toBe('Leave and discard the edits');
      await r.page.keyboard.press('Tab');
      expect(await focused()).toBe('Cancel');
      await r.page.keyboard.press('Shift+Tab');
      expect(await focused()).toBe('Leave and discard the edits');
      await r.page.screenshot({ path: join(shots, 's05-5-leave.png') });
      await r.page.keyboard.press('Escape');
      expect(await dialog.count()).toBe(0);
      expect(r.page.url()).toMatch(/#\/traders$/);
    });
    it('sends the price with everything locked, shows the banner and writes nothing', async () => {
      const it0 = items()[0]!;
      let release!: () => void;
      const gate = new Promise<void>((res) => { release = res; });
      await r.page.route('**/api/proposals', async (route: any) => { if (route.request().method() === 'POST') await gate; await route.continue(); });
      await r.page.getByRole('button', { name: 'Send 1 change to Proposals' }).click();
      await r.page.waitForFunction(() => (document.querySelector('input[aria-label="Global sell percentage"]') as HTMLInputElement).disabled);
      expect(await r.page.getByLabel(`New price for ${it0.ClassName}`, { exact: true }).isDisabled()).toBe(true);
      expect(await r.page.getByLabel('Price adjustment %').isDisabled()).toBe(true);
      await r.page.getByRole('navigation').getByRole('link', { name: /^History/ }).click();
      expect(await r.page.getByRole('dialog').textContent()).toContain('A send is still in progress.');
      await r.page.keyboard.press('Escape');
      release();
      const banner = r.page.getByTestId('sent-banner');
      await banner.waitFor();
      expect(await banner.textContent()).toContain('1 proposal made. Nothing is written until you approve it.');
      await r.page.unroute('**/api/proposals');
      expect(await r.page.getByTestId(`price-${it0.ClassName}`).textContent()).toContain('In Proposals: P-0001');
      for (const p of paths) expect(Buffer.from(r.repo.read(p)).equals(Buffer.from(bytes(p))), p).toBe(true);
      await r.page.screenshot({ path: join(shots, 's05-6-sent.png') });
    });
    it('warns about a currency item, refuses a sell percentage above 100 (caps agreed 16 Dec), and Proposals shows the currency warning', async () => {
      const money = list(`${BUNDLE}/Market`).map((p) => json(p)).find((f) => f.IsExchange === 1)!.Items[0] as { ClassName: string };
      const CURRENCY = 'Currency item: its price sets what the money is worth against every other price';
      await r.page.getByLabel(`New price for ${money.ClassName}`, { exact: true }).fill('5');
      await r.page.getByLabel('Global sell percentage').fill('65');
      expect(await r.page.getByTestId(`price-${money.ClassName}`).textContent()).toContain(CURRENCY);
      expect(await r.page.getByTestId('sell-card').textContent()).not.toContain('Above 100');
      expect(await fits(r.page)).toEqual({ w: 2560, h: 1440 });
      await r.page.getByTestId(`price-${money.ClassName}`).scrollIntoViewIfNeeded();
      await r.page.screenshot({ path: join(shots, 's05-9-warnings.png') });
      await r.page.getByRole('button', { name: 'Send 2 changes to Proposals' }).click();
      await r.page.getByTestId('sent-banner').waitFor();
      await r.page.getByRole('link', { name: 'Open Proposals' }).click();
      await r.page.locator('[data-testid^="focus-"]', { hasText: money.ClassName }).click();
      await r.page.getByRole('listitem').filter({ hasText: CURRENCY }).waitFor();
      await r.page.screenshot({ path: join(shots, 's05-11-currency-note.png') });
      await r.page.locator('[data-testid^="focus-"]', { hasText: 'MarketSettings' }).click();
      await r.page.screenshot({ path: join(shots, 's05-10-proposal-notes.png') });
      for (const p of paths) expect(Buffer.from(r.repo.read(p)).equals(Buffer.from(bytes(p))), p).toBe(true);
    });
  });

  describe('populated state: copies of the reference files', () => {
    let r: Rig;
    const EXP = 'mpmissions/Expansion.deerisle/expansion';
    const refPaths = [...list(`${REF}/config/ExpansionMod/Market`), ...list(`${REF}/config/ExpansionMod/Traders`), ...list(`${REF}/${EXP}/traderzones`),
      `${REF}/${EXP}/settings/MarketSettings.json`, `${REF}/${EXP}/traders/traders.map`];
    const to = (p: string) => p.replace(REF, 'server-copy');
    const MAP = `${REF}/${EXP}/traders/traders.map`;
    beforeAll(async () => { r = await rig(Object.fromEntries(refPaths.map((p) => [to(p), bytes(p)]))); });
    afterAll(async () => { await done(r); });

    it('lists the real trading zones with the traders standing in them and their positions', async () => {
      await open(r);
      const zones = r.page.getByRole('group', { name: 'Zones' }).getByRole('button');
      const names = list(`${REF}/${EXP}/traderzones`).filter((p) => !p.endsWith('World.json')).map((p) => json(p).m_DisplayName as string);
      expect((await zones.allTextContents()).map((t: string) => t.replace(/[\d.]+ m radius$/, '')).sort()).toEqual(names.sort());
      await r.page.getByRole('button', { name: /^The Spire/ }).click();
      expect(await r.page.getByRole('group', { name: 'Traders in The Spire' }).getByRole('button').count()).toBeGreaterThan(0);
      expect(await r.page.getByTestId(/^pos-/).count()).toBeGreaterThan(0);
      expect(await fits(r.page)).toEqual({ w: 2560, h: 1440 });
      const clipped = await r.page.getByRole('tabpanel').locator('input').evaluateAll((all: any[]) => all.filter((i) => i.scrollWidth > i.clientWidth).map((i) => i.value));
      expect(clipped).toEqual([]); // every coordinate is readable in its box
      const overflow = await r.page.getByRole('tabpanel').evaluate((e: any) => [e, ...e.querySelectorAll('.card')].filter((c: any) => c.scrollWidth > c.clientWidth).length);
      expect(overflow).toBe(0); // no column, the z box included, is pushed off the side
      await r.page.screenshot({ path: join(shots, 's05-7-zones.png') });
    });
    it('shows a full 17-digit coordinate in every zone and position box, in wider fonts too', async () => {
      const boxes = r.page.getByRole('tabpanel').locator('input');
      const n = await boxes.count();
      expect(n).toBeGreaterThan(6);
      const LONG = ['59.589271545410156', '-1234.5678901234567', '10511.400390625123'];
      const original: string[] = await boxes.evaluateAll((all: any[]) => all.map((i) => i.value));
      const problems: string[] = [];
      // The page's own font first, then fonts with wider digits (the Linux fallback that clipped was wider than Windows').
      for (const font of ['', 'Verdana, sans-serif', '"Courier New", monospace']) {
        const style = font ? await r.page.addStyleTag({ content: `.trd-panel input{font-family:${font} !important}` }) : null;
        for (const value of LONG) {
          for (let i = 0; i < n; i++) await boxes.nth(i).fill(value);
          const clipped = await boxes.evaluateAll((all: any[]) => all.filter((i) => i.scrollWidth > i.clientWidth).map((i) => i.getAttribute('aria-label')));
          if (clipped.length) problems.push(`${font || 'page font'} ${value}: ${clipped.length} of ${n} clipped`);
        }
        const overflow = await r.page.getByRole('tabpanel').evaluate((e: any) => [e, ...e.querySelectorAll('.card')].filter((c: any) => c.scrollWidth > c.clientWidth).length);
        if (overflow) problems.push(`${font || 'page font'}: ${overflow} cards pushed off the side`);
        if ((await fits(r.page)).w !== 2560) problems.push(`${font || 'page font'}: page wider than 2560`);
        if (!font) await r.page.screenshot({ path: join(shots, 's05-12-long-coordinates.png') });
        await style?.evaluate((el: any) => el.remove());
      }
      for (let i = 0; i < n; i++) await boxes.nth(i).fill(original[i]!); // back to the file's values: nothing left to send
      expect(problems).toEqual([]);
    });
    it('edits a zone radius and a trader position, sends both, and approving them changes only those numbers', async () => {
      const spire = `${REF}/${EXP}/traderzones/spire_trader.json`;
      const firstRow = r.page.getByTestId(/^pos-/).first();
      const line = Number((await firstRow.getAttribute('data-testid')).slice(4));
      await r.page.getByLabel('Zone radius').fill('350');
      await firstRow.getByRole('textbox').first().fill('5001.5');
      await r.page.getByRole('button', { name: 'Send 2 changes to Proposals' }).click();
      await r.page.getByTestId('sent-banner').waitFor();
      await r.page.screenshot({ path: join(shots, 's05-8-zone-sent.png') });
      await r.page.getByRole('link', { name: 'Open Proposals' }).click();
      await r.page.getByRole('button', { name: /^Approve 2 selected$/ }).click();
      await r.page.getByTestId('batch-banner').waitFor();
      const text = (b: Uint8Array) => new TextDecoder().decode(b);
      expect(text(r.repo.read(to(spire)))).toBe(text(bytes(spire)).replace('"Radius": 300.0', '"Radius": 350.0'));
      const before = text(bytes(MAP)).split('\n');
      const after = text(r.repo.read(to(MAP))).split('\n');
      expect(after.length).toBe(before.length);
      before.forEach((l, i) => expect(after[i]).toBe(i === line ? l.replace(/\|[\d.]+ /, '|5001.500000 ') : l));
    });
  });

  it('had no console errors or warnings, and made no requests outside Studio', () => { expect(problems).toEqual([]); });
});
