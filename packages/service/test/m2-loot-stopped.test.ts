// A save or restore of loot files that goes wrong half way: Studio stopped dead at every step, a file changed or held by another program meanwhile. A line without its file, or a file without its line,
// is never what is left. Made-up files (m2-loot-rig.ts), stopped as in stopping.ts.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Rig } from './api-helpers';
import { step } from './step-mocks';
import { cleanUp, offered, press, startOn, status, stoppedAt, type Shot, type Studio } from './stopping';
import { add, ce, core, CORE, GEAR, like, load, M, MADE, studio } from './m2-loot-rig';

vi.mock('node:child_process', async (original) => (await import('./step-mocks')).childProcessWithSteps(original));
vi.mock('node:fs/promises', async (original) => (await import('./step-mocks')).fsWithSteps(original));
afterEach(cleanUp);

const RED = 'TW_Crowbar_Red'; const BOTH = core(...ce('mod_loot/Demo_Gear_xdc002a93', 'gear_types.xml'), ...ce('mod_loot/Added_by_Studio', 'added_types.xml'));
/** The two files a save of both proposals changes, as they are now. */
const filesOf = (root: string, read: (p: string) => string) => JSON.stringify([read(CORE), existsSync(join(root, MADE)) ? read(MADE) : null]);
const here = (s: Awaited<ReturnType<typeof studio>>) => filesOf(s.repo.root, s.text); const there = (s: Studio) => filesOf(s.root, s.read);

async function comesBack(shot: Shot, before: string, after: string, words: string): Promise<string> {
  const s = await startOn(shot.dir); const where = `stopped ${shot.name}`; const found = await offered(s);
  try {
    if (!found.length) { const now = there(s); expect([before, after], where).toContain(now); expect((await s.get('/api/history')).body.unavailable, where).toBeUndefined(); return now === before ? 'nothing changed' : 'finished'; }
    expect(found, where).toEqual([expect.objectContaining({ plain: expect.stringContaining(words) })]); expect((await s.get('/api/export')).status, where).toBe(409);
    const r = await press(s, found[0]!.uid); expect(r.status, `${where}: ${JSON.stringify(r.body)}`).toBe(200); expect(r.body.leftovers, where).toEqual([]); expect(there(s), where).toBe(before); expect(status(s), where).toBe(''); const at = join(s.root, M, 'mod_loot'); const left = existsSync(at) ? readdirSync(at, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name) : []; expect(left, where).toEqual(JSON.parse(before)[1] === null ? [] : ['added_types.xml']); return 'put back'; // an empty folder may stay: Git and the server do not see it
  } finally { await s.stop(); }
}
/** The stops do not depend on each other, so a few are looked at side by side. */
async function all(shots: Shot[], before: string, after: string, words: string): Promise<Record<string, number>> {
  const seen: Record<string, number> = {}; const left = [...shots]; await Promise.all([0, 1, 2].map(async () => { for (let shot = left.shift(); shot; shot = left.shift()) { const how = await comesBack(shot, before, after, words); seen[how] = (seen[how] ?? 0) + 1; } })); return seen;
}

describe('Studio stopped dead', () => {
  /** The lines of a mod and the new file with its line, approved together. */
  const start = async () => {
    const s = await studio(); const before = here(s); const ids: string[] = []; for (const p of [await s.ask(load(GEAR)), await s.ask(add(like([RED])))]) { expect((await s.post(`/api/proposals/${p.id}/approve`, { revision: p.revision })).status).toBe(200); ids.push(p.id); }
    return { s, rig: s as unknown as Rig, before, save: async () => { expect((await s.post('/api/batches', { proposalIds: ids })).status).toBe(201); } };
  };
  it('while it saves the lines and the new file together: everything or nothing', { timeout: 600_000 }, async () => {
    const { s, rig, before, save } = await start(); const saving = await stoppedAt(rig, save); const after = here(s); expect(s.text(CORE)).toBe(BOTH); expect(JSON.parse(after)[1]).toContain(RED);
    const saved = await all(saving, before, after, 'Studio was stopped while it was saving B-0001'); expect(Object.keys(saved).sort()).toEqual(['finished', 'nothing changed', 'put back']); expect(saved['put back']).toBeGreaterThan(2);
  });
  it('while it restores them: everything or nothing', { timeout: 600_000 }, async () => {
    const { s, rig, before, save } = await start(); await save(); const after = here(s); const restoring = await stoppedAt(rig, () => s.restore('B-0001')); expect(here(s)).toBe(before);
    const back = await all(restoring, after, before, 'Studio was stopped while it was restoring an earlier state (R-0001)'); expect(Object.keys(back).sort()).toEqual(['finished', 'nothing changed', 'put back']);
  });
});

describe('Studio stopped dead while it makes an export folder', () => {
  it("the mod's file is still on the list afterwards, no half folder is called right, and the next one holds it in its place", { timeout: 600_000 }, async () => {
    const s = await studio(); await s.save(load(GEAR)); const place = `${M}/mod_loot/Demo_Gear_xdc002a93/gear_types.xml`; const { token } = (await s.get('/api/export')).body; const shots = await stoppedAt(s as unknown as Rig, async () => { expect((await s.post('/api/export', { token })).status).toBe(201); });
    const seen: Record<string, number> = {}; const left = [...shots]; expect(left.length).toBeGreaterThan(4);
    await Promise.all([0, 1, 2].map(async () => { for (let shot = left.shift(); shot; shot = left.shift()) {
      const t = await startOn(shot.dir); const where = `stopped ${shot.name}`; try {
        const now = (await t.get('/api/export')).body; expect(now.files?.map((f: any) => [f.path, f.source]), where).toEqual([[CORE, undefined], [place, GEAR]]); const how = now.latest ? now.latest.state : 'no folder'; seen[how] = (seen[how] ?? 0) + 1; expect(['no folder', 'gone', 'complete'], where).toContain(how);
        const made = await t.post('/api/export', { token: now.token, ...(now.latest ? { notCopied: now.latest.id } : {}) }); expect(made.status, `${where}: ${JSON.stringify(made.body)}`).toBe(201); expect(t.read(`studio/export/${made.body.latest.id}/${place.replace('server-copy/', '')}`), where).toBe(t.read(GEAR));
      } finally { await t.stop(); }
    } }));
    expect(Object.keys(seen).sort()).toEqual(['complete', 'gone', 'no folder']);
  });
});

describe('something else gets in the way during a save', () => {
  const start = async () => { const s = await studio(); const p = await s.ask(add(like([RED]))); await s.post(`/api/proposals/${p.id}/approve`, { revision: p.revision }); const save = async () => { try { return await s.post('/api/batches', { proposalIds: [p.id] }); } finally { step.at = null; } }; return { s, save }; };
  it('cfgeconomycore.xml is changed after the new file was written: his version stays, and the new file goes away again', async () => {
    const { s, save } = await start(); const his = core('<!-- his -->'); step.at = (name) => { if (name.startsWith('after rename') && name.endsWith('/added_types.xml')) writeFileSync(s.full(CORE), his); };
    const r = await save(); expect(r.status).toBe(409); expect(r.body.error.message).toContain(CORE); expect(s.text(CORE)).toBe(his); expect(existsSync(s.full(MADE))).toBe(false); expect(s.repo.git('tag', '--list').trim()).toBe('');
  });
  it('a file of the same name appears before Studio writes its own: it is left alone, and there is no line for it', async () => {
    const { s, save } = await start(); step.at = (name) => { if (name === 'before git tag studio/B-0001-before') { mkdirSync(dirname(s.full(MADE)), { recursive: true }); writeFileSync(s.full(MADE), 'his'); } };
    const r = await save(); expect(r.status).toBe(409); expect(s.text(MADE)).toBe('his'); expect(s.text(CORE)).toBe(core());
  });
  it('another program holds cfgeconomycore.xml: nothing is changed, and the same proposal can be saved afterwards', async () => {
    const { s, save } = await start(); const before = here(s); step.at = (name) => { if (name.startsWith('before rename') && name.endsWith('/cfgeconomycore.xml')) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY', path: `${s.full(M)}/.cfgeconomycore.xml.studio-tmp`, dest: s.full(CORE) }); };
    const r = await save(); expect(r.status, JSON.stringify(r.body)).toBe(409); expect(here(s)).toBe(before); const again = await save(); expect(again.status, JSON.stringify(again.body)).toBe(201); expect(existsSync(s.full(MADE))).toBe(true);
  });
});
