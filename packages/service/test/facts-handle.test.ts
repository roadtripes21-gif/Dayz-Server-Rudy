// F-044 (d): a PBO's file handle is closed even when the size check right after opening fails. SYNTHETIC files.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPbo } from '../../core/test/mod-fixtures';

const state = vi.hoisted(() => ({ failFstat: false, opened: new Set<number>(), closed: [] as number[] }));
vi.mock('node:fs', async (orig) => {
  const a = await orig<typeof import('node:fs')>();
  return {
    ...a,
    openSync: ((...args: Parameters<typeof a.openSync>) => { const fd = a.openSync(...args); state.opened.add(fd); return fd; }) as typeof a.openSync,
    fstatSync: ((...args: Parameters<typeof a.fstatSync>) => { if (state.failFstat) throw Object.assign(new Error('simulated stat failure'), { code: 'EIO' }); return a.fstatSync(...args); }) as typeof a.fstatSync,
    closeSync: ((fd: number) => { state.closed.push(fd); return a.closeSync(fd); }) as typeof a.closeSync,
  };
});
import { scanMods } from '../src/facts/scan';

let dir = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'facts-handle-')); state.opened.clear(); state.closed.length = 0; });
afterEach(() => { state.failFstat = false; rmSync(dir, { recursive: true, force: true }); });

describe('file handles', () => {
  it('every PBO that was opened is closed, also when the size check after opening fails', () => {
    mkdirSync(join(dir, '@M', 'addons'), { recursive: true });
    writeFileSync(join(dir, '@M', 'addons', 'a.pbo'), buildPbo([{ name: 'config.cpp', data: 'class CfgWeapons { class A { weight = 1; }; };' }]));
    state.failFstat = true;
    const r = scanMods([dir]);
    expect(r.sources[0]!.status).toBe('error'); expect(r.sources[0]!.error).toMatch(/could not be read/);
    expect([...state.opened].filter((fd) => !state.closed.includes(fd))).toEqual([]);
    expect(state.opened.size).toBeGreaterThan(0);
  });
  it('and when nothing fails', () => {
    mkdirSync(join(dir, '@M', 'addons'), { recursive: true });
    writeFileSync(join(dir, '@M', 'addons', 'a.pbo'), buildPbo([{ name: 'config.cpp', data: 'class CfgWeapons { class A { weight = 1; }; };' }]));
    const r = scanMods([dir]); expect(r.sources[0]!.status).toBe('read');
    expect([...state.opened].filter((fd) => !state.closed.includes(fd))).toEqual([]);
  });
});
