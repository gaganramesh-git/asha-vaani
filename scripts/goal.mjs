// The finale goal harness. Runs every gate in docs/finale-goal.md and prints GOAL REACHED only when all pass.
// Usage: npm run goal            (gates G1-G7)
//        npm run goal -- --docker (also G8: a fresh Docker start)
import { spawnSync } from 'node:child_process';

const node = (args, extra = {}) => spawnSync(process.execPath, args, { encoding: 'utf8', ...extra });
const lastLines = (out, n = 12) => out.trim().split('\n').filter(l => /✖|FAIL|Error|only|expected|->/.test(l)).slice(0, n).join('\n');
const gates = [
  ['G1', 'every unit test passes', () => node(['--test'])],
  ['G2', 'frozen spec unchanged and its 16 evals pass', () => node(['--test', 'test/frozen.test.js', 'test/evals.test.js'])],
  ['G3', 'English phrase probe (239+ of 244, all safety phrases)', () => node(['--test', 'test/probe-en.test.js'])],
  ['G4', 'bug fixes B1-B3 (unit)', () => node(['--test', '--test-name-pattern=^B', 'test/finale.test.js'])],
  ['G5', 'features 1-4 (unit)', () => node(['--test', '--test-name-pattern=^(1|2|3|4|sample)', 'test/finale.test.js'])],
  ['G6', 'Kannada phrase eval', () => node(['--test', 'test/kannada.test.js'])],
  ['G7', 'browser smoke: Hindi, English, Kannada, bugs and features in headless Chrome', () => node(['scripts/smoke.mjs'])],
];
// G8 needs port 3000, so a copy of the app already running here is paused for the check and started again after it.
const compose = (...args) => spawnSync('docker', ['compose', ...args], { encoding: 'utf8' });
if (process.argv.includes('--docker')) gates.push(['G8', 'fresh Docker start with no keys', () => {
  const wasRunning = compose('ps', '-q').stdout.trim() !== '';
  if (wasRunning) compose('stop');
  try { return node(['scripts/fresh-check.js']); } finally { if (wasRunning) compose('start'); }
}]);

let passed = 0;
for (const [id, name, run] of gates) {
  const r = run();
  const ok = r.status === 0;
  passed += ok;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}  ${name}`);
  if (!ok) console.log(lastLines(`${r.stdout}\n${r.stderr}`).replace(/^/gm, '        '));
}
console.log(`\n${passed}/${gates.length} gates passed. G9 (a native Kannada speaker checks the Kannada) is done by a person.`);
console.log(passed === gates.length ? 'GOAL REACHED' : 'GOAL NOT REACHED: fix the first failing gate, then run again. See docs/finale-goal.md');
process.exit(passed === gates.length ? 0 : 1);
