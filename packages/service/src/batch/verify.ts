// Proves a Git snapshot can be restored byte-for-byte (GR-098): every blob under the managed roots is written
// to a temp folder and its Git object id is recomputed from the written bytes.
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { gitText, gitCatBlobs } from './git';

export interface RestoreCheck { ok: boolean; files: number; mismatches: string[] }

export const gitBlobOid = (b: Uint8Array) => createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

/** `absent` (T5): paths the snapshot must NOT hold (a file a batch created is not in its "before" snapshot); one that is there is a mismatch. */
export async function verifySnapshotRestores(o: { repoRoot: string; ref: string; managedRoots: string[]; expected?: Record<string, string>; absent?: string[] }): Promise<RestoreCheck> {
  const listing = await gitText(o.repoRoot, ['ls-tree', '-r', '-z', o.ref, '--', ...o.managedRoots]);
  const dir = await mkdtemp(join(tmpdir(), 'studio-verify-'));
  const mismatches: string[] = [];
  let files = 0;
  try {
    // F-171: one Git process reads every blob (the spawn per file was the cost); each file is still written to the temp folder, read back and compared exactly as before
    const blobs: { path: string; oid: string }[] = [];
    for (const rec of listing.split('\0').filter(Boolean)) {
      const tab = rec.indexOf('\t');
      const [mode, type, oid] = rec.slice(0, tab).split(' ');
      if (type !== 'blob' || mode === '160000') continue;
      blobs.push({ path: rec.slice(tab + 1), oid: oid! });
    }
    await gitCatBlobs(o.repoRoot, blobs.map((b) => b.oid), async (oid, i, data) => {
      const path = blobs[i]!.path;
      const out = join(dir, path);
      await mkdir(dirname(out), { recursive: true });
      await writeFile(out, data);
      const back = await readFile(out);
      files++;
      if (gitBlobOid(back) !== oid) mismatches.push(path);
      else if (o.expected && path in o.expected && sha256(back) !== o.expected[path]) mismatches.push(path);
    });
    // F-230: an expected path that is not in the snapshot at all is a mismatch too (a snapshot that lacks a file must never pass), named after the others
    if (o.expected) { const met = new Set(blobs.map((b) => b.path)); for (const path of Object.keys(o.expected)) if (!met.has(path)) mismatches.push(path); }
    if (o.absent?.length) {
      // asked of Git directly, not only of the listing above: a path outside the managed roots would not be listed
      const there = await gitText(o.repoRoot, ['ls-tree', '-r', '-z', '--name-only', o.ref, '--', ...o.absent]);
      for (const path of there.split('\0').filter(Boolean)) if (o.absent.includes(path)) mismatches.push(path);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  return { ok: mismatches.length === 0, files, mismatches };
}
