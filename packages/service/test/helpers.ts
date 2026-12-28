// Test helpers for the batch/ledger library. Every test works in its own throw-away repo made with mkdtemp:
// no test ever points at the real project repository (so no stray commits or tags can reach the dev branch).
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { inject } from 'vitest';
import type {} from './global-setup';
import { join, dirname } from 'node:path';
import { sha256Hex, parseTypes, planTypesChanges, parseMarketCategory, planFixedPrice, type ByteEdit } from '@studio/core';
import type { ProposedFileChange } from '../src/index';

export const TYPES_PATH = 'server-copy/mpmissions/empty.deerisle/db/types.xml';
export const MARKET_PATH = 'server-copy/mods/DayZ-Expansion-Bundle/Market/Test_Category.json';
export const README = 'README.md';

const entry = (name: string, nominal: number, min: number) =>
  `  <type name="${name}">\r\n    <nominal>${nominal}</nominal>\r\n    <lifetime>7200</lifetime>\r\n    <restock>1800</restock>\r\n` +
  `    <min>${min}</min>\r\n    <quantmin>-1</quantmin>\r\n    <quantmax>-1</quantmax>\r\n    <cost>100</cost>\r\n` +
  `    <flags count_in_cargo="0" count_in_hoarder="0" count_in_map="1" count_in_player="0" crafted="0" deloot="0" />\r\n  </type>\r\n`;
/** SYNTHETIC types.xml (BOM, CRLF, no final newline). */
export const typesFixture = (): Uint8Array =>
  new TextEncoder().encode('﻿<?xml version="1.0" encoding="utf-8"?>\r\n<types>\r\n' + entry('AlphaItem', 15, 10) + entry('BetaItem', 20, 12) + '</types>');
/** SYNTHETIC Expansion market category (LF, no final newline, float-style numbers). */
export const marketFixture = (): Uint8Array =>
  new TextEncoder().encode(
    '{\n    "m_Version": 12,\n    "DisplayName": "#STR_X",\n    "InitStockPercent": 75.0,\n    "Items": [\n        {\n            "ClassName": "fal",\n' +
      '            "MaxPriceThreshold": 10030,\n            "MinPriceThreshold": 6020,\n            "SellPricePercent": -1.0,\n            "Variants": ["fal_b"]\n        }\n    ]\n}',
  );

export interface TestRepo {
  root: string;
  env: NodeJS.ProcessEnv;
  git(...args: string[]): string;
  read(rel: string): Uint8Array;
  write(rel: string, data: Uint8Array | string): void;
  exists(rel: string): boolean;
  cleanup(): void;
  /** cleanup() for a test that had the service running, which may still be running Git here for a page that was just closed. Windows does not delete a folder in use: Node's rmSync then gives up at once (EBUSY), and the promise version tries again for about 11 seconds. */
  removeWhenFree(): Promise<void>;
}

// F-073: an empty file (not os.devNull, which is \\.\nul on Windows and refused by Git for Windows) keeps the owner's global Git settings out
// of the test repos; F-084: an empty home folder does the same for $HOME and the default $XDG_CONFIG_HOME/git/ files. The vitest global setup
// (global-setup.ts) makes both once per run, outside every test repo, and deletes them at the end. If it is not wired in this fails loudly (F-083).
export function requireProvided(v: { config: string; home: string } | undefined): { config: string; home: string } {
  if (!v || !v.config || !v.home || !existsSync(v.config) || !existsSync(v.home)) {
    throw new Error('The test Git set-up is missing: vitest.config.ts must list packages/service/test/global-setup.ts under test.globalSetup. Run the tests with "npx vitest run" from the project folder.');
  }
  return v;
}
export function emptyGitConfigPath(): string { return requireProvided(inject('studioGit')).config; }
/** The Git settings a test command must run with: no global or system config, and $HOME / $XDG_CONFIG_HOME / %USERPROFILE% all point at an empty folder. */
export function gitIsolation(): NodeJS.ProcessEnv {
  const p = requireProvided(inject('studioGit'));
  return { GIT_CONFIG_GLOBAL: p.config, GIT_CONFIG_NOSYSTEM: '1', HOME: p.home, XDG_CONFIG_HOME: p.home, USERPROFILE: p.home };
}
/** A new empty folder with no Git repository in it or above it (Codex X-16: a PC's temporary folder can itself hold a `.git`). */
export function folderWithoutGit(prefix = 'studio-nogit-'): string {
  const above = (d: string): boolean => existsSync(join(d, '.git')) || (dirname(d) !== d && above(dirname(d)));
  const base = [tmpdir(), '/var/tmp', homedir(), process.env.PUBLIC ?? ''].find((d) => d !== '' && existsSync(d) && !above(d));
  if (!base) throw new Error('This test needs a folder without a .git entry in it or above it, and neither the temporary folder nor the home folder is one.');
  return mkdtempSync(join(base, prefix));
}
/** F-081: the environment for any Git command a test runs outside makeRepo: the owner's own Git settings are not read. */
export function isolatedGitEnv(): NodeJS.ProcessEnv { return { ...process.env, ...gitIsolation() }; }

export function makeRepo(opts: { autocrlf?: boolean; attributes?: boolean; files?: Record<string, Uint8Array | string>; /** A folder made by makeRepo before: the new one is a copy of it, with its history, and nothing else here is done */ copyOf?: string } = {}): TestRepo {
  const root = mkdtempSync(join(tmpdir(), 'studio-test-'));
  if (opts.copyOf) cpSync(opts.copyOf, root, { recursive: true, preserveTimestamps: true });
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...gitIsolation(),
    GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid',
    GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid',
  };
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, env, encoding: 'utf8' });
  if (!opts.copyOf) git('init', '-q', '-b', 'main');
  if (opts.autocrlf !== undefined) git('config', 'core.autocrlf', String(opts.autocrlf));
  const t: TestRepo = {
    root, env, git,
    read: (rel) => new Uint8Array(readFileSync(join(root, rel))),
    write: (rel, data) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), data); },
    exists: (rel) => existsSync(join(root, rel)),
    cleanup: () => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }), // FR8: on Windows a file in the throw-away folder can still be held for a moment (EPERM in Ed's click-through, 18 Dec 2026); rmSync tries again for a busy file, not for a busy folder (removeWhenFree does)
    removeWhenFree: () => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }),
  };
  if (opts.copyOf) { git('update-index', '-q', '--refresh'); return t; } // Git's list of files also holds where each one lies on the disk, and that is new
  if (opts.attributes) t.write('.gitattributes', 'server-copy/** -text\nreference/** -text\n');
  t.write(README, 'readme\n');
  const files = opts.files ?? { [TYPES_PATH]: typesFixture(), [MARKET_PATH]: marketFixture() };
  for (const [p, d] of Object.entries(files)) t.write(p, d);
  git('add', '-A');
  git('commit', '-q', '-m', 'initial');
  return t;
}

/** C1 (F-181): a test that needs a file or folder from the project's own checkout (server-copy/, reference/) must fail loudly when it is missing, never skip silently. */
export function requireRealFiles(paths: string[]): void {
  const missing = paths.filter((p) => !existsSync(p));
  if (missing.length) throw new Error(`These files or folders are part of the project but are missing, so the real-file tests cannot run: ${missing.join(', ')}. Restore them from Git; do not skip the tests.`);
}

/** C1b (F-209): teardown for a test that starts a service in beforeAll. When beforeAll failed (for example a missing fixture), there is nothing to close and no second error. */
export async function closeIfStarted(svc: { close(): Promise<void> } | undefined): Promise<void> {
  if (svc) await svc.close();
}

export const sha = (b: Uint8Array) => sha256Hex(b);
export const listDir = (root: string, rel: string) => (existsSync(join(root, rel)) ? readdirSync(join(root, rel)).sort() : []);

/** Build a ProposedFileChange for a types.xml nominal/min change through the real core planners. */
export function typesChange(repo: TestRepo, name: string, nominal: number, min: number, proposal = 'P-1'): ProposedFileChange {
  const buf = repo.read(TYPES_PATH);
  const plan = planTypesChanges(parseTypes(buf), [{ name, nominal, min }]);
  if (plan.errors.length) throw new Error(plan.errors.join(';'));
  return {
    path: TYPES_PATH,
    baseSha256: sha(buf),
    edits: plan.edits,
    entries: plan.items.filter((i) => i.status === 'planned').map((i) => ({
      item: i.name, field: i.field, oldValue: String(i.before), newValue: String(i.after), proposal, source: 'arithmetic' as const,
    })),
  };
}
export function priceChange(repo: TestRepo, cls: string, price: number, proposal = 'P-2'): ProposedFileChange {
  const buf = repo.read(MARKET_PATH);
  const plan = planFixedPrice([parseMarketCategory(buf)], cls, price);
  if (plan.errors.length) throw new Error(plan.errors.join(';'));
  const edits: ByteEdit[] = plan.edits[0]?.edits ?? [];
  return {
    path: MARKET_PATH,
    baseSha256: sha(buf),
    edits,
    entries: [
      { item: cls, field: 'MinPriceThreshold', oldValue: String(plan.item!.before.min), newValue: String(price), proposal, source: 'manual' as const },
      { item: cls, field: 'MaxPriceThreshold', oldValue: String(plan.item!.before.max), newValue: String(price), proposal, source: 'manual' as const },
    ],
  };
}

/** FR6: Git run against Studio's PRIVATE index (the path a test hook is given), to tamper with what Studio is about to commit. */
export function gitPriv(r: TestRepo, ctx: { indexFile: string }, ...args: string[]): string {
  return execFileSync('git', args, { cwd: r.root, env: { ...r.env, GIT_INDEX_FILE: ctx.indexFile }, encoding: 'utf8' });
}
