// When two ways to write a folder and a file mean the same one, inside the mission folder.
const parts = (path: string): string[] => path.replaceAll('\\', '/').split('/');

/**
 * The same for two ways to write one file (Windows: capitals, the slash, a way round over `..`, and a dot or space at the end of the file's name make no difference). Null when it leaves the mission folder,
 * or when nobody can say where it leads.
 */
export function lineKey(folder: string, file: string): string | null {
  if (/^([\\/]|[A-Za-z]:)/.test(folder)) return null; const out: string[] = [];
  for (const p of parts(`${folder}/${file}`)) { if (p === '' || p === '.') continue; if (p !== '..') { if (/^\.\.[ .]*$/.test(p)) return null; out.push(p); } else if (!out.pop()) return null; }
  return out.join('/').replace(/[ .]+$/, '').toLowerCase();
}
/** The parts of a path without the dots and spaces that some programs pass over, to see that two paths are surely different. */
export const loose = (path: string): string[] => parts(path).map((p) => p.replace(/^ +|[ .]+$/g, '').toLowerCase()).filter((p) => p !== '');
