// Optional real-file check. Skipped unless STUDIO_REAL_FILES names a folder that holds a `mods` folder with the owner's
// real mod files (downloaded outside the repo; never committed). Example: STUDIO_REAL_FILES=/tmp/realfiles npx vitest run packages/service/test/real-files.test.ts
import { describe, it, expect } from 'vitest';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runFacts } from '../src/facts/run';

const dir = process.env.STUDIO_REAL_FILES; const mods = dir ? join(dir, 'mods') : '';
describe.skipIf(!dir || !existsSync(mods))('real mod files (optional, skipped unless STUDIO_REAL_FILES is set)', () => {
  it('reads the real mod files: same counts as the step 6c review, and the PBOs without a config are listed', () => {
    const repo = mkdtempSync(join(tmpdir(), 'real-')); try {
      const r = runFacts({ repoRoot: repo, modsPaths: [mods] });
      expect(r.counts).toMatchObject({ configFilesRead: 4, classesRead: 42, itemsWithFacts: 12, unresolvedBaseClasses: 1 });
      expect(r.summary).toMatch(/HouseNoDestruct/); expect(r.summary).toMatch(/2 PBO files had no config/);
    } finally { rmSync(repo, { recursive: true, force: true }); }
  });
});
