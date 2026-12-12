import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState, restore } from '../public/core.js';
import { screenText, spokenEnglish } from '../public/messages.js';

const run = (lang, ...turns) => turns.reduce((r, t) => handle(r.state, t, { today: '2026-11-30', lang }), { state: initialState() });
const who = r => r.state.draft?.patient_id ?? r.state.candidates.map(p => p.id).join('+');

test('answering "kiska visit tha?" with only a name opens that visit', () => {
  for (const t of ['पूजा', 'पूजा की', 'पूजा यादव', 'पूजा की विज़िट', 'Pooja ka visit tha']) {
    const r = run('hi', t);
    assert.equal(r.state.mode, 'need_info', t);
    assert.match(screenText(r.say.text, r.state, {}), /पूजा/, t);
    const next = run('hi', t, 'बीपी 150 बाय 95 था');
    assert.deepEqual([who(next), next.state.draft.bp_systolic, next.state.mode], ['p5', 150, 'readback'], t);
    assert.equal(run('hi', t, 'बीपी 150 बाय 95 था', 'हाँ').state.visits.length, 1, t);
  }
  assert.equal(run('hi', 'सुनीता', 'बीपी 150 बाय 95 था').state.mode, 'pick');
  assert.equal(run('hi', 'सुनीता वार्ड तीन', 'बीपी 150 बाय 95 था').state.draft.patient_id, 'p1');
  assert.equal(who(run('hi', 'पूजा', 'मीना का बीपी 120 बाय 80')), 'p4');
  assert.equal(run('hi', 'पूजा', 'कुछ नहीं').state.mode, 'need_info');
  assert.equal(run('hi', 'पूजा', 'कैंसल').state.mode, 'idle');
  assert.equal(run('hi', 'पूछा', 'बीपी 150 बाय 95 था').state.mode, 'confirm_name', 'a misheard name is confirmed');
  const en = run('en', 'Pooja');
  for (const text of [screenText(en.say.text, en.state, { lang: 'en' }), spokenEnglish(en.say.text, en.state, { show: en.show })]) assert.match(text, /^Pooja Yadav\. What was done/);
  assert.equal(restore(structuredClone(en.state)).mode, 'need_info');
  for (const t of ['नमस्ते', 'चाय बनाओ', 'aaj mausam achha hai']) assert.equal(run('hi', t).state.mode, 'idle', t);
});

test('joined and misheard spellings of a name find the patient', () => {
  for (const [id, n] of [['p5', 'पूजाकी'], ['p5', 'पूजाके'], ['p5', 'पूजाका'], ['p5', 'पूछा'], ['p5', 'पूचा'], ['p5', 'भुजा'], ['p5', 'पू जा'], ['p6', 'कमलादेवी'], ['p6', 'कमलाका'], ['p1+p2', 'सुनीतादेवी']]) {
    assert.equal(who(run('hi', `${n} का बीपी 150 बाय 95 था`)), id, n);
  }
  for (const n of ['सविता', 'अनीता', 'गीता']) assert.equal(run('hi', `${n} का बीपी 150 बाय 95 था`).state.mode, 'new_patient', n);
});

test('everyday words that sound like a name do not block the open visit', () => {
  assert.equal(run('hi', 'सुनीता वार्ड तीन का बीपी 140 बाय 90', 'पूरा बीपी 150 बाय 90').state.draft.bp_systolic, 150);
  assert.equal(run('hi', 'पूजा का बीपी चेक किया एचबी 11', 'नहीं देखा').state.mode, 'readback');
  assert.equal(run('hi', 'पूजा का बीपी 120 बाय 80', 'रेखा का बीपी 160 बाय 100').state.draft.bp_systolic, 120);
});
