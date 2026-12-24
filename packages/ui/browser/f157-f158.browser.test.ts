// Step 7f, F-158 and F-157, real Chromium at 2560 x 1440 with a real service over COPIES of the real Deer Isle files.
// Price previews on /api/types/min-preview are held and failed by the test. ACOGOptic is planted with nominal 2000 and min 1500; AKM is an
// ordinary real row (nominal 8, min 6). Run `npx vite build` in packages/ui first.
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
const MISSION = 'server-copy/mpmissions/empty.deerisle';
const REAL = { types: `${MISSION}/db/types.xml`, limits: `${MISSION}/cfglimitsdefinition.xml`, user: `${MISSION}/cfglimitsdefinitionuser.xml` };
const haveReal = Object.values(REAL).every((p) => existsSync(join(root, p)));
const bytes = (p: string) => new Uint8Array(readFileSync(join(root, p)));
const planted = () => {
  const text = new TextDecoder().decode(bytes(REAL.types));
  const out = text.replace(/(<type name="ACOGOptic">\s*<nominal>)\d+(<\/nominal>[\s\S]*?<min>)\d+(<\/min>)/, '$12000$21500$3');
  if (out === text) throw new Error('could not plant the values');
  return out;
};

let repo: TestRepo; let svc: RunningService; let browser: any; const problems: string[] = [];
const url = (h = '') => `http://127.0.0.1:${svc.port}/${h}`;
const proposals = async (): Promise<any[]> => (await (await fetch(url('api/proposals'))).json()).proposals;


const FAIL = { status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'internal', message: 'The price preview failed.' } }) };

describe.skipIf(!existsSync(join(dist, 'index.html')) || !haveReal)('F-158 and F-157 in Chromium (held and failing price previews)', () => {
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    repo = makeRepo({ attributes: true, files: { [REAL.types]: planted(), [REAL.limits]: bytes(REAL.limits), [REAL.user]: bytes(REAL.user) } as any });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0, staticDir: dist });
    browser = await chromium.launch();
  });
  afterAll(async () => { await browser?.close(); await svc?.close(); await repo?.removeWhenFree(); });

  async function open(item: string) {
    const ctx = await browser.newContext({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.addInitScript(() => { try { localStorage.setItem('studio.economy.mode.v1', 'advanced'); } catch { /* no storage on a blank page */ } }); // E1: these tests are about the item list, which is now the Advanced view
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type()) && !/status of 500/.test(m.text())) problems.push(m.text()); });
    const held: any[] = [];
    await page.route('**/api/types/min-preview', (route: any) => { held.push({ route, nominal: JSON.parse(route.request().postData() ?? '{}').nominal }); });
    await page.goto(url('#/economy'));
    const row = page.getByTestId(`item-${item}`).first(); await row.waitFor();
    return { ctx, page, held, row, nom: page.getByLabel(`Nominal for ${item}`, { exact: true }), min: page.getByLabel(`Min for ${item}`, { exact: true }), send: page.getByRole('button', { name: /^Send/ }), alert: page.getByRole('alert') };
  }
  const until = async (f: () => boolean) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 50)); expect(f()).toBe(true); };
  const quiet = () => new Promise((r) => setTimeout(r, 400));

  it('planted row: 40, 50, 40 held; the first fails late: Send stays off and there is no error while the last is unresolved; the last then lands, a late 50 changes nothing', async () => {
    const { ctx, held, row, nom, min, send, alert } = await open('ACOGOptic');
    expect(await alert.count()).toBe(0);
    await nom.fill('40'); await nom.fill('50'); await nom.fill('40');
    await until(() => held.length === 3);
    expect(held.map((h) => h.nominal)).toEqual([40, 50, 40]);
    await held[0].route.fulfill(FAIL); await quiet();
    expect(await alert.count()).toBe(0);
    expect(await send.isDisabled()).toBe(true);
    expect(await row.textContent()).toMatch(/The computed min is being worked out\./);
    await held[2].route.continue();
    await row.getByText(/Computed min 30/).first().waitFor();
    expect(await min.inputValue()).toBe('30');
    expect(await send.isEnabled()).toBe(true);
    await held[1].route.continue(); await quiet(); // the late 50
    expect(await min.inputValue()).toBe('30');
    expect(await alert.count()).toBe(0);
    await ctx.close();
  });
  it('ordinary real row AKM (nominal 8, min 6): 40, 50, 40 held; the first fails late: Send stays off, no error banner; the last then lands', async () => {
    const { ctx, held, row, nom, min, send, alert } = await open('AKM');
    expect([await nom.inputValue(), await min.inputValue()]).toEqual(['8', '6']);
    expect(await alert.count()).toBe(0);
    await nom.fill('40'); await nom.fill('50'); await nom.fill('40');
    await until(() => held.length === 3);
    await held[0].route.fulfill(FAIL); await quiet();
    expect(await alert.count()).toBe(0);
    expect(await send.isDisabled()).toBe(true);
    await held[2].route.continue();
    await row.getByText(/Computed min 30/).first().waitFor();
    expect(await min.inputValue()).toBe('30');
    expect(await send.isEnabled()).toBe(true);
    await held[1].route.continue(); await quiet();
    expect(await min.inputValue()).toBe('30');
    expect(await alert.count()).toBe(0);
    await ctx.close();
  });
  it('a failure of the latest request still shows the error (planted row 40 then 50, the 50 fails), and Send stays off', async () => {
    const { ctx, held, row, nom, send, alert } = await open('ACOGOptic');
    await nom.fill('40'); await nom.fill('50');
    await until(() => held.length === 2);
    await held[1].route.fulfill(FAIL);
    await alert.first().waitFor();
    expect(await send.isDisabled()).toBe(true);
    expect(await row.textContent()).toMatch(/Type a min from 0 to 999\./);
    await held[0].route.continue(); await quiet(); // the older one, late
    expect(await row.textContent()).not.toMatch(/Computed min/);
    await ctx.close();
  });
  it('had no console errors or warnings', () => { expect(problems).toEqual([]); });
});
