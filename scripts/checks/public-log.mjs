// X-5 (Codex, 24 Dec 2026): what GitHub's public log may say about a test run. The tests read the owner's private server files, so nothing a test prints, and no error message, may reach that log.
// scripts/github-tests.mjs and scripts/clickthrough.mjs throw away everything the test run prints there, and show only what the functions below let through:
// counts, the names and lines of the project's own public files, titles that stand word for word in such a file, the system's and the browser's own error codes, and a few fixed sentences.
// WHAT THIS DOES NOT DO: stop code that is written to get round it. Anyone who can push a branch to this repository can run code beside the private files (docs/records/public-repo-ci.md).
import { constants } from 'node:os';
import { getSystemErrorMap } from 'node:util';

/** True when the output of this program can be read by anyone. */
export const isPublicLog = (env = process.env) => Boolean(env.GITHUB_ACTIONS || env.CI);

/** The environment for a test run whose output is thrown away: without GitHub's own settings, among them the files through which a program can write on the public page of the run. */
export const privateEnv = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([k]) => !/^(GITHUB|ACTIONS)_/i.test(k)));

const CODES = new Set([...Object.keys(constants.errno), ...[...getSystemErrorMap().values()].map(([code]) => code)]); // Windows also gives UNKNOWN, which is only in the second list
const NAMES = new Set(['AssertionError', 'AggregateError', 'EvalError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TypeError', 'TimeoutError', 'URIError']);
const OWN_CODE = /(?:^|[\\/(])((?:packages|scripts)[\\/][\w.@\\/-]+\.(?:tsx?|mjs|js))$/;
/** The browser's own code for a page it could not open. Only at the very start of the message, where Playwright puts it after the name of the step; the address behind it is never shown (owner's yes, 27 Dec 2026). */
const BROWSER_CODE = /^page\.(?:goto|reload|goBack|goForward): (net::ERR_[A-Z0-9_]+)(?= at |; maybe frame was detached\?|\n|$)/;
const slashes = (s) => s.replaceAll('\\', '/');
/** Studio's own databases, each only where Studio keeps it: no other name in a throw-away folder is ever shown, because a private file can have any name (F-340). */
const OWN_DATABASES = new Set(['pending.sqlite', 'studio/pending.sqlite', 'studio/item-facts.sqlite'].flatMap((f) => ['', '-wal', '-shm', '-journal'].map((end) => f + end)));

/** Why a test, or its set-up or clean-up, failed: the system's or the browser's error code, the time limit or the kind of error, and the line in the project's own code. Never the message, which can quote a server file. */
export function safeReason(e) {
  const code = String(e?.code ?? ''); const known = CODES.has(code) || /^ERR_[A-Z0-9_]+$/.test(code);
  const browser = BROWSER_CODE.exec(String(e?.message ?? ''))?.[1];
  const timeout = /\btimed out in \d+ ?ms/.exec(String(e?.message ?? ''))?.[0];
  const place = /[\\/](studio-[a-z0-9]+)-[^\\/]+(?:[\\/](.*))?$/.exec(String(e?.path ?? '')); // Studio's throw-away folders
  const inside = place?.[2] === undefined ? 'the folder itself' : OWN_DATABASES.has(slashes(place[2])) ? slashes(place[2]).replace('studio/', '') : 'a file';
  const own = (file) => { const f = OWN_CODE.exec(String(file ?? ''))?.[1]; return f && slashes(f); };
  const frame = (Array.isArray(e?.stacks) ? e.stacks : []).map((s) => own(s?.file) && `at ${own(s.file)}:${Number(s.line)}`).find(Boolean)
    ?? String(e?.stack ?? '').replace(String(e?.message ?? ''), () => '').split('\n').map((l) => own(/^\s+at (?:.*\()?(.*?):\d+:\d+\)?\s*$/.exec(l)?.[1])).filter(Boolean).map((f) => `in ${f}`)[0]; // an error outside every test has no worked-out lines; its stack starts with the message, which is cut off first
  return [known ? code : browser || timeout || (NAMES.has(e?.name) ? e.name : 'Error'), known && /^[a-z]+$/.test(String(e?.syscall ?? '')) ? `(${e.syscall})` : '', place ? `on ${inside} in ${place[1]}` : '', frame ?? ''].filter(Boolean).join(' ');
}

/** A test's title when it stands word for word in its public test file. A title made while the test runs can hold a name from a server file, so then only the line is given. */
export function publicTitle(title, source, line) {
  const at = Number.isInteger(line) ? `line ${line}: ` : '';
  return at + (title && (source.includes(title) || source.replace(/\\(['"`\\])/g, '$1').includes(title)) ? title : 'a check whose title is made while it runs, so it is not shown here');
}

const SENTENCES = [
  /^\d+ test\(s\) failed\.$/,
  /^Only \d+ (test files ran|tests were registered|tests passed); [^\n]*$/,
  /^There are more tests than the baseline \([^\n]*\)\. [^\n]*$/,
  /^(server-copy\/|studio\/item-facts\.sqlite) changed during the test run \([^\n]*$/,
  /^docs\/records\/test-baseline\.json is missing: [^\n]*$/,
  /^\.only\( found in packages\/[\w./-]+: [^\n]*$/,
];
/** What the checks around a full test run (packages/service/test/run-guards.ts) found: their own sentences, which hold counts and names of public files. A sentence that is not known here is not shown. */
export function publicProblem(text) {
  const skipped = /^Skipped or todo test not on the allowlist: (packages\/[\w./-]+\.tsx?) > /.exec(text);
  if (skipped) return `A skipped or todo test in ${skipped[1]} is not listed in docs/records/test-baseline.json.`;
  if (/^The no-write check could not read /.test(text)) return 'The no-write check could not read one of the files it guards.';
  if (/^docs\/records\/test-baseline\.json could not be compared: /.test(text)) return 'docs/records/test-baseline.json could not be read or compared.';
  return SENTENCES.some((r) => r.test(text)) ? text : 'Another check around the test run failed. Run "npx vitest run" on a PC or in a thread to see which.';
}

/** The lines to print for one test file in the summary of scripts/test-faults.mjs, which holds only text from the functions above. */
export function faultLines(f) {
  return [...f.broke.map((why) => `its set-up or clean-up: ${why}`), ...f.failed.map((t) => `${t.title}${t.why.length ? ` [${t.why.join('; ')}]` : ''}`)];
}
