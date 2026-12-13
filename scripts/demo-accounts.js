// Creates demo accounts for trying accounts and sync: one ANM and two ASHAs. They are made up, like the sample patients.
// Run with the server stopped or running: `npm run demo-accounts`. Accounts that already exist are left alone.
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from '../lib/store.js';
import { hashPassword } from '../lib/auth.js';

export const DEMO = {
  anm: { username: 'demo-anm', password: 'demo-anm-pass', name: 'Lata (demo ANM)' },
  ashas: [
    { username: 'demo-asha1', password: 'demo-asha-pass', name: 'Sita (demo ASHA)' },
    { username: 'demo-asha2', password: 'demo-asha-pass', name: 'Gita (demo ASHA)' },
  ],
};

const dir = resolve(process.env.DATA_DIR || join(fileURLToPath(new URL('..', import.meta.url)), 'data'));
mkdirSync(dir, { recursive: true });
const store = openStore(join(dir, 'asha-vaani.db'));
const now = Date.now();
try {
  let anm = store.findUser(DEMO.anm.username);
  if (!anm) anm = store.addUser({ ...DEMO.anm, role: 'anm', pass: await hashPassword(DEMO.anm.password) }, now);
  for (const a of DEMO.ashas) {
    if (!store.findUser(a.username)) store.addUser({ ...a, role: 'asha', pass: await hashPassword(a.password), supervisorId: anm.id }, now);
  }
  console.log(`Demo accounts ready in ${dir}`);
  console.log(`  ANM page (supervisor.html): ${DEMO.anm.username}`);
  console.log(`  ASHA register:              ${DEMO.ashas.map(a => a.username).join(', ')}`);
  console.log('  Passwords are in scripts/demo-accounts.js. They are for local demos only.');
} finally { store.close(); }
