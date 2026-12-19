// T15 / F-196: the one shared waiting rule for the screen tests. Import it (side effect) at the top of a UI test file.
// waitFor and findBy... give up after 5 seconds instead of the 1 second default, so a slow machine or a loaded CI run does not turn a late answer into a failure.
import { configure } from '@testing-library/dom';

export const WAIT_MS = 5000;
configure({ asyncUtilTimeout: WAIT_MS });
