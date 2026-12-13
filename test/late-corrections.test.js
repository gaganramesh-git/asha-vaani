// A wrong detail can be put right later in the visit, and after it is saved. Nothing changes without a yes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState, restore } from '../public/core.js';
import { screenText, spokenEnglish, spokenKannada } from '../public/messages.js';

const talk = (said, lang = 'en', state = initialState()) => said.reduce((r, t) => handle(r.state, t, { today: '2026-12-13', lang }), { state });
const bp = v => [v.bp_systolic, v.bp_diastolic];
const YES = { en: 'yes', hi: 'हाँ', kn: 'ಹೌದು' };
const OPEN = { en: 'Pooja BP 150 by 95, Hb 11', hi: 'पूजा बीपी 150 बाय 95 एचबी 11', kn: 'ಪೂಜಾ ಬಿಪಿ 150 ಬೈ 95 ಎಚ್‌ಬಿ 11' };
const NEW_BP = {
  en: ['her BP was 130 by 85, not the earlier one', 'her BB was 130 by 85', 'BP was 130 by 85 not 150 by 95', 'not 150 by 95, 130 by 85', 'change the BP from 150 by 95 to 130 by 85', 'BP 130 by 85 instead of 150 by 95', 'sorry, the BP is 130/85'],
  hi: ['बीपी 130 बाय 85 था पहले वाला नहीं', 'बीपी 150 बाय 95 नहीं 130 बाय 85 था', 'बीपी 150 बाय 95 की जगह 130 बाय 85', 'उसका बीपी 130 बाय 85 था', 'माफ करना बीपी 130 बाय 85'],
  kn: ['ಬಿಪಿ 130 ಬೈ 85 ಇತ್ತು ಮೊದಲಿನದು ಅಲ್ಲ', 'ಬಿಪಿ 150 ಬೈ 95 ಅಲ್ಲ 130 ಬೈ 85', 'ಬಿಪಿ 150 ಬೈ 95 ಬದಲು 130 ಬೈ 85', 'ಅವರ ಬಿಪಿ 130 ಬೈ 85 ಇತ್ತು', 'ಕ್ಷಮಿಸಿ ಬಿಪಿ 130 ಬೈ 85'],
};
const REDO = { en: ['BP was wrong', 'change the BP', 'I told the wrong BP', 'correct the BP'], hi: ['बीपी गलत था', 'बीपी बदलो', 'बीपी बदल दो', 'बीपी ठीक करो'], kn: ['ಬಿಪಿ ತಪ್ಪು', 'ಬಿಪಿ ಬದಲಿಸಿ', 'ಬಿಪಿ ಬದಲಾಯಿಸಿ', 'ಬಿಪಿ ಸರಿಪಡಿಸಿ'] };
const NUMBERS = { en: '130 by 85', hi: '130 बाय 85', kn: '130 ಬೈ 85' };

test('while the Hb is being checked, the BP can still be changed, and is read again', () => {
  for (const lang of ['en', 'hi', 'kn']) {
    const atHb = talk([OPEN[lang], YES[lang]], lang).state;
    assert.equal(atHb.pending, 'hb');
    for (const t of NEW_BP[lang]) {
      const r = talk([t], lang, atHb);
      assert.match(r.say.text, /BP ek sau tees by pachasi\. Sahi hai\?$/, t);
      const done = talk([YES[lang], YES[lang]], lang, r.state).state.visits;
      assert.deepEqual([done.length, ...bp(done[0]), done[0].hb], [1, 130, 85, 11], t);
    }
    for (const t of REDO[lang]) {
      const r = talk([t], lang, atHb);
      assert.deepEqual([r.state.mode, r.state.draft.bp_systolic], ['fix', null], t);
      assert.deepEqual(bp(talk([NUMBERS[lang], YES[lang], YES[lang]], lang, r.state).state.visits[0]), [130, 85], t);
    }
  }
});

test('after it is saved, the same visit is corrected in every language, only after a yes', () => {
  for (const lang of ['en', 'hi', 'kn']) {
    const saved = talk([OPEN[lang], YES[lang], YES[lang]], lang).state;
    assert.deepEqual([saved.visits.length, ...bp(saved.visits[0])], [1, 150, 95]);
    for (const said of [...NEW_BP[lang].map(t => [t]), ...REDO[lang].map(t => [t, NUMBERS[lang]])]) {
      const r = talk(said, lang, saved);
      assert.match(r.say.text, /BP ek sau tees by pachasi\. Sahi hai\?$/, said.join());
      assert.deepEqual(bp(r.state.visits[0]), [150, 95], 'the saved one waits for a yes');
      const done = talk([YES[lang]], lang, r.state);
      assert.deepEqual([done.state.visits.length, ...bp(done.state.visits[0]), done.state.visits[0].hb, done.state.visits[0].flags.length], [1, 130, 85, 11, 0], said.join());
      assert.match(screenText(done.say.text, done.state, { lang, saved: true, monthCount: 1, show: done.show }), { en: /^Changed\.$/, hi: /^बदल दिया।$/, kn: /^ಬದಲಾಯಿಸಲಾಗಿದೆ\.$/ }[lang]);
      const gone = talk([said[0], 'cancel'], lang, saved);
      assert.deepEqual([gone.state.mode, gone.state.visits], ['idle', saved.visits], 'cancel leaves the saved visit alone');
      assert.doesNotMatch(screenText(gone.say.text, gone.state, { lang }), /cancelled|रद्द|ರದ್ದ/);
    }
  }
});

test('whose visit is being changed is said aloud', () => {
  const en = talk([OPEN.en, 'yes', 'yes', 'her BP was 130 by 85']);
  assert.match(spokenEnglish(en.say.text, en.state, { patient: en.show.patient, show: en.show }), /Pooja Yadav, ward 1\..*BP 130 over 85\. Is that correct\?$/);
  const kn = talk([OPEN.kn, YES.kn, YES.kn, 'ಅವರ ಬಿಪಿ 130 ಬೈ 85 ಇತ್ತು'], 'kn');
  assert.match(spokenKannada(kn.say.text, kn.state, { patient: kn.show.patient, show: kn.show }), /^ಪೂಜಾ.*ವಾರ್ಡ್ 1\..*130 ಬೈ 85\. ಸರಿಯೇ\?$/);
});

test('Hb, weight, medicine, date and symptoms can be corrected too', () => {
  const start = ['Pooja BP 120 by 80, Hb 11, weight 52 kilo, iron given, next visit on Monday', 'yes'];
  const saved = talk(start).state;
  for (const [said, check] of [['Hb was 9 not 11', v => v.hb === 9], ['Hb is not 11, it is 9', v => v.hb === 9], ['it was 9 not 11', v => v.hb === 9], ['weight was 53 not 52', v => v.weight_kg === 53], ['weight not 52 kilo, 53 kilo', v => v.weight_kg === 53],
    ['iron was not given', v => !v.medicines.length], ['next visit is Friday, not Monday', v => v.follow_up_date === '2026-12-18'], ["Pooja's Hb was 9, not 11", v => v.hb === 9]]) {
    const r = talk([said], 'en', saved);
    assert.equal(r.state.mode, 'readback', said);
    const done = talk(['yes'], 'en', r.state).state;
    assert.equal(done.visits.length, 1, said);
    assert.ok(check(done.visits[0]), `${said}: ${JSON.stringify(done.visits[0])}`);
    assert.deepEqual(bp(done.visits[0]), [120, 80]);
  }
  assert.equal(talk(['एचबी 11 नहीं 9 था', 'हाँ'], 'hi', saved).state.visits[0].hb, 9);
  assert.equal(talk(['ತೂಕ 52 ಅಲ್ಲ 53 ಕೆಜಿ', 'ಹೌದು'], 'kn', saved).state.visits[0].weight_kg, 53);
});

test('the danger check follows the corrected number', () => {
  const saved = talk(['Pooja BP 120 by 80', 'yes']).state;
  const r = talk(['her BP was 160 by 110, not the earlier one'], 'en', saved);
  assert.deepEqual(r.show.flags, ['bp_pregnancy']);
  const done = talk(['yes'], 'en', r.state);
  assert.deepEqual([done.state.visits[0].flags, done.state.suggest.refer], [['bp_pregnancy'], true]);
  assert.equal(talk(['yes'], 'en', done.state).state.visits[0].referred, true);
  assert.equal(talk(['her BP was 130 by 385'], 'en', saved).state.mode, 'fix', 'an impossible number is refused');
  const referred = talk(['Pooja BP 150 by 95', 'yes', 'yes', 'sorry, her BP was 160 by 100', 'yes']).state;
  assert.deepEqual([referred.visits.length, referred.visits[0].referred, referred.suggest], [1, true, null], 'a referral already made is kept, and not asked again');
});

test('the next patient, a question and small talk never open the saved visit', () => {
  const saved = talk(['Pooja BP 120 by 80', 'yes']).state;
  for (const t of ['Meena BP 130 by 85', 'Meena BP was 130 by 85', 'Geeta BP was 130 by 85', 'BP 130 by 85', 'what was her BP', 'how many visits this month', 'it was very hot', 'sorry', 'no', 'wrong', "Rekha's baby weight was 2.8 kilo", 'Pooja BP 130 by 85']) {
    const r = talk([t], 'en', saved);
    assert.equal(r.state.editing, null, t);
    assert.deepEqual(bp(r.state.visits[0]), [120, 80], t);
  }
  assert.doesNotMatch(talk(['the BP was 130 by 85']).say.text, /^The /, '"The" is not a patient');
  const later = handle(saved, 'her BP was 130 by 85', { today: '2026-12-14', lang: 'en' });
  assert.equal(later.state.editing, null, 'only today');
  const two = talk(['Meena BP 110 by 70', 'yes', "Pooja's BP was 130 by 85, not 120 by 80", 'yes'], 'en', saved).state.visits;
  assert.deepEqual([two.length, ...bp(two[0]), ...bp(two[1])], [2, 130, 85, 110, 70], 'the named patient, not the last one');
});

test('two readings are only settled when it is clear which is the old one', () => {
  const atHb = talk([OPEN.en, 'yes']).state;
  for (const t of ['BP 150 by 95 not 130 by 85', 'BP 130 by 85 and 150 by 95', 'BP 130 by 85 not 140 by 90']) assert.equal(talk([t], 'en', atHb).state.draft.bp_systolic, null, t);
});

test('a number changed while symptoms are asked needs its own yes', () => {
  const r = talk(['Pooja BP 120 by 80 Hb 6', 'yes', 'symptoms', 'Hb 5', 'fever']);
  assert.equal(r.state.confirmed.includes('hb'), false);
});

test('closing the page in the middle keeps the saved visit and never doubles it', () => {
  const open = JSON.parse(JSON.stringify(talk([OPEN.en, 'yes', 'yes', 'her BP was 130 by 85']).state));
  assert.deepEqual(bp(talk(['yes'], 'en', restore(open)).state.visits[0]), [130, 85]);
  const moved = restore({ ...open, visits: [] });
  assert.equal(moved.mode, 'idle');
});

test('another detail corrected while one number is asked again goes to its own place', () => {
  const r = talk([OPEN.en, 'yes', 'BP was wrong', 'sorry weight is 60.5']);
  assert.deepEqual([r.state.draft.bp_systolic, r.state.draft.weight_kg, r.state.mode], [null, 60.5, 'fix']);
  assert.deepEqual(bp(talk(['130 by 85'], 'en', r.state).state.draft), [130, 85]);
});
