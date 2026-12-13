// Fewer steps per visit, without one number saved that she did not hear and accept.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState, restore } from '../public/core.js';
import { screenText, spokenEnglish, spokenKannada } from '../public/messages.js';

const talk = (said, lang = 'en', state = initialState()) => said.reduce((r, t) => handle(r.state, t, { today: '2026-12-13', lang }), { state });
const THREE = 'Pooja BP 120 by 80, Hb 11, weight 52 kilo, iron given';
const last = r => r.state.visits.at(-1);

test('three ordinary numbers are read together, and one yes saves exactly those', () => {
  for (const [lang, said, yes] of [['en', THREE, 'yes'], ['hi', 'पूजा बीपी 120 बाय 80 एचबी 11 वजन 52 किलो आयरन दी', 'हाँ'], ['kn', 'ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80 ಎಚ್‌ಬಿ 11 ತೂಕ 52 ಕೆಜಿ ಐರನ್ ಕೊಟ್ಟೆ', 'ಹೌದು']]) {
    const ask = talk([said], lang);
    const opts = { patient: ask.show.patient, show: ask.show, lang };
    const spoken = lang === 'en' ? spokenEnglish(ask.say.text, ask.state, opts) : lang === 'kn' ? spokenKannada(ask.say.text, ask.state, opts) : ask.say.text;
    for (const n of lang === 'hi' ? ['ek sau bees by assi', '11', '52'] : ['120', '80', '11', '52']) assert.ok(spoken.includes(n), `${lang}: ${n} is said aloud: ${spoken}`);
    assert.equal(ask.state.visits.length, 0);
    const done = talk([yes], lang, ask.state);
    assert.deepEqual([last(done).bp_systolic, last(done).bp_diastolic, last(done).hb, last(done).weight_kg], [120, 80, 11, 52], lang);
  }
});

test('anything but a plain yes saves nothing', () => {
  for (const t of ['no', 'wrong', 'hmm', 'the weather', '9', 'yes but Hb 9', 'yes no', 'Hb is wrong', '']) assert.equal(talk([THREE, t]).state.visits.length, 0, t);
  assert.equal(talk([THREE, 'no', 'yes']).state.visits.length, 0, 'a yes after a no only reads them again');
  assert.equal(talk([THREE, '9', 'yes']).state.visits.length, 0, 'a lone number is never placed by guessing');
  assert.equal(handle(talk([THREE]).state, 'yes', { today: '2026-12-13', lang: 'en', confidence: 0.3 }).state.visits.length, 0, 'a yes that was hardly heard');
});

test('a correction changes only that number and everything is read again', () => {
  for (const fix of [['no, Hb 9'], ['no', 'Hb 9'], ['Hb 9']]) {
    const r = talk([THREE, ...fix]);
    assert.match(r.say.text, /ek sau bees by assi\. Hb 9\. Vajan 52 kilo\. Sahi hai\?$/, fix.join());
    assert.deepEqual([r.state.draft.bp_systolic, r.state.draft.hb, r.state.draft.weight_kg], [120, 9, 52]);
    assert.equal(last(talk(['yes'], 'en', r.state)).hb, 9);
  }
  assert.equal(talk([THREE, 'no, Hb 45']).state.mode, 'fix', 'an impossible value is still refused');
});

test('a danger number is always checked on its own, first, with its warning', () => {
  const bp = talk(['Pooja BP 150 by 95, Hb 11, weight 52 kilo']);
  assert.deepEqual([bp.state.pending, bp.show.flags], ['bp', ['bp_pregnancy']]);
  assert.doesNotMatch(bp.say.text, /Hb|Vajan/);
  const rest = talk(['yes'], 'en', bp.state);
  assert.deepEqual([rest.state.pending, rest.state.group, rest.state.visits.length], ['all', ['hb', 'weight_kg'], 0]);
  assert.equal(talk(['yes'], 'en', rest.state).state.visits.length, 1);
  const turned = talk([THREE, 'no, Hb 6']);
  assert.deepEqual([turned.state.pending, turned.show.flags], ['hb', ['severe_anaemia']], 'corrected into danger');
  assert.deepEqual(talk(['yes'], 'en', turned.state).state.group, ['bp', 'weight_kg']);
});

test('"not taken" finishes the visit only when she has heard all of it and said only that', () => {
  const asked = talk(['Pooja iron tablets given, next visit in 2 weeks']);
  const spoken = spokenEnglish(asked.say.text, asked.state, { patient: asked.show.patient, show: asked.show });
  assert.match(spoken, /Pooja Yadav, ward 1\. Iron given\. Next check-up .*27 December\. Was BP taken/);
  const kn = talk(['ಪೂಜಾಗೆ ಐರನ್ ಕೊಟ್ಟೆ'], 'kn');
  assert.match(spokenKannada(kn.say.text, kn.state, { patient: kn.show.patient, show: kn.show }), /^ಪೂಜಾ.*ವಾರ್ಡ್ 1\. ಐರನ್.*ಬಿಪಿ ನೋಡಿದಿರಾ/);
  assert.equal(talk(['not taken'], 'en', asked.state).state.visits.length, 1);
  for (const t of ['iron not taken', 'no', 'not taken she has fever', 'not taken next visit not known', 'not taken by Meena']) assert.equal(talk([t], 'en', asked.state).state.visits.length, 0, t);
  assert.equal(talk(['Pooja Hb 11 iron given', 'not taken']).state.visits.length, 0, 'the Hb still needs its check');
  const fever = talk(['Pooja iron given', 'she has fever']);
  assert.match(fever.say.text, /bukhar.*Lakshan: bukhar\. BP liya tha/, 'the fever is said back, with its warning');
  assert.deepEqual(last(talk(['not taken'], 'en', fever.state)).symptoms, ['fever']);
});

test('a high BP, low Hb or light baby also asks about the ANM, in every language', () => {
  for (const said of [['Pooja BP 150 by 95', 'yes'], ['Pooja BP 120 by 80 Hb 6', 'yes', 'yes'], ['Rekha ka baby weight 2.2 kilo', 'yes']]) {
    const r = talk(said);
    assert.deepEqual([r.state.visits.length, r.state.suggest.refer, last(r).referred], [1, true, false], said[0]);
    for (const [lang, q] of [['en', /Refer to the ANM\?$/], ['hi', /एएनएम को रेफ़र करें\?$/], ['kn', /ಎಎನ್‌ಎಂಗೆ ರೆಫರ್ ಮಾಡಲೇ\?$/]])
      assert.match(screenText(r.say.text, r.state, { lang, saved: true, monthCount: 1, show: r.show }), q);
    assert.equal(last(talk(['yes'], 'en', r.state)).referred, true);
    assert.equal(last(talk(['no'], 'en', r.state)).referred, false);
    assert.equal(talk(['Meena BP 110 by 70'], 'en', r.state).state.visits.at(-1).referred, false, 'starting the next visit marks nothing');
  }
  assert.equal(talk(['Pooja BP 120 by 80', 'yes']).state.suggest?.refer, undefined, 'an ordinary visit has no extra question');
});

test('a joint check survives closing the page; a broken one is dropped', () => {
  const open = JSON.parse(JSON.stringify(talk([THREE]).state));
  assert.equal(talk(['yes'], 'en', restore(open)).state.visits.length, 1);
  for (const group of [undefined, [], ['hb'], ['hb', 'x'], 'hb']) assert.equal(restore({ ...open, group }).mode, 'idle', String(group));
});

// ---- Found by the review of these changes ----
test('what she adds while BP is being asked is written down and said back, never lost', () => {
  for (const [lang, first, add, skip] of [['en', 'Pooja iron tablets given', 'also calcium given', 'not taken'], ['hi', 'पूजा को आयरन दी', 'कैल्शियम भी दिया', 'नहीं लिया'], ['kn', 'ಪೂಜಾಗೆ ಐರನ್ ಕೊಟ್ಟೆ', 'ಕ್ಯಾಲ್ಸಿಯಂ ಕೊಟ್ಟೆ', 'ತೆಗೆದುಕೊಂಡಿಲ್ಲ']]) {
    const r = talk([first, add], lang);
    assert.match(r.say.text, /[Cc]alcium.*BP liya tha/, lang);
    assert.deepEqual(last(talk([skip], lang, r.state)).medicines, ['iron', 'calcium'], lang);
  }
  assert.equal(last(talk(['Pooja iron tablets given', 'next visit in 2 weeks', 'not taken'])).follow_up_date, '2026-12-27');
  assert.equal(talk(['Pooja iron tablets given', 'she is also sad', 'not taken']).state.visits.length, 0, 'not understood: checked before saving');
  assert.deepEqual(talk(['Pooja iron tablets given', 'iron not taken']).state.draft.medicines, []);
});

test('a number corrected after its yes is read back and needs a new yes', () => {
  for (const [first, yeses] of [['Pooja BP 120 by 80 Hb 6', 1], ['Kamla Hb 6 weight 52 kilo', 1]]) for (const n of ['9', '5']) {
    const r = talk([first, ...Array(yeses).fill('yes'), 'Hb is wrong', n]);
    assert.match(r.say.text, new RegExp(`Hb ${n}\\b.*Sahi hai\\?$`), `${first} ${n}`);
    assert.equal(r.state.visits.length, 0);
  }
  const late = talk(['Pooja BP 150 by 95 Hb 11', 'yes', 'Hb is wrong', '5']);
  assert.deepEqual([late.state.pending, /khoon|Hb|anaemia/i.test(late.say.text)], ['hb', true]);
  assert.match(spokenEnglish(late.say.text, late.state, { patient: late.show.patient, show: late.show }), /severe anaemia/, 'its warning comes with it');
  assert.equal(talk(['Pooja BP 150 by 95 Hb 11', 'yes', 'Hb 45', 'Hb 11 BP 160 by 100', 'yes']).state.visits.length, 0, 'a BP changed on the way is read again too');
});

test('the next visit is never taken as "do not refer"', () => {
  for (const t of ['Meena iron not given', 'Meena BP not taken', 'Geeta BP not taken']) {
    const r = talk(['Pooja BP 150 by 95', 'yes', t]);
    if (!t.startsWith('Geeta')) assert.notEqual(r.state.mode, 'idle', t);
    assert.doesNotMatch(r.say.text, /refer nahi/, t);
  }
  for (const t of ['no', 'not now', "don't refer Pooja"]) assert.equal(last(talk(['Pooja BP 150 by 95', 'yes', t])).referred, false, t);
});

test('natural answers: "these are correct", "weight is wrong", "the ward 5 one"', () => {
  for (const [t, lang] of [['yes these are correct', 'en'], ['yes they are correct', 'en'], ['all correct', 'en'], ['सब सही है', 'hi'], ['हाँ ये सही हैं', 'hi'], ['ಹೌದು ಇವು ಸರಿ', 'kn'], ['ಎಲ್ಲಾ ಸರಿ', 'kn']]) assert.equal(talk([t], lang, talk([THREE]).state).state.visits.length, 1, t);
  for (const t of ['are these correct', 'are these numbers correct', 'these are not correct', 'are they']) assert.equal(talk([THREE, t]).state.visits.length, 0, t);
  for (const said of [['weight is wrong'], ['no', 'weight']]) {
    const r = talk([THREE, ...said]);
    assert.deepEqual([r.state.mode, r.state.pending], ['fix', 'weight_kg'], said.join());
    assert.match(talk(['53'], 'en', r.state).say.text, /Hb 11\. Vajan 53 kilo\. Sahi hai\?$/);
  }
  const wards = initialState().patients.filter(p => p.name.startsWith('Sunita')).map(p => p.ward);
  const r = talk([`Sunita ward ${wards[0]} BP 120 by 80 Hb 11`, `the ward ${wards[1]} one`]);
  assert.equal(r.show.patient.ward, wards[1]);
});

test('a question asked while BP is being asked gets its own answer aloud', () => {
  const r = talk(['Pooja iron given', 'who do I visit tomorrow']);
  assert.equal(spokenEnglish(r.say.text, r.state, { patient: r.show.patient, show: r.show, names: ['Kamla Devi, ward 6'] }), 'Tomorrow: Kamla Devi, ward 6.');
});
