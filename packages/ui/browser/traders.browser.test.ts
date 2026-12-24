// T3: drives the rebuilt Traders screen (S-05, blend v2) in real Chromium at 2560 x 1440 against the real service, on COPIES of files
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
const done = async (r: Rig | undefined) => { await r?.page.close(); await r?.svc.close(); await r?.repo.removeWhenFree(); };
const fits = (page: any) => page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
const open = async (r: Rig) => { await r.page.goto(`http://127.0.0.1:${r.svc.port}/#/traders`); await r.page.getByTestId('trader-title').waitFor(); };
const unloadBlocked = (page: any) => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
const places = (page: any) => page.getByRole('navigation', { name: 'Places' });
const toTrader = (page: any, name: string) => places(page).getByRole('button', { name: new RegExp(`^${name}\\s*(\\d|read-only)`) }).click();
const panel = (page: any) => page.getByRole('region', { name: 'Chosen place' });

describe.skipIf(!existsSync(join(dist, 'index.html')) || !have)('S-05 Traders (T3, blend v2) in Chromium at 2560 x 1440', () => {
  beforeAll(async () => { mkdirSync(shots, { recursive: true }); browser = await chromium.launch(); });
  afterAll(async () => { await browser?.close(); });

  describe('empty state: the real server-copy files', () => {
    let r: Rig;
    const paths = [...list(`${BUNDLE}/Market`), ...list(`${BUNDLE}/traders`), ...list(`${BUNDLE}/traderzones`), `${BUNDLE}/settings/MarketSettings.json`,
      ...typesFiles('server-copy')];
    /** The first item of Weapons' Assault_Rifles, opened in the second test. */
    const first = () => json(`${BUNDLE}/Market/Assault_Rifles.json`).Items[0] as { ClassName: string; MaxPriceThreshold: number };
    beforeAll(async () => { r = await rig(Object.fromEntries(paths.map((p) => [p, bytes(p)]))); });
    afterAll(async () => { await done(r); });

    it('says there are no trader zones, notes the World zone, and lists the 17 trader files under "Not in a zone"', async () => {
      await open(r);
      expect(await r.page.getByTestId('no-zones').textContent()).toMatch(/^No trader zones yet/);
      expect(await r.page.getByTestId('places-note').textContent()).toContain('default buy percentage: 100%');
      expect(await places(r.page).getByRole('group', { name: 'Not in a zone' }).getByRole('button').count()).toBe(list(`${BUNDLE}/traders`).length);
      expect(await r.page.getByTestId('tile-traders').textContent()).toBe(`Traders${list(`${BUNDLE}/traders`).length}trader files; no traders.map yet`);
      expect(await fits(r.page)).toEqual({ w: 2560, h: 1440 });
      await r.page.screenshot({ path: join(shots, 't3-1-empty.png') });
    });
    it('shows what Weapons offers: every category and the single items, and a category opens to the Market file\'s items', async () => {
      await toTrader(r.page, 'Weapons');
      const t = json(`${BUNDLE}/traders/Weapons.json`);
      expect(await r.page.getByTestId('trader-title').textContent()).toBe('Weapons');
      expect(await panel(r.page).locator('[data-testid^="cat-"]').count()).toBe(t.Categories.length + (Object.keys(t.Items).length ? 1 : 0));
      await r.page.getByRole('button', { name: 'Open Assault_Rifles' }).click();
      const ar = json(`${BUNDLE}/Market/Assault_Rifles.json`).Items as { ClassName: string }[];
      expect(await r.page.getByRole('table', { name: 'Items in Assault_Rifles' }).locator('[data-testid^="price-"]').count()).toBe(Math.min(ar.length, 25));
      expect(await r.page.getByTestId('today').textContent()).toContain('expansionbanknotehryvnia');
      expect(await fits(r.page)).toEqual({ w: 2560, h: 1440 });
      await r.page.screenshot({ path: join(shots, 't3-2-weapons-open.png') });
    });
    it('the percentage preview shows Min to Max, base and new price for every changeable item on the trader and lists the rest', async () => {
      // Changeable: not in a currency file (IsExchange), class name used once, both prices whole numbers.
      type It = { ClassName: string; MinPriceThreshold: number; MaxPriceThreshold: number };
      const files = new Map(list(`${BUNDLE}/Market`).map((p) => [p.split('/').pop()!.replace(/\.json$/, '').toLowerCase(), json(p) as { IsExchange?: number; Items: It[] }]));
      const seen = new Map<string, number>();
      for (const i of [...files.values()].flatMap((f) => f.Items)) seen.set(i.ClassName.toLowerCase(), (seen.get(i.ClassName.toLowerCase()) ?? 0) + 1);
      const t = json(`${BUNDLE}/traders/Weapons.json`);
      const all = new Map<string, { i: It; money: boolean }>();
      for (const c of t.Categories as string[]) for (const i of files.get(c.split(':')[0]!.toLowerCase())?.Items ?? []) if (!all.has(i.ClassName.toLowerCase())) all.set(i.ClassName.toLowerCase(), { i, money: files.get(c.split(':')[0]!.toLowerCase())!.IsExchange === 1 });
      for (const name of Object.keys(t.Items)) for (const f of files.values()) for (const i of f.Items) if (i.ClassName.toLowerCase() === name.toLowerCase() && !all.has(name.toLowerCase())) all.set(name.toLowerCase(), { i, money: f.IsExchange === 1 });
      const open = [...all.values()].filter(({ i, money }) => !money && seen.get(i.ClassName.toLowerCase()) === 1 && Number.isInteger(i.MinPriceThreshold) && Number.isInteger(i.MaxPriceThreshold)).map((x) => x.i);
      expect(open.length).toBeGreaterThan(100);
      for (const percent of [110, 120]) {
        const want = open.map((i) => {
          const base = (BigInt(i.MinPriceThreshold) + BigInt(i.MaxPriceThreshold) + 1n) / 2n;
          const to = (base * BigInt(percent) + 99n) / 100n;
          const same = to === BigInt(i.MinPriceThreshold) && to === BigInt(i.MaxPriceThreshold);
          return { id: i.ClassName, same, text: `At ${percent}%: ${same ? 'stays the same' : `${i.MinPriceThreshold} to ${i.MaxPriceThreshold}, base ${base}, new ${to}`}` };
        });
        await r.page.getByLabel('Set all prices by a percentage').fill(String(percent));
        await r.page.getByRole('button', { name: 'Preview' }).click();
        await r.page.getByTestId('bulk-summary').waitFor();
        expect(all.size - open.length ? await r.page.getByTestId('bulk-cannot').locator('li').count() : await r.page.getByTestId('bulk-cannot').count()).toBe(all.size - open.length);
        expect(await r.page.getByTestId('bulk-summary').textContent()).toMatch(new RegExp(`${all.size - open.length} cannot change\\.$`));
        while (await r.page.getByRole('button', { name: /^show all/ }).count()) await r.page.getByRole('button', { name: /^show all/ }).first().click();
        const shown: Record<string, string> = Object.fromEntries(await r.page.getByTestId(/^preview-/).evaluateAll((rows: any[]) => rows.map((e) => [e.dataset.testid.slice(8), e.textContent])));
        expect(want.filter((w) => shown[w.id] !== w.text).map((w) => w.id)).toEqual([]);
        const changed = want.filter((w) => !w.same).length;
        expect(await r.page.getByRole('button', { name: `Put ${changed} new prices in the boxes` }).count()).toBe(1);
        if (percent === 110) expect(shown['ammo_22']).toBe('At 110%: 30 to 50, base 40, new 44'); // the owner's example, on the real file
      }
      expect(await fits(r.page)).toEqual({ w: 2560, h: 1440 });
      if (all.size - open.length) await r.page.getByTestId('bulk-cannot').locator('summary').click();
      await r.page.screenshot({ path: join(shots, 't3-3-percentage-preview.png') });
      await r.page.getByLabel('Set all prices by a percentage').fill('100');
      expect(await r.page.getByTestId('bulk-cannot').count()).toBe(0);
    });
    it('an unsent price is protected: beforeunload, sidebar and Back ask; the dialog holds the keyboard', async () => {
      const it0 = first();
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
      await r.page.screenshot({ path: join(shots, 't3-4-leave.png') });
      await r.page.keyboard.press('Escape');
      expect(await dialog.count()).toBe(0);
      expect(r.page.url()).toMatch(/#\/traders$/);
    });
    it('sends the price with everything locked, shows the banner and writes nothing', async () => {
      const it0 = first();
      let release!: () => void;
      const gate = new Promise<void>((res) => { release = res; });
      await r.page.route('**/api/proposals', async (route: any) => { if (route.request().method() === 'POST') await gate; await route.continue(); });
      await r.page.getByRole('button', { name: 'Send 1 change to Proposals' }).click();
      await r.page.waitForFunction(() => (document.querySelector('input[aria-label="Set all prices by a percentage"]') as HTMLInputElement).disabled);
      expect(await r.page.getByLabel(`New price for ${it0.ClassName}`, { exact: true }).isDisabled()).toBe(true);
      expect(await r.page.getByRole('button', { name: 'Undo last' }).isDisabled()).toBe(true);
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
      await r.page.screenshot({ path: join(shots, 't3-5-sent.png') });
    });
    it('warns about a currency item, sends it with a new global sell percentage, and Proposals shows the currency warning', async () => {
      const money = json(`${BUNDLE}/Market/Exchange.json`).Items[0] as { ClassName: string };
      const CURRENCY = 'Currency item: its price sets what the money is worth against every other price';
      await toTrader(r.page, 'Exchange');
      await r.page.getByRole('button', { name: 'Open Exchange' }).click();
      await r.page.getByLabel(`New price for ${money.ClassName}`, { exact: true }).fill('5');
      expect(await r.page.getByTestId(`price-${money.ClassName}`).textContent()).toContain(CURRENCY);
      await r.page.getByTestId(`price-${money.ClassName}`).scrollIntoViewIfNeeded();
      await r.page.screenshot({ path: join(shots, 't3-6-currency.png') });
      await r.page.getByRole('button', { name: /Change the global sell-back/ }).click();
      await r.page.getByLabel('Global sell percentage').fill('65');
      expect(await r.page.getByTestId('sell-card').textContent()).not.toContain('Above 100');
      expect(await fits(r.page)).toEqual({ w: 2560, h: 1440 });
      await r.page.screenshot({ path: join(shots, 't3-7-sell-back.png') });
      await r.page.getByRole('button', { name: 'Send 2 changes to Proposals' }).click();
      await r.page.getByTestId('sent-banner').waitFor();
      await r.page.getByRole('link', { name: 'Open Proposals' }).click();
      await r.page.locator('[data-testid^="focus-"]', { hasText: money.ClassName }).click();
      await r.page.getByRole('listitem').filter({ hasText: CURRENCY }).waitFor();
      await r.page.screenshot({ path: join(shots, 't3-8-currency-note.png') });
      await r.page.locator('[data-testid^="focus-"]', { hasText: 'MarketSettings' }).click();
      await r.page.screenshot({ path: join(shots, 't3-9-proposal-notes.png') });
      for (const p of paths) expect(Buffer.from(r.repo.read(p)).equals(Buffer.from(bytes(p))), p).toBe(true);
    });
  });

  describe('Add items (T4): the real server-copy files', () => {
    let r: Rig;
    const paths = [...list(`${BUNDLE}/Market`), ...list(`${BUNDLE}/traders`), ...list(`${BUNDLE}/traderzones`), `${BUNDLE}/settings/MarketSettings.json`,
      ...typesFiles('server-copy')];
    beforeAll(async () => { r = await rig(Object.fromEntries(paths.map((p) => [p, bytes(p)]))); await open(r); });
    afterAll(async () => { await done(r); });

    it('adds two Assault_Rifles items to Fishing and Boats in four steps; approving writes them as single items and nothing else', async () => {
      const [a, b] = (json(`${BUNDLE}/Market/Assault_Rifles.json`).Items as { ClassName: string }[]).map((i) => i.ClassName);
      await toTrader(r.page, 'Fishing');
      await r.page.getByRole('button', { name: '+ Add items' }).click();
      expect(await r.page.getByRole('heading', { level: 1 }).textContent()).toBe('Add items to traders');
      const s1 = r.page.getByRole('region', { name: '1 Add to these traders' });
      expect(await s1.getByRole('checkbox', { name: /^Fishing/ }).isChecked()).toBe(true);
      await s1.getByRole('checkbox', { name: /^Boats/ }).check();
      await r.page.getByRole('region', { name: '2 Category' }).getByRole('button', { name: /^Assault_Rifles\s*\d/ }).click();
      await r.page.getByRole('checkbox', { name: `Tick ${a}` }).check();
      await r.page.getByRole('checkbox', { name: `Tick ${b}` }).check();
      const review = r.page.getByTestId('add-review');
      expect(await review.textContent()).toContain('Ticked 2 items');
      expect(await review.textContent()).toContain('To 2 traders');
      expect(await fits(r.page)).toEqual({ w: 2560, h: 1440 });
      await r.page.screenshot({ path: join(shots, 't4-1-add-items.png') });
      await r.page.getByRole('button', { name: 'Add 2 items to 2 traders' }).click();
      expect(await r.page.getByTestId('added-note').textContent()).toContain('2 items added to 2 traders as unsent changes (4 additions)');
      await r.page.screenshot({ path: join(shots, 't4-2-added.png') });
      for (const p of paths) expect(Buffer.from(r.repo.read(p)).equals(Buffer.from(bytes(p))), p).toBe(true);
      await r.page.getByRole('button', { name: 'Send 4 changes to Proposals' }).click();
      await r.page.getByTestId('sent-banner').waitFor();
      await r.page.getByRole('link', { name: 'Open Proposals' }).click();
      await r.page.getByRole('button', { name: /^Approve 2 selected$/ }).click();
      await r.page.getByTestId('batch-banner').waitFor();
      for (const f of ['Fishing', 'Boats']) {
        const path = `${BUNDLE}/traders/${f}.json`;
        const want = json(path); want.Items = { ...want.Items, [a!]: 1, [b!]: 1 };
        expect(JSON.parse(new TextDecoder().decode(r.repo.read(path)).replace(/^\uFEFF/, '')), f).toEqual(want);
      }
      for (const p of paths.filter((p) => !/traders\/(Fishing|Boats)\.json$/.test(p))) expect(Buffer.from(r.repo.read(p)).equals(Buffer.from(bytes(p))), p).toBe(true);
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

    it('lists the real trading zones in Places with the traders standing in them, and a zone opens to its settings and positions', async () => {
      await open(r);
      const names = list(`${REF}/${EXP}/traderzones`).filter((p) => !p.endsWith('World.json')).map((p) => json(p).m_DisplayName as string);
      const shown = await places(r.page).getByRole('button', { name: /^Zone settings, / }).allTextContents();
      expect([...shown].sort()).toEqual([...names].sort());
      expect(await r.page.getByTestId('tile-zones').textContent()).toContain(String(names.length));
      expect(await places(r.page).getByRole('group', { name: 'Zone The Spire' }).locator('.place-trader').count()).toBeGreaterThan(0);
      await r.page.screenshot({ path: join(shots, 't3-10-populated.png') });
      await r.page.getByRole('button', { name: 'Zone settings, The Spire' }).click();
      expect(await r.page.getByTestId(/^pos-/).count()).toBeGreaterThan(0);
      expect(await fits(r.page)).toEqual({ w: 2560, h: 1440 });
      const clipped = await panel(r.page).locator('input').evaluateAll((all: any[]) => all.filter((i) => i.scrollWidth > i.clientWidth).map((i) => i.value));
      expect(clipped).toEqual([]); // every coordinate is readable in its box
      const overflow = await panel(r.page).evaluate((e: any) => [e, ...e.querySelectorAll('.card')].filter((c: any) => c.scrollWidth > c.clientWidth).length);
      expect(overflow).toBe(0); // no column, the z box included, is pushed off the side
      await r.page.screenshot({ path: join(shots, 't3-11-zone.png') });
    });
    it('shows a full 17-digit coordinate in every zone and position box, in wider fonts too', async () => {
      const boxes = panel(r.page).locator('input');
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
        const overflow = await panel(r.page).evaluate((e: any) => [e, ...e.querySelectorAll('.card')].filter((c: any) => c.scrollWidth > c.clientWidth).length);
        if (overflow) problems.push(`${font || 'page font'}: ${overflow} cards pushed off the side`);
        if ((await fits(r.page)).w !== 2560) problems.push(`${font || 'page font'}: page wider than 2560`);
        if (!font) await r.page.screenshot({ path: join(shots, 't3-12-long-coordinates.png') });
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
      await r.page.screenshot({ path: join(shots, 't3-13-zone-sent.png') });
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
