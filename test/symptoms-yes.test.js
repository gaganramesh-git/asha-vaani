// Found while using the app: "referrals" heard as "reference", "yes" needed twice, and "symptoms" was not understood.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState, restore, highRisk, finishedAnswer } from '../public/core.js';
import { findSymptoms, SYMPTOMS } from '../public/symptoms.js';
import { normalise } from '../public/language.js';
import { screenText, spokenEnglish, spokenKannada, referralMessage } from '../public/messages.js';

const ctx = lang => ({ today: '2026-12-13', lang });
const talk = (lang, said, state = initialState()) => said.reduce((r, t) => handle(r.state, t, ctx(lang)), { state });
const shown = (r, lang) => screenText(r.say.text, r.state, { lang, patient: r.show.patient, saved: r.show.saved, monthCount: 1, show: r.show });

test('"reference" and its spellings are heard as "referrals"', () => {
  for (const [lang, said] of [['en', 'reference'], ['en', 'references'], ['en', 'show references'], ['en', 'refrence'], ['hi', 'रेफरेंस'], ['hi', 'रेफ़रेंसेस'], ['kn', 'ರೆಫರೆನ್ಸ್']])
    assert.match(handle(initialState(), said, ctx(lang)).say.text, /referral/i, said);
  const open = talk('en', ['Pooja BP 150 by 95', 'yes']);
  assert.equal(talk('en', ['reference done for Pooja'], open.state).state.visits.at(-1).referred, true);
  assert.doesNotMatch(normalise('difference', 'en'), /refer/);
});

test('a plain yes is a finished answer only where yes or no was asked', () => {
  const ask = talk('en', ['Pooja BP 120 by 80']).state;
  for (const [t, lang] of [['yes', 'en'], ['haan', 'hi'], ['हाँ', 'hi'], ['ಹೌದು', 'kn'], ['yes yes', 'en']]) assert.equal(finishedAnswer(ask, t, lang), true, t);
  for (const t of ['no', 'yes but the upper was 140', 'yes 140', '']) assert.equal(finishedAnswer(ask, t, 'en'), false, t);
  assert.equal(finishedAnswer(talk('en', ['Pooja iron tablets given']).state, 'yes', 'en'), false, '"Was BP taken?" "yes… 120 by 80"');
  assert.equal(finishedAnswer(initialState(), 'yes', 'en'), false);
});

test('a quiet yes is accepted as the answer to a yes or no question; quiet numbers and noise are not', () => {
  const ask = talk('en', ['Pooja BP 120 by 80']).state;
  assert.equal(handle(ask, 'yes', { ...ctx('en'), confidence: 0.45 }).show.saved, true);
  assert.notEqual(handle(ask, 'yes', { ...ctx('en'), confidence: 0.2 }).show.saved, true);
  assert.equal(handle(ask, 'upper 160', { ...ctx('en'), confidence: 0.45 }).state.draft.bp_systolic, 120);
});

const FLOWS = {
  en: ['Pooja has symptoms', 'pale skin and weakness', 'not taken', 'yes'],
  hi: ['पूजा को लक्षण हैं', 'चेहरा सफेद पड़ गया और कमजोरी', 'नहीं लिया', 'हाँ'],
  kn: ['ಪೂಜಾಗೆ ಲಕ್ಷಣ ಇದೆ', 'ಚರ್ಮ ಬಿಳಿಚಿದೆ ಸುಸ್ತು', 'ತೆಗೆದುಕೊಂಡಿಲ್ಲ', 'ಹೌದು'],
};
test('"symptoms": asks which, notes them, reads them back, then asks about the ANM; in every language', () => {
  for (const [lang, said] of Object.entries(FLOWS)) {
    const steps = []; let state = initialState();
    for (const t of said) { const r = handle(state, t, ctx(lang)); steps.push(r); state = r.state; }
    assert.equal(steps[0].state.mode, 'ask_symptoms', lang);
    assert.deepEqual(steps[1].state.draft.symptoms, ['pale', 'weakness'], lang);
    assert.match(shown(steps[2], lang), { en: /^Saved.*\nRefer to the ANM\?/, hi: /एएनएम को रेफ़र करें\?/, kn: /ಎಎನ್‌ಎಂಗೆ ರೆಫರ್ ಮಾಡಲೇ\?/ }[lang]);
    assert.equal(steps[2].state.visits.at(-1).referred, false, 'nothing is marked before her yes');
    assert.equal(state.visits.at(-1).referred, true, lang);
    assert.equal(highRisk(state)[0].status, 'anm', lang);
    const wrong = { en: /[ऀ-೿]/, hi: /[A-Za-z]/, kn: /[A-Za-zऄ-ॣ]/ }[lang];
    for (const r of steps) assert.doesNotMatch(shown(r, lang), wrong);
    assert.match(referralMessage(state.visits.at(-1), state.patients.find(p => p.name.startsWith('Pooja')), lang), { en: /Symptoms: pale skin, weakness/, hi: /लक्षण: /, kn: /ಲಕ್ಷಣಗಳು: / }[lang]);
  }
});

test('"symptoms" on its own asks who, then which; it is never taken for a name', () => {
  for (const [lang, t] of [['en', 'symptoms'], ['hi', 'लक्षण'], ['hi', 'सिम्टम्स'], ['kn', 'ಲಕ್ಷಣಗಳು'], ['kn', 'ರೋಗಲಕ್ಷಣ'], ['en', 'disease']]) {
    const r = handle(initialState(), t, ctx(lang));
    assert.equal(r.state.mode, 'need_name', t);
    assert.equal(handle(r.state, 'Pooja', ctx(lang)).state.mode, 'ask_symptoms', t);
  }
  for (const t of ['fever', 'itching', 'khansi']) assert.equal(handle(initialState(), t, ctx('en')).state.mode, 'need_name', t);
});

test('"symptoms" in the middle of a visit: asked, and the question it interrupted comes back', () => {
  const r = talk('en', ['Pooja iron tablets given', 'symptoms', 'itching']);
  assert.deepEqual([r.state.draft.symptoms, r.state.mode, r.state.pending], [['itching'], 'ask_missing', 'bp']);
  const s = talk('en', ['Pooja BP 120 by 80', 'symptoms', 'dizzy', 'yes', 'yes']);
  assert.deepEqual([s.state.visits[0].symptoms, s.state.visits[0].flags, s.state.visits[0].referred], [['dizzy'], ['dizzy'], true]);
});

test('a symptom or disease not on the list is noted in her own words, and can be replaced', () => {
  const r = talk('en', ['Meena has symptoms', 'she has malaria']);
  assert.deepEqual(r.state.draft.symptoms, ['malaria']);
  assert.match(r.say.text, /malaria.*Sahi hai\?$/);
  assert.match(spokenEnglish(r.say.text, r.state, { patient: r.show.patient, show: r.show }), /Symptoms: malaria/);
  const changed = talk('en', ['no', 'symptoms', 'typhoid'], r.state);
  assert.deepEqual(changed.state.draft.symptoms, ['typhoid']);
  const done = talk('en', ['yes', 'yes'], changed.state);
  assert.equal(done.state.visits[0].referred, true);
  for (const lang of ['hi', 'kn']) assert.doesNotMatch(shown(handle(done.state, 'who is high risk', ctx(lang)), lang), /[A-Za-z]/);
  assert.equal(JSON.stringify(restore(JSON.parse(JSON.stringify(talk('en', ['Meena has symptoms']).state))).mode), '"ask_symptoms"');
});

test('no symptoms, or a no to the ANM, marks nothing', () => {
  const none = talk('en', ['Pooja BP 120 by 80', 'symptoms', 'no']);
  assert.deepEqual([none.state.draft.symptoms, none.state.mode], [[], 'readback']);
  for (const [t, lang] of [['nothing', 'en'], ['none', 'en'], ['कुछ नहीं', 'hi'], ['कुछ भी नहीं', 'hi'], ['ಏನೂ ಇಲ್ಲ', 'kn']]) {
    const r = talk(lang, ['Pooja BP 120 by 80', 'symptoms', t]);
    assert.deepEqual([r.state.draft.symptoms, r.state.mode], [[], 'readback'], t);
  }
  for (const t of ['Pooja has no symptoms, BP 120 by 80', 'Pooja BP 120 by 80, koi lakshan nahi']) assert.notEqual(talk('en', [t]).state.mode, 'ask_symptoms', t);
  const no = talk('en', ['Pooja BP 120 by 80 cough', 'yes', 'no']);
  assert.equal(no.state.visits[0].referred, false);
  const danger = talk('en', ['Pooja BP 120 by 80 bleeding', 'yes', 'no']);
  assert.equal(highRisk(danger.state)[0].status, 'refer', 'a danger sign stays on the list after a no');
  for (const t of ['refer', 'yes refer to ANM', 'refer karo', 'referral', 'referred']) assert.equal(talk('en', ['Pooja BP 120 by 80 cough', 'yes', t]).state.visits[0].referred, true, t);
});

test('the warning is spoken before the question about the ANM', () => {
  for (const [lang, speak, q] of [['en', spokenEnglish, /Warning.*Refer to the ANM\?$/], ['kn', spokenKannada, /ಎಚ್ಚರಿಕೆ.*ಮಾಡಲೇ\?$/]]) {
    const r = talk(lang, ['Pooja BP 120 by 80 bleeding', 'yes']);
    assert.match(speak(r.say.text, r.state, { patient: r.show.patient, saved: true, monthCount: 1, show: r.show }), q);
  }
});

test('the added symptoms are heard in Hindi, English and Kannada', () => {
  const SAID = {
    yellow: ['yellow skin', 'पीली त्वचा', 'त्वचा पीली', 'ಚರ್ಮ ಹಳದಿ'],
    pale: ['pale skin', 'she looks pale', 'चेहरा सफेद पड़ गया', 'पेल स्किन', 'ಚರ್ಮ ಬಿಳಿಚಿದೆ'], anaemia: ['anemia', 'खून की कमी', 'ರಕ್ತಹೀನತೆ'], diarrhoea: ['loose motions', 'दस्त', 'लूज मोशन', 'ಭೇದಿ'],
    itching: ['itching', 'rashes', 'खुजली और दाने', 'ತುರಿಕೆ'], back_pain: ['back pain', 'कमर दर्द', 'ಬೆನ್ನು ನೋವು'], body_pain: ['body pain', 'बदन दर्द', 'जोड़ों में दर्द', 'ಮೈ ಕೈ ನೋವು'],
    weakness: ['weakness', 'feeling tired', 'कमजोरी', 'थकान', 'ಸುಸ್ತು'], chest_pain: ['chest pain', 'सीने में दर्द', 'ಎದೆ ನೋವು'], burning_urine: ['burning urination', 'पेशाब में जलन', 'ಮೂತ್ರ ಉರಿ'],
    no_appetite: ['no appetite', 'भूख नहीं लगती', 'ಹಸಿವು ಇಲ್ಲ'], weight_loss: ['weight loss', 'वजन कम हो रहा है'], night_sweats: ['night sweats', 'रात को पसीना', 'ರಾತ್ರಿ ಬೆವರು'], common_cold: ['runny nose', 'जुकाम', 'ನೆಗಡಿ'],
  };
  for (const [key, list] of Object.entries(SAID)) for (const t of list) {
    const lang = /[ಀ-೿]/.test(t) ? 'kn' : /[ऀ-ॿ]/.test(t) ? 'hi' : 'en';
    assert.deepEqual(findSymptoms(normalise(t, lang)).found, [key], `${t} -> ${normalise(t, lang)}`);
  }
  for (const key of Object.keys(SAID)) for (const l of ['roman', 'hi', 'en', 'kn']) assert.ok(SYMPTOMS[key][l], `${key} ${l}`);
  assert.deepEqual(findSymptoms('rekha ka baby vajan kam hai 2.2 kilo').found, []);
  assert.deepEqual(findSymptoms('no itching or weakness').found, []);
});

test('what was noted is always heard before "is it right?", Kannada too', () => {
  const r = talk('kn', ['Meena ge lakshana ide', 'malaria']);
  assert.match(spokenKannada(r.say.text, r.state, { patient: r.show.patient, show: r.show }), /^ಲಕ್ಷಣಗಳು: ಮ.*ಸರಿಯೇ\?$/);
  assert.deepEqual(talk('hi', ['पूजा को लक्षण हैं', 'मलेरिया हो गया है']).state.draft.symptoms, ['maleriya'].map(x => normalise('मलेरिया', 'hi')));
});

test('Kannada: a "no" to one symptom does not hide the next one', () => {
  for (const [t, found, denied] of [['ಜ್ವರ ಇಲ್ಲ ರಕ್ತಸ್ರಾವ ಇದೆ', ['bleeding'], ['fever']], ['ಜ್ವರ ಇಲ್ಲ ಸುಸ್ತು ಇದೆ', ['weakness'], ['fever']], ['ಜ್ವರ ಇಲ್ಲ ಕೆಮ್ಮು ಇಲ್ಲ', [], ['fever', 'cough']]])
    assert.deepEqual(findSymptoms(normalise(t, 'kn')), { found, denied }, t);
});
