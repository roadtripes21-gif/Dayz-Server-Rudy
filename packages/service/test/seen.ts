// The owner looks at a proposal, then approves or changes it: the request names the version that was seen (Codex X-5).
/** `fetch`, except that an approve or a change without its own `revision` first reads the proposal, as the screen does, and names the version it got. */
export async function ownerFetch(url: string, init: RequestInit = {}): Promise<Response> {
  if ((init.method === 'POST' && url.endsWith('/approve')) || (init.method === 'PATCH' && url.includes('/api/proposals/'))) {
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : {};
    if (!('revision' in body)) {
      const seen = await (await fetch(url.replace(/\/approve$/, ''))).json() as { revision?: string };
      return fetch(url, { ...init, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, revision: seen.revision ?? 'none' }) });
    }
  }
  return fetch(url, init);
}
