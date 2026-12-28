// Counts the tests of one part of the suite without running them, for scripts/github-tests.mjs: node scripts/count-tests.mjs <part, such as 2/2> <file for the answer> [another settings file, such as vitest.browser.config.ts].
// The test files are loaded as in a real run, so tests that are made while a file loads count too. A skipped test counts as well ("vitest list" leaves those out).
// The answer holds the names of the tests. A name can be made from a private file, so it goes to a file and never to a log.
import { writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { createVitest } from 'vitest/node';

const [part, out, config] = process.argv.slice(2);
const vitest = await createVitest('test', { watch: false, run: false, shard: part, reporters: [], includeTaskLocation: true, ...(config && { config }) }); // not a run: packages/service/test/run-guards.ts then has no results to judge
const { testModules, unhandledErrors } = await vitest.collect([], { staticParse: false });
const files = testModules.map((m) => {
  const tests = [...m.children.allTests()]; const broke = m.errors().length + [...m.children.allSuites()].reduce((n, s) => n + s.errors().length, 0);
  return { file: relative(vitest.config.root, m.moduleId).replaceAll('\\', '/'), tests: tests.length, skipped: tests.filter((t) => t.result().state === 'skipped').length, broke: broke > 0, names: tests.map((t) => ({ full: t.fullName, title: t.name, line: t.location?.line, ...(t.options.fails && { fails: true }) })) };
});
writeFileSync(out, JSON.stringify({ files, unhandled: unhandledErrors.length }));
await vitest.close();
process.exit(0);
