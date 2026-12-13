// Goal evals for the phone side of sync: public/sync.js driven by the real conversation engine and a real server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState } from '../../public/core.js';
import { accountsAvailable, emptyMeta, syncOnce, pendingCount } from '../../public/sync.js';
import { startServer, phone, team, cleanup } from './helpers.js';

const TODAY = '2026-12-10';
const say = (state, ...turns) => turns.reduce((s, t) => handle(s, t, { today: TODAY }).state, state);

// Speak a visit and answer until it is saved: "nahi liya" when asked for a missing reading, otherwise "haan".
function saveVisit(state, sentence) {
  const before = state.visits.length;
  let s = say(state, sentence);
  for (let i = 0; i < 5 && s.visits.length === before; i++) s = say(s, s.mode === 'ask_missing' ? 'nahi liya' : 'haan');
  assert.equal(s.visits.length, before + 1, `visit was not saved: ${sentence}`);
  return s;
}

// A phone: its own register, its own sync bookkeeping, and a switch to cut the signal.
function device(account) {
  const d = { state: initialState(), meta: emptyMeta(), offline: false, calls: 0 };
  d.request = async (path, body) => {
    d.calls++;
    if (d.offline) throw new TypeError('fetch failed');
    return account.post(path, body);
  };
  d.sync = async () => {
    const r = await syncOnce({ getState: () => d.state, setState: s => { d.state = s; }, meta: d.meta, request: d.request, now: () => Date.now() });
    d.meta = r.meta;
    return r;
  };
  return d;
}

test('G02 the client stays local-only when the server has no accounts', () => {
  assert.equal(accountsAvailable(undefined), false);
  assert.equal(accountsAvailable(null), false);
  assert.equal(accountsAvailable({ wispr: false }), false);
  assert.equal(accountsAvailable({ wispr: true, accounts: false }), false);
  assert.equal(accountsAvailable({ accounts: true }), true);
});

test('G12 new patients and visits get ids that cannot clash with another phone', () => {
  // The app asks: new patient? → ward? → pregnant? → read-back.
  const newGeeta = ['Geeta ka BP 120 by 80 tha', 'haan', 'ward 2', 'nahi', 'haan'];
  const a = say(initialState(), ...newGeeta);
  const b = say(initialState(), ...newGeeta);
  const newA = a.patients.find(p => p.name.toLowerCase().startsWith('geeta'));
  const newB = b.patients.find(p => p.name.toLowerCase().startsWith('geeta'));
  assert.ok(newA && newB, 'Geeta was added on both phones');
  assert.notEqual(newA.id, newB.id);
  assert.doesNotMatch(newA.id, /^p\d+$/, 'no counter-style ids such as p7');

  let s = initialState();
  s = saveVisit(s, 'Pooja ka BP 120 by 80 tha');
  s = saveVisit(s, 'Pooja ka Hb 11 tha');
  const visitIds = s.visits.map(v => v.id);
  assert.ok(visitIds.every(id => typeof id === 'string' && id.length >= 8), 'every saved visit has an id');
  assert.equal(new Set(visitIds).size, visitIds.length);
});

test('G11 with no signal, saves stay on the phone; once back, they are sent exactly once and both sides agree', async () => {
  const s = await startServer();
  try {
    const { asha1 } = await team(s.base);
    const a = device(asha1);
    assert.equal((await a.sync()).ok, true, 'first sync while online');

    a.offline = true;
    a.state = saveVisit(a.state, 'Pooja ka BP 150 by 95 tha');
    a.state = saveVisit(a.state, 'Pooja ka Hb 6 tha');
    const failed = await a.sync();
    assert.equal(failed.ok, false);
    assert.equal(a.state.visits.length, 2, 'a failed sync never drops a saved visit');
    assert.equal(pendingCount(a.state, a.meta), 2, 'both visits wait to be sent');
    assert.equal((await a.sync()).ok, false, 'still offline');

    a.offline = false;
    const back = await a.sync();
    assert.equal(back.ok, true);
    assert.equal(pendingCount(a.state, a.meta), 0);
    await a.sync();

    // Phone B, same ASHA, starts empty and pulls everything.
    const phoneB = phone(s.base);
    await phoneB.post('/api/login', { username: 'team-asha1', password: 'asha-pass-123' });
    const b = device(phoneB);
    b.state = { ...initialState(), patients: [], visits: [] };
    assert.equal((await b.sync()).ok, true);
    const strip = st => [...st.visits].sort((x, y) => x.id.localeCompare(y.id));
    assert.deepEqual(strip(b.state), strip(a.state));
    assert.equal(b.state.visits.length, 2, 'each visit arrives exactly once');
    assert.deepEqual(b.state.patients.map(p => p.id).sort(), a.state.patients.map(p => p.id).sort());

    // A referral made on phone B reaches phone A.
    b.state = say(b.state, 'Pooja ko refer kar diya');
    assert.ok(b.state.visits.some(v => v.referred));
    await b.sync();
    await a.sync();
    assert.deepEqual(strip(a.state), strip(b.state));
  } finally { await s.close(); cleanup(s.dir); }
});

test('G11 a visit saved while a sync is in flight is not lost or overwritten', async () => {
  const s = await startServer();
  try {
    const { asha1 } = await team(s.base);
    const a = device(asha1);
    a.state = saveVisit(a.state, 'Pooja ka BP 120 by 80 tha');
    const real = a.request;
    a.request = async (path, body) => {
      a.state = saveVisit(a.state, 'Pooja ka Hb 11 tha'); // she keeps working while the request travels
      return real(path, body);
    };
    assert.equal((await a.sync()).ok, true);
    assert.equal(a.state.visits.length, 2);
    assert.equal(pendingCount(a.state, a.meta), 1, 'the visit saved mid-sync is still waiting');
    a.request = real;
    await a.sync();
    assert.equal(pendingCount(a.state, a.meta), 0);
    const check = await asha1.post('/api/sync', { since: 0, records: [] });
    assert.equal(check.json.records.filter(r => r.kind === 'visit').length, 2);
  } finally { await s.close(); cleanup(s.dir); }
});
