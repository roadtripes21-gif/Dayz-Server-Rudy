// The owner looks at a proposal, then approves or changes it: the request names the version that was seen (Codex X-5).
/** `fetch`, except that an approve or a change without its own `revision` first reads the proposal, as the screen does, and names the version it got. */
export async function ownerFetch(url: string, init: RequestInit = {}): Promise<Response> {
  // A new connection each time. The service runs in the test's own process: when a test keeps it busy for more than 5 seconds
  // (adding 400 files to Git on Windows), Node closes the kept connection just as the next request uses it, and fetch fails.
  const fresh = (u: string, i: RequestInit = {}) => fetch(u, { ...i, headers: { ...(i.headers as Record<string, string> | undefined), connection: 'close' } });
  if ((init.method === 'POST' && url.endsWith('/approve')) || (init.method === 'PATCH' && url.includes('/api/proposals/'))) {
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : {};
    if (!('revision' in body)) {
      const seen = await (await fresh(url.replace(/\/approve$/, ''))).json() as { revision?: string };
      return fresh(url, { ...init, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, revision: seen.revision ?? 'none' }) });
    }
  }
  return fresh(url, init);
}
