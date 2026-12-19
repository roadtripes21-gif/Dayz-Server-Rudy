// @vitest-environment jsdom
// T15 / F-196: one shared waiting rule for the screen tests. A late answer under load (a busy machine, CI) must not fail a test that only waits for something to appear.
import { describe, it, expect } from 'vitest';
import { getConfig } from '@testing-library/dom';
import { WAIT_MS } from './wait';

describe('shared wait helper', () => {
  it('waitFor and findBy wait up to WAIT_MS (5 s), not the 1 s default', () => {
    expect(WAIT_MS).toBe(5000);
    expect(getConfig().asyncUtilTimeout).toBe(WAIT_MS);
  });
});
