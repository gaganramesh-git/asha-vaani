// Goal harness for GOAL.md. One pass: run every test, score each eval, exit 0 only when all pass.
//   node scripts/goal.js           one pass
//   node scripts/goal.js --loop    re-run whenever a file changes; exit once every eval passes
//   --max-runs N                   give up after N runs in loop mode (default 200)
import { run } from 'node:test';
import { readFileSync, readdirSync, writeFileSync, mkdirSync, watch } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const LOOP = args.includes('--loop');
const MAX_RUNS = Number(args[args.indexOf('--max-runs') + 1]) || 200;

// Eval ids and titles come from the table in GOAL.md, so the goal is written down in one place.
function evals() {
  const rows = readFileSync(join(ROOT, 'GOAL.md'), 'utf8').split('\n').map(l => l.match(/^\| (G\d\d) \| (.+?) \|$/)).filter(Boolean);
  if (!rows.length) throw new Error('No evals found in GOAL.md');
  return rows.map(([, id, title]) => ({ id, title }));
}

function testFiles(dir = join(ROOT, 'test')) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = join(dir, e.name);
    return e.isDirectory() ? testFiles(p) : e.name.endsWith('.test.js') ? [p] : [];
  });
}

async function onePass() {
  const results = [];
  let crashed = null;
  const stream = run({ files: testFiles(), concurrency: 1 });
  stream.on('test:pass', e => { if (e.nesting === 0) results.push({ name: e.name, file: e.file, ok: true }); });
  stream.on('test:fail', e => {
    if (e.nesting !== 0) return;
    const err = e.details?.error;
    const cause = err?.cause ?? err;
    results.push({ name: e.name, file: e.file, ok: false, error: String(cause?.message ?? cause ?? 'failed').split('\n')[0] });
  });
  const stderr = {};
  stream.on('test:stderr', e => { (stderr[e.file] ??= []).push(e.message); });
  stream.on('test:stdout', () => {});
  try { for await (const _ of stream) { /* drain */ } } catch (e) { crashed = e; }

  // A file that cannot even load reports one failure named after the file. Show why, and keep it out of G01.
  const isFile = r => r.name === r.file;
  const loadErrors = results.filter(r => isFile(r) && !r.ok).map(r => ({
    file: r.file.slice(ROOT.length + 1),
    error: (stderr[r.file] ?? []).join('').split('\n').find(l => /Error|Cannot|not found|SyntaxError/i.test(l))?.trim() ?? r.error,
  }));
  const tests = results.filter(r => !isFile(r));
  const legacy = r => !/^G\d\d\b/.test(r.name) && !r.file?.includes(`${join('test', 'accounts')}`);

  const goal = evals();
  const score = goal.map(({ id, title }) => {
    // G01 is the suite that existed before this feature.
    const mine = id === 'G01' ? tests.filter(legacy) : tests.filter(r => r.name.startsWith(`${id} `));
    const failed = mine.filter(r => !r.ok);
    return { id, title, tests: mine.length, passed: mine.length - failed.length, ok: mine.length > 0 && failed.length === 0, failures: failed };
  });
  const done = !crashed && !loadErrors.length && score.every(s => s.ok);
  return { at: new Date().toISOString(), done, crashed: crashed ? String(crashed) : null, loadErrors, score, totalTests: tests.length };
}

function report(r, runNo) {
  const width = Math.max(...r.score.map(s => s.title.length));
  console.log(`\nGoal: accounts and sync  ·  run ${runNo}  ·  ${r.at}`);
  for (const s of r.score) {
    const mark = s.ok ? 'PASS' : 'FAIL';
    console.log(`  ${mark}  ${s.id}  ${s.title.padEnd(width).slice(0, 90)}  ${s.passed}/${s.tests}`);
    for (const f of s.failures.slice(0, 3)) console.log(`          ✗ ${f.name}: ${f.error}`);
    if (!s.tests) console.log('          ✗ no test found for this eval yet');
  }
  for (const l of r.loadErrors) console.log(`  LOAD  ${l.file}: ${l.error}`);
  const passed = r.score.filter(s => s.ok).length;
  console.log(`\n  ${passed}/${r.score.length} evals pass · ${r.totalTests} tests run${r.crashed ? ` · runner crashed: ${r.crashed}` : ''}`);
  console.log(r.done ? '  GOAL REACHED' : '  Goal not reached yet');
  mkdirSync(join(ROOT, '.goal'), { recursive: true });
  writeFileSync(join(ROOT, '.goal', 'status.json'), JSON.stringify(r, null, 2));
}

if (!LOOP) {
  const r = await onePass();
  report(r, 1);
  process.exitCode = r.done ? 0 : 1;
} else {
  let runNo = 0;
  let timer = null;
  let running = false;
  let again = false;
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
  const schedule = () => { clearTimeout(timer); timer = setTimeout(pass, 400); };
  for (const dir of ['public', 'lib', 'test', 'scripts']) {
    try { watchers.push(watch(join(ROOT, dir), { recursive: true }, schedule)); } catch { /* folder not there yet */ }
  }
  for (const file of ['server.js', 'GOAL.md']) watchers.push(watch(join(ROOT, file), schedule));
  pass();
}
