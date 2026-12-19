// Golden-file tests (Stage 1, D-027): small, read-only, using only files already in the repo. Inputs from server-copy/ are read from frozen
// snapshots in packages/core/test/golden/inputs/ (Stage 1b, F-104), never from the live working copy; reference/ files are read in place. Each stores a parsed summary
// (counts, names, a hash of the canonical output) under packages/core/test/golden/. Golden files are rewritten only by
// `node scripts/golden-update.mjs --confirm`, never by a normal run. The input's own sha256 is stored too, so a changed input
// (for example when the owner replaces server-copy/ with the install files) fails with a plain "the input file changed" error, before any diff of the summary.
import { describe, it } from 'vitest';
import { parseTypes, parseLimits, parseMarketCategory, parseMarketSettings, parseTraderZone, parseTradersMap, parseConfigBin, parseConfigCpp, canonicalClass, countClasses, readPbo, bytesSource, buildFacts, type ConfigClass, type ModConfig } from '../src';
import { buildPbo, rapify, SAMPLE_CPP, SAMPLE_TREE } from './mod-fixtures';
import { expectGolden, readInput, sha256, tally } from './golden-helper';

const names = (xs: string[], n = 3) => ({ first: xs.slice(0, n), last: xs.slice(-n) });

function typesSummary(rel: string) {
  const { buf, input } = readInput(rel);
  const d = parseTypes(buf);
  const canon = d.entries.map((e) => [e.name, e.nominal?.value ?? null, e.min?.value ?? null, e.locked ?? null, e.category, e.blankCategory, e.extraCategories, e.tiers, e.usages, e.userTiers, e.userUsages]);
  return {
    input, ok: d.ok, issues: d.issues.map((i) => i.code), entries: d.entries.length,
    locked: tally(d.entries.flatMap((e) => (e.locked ? [e.locked] : []))), nominalZero: d.entries.filter((e) => e.nominal?.value === 0).length,
    categories: tally(d.entries.map((e) => e.category ?? '(none)')), tiers: tally(d.entries.flatMap((e) => e.tiers)), usages: tally(d.entries.flatMap((e) => e.usages)),
    names: names(d.entries.map((e) => e.name)), canonicalSha256: sha256(JSON.stringify(canon)),
  };
}

describe('golden: types files', () => {
  it('vanilla types.xml (server-copy, Deer Isle mission)', () => expectGolden('core', 'types-vanilla', typesSummary('server-copy/mpmissions/empty.deerisle/db/types.xml')));
  it('a mod types.xml (ETMedical)', () => expectGolden('core', 'types-mod-etmedical', typesSummary('server-copy/mods/ETMedical/types.xml')));
  it('a mod types file with several tiers and usages (Forward Operator Gear)', () => expectGolden('core', 'types-mod-fog', typesSummary('server-copy/mods/Forward Operator Gear/FOG_Types.xml')));
});

describe('golden: limits definition', () => {
  it('cfglimitsdefinition.xml and its user file', () => {
    const def = readInput('server-copy/mpmissions/empty.deerisle/cfglimitsdefinition.xml'), user = readInput('server-copy/mpmissions/empty.deerisle/cfglimitsdefinitionuser.xml');
    const l = parseLimits(def.buf, user.buf); const sorted = (s: Set<string>) => [...s];
    expectGolden('core', 'limits-deerisle', { inputs: [def.input, user.input], ok: l.ok, issues: l.issues.map((i) => i.code),
      counts: { categories: l.categories.size, tags: l.tags.size, usages: l.usages.size, values: l.values.size, userUsages: l.userUsages.size, userValues: l.userValues.size },
      categories: sorted(l.categories), values: sorted(l.values), userUsages: sorted(l.userUsages), userValues: sorted(l.userValues), usagesSha256: sha256(JSON.stringify(sorted(l.usages))), tagsSha256: sha256(JSON.stringify(sorted(l.tags))) });
  });
});

describe('golden: Expansion market files', () => {
  it('a market category (Assault_Rifles.json)', () => {
    const { buf, input } = readInput('server-copy/mods/DayZ-Expansion-Bundle/Market/Assault_Rifles.json'); const d = parseMarketCategory(buf);
    const canon = d.items.map((i) => [i.className, i.index, i.min?.value ?? null, i.max?.value ?? null, i.sellPercent?.value ?? null, i.variants, i.locked ?? null]);
    expectGolden('core', 'market-assault-rifles', { input, ok: d.ok, issues: d.issues.map((i) => i.code), items: d.items.length, locked: tally(d.items.flatMap((i) => (i.locked ? [i.locked] : []))),
      withItemSellPercent: d.items.filter((i) => i.sellPercent).length, fixedPrice: d.items.filter((i) => i.min && i.max && i.min.value === i.max.value).length,
      variants: d.items.reduce((n, i) => n + i.variants.length, 0), names: names(d.items.map((i) => i.className)), canonicalSha256: sha256(JSON.stringify(canon)) });
  });
  it('MarketSettings.json', () => {
    const { buf, input } = readInput('server-copy/mods/DayZ-Expansion-Bundle/settings/MarketSettings.json'); const d = parseMarketSettings(buf);
    expectGolden('core', 'market-settings', { input, ok: d.ok, issues: d.issues.map((i) => i.code), sellPercent: d.sellPercent?.value ?? null });
  });
  it('a trader zone (traderzones/World.json)', () => {
    const { buf, input } = readInput('server-copy/mods/DayZ-Expansion-Bundle/traderzones/World.json'); const d = parseTraderZone(buf);
    expectGolden('core', 'trader-zone-world', { input, ok: d.ok, issues: d.issues.map((i) => i.code), position: d.position?.map((p) => p.value) ?? null, radius: d.radius?.value ?? null, buyPercent: d.buyPercent?.value ?? null, sellPercent: d.sellPercent?.value ?? null });
  });
  it('traders.map (reference, Deer Isle)', () => {
    const { buf, input } = readInput('reference/expansion-deerisle/mpmissions/Expansion.deerisle/expansion/traders/traders.map'); const d = parseTradersMap(buf);
    expectGolden('core', 'traders-map-deerisle', { input, ok: d.ok, issues: d.issues.map((i) => i.code), entries: d.entries.length, locked: d.entries.filter((e) => e.locked).length,
      names: names(d.entries.map((e) => e.name)), canonicalSha256: sha256(JSON.stringify(d.entries.map((e) => [e.name, e.position, e.decimalPlaces, e.locked ?? null]))) });
  });
});

// ---- the test fixtures (made by the tests themselves): both config readers, the PBO reader and the facts extractor
const cfgSummary = (root: ConfigClass, warnings: string[]) => ({ classes: countClasses(root), warnings, topLevel: [...root.children.values()].map((c) => c.name), canonicalSha256: sha256(JSON.stringify(canonicalClass(root))) });

describe('golden: fixtures', () => {
  const bin = rapify(SAMPLE_TREE); const pbo = buildPbo([{ name: 'config.bin', data: bin }, { name: 'data/readme.txt', data: 'hello' }], { prefix: 'Test\\Mod' });
  it('SAMPLE_CPP through parseConfigCpp', () => { const r = parseConfigCpp(SAMPLE_CPP); expectGolden('core', 'fixture-config-cpp', { inputSha256: sha256(SAMPLE_CPP), ...cfgSummary(r.root, r.warnings) }); });
  it('the rapified SAMPLE_TREE through parseConfigBin', () => { const r = parseConfigBin(bin); expectGolden('core', 'fixture-config-bin', { inputBytes: bin.length, inputSha256: sha256(bin), ...cfgSummary(r.root, r.warnings) }); });
  it('a built PBO through readPbo', () => {
    const p = readPbo(bytesSource(pbo));
    expectGolden('core', 'fixture-pbo', { inputBytes: pbo.length, inputSha256: sha256(pbo), prefix: p.prefix ?? null, entries: p.entries.map((e) => [e.name, e.method, e.originalSize, e.size]), config: p.findConfig()?.name ?? null, configSha256: sha256(p.read(p.findConfig()!)) });
  });
  it('buildFacts over the fixture config', () => {
    const cfg: ModConfig = { mod: 'FixtureMod', sourceFile: 'fixture.pbo/config.cpp', root: parseConfigCpp(SAMPLE_CPP).root };
    const r = buildFacts([cfg]);
    expectGolden('core', 'fixture-facts', { items: r.items.length, classesRead: r.classesRead, chainCounts: r.chainCounts, unresolvedBases: r.unresolvedBases, mergedClasses: r.mergedClasses,
      itemNames: r.items.map((i) => `${i.section}/${i.classname}:${i.chainStatus}`), entryHashes: r.items.map((i) => i.entryHash), itemsSha256: sha256(JSON.stringify(r.items)) });
  });
});
