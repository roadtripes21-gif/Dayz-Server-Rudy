// The only file that talks to Anthropic, through their own library. So far it asks one thing: whether a key works, with their list of models. That is free, and no AI is used.
import { ApiError } from '../api/errors';
import type { Provider } from './runs';

/** Loaded only when it is needed: Studio starts and works without it. It is missing when Studio was updated and `npm install` was not run. */
async function library() {
  try { return (await import('@anthropic-ai/sdk')).default; }
  catch { throw new ApiError(503, 'ai-library', 'A part that Studio needs for the AI is not installed yet, so nothing was sent and nothing was changed. Close Studio, run "npm install" in its folder, and start it again.'); }
}

export const anthropic: Provider = {
  async check(key) {
    const Anthropic = await library();
    // given here, so that the library does not take them from the PC's settings: another address for the key to go to, or a log that shows it
    const client = new Anthropic({ apiKey: key, baseURL: 'https://api.anthropic.com', logLevel: 'off', openTelemetry: false, timeout: 15_000, maxRetries: 1 });
    try { await client.models.list({ limit: 1 }); return 'works'; }
    catch (e) { return e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError ? 'refused' : 'no-answer'; } // what went wrong is not passed on: it could hold the key
  },
};
