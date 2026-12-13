// Goal evals for the accounts and sync server. Each test name starts with its id in GOAL.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { startServer, phone, team, visit, patient, tempDir, cleanup } from './helpers.js';

const ids = res => res.json.records.map(r => `${r.kind}:${r.id}`).sort();

test('G02 /api/config reports that accounts are available', async () => {
  const s = await startServer();
  try {
    const r = await phone(s.base).get('/api/config');
    assert.equal(r.status, 200);
    assert.equal(r.json.accounts, true);
  } finally { await s.close(); cleanup(s.dir); }
});

test('G03 an ANM signs up and logs in; a wrong password is refused; no password is stored in plain text', async () => {
  const s = await startServer();
  try {
    const p = phone(s.base);
    const signup = await p.post('/api/signup', { username: 'lata', password: 'secret-anm-9', name: 'Lata' });
    assert.equal(signup.status, 201);
    assert.equal(signup.json.user.role, 'anm');
    assert.equal((await p.get('/api/me')).json.user.username, 'lata');

    const other = phone(s.base);
    assert.equal((await other.post('/api/login', { username: 'lata', password: 'wrong-password' })).status, 401);
    assert.equal((await other.post('/api/login', { username: 'nobody', password: 'secret-anm-9' })).status, 401);
    const ok = await other.post('/api/login', { username: 'lata', password: 'secret-anm-9' });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.user.role, 'anm');
    assert.equal(ok.json.user.password, undefined);

    await s.close();
    for (const f of readdirSync(s.dir)) assert.ok(!readFileSync(join(s.dir, f)).includes('secret-anm-9'), `plain password found in ${f}`);
  } finally { await s.close(); cleanup(s.dir); }
});

test('G04 the session cookie is HttpOnly and SameSite=Strict; logout ends it; no session means 401', async () => {
  const s = await startServer();
  try {
    const p = phone(s.base);
    const r = await p.post('/api/signup', { username: 'lata', password: 'secret-anm-9', name: 'Lata' });
    assert.match(r.setCookie, /HttpOnly/i);
    assert.match(r.setCookie, /SameSite=Strict/i);
    assert.match(r.setCookie, /Path=\//);

    const stolen = p.cookie;
    assert.equal((await p.post('/api/logout', {})).status, 200);
    const replay = phone(s.base);
    replay.cookie = stolen;
    assert.equal((await replay.get('/api/me')).status, 401, 'an old cookie must not work after logout');

    const anon = phone(s.base);
    assert.equal((await anon.get('/api/me')).status, 401);
    assert.equal((await anon.post('/api/sync', { since: 0, records: [] })).status, 401);
    assert.equal((await anon.get('/api/supervisor')).status, 401);
    assert.equal((await anon.post('/api/ashas', { username: 'x1', password: 'password-1', name: 'X' })).status, 401);
    anon.cookie = 'av_session=forged-token-value';
    assert.equal((await anon.get('/api/me')).status, 401);
  } finally { await s.close(); cleanup(s.dir); }
});

test('G05 an ANM creates ASHA accounts; ASHAs cannot; duplicates and weak passwords are refused', async () => {
  const s = await startServer();
  try {
    const anm = phone(s.base);
    await anm.post('/api/signup', { username: 'lata', password: 'secret-anm-9', name: 'Lata' });
    const made = await anm.post('/api/ashas', { username: 'sita', password: 'sita-pass-1', name: 'Sita' });
    assert.equal(made.status, 201);
    assert.equal(made.json.user.role, 'asha');

    const asha = phone(s.base);
    const login = await asha.post('/api/login', { username: 'sita', password: 'sita-pass-1' });
    assert.equal(login.status, 200);
    assert.equal(login.json.user.role, 'asha');
    assert.equal((await asha.post('/api/ashas', { username: 'gita', password: 'gita-pass-1', name: 'Gita' })).status, 403);

    assert.equal((await anm.post('/api/ashas', { username: 'sita', password: 'other-pass-1', name: 'Sita 2' })).status, 409);
    assert.equal((await anm.post('/api/ashas', { username: 'SITA', password: 'other-pass-1', name: 'Sita 3' })).status, 409, 'usernames are case-insensitive');
    assert.equal((await phone(s.base).post('/api/signup', { username: 'lata', password: 'secret-anm-9', name: 'L' })).status, 409);
    assert.equal((await anm.post('/api/ashas', { username: 'gita', password: 'short', name: 'Gita' })).status, 400);
    assert.equal((await anm.post('/api/ashas', { username: 'a b<script>', password: 'long-enough-1', name: 'Gita' })).status, 400);
    assert.equal((await anm.post('/api/ashas', { username: 'gita', password: 'long-enough-1', name: '' })).status, 400);
  } finally { await s.close(); cleanup(s.dir); }
});

test('G06 a visit saved on phone A appears unchanged on phone B', async () => {
  const s = await startServer();
  try {
    const { asha1 } = await team(s.base);
    const phoneB = phone(s.base);
    await phoneB.post('/api/login', { username: 'team-asha1', password: 'asha-pass-123' });

    const v = visit('v-a1');
    const push = await asha1.post('/api/sync', { since: 0, records: [patient('p1'), v] });
    assert.equal(push.status, 200);
    assert.ok(Number.isInteger(push.json.cursor) && push.json.cursor > 0);

    const pull = await phoneB.post('/api/sync', { since: 0, records: [] });
    assert.equal(pull.status, 200);
    const got = pull.json.records.find(r => r.kind === 'visit' && r.id === 'v-a1');
    assert.deepEqual(got.data, v.data);
    assert.equal(got.updatedAt, v.updatedAt);

    const again = await phoneB.post('/api/sync', { since: pull.json.cursor, records: [] });
    assert.deepEqual(again.json.records, [], 'nothing new since the cursor');
  } finally { await s.close(); cleanup(s.dir); }
});

test('G07 the same record sent twice is stored once; seed patients from two phones stay one set', async () => {
  const s = await startServer();
  try {
    const { asha1 } = await team(s.base);
    await asha1.post('/api/sync', { since: 0, records: [visit('v-1')] });
    await asha1.post('/api/sync', { since: 0, records: [visit('v-1')] });
    const seeds = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map(id => patient(id));
    await asha1.post('/api/sync', { since: 0, records: seeds });
    const phoneB = phone(s.base);
    await phoneB.post('/api/login', { username: 'team-asha1', password: 'asha-pass-123' });
    await phoneB.post('/api/sync', { since: 0, records: seeds });
    const all = await asha1.post('/api/sync', { since: 0, records: [] });
    assert.deepEqual(ids(all), ['patient:p1', 'patient:p2', 'patient:p3', 'patient:p4', 'patient:p5', 'patient:p6', 'visit:v-1']);
  } finally { await s.close(); cleanup(s.dir); }
});

test('G08 the newer copy wins, a stale copy never overwrites, and referred never goes back to false', async () => {
  const s = await startServer();
  try {
    const { asha1 } = await team(s.base);
    await asha1.post('/api/sync', { since: 0, records: [patient('p9', { ward: 3 }), visit('v-9')] });

    const newer = { ...patient('p9', { ward: 4 }), updatedAt: 2_000 };
    await asha1.post('/api/sync', { since: 0, records: [newer] });
    const stale = { ...patient('p9', { ward: 7 }), updatedAt: 1_500 };
    const r = await asha1.post('/api/sync', { since: 999_999, records: [stale] });
    const back = r.json.records.find(x => x.kind === 'patient' && x.id === 'p9');
    assert.ok(back, 'the server sends back the winning copy of a record it refused');
    assert.equal(back.data.ward, 4);
    assert.equal(back.updatedAt, 2_000);

    const referred = { ...visit('v-9', { referred: true }), updatedAt: 3_000 };
    await asha1.post('/api/sync', { since: 0, records: [referred] });
    const undo = { ...visit('v-9', { referred: false }), updatedAt: 4_000 };
    const u = await asha1.post('/api/sync', { since: 0, records: [undo] });
    assert.equal(u.json.records.find(x => x.id === 'v-9').data.referred, true);
  } finally { await s.close(); cleanup(s.dir); }
});

test('G09 one ASHA never sees another\'s records, and roles are enforced', async () => {
  const s = await startServer();
  try {
    const { anm, asha1, asha2 } = await team(s.base);
    await asha1.post('/api/sync', { since: 0, records: [patient('p1', { name: 'Only Asha One' }), visit('v-1')] });
    await asha2.post('/api/sync', { since: 0, records: [patient('p1', { name: 'Only Asha Two' })] });
    const one = await asha1.post('/api/sync', { since: 0, records: [] });
    const two = await asha2.post('/api/sync', { since: 0, records: [] });
    assert.deepEqual(ids(one), ['patient:p1', 'visit:v-1']);
    assert.deepEqual(ids(two), ['patient:p1']);
    assert.equal(one.json.records[0].data.name, 'Only Asha One');
    assert.equal(two.json.records[0].data.name, 'Only Asha Two');

    assert.equal((await asha1.get('/api/supervisor')).status, 403);
    assert.equal((await anm.post('/api/sync', { since: 0, records: [] })).status, 403);
  } finally { await s.close(); cleanup(s.dir); }
});

test('G10 the supervisor page lists only her own ASHAs and their open danger flags', async () => {
  const s = await startServer();
  try {
    const { anm, asha1, asha2 } = await team(s.base);
    await asha1.post('/api/sync', { since: 0, records: [patient('p1'), visit('v-flag'), visit('v-done', { referred: true }), visit('v-ok', { flags: [], bp_systolic: 120, bp_diastolic: 80 })] });
    await asha2.post('/api/sync', { since: 0, records: [patient('p3', { name: 'Rekha Kumari', kind: 'newborn' }), visit('v-lbw', { patient_id: 'p3', visit_type: 'newborn', flags: ['low_birth_weight'], weight_kg: 2.1 })] });

    const view = await anm.get('/api/supervisor');
    assert.equal(view.status, 200);
    assert.deepEqual(view.json.ashas.map(a => a.username).sort(), ['team-asha1', 'team-asha2']);
    const a1 = view.json.ashas.find(a => a.username === 'team-asha1');
    assert.equal(a1.visits.length, 3);
    assert.deepEqual(a1.openFlags.map(f => f.visit.id), ['v-flag']);
    assert.equal(a1.openFlags[0].patient.name, 'Sunita Devi');
    const a2 = view.json.ashas.find(a => a.username === 'team-asha2');
    assert.deepEqual(a2.openFlags.map(f => f.visit.flags), [['low_birth_weight']]);

    const otherAnm = phone(s.base);
    await otherAnm.post('/api/signup', { username: 'other-anm', password: 'other-anm-pass', name: 'Other' });
    const otherView = await otherAnm.get('/api/supervisor');
    assert.deepEqual(otherView.json.ashas, []);
  } finally { await s.close(); cleanup(s.dir); }
});

test('G13 accounts and records survive a server restart', async () => {
  const dir = tempDir();
  try {
    const first = await startServer({ dir });
    const { asha1 } = await team(first.base);
    await asha1.post('/api/sync', { since: 0, records: [visit('v-keep')] });
    await first.close();

    const second = await startServer({ dir });
    try {
      const p = phone(second.base);
      assert.equal((await p.post('/api/login', { username: 'team-asha1', password: 'asha-pass-123' })).status, 200);
      const r = await p.post('/api/sync', { since: 0, records: [] });
      assert.deepEqual(ids(r), ['visit:v-keep']);
    } finally { await second.close(); }
  } finally { cleanup(dir); }
});

test('G14 malformed, oversized and cross-origin requests are refused', async () => {
  const s = await startServer();
  try {
    const { asha1 } = await team(s.base);
    assert.equal((await asha1.post('/api/sync', '{not json')).status, 400);
    assert.equal((await asha1.post('/api/sync', { since: 0, records: 'nope' })).status, 400);
    assert.equal((await asha1.post('/api/sync', { since: 0, records: [{ kind: 'user', id: 'x', updatedAt: 1, data: {} }] })).status, 400);
    assert.equal((await asha1.post('/api/sync', { since: 0, records: [{ kind: 'visit', id: '../../x', updatedAt: 1, data: {} }] })).status, 400);
    assert.equal((await asha1.post('/api/sync', { since: 0, records: [{ ...visit('v-x'), updatedAt: 'soon' }] })).status, 400);
    assert.equal((await asha1.post('/api/sync', { since: 0, records: [{ ...visit('v-y'), data: { id: 'v-other' } }] })).status, 400, 'data.id must match the record id');
    const many = Array.from({ length: 2001 }, (_, i) => visit(`v-${i}`));
    assert.ok([400, 413].includes((await asha1.post('/api/sync', { since: 0, records: many })).status));
    const huge = visit('v-big', { note: 'x'.repeat(20_000) });
    assert.ok([400, 413].includes((await asha1.post('/api/sync', { since: 0, records: [huge] })).status));
    assert.equal((await asha1.post('/api/sync', { since: 0, records: [] }, { 'Content-Type': 'text/plain' })).status, 403);

    const evil = phone(s.base, { origin: 'https://evil.example' });
    evil.cookie = asha1.cookie;
    assert.equal((await evil.post('/api/sync', { since: 0, records: [visit('v-evil')] })).status, 403);
    assert.equal((await phone(s.base, { origin: 'https://evil.example' }).post('/api/login', { username: 'team-asha1', password: 'asha-pass-123' })).status, 403);
    const r = await asha1.post('/api/sync', { since: 0, records: [] });
    assert.ok(!r.json.records.some(x => x.id === 'v-evil'));
  } finally { await s.close(); cleanup(s.dir); }
});

test('G15 the sixth failed login in a row for one username answers 429', async () => {
  const s = await startServer();
  try {
    await phone(s.base).post('/api/signup', { username: 'lata', password: 'secret-anm-9', name: 'Lata' });
    const p = phone(s.base);
    for (let i = 0; i < 5; i++) assert.equal((await p.post('/api/login', { username: 'lata', password: `wrong-${i}-xx` })).status, 401);
    assert.equal((await p.post('/api/login', { username: 'lata', password: 'wrong-6-xx' })).status, 429);
    assert.equal((await p.post('/api/login', { username: 'lata', password: 'secret-anm-9' })).status, 429, 'locked even with the right password');
    assert.equal((await phone(s.base).post('/api/login', { username: 'someone-else', password: 'whatever-1' })).status, 401, 'other usernames are not locked');
  } finally { await s.close(); cleanup(s.dir); }
});

test('G16 an expired session is refused', async () => {
  let clock = Date.parse('2026-12-10T00:00:00Z');
  const s = await startServer({ now: () => clock });
  try {
    const p = phone(s.base);
    await p.post('/api/signup', { username: 'lata', password: 'secret-anm-9', name: 'Lata' });
    assert.equal((await p.get('/api/me')).status, 200);
    clock += 29 * 24 * 3600_000;
    assert.equal((await p.get('/api/me')).status, 200);
    clock += 2 * 24 * 3600_000;
    assert.equal((await p.get('/api/me')).status, 401);
  } finally { await s.close(); cleanup(s.dir); }
});
