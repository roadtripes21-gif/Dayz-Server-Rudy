// F-080 / F-083: one empty Git config and one empty home folder for the whole test run, made here and deleted afterwards.
// The test helper reads them with inject('studioGit') and fails loudly if this setup is not wired in (see vitest.config.ts).
import { tmpdir } from 'node:os';
import { rmSync } from 'node:fs';
import type { TestProject } from 'vitest/node';
import { makeGitConfigDir, removeLeftoverGitConfigs } from './gitcfg';
import { startGuards } from './run-guards';

declare module 'vitest' { export interface ProvidedContext { studioGit: { config: string; home: string } } }

// Step P2 (automatic checks 1 and 2, see run-guards.ts): the same setup also hashes server-copy/ and studio/item-facts.sqlite before the run and, at the end of a full
// run, compares them and the test counts with docs/records/test-baseline.json; a failure sets exit code 1.
export default function setup(project: TestProject): () => void | Promise<void> {
  removeLeftoverGitConfigs(tmpdir()); // from an interrupted earlier run
  const g = makeGitConfigDir(tmpdir());
  project.provide('studioGit', { config: g.config, home: g.home });
  const finish = startGuards(project);
  return () => { rmSync(g.dir, { recursive: true, force: true }); return finish(); };
}
