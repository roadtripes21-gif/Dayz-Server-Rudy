// Vitest reporter used by scripts/github-tests.mjs and scripts/clickthrough.mjs: writes what failed, and why, to the file named in STUDIO_FAULTS. Every text in it comes from
// scripts/checks/public-log.mjs, so the file is fit for a public log. It is written again whenever a test file starts or ends, so a run that is stopped still says how far it came.
import { readFileSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { publicTitle, safeReason } from './checks/public-log.mjs';

const reasons = (errors) => [...new Set((errors ?? []).map(safeReason))];

export default class TestFaults {
  out = process.env.STUDIO_FAULTS;
  root = process.cwd();
  files = new Map();
  constructor() { delete process.env.STUDIO_FAULTS; } // a test that starts a test run of its own must not write here
  onInit(vitest) { this.root = vitest.config.root; }
  read(mod) {
    const tests = [...mod.children.allTests()]; const count = (s) => tests.filter((t) => t.result().state === s).length;
    let source = ''; try { source = readFileSync(mod.moduleId, 'utf8'); } catch { /* locked or gone: then no title of it is shown */ }
    const d = mod.diagnostic(); const seconds = Math.round((d.environmentSetupDuration + d.prepareDuration + d.collectDuration + d.setupDuration + d.duration) / 1000);
    return {
      done: true, seconds, passed: count('passed'), skipped: tests.length - count('passed') - count('failed'),
      broke: reasons([...mod.errors(), ...[...mod.children.allSuites()].flatMap((s) => s.errors())]),
      failed: tests.filter((t) => t.result().state === 'failed').map((t) => ({ title: publicTitle(t.name, source, t.location?.line), why: reasons(t.result().errors) })),
    };
  }
  put(mod, facts) { const file = relative(this.root, mod.moduleId).replaceAll('\\', '/'); this.files.set(file, { file, ...facts }); }
  save(finished, unhandled) { if (this.out) writeFileSync(this.out, JSON.stringify({ finished, files: [...this.files.values()], unhandled })); }
  sofar() { try { this.save(false, []); } catch { /* only the last write counts */ } }
  onTestModuleStart(mod) { this.put(mod, { done: false, passed: 0, skipped: 0, broke: [], failed: [] }); this.sofar(); }
  onTestModuleEnd(mod) { this.put(mod, this.read(mod)); this.sofar(); }
  onTestRunEnd(mods, unhandled) { for (const m of mods) this.put(m, this.read(m)); this.save(true, reasons(unhandled)); }
}
