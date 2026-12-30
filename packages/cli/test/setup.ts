import { setImmediate } from 'node:timers/promises';
import { beforeEach } from 'vitest';

// A test that never waits for anything keeps its worker from answering the runner. Many of them one after
// another can do so for more than a minute on a slow machine, and the runner then fails the whole run.
beforeEach(() => setImmediate());
