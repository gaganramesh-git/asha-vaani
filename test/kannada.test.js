// Kannada core phrase eval (gate G6). First draft: a native speaker adds every phrase that fails in real use.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState } from '../public/core.js';
import { normalise } from '../public/language.js';
import { screenText } from '../public/messages.js';

const run = (...turns) => turns.reduce((r, t) => handle(r.state, t, { today: '2026-12-10', lang: 'kn' }), { state: initialState() });
const d = r => r.state.draft ?? {};

test('KN: script becomes the words the engine knows', () => {
  for (const [kn, roman] of [['ಪೂಜಾ ಯಾದವ್', 'puja yadav'], ['ಬಿಪಿ 140 ಬೈ 90', 'bp 140 by 90'], ['ನೂರ ನಲವತ್ತು ಬೈ ತೊಂಬತ್ತು', '140 by 90'],
    ['ನೂರು ಇಪ್ಪತ್ತು ಬೈ ಎಂಬತ್ತು', '120 by 80'], ['೧೪೦ ಬೈ ೯೦', '140 by 90'], ['ತೂಕ ಎರಡು ಪಾಯಿಂಟ್ ಎರಡು ಕೆಜಿ', 'weight 2.2 kg']]) {
    assert.equal(normalise(kn, 'kn'), roman, kn);
  }
});

test('KN: a full visit in Kannada', () => {
  const r = run('ಸುನೀತಾ ದೇವಿ ಏಳು ತಿಂಗಳು ಗರ್ಭಿಣಿ ಬಿಪಿ 140 ಬೈ 90 ಐರನ್ ಕೊಟ್ಟೆ');
  assert.equal(r.state.mode, 'pick');
  const w = run('ಸುನೀತಾ ದೇವಿ ಏಳು ತಿಂಗಳು ಗರ್ಭಿಣಿ ಬಿಪಿ 140 ಬೈ 90 ಐರನ್ ಕೊಟ್ಟೆ', 'ವಾರ್ಡ್ ಮೂರು');
  assert.deepEqual([d(w).patient_id, d(w).bp_systolic, d(w).bp_diastolic, d(w).months_pregnant, d(w).medicines], ['p1', 140, 90, 7, ['iron']]);
  assert.deepEqual(w.show.flags, ['bp_pregnancy']);
  const fixed = run('ಸುನೀತಾ ದೇವಿ ಬಿಪಿ 140 ಬೈ 90', 'ಮೂರು', 'ಇಲ್ಲ ಮೇಲಿನದು 150');
  assert.deepEqual([d(fixed).bp_systolic, d(fixed).bp_diastolic], [150, 90]);
  for (const yes of ['ಹೌದು', 'ಸರಿ', 'ಹೌದು ಸರಿ']) assert.equal(run('ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80', yes).state.visits.length, 1, yes);
  for (const no of ['ಇಲ್ಲ', 'ತಪ್ಪು']) assert.equal(run('ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80', no).state.visits.length, 0, no);
  assert.equal(run('ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80', 'ರದ್ದು ಮಾಡಿ').state.draft, null);
});

test('KN: Hb, weight, newborn, skip and questions', () => {
  assert.deepEqual(run('ಪೂಜಾ ಎಚ್ ಬಿ 6.5').show.flags, ['severe_anaemia']);
  const baby = run('ರೇಖಾ ಮಗು ತೂಕ 2.2 ಕೆಜಿ');
  assert.deepEqual([d(baby).patient_id, d(baby).weight_kg, baby.show.flags], ['p3', 2.2, ['low_birth_weight']]);
  assert.equal(run('ಪೂಜಾ ಐರನ್ ಕೊಟ್ಟೆ', 'ಬಿಪಿ ತೆಗೆದುಕೊಂಡಿಲ್ಲ').state.visits.length, 1);
  assert.equal(run('ಪೂಜಾ ಐರನ್ ಕೊಟ್ಟೆ', 'ಗೊತ್ತಿಲ್ಲ').state.visits.length, 1);
  assert.match(run('ನಾಳೆ ಯಾರ ಮನೆಗೆ ಹೋಗಬೇಕು').say.text, /Meena/);
  assert.equal(run('ಕಮಲಾ ದೇವಿ ಮಗುವಿಗೆ ಲಸಿಕೆ ಕೊಟ್ಟೆ').state.draft.visit_type, 'immunisation');
  assert.equal(run('ಮೀನಾ ಮಾತ್ರೆ ಕೊಟ್ಟೆ').state.draft.patient_id, 'p4');
  assert.equal(run('ಪೂಜಾ ಐರನ್ ಕೊಟ್ಟಿಲ್ಲ', 'ಬಿಪಿ ತೆಗೆದುಕೊಂಡಿಲ್ಲ').state.visits[0].medicines.length, 0, 'not given');
});

test('KN: the main questions, saves and warnings are shown in Kannada', () => {
  const kn = /[ಀ-೿]/;
  for (const turns of [['ಪೂಜಾ ಬಿಪಿ 160 ಬೈ 110'], ['ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80', 'ಹೌದು'], ['ಸುನೀತಾ ಬಿಪಿ 120 ಬೈ 80'], ['ಏನೋ ಹೇಳಿದೆ'], ['ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80', 'ರದ್ದು'], ['ಪೂಜಾ ಐರನ್ ಕೊಟ್ಟೆ'], ['ಪೂಜಾ ಬಿಪಿ 410 ಬೈ 90']]) {
    const r = run(...turns);
    const text = screenText(r.say.text, r.state, { lang: 'kn', saved: r.show.saved, monthCount: r.state.visits.length, patient: r.show.patient });
    assert.match(text, kn, `${turns.join(' | ')} -> ${text}`);
    assert.doesNotMatch(text, /\b(hai|boliye|nahi|kya|sahi)\b/i, text);
  }
});

test('KN council findings: other ways to say "not given", Hb, ANM, joined numbers and "not correct"', () => {
  for (const t of ['ಐರನ್ ಕೊಡಲಿಲ್ಲ', 'ಐರನ್ ಕೊಟ್ಟಿಲ್ಲ', 'ಐರನ್ ಕೊಡಿಲ್ಲ', 'ಐರನ್ ಮಾತ್ರೆ ಕೊಡಲಿಲ್ಲ']) {
    assert.deepEqual(run(`ಪೂಜಾ ${t} ಬಿಪಿ 120 ಬೈ 80`).state.draft.medicines, [], t);
  }
  for (const t of ['ಹೆಚ್ ಬಿ ಎಂಟು', 'ಎಚ್ ಬಿ ಎಂಟು', 'ಹೆಚ್‌ಬಿ 8', 'ಹಿಮೋಗ್ಲೋಬಿನ್ 8']) assert.equal(run(`ಪೂಜಾ ${t} ಬಿಪಿ 120 ಬೈ 80`).state.draft.hb, 8, t);
  for (const [t, n] of [['ನಲವತ್ತೈದು', 45], ['ಇಪ್ಪತ್ತೊಂದು', 21], ['ತೊಂಬತ್ತೆರಡು', 92], ['ಎಂಬತ್ತೈದು', 85]]) assert.equal(normalise(t, 'kn'), String(n), t);
  const fused = run('ಪೂಜಾ ಬಿಪಿ ನೂರ ನಲವತ್ತೈದು ಬೈ ತೊಂಬತ್ತೆರಡು');
  assert.deepEqual([d(fused).bp_systolic, d(fused).bp_diastolic], [145, 92]);
  for (const no of ['ಸರಿಯಿಲ್ಲ', 'ಸರಿ ಇಲ್ಲ']) {
    const r = run('ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80', no);
    assert.deepEqual([r.state.visits.length, r.state.rejected], [0, true], no);
  }
  const saved = run('ಪೂಜಾ ಬಿಪಿ 160 ಬೈ 110', 'ಹೌದು', 'ರೆಫರ್ ಮಾಡಿದೆ');
  assert.deepEqual(saved.state.visits.map(v => v.referred), [true]);
  for (const t of ['ಎಎನ್‌ಎಂ ನೋಡಿದರು', 'ಎ ಎನ್ ಎಂ ನೋಡಿದ್ದಾರೆ', 'ಸಿಸ್ಟರ್ ನೋಡಿದರು']) {
    const r = handle(saved.state, t, { today: '2026-12-10', lang: 'kn' });
    assert.deepEqual(r.state.visits.map(v => v.seen ?? false), [true], t);
  }
});

test('KN: every example sentence shown on the How to use page does what it says', () => {
  const v = run('ಪೂಜಾ ಬಿಪಿ 150 ಬೈ 95, ಐರನ್ ಕೊಟ್ಟೆ, ಮುಂದಿನ ತಪಾಸಣೆ ಮಂಗಳವಾರ');
  assert.deepEqual([d(v).bp_systolic, d(v).bp_diastolic, d(v).medicines, d(v).follow_up_date], [150, 95, ['iron'], '2026-12-15']);
  const fixed = run('ಪೂಜಾ ಬಿಪಿ 150 ಬೈ 95, ಐರನ್ ಕೊಟ್ಟೆ', 'ಇಲ್ಲ, ಮೇಲಿನದು 140');
  assert.equal(d(fixed).bp_systolic, 140);
  assert.match(run('ನಾಳೆ ಯಾರ ಮನೆಗೆ ಹೋಗಬೇಕು?').say.text, /Meena/);
  assert.match(run('ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80', 'ಹೌದು', 'ಈ ತಿಂಗಳು ಎಷ್ಟು ಭೇಟಿ?').say.text, /kul 1/);
  const referred = run('ಪೂಜಾ ಬಿಪಿ 160 ಬೈ 110', 'ಹೌದು', 'ಪೂಜಾ ಅವರನ್ನು ರೆಫರ್ ಮಾಡಿದೆ');
  assert.deepEqual(referred.state.visits.map(x => x.referred), [true]);
  assert.match(run('ಯಾರು ಬಾಕಿ ಇದ್ದಾರೆ?').say.text, /^(Koi visit baaki nahi|Baaki visit)/);
  assert.equal(run('ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80', 'ರದ್ದು').state.draft, null);
  for (const [day, date] of [['ಸೋಮವಾರ', '2026-12-14'], ['ಶುಕ್ರವಾರ', '2026-12-11'], ['ಭಾನುವಾರ', '2026-12-13']]) {
    assert.equal(d(run(`ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80 ಮುಂದಿನ ತಪಾಸಣೆ ${day}`)).follow_up_date, date, day);
  }
});

test('KN: ward numbers said every common way', () => {
  for (const w of ['ವಾರ್ಡ್ ಮೂರು', 'ವಾರ್ಡ್ ನಂಬರ್ ಮೂರು', 'ಮೂರನೇ ವಾರ್ಡ್', '3ನೇ ವಾರ್ಡ್', 'ವಾರ್ಡ್ ಸಂಖ್ಯೆ 3', 'ಮೂರು ನಂಬರ್ ವಾರ್ಡ್', 'ಮೂರು', 'ಮೂರನೇದು']) {
    assert.equal(d(run('ಸುನೀತಾ ಬಿಪಿ 120 ಬೈ 80', w)).patient_id, 'p1', w);
  }
  for (const w of ['ಎರಡನೇ ವಾರ್ಡ್', 'ವಾರ್ಡ್ ನಂಬರ್ ಎರಡು', '2ನೇ ವಾರ್ಡ್', 'ಎರಡು']) {
    const r = run('ಗೀತಾ ಬಿಪಿ 120 ಬೈ 80', 'ಹೌದು', w);
    assert.deepEqual([r.state.mode, r.state.newWard], ['new_kind', 2], w);
  }
});

test('KN: what was done on the visit, said in everyday Kannada', () => {
  const meds = t => d(run(`ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80 ${t}`)).medicines;
  for (const [t, m] of [['ಮಾತ್ರೆ ಕೊಟ್ಟಿದ್ದೇನೆ', 'tablet'], ['ಗುಳಿಗೆ ಕೊಟ್ಟೆ', 'tablet'], ['ಐರನ್ ಮಾತ್ರೆಗಳನ್ನು ಕೊಟ್ಟೆ', 'iron'], ['ಫೋಲಿಕ್ ಆಸಿಡ್ ಕೊಟ್ಟೆ', 'iron'],
    ['ಕ್ಯಾಲ್ಸಿಯಂ ಕೊಟ್ಟೆ', 'calcium'], ['ಒಆರ್‌ಎಸ್ ಕೊಟ್ಟೆ', 'ORS'], ['ಪ್ಯಾರಸಿಟಮಾಲ್ ಕೊಟ್ಟೆ', 'paracetamol'], ['ಚುಚ್ಚುಮದ್ದು ಹಾಕಿದೆ', 'vaccine']]) {
    assert.ok(meds(t).includes(m), `${t} -> ${meds(t)}`);
  }
  for (const t of ['ಲಸಿಕೆ ಹಾಕಿದೆ', 'ಪೋಲಿಯೋ ಹನಿ ಹಾಕಿದೆ', 'ಬಿಸಿಜಿ ಹಾಕಿದೆ']) assert.equal(d(run(`ಕಮಲಾ ದೇವಿ ಮಗುವಿಗೆ ${t}`)).visit_type, 'immunisation', t);
  assert.equal(d(run('ಮೀನಾ ಟಿಬಿ ಮಾತ್ರೆ ಕೊಟ್ಟೆ')).visit_type, 'TB');
  for (const t of ['ಬಸುರಿ', 'ಗರ್ಭಿಣಿಯಾಗಿದ್ದಾರೆ', 'ಏಳು ತಿಂಗಳ ಗರ್ಭಿಣಿ']) assert.equal(d(run(`ಗೀತಾ ಬಿಪಿ 120 ಬೈ 80 ${t}`)).visit_type, 'ANC', t);
  assert.equal(d(run('ಗೀತಾ ಹೆರಿಗೆಯ ನಂತರ ಬಿಪಿ 120 ಬೈ 80')).visit_type, 'PNC');
  assert.equal(d(run('ಗೀತಾ ನವಜಾತ ಶಿಶು ತೂಕ 2.8 ಕೆಜಿ')).visit_type, 'newborn');
  const checked = run('ಪೂಜಾ ಬಿಪಿ ನೋಡಿದೆ');
  assert.deepEqual([checked.state.mode, checked.state.pending], ['fix', 'bp_systolic'], 'BP checked: asks for the number');
  assert.equal(d(run('ಪೂಜಾ ಎಚ್‌ಬಿ ಪರೀಕ್ಷೆ ಮಾಡಿದೆ 9')).hb, 9);
});

test('KN: a "not" ending is never read as yes ("ಗರ್ಭಿಣಿಯಲ್ಲ" is not pregnant)', () => {
  assert.notEqual(d(run('ಗೀತಾ ಬಿಪಿ 150 ಬೈ 95 ಗರ್ಭಿಣಿಯಲ್ಲ')).visit_type, 'ANC');
  const r = run('ಗೀತಾ ಬಿಪಿ 150 ಬೈ 95', 'ಹೌದು', 'ವಾರ್ಡ್ ಎರಡು', 'ಗರ್ಭಿಣಿಯಲ್ಲ');
  assert.deepEqual([r.state.patients.at(-1).kind, r.show.flags], ['other', []]);
  assert.equal(run('ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80', 'ಅಲ್ಲ').state.visits.length, 0);
});
