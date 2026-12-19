// Real-browser check of the screens (Chromium via Playwright, 2560 x 1440). Run on demand: npx vitest run --config vitest.browser.config.ts
import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { globalSetup: ['packages/service/test/global-setup.ts'], include: ['packages/ui/browser/**/*.test.ts'], testTimeout: 120000, hookTimeout: 120000 } });
