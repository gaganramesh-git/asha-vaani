// Shared by the accounts and sync evals: a real server on a free port, and a "phone" with its own cookie jar.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../../lib/app.js';

export const tempDir = () => mkdtempSync(join(tmpdir(), 'asha-vaani-'));
export const cleanup = dir => rmSync(dir, { recursive: true, force: true });

export async function startServer({ dir = tempDir(), now } = {}) {
  const app = createApp({ dbPath: join(dir, 'asha-vaani.db'), now });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  return { app, base, dir, close: () => app.close() };
}

// A browser stand-in: keeps the session cookie and sends the app's own Origin, as Chrome does.
export function phone(base, { origin = base } = {}) {
  let cookie = '';
  async function call(method, path, body, headers = {}) {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), Origin: origin, ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, setCookie: set, text };
  }
  return {
    call,
    get: path => call('GET', path),
    post: (path, body, headers) => call('POST', path, body, headers),
    get cookie() { return cookie; },
    set cookie(v) { cookie = v; },
  };
}

// An ANM with two ASHAs, each logged in on her own phone.
export async function team(base, prefix = 'team') {
  const anm = phone(base);
  const s = await anm.post('/api/signup', { username: `${prefix}-anm`, password: 'anm-pass-123', name: 'ANM Lata' });
  if (s.status !== 201) throw new Error(`signup failed: ${s.status} ${s.text}`);
  for (const n of [1, 2]) {
    const r = await anm.post('/api/ashas', { username: `${prefix}-asha${n}`, password: `asha-pass-${n}23`, name: `ASHA ${n}` });
    if (r.status !== 201) throw new Error(`create asha failed: ${r.status} ${r.text}`);
  }
  const asha1 = phone(base);
  const asha2 = phone(base);
  await asha1.post('/api/login', { username: `${prefix}-asha1`, password: 'asha-pass-123' });
  await asha2.post('/api/login', { username: `${prefix}-asha2`, password: 'asha-pass-223' });
  return { anm, asha1, asha2 };
}

export const visit = (id, extra = {}) => ({
  kind: 'visit', id, updatedAt: 1_000,
  data: { id, patient_id: 'p1', visit_type: 'ANC', bp_systolic: 150, bp_diastolic: 95, hb: null, weight_kg: null, months_pregnant: 7,
    medicines: ['iron'], follow_up_date: null, flags: ['bp_pregnancy'], referred: false, date: '2026-12-10', ...extra },
});
export const patient = (id, extra = {}) => ({ kind: 'patient', id, updatedAt: 1_000, data: { id, name: 'Sunita Devi', ward: 3, kind: 'pregnant', ...extra } });
