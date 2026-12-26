// Step T5: "+ Add zone" and "+ trader" in real Chromium at 2560 x 1440 against the real service, on COPIES of the real server-copy/ files
// (only the World zone, no traders.map) in a throw-away Git repo: the project repository is never written. The page fills both forms and sends;
// the proposals are approved and applied; the new zone file and the new traders.map are checked byte for byte, the screen shows them, and a
// rollback removes them. Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRepo, type TestRepo } from '../../service/test/helpers';
import { startService, type RunningService } from '../../service/src/index';
import { ownerFetch } from '../../service/test/seen';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../../../', import.meta.url));
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const BUNDLE = 'server-copy/mods/DayZ-Expansion-Bundle';
const bytes = (p: string) => new Uint8Array(readFileSync(join(root, p)));
const list = (dir: string) => readdirSync(join(root, dir)).filter((f) => f.endsWith('.json')).map((f) => `${dir}/${f}`);
const typesFiles = (dir: string): string[] => readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
  .map((f) => `${dir}/${f.replace(/\\/g, '/')}`).filter((f) => /types[^/]*\.xml$/i.test(f) && !/spawnabletypes/i.test(f));
const have = existsSync(join(root, `${BUNDLE}/traderzones/World.json`)) && existsSync(join(root, `${BUNDLE}/traders`));
const NEW_ZONE = `${BUNDLE}/traderzones/North_Harbour.json`;
const NEW_MAP = 'server-copy/mpmissions/empty.deerisle/expansion/traders/traders.map';

describe.skipIf(!existsSync(join(dist, 'index.html')) || !have)('T5: add a zone and place a trader, in Chromium at 2560 x 1440', () => {
  let browser: any; let repo: TestRepo; let svc: RunningService; let page: any; const problems: string[] = [];
  const api = async (method: string, path: string, body?: unknown) => {
    const r = await ownerFetch(`http://127.0.0.1:${svc.port}${path}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: (await r.json()) as any };
  };
  const places = () => page.getByRole('navigation', { name: 'Places' });
  const fits = () => page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
  const open = async () => { await page.goto(`http://127.0.0.1:${svc.port}/#/traders`); await page.getByTestId('trader-title').waitFor(); };
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    browser = await chromium.launch();
    const paths = [...list(`${BUNDLE}/Market`), ...list(`${BUNDLE}/traders`), ...list(`${BUNDLE}/traderzones`), `${BUNDLE}/settings/MarketSettings.json`, ...typesFiles('server-copy')];
    repo = makeRepo({ attributes: true, files: Object.fromEntries(paths.map((p) => [p, bytes(p)])) });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0, staticDir: dist });
    page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
  });
  afterAll(async () => { await page?.close(); await svc?.close(); await repo?.removeWhenFree(); await browser?.close(); });

  it('Add zone: the form fits the screen; the zone shows as "new, unsent"', async () => {
    await open();
    await page.getByRole('button', { name: '+ Add zone' }).click();
    await page.getByLabel('Zone name').fill('North Harbour');
    await page.getByLabel('Zone x').fill('10511.4');
    await page.getByLabel('Zone y').fill('1.95');
    await page.getByLabel('Zone z').fill('5723.34');
    expect(await page.getByTestId('add-zone-form').textContent()).toContain(`North_Harbour.json, in ${BUNDLE}/traderzones`);
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await page.screenshot({ path: join(shots, 't5-1-add-zone.png') });
    await page.getByRole('button', { name: 'Add zone', exact: true }).click();
    expect(await places().getByRole('group', { name: 'New zone North Harbour' }).textContent()).toContain('new zone, unsent');
  });

  it('+ trader: the form fits; the distance note; the trader is listed under the new zone', async () => {
    await places().getByRole('button', { name: 'Add a trader to North Harbour' }).click();
    await page.getByLabel('Trader file').selectOption({ label: 'Weapons.json' });
    await page.getByLabel('Character').fill('ExpansionTraderMirek');
    await page.getByLabel('Trader x').fill('10520');
    await page.getByLabel('Trader y').fill('2.1');
    await page.getByLabel('Trader z').fill('5730');
    expect(await page.getByTestId('zone-distance').textContent()).toBe('The position is 11 m from the zone centre, inside its 150 m radius.');
    expect(await page.getByTestId('line-preview').textContent()).toBe('ExpansionTraderMirek.Weapons|10520.0 2.1 5730.0|0.0 0.0 0.0|');
    expect(await page.getByTestId('place-trader-form').textContent()).toContain(`makes it at ${NEW_MAP}`);
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await page.screenshot({ path: join(shots, 't5-2-place-trader.png') });
    await page.getByRole('button', { name: 'Place trader' }).click();
    expect(await places().getByRole('group', { name: 'New zone North Harbour' }).getByTestId('new-trader').textContent()).toMatch(/ExpansionTraderMirek\.Weapons\s*new, unsent/);
    await page.screenshot({ path: join(shots, 't5-3-new-zone-unsent.png') });
  });

  it('Send, approve and apply: the new zone file and traders.map are exactly as planned; the screen shows the zone with its trader', async () => {
    await page.getByRole('button', { name: 'Send 2 changes to Proposals' }).click();
    await expect.poll(async () => (await api('GET', '/api/proposals')).body.proposals.length, { timeout: 15000 }).toBe(2);
    await expect.poll(() => page.getByTestId('tile-unsent').textContent(), { timeout: 15000 }).toContain('0'); // the service has them a moment before the screen knows
    await page.screenshot({ path: join(shots, 't5-3b-sent.png') });
    const open2 = (await api('GET', '/api/proposals')).body.proposals.filter((p: any) => p.status === 'pending');
    expect(open2.map((p: any) => p.kind).sort()).toEqual(['trader-place', 'zone-new']);
    for (const p of open2) expect((await api('POST', `/api/proposals/${p.id}/approve`, {})).status).toBe(200);
    const b = await api('POST', '/api/batches', { proposalIds: open2.map((p: any) => p.id) });
    expect(b.status, JSON.stringify(b.body)).toBe(201);
    expect(b.body.snapshotsVerified).toBe(true);
    expect(new TextDecoder().decode(repo.read(NEW_ZONE))).toBe('{\n    "m_Version": 6,\n    "m_DisplayName": "North Harbour",\n    "Position": [\n        10511.4,\n        1.95,\n        5723.34\n    ],\n    "Radius": 150.0,\n    "BuyPricePercent": 100.0,\n    "SellPricePercent": -1.0,\n    "Stock": {}\n}');
    expect(new TextDecoder().decode(repo.read(NEW_MAP))).toBe('ExpansionTraderMirek.Weapons|10520.0 2.1 5730.0|0.0 0.0 0.0|');
    expect(repo.git('status', '--porcelain', '--untracked-files=all').trim()).toBe('');
    await page.reload(); await page.getByTestId('trader-title').waitFor();
    const zone = places().getByRole('group', { name: 'Zone North Harbour' });
    expect(await zone.getByRole('button', { name: /^Weapons\s*\d/ }).count()).toBe(1);
    expect(await page.getByTestId('tile-zones').textContent()).toContain('1');
    await page.screenshot({ path: join(shots, 't5-4-after-apply.png') });
  });

  it('rollback to the snapshot before the batch removes both new files', async () => {
    const batch = (await api('GET', '/api/history')).body.batches[0];
    const pv = await api('POST', '/api/rollbacks/preview', { target: batch.tags.before });
    expect((await api('POST', '/api/rollbacks', { target: batch.tags.before, token: pv.body.token })).status).toBe(201);
    expect(repo.exists(NEW_ZONE)).toBe(false);
    expect(repo.exists(NEW_MAP)).toBe(false);
    expect(problems).toEqual([]);
  });
});
