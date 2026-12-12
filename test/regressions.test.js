// Bugs found by probing with sentences the evals do not cover.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState } from '../public/core.js';

const run = (...turns) => turns.reduce((r, t) => handle(r.state, t, { today: '2026-11-30' }), { state: initialState() });

test('another patient\'s numbers are never merged into the open visit', () => {
  const r = run('Pooja ka BP 120 by 80 tha', 'Rekha ka baby, weight 2.2 kilo');
  assert.equal(r.state.draft.weight_kg, null);
  assert.equal(r.state.draft.patient_id, 'p5');
  assert.match(r.say.text, /cancel/i);
});

test('naming the same patient while correcting still works', () => {
  const r = run('Pooja ka BP 150 by 95 tha', 'Pooja ka BP 130 by 85 tha');
  assert.equal(r.state.draft.bp_systolic, 130);
});

test('Devanagari digits and slash are read as a BP pair', () => {
  const r = run('पूजा का बीपी १५०/९५ था');
  assert.deepEqual([r.state.draft.bp_systolic, r.state.draft.bp_diastolic], [150, 95]);
});

test('a run-together BP is asked again, never guessed', () => {
  const r = run('Pooja ka BP 14090 tha');
  assert.equal(r.state.draft.bp_systolic, null);
  assert.equal(r.state.visits.length, 0);
});

// ---------- found by the independent safety review ----------
const saved = r => r.state.visits.at(-1);

test('R1 unknown, misheard or other-ward patient is never merged into the open visit', () => {
  for (const other of ['Geeta ka BP 160 by 100 tha', 'Menu ka Hb 6 tha']) {
    const r = run('Pooja ka BP 120 by 80 tha', other);
    assert.deepEqual([r.state.draft.bp_systolic, r.state.draft.hb], [120, null], other);
  }
  const w = run('Sunita ka BP 120 by 80 tha', 'teen', 'Sunita ward 5 ka BP 160 by 100');
  assert.equal(w.state.draft.bp_systolic, 120);
});

test('R2 a rejected value is replaced or read back again before any save', () => {
  const hb = run('Pooja ka Hb 11 tha, BP nahi liya', 'nahi 6', 'haan');
  assert.equal(saved(hb).hb, 6);
  assert.deepEqual(saved(hb).flags, ['severe_anaemia']);
  assert.equal(run('Pooja ka BP 120 by 80 tha', 'nahi 150', 'haan').state.visits.length, 0);
  assert.equal(run('Pooja ka BP 120 by 80 tha', 'nahi', 'haan').state.visits.length, 0);
  assert.equal(run('Pooja ka BP 120 by 80 tha', 'nahi', 'haan', 'haan').state.visits.length, 1);
});

test('R3 only a plain yes confirms', () => {
  for (const t of ['ruko ji', 'theek se suno, 150 tha', 'ji 150 tha upar wala', 'haan lekin ruko']) {
    assert.equal(run('Pooja ka BP 120 by 80 tha', t).state.visits.length, 0, t);
  }
  for (const t of ['haan', 'ji haan', 'sahi hai', 'theek hai ji', 'haan save karo']) {
    assert.equal(run('Pooja ka BP 120 by 80 tha', t).state.visits.length, 1, t);
  }
});

test('R4 time spans, two readings and kilo-gram weights are not misread', () => {
  const a = run('Pooja 5 mahine pregnant, Hb 2 hafte pehle 6 tha');
  assert.equal(a.state.draft.hb, null);
  const b = run('Pooja ka Hb 6 mahine pehle 11 tha');
  assert.deepEqual([b.state.draft.hb, b.state.draft.months_pregnant], [null, null]);
  const c = run('Pooja ka BP 120 by 80 tha, dobara dekha to 160 by 100 tha', 'haan');
  assert.equal(c.state.visits.length, 0);
  assert.equal(c.state.draft.bp_systolic, null);
  assert.equal(run('Rekha ka baby, vajan 2 kilo 200 gram').state.draft.weight_kg, 2.2);
  assert.equal(run('Rekha ka baby, vajan 2 kilo 600 gram').state.draft.weight_kg, 2.6);
  assert.equal(run('Pooja ka Hb 2 hafte pehle 6 tha', '6').state.draft.hb, 6);
});

test('R5 health values are not taken as a ward choice, and are kept', () => {
  const a = run('Sunita ka BP 120 by 80', 'Hb 5');
  assert.equal(a.state.mode, 'pick');
  assert.equal(a.state.draft.hb, 5);
  const b = run('Sunita ka BP 120 by 80', 'BP 150 by 100', 'ward 3');
  assert.deepEqual([b.state.draft.bp_systolic, b.state.draft.bp_diastolic], [150, 100]);
});

test('R6 negated care is not recorded, and a question can be skipped', () => {
  assert.deepEqual(run('Pooja ka Hb 11, iron nahi diya').state.draft.medicines, []);
  assert.equal(run('Pooja ka BP check nahi kiya, Hb 11').state.draft.bp_mentioned, false);
  const s = run('Pooja ka BP theek tha aur Hb 6', 'pata nahi');
  assert.equal(s.state.mode, 'readback');
  assert.equal(s.state.draft.hb, 6);
  const odd = run('Pooja ka BP 410 by 90', 'pata nahi');
  assert.notEqual(odd.state.draft?.bp_systolic, 410);
});

test('R7 command words inside a visit do not take it over', () => {
  const a = run('Pooja ka BP 150 by 95, maine refer kar diya');
  assert.equal(a.state.draft.bp_systolic, 150);
  const b = run('Pooja ka BP 150 by 95 tha', 'cancel mat karo, haan sahi hai');
  assert.ok(b.state.draft);
});

// ---------- real Chrome transcripts ----------
test('real transcript 1: a garbled BP is asked for again, never dropped or guessed', () => {
  const r = run('सुनीता देवी सात महीने प्रेग्नेंट पे वन नाइंटी था दिए नेक्स्ट चेकअप टूटे तीन नहीं था', 'तीन');
  assert.equal(r.state.mode, 'fix');
  assert.deepEqual([r.state.draft.bp_systolic, r.state.draft.bp_diastolic], [null, null]);
  assert.match(r.say.text, /BP/);
  const fixed = handle(r.state, 'एक सौ चालीस बाय नब्बे', { today: '2026-11-30' });
  assert.deepEqual([fixed.state.draft.bp_systolic, fixed.state.draft.bp_diastolic], [140, 90]);
});

test('English numbers and days written in Devanagari are understood', () => {
  for (const t of ['पूजा का बीपी वन फोर्टी बाय नाइंटी था', 'पूजा का बीपी वन हंड्रेड फॉर्टी बाय नाइनटी']) {
    const r = run(t);
    assert.deepEqual([r.state.draft.bp_systolic, r.state.draft.bp_diastolic], [140, 90], t);
  }
  assert.equal(run('पूजा का बीपी 120 बाय 80 नेक्स्ट चेकअप ट्यूजडे').state.draft.follow_up_date, '2026-12-01');
});

test('a stray number is not mistaken for BP when it clearly belongs to something else', () => {
  for (const t of ['Rekha ka baby, vajan 2 kilo 200 gram', 'Pooja ko 100 goli iron di', 'Pooja ka vajan 65 kilo']) {
    assert.equal(run(t).state.draft.bp_mentioned, false, t);
  }
});
