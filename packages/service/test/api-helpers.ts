// Helpers for the service API tests: a throw-away Git repo with SYNTHETIC fixtures (labelled, GR-033) and a real HTTP
// service started on 127.0.0.1 with a random port. The real project repository is never used.
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { afterAll } from 'vitest';
import { makeRepo, type TestRepo } from './helpers';
import { startService, type RunningService } from '../src/index';
import { ownerFetch } from './seen';

export const TYPES = 'server-copy/mpmissions/empty.deerisle/db/types.xml';
export const MARKET = 'server-copy/mods/DayZ-Expansion-Bundle/Market/Test_Category.json';
export const SETTINGS = 'server-copy/mods/DayZ-Expansion-Bundle/settings/MarketSettings.json';
export const ZONE = 'server-copy/mods/DayZ-Expansion-Bundle/traderzones/Test.json';
export const MAP = 'server-copy/mods/DayZ-Expansion-Bundle/traders.map';

/** The two other files that every map has, as empty as they can be: Export wants one complete map (docs/records/what-studio-supports.md). SYNTHETIC. */
export const REST_OF_MAP = (map = 'server-copy/mpmissions/empty.deerisle') => ({ [`${map}/cfgeconomycore.xml`]: '<economycore>\n</economycore>\n', [`${map}/cfglimitsdefinition.xml`]: '<lists>\n</lists>\n' });

const t = (name: string, nominal: number, min: number) =>
  `  <type name="${name}">\r\n    <nominal>${nominal}</nominal>\r\n    <lifetime>7200</lifetime>\r\n    <restock>1800</restock>\r\n` +
  `    <min>${min}</min>\r\n    <quantmin>-1</quantmin>\r\n    <quantmax>-1</quantmax>\r\n    <cost>100</cost>\r\n` +
  `    <flags count_in_cargo="0" count_in_hoarder="0" count_in_map="1" count_in_player="0" crafted="0" deloot="0" />\r\n  </type>\r\n`;
/** SYNTHETIC types.xml: BOM, CRLF, no final newline. Dup appears twice (locked). */
export const typesXml = () =>
  '﻿<?xml version="1.0" encoding="utf-8"?>\r\n<types>\r\n' +
  t('Zero', 0, 0) + t('Ratio', 15, 10) + t('Big', 100, 50) + t('Same', 20, 12) + t('Dup', 5, 3) + t('Dup', 6, 4) + '</types>';
/** SYNTHETIC market category: "ratio" has two variants, one with its own entry; "orphan" matches nothing in types. */
const item = (c: string, min: number, max: number, variants: string[]) =>
  `        {\n            "ClassName": "${c}",\n            "MaxPriceThreshold": ${max},\n            "MinPriceThreshold": ${min},\n            "SellPricePercent": -1.0,\n            "Variants": [${variants.map((v) => `"${v}"`).join(', ')}]\n        }`;
export const marketJson = () =>
  '{\n    "m_Version": 12,\n    "DisplayName": "#STR_X",\n    "InitStockPercent": 75.0,\n    "Items": [\n' +
  [item('ratio', 6020, 10030, ['ratio_b', 'ratio_own']), item('ratio_own', 100, 200, []), item('orphan', 10, 20, [])].join(',\n') + '\n    ]\n}';
export const settingsJson = () => '{\n    "m_Version": 17,\n    "SellPricePercent": 75.0\n}';
export const zoneJson = () =>
  '{\n    "m_Version": 6,\n    "m_DisplayName": "Test Zone",\n    "Position": [\n        7500.0,\n        0.0,\n        7500.0\n    ],\n    "Radius": 150.0,\n    "BuyPricePercent": 100.0,\n    "SellPricePercent": -1.0,\n    "Stock": {}\n}';
export const mapText = () => 'ExpansionTraderMirek.Weapons|5129.500000 59.479023 7988.390137|94.491951 0.000000 -0.000000|GorkaEJacket_Flat\n';

export interface Api { status: number; body: any }
export interface Rig {
  repo: TestRepo; svc: RunningService; base: string; db: string;
  get(p: string): Promise<Api>; post(p: string, b?: unknown): Promise<Api>; patch(p: string, b?: unknown): Promise<Api>;
  restart(): Promise<void>; cleanup(): Promise<void>;
  /** Studio is closed, and what is on the disk (the data folder with its Git folder, and Studio's database) stays in `into`; this rig is gone afterwards. */
  keep(into: string): Promise<void>;
}

/** `from` is a folder that keep() filled: Studio is started on a copy of it. */
export async function makeRig(from?: string): Promise<Rig> {
  const repo = from ? makeRepo({ copyOf: join(from, 'data') }) : makeRepo({ attributes: true, files: { [TYPES]: typesXml(), [MARKET]: marketJson(), [SETTINGS]: settingsJson(), [ZONE]: zoneJson(), [MAP]: mapText(), ...REST_OF_MAP() } });
  const dbDir = mkdtempSync(join(tmpdir(), 'studio-db-')); if (from) cpSync(join(from, 'db'), dbDir, { recursive: true });
  const db = join(dbDir, 'pending.sqlite');
  const rig: Rig = {
    repo, db, svc: undefined as unknown as RunningService, base: '',
    async get(p) { return call('GET', p); }, async post(p, b) { return call('POST', p, b); }, async patch(p, b) { return call('PATCH', p, b); },
    async restart() { await rig.svc.close(); await boot(); },
    async keep(into) { await rig.svc.close(); cpSync(repo.root, join(into, 'data'), { recursive: true, preserveTimestamps: true }); cpSync(dbDir, join(into, 'db'), { recursive: true }); await rig.cleanup(); },
    async cleanup() { await rig.svc.close(); await repo.removeWhenFree(); rmSync(dbDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); },
  };
  async function boot() {
    rig.svc = await startService({ repoRoot: repo.root, workDir: 'server-copy', dbPath: db, port: 0 });
    rig.base = `http://127.0.0.1:${rig.svc.port}`;
  }
  async function call(method: string, p: string, body?: unknown): Promise<Api> {
    const r = await ownerFetch(rig.base + p, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    return { status: r.status, body: text ? JSON.parse(text) : null };
  }
  await boot();
  return rig;
}

/**
 * For a test file in which many tests begin with the same steps. The steps are done once, through the real service; every test then gets its own copy of what they left on the disk, with Studio
 * started on it. One save starts Git about 40 times, and each start costs some 35 to 100 ms on Windows, so the same steps again in every test were most of the time of such a file.
 * Only for steps that the test itself is not about: other tests of the file do them without a copy, so also with Studio still running from before.
 * `use` puts the rig in the variable of the test file, `now` reads it.
 */
export function beginnings(use: (rig: Rig) => void, now: () => Rig) {
  const dirs: string[] = [];
  afterAll(async () => { for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
  /** `steps` go on from another beginning, or from a new rig (null), and get what that one returned. The answer starts the rig for a test, and returns what `steps` returned. */
  return <From, T>(from: (() => Promise<From>) | null, steps: (left: From) => Promise<T>): (() => Promise<T>) => {
    let first: Promise<{ dir: string; left: T }> | undefined;
    const once = async () => {
      let left = undefined as From; if (from) left = await from(); else use(await makeRig());
      const mine = now(); const done = await steps(left); if (now() !== mine) throw new Error('These steps took so long that the next test had begun.'); // a test that ran out of time does not stop them
      const dir = mkdtempSync(join(tmpdir(), 'studio-begin-')); dirs.push(dir); await mine.keep(dir); return { dir, left: done };
    };
    return async () => { const { dir, left } = await (first ??= once().catch((e) => { first = undefined; throw e; })); use(await makeRig(dir)); return left; }; // after a fault in the steps the next test tries them again
  };
}

/** Raw request with full control of headers (fetch will not let a test set Host). */
export function raw(port: number, o: { method?: string; path: string; headers?: Record<string, string>; body?: string }): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const r = request({ host: '127.0.0.1', port, method: o.method ?? 'GET', path: o.path, headers: o.headers }, (res) => {
      let d = ''; res.on('data', (c) => (d += c)); res.on('end', () => resolve({ status: res.statusCode ?? 0, body: d }));
    });
    r.on('error', reject);
    if (o.body) r.write(o.body);
    r.end();
  });
}

/** FR2 (X-5): the owner's two steps: look at the restore (its preview), then confirm it with the preview's token. */
export const rollBack = async (post: (p: string, b?: unknown) => Promise<Api>, target: string): Promise<Api> => {
  const pv = await post('/api/rollbacks/preview', { target });
  return post('/api/rollbacks', { target, token: pv.body?.token ?? 'x' });
};
