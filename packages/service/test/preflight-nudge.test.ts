// Tooling Task 2 (plan docs/superpowers/plans/2026-12-15-tooling-setup-batch-2.md): the UserPromptSubmit hook scripts/preflight-nudge.mjs.
// When the owner's prompt starts a build step ("STEP 7f only ...") it adds a note telling the assistant to run /step-preflight first.
// It must never block or fail.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const script = join(root, 'scripts', 'preflight-nudge.mjs');
const run = (stdin: string) => { const r = spawnSync(process.execPath, [script], { input: stdin, encoding: 'utf8' }); return { code: r.status, out: r.stdout, err: r.stderr }; };
const prompt = (p: string) => JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt: p });

describe('preflight-nudge hook', () => {
  it('a prompt that starts "STEP 7f only ..." gets the nudge naming /step-preflight', () => {
    const r = run(prompt('STEP 7f only (findings F-157 and F-158). The owner authorised exactly this.'));
    expect(r.code).toBe(0); expect(r.out).toContain('/step-preflight');
  });
  it('the same when the prompt has leading blank lines or the "document:" wrapper', () => {
    expect(run(prompt('\n\n  STEP 8b fix round')).out).toContain('/step-preflight');
    expect(run(prompt('document:\nSTEP 7f only')).out).toContain('/step-preflight');
  });
  it('ordinary prompts get nothing, including lower-case "step" and the word in the middle of a sentence', () => {
    for (const p of ['hello', '', 'Please do this step by step', 'what is the next STEP in the plan?', 'step 7f']) {
      const r = run(prompt(p)); expect(r.code).toBe(0); expect(r.out).toBe('');
    }
  });
  it('exits 0 with no output for malformed or empty input (fails open)', () => {
    for (const s of ['', 'not json', '{', '{"prompt":42}', '[]', 'null']) { const r = run(s); expect(r.code).toBe(0); expect(r.out).toBe(''); }
  });
  it('the nudge says what the preflight does and that nothing else starts', () => {
    const out = run(prompt('STEP 9 only')).out;
    expect(out).toMatch(/origin\/main/); expect(out).toMatch(/baseline/i); expect(out).toMatch(/stop/i);
  });
});
