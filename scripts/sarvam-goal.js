// Goal harness for SARVAM-GOAL.md. One pass: run every test, score each eval, run the browser and
// whole-project gates, and exit 0 only when every eval passes.
//   node scripts/sarvam-goal.js           one pass
//   node scripts/sarvam-goal.js --loop    re-run whenever a file changes; exit once every eval passes
//   --max-runs N                          give up after N runs in loop mode (default 200)
//   --quick                               skip S11 and S12 (the slow browser and whole-project gates)
import { run } from 'node:test';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, mkdirSync, watch } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const LOOP = args.includes('--loop');
const QUICK = args.includes('--quick');
const MAX_RUNS = Number(args[args.indexOf('--max-runs') + 1]) || 200;

// Gates that are whole commands, not tests: a test that started them would run itself again.
const node = file => () => spawnSync(process.execPath, [file], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, SARVAM_API_KEY: '' } });
const GATES = {
  S11: [node('scripts/sarvam-smoke.mjs')],
  S12: [node('scripts/goal.mjs'), node('scripts/goal.js')],
};

function evals() {
  const rows = readFileSync(join(ROOT, 'SARVAM-GOAL.md'), 'utf8').split('\n').map(l => l.match(/^\| (S\d\d) \| (.+?) \|$/)).filter(Boolean);
  if (!rows.length) throw new Error('No evals found in SARVAM-GOAL.md');
  return rows.map(([, id, title]) => ({ id, title }));
}

function testFiles(dir = join(ROOT, 'test')) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = join(dir, e.name);
    return e.isDirectory() ? testFiles(p) : e.name.endsWith('.test.js') ? [p] : [];
  });
}

async function runTests() {
  const results = [];
  let crashed = null;
  const stream = run({ files: testFiles(), concurrency: 1 });
  stream.on('test:pass', e => { if (e.nesting === 0) results.push({ name: e.name, file: e.file, ok: true }); });
  stream.on('test:fail', e => {
    if (e.nesting !== 0) return;
    const cause = e.details?.error?.cause ?? e.details?.error;
    results.push({ name: e.name, file: e.file, ok: false, error: String(cause?.message ?? cause ?? 'failed').split('\n')[0] });
  });
  const stderr = {};
  stream.on('test:stderr', e => { (stderr[e.file] ??= []).push(e.message); });
  stream.on('test:stdout', () => {});
  try { for await (const _ of stream) { /* drain */ } } catch (e) { crashed = e; }
  const isFile = r => r.name === r.file;
  const loadErrors = results.filter(r => isFile(r) && !r.ok).map(r => ({
    file: r.file.slice(ROOT.length + 1),
    error: (stderr[r.file] ?? []).join('').split('\n').find(l => /Error|Cannot|not found|SyntaxError/i.test(l))?.trim() ?? r.error,
  }));
  return { tests: results.filter(r => !isFile(r)), loadErrors, crashed };
}

// The lines that say what went wrong, so a failing gate explains itself.
const why = out => out.split('\n').filter(l => /FAIL|✖|✗|Error|not reached/i.test(l)).slice(0, 4).map(l => l.trim().slice(0, 160));

async function onePass() {
  const { tests, loadErrors, crashed } = await runTests();
  const score = evals().map(({ id, title }) => {
    if (GATES[id]) {
      if (QUICK) return { id, title, skipped: true, ok: true, passed: 0, tests: 0, failures: [] };
      const runs = GATES[id].map(g => g());
      const failed = runs.filter(r => r.status !== 0);
      return { id, title, tests: runs.length, passed: runs.length - failed.length, ok: !failed.length,
        failures: failed.map(r => ({ name: 'gate', error: why(`${r.stdout}\n${r.stderr}`).join(' | ') || `exit ${r.status}` })) };
    }
    const mine = id === 'S01' ? tests.filter(r => !/^S\d\d\b/.test(r.name)) : tests.filter(r => r.name.startsWith(`${id} `));
    const failures = mine.filter(r => !r.ok);
    return { id, title, tests: mine.length, passed: mine.length - failures.length, ok: mine.length > 0 && !failures.length, failures };
  });
  const done = !crashed && !loadErrors.length && score.every(s => s.ok) && !QUICK;
  return { at: new Date().toISOString(), done, quick: QUICK, crashed: crashed ? String(crashed) : null, loadErrors, score, totalTests: tests.length };
}

function report(r, runNo) {
  const width = Math.max(...r.score.map(s => s.title.length));
  console.log(`\nGoal: Sarvam speech with a switch  ·  run ${runNo}  ·  ${r.at}`);
  for (const s of r.score) {
    const mark = s.skipped ? 'SKIP' : s.ok ? 'PASS' : 'FAIL';
    console.log(`  ${mark}  ${s.id}  ${s.title.padEnd(width).slice(0, 88)}  ${s.skipped ? '' : `${s.passed}/${s.tests}`}`);
    for (const f of s.failures.slice(0, 3)) console.log(`          ✗ ${f.name}: ${f.error}`);
    if (!s.tests && !s.skipped) console.log('          ✗ no test found for this eval yet');
  }
  for (const l of r.loadErrors) console.log(`  LOAD  ${l.file}: ${l.error}`);
  const passed = r.score.filter(s => s.ok && !s.skipped).length;
  console.log(`\n  ${passed}/${r.score.length} evals pass · ${r.totalTests} tests run${r.crashed ? ` · runner crashed: ${r.crashed}` : ''}`);
  console.log(r.done ? '  GOAL REACHED' : r.quick ? '  Quick pass only: run without --quick for the full goal' : '  Goal not reached yet');
  mkdirSync(join(ROOT, '.goal'), { recursive: true });
  writeFileSync(join(ROOT, '.goal', 'sarvam-status.json'), JSON.stringify(r, null, 2));
}

if (!LOOP) {
  const r = await onePass();
  report(r, 1);
  process.exitCode = r.done ? 0 : 1;
} else {
  let runNo = 0, timer = null, running = false, again = false;
  const watchers = [];
  const pass = async () => {
    if (running) { again = true; return; }
    running = true;
    runNo++;
    const r = await onePass();
    report(r, runNo);
    running = false;
    if (r.done) { watchers.forEach(w => w.close()); console.log(`\nLoop finished after ${runNo} run(s).`); process.exit(0); }
    if (runNo >= MAX_RUNS) { console.log(`\nStopped after ${MAX_RUNS} runs without reaching the goal.`); process.exit(1); }
    console.log('  Waiting for a file to change…');
    if (again) { again = false; schedule(); }
  };
  const schedule = () => { clearTimeout(timer); timer = setTimeout(pass, 600); };
  for (const dir of ['public', 'lib', 'test', 'scripts']) {
    try { watchers.push(watch(join(ROOT, dir), { recursive: true }, schedule)); } catch { /* folder not there yet */ }
  }
  for (const file of ['server.js', 'SARVAM-GOAL.md']) watchers.push(watch(join(ROOT, file), schedule));
  pass();
}
