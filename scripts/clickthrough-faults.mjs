// Vitest reporter used by scripts/clickthrough.mjs: the JSON report does not say why a set-up or clean-up failed, so this writes it, in the safe form of safeReason,
// to the file named in STUDIO_FAULTS: { "<test file>": ["<reason>", ...] }.
import { writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { safeReason } from './clickthrough-result.mjs';

export default class ClickthroughFaults {
  faults = {};
  onTestModuleEnd(mod) {
    const errors = [...mod.errors(), ...[...mod.children.allSuites()].flatMap((s) => s.errors())];
    if (errors.length) this.faults[basename(mod.moduleId).replace('.browser.test.ts', '')] = [...new Set(errors.map(safeReason))];
  }
  onTestRunEnd() { if (process.env.STUDIO_FAULTS) writeFileSync(process.env.STUDIO_FAULTS, JSON.stringify(this.faults)); }
}
