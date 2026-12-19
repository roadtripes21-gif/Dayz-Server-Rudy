// npm run facts -- <path to mods folder> [more folders]   (or set STUDIO_MODS_PATH, folders separated by ; on Windows, : elsewhere)
// Rebuilds studio/item-facts.sqlite and prints a plain-text summary. The folder is never hard coded.
import { delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runFacts } from './run';

try {
  const args = process.argv.slice(2);
  const fromEnv = (process.env.STUDIO_MODS_PATH ?? '').split(delimiter).filter(Boolean);
  const modsPaths = args.length ? args : fromEnv;
  const repoRoot = process.env.STUDIO_REPO_ROOT || fileURLToPath(new URL('../../../../', import.meta.url));
  console.log(runFacts({ repoRoot, modsPaths }).summary);
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}
