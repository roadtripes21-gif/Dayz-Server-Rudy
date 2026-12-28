import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { defineConfig } from 'vitest/config';
import { BaseSequencer, type TestSpecification } from 'vitest/node';
import { divide } from './scripts/checks/test-parts.mjs';

/** For --shard (the Windows parts on GitHub): parts that take about equally long, instead of parts with equally many files. Without --shard every file runs, in the usual order. */
class EvenParts extends BaseSequencer {
  override async shard(files: TestSpecification[]) {
    const { root, shard } = this.ctx.config; let times: unknown;
    try { times = JSON.parse(readFileSync(new URL('./docs/records/test-times.json', import.meta.url), 'utf8'))?.seconds; } catch (e) { if ((e as { code?: string }).code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e; /* no list, or not a list: the same on every machine, and every file counts the same. A list that only this machine cannot read must stop it, because it would divide differently from the others */ }
    const name = (f: TestSpecification) => relative(root, f.moduleId).replaceAll('\\', '/'); const all = new Map(files.map((f) => [name(f), f]));
    return divide([...all.keys()], times, shard!.count)[shard!.index - 1]!.map((f) => all.get(f)!); // the slowest first
  }
  override async sort(files: TestSpecification[]) { return this.ctx.config.shard ? files : super.sort(files); }
}
export default defineConfig({
  test: { globalSetup: ['packages/service/test/global-setup.ts'], include: ['packages/*/test/**/*.test.{ts,tsx}'], testTimeout: 60000, hookTimeout: 60000, sequence: { sequencer: EvenParts } },
});
