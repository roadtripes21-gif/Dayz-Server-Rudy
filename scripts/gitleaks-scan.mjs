// Scans the full Git history for secrets with a pinned gitleaks release (tooling Stage 1, D-027).
// Build aid only: reads the repository, writes nothing into it. Run:  node scripts/gitleaks-scan.mjs
//  - The release (version and SHA-256) is written down below. The archive is downloaded once into a cache folder OUTSIDE the repo,
//    its SHA-256 is checked against the value below, and only then is it unpacked. A mismatch stops with no scan.
//  - The scan uses --redact, so a finding never prints the secret itself. The report goes to the cache folder, not the repo.
//  - Exit code: 0 clean, 1 findings (or the scan failed), 2 the download or checksum failed.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir, platform, arch } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const GITLEAKS_VERSION = '8.30.1';
// SHA-256 from gitleaks_8.30.1_checksums.txt, published with the v8.30.1 release (https://github.com/gitleaks/gitleaks/releases/tag/v8.30.1)
export const CHECKSUMS = {
  'windows_x64.zip': 'd29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e',
  'windows_arm64.zip': 'b95f5e4f5c425cedca7ee203d9afd29597e692c4924a12ed42f970537c72cc0f',
  'linux_x64.tar.gz': '551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb',
  'linux_arm64.tar.gz': 'e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080',
  'darwin_x64.tar.gz': 'dfe101a4db2255fc85120ac7f3d25e4342c3c20cf749f2c20a18081af1952709',
  'darwin_arm64.tar.gz': 'b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5',
};

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const os = { win32: 'windows', linux: 'linux', darwin: 'darwin' }[platform()];
const cpu = { x64: 'x64', arm64: 'arm64' }[arch()];
const suffix = os && cpu ? `${os}_${cpu}.${os === 'windows' ? 'zip' : 'tar.gz'}` : undefined;
if (!suffix || !CHECKSUMS[suffix]) { console.error(`No pinned gitleaks release for ${platform()} ${arch()}.`); process.exit(2); }

const cache = join(process.env.LOCALAPPDATA || process.env.XDG_CACHE_HOME || join(homedir() || tmpdir(), '.cache'), 'dayz-studio-tools', `gitleaks-${GITLEAKS_VERSION}`);
const exe = join(cache, os === 'windows' ? 'gitleaks.exe' : 'gitleaks');
const fileName = `gitleaks_${GITLEAKS_VERSION}_${suffix}`;

if (!existsSync(exe)) {
  mkdirSync(cache, { recursive: true });
  const url = `https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/${fileName}`;
  console.log(`Downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok) { console.error(`Download failed: HTTP ${res.status}`); process.exit(2); }
  const bytes = Buffer.from(await res.arrayBuffer());
  const sum = createHash('sha256').update(bytes).digest('hex');
  if (sum !== CHECKSUMS[suffix]) { console.error(`CHECKSUM MISMATCH for ${fileName}\n  expected ${CHECKSUMS[suffix]}\n  got      ${sum}\nNothing was unpacked or run.`); process.exit(2); }
  const archive = join(cache, fileName); writeFileSync(archive, bytes);
  // bsdtar unpacks both .zip and .tar.gz. On Windows use the system one explicitly (a GNU tar earlier on PATH, as in Git Bash, cannot read .zip), and run inside the cache folder so no drive letter is parsed as a host
  const tar = os === 'windows' ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
  const t = spawnSync(tar, ['-xf', fileName], { cwd: cache, stdio: 'inherit' });
  rmSync(archive, { force: true });
  if (t.status !== 0 || !existsSync(exe)) { console.error('Could not unpack the gitleaks archive.'); process.exit(2); }
}
const v = spawnSync(exe, ['version'], { encoding: 'utf8' });
console.log(`gitleaks ${String(v.stdout).trim()} (pinned ${GITLEAKS_VERSION}; checksum is checked when it is downloaded)`);

const report = join(cache, 'last-report.json');
rmSync(report, { force: true });
// "git" mode scans every commit of every branch in the local repository; --redact hides the secret in all output and in the report
const r = spawnSync(exe, ['git', repo, '--config', join(repo, '.gitleaks.toml'), '--redact', '--log-opts=--all', '--report-format', 'json', '--report-path', report, '--no-banner', '--exit-code', '1'], { encoding: 'utf8' });
process.stdout.write(r.stdout ?? ''); process.stderr.write(r.stderr ?? '');
if (r.status === 0) { console.log('gitleaks: no leaks found in the full history.'); process.exit(0); }
if (r.status === 1 && existsSync(report)) {
  const f = JSON.parse(readFileSync(report, 'utf8'));
  console.error(`gitleaks: ${f.length} finding(s). The secret is redacted; only the place is shown:`);
  for (const x of f) console.error(`  rule ${x.RuleID}  ${x.File}:${x.StartLine}  commit ${String(x.Commit).slice(0, 10)}`);
  console.error(`Stop and tell the owner. Report (redacted): ${report}`);
  process.exit(1);
}
console.error(`gitleaks scan failed (exit ${r.status}).`); process.exit(1);
