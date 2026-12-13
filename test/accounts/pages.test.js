// Goal eval G17: the pages that put accounts in front of people are served and wired. (The click-through is checked in a browser.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer, phone, cleanup } from './helpers.js';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');

// Every relative import in a module, followed through the whole graph.
function moduleGraph(entry, seen = new Set()) {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  assert.ok(existsSync(join(PUBLIC, entry)), `missing module: ${entry}`);
  const src = readFileSync(join(PUBLIC, entry), 'utf8');
  for (const [, dep] of src.matchAll(/(?:import|from)\s*\(?\s*['"]\.\/([\w.-]+\.js)['"]/g)) moduleGraph(dep, seen);
  return seen;
}

test('G17 the register page offers login and shows sync status', async () => {
  const s = await startServer();
  try {
    const page = await phone(s.base).get('/');
    assert.equal(page.status, 200);
    for (const id of ['account', 'login-dialog', 'login-form', 'login-username', 'login-password', 'sync-status', 'logout']) {
      assert.match(page.text, new RegExp(`id="${id}"`), `index.html needs #${id}`);
    }
    assert.match(page.text, /href="supervisor\.html"/, 'the login dialog links to the supervisor page');
    const graph = moduleGraph('app.js');
    assert.ok(graph.has('account.js') && graph.has('sync.js'), 'app.js loads account.js and sync.js');
  } finally { await s.close(); cleanup(s.dir); }
});

test('G17 the supervisor page is served and wired', async () => {
  const s = await startServer();
  try {
    const page = await phone(s.base).get('/supervisor.html');
    assert.equal(page.status, 200);
    for (const id of ['anm-login', 'anm-signup', 'add-asha', 'ashas', 'flags']) assert.match(page.text, new RegExp(`id="${id}"`), `supervisor.html needs #${id}`);
    assert.match(page.text, /src="supervisor\.js"/);
    moduleGraph('supervisor.js');
  } finally { await s.close(); cleanup(s.dir); }
});
