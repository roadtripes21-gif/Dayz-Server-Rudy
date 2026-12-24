// Drives the built Economy screen (S-04) in real Chromium at 2560 x 1440 against the real service, on COPIES of the real
// Deer Isle files from server-copy/ (copied into a throw-away Git repo; the project repository is never written).
// Expected counts are worked out from the file text in this test, not typed in. Screenshots go to $STUDIO_SHOTS.
// Run `npx vite build` in packages/ui first.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTypes, parseLimits, proposeMin } from '@studio/core';
import { makeRepo, type TestRepo } from '../../service/test/helpers';
import { startService, type RunningService } from '../../service/src/index';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../../../', import.meta.url));
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const shots = process.env.STUDIO_SHOTS ?? join(tmpdir(), 'studio-shots');
const MISSION = 'server-copy/mpmissions/empty.deerisle';
const REAL = { types: `${MISSION}/db/types.xml`, limits: `${MISSION}/cfglimitsdefinition.xml`, user: `${MISSION}/cfglimitsdefinitionuser.xml`,
  expansion: 'server-copy/mods/DayZ-Expansion-Bundle/expansion_types.xml', collect: 'server-copy/mods/Mega Collectibles Pack/Collectibles_13CiaInk_Types.xml' };
const haveReal = Object.values(REAL).every((p) => existsSync(join(root, p)));

let repo: TestRepo; let svc: RunningService; let browser: any; let page: any; const problems: string[] = [];
const bytes = (p: string) => new Uint8Array(readFileSync(join(root, p)));
const doc = parseTypes(haveReal ? bytes(REAL.types) : new Uint8Array());
const limits = parseLimits(haveReal ? bytes(REAL.limits) : new Uint8Array(), haveReal ? bytes(REAL.user) : undefined);
const items = doc.entries;
const count = (f: (e: (typeof items)[number]) => boolean) => items.filter(f).length;

describe.skipIf(!existsSync(join(dist, 'index.html')) || !haveReal)('S-04 Economy in Chromium at 2560 x 1440 (real Deer Isle files)', () => {
  beforeAll(async () => {
    mkdirSync(shots, { recursive: true });
    const files: Record<string, Uint8Array> = {};
    for (const p of Object.values(REAL)) files[p] = bytes(p);
    repo = makeRepo({ attributes: true, files });
    svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: ':memory:', port: 0, staticDir: dist });
    browser = await chromium.launch();
    page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 });
    await page.addInitScript(() => { try { localStorage.setItem('studio.economy.mode.v1', 'advanced'); } catch { /* no storage on a blank page */ } }); // E1: these tests are about the item list, which is now the Advanced view
    page.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e: Error) => problems.push(`pageerror: ${e.message}`));
    page.on('requestfailed', (r: any) => problems.push(`requestfailed: ${r.url()}`));
    page.on('request', (r: any) => { if (!r.url().startsWith(`http://127.0.0.1:${svc.port}`) && !r.url().startsWith('data:')) problems.push(`outside request: ${r.url()}`); });
  });
  afterAll(async () => { await browser?.close(); await svc?.close(); await repo?.removeWhenFree(); });
  const shown = () => page.getByTestId(/^item-/).count();
  // T2 (DV-058): the Group, Tier and Usage rows are folded by default; open them first (opening changes no filter).
  const openFilters = async () => { const b = page.getByRole('button', { name: 'Show filters' }); if (await b.count()) await b.click(); };
  const filterRow = async (group: string) => { await openFilters(); return page.getByRole('group', { name: group, exact: true }); };
  const chip = (group: string, name: RegExp) => ({ click: async () => (await filterRow(group)).getByRole('button', { name }).click() });

  it('opens at #/economy, fits 2560 x 1440 with no page scroll, lists every item, and makes no outside requests', async () => {
    await page.goto(`http://127.0.0.1:${svc.port}/#/economy`);
    await page.getByText(new RegExp(`Showing ${items.length} of ${items.length} items`)).waitFor();
    const m = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, h1: document.querySelector('h1')!.textContent }));
    expect(m).toEqual({ w: 2560, h: 1440, h1: 'Economy: how much spawns' });
    expect(await shown()).toBe(items.length);
    expect(await page.getByLabel('Types file').inputValue()).toBe(REAL.types);
    expect(await page.getByRole('link', { name: 'Economy' }).getAttribute('href')).toBe('#/economy');
    await page.screenshot({ path: join(shots, 's04-1-overview.png') });
  });
  it('the group chips carry the real category counts, in the order cfglimitsdefinition gives', async () => {
    const chips: string[] = await (await filterRow('Group')).getByRole('button').allTextContents();
    const expected = ['All' + items.length, ...[...limits.categories].map((c) => ({ c, n: count((e) => e.category === c) })).filter((x) => x.n).map((x) => x.c + x.n)];
    const none = count((e) => e.category === null);
    if (none) expected.push('No category' + none);
    expect(chips).toEqual(expected);
  });
  it('No category is its own group with the warning', async () => {
    const none = count((e) => e.category === null);
    await chip('Group', /^No category/).click();
    await page.getByText(new RegExp(`Showing ${none} of`)).waitFor();
    expect(await shown()).toBe(none);
    expect(await page.getByRole('note').textContent()).toMatch(/no category/i);
    await page.screenshot({ path: join(shots, 's04-2-no-category.png') });
    await chip('Group', /^All/).click();
  });
  it('the Tier filter works on the whole set: Tier3 shows every item that has Tier3, whatever else it has', async () => {
    const n = count((e) => e.tiers.includes('Tier3'));
    await chip('Tier', /^Tier3$/).click();
    await page.getByText(new RegExp(`Showing ${n} of`)).waitFor();
    expect(await shown()).toBe(n);
    const multi = items.find((e) => e.tiers.includes('Tier3') && e.tiers.length > 1)!;
    const rowText = await page.getByTestId(`item-${multi.name}`).first().textContent();
    for (const t of multi.tiers) expect(rowText).toContain(t);
    await page.screenshot({ path: join(shots, 's04-3-tier-filter.png') });
    await chip('Tier', /^All$/).click();
  });
  it('a nominal 0 item (if the file has one) is listed and can be edited, and the min follows the 60% rule', async () => {
    const zero = items.find((e) => !e.locked && e.nominal?.value === 0 && e.min?.value === 0);
    if (!zero) return;
    const box = page.getByLabel(`Nominal for ${zero.name}`, { exact: true });
    await box.scrollIntoViewIfNeeded();
    await box.fill('11');
    await page.getByTestId(`item-${zero.name}`).getByText(/computed min 7/i).waitFor(); // 60% of 11 = 6.6, rounded up
    expect(await page.getByLabel(`Min for ${zero.name}`, { exact: true }).inputValue()).toBe('7');
    await box.fill('0');
    await page.getByLabel(`Min for ${zero.name}`, { exact: true }).waitFor();
    expect(await page.getByRole('button', { name: /^Send (\d+ changes? |changes )?to Proposals$/ }).isDisabled()).toBe(true);
  });
  it('edits one real item: the min follows the rules, the owner can change it, and it goes to Proposals', async () => {
    const e = items.find((x) => !x.locked && x.nominal!.value >= 10 && x.min!.value > 0 && x.min!.value < x.nominal!.value && x.category !== null)!;
    const newNominal = e.nominal!.value * 2;
    const computed = proposeMin(e.nominal!.value, e.min!.value, newNominal).min;
    const nb = page.getByLabel(`Nominal for ${e.name}`, { exact: true });
    await nb.scrollIntoViewIfNeeded();
    await nb.fill(String(newNominal));
    await page.getByTestId(`item-${e.name}`).getByText(new RegExp(`computed min ${computed}`, 'i')).waitFor();
    expect(await page.getByLabel(`Min for ${e.name}`, { exact: true }).inputValue()).toBe(String(computed));
    const mine = computed + 1;
    await page.getByLabel(`Min for ${e.name}`, { exact: true }).fill(String(mine));
    await page.getByTestId(`item-${e.name}`).getByText(new RegExp(`you set ${mine}`)).waitFor();
    await page.screenshot({ path: join(shots, 's04-4-edit.png') });
    await page.getByRole('button', { name: 'Send 1 change to Proposals' }).click();
    const banner = page.getByTestId('sent-banner');
    await banner.waitFor();
    expect(await banner.textContent()).toMatch(/1 proposal made\. Nothing is written until you approve it\./);
    expect(Buffer.from(repo.read(REAL.types)).equals(Buffer.from(bytes(REAL.types)))).toBe(true); // nothing written
    await page.screenshot({ path: join(shots, 's04-5-sent.png') });
    // the loop: open Proposals, approve and apply, and check that exactly the nominal and min bytes changed
    await banner.getByRole('link', { name: 'Open Proposals' }).click();
    await page.getByTestId('proposal-P-0001').waitFor();
    await page.getByRole('button', { name: /^Approve 1 selected$/ }).click();
    await page.getByTestId('batch-banner').waitFor();
    const before = new TextDecoder().decode(bytes(REAL.types));
    const after = new TextDecoder().decode(repo.read(REAL.types));
    const expectedAfter = before.replace(
      new RegExp(`(<type name="${e.name}">[\\s\\S]*?<nominal>)${e.nominal!.value}(</nominal>[\\s\\S]*?<min>)${e.min!.value}(</min>)`),
      `$1${newNominal}$2${mine}$3`);
    expect(after).toBe(expectedAfter);
    expect(after).not.toBe(before);
  });
  it('undefined categories form their own group with a warning (a real mod file), and the real category name is shown', async () => {
    await page.goto(`http://127.0.0.1:${svc.port}/#/economy`);
    await page.getByLabel('Types file').selectOption(REAL.expansion);
    await page.getByText(/Showing \d+ of \d+ items/).waitFor();
    const ex = parseTypes(bytes(REAL.expansion)).entries;
    const undef = ex.filter((e) => e.category !== null && !limits.categories.has(e.category));
    await chip('Group', /^Not defined in cfglimitsdefinition/).click();
    await page.getByText(new RegExp(`Showing ${undef.length} of`)).waitFor();
    expect(await page.getByRole('note').filter({ hasText: 'These categories are used' }).textContent()).toContain(undef[0]!.category!);
    expect(await page.getByTestId(`section-${undef[0]!.category}`).textContent()).toMatch(/not defined in cfglimitsdefinition/i);
    await page.screenshot({ path: join(shots, 's04-6-undefined-category.png') });
  });
  it('a case mismatch and an undefined tier are warnings, not errors, with their reason on hover', async () => {
    await page.getByLabel('Types file').selectOption(REAL.collect);
    await page.getByText(/Showing \d+ of \d+ items/).waitFor();
    const lower = parseTypes(bytes(REAL.collect)).entries.find((e) => e.tiers.some((t) => limits.values.has(t.charAt(0).toUpperCase() + t.slice(1)) && !limits.values.has(t)))!;
    const bad = lower.tiers.find((t) => !limits.values.has(t))!;
    const pill = page.getByTestId(`item-${lower.name}`).first().getByText(bad, { exact: true });
    expect(await pill.getAttribute('title')).toMatch(/only by case/);
    expect(await page.getByRole('alert').count()).toBe(0);
    expect(await page.getByRole('complementary', { name: 'Advisor' }).textContent()).toMatch(/only by case/);
    await page.getByTestId(`item-${lower.name}`).first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(shots, 's04-7-case-warning.png') });
  });

  /** Types one character at a time into a box and returns, for each key, ms from the input event to two animation frames later. */
  const keystrokes = (label: string, text: string): Promise<number[]> => page.evaluate(async ({ label, text }: { label: string; text: string }) => {
    const el = document.querySelector(`[aria-label="${label}"]`) as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    const out: number[] = []; let v = el.value;
    for (const ch of text) {
      v += ch;
      const t0 = performance.now();
      set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      out.push(performance.now() - t0);
    }
    return out;
  }, { label, text });
  const stats = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y); return { n: a.length, median: Math.round(a[Math.floor(a.length / 2)]!), max: Math.round(a[a.length - 1]!) }; };
  const search = () => page.getByRole('searchbox', { name: 'Search items by name' });

  it('typing in the search box, the nominal box and the min box stays responsive with all rows on screen (measured)', async () => {
    await page.goto(`http://127.0.0.1:${svc.port}/#/economy`);
    await page.reload();
    await page.getByText(new RegExp(`Showing ${items.length} of ${items.length} items`)).waitFor();
    expect(await shown()).toBe(items.length);
    const searchKeys = stats(await keystrokes('Search items by name', 'optic'));
    await search().fill('');
    await page.getByText(new RegExp(`Showing ${items.length} of ${items.length} items`)).waitFor();
    const e = items.find((x) => !x.locked && x.nominal!.value > 0 && x.min!.value > 0)!;
    const nominalKeys = stats(await keystrokes(`Nominal for ${e.name}`, '123'));
    const minKeys = stats(await keystrokes(`Min for ${e.name}`, '45'));
    await page.getByLabel(`Nominal for ${e.name}`, { exact: true }).fill(String(e.nominal!.value));
    await page.getByLabel(`Min for ${e.name}`, { exact: true }).fill(String(e.min!.value));
    // ms per key, from the input event to two animation frames later (headless Chromium, all rows on screen)
    writeFileSync(join(shots, 'responsiveness.json'), JSON.stringify({ rows: items.length, search: searchKeys, nominal: nominalKeys, min: minKeys }, null, 1));
    for (const k of [searchKeys, nominalKeys, minKeys]) expect(k.max).toBeLessThan(3000);
  });
  it('search: narrows by part of a name (any case), works with the chips, counts the result, and clears', async () => {
    await page.reload();
    await page.getByText(new RegExp(`Showing ${items.length} of ${items.length} items`)).waitFor();
    const q = 'acog';
    const hit = (n: string) => n.toLowerCase().includes(q);
    const n = count((e) => hit(e.name));
    await search().fill('ACOG');
    await page.getByText(new RegExp(`Showing ${n} of ${items.length} items`)).waitFor();
    expect(await shown()).toBe(n);
    const t3 = count((e) => hit(e.name) && e.tiers.includes('Tier3'));
    await chip('Tier', /^Tier3$/).click();
    await page.getByText(new RegExp(`Showing ${t3} of ${items.length} items`)).waitFor();
    expect(await shown()).toBe(t3);
    await page.screenshot({ path: join(shots, 's04-8-search.png') });
    await chip('Tier', /^All$/).click();
    await page.getByRole('button', { name: 'Clear search' }).click();
    await page.getByText(new RegExp(`Showing ${items.length} of ${items.length} items`)).waitFor();
    expect(await search().inputValue()).toBe('');
  });
  it('search: an item with an unsent edit stays on screen with its edit when the search changes', async () => {
    const e = items.find((x) => !x.locked && x.nominal!.value > 0 && x.min!.value > 0 && !x.name.toLowerCase().includes('acog'))!;
    const nb = page.getByLabel(`Nominal for ${e.name}`, { exact: true });
    await nb.fill(String(e.nominal!.value + 1));
    await page.getByTestId(`item-${e.name}`).getByText(/computed min/i).waitFor();
    await search().fill('acog');
    const n = count((x) => x.name.toLowerCase().includes('acog'));
    await page.getByText(new RegExp(`Showing ${n + 1} of ${items.length} items`)).waitFor();
    expect(await page.getByLabel(`Nominal for ${e.name}`, { exact: true }).inputValue()).toBe(String(e.nominal!.value + 1));
    await page.getByTestId(`item-${e.name}`).scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(shots, 's04-9-search-kept-edit.png') });
    await page.getByRole('button', { name: 'Clear search' }).click();
    await page.getByLabel(`Nominal for ${e.name}`, { exact: true }).fill(String(e.nominal!.value));
    await page.getByLabel(`Min for ${e.name}`, { exact: true }).fill(String(e.min!.value));
    await page.getByText(/No changes yet/).waitFor();
  });
  it('mod file: a clear notice that a mod update may overwrite the edits, and editing stays allowed; the vanilla file has no notice', async () => {
    await page.reload();
    await page.getByText(/Showing \d+ of \d+ items/).waitFor();
    expect(await page.getByTestId('mod-notice').count()).toBe(0);
    await page.getByLabel('Types file').selectOption(REAL.collect);
    const note = page.getByTestId('mod-notice');
    await note.waitFor();
    expect(await note.textContent()).toMatch(/mod update may overwrite/);
    expect(await note.textContent()).toMatch(/D-018/);
    const first = parseTypes(bytes(REAL.collect)).entries.find((x) => !x.locked)!;
    await page.getByTestId(`item-${first.name}`).first().waitFor();
    expect(await page.getByLabel(`Nominal for ${first.name}`, { exact: true }).isDisabled()).toBe(false);
    await page.screenshot({ path: join(shots, 's04-10-mod-notice.png') });
  });
  it('unsent edits: switching the Types file asks first (Cancel focused, Escape cancels); only the confirm button discards', async () => {
    const first = parseTypes(bytes(REAL.collect)).entries.find((x) => !x.locked && x.min!.value > 0)!;
    await page.getByLabel(`Min for ${first.name}`, { exact: true }).fill(String(first.min!.value + 1));
    await page.getByLabel('Types file').selectOption(REAL.types);
    const dlg = page.getByRole('dialog');
    await dlg.waitFor();
    expect(await dlg.textContent()).toMatch(/1 unsent change/);
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('Cancel');
    expect(await page.getByLabel('Types file').inputValue()).toBe(REAL.collect);
    await page.screenshot({ path: join(shots, 's04-11-discard-confirm.png') });
    await page.keyboard.press('Escape');
    await dlg.waitFor({ state: 'detached' });
    expect(await page.getByLabel(`Min for ${first.name}`, { exact: true }).inputValue()).toBe(String(first.min!.value + 1));
    await page.getByLabel('Types file').selectOption(REAL.types);
    await dlg.waitFor();
    await dlg.getByRole('button', { name: 'Discard the edits and switch' }).click();
    await page.getByText(new RegExp(`Showing ${items.length} of ${items.length} items`)).waitFor();
    expect(await page.getByLabel('Types file').inputValue()).toBe(REAL.types);
    expect(await page.getByTestId('mod-notice').count()).toBe(0);
    await page.getByLabel('Types file').selectOption(REAL.collect);
    await page.getByTestId(`item-${first.name}`).first().waitFor();
    expect(await page.getByLabel(`Min for ${first.name}`, { exact: true }).inputValue()).toBe(String(first.min!.value)); // the edit is gone
  });

  // ---- step 7c: real Tab key, real mouse clicks, real reload ----
  const ready = async () => { await page.goto(`http://127.0.0.1:${svc.port}/#/economy`); await page.evaluate(() => localStorage.clear()); /* T2: no remembered filters */ await page.reload(); await page.getByText(new RegExp(`Showing ${items.length} of ${items.length} items`)).waitFor(); };
  const editable = items.filter((x) => !x.locked && x.nominal!.value > 0 && x.min!.value > 0 && x.nominal!.value < 900);
  const active = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.textContent?.trim() ?? '');
  const route = () => page.evaluate(() => ({ hash: location.hash, h1: document.querySelector('h1')!.textContent }));
  const liveMin = async (x: { name: string }) => Number(await page.getByLabel(`Min for ${x.name}`, { exact: true }).inputValue());
  const clickAt = async (loc: any) => { const b = await loc.boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); };

  it('step 7c: leaving with unsent edits asks first; the dialog is modal for real clicks, Tab, Shift+Tab and Escape', async () => {
    await ready();
    const e = editable[0]!; const m0 = await liveMin(e);
    await page.getByLabel(`Min for ${e.name}`, { exact: true }).fill(String(m0 + 1));
    const history = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /History/ });
    await history.focus();
    await history.click();
    const dlg = page.getByRole('dialog');
    await dlg.waitFor();
    expect(await dlg.textContent()).toMatch(/You have 1 unsent change\. Leave and lose it\?/);
    expect(await active()).toBe('Cancel');
    expect(await route()).toEqual({ hash: '#/economy', h1: 'Economy: how much spawns' });
    await page.screenshot({ path: join(shots, 's04-12-leave-dialog.png') });
    // real mouse clicks at the sidebar links' positions land on the dark cover: nothing happens
    for (const name of [/Proposals/, /Economy/, /History/]) await clickAt(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }));
    await clickAt(page.getByRole('heading', { level: 1 }));
    expect(await route()).toEqual({ hash: '#/economy', h1: 'Economy: how much spawns' });
    expect(await dlg.count()).toBe(1);
    // Tab and Shift+Tab: 25 presses each way, focus only ever on the dialog's two buttons
    const seen = new Set<string>();
    for (let i = 0; i < 25; i++) { await page.keyboard.press('Tab'); seen.add(await active()); }
    for (let i = 0; i < 25; i++) { await page.keyboard.press('Shift+Tab'); seen.add(await active()); }
    expect([...seen].sort()).toEqual(['Cancel', 'Leave and discard the edits']);
    expect(await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'))).toBe(true);
    // the browser's back button cannot leave either
    await page.goBack().catch(() => {});
    expect((await route()).h1).toBe('Economy: how much spawns');
    await page.keyboard.press('Escape');
    await dlg.waitFor({ state: 'detached' });
    expect(await page.getByLabel(`Min for ${e.name}`, { exact: true }).inputValue()).toBe(String(m0 + 1));
    expect(await page.evaluate(() => document.activeElement?.textContent)).toMatch(/History/);
    // only the explicit leave button leaves
    await history.click();
    await dlg.waitFor();
    await dlg.getByRole('button', { name: 'Leave and discard the edits' }).click();
    await page.getByRole('heading', { level: 1, name: /History/ }).waitFor();
    expect((await route()).hash).toBe('#/history');
  });
  it('step 7c: the file-switch dialog blocks the sidebar and traps Tab in the real browser too', async () => {
    await ready();
    const e = editable[0]!; const m0 = await liveMin(e);
    await page.getByLabel(`Min for ${e.name}`, { exact: true }).fill(String(m0 + 1));
    await page.getByLabel('Types file').focus(); // as a person would: the drop-down has focus when it is used
    await page.getByLabel('Types file').selectOption(REAL.collect);
    const dlg = page.getByRole('dialog');
    await dlg.waitFor();
    expect(await dlg.textContent()).toMatch(/Switch file/);
    await clickAt(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Proposals/ }));
    expect((await route()).hash).toBe('#/economy');
    for (let i = 0; i < 20; i++) { await page.keyboard.press('Tab'); expect(['Cancel', 'Discard the edits and switch']).toContain(await active()); }
    await page.keyboard.press('Escape');
    await dlg.waitFor({ state: 'detached' });
    expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('Types file');
    expect(await page.getByLabel('Types file').inputValue()).toBe(REAL.types);
  });
  it('step 7c: numbers outside 0 to 999 are refused on screen and cannot be sent; the service refuses them as well', async () => {
    await ready();
    const proposalsBefore = await page.evaluate(async () => (await (await fetch('/api/proposals')).json()).proposals.length);
    const e = editable[1]!;
    const box = page.getByLabel(`Nominal for ${e.name}`, { exact: true });
    const row = page.getByTestId(`item-${e.name}`).first();
    const send = page.getByRole('button', { name: /^Send/ });
    for (const v of ['1000', '99999', '2147483647', '2147483648', '-5', '1.5', 'abc', '']) {
      await box.fill(v);
      if (v === '') { expect(await send.isDisabled()).toBe(true); continue; }
      expect(await row.getByText('Use a whole number from 0 to 999 in both boxes.').count()).toBe(1);
      expect(await send.isDisabled()).toBe(true);
    }
    await box.fill(''); await box.focus(); await page.keyboard.insertText('123456789012345'); // a paste
    expect(await box.inputValue()).toBe('123456789012345');
    expect(await send.isDisabled()).toBe(true);
    await row.scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(shots, 's04-13-number-refused.png') });
    await box.fill('0'); await page.getByText(/Computed min 0/).first().waitFor();
    expect(await send.isDisabled()).toBe(false); // nominal 0 is valid
    await box.fill('999'); await row.getByText(/Computed min/).waitFor();
    expect(await send.isDisabled()).toBe(false);
    for (const nominal of [1000, 2147483648, -1, 1.5]) {
      const r = (await fetch(`http://127.0.0.1:${svc.port}/api/proposals`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'types', file: REAL.types, name: e.name, nominal }) })).status; // from the test, not the page, so the page's console stays clean
      expect(r).toBe(400);
    }
    const open = await page.evaluate(async () => (await (await fetch('/api/proposals')).json()).proposals.length);
    expect(open).toBe(proposalsBefore); // nothing was made
  });
  it('step 7c: an edited item stays on screen when a chip would hide it, with the note; Send N matches what is on screen', async () => {
    await ready();
    const [a, b, c] = [editable[2]!, editable[3]!, editable[4]!];
    for (const [x, v] of [[a, 1], [b, 2], [c, 3]] as const) await page.getByLabel(`Min for ${x.name}`, { exact: true }).fill(String((await liveMin(x)) + v));
    const groups = (await filterRow('Group')).getByRole('button');
    const names: string[] = await groups.allTextContents();
    const other = names.findIndex((n, i) => i > 0 && ![a, b, c].some((x) => n.startsWith(x.category ?? '\u0000')));
    await groups.nth(other).click();
    const note = page.getByTestId('kept-note');
    expect(await note.textContent()).toMatch(/^[123] shown only because of unsent edits\.$/);
    for (const x of [a, b, c]) expect(await page.getByTestId(`item-${x.name}`).count()).toBeGreaterThan(0);
    expect(await page.getByRole('button', { name: 'Send 3 changes to Proposals' }).isEnabled()).toBe(true);
    await page.getByTestId(`item-${a.name}`).first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(shots, 's04-14-kept-by-edit.png') });
    await (await filterRow('Tier')).getByRole('button', { name: 'No tier' }).click();
    await (await filterRow('Usage')).getByRole('button', { name: 'No usage' }).click();
    await search().fill('zzzz-no-such-item');
    expect(await page.getByTestId(/^item-/).count()).toBe(3);
    expect(await note.textContent()).toBe('3 shown only because of unsent edits.');
    expect(await page.getByRole('button', { name: 'Send 3 changes to Proposals' }).isEnabled()).toBe(true);
  });
  it('step 7c: typing fast in several rows keeps every value, and only those rows are edited', async () => {
    await ready();
    const rows = editable.slice(5, 9);
    for (const x of rows) { const m = page.getByLabel(`Min for ${x.name}`, { exact: true }); await m.click(); await page.keyboard.press('Control+A'); await page.keyboard.type('77', { delay: 0 }); }
    for (const x of rows) expect(await page.getByLabel(`Min for ${x.name}`, { exact: true }).inputValue()).toBe('77');
    expect(await page.getByRole('button', { name: /^Send 4 changes/ }).isEnabled()).toBe(true);
    expect(await page.locator('tr.pick').count()).toBe(4);
  });
  it('step 7c: reload and closing the tab warn only while there are unsent edits', async () => {
    await ready();
    const kinds: string[] = [];
    page.on('dialog', async (d: any) => { kinds.push(d.type()); await d.accept(); });
    await page.reload();
    await page.getByText(new RegExp(`Showing ${items.length} of ${items.length} items`)).waitFor();
    expect(kinds).toEqual([]); // no edits: nobody is warned
    const e = editable[0]!; const m0 = await liveMin(e);
    await page.getByLabel(`Min for ${e.name}`, { exact: true }).fill(String(m0 + 1));
    expect(await page.evaluate(() => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; })).toBe(true);
    await page.reload();
    await page.getByText(new RegExp(`Showing ${items.length} of ${items.length} items`)).waitFor();
    expect(kinds).toEqual(['beforeunload']);
    expect(await liveMin(e)).toBe(m0); // the edit is gone after the reload
    await page.getByLabel(`Min for ${e.name}`, { exact: true }).fill(String(m0 + 1));
    await page.getByLabel(`Min for ${e.name}`, { exact: true }).fill(String(m0)); // put back: not an unsent edit
    expect(await page.evaluate(() => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; })).toBe(false);
    page.removeAllListeners('dialog');
  });
  it('had no console errors or warnings, failed requests or requests outside Studio', () => { expect(problems).toEqual([]); });
});
