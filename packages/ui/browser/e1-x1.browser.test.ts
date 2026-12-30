// Block 5 (E1 and X1) in real Chromium at 2560 x 1440 against the real service, on COPIES of the real server-copy/ files plus one SYNTHETIC zone, in a
// throw-away Git repo: the project repository is never written. Percentages per category are sent, approved and applied; the changed files are put in
// the export folder and compared byte for byte; "I've copied them" starts the next list. Screenshots go to $STUDIO_SHOTS. Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
const BUNDLE = 'server-copy/mods/DayZ-Expansion-Bundle';
const MILL = `${BUNDLE}/traderzones/Old_Mill.json`;
const bytes = (p: string) => new Uint8Array(readFileSync(join(root, p)));
const list = (dir: string) => readdirSync(join(root, dir)).filter((f) => f.endsWith('.json')).map((f) => `${dir}/${f}`);
const have = [TYPES, LIMITS, `${BUNDLE}/traderzones/World.json`].every((p) => existsSync(join(root, p)));
const zone = '{\n    "m_Version": 6,\n    "m_DisplayName": "Old Mill",\n    "Position": [\n        3000.0,\n        1.95,\n        4000.0\n    ],\n    "Radius": 150.0,\n    "BuyPricePercent": 100.0,\n    "SellPricePercent": -1.0,\n    "Stock": {}\n}';

describe.skipIf(!existsSync(join(dist, 'index.html')) || !have)('Block 5: percentages per category, then export, in Chromium at 2560 x 1440', () => {
  let browser: any; let repo: TestRepo; let svc: RunningService; let page: any; const problems: string[] = [];
  const url = (hash: string) => `http://127.0.0.1:${svc.port}/#/${hash}`;
  const fits = () => page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
  const shot = (name: string) => page.screenshot({ path: join(shots, name) });
  const call = async (method: string, path: string, body: unknown): Promise<any> => (await fetch(`http://127.0.0.1:${svc.port}${path}`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    browser = await chromium.launch();
    const paths = [TYPES, LIMITS, 'server-copy/mpmissions/empty.deerisle/cfgeconomycore.xml', ...list(`${BUNDLE}/Market`), ...list(`${BUNDLE}/traders`), ...list(`${BUNDLE}/traderzones`), `${BUNDLE}/settings/MarketSettings.json`];
    repo = makeRepo({ attributes: true, files: { ...Object.fromEntries(paths.map((p) => [p, bytes(p)])), [MILL]: zone } });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0, staticDir: dist });
    page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(15000);
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
  });
  afterAll(async () => { await page?.close(); await svc?.close(); await repo?.removeWhenFree(); await browser?.close(); });

  it('Economy opens on Simple; a slider and a typed percentage show the new totals before anything is sent', async () => {
    await page.goto(url('economy')); await page.getByTestId('category-weapons').waitFor();
    await page.getByLabel('Percentage for food', { exact: true }).fill('150');
    await page.getByLabel('Percentage for weapons', { exact: true }).fill('125');
    expect(await page.getByTestId('category-weapons').textContent()).toContain('285 items change');
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await shot('e1-1-simple.png');
    expect(Buffer.from(repo.read(TYPES)).equals(Buffer.from(bytes(TYPES)))).toBe(true);
  });

  it('Send makes one proposal per category; the proposal lists every item; approving writes only nominal and min', async () => {
    await page.getByRole('button', { name: 'Send to Proposals' }).click(); await page.getByTestId('sent-banner').waitFor();
    await page.goto(url('proposals')); await page.getByText('weapons: 125%').first().click();
    await page.getByText('food: 150%').first().waitFor();
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await shot('e1-2-proposal.png');
    await page.getByRole('button', { name: /^Approve 2/ }).click(); await page.getByTestId('batch-banner').waitFor({ timeout: 60000 });
    const before = Buffer.from(bytes(TYPES)).toString('latin1').split('\n'); const after = Buffer.from(repo.read(TYPES)).toString('latin1').split('\n');
    expect(after.length).toBe(before.length);
    const moved = after.map((l, i) => [before[i]!, l] as const).filter(([a, b]) => a !== b);
    expect(moved.filter(([, l]) => l.includes('<nominal>')).length).toBe(285 + 33);
    // on every changed line only the number differs
    expect(moved.filter(([a, b]) => !/<(nominal|min)>/.test(b) || a.replace(/\d+/, '#') !== b.replace(/\d+/, '#')).length).toBe(0);
  });

  it('a proposal changed in another window is not approved: it is shown as it is now, unticked, and nothing is written (Codex X-5)', async () => {
    const was = Buffer.from(repo.read(TYPES));
    const p = await call('POST', '/api/proposals', { kind: 'types-percent', file: TYPES, category: 'tools', percent: 110 });
    await page.goto(url('economy')); await page.getByRole('heading', { name: 'Economy: how much spawns' }).waitFor(); await page.goto(url('proposals')); await page.getByText('tools: 110%').first().waitFor();
    await call('PATCH', `/api/proposals/${p.id}`, { percent: 300, revision: p.revision });
    await page.getByRole('button', { name: /^Approve 1/ }).click();
    await page.getByRole('alert').waitFor();
    expect(await page.getByRole('alert').textContent()).toContain(`${p.id} was changed after you looked at it, so it was not approved.`);
    await page.getByText('tools: 300%').first().waitFor();
    expect(await page.getByRole('checkbox', { name: /^Select tools/ }).isChecked()).toBe(false);
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await shot('x5-1-changed.png');
    expect(Buffer.from(repo.read(TYPES)).equals(was)).toBe(true);
    problems.splice(0); // Chromium itself logs the refused request (409) as an error
    await call('POST', `/api/proposals/${p.id}/reject`, {});
  });

  it('Export lists the changed and the deleted file with the checks', async () => {
    await page.goto(url('traders')); await page.getByTestId('trader-title').waitFor();
    await page.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Zone settings, Old Mill' }).click();
    await page.getByRole('button', { name: 'Delete zone' }).click();
    const q = page.getByTestId('delete-zone-question'); if (await q.count()) await q.getByRole('button', { name: 'Delete zone' }).click();
    await page.getByRole('button', { name: /^Send 1 change/ }).click();
    await expect.poll(async () => ((await (await fetch(`http://127.0.0.1:${svc.port}/api/proposals`)).json()) as any).proposals.filter((p: any) => p.kind === 'zone-delete').length, { timeout: 15000 }).toBe(1);
    await page.getByTestId('sent-banner').waitFor(); // the send is finished: leaving earlier rightly asks "A send is still running"
    await page.goto(url('proposals')); await page.getByRole('button', { name: /^Approve 1/ }).click(); await page.getByTestId('batch-banner').waitFor({ timeout: 60000 });
    await page.getByRole('link', { name: 'Export and Validate' }).click();
    await page.getByText("2 files changed since Studio's first change").waitFor({ timeout: 60000 });
    const rows = await page.getByRole('table', { name: 'Changed files' }).locator('tbody tr').allInnerTexts();
    expect(rows.map((r: string) => r.replace(/\s+/g, ' ').trim())).toEqual(['mods/DayZ-Expansion-Bundle/traderzones/Old_Mill.json Would delete deleted in B-0002', 'mpmissions/empty.deerisle/db/types.xml Replace 318 items (B-0001)']);
    expect(await page.getByTestId(/^check-/).count()).toBe(8);
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await shot('x1-1-check.png');
  });

  it('Make the export folder: only the changed file is in it, byte for byte, with the stop-the-server reminder and the file to delete', async () => {
    expect(await page.getByRole('button', { name: 'Make the export folder' }).isDisabled()).toBe(true); expect(await page.getByTestId('would-delete').locator('li').allInnerTexts()).toEqual(['mods/DayZ-Expansion-Bundle/traderzones/Old_Mill.json']);
    await page.getByTestId('would-delete').getByRole('checkbox').check(); await page.getByRole('button', { name: 'Make the export folder' }).click(); await page.getByTestId('made').waitFor({ timeout: 60000 });
    const dir = join(repo.root, 'studio/export/E-0001');
    const made = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name);
    expect(made).toEqual(['types.xml']);
    expect(Buffer.from(readFileSync(join(dir, 'mpmissions/empty.deerisle/db/types.xml'))).equals(Buffer.from(repo.read(TYPES)))).toBe(true);
    expect(await page.getByText('Stop the server first.').isVisible()).toBe(true);
    expect(await page.getByText('Delete on the server:').textContent()).toContain('mods/DayZ-Expansion-Bundle/traderzones/Old_Mill.json');
    expect(await page.getByRole('button', { name: "I've copied them" }).isDisabled()).toBe(true);
    await page.getByRole('checkbox').check();
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await shot('x1-2-made.png');
  });

  it('"I\'ve copied them": the list is empty and the next one starts from there', async () => {
    await page.getByRole('button', { name: "I've copied them" }).click(); await page.getByTestId('copied-banner').waitFor({ timeout: 60000 });
    await page.getByText('Nothing to copy').waitFor();
    expect(await page.getByTestId('copied-banner').evaluate((e: HTMLElement) => e.clientHeight)).toBeLessThan(120);
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await shot('x1-3-copied.png');
  });

  it('a folder made but not marked as copied, then a restore: both files stay on the list, and Studio asks about that folder before it makes another (Codex X-1, X-7)', async () => {
    await page.getByRole('button', { name: 'List everything since the start' }).click();
    await page.getByTestId('would-delete').getByRole('checkbox').check(); await page.getByRole('button', { name: 'Make the export folder' }).click(); await page.getByTestId('made').waitFor({ timeout: 60000 });
    const target = 'studio/B-0001-before'; const { token } = await call('POST', '/api/rollbacks/preview', { target }); await call('POST', '/api/rollbacks', { target, token });
    expect(Buffer.from(repo.read(TYPES)).equals(Buffer.from(bytes(TYPES)))).toBe(true);
    await page.getByRole('button', { name: 'Check again' }).click(); await page.getByTestId('not-current').waitFor({ timeout: 60000 });
    await page.getByRole('button', { name: 'Make a new folder' }).click();
    const q = page.getByRole('group', { name: 'Did you copy E-0002 to your server?' }); await q.waitFor();
    expect(await fits()).toEqual({ w: 2560, h: 1440 });
    await shot('x1-5-question.png');
    await q.getByRole('button', { name: 'No, or only part of it' }).click(); await page.getByText('Made and checked: 2 files').waitFor({ timeout: 60000 });
    const dir = join(repo.root, 'studio/export/E-0003');
    expect(Buffer.from(readFileSync(join(dir, 'mpmissions/empty.deerisle/db/types.xml'))).equals(Buffer.from(bytes(TYPES)))).toBe(true);
    expect(readFileSync(join(dir, MILL.replace('server-copy/', '')), 'utf8')).toBe(zone);
    await page.getByRole('checkbox').check(); await page.getByRole('button', { name: "I've copied them" }).click(); await page.getByTestId('copied-banner').waitFor({ timeout: 60000 });
    await page.getByText('List everything since the start').click(); await page.getByRole('button', { name: 'List only what changed since you last copied' }).click();
    await page.getByText('Nothing to copy').waitFor({ timeout: 60000 });
  });

  it('a file changed outside Studio is a "Fix" and stops the export until it is put back', async () => {
    const extra = join(repo.root, BUNDLE, 'traders', 'Extra_By_Hand.json');
    writeFileSync(extra, '{}');
    await page.getByRole('button', { name: 'Check again' }).click();
    await page.getByText(/^1 to fix/).waitFor({ timeout: 60000 });
    expect(await page.getByTestId('check-outside').textContent()).toContain('Extra_By_Hand.json');
    await page.getByRole('button', { name: 'List everything since the start' }).click();
    await page.getByRole('button', { name: 'Make the export folder' }).waitFor({ timeout: 60000 });
    expect(await page.getByRole('button', { name: 'Make the export folder' }).isDisabled()).toBe(true);
    await shot('x1-4-fix.png');
    rmSync(extra);
    await page.getByRole('button', { name: 'Check again' }).click();
    await page.getByText(/^0 to fix/).waitFor({ timeout: 60000 });
    expect(await page.getByRole('button', { name: 'Make the export folder' }).isDisabled()).toBe(false);
    expect(problems).toEqual([]);
  });
});
