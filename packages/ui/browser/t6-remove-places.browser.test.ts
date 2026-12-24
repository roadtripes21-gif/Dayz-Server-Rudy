// Step T6: "Delete zone" and "Remove" in real Chromium at 2560 x 1440 against the real service, on COPIES of the real server-copy/ files plus two
// SYNTHETIC zones and a SYNTHETIC traders.map, in a throw-away Git repo: the project repository is never written. The page deletes a zone with its
// traders and removes a trader on its own; the proposals are approved and applied; the files are checked byte for byte; a rollback brings them back.
// Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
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
const have = existsSync(join(root, `${BUNDLE}/traderzones/World.json`)) && existsSync(join(root, `${BUNDLE}/traders/Weapons.json`));
const zone = (name: string, x: string, z: string) => `{\n    "m_Version": 6,\n    "m_DisplayName": "${name}",\n    "Position": [\n        ${x},\n        1.95,\n        ${z}\n    ],\n    "Radius": 150.0,\n    "BuyPricePercent": 100.0,\n    "SellPricePercent": -1.0,\n    "Stock": {}\n}`;
const HARBOUR = `${BUNDLE}/traderzones/North_Harbour.json`;
const MILL = `${BUNDLE}/traderzones/Old_Mill.json`;
const MAP = 'server-copy/mpmissions/empty.deerisle/expansion/traders/traders.map';
const L1 = 'ExpansionTraderMirek.Weapons|10520.0 2.1 5730.0|0.0 0.0 0.0|';
const L2 = 'ExpansionTraderHelga.Medicals|10505.0 2.0 5715.0|0.0 0.0 0.0|';
const L3 = 'ExpansionTraderBoris.Clothing|3005.0 10.0 4010.0|90.0 0.0 0.0|';
const MAP_TEXT = `${L1}\n${L2}\n${L3}`;

describe.skipIf(!existsSync(join(dist, 'index.html')) || !have)('T6: delete a zone and remove a placed trader, in Chromium at 2560 x 1440', () => {
  let browser: any; let repo: TestRepo; let svc: RunningService; let page: any; const problems: string[] = [];
  const api = async (method: string, path: string, body?: unknown) => {
    const r = await ownerFetch(`http://127.0.0.1:${svc.port}${path}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: (await r.json()) as any };
  };
  const places = () => page.getByRole('navigation', { name: 'Places' });
  const fits = () => page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
  const text = (p: string) => new TextDecoder().decode(repo.read(p));
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    browser = await chromium.launch();
    const paths = [...list(`${BUNDLE}/Market`), ...list(`${BUNDLE}/traders`), ...list(`${BUNDLE}/traderzones`), `${BUNDLE}/settings/MarketSettings.json`, ...typesFiles('server-copy')];
    repo = makeRepo({ attributes: true, files: { ...Object.fromEntries(paths.map((p) => [p, bytes(p)])), [HARBOUR]: zone('North Harbour', '10511.4', '5723.34'), [MILL]: zone('Old Mill', '3000.0', '4000.0'), [MAP]: MAP_TEXT } });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0, staticDir: dist });
    page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
  });
  afterAll(async () => { await page?.close(); await svc?.close(); await repo?.removeWhenFree(); await browser?.close(); });

  it('Delete zone asks, with "keep" chosen first; the question fits the screen', async () => {
    await page.goto(`http://127.0.0.1:${svc.port}/#/traders`); await page.getByTestId('trader-title').waitFor();
    await places().getByRole('button', { name: 'Zone settings, North Harbour' }).click();
    await page.getByRole('button', { name: 'Delete zone' }).click();
    const q = page.getByTestId('delete-zone-question');
    expect(await q.textContent()).toContain('2 placed traders stand inside it (ExpansionTraderMirek.Weapons, ExpansionTraderHelga.Medicals)');
    expect(await q.getByRole('radio', { name: /Keep them in traders\.map/ }).isChecked()).toBe(true);
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await page.screenshot({ path: join(shots, 't6-1-delete-zone.png') });
  });

  it('"Remove them too": the zone and its two traders show Going; Remove on the Old Mill trader too; four changes (the zone, its two traders, the third trader)', async () => {
    const q = page.getByTestId('delete-zone-question');
    await q.getByRole('radio', { name: /Remove them from traders\.map too/ }).check();
    await q.getByRole('button', { name: 'Delete zone' }).click();
    expect(await page.getByTestId('zone-going').textContent()).toContain('You chose to remove its 2 traders from traders.map too.');
    expect(await places().getByText('Going').count()).toBe(3);
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await page.screenshot({ path: join(shots, 't6-2-zone-going.png') });
    await places().getByRole('button', { name: 'Zone settings, Old Mill' }).click();
    await page.getByRole('button', { name: 'Remove ExpansionTraderBoris.Clothing, line 3' }).click();
    expect(await page.getByRole('button', { name: 'Undo remove ExpansionTraderBoris.Clothing, line 3' }).count()).toBe(1);
    expect(await page.getByTestId('tile-unsent').textContent()).toContain('4');
    // the panel never scrolls sideways: the table with its Undo remove button fits
    expect(await page.locator('.trd-panel').evaluate((e: HTMLElement) => e.scrollWidth <= e.clientWidth)).toBe(true);
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await page.screenshot({ path: join(shots, 't6-3-trader-going.png') });
  });

  it('Send, approve and apply: the zone file and traders.map are deleted (every line went, in one batch); rollback brings both back byte for byte', async () => {
    await page.getByRole('button', { name: 'Send 4 changes to Proposals' }).click();
    await expect.poll(async () => (await api('GET', '/api/proposals')).body.proposals.length, { timeout: 15000 }).toBe(2);
    const ps = (await api('GET', '/api/proposals')).body.proposals;
    expect(ps.map((p: any) => p.kind).sort()).toEqual(['trader-remove', 'zone-delete']);
    // both take lines out of traders.map: they go in one batch, and as every line goes, traders.map is deleted
    for (const p of ps) { expect(p.conflictsWith).toEqual([]); expect((await api('POST', `/api/proposals/${p.id}/approve`, {})).status).toBe(200); }
    const b2 = await api('POST', '/api/batches', { proposalIds: ps.map((p: any) => p.id) });
    expect(b2.status, JSON.stringify(b2.body)).toBe(201);
    expect(repo.exists(HARBOUR)).toBe(false);
    expect(b2.body.snapshotsVerified).toBe(true);
    expect(repo.exists(MAP)).toBe(false);
    expect(repo.git('status', '--porcelain', '--untracked-files=all').trim()).toBe('');
    await page.reload(); await page.getByTestId('trader-title').waitFor();
    expect(await places().getByRole('button', { name: 'Zone settings, North Harbour' }).count()).toBe(0);
    await page.screenshot({ path: join(shots, 't6-4-after-apply.png') });
    const first = (await api('GET', '/api/history')).body.batches.find((x: any) => x.batch === b2.body.batch);
    const pv = await api('POST', '/api/rollbacks/preview', { target: first.tags.before });
    expect((await api('POST', '/api/rollbacks', { target: first.tags.before, token: pv.body.token })).status).toBe(201);
    expect(text(HARBOUR)).toBe(zone('North Harbour', '10511.4', '5723.34'));
    expect(text(MAP)).toBe(MAP_TEXT);
    expect(problems).toEqual([]);
  });
});
