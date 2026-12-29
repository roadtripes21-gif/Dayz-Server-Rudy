// Goal 6 of milestone 2, lines 4 and 5: what Claude is asked about the sorting, the check of its answers, and how they show. Every answer here is made up; nothing goes to the network and nothing costs anything.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import type { AiRequest } from '../src/ai/runs';
import { objectsIn } from '../src/ai/sorting';
import { AI_FILE, AiStore } from '../src/ai/store';
import { aiRig, KEY } from './m2-ai-rig';
import { CONFIG, FILES, GEAR, gear, LIMITS, OWN, type, types } from './m2-ai-sorting-files';

vi.setConfig({ testTimeout: 240000, hookTimeout: 240000 }); // Git is several times slower on Windows
const undo: (() => void | Promise<void>)[] = [];
afterEach(async () => { vi.restoreAllMocks(); while (undo.length) await undo.pop()!(); });

type Said = Record<string, unknown>;
const SAW: Said = { category: 'tools', subcategory: 'Hand tools', tiers: ['Tier1', 'Tier2'], like: 'Saw', sure: 'high', why: 'It weighs as much as a saw.', sources: ['weight in g', 'own knowledge'] };
/** Answers about every item it was sent: `says` holds what differs, by name. null: it says nothing about that one. */
const answers = (says: Record<string, Said | null> = {}) => (q: AiRequest) => ({ text: objectsIn(q.content).map((i) => { const s = says[i.item as string]; return s === null ? '' : JSON.stringify({ item: i.item, ...SAW, ...s }); }).join('\n') });

async function studio(says?: Record<string, Said | null>) {
  const r = await aiRig({ sorting: true, files: FILES, config: CONFIG }); undo.push(() => r.close()); r.provider.answer = answers(says); await r.post('/api/ai/key', { key: KEY });
  /** The rows of the first tab, as the screen puts them together (ui, model.ts withClaude). */
  const all = async (): Promise<any[]> => { const { body } = await r.get('/api/sorting'); return body.families.map((f: any) => { const c = body.claude[f.id]; return c ? { ...f, ...c, id: f.id, how: 'ai' } : f; }); }; const family = async (name: string) => (await all()).find((f) => f.name === name);
  const why = async (name: string) => (await r.get(`/api/sorting/why?family=${encodeURIComponent((await family(name)).id)}`)).body.ai;
  const ready = async (): Promise<any[]> => (await r.get('/api/ai')).body.ready;
  const run = async (id: string) => { const s = await r.start(id); expect(s.status, JSON.stringify(s.body)).toBe(200); await r.run.idle(); return (await r.get('/api/ai')).body; };
  const second = async (name: string, want: boolean) => r.post('/api/ai/second', { family: (await family(name)).id, want });
  const save = async (request: unknown) => {
    const p = await r.post('/api/proposals', request); expect(p.status, JSON.stringify(p.body)).toBe(201); const a = await r.post(`/api/proposals/${p.body.id}/approve`, { revision: p.body.revision }); expect(a.status, JSON.stringify(a.body)).toBe(200);
    const b = await r.post('/api/batches', { proposalIds: [p.body.id] }); expect(b.status, JSON.stringify(b.body)).toBe(201); return { ...p.body, batch: b.body.batch as string };
  };
  return { ...r, r, all, family, why, ready, run, second, save, text: (p: string) => readFileSync(join(r.root, p), 'utf8') };
}
const SORT = 'sorting-sort', HARDER = 'sorting-harder Demo Gear', SMALL = 'sorting-harder smaller mods';

it('F-686: while the file with the answers cannot be read, Studio says that, and not that Claude was never asked; after that they are all there again', async () => {
  const s = await studio(); await s.run(SORT); const before = (await s.get('/api/sorting')).body; const id = (await s.family('DG_Zorb')).id; expect(before.claude[id]).toBeTruthy(); expect(before).not.toHaveProperty('claudeUnread'); expect(await s.why('DG_Zorb')).not.toHaveProperty('unread');
  const file = join(s.folder, AI_FILE); const bytes = readFileSync(file); writeFileSync(file, 'this is no database, it is a text of some length'.repeat(50)); vi.spyOn(console, 'error').mockImplementation(() => {});
  const now = (await s.get('/api/sorting')).body; expect(now.claude).toEqual({}); expect(now.claudeUnread).toBe(true); expect(now.families).toEqual(before.families); expect(await s.why('DG_Zorb')).toMatchObject({ unread: true, answers: [], can: false });
  const no = await s.second('DG_Zorb', true); expect(no.status).toBe(503); expect(no.body.error.code).toBe('ai-file'); // not "Claude has to look at it once"
  writeFileSync(file, bytes); expect((await s.get('/api/sorting')).body).toEqual(before);
});

describe('what Claude is asked', () => {
  it('only what matching and the rules left Low or unknown: the names, numbers and categories of the files, and nothing before the owner starts it', async () => {
    const s = await studio(); const ready = await s.ready(); expect(ready.map((x) => [x.id, x.title, x.claude, x.count])).toEqual([[SORT, 'Sort 4 leftover families', 'Haiku 5.5', 4], [HARDER, 'Look harder at 1 Demo Gear family marked Low', 'Sonnet 5.6', 1]]);
    const shown = (await s.get(`/api/ai/sent?id=${SORT}&n=1`)).body; expect(JSON.parse(shown.text)).toEqual({ item: 'DG_Zorb', mod: 'Demo Gear', category: 'tools', 'weight in g': 1250, 'squares wide': 2, 'squares it takes up': 6, 'tiers now': ['Tier1'], 'tiers allowed': ['Tier1', 'Tier2', 'Tier3'] });
    expect(shown.instructions).toContain('Tier1, Tier2, Tier3. Use only these'); expect(shown.instructions).toContain('"Hand tools": 2 items (Tier1 2, Tier2 1), such as Hammer in Tier1; Saw in Tier1 Tier2'); expect(shown.instructions).not.toContain('Special'); // no place on the map
    expect(s.provider.asked).toEqual([]); await s.run(SORT); expect(s.provider.asked).toHaveLength(1); const q = s.provider.asked[0]!; expect(q).toMatchObject({ model: 'claude-haiku-5-5', effort: 'low', mostSearches: 0, instructions: shown.instructions }); expect(q.content).toContain(shown.text);
    for (const no of [KEY, s.root, s.folder, 'server-copy', 'mpmissions', 'demo.island', 'types.xml', '127.0.0.1']) expect(q.instructions + q.content).not.toContain(no);
  });
  it('nothing is ever sent or spent but by a start with a saved key that names the cost that was shown: not by looking, saving, changing the settings, asking for a second opinion or a restart', async () => {
    const s = await studio(); await s.run(SORT); const before = s.provider.asked.length; const spent = (await s.get('/api/ai')).body.spent; const same = async () => { await s.r.run.idle(); expect(s.r.run.running()).toBeNull(); expect(s.provider.asked).toHaveLength(before); expect((await s.get('/api/ai')).body.spent).toBe(spent); };
    for (const p of ['/api/ai', '/api/ai/answers', '/api/ai-spend', '/api/sorting', `/api/ai/sent?id=${encodeURIComponent((await s.ready())[0].id)}&n=1`]) expect((await s.get(p)).status, p).toBe(200); await s.why('DG_Zorb'); await same();
    expect((await s.second('DG_Zorb', true)).status).toBe(200); for (const id of ['sort', 'harder', 'web', 'second']) for (const on of [false, true]) expect((await s.post('/api/ai/job', { id, on, understood: true })).status).toBe(200); for (const [p, b] of [['limit', { pence: 3000 }], ['key', { key: KEY }], ['key/check', {}]] as const) expect((await s.post(`/api/ai/${p}`, b)).status, p).toBe(200); await same();
    await s.save({ kind: 'sorting-items', file: GEAR, rows: [{ names: ['DG_Zorb'], category: 'tools', group: null, tiers: ['Tier3'], own: true }] }); await s.r.restart(); expect((await s.ready()).length).toBeGreaterThan(0); await same();
    const { id, count, cost, seen } = (await s.ready())[0]; for (const b of [{ id }, { id, count, seen }, { id, count, cost }, { id, count, cost: 0, seen }, { id, count, cost: cost + 1, seen }, { id, count, cost, seen: 'x' }]) expect((await s.post('/api/ai/start', b)).status, JSON.stringify(b)).toBeGreaterThanOrEqual(400); await same();
    await s.post('/api/ai/key/remove'); expect(await s.post('/api/ai/start', { id, count, cost, seen })).toMatchObject({ status: 409, body: { error: { code: 'ai-no-key' } } }); await same();
  });
  it('a mod with a name that looks like something private is asked about without that name', async () => {
    const r = await aiRig({ sorting: true, files: { ...FILES, 'server-copy/mods/Odd Pack 1.0.0.5/types.xml': types(type('OP_Wub', { c: 'tools', v: ['Tier1'] })) } }); undo.push(() => r.close()); const run = (await r.get('/api/ai')).body.ready[0]; expect(run).toMatchObject({ id: SORT, count: 5, blocked: null });
    const texts = await Promise.all([0, 1, 2, 3, 4].map(async (n) => (await r.get(`/api/ai/sent?id=${SORT}&n=${n}`)).body.text)); expect(texts.filter((t) => t.includes('OP_Wub'))).toHaveLength(1); expect(texts.join()).not.toContain('1.0.0.5');
  });
  it('nothing, while there is no map or everything is settled', async () => {
    const none = await aiRig({ sorting: true }); undo.push(() => none.close()); const { body } = await none.get('/api/ai'); expect(body).toMatchObject({ ready: [], missing: false });
    const s = await studio(); for (const f of await s.all()) await s.save({ kind: 'sorting-items', file: f.path, rows: [{ names: f.now.flatMap((n: any) => n.names), category: 'tools', group: null, tiers: ['Tier1'], own: true }] }); expect(await s.ready()).toEqual([]);
  });
});

describe('an answer on the Sorting screen', () => {
  it('fills in what was left, never above Medium, with where it comes from, and changes nothing else in Studio', async () => {
    const s = await studio(); const files = () => createHash('sha256').update(s.text(OWN) + s.text(GEAR)).digest('hex'); const before = files(); const types = (await s.get(`/api/types?file=${encodeURIComponent(GEAR)}`)).body; const vest = await s.family('DG_Vest'); const body = await s.run(SORT);
    expect(await s.family('DG_Zorb')).toMatchObject({ category: 'tools', group: 'hand-tools', tiers: ['Tier1', 'Tier2'], sure: 'medium', how: 'ai', like: 'Saw', approved: 'none', claude: 'Haiku 5.5' });
    expect((await s.get('/api/sorting')).body.families.map((f: any) => [f.name, f.category, f.how])).toEqual([['DG_Vest', 'clothes', 'match'], ['DG_Zorb', null, 'none'], ['DG_Quib', null, 'none'], ['DG_Nub', null, 'none'], ['RP_Zig', null, 'none']]); // the other tabs go by this
    expect(await s.family('DG_Vest')).toEqual(vest);
    expect(body).toMatchObject({ running: null, runs: [{ state: 'done', done: 4 }], answers: { unsure: 2, refused: 0, missing: 0 } }); // RP_Zig and DG_Nub have no fact in the files
    expect(files()).toBe(before); expect((await s.get(`/api/types?file=${encodeURIComponent(GEAR)}`)).body).toEqual(types); expect((await s.get('/api/proposals')).body.proposals ?? []).toEqual([]);
    const { answers } = await s.why('DG_Zorb'); expect(answers).toHaveLength(1); expect(answers[0]).toMatchObject({ claude: 'Haiku 5.5', state: 'kept', used: true, category: 'tools', subcategory: 'Hand tools', tiers: ['Tier1', 'Tier2'], like: 'Saw', sure: 'medium', why: 'It weighs as much as a saw.', sources: [{ what: 'weight in g' }, { what: 'own knowledge' }], but: null });
    expect(JSON.parse(answers[0].sent).item).toBe('DG_Zorb'); expect(JSON.parse(answers[0].got).why).toBe('It weighs as much as a saw.'); expect(await s.why('DG_Vest')).toMatchObject({ answers: [], can: false });
  });
  it('is flagged as unsure, with the reason, when Claude is unsure, when it names no fact from the files, and when what it names does not exist', async () => {
    const s = await studio({ DG_Zorb: { sure: 'low' }, DG_Quib: { sources: ['own knowledge', 'https://example.invalid/made-up', 'a hunch'] }, RP_Zig: { like: 'Golden_Saw' }, DG_Nub: { tiers: [] } }); await s.run(SORT); const but = async (n: string) => (await s.why(n)).answers[0];
    expect(await but('DG_Zorb')).toMatchObject({ state: 'unsure', sure: 'low' }); expect(await but('DG_Quib')).toMatchObject({ state: 'unsure', sources: [{ what: 'own knowledge' }], but: 'It names no fact from your files for it.' });
    expect((await but('RP_Zig')).but).toContain('It compared it with "Golden_Saw", and the map has no such item.'); expect((await but('DG_Nub')).but).toContain('It could not tell the tiers.');
    for (const n of ['DG_Zorb', 'DG_Quib', 'RP_Zig', 'DG_Nub']) expect((await s.family(n)).sure, n).toBe('low'); const list = (await s.get('/api/ai/answers')).body.answers; expect(list.map((a: any) => a.label).sort()).toEqual(['DG_Nub, Demo Gear', 'DG_Quib, Demo Gear', 'DG_Zorb, Demo Gear', 'RP_Zig, Red Pack']);
  });
  it('against good evidence of Studio itself does not move the item, and is flagged', async () => {
    const s = await studio({ DG_Vest: { category: 'weapons', subcategory: 'Melee', sources: ['closest vanilla'] } }); const before = await s.family('DG_Vest'); await s.run(HARDER);
    expect(await s.family('DG_Vest')).toEqual(before); expect((await s.why('DG_Vest'))).toMatchObject({ row: null, left: 'Studio left it in clothes. So the table shows nothing of this answer.', answers: [{ state: 'unsure', used: true, category: 'weapons', but: expect.stringContaining("Studio's own evidence says clothes.") }] });
  });
  it('that only guesses at another category moves nothing and gives no tiers of another kind of thing, and says so; without tiers it says whose they are', async () => {
    const s = await studio({ DG_Zorb: { category: 'clothes', subcategory: 'Vests', tiers: ['Tier3'], like: 'Vest_Green', sure: 'low' }, DG_Vest: { category: 'clothes', subcategory: 'Helmets', tiers: [], sources: ['closest vanilla'] } }); const before = await s.family('DG_Zorb'); await s.run(SORT);
    expect(await s.family('DG_Zorb')).toEqual(before); expect(await s.why('DG_Zorb')).toMatchObject({ row: null, left: 'Studio left it in tools, because Claude is not sure. So the table shows nothing of this answer.', answers: [{ category: 'clothes', subcategory: 'Vests', tiers: ['Tier3'] }] });
    await s.run(SMALL); expect(await s.family('DG_Vest')).toMatchObject({ how: 'ai', group: 'vests', tiers: ['Tier3'], sure: 'low' }); expect((await s.why('DG_Vest')).left).toBe('Studio kept the subcategory Vests, which it is sure of. The tiers in the table are what Studio thinks itself.');
  });
});

describe('an answer that names what the map does not have is refused (line 5)', () => {
  it.each<[string, Said, string]>([
    ['a tier that does not exist, such as Tier13', { tiers: ['Tier1', 'Tier13'] }, 'It named Tier13, and the map has no place with that name.'],
    ['a tier that is written another way', { tiers: ['tier1'] }, 'It named tier1, and the map has no place with that name.'],
    ['a name in the limits file that is no place on the map', { tiers: ['Special'] }, 'It named Special, and the map has no place with that name.'],
    ['a category', { category: 'gadgets' }, 'It named the category "gadgets", which the map does not have.'],
    ['a subcategory', { subcategory: 'Gizmos' }, 'It named "Gizmos", which is no subcategory of tools.'],
    ['a subcategory of another category', { subcategory: 'Vests' }, 'It named "Vests", which is no subcategory of tools.'],
    ['an answer without tiers', { tiers: undefined }, 'The answer was not complete.'],
    ['tiers that are numbers', { tiers: [1] }, 'The answer was not complete.'],
    ['an answer without a reason', { why: ' ' }, 'The answer was not complete.'],
  ])('%s', async (_, said, no) => {
    const s = await studio({ DG_Zorb: said }); const before = await s.family('DG_Zorb'); const body = await s.run(SORT); expect(await s.family('DG_Zorb')).toEqual(before); expect(body.answers.refused).toBe(1); expect((await s.why('DG_Zorb')).answers).toEqual([expect.objectContaining({ state: 'refused', used: false, but: no, tiers: [], category: null })]);
    expect((await s.get('/api/ai/answers')).body.answers.filter((a: any) => a.state === 'refused')).toEqual([expect.objectContaining({ label: 'DG_Zorb, Demo Gear', but: no })]); expect(await s.family('DG_Quib')).toMatchObject({ how: 'ai' }); // the others in the same answer count
  });
  it('and goes to a stronger Claude, which is asked once', async () => {
    const s = await studio({ DG_Zorb: { tiers: ['Tier13'] } }); await s.run(SORT); expect((await s.ready()).map((x) => [x.id, x.count])).toEqual([['sorting-harder smaller mods', 4]]);
    await s.run(SMALL); const web = await s.ready(); expect(web.map((x) => [x.id, x.blocked])).toEqual([['sorting-web smaller mods', { why: 'off', what: 'Search the web for a family' }]]); expect((await s.r.start(web[0].id)).status).toBe(409); expect(s.provider.asked.every((q) => q.mostSearches === 0)).toBe(true);
  });
});

describe('an answer that is not as it was asked', () => {
  it('is read through the words around it; one item it says nothing about is counted as no answer', async () => {
    const s = await studio(); s.provider.answer = (q) => `Here you are:\n\`\`\`json\n[${answers({ DG_Quib: null })(q).text.split('\n').filter(Boolean).join(',\n')}]\n\`\`\`\nItem {DG_Quib} I do not know.`;
    const body = await s.run(SORT); expect(await s.family('DG_Zorb')).toMatchObject({ how: 'ai' }); expect(body.answers.missing).toBe(1); expect((await s.why('DG_Quib')).answers[0]).toMatchObject({ state: 'missing', but: 'Claude gave no answer about this one.' });
  });
  it('when it was cut off, what is whole counts and the rest is asked again; when nothing can be used the run stops and says so', async () => {
    const s = await studio(); s.provider.answer = (q) => ({ text: answers()(q).text.slice(0, 260), whole: false }); const body = await s.run(SORT); expect(body.answers.missing).toBe(0); expect((await s.family('DG_Quib')).how).toBe('ai'); expect((await s.ready())[0]).toMatchObject({ id: SORT, count: 3 });
    s.provider.answer = () => 'I cannot help with that.'; expect((await s.run(SORT)).runs[0]).toMatchObject({ state: 'stopped', message: 'Studio could not use the answer, so it stopped.' });
  });
  it('is found too when the answers stand in a list inside one object', async () => { const s = await studio(); s.provider.answer = (q) => JSON.stringify({ items: objectsIn(answers()(q).text) }); await s.run(SORT); expect((await s.all()).filter((f) => f.how === 'ai')).toHaveLength(4); });
  it('names a page only when the search found it and it is a web address', async () => {
    const s = await studio({ DG_Zorb: { sources: ['weight in g', 'https://example.invalid/a', 'javascript:alert(1)', 'https://example.invalid/b'] } }); const say = s.provider.answer!; s.provider.answer = (q) => ({ ...(say(q) as object), found: [{ url: 'https://example.invalid/a', title: 'A page' }, { url: 'javascript:alert(1)', title: 'Bad' }] });
    await s.run(SORT); expect((await s.why('DG_Zorb')).answers[0].sources).toEqual([{ what: 'weight in g' }, { what: 'A page', url: 'https://example.invalid/a' }]);
  });
  it('about items nobody asked about is left alone, and only the first answer about one counts', async () => {
    const s = await studio(); s.provider.answer = (q) => `${JSON.stringify({ item: 'Hammer', ...SAW })}\n${answers()(q).text}\n${JSON.stringify({ item: 'DG_Zorb', ...SAW, tiers: ['Tier3'] })}`; await s.run(SORT); expect((await s.family('DG_Zorb')).tiers).toEqual(['Tier1', 'Tier2']); expect((await s.all()).filter((f) => f.how === 'ai')).toHaveLength(4);
  });
});

describe('objectsIn', () => {
  it('finds whole objects between other words, with brackets and quotes in their text, and leaves out what is not whole', () => {
    expect(objectsIn('a "quote { x {"a": "}{", "b": {"c": "\\"}"}} and {not json} {"d": 1}\n{"e": ')).toEqual([{ a: '}{', b: { c: '"}' } }, { d: 1 }]); expect(objectsIn('')).toEqual([]);
  });
});

describe('a second opinion', () => {
  it('is only put in the list when he asks for it, can be taken back, is asked once, and counts more than the first', async () => {
    const s = await studio(); expect((await s.second('DG_Zorb', true)).status).toBe(400); await s.run(SORT); expect(await s.why('DG_Zorb')).toMatchObject({ can: true, asked: false });
    expect((await s.second('DG_Zorb', true)).body).toMatchObject({ can: false, asked: true }); expect((await s.ready()).find((x) => x.id === 'sorting-second')).toMatchObject({ title: 'A second opinion on DG_Zorb', claude: 'Opus 5.6', count: 1 }); expect(s.provider.asked).toHaveLength(1);
    expect((await s.second('DG_Zorb', false)).body).toMatchObject({ can: true, asked: false }); expect((await s.ready()).some((x) => x.id === 'sorting-second')).toBe(false); await s.second('DG_Zorb', true);
    s.provider.answer = answers({ DG_Zorb: { tiers: ['Tier3'], why: 'It is heavier than that.' } }); await s.run('sorting-second'); expect(await s.family('DG_Zorb')).toMatchObject({ tiers: ['Tier3'], claude: 'Opus 5.6' });
    const why = await s.why('DG_Zorb'); expect(why).toMatchObject({ can: false, asked: false }); expect(why.answers.map((a: any) => [a.claude, a.used])).toEqual([['Opus 5.6', true], ['Haiku 5.5', false]]); expect((await s.second('DG_Zorb', true)).status).toBe(400);
  });
  it('that brought no answer can be asked for again', async () => {
    const s = await studio(); await s.run(SORT); await s.second('DG_Zorb', true); s.provider.answer = () => 'I would rather not say.'; await s.run('sorting-second'); expect(await s.why('DG_Zorb')).toMatchObject({ can: true, asked: false }); expect((await s.second('DG_Zorb', true)).status).toBe(200);
  });
  it('that is refused leaves the first answer in place', async () => {
    const s = await studio(); await s.run(SORT); await s.second('DG_Zorb', true); s.provider.answer = answers({ DG_Zorb: { tiers: ['Tier13'] } }); await s.run('sorting-second'); expect(await s.family('DG_Zorb')).toMatchObject({ tiers: ['Tier1', 'Tier2'], claude: 'Haiku 5.5' });
  });
  it('needs a family that is there, and a clear wish', async () => { const s = await studio(); expect((await s.post('/api/ai/second', { family: 'x', want: true })).status).toBe(404); expect((await s.post('/api/ai/second', { family: 'x' })).status).toBe(400); });
});

describe('after an answer', () => {
  it('approving it writes only the category and tiers, remembers that Claude said it, and the family is his from then on', async () => {
    const s = await studio(); await s.run(SORT); const f = await s.family('DG_Zorb'); const p = await s.save({ kind: 'sorting-items', file: GEAR, rows: [{ names: ['DG_Zorb'], category: f.category, group: f.group, tiers: f.tiers, own: false, ai: true }] });
    expect(p.preview.sorting).toMatchObject({ byAi: 1 }); expect(s.text(GEAR)).toBe(gear({ zorb: ['Tier1', 'Tier2'] })); const { entries } = JSON.parse(s.text(`studio/ledger/${p.batch}.json`)) as { entries: { source: string }[] }; expect(entries.length).toBeGreaterThan(0); expect(entries.every((e) => e.source === 'ai')).toBe(true);
    expect(await s.family('DG_Zorb')).toMatchObject({ approved: 'all' }); expect((await s.family('DG_Zorb')).how).not.toBe('ai'); const why = await s.why('DG_Zorb'); expect(why).toMatchObject({ over: 'approved', row: null, can: false, asked: false }); expect(why.answers).toEqual([expect.objectContaining({ used: false, old: true, why: 'It weighs as much as a saw.', sent: expect.stringContaining('DG_Zorb'), got: expect.stringContaining('Tier2') })]); expect((await s.second('DG_Zorb', true)).status).toBe(404);
  });
  it('one he changed first is his own choice, and Proposals still knows that it began with Claude', async () => {
    const s = await studio(); await s.run(SORT); const row = (names: string[], o: object) => ({ names, category: 'tools', group: 'hand-tools', tiers: ['Tier2'], own: false, ...o }); const p = await s.save({ kind: 'sorting-items', file: GEAR, rows: [row(['DG_Zorb'], { own: true, ai: true }), row(['DG_Quib'], { ai: true }), row(['DG_Nub'], { own: true })] });
    expect(p.preview.sorting).toMatchObject({ suggested: false, byAi: 2, changedAi: 1 }); const { entries } = JSON.parse(s.text(`studio/ledger/${p.batch}.json`)) as { entries: { item: string; source: string }[] }; const by = (item: string) => [...new Set(entries.filter((e) => e.item === item).map((e) => e.source))]; expect([by('DG_Zorb'), by('DG_Quib')]).toEqual([['manual'], ['ai']]);
  });
  it('one he approved in Studio only, where the file stays the same, is his too: no answer is laid over it', async () => {
    const s = await studio(); await s.run(SORT); expect((await s.family('DG_Nub')).how).toBe('ai'); await s.save({ kind: 'sorting-items', file: GEAR, rows: [{ names: ['DG_Nub'], category: 'tools', group: null, tiers: ['Tier3'], own: true }] }); expect(await s.family('DG_Nub')).toMatchObject({ how: 'yours', approved: 'all', tiers: ['Tier3'] }); expect(await s.why('DG_Nub')).toMatchObject({ over: 'approved', row: null });
  });
  it('a change in the file of its mod makes the answer count no more, and the family is asked about again', async () => {
    const s = await studio(); await s.run(SORT); expect((await s.ready()).map((x) => x.id)).not.toContain(SORT); writeFileSync(join(s.root, GEAR), gear({ zorb: ['Tier3'] })); expect((await s.family('DG_Zorb')).how).not.toBe('ai'); expect((await s.ready())[0]).toMatchObject({ id: SORT, count: 1 }); expect((await s.family('DG_Quib')).how).toBe('ai');
  });
  it('a tier or category the map has lost since makes it count no more (line 5), and it can still be looked back at', async () => {
    const s = await studio(); await s.run(SORT); const at = join(s.root, LIMITS); const limits = readFileSync(at, 'utf8'); expect((await s.family('DG_Zorb')).tiers).toEqual(['Tier1', 'Tier2']);
    for (const [was, now] of [['Tier2', 'Tier7'], ['"tools"', '"gadgets"']] as const) {
      writeFileSync(at, limits.replace(was, now)); expect((await s.all()).filter((f) => f.how === 'ai'), was).toEqual([]); expect(await s.why('DG_Zorb')).toMatchObject({ row: null, over: null, can: false, answers: [{ used: false, old: true, like: 'Saw' }] }); expect((await s.ready())[0], was).toMatchObject({ id: SORT, count: 4 });
    }
    writeFileSync(at, limits); expect((await s.all()).filter((f) => f.how === 'ai')).toHaveLength(4);
  });
  it('and a restart they are all still there', async () => { const s = await studio(); await s.run(SORT); await s.r.restart(); expect(Object.keys((await s.r.get('/api/sorting')).body.claude)).toHaveLength(4); });
});

describe('when the AI file cannot be used', () => {
  it('sorting goes on without the answers, and nothing in the file is changed', async () => {
    const s = await studio(); await s.run(SORT); const file = join(s.folder, AI_FILE); expect(existsSync(file)).toBe(true);
    const db = new DatabaseSync(file); db.exec('BEGIN EXCLUSIVE'); try { const r = await s.get('/api/sorting'); expect(r.status).toBe(200); expect(r.body.families).toHaveLength(5); expect(r.body.claude).toEqual({}); expect(await s.get('/api/ai')).toMatchObject({ status: 503 }); const t = Date.now(); expect(() => AiStore.use(s.folder, 'read', () => {})).toThrow(); expect(Date.now() - t).toBeLessThan(4000); /* a look waits one second, a save five */ } finally { db.exec('ROLLBACK'); db.close(); }
    expect((await s.family('DG_Zorb')).how).toBe('ai'); // and is back when the file is
    writeFileSync(file, 'not a database, but long enough to be looked at as one'); const r = await s.get('/api/sorting'); expect(r.status).toBe(200); expect(r.body.claude).toEqual({}); expect(readFileSync(file, 'utf8')).toMatch(/^not a database/);
  });
});
