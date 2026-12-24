// Typing speed on the Economy screen with every row on screen (step 7c, item 4a). The same file is run on the code before and after the change.
// Real Deer Isle types file (a copy), real service, Chromium at 2560 x 1440. Writes typing-speed.json into $STUDIO_SHOTS.
// Method: for each key, set the box value and dispatch an input event inside the page, then wait for two animation frames; the time is
// from the event to the second frame (so it includes React's work and the browser's layout and paint). Headless Linux timings are a rough guide only.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTypes } from '@studio/core';
import { makeRepo, type TestRepo } from '../../service/test/helpers';
import { startService, type RunningService } from '../../service/src/index';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../../../', import.meta.url));
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const MISSION = 'server-copy/mpmissions/empty.deerisle';
const REAL = { types: `${MISSION}/db/types.xml`, limits: `${MISSION}/cfglimitsdefinition.xml`, user: `${MISSION}/cfglimitsdefinitionuser.xml` };
const haveReal = Object.values(REAL).every((p) => existsSync(join(root, p)));
const bytes = (p: string) => new Uint8Array(readFileSync(join(root, p)));
const items = parseTypes(haveReal ? bytes(REAL.types) : new Uint8Array()).entries;

let repo: TestRepo; let svc: RunningService; let browser: any; let page: any;

describe.skipIf(!existsSync(join(dist, 'index.html')) || !haveReal)('Economy typing speed (real Deer Isle types file)', () => {
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    const files: Record<string, Uint8Array> = {};
    for (const p of Object.values(REAL)) files[p] = bytes(p);
    repo = makeRepo({ attributes: true, files });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0, staticDir: dist });
    browser = await chromium.launch();
    page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
    await page.addInitScript(() => { try { localStorage.setItem('studio.economy.mode.v1', 'advanced'); } catch { /* no storage on a blank page */ } }); // E1: these tests are about the item list, which is now the Advanced view
  });
  afterAll(async () => { await browser?.close(); await svc?.close(); await repo?.removeWhenFree(); });

  const typed = (label: string, text: string): Promise<number[]> => page.evaluate(async ({ label, text }: { label: string; text: string }) => {
    const el = document.querySelector(`[aria-label="${label}"]`) as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    const out: number[] = []; let v = '';
    for (const ch of text) {
      v += ch;
      const t0 = performance.now();
      set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      out.push(performance.now() - t0);
    }
    return out;
  }, { label, text });
  /** Several keys with no waiting between them (fast typing); returns ms until the screen has settled after the last key. */
  const burst = (label: string, text: string): Promise<number> => page.evaluate(async ({ label, text }: { label: string; text: string }) => {
    const el = document.querySelector(`[aria-label="${label}"]`) as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    const t0 = performance.now(); let v = '';
    for (const ch of text) { v += ch; set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return performance.now() - t0;
  }, { label, text });
  const reset = (label: string, value: string) => page.getByLabel(label, { exact: true }).fill(value);
  const stats = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y); return { n: a.length, median: Math.round(a[Math.floor(a.length / 2)]!), p90: Math.round(a[Math.floor(a.length * 0.9)]!), max: Math.round(a[a.length - 1]!) }; };

  it('measures nominal, min, search and fast typing with 2,083 rows on screen', async () => {
    await page.goto(`http://127.0.0.1:${svc.port}/#/economy`);
    await page.getByText(new RegExp(`Showing ${items.length} of ${items.length} items`)).waitFor();
    expect(await page.getByTestId(/^item-/).count()).toBe(items.length);
    const editable = items.filter((x) => !x.locked && x.nominal!.value > 0 && x.min!.value > 0).slice(0, 6);
    const nominal: number[] = [], min: number[] = [], search: number[] = [];
    for (const e of editable) {
      nominal.push(...await typed(`Nominal for ${e.name}`, '123'));
      await reset(`Nominal for ${e.name}`, String(e.nominal!.value));
      min.push(...await typed(`Min for ${e.name}`, '45'));
      await reset(`Min for ${e.name}`, String(e.min!.value));
    }
    for (let i = 0; i < 3; i++) { search.push(...await typed('Search items by name', 'optic')); await page.getByLabel('Search items by name').fill(''); }
    await page.getByText(new RegExp(`Showing ${items.length} of ${items.length} items`)).waitFor();
    // many rows already edited (a bulk job), then typing in one more row
    const bulk = items.filter((x) => !x.locked && x.min!.value > 0).slice(10, 40);
    for (const e of bulk) await page.getByLabel(`Min for ${e.name}`, { exact: true }).fill(String(e.min!.value + 1));
    const target = bulk[0]!;
    const withEdits = [...await typed(`Min for ${target.name}`, '77'), ...await typed(`Min for ${bulk[1]!.name}`, '88')];
    const fast = [];
    for (const e of editable.slice(0, 3)) { fast.push(await burst(`Nominal for ${e.name}`, '999')); await reset(`Nominal for ${e.name}`, String(e.nominal!.value)); }
    const result = { rows: items.length, browser: 'Chromium (Playwright global build), headless', os: process.platform, nominal: stats(nominal), min: stats(min), search: stats(search), minWith30RowsEdited: stats(withEdits), fastBurstOf3KeysMs: fast.map(Math.round) };
    writeFileSync(join(shots, process.env.TYPING_OUT ?? 'typing-speed.json'), JSON.stringify(result, null, 1));
    expect(result.nominal.max).toBeLessThan(5000);
  }, 900000);
});
