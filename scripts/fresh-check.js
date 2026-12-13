// Does what a judge does: take a clean copy, `docker compose up`, open the port. Works on macOS and Windows.
// Usage: npm run fresh-check                 (copies this folder, without ignored files)
//        npm run fresh-check -- <git-url>    (clones the published repo)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, cpSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';

const work = mkdtempSync(join(tmpdir(), 'asha-fresh-'));
const repo = join(work, 'repo');
const source = process.argv[2];
const SKIP = ['.env', 'node_modules', '.git', '.DS_Store', '.impeccable'];
if (source) execFileSync('git', ['clone', '--depth', '1', source, repo], { stdio: 'inherit' });
else cpSync(process.cwd(), repo, { recursive: true, filter: path => !SKIP.includes(basename(path)) });

const compose = (...args) => execFileSync('docker', ['compose', '-p', 'asha-fresh', ...args], { cwd: repo, stdio: 'inherit', env: { ...process.env, WISPR_API_KEY: '' } });
let ok = false;
try {
  compose('up', '--build', '-d');
  for (let attempt = 0; attempt < 30 && !ok; attempt++) {
    await new Promise(r => setTimeout(r, 1000));
    try {
      const page = await (await fetch('http://localhost:3000/')).text();
      const config = await (await fetch('http://localhost:3000/api/config')).json();
      ok = /<h1[^>]*>(ASHA Vaani|आशा वाणी)<\/h1>/.test(page) && config.wispr === false;
    } catch { /* not listening yet */ }
  }
} finally {
  try { compose('down', '--rmi', 'local'); } catch { /* nothing to stop */ }
  rmSync(work, { recursive: true, force: true });
}
console.log(ok ? 'FRESH CHECK PASSED: the app starts with no keys and shows its main screen.' : 'FRESH CHECK FAILED');
process.exit(ok ? 0 : 1);
