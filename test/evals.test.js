import test from 'node:test';
import assert from 'node:assert/strict';
import { EVALS, runEval } from '../public/evals.js';

for (const ev of EVALS) {
  test(`${ev.id}${ev.safety ? ' [safety]' : ''}: ${ev.title}`, () => {
    assert.deepEqual(runEval(ev).problems, []);
  });
}
