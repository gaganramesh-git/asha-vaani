// Chrome returns Devanagari, so every demo line must work in that script too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState } from '../public/core.js';

const run = (...turns) => turns.reduce((r, t) => handle(r.state, t, { today: '2026-11-30' }), { state: initialState() });
const bp = r => [r.state.draft?.bp_systolic ?? null, r.state.draft?.bp_diastolic ?? null];

test('full demo flow in Devanagari: pick, correct, save', () => {
  const start = ['सुनीता देवी बीपी एक सौ चालीस बाय नब्बे', 'वार्ड तीन'];
  assert.deepEqual(bp(run(...start)), [140, 90]);
  for (const fix of ['नहीं ऊपर वाला एक सौ पचास', 'नहीं बीपी 150 था', 'ऊपर वाला 150', 'नहीं ऊपर आ 150']) {
    assert.deepEqual(bp(run(...start, fix)), [150, 90], fix);
    assert.equal(run(...start, fix, 'हाँ').state.visits.length, 1, fix);
  }
  assert.deepEqual(bp(run(...start, 'नीचे वाला अस्सी')), [140, 80]);
});

test('yes, no and skip in Devanagari', () => {
  for (const yes of ['हाँ', 'हां', 'हा', 'जी हाँ', 'सही है', 'ठीक है', 'हाँ जी']) assert.equal(run('पूजा का बीपी 120 बाय 80', yes).state.visits.length, 1, yes);
  for (const no of ['नहीं', 'गलत है', 'रुको']) assert.equal(run('पूजा का बीपी 120 बाय 80', no).state.visits.length, 0, no);
  assert.equal(run('पूजा का बीपी चेक किया एचबी 11', 'पता नहीं').state.mode, 'readback');
});

test('danger cases in Devanagari', () => {
  assert.equal(run('पूजा का एचबी 6.5 आया').state.draft.hb, 6.5);
  assert.equal(run('पूजा का एच बी छह पॉइंट पांच है').state.draft.hb, 6.5);
  for (const t of ['रेखा का बेबी वजन 2.2 किलो', 'रेखा का बच्चा वज़न दो पॉइंट दो किलो']) assert.deepEqual(run(t).show.flags, ['low_birth_weight'], t);
});

test('questions, visits and off-topic in Devanagari', () => {
  assert.match(run('कल किसके पास जाना है').say.text, /Meena/);
  assert.match(run('पूजा का बीपी 120 बाय 80', 'हाँ', 'इस महीने कितना काम हुआ').say.text, /kul 1/);
  assert.equal(run('मीना को टीबी की गोली दी').state.draft.visit_type, 'TB');
  assert.equal(run('कमला देवी के बच्चे को टीका लगाया').state.draft.visit_type, 'immunisation');
  assert.deepEqual(run('पूजा को आयरन दिया').state.draft.medicines, ['iron']);
  assert.deepEqual(run('पूजा का एचबी 11 आयरन नहीं दिया').state.draft.medicines, []);
  assert.equal(run('चाय बना दो').state.mode, 'idle');
  assert.match(run('पूजा का बीपी 150 बाय 95', 'हाँ', 'रेफर कर दिया').say.text, /referral likh diya/);
});

test('real transcript 2: run-together digits are asked about; the ward answer is understood', () => {
  const r = run('सुनीता देवी सात महीने प्रेग्नेंट पे 140 9014090 वाणी तीन नहीं ऊपर आ 150 हा');
  assert.deepEqual(bp(r), [null, null]);
  assert.equal(r.state.mode, 'pick');
  const picked = handle(r.state, 'वाणी तीन', { today: '2026-11-30' });
  assert.equal(picked.state.draft.patient_id, 'p1');
  assert.equal(picked.state.mode, 'fix');
});

test('Chrome hears "BP" as "pe": two spoken numbers after it are read back as BP', () => {
  assert.deepEqual(bp(run('पूजा पे 140 90')), [140, 90]);
  assert.deepEqual(bp(run('Pooja ka BP 140 90')), [140, 90]);
  assert.equal(run('पूजा पे 140 90').state.visits.length, 0);
});

test('a stray BP-sized number is asked about even when ward or Hb is also spoken', () => {
  for (const t of ['सुनीता वार्ड 3 पे वन नाइंटी था', 'पूजा का एचबी 11 पे 190 था']) {
    const r = run(t);
    assert.equal(r.state.draft?.bp_mentioned, true, t);
    assert.equal(r.state.draft.bp_systolic, null, t);
  }
});

test('the ward answer survives the spellings Chrome may produce', () => {
  const pick = t => run('सुनीता देवी बीपी 140 बाय 90', t).state.draft?.patient_id;
  for (const t of ['वार्ड तीन वाली', 'वार्ड टीन वाली', 'वार्ड तिन वाली', 'वर्ड तीन वाली', 'वॉर्ड तीन वाली', 'वार्ड नंबर तीन वाली', 'वाटर तीन वाली', 'वार्डतीन वाली', 'हार्ड 3 वाली', 'वाणी तीन']) assert.equal(pick(t), 'p1', t);
  for (const t of ['वार्ड पांच वाली', 'वार्ड 5 वाली', 'वॉर्ड पाँच', 'वार्ड फाइव वाली']) assert.equal(pick(t), 'p2', t);
  for (const t of ['वार्ड तीन नहीं', 'तीन या पांच', 'वार्ड चार', 'पता नहीं', 'एचबी 5', 'बीपी 3']) assert.equal(pick(t), null, t);
});
