// Gate G2: the frozen spec and danger rules must not change. Update a hash only with the team lead's sign-off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const FROZEN = {
  'public/evals.js': '5b57ca48521230bb3378bd7fb08c1121493860b1d2c52bb411071f251f2c9e5d',
  'public/rules.js': '3fcecc72edbf10bcb9af2357ccdb12e50d2d017ec522fa851decc9c1cd7ffd5d',
};
for (const [file, sha] of Object.entries(FROZEN)) {
  test(`frozen: ${file}`, () => assert.equal(createHash('sha256').update(readFileSync(new URL(`../${file}`, import.meta.url))).digest('hex'), sha));
}
