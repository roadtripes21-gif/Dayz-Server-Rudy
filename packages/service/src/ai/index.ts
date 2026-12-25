// Goal 6 of milestone 2: suggestions by the AI. Nothing yet, so nothing is spent.
import type { Feature } from '../api/features';

export const ai: Feature = {
  name: 'ai',
  routes: ({ route }) => route('GET', '/api/ai-spend', async () => ({ body: { spent: 0, cap: 20, currency: 'GBP' } })),
};
