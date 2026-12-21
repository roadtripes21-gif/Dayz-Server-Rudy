// Block 4 W1 (21 Dec 2026): the parked Windows clean-ups from the C2/C2b pre-mortems. Throw-away repos with SYNTHETIC files only.
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256Hex } from '@studio/core';
import { applyBatch, type ProposedFileChange } from '../src/index';
import { makeRepo, typesChange, TYPES_PATH, type TestRepo } from './helpers';

const repos: TestRepo[] = [];
const fresh = (files?: Record<string, string>) => { const r = makeRepo(files ? { files } : {}); repos.push(r); return r; };
afterEach(() => { while (repos.length) repos.pop()!.cleanup(); });
const enc = new TextEncoder();
const apply = (r: TestRepo, changes: ProposedFileChange[]) => applyBatch({ repoRoot: r.root, managedRoots: ['server-copy'], changes, summary: 's' });
const caught = async (p: Promise<unknown>): Promise<any> => { try { await p; } catch (e) { return e; } throw new Error('expected the call to fail, but it succeeded'); };
const edit = (r: TestRepo, path: string, text: string): ProposedFileChange => {
  const buf = r.read(path);
  return { path, baseSha256: sha256Hex(buf), edits: [{ start: 0, end: buf.length, replacement: enc.encode(text) }], entries: [{ item: path, field: 'f', oldValue: '', newValue: '', proposal: 'P-1', source: 'manual' }] };
};

describe('W1 (a): names that differ only in capital letters', () => {
  it('a file Git records under other capitals is refused first, with both names, and nothing is written', async () => {
    const r = fresh();
    const upper = TYPES_PATH.replace('types.xml', 'Types.xml');
    const planned = typesChange(r, 'AlphaItem', 30, 20); // made while the file still had its old name
    r.git('mv', TYPES_PATH, `${TYPES_PATH}.tmp`); r.git('commit', '-qm', 'a'); r.git('mv', `${TYPES_PATH}.tmp`, upper); r.git('commit', '-qm', 'b');
    // Git now records Types.xml; Studio is asked to save types.xml (the old name)
    const change = { ...planned, path: TYPES_PATH, baseSha256: sha256Hex(r.read(upper)) };
    const head = r.git('rev-parse', 'HEAD').trim();
    const err = await caught(apply(r, [change]));
    expect(err.code).toBe('bad-path');
    expect(err.message).toContain(`Git records ${TYPES_PATH} as ${upper}`);
    expect(r.git('rev-parse', 'HEAD').trim()).toBe(head);
    expect(r.git('status', '--porcelain').trim()).toBe('');
  });
  it('two changes whose names differ only in capitals are one file: refused', async () => {
    const r = fresh();
    const c = typesChange(r, 'AlphaItem', 30, 20);
    const err = await caught(apply(r, [c, { ...c, path: TYPES_PATH.replace('db/', 'DB/') }]));
    expect(err.code).toBe('bad-path');
    expect(err.message).toMatch(/differ only in capital letters/);
  });
});

describe('W1 (b): a very large batch', () => {
  it('120 files in one batch are all staged, committed and checked (a few paths per Git call)', async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 120; i++) files[`server-copy/mods/Big/Market/Cat_${String(i).padStart(3, '0')}_${'x'.repeat(80)}.json`] = '{"a": 1}';
    const r = fresh(files);
    const changes = Object.keys(files).map((p) => edit(r, p, '{"a": 2}'));
    const res = await apply(r, changes);
    expect(res.snapshotsVerified).toBe(true);
    const committed = r.git('show', '--name-only', '--format=', 'HEAD').trim().split('\n');
    expect(committed.filter((p) => p.startsWith('server-copy/'))).toHaveLength(120);
    for (const p of Object.keys(files)) expect(new TextDecoder().decode(r.read(p))).toBe('{"a": 2}');
  });
});

describe('W1 (c): snapshot files keep LF on every PC', () => {
  it('.gitattributes says *.snap text eol=lf', () => {
    const attrs = readFileSync(join(fileURLToPath(new URL('../../../', import.meta.url)), '.gitattributes'), 'utf8');
    expect(attrs).toMatch(/^\*\.snap text eol=lf\r?$/m);
  });
});

describe('W1 (Codex X-10): command chunks keep to a length budget, not only a count', () => {
  it('splits long paths by length, keeps every item once and in order', async () => {
    const { chunks } = await import('../src/batch/fixstate');
    const long = Array.from({ length: 120 }, (_, i) => `server-copy/mods/${'VeryLongModFolderName'.repeat(10)}/${i}.json`);
    const parts = chunks(long, 50);
    expect(parts.flat()).toEqual(long);
    for (const part of parts) expect(part.reduce((n, p) => n + p.length + 16, 0)).toBeLessThanOrEqual(7000);
    expect(parts.length).toBeGreaterThan(3);
    expect(chunks(['a', 'b', 'c'], 2)).toEqual([['a', 'b'], ['c']]);
    expect(chunks([], 2)).toEqual([]);
  });
});
