// Nothing on screen or spoken may be in the wrong script: no English letters in Hindi or Kannada, no Indian letters in English.
import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { inScript } from '../public/script.js';
import { toSpeech } from '../public/script.js';
import { handle, initialState } from '../public/core.js';
import { referralMessage } from '../public/messages.js';

const WRONG = { hi: /[A-Za-z\u0C80-\u0CFF]/, kn: /[A-Za-z\u0900-\u0963\u0966-\u097F]/, en: /[\u0900-\u0963\u0966-\u097F\u0C80-\u0CFF]/ };

test('names are spelled the way people write them', () => {
  for (const [roman, hi, kn] of [['Meena', 'मीना', 'ಮೀನಾ'], ['Pooja Yadav', 'पूजा यादव', 'ಪೂಜಾ ಯಾದವ್'], ['Rekha Kumari', 'रेखा कुमारी', 'ರೇಖಾ ಕುಮಾರಿ'], ['Sunita Devi', 'सुनीता देवी', 'ಸುನೀತಾ ದೇವಿ'],
    ['Kamla Devi', 'कमला देवी', 'ಕಮಲಾ ದೇವಿ'], ['Lakshmi Bai', 'लक्ष्मी बाई', 'ಲಕ್ಷ್ಮಿ ಬಾಯಿ'], ['Geetha', 'गीता', 'ಗೀತಾ'], ['Fathima', 'फ़ातिमा', 'ಫಾತಿಮಾ'], ['Nagamma', 'नागम्मा', 'ನಾಗಮ್ಮ'], ['Manjula', 'मंजुला', 'ಮಂಜುಳಾ']]) {
    assert.equal(inScript(roman, 'hi'), hi); assert.equal(inScript(roman, 'kn'), kn); assert.equal(inScript(roman, 'en'), roman);
  }
});
test('spellings a recogniser may return give the same name', () => {
  for (const s of ['Gita', 'Geeta', 'Geetha', 'geeta']) assert.equal(inScript(s, 'kn'), 'ಗೀತಾ', s);
  for (const s of ['Puja', 'Pooja']) assert.equal(inScript(s, 'hi'), 'पूजा', s);
});
test('a name on no list is still written in her script, and readable', () => {
  assert.equal(inScript('Sudipa', 'hi'), 'सुदिपा'); assert.equal(inScript('Sudipa', 'kn'), 'ಸುದಿಪಾ');
  assert.equal(inScript('Chandrika', 'hi'), 'चंद्रिका'); assert.equal(inScript('Chandrika', 'kn'), 'ಚಂದ್ರಿಕಾ');
  for (const n of ['Zubaida', 'Xenia', 'Krishnaveni', 'Tejaswini', 'Queenie', 'Ayesha', 'Oviya', 'Ishwarya', 'Ng', 'Wahida', 'Mc', 'O', 'Hb', 'Pfoz', 'Thippamma', 'Aaradhya'])
    for (const l of ['hi', 'kn']) { const out = inScript(n, l); assert.ok(out && !WRONG[l].test(out) && !/undefined/.test(out), `${n} ${l}: ${out}`); }
});
test('short forms, possessives and mixed sentences', () => {
  assert.equal(inScript('ANM ನೋಡಿದರು', 'kn'), 'ಎಎನ್‌ಎಂ ನೋಡಿದರು'); assert.equal(inScript('ANM ने देखा', 'hi'), 'ए एन एम ने देखा');
  for (const t of ['ASHA Vaani', 'WhatsApp SMS ANM ANC PNC FHIR BP Hb kg TB ORS', 'Lakshmi: BP 150/95', 'मीना ಮೀನಾ Meena'])
    for (const l of ['hi', 'kn']) assert.doesNotMatch(inScript(t, l), WRONG[l], `${t} ${l}`);
  assert.doesNotMatch(inScript('मीना का बीपी ಪೂಜಾ', 'en'), WRONG.en);
  assert.equal(inScript('बीपी 150/95 · 2.3', 'hi'), 'बीपी 150/95 · 2.3');
});
test('names spoken in one script and shown in another', () => {
  assert.equal(inScript('मीना', 'kn'), 'ಮೀನಾ'); assert.equal(inScript('ಪೂಜಾ', 'hi'), 'पूजा');
});
test('a new patient\'s name is spoken in Hindi letters too', () => assert.doesNotMatch(toSpeech('Chandrika naya patient hai'), WRONG.hi));
test('the WhatsApp and SMS text is in one script', () => {
  const visit = { date: '2026-12-11', flags: ['bp_pregnancy', 'bleeding'], bp_systolic: 150, bp_diastolic: 95, hb: 6.2, weight_kg: 48 };
  for (const name of ['Pooja Yadav', 'Chandrika']) for (const l of ['hi', 'en', 'kn'])
    for (const kind of ['pregnant', 'newborn']) assert.doesNotMatch(referralMessage(visit, { name, ward: 1, kind }, l), WRONG[l], `${l}: ${referralMessage(visit, { name, ward: 1, kind }, l)}`);
});
test('the short forms now printed in Hindi letters are understood when said that way', () => {
  for (const said of ['एएनएम ने पूजा को देख लिया', 'ए एन एम ने पूजा को देख लिया', 'ए.एन.एम ने पूजा को देख लिया']) {
    let s = initialState();
    for (const t of ['Pooja BP 150 by 95', 'haan', 'पूजा को रेफर कर दिया', said]) s = handle(s, t, { today: '2026-12-13', lang: 'hi' }).state;
    assert.equal(s.visits.at(-1).seen, true, said);
  }
  assert.deepEqual(handle(initialState(), 'पूजा को ओआरएस दिया', { today: '2026-12-13', lang: 'hi' }).state.draft.medicines, ['ORS']);
});
test('no Hindi or Kannada line in the source has an English word in it', () => {
  for (const f of ['app.js', 'messages.js', 'symptoms.js', 'index.html']) {
    // ${...} is code, not text.
    const text = readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8').replace(/\$\{[^{}]*\}/g, '');
    const found = text.match(/[\u0904-\u0963\u0C80-\u0CFF][ “”(]+[A-Za-z]{2,}|\b[A-Za-z]{2,}[ “”)]+[\u0904-\u0963\u0C80-\u0CFF].{0,20}/g) ?? [];
    assert.deepEqual(found, [], f);
  }
});
