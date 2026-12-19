// Claude Code UserPromptSubmit hook (tooling Task 2). When the owner's prompt starts a build step ("STEP 7f only ...") it prints a note that the
// assistant reads with the prompt, telling it to run /step-preflight first. It only adds a reminder: it never blocks, always exits 0, and
// prints nothing for any other prompt or for input it cannot read (fails open, like scripts/guard.mjs).
import { readFileSync } from 'node:fs';

const START = /^\s*(?:document:\s*)?STEP\b/; // case-sensitive on purpose: "step by step" and "the next step" must not match
try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const prompt = input && typeof input === 'object' && typeof input.prompt === 'string' ? input.prompt : '';
  if (START.test(prompt.slice(0, 200))) {
    console.log([
      'This prompt starts a build step. Before any other work, run /step-preflight: confirm the step\'s prompt and authorisation files are on origin/main,',
      'record the baseline test counts, and set up the branch. If a check fails, stop and tell the owner. Do not start the step until the preflight is done.',
    ].join(' '));
  }
} catch { /* not JSON, empty, or unreadable: say nothing */ }
process.exit(0);
