// The two lists she asks for by voice, in the words people use.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState } from '../public/core.js';
import { screenText } from '../public/messages.js';

const today = '2026-12-13';
const ask = (state, text, lang = 'en') => handle(state, text, { today, lang });
const saved = ['Pooja BP 150 by 95 gave iron', 'yes', 'yes'].reduce((s, t) => ask(s, t).state, initialState());

const RISK = { en: ['high risk', 'high-risk patients', 'give me the list of high risk patients', 'tell me the high risk patients', 'give high risk patients', 'patients at risk', 'who is high risk'],
  hi: ['हाई रिस्क', 'हाई रिस्क मरीज', 'हाई रिस्क मरीजों की लिस्ट दो', 'खतरे वाले मरीज दिखाओ', 'ज्यादा खतरे वाले मरीज', 'खतरा किसको है', 'हाई रिस्क पेशेंट', 'हाई रिस्क वाली महिलाएं', 'जोखिम वाले मरीज', 'हाई रिस्क गर्भवती महिलाएं दिखाओ', 'खतरे में कौन है'],
  kn: ['ಹೈ ರಿಸ್ಕ್', 'ಹೈ ರಿಸ್ಕ್ ರೋಗಿಗಳ ಪಟ್ಟಿ', 'ಅಪಾಯದ ರೋಗಿಗಳ ಪಟ್ಟಿ ಕೊಡಿ', 'ಹೆಚ್ಚು ಅಪಾಯದ ರೋಗಿಗಳು', 'ಯಾರಿಗೆ ಅಪಾಯ ಇದೆ', 'ಹೈ ರಿಸ್ಕ್ ಪೇಷಂಟ್', 'ಹೈರಿಸ್ಕ್ ರೋಗಿಗಳು', 'ಅಪಾಯದ ಗರ್ಭಿಣಿಯರನ್ನು ತೋರಿಸಿ', 'ಅಪಾಯದಲ್ಲಿ ಯಾರಿದ್ದಾರೆ', 'ಗಂಭೀರ ರೋಗಿಗಳ ಪಟ್ಟಿ'] };
const DONE = { en: ['visits done', 'visit done', 'give me the visits done list', 'list of visits done', 'show completed visits', 'who have I visited', 'which visits are done'],
  hi: ['हो चुकी विजिट दिखाओ', 'पूरी हुई विजिट की लिस्ट', 'विजिट डन लिस्ट', 'हो चुकी विजिट', 'पिछली विजिट', 'कौन सी विजिट हो गई', 'की हुई विजिट दिखाओ', 'मैंने किसकी विजिट की', 'मैं किसके घर गई थी', 'विजिट की लिस्ट दो'],
  kn: ['ಮುಗಿದ ಭೇಟಿಗಳ ಪಟ್ಟಿ', 'ಮುಗಿದ ಭೇಟಿಗಳನ್ನು ತೋರಿಸಿ', 'ಆದ ಭೇಟಿಗಳು', 'ಮುಗಿದ ಭೇಟಿ ತೋರಿಸು', 'ಮುಗಿಸಿದ ಭೇಟಿಗಳು', 'ಮಾಡಿದ ಭೇಟಿಗಳು', 'ಹಿಂದಿನ ಭೇಟಿಗಳನ್ನು ತೋರಿಸಿ', 'ಯಾವ ಭೇಟಿ ಮುಗಿದಿದೆ', 'ಭೇಟಿಗಳ ಪಟ್ಟಿ ಕೊಡಿ'] };

for (const [lang, all] of Object.entries(RISK)) for (const text of all) test(`high risk, ${lang}: ${text}`, () => assert.match(ask(saved, text, lang).say.text, /^Zyada khatra: Pooja/));
for (const [lang, all] of Object.entries(DONE)) for (const text of all) test(`visits done, ${lang}: ${text}`, () => assert.match(ask(saved, text, lang).say.text, /^Ho chuki visit 1: Pooja Yadav, ward 1\.$/));

test('visits done today, and none yet', () => {
  const earlier = structuredClone(saved);
  earlier.visits[0].date = '2026-12-01';
  assert.equal(ask(saved, 'visits done today').say.text, 'Aaj ho chuki visit 1: Pooja Yadav, ward 1.');
  assert.equal(ask(earlier, 'who did I visit today').say.text, 'Aaj ho chuki visit 0.');
});
test('a visit, a plan or a missed visit is not taken for a list', () => {
  for (const text of ['Pooja is high risk', 'Pooja visit done', 'Geeta visit done', 'Pooja high risk BP 160 by 110', 'पूजा हाई रिस्क मरीज है', 'visit not done', 'visits done this month', 'no danger signs'])
    assert.doesNotMatch(ask(saved, text, /[a-z]/.test(text) ? 'en' : 'hi').say.text, /^(Zyada khatra|Ho chuki|Aaj ho chuki)/, text);
});
test('the open visit stays open while a list is read', () => {
  const open = ask(saved, 'Sunita Devi ward 4 BP 120 by 80').state;
  assert.equal(ask(open, 'visits done').state.mode, open.mode);
});
test('each language gets its own words', () => {
  const r = ask(saved, 'visits done');
  const shown = lang => screenText(r.say.text, r.state, { patient: null, lang });
  assert.equal(shown('en'), 'Visits done: 1. Pooja Yadav (ward 1)');
  assert.match(shown('hi'), /^हो चुकी विज़िट: 1। पूजा यादव/);
  assert.match(shown('kn'), /^ಮುಗಿದ ಭೇಟಿಗಳು: 1\. ಪೂಜಾ ಯಾದವ್/);
});
test('today, in Hindi and Kannada', () => {
  for (const [text, lang] of [['आज किसके घर गई थी', 'hi'], ['आज की हुई विजिट', 'hi'], ['ಇಂದು ಮುಗಿದ ಭೇಟಿಗಳು', 'kn'], ['ಇವತ್ತು ಮುಗಿದ ಭೇಟಿಗಳು', 'kn'], ['ಇಂದು ಯಾರ ಮನೆಗೆ ಹೋಗಿದ್ದೆ', 'kn']])
    assert.match(ask(saved, text, lang).say.text, /^Aaj ho chuki visit 1/, text);
});
test('Hindi and Kannada sentences that are not these lists', () => {
  for (const [text, lang] of [['गीता की विजिट हो गई', 'hi'], ['सीता की विजिट हुई', 'hi'], ['बाकी विजिट की लिस्ट', 'hi'], ['आज किसके घर जाना है', 'hi'], ['विजिट नहीं हुई', 'hi'], ['इस महीने कितनी विजिट हुई', 'hi'], ['पूजा हाई रिस्क गर्भवती है', 'hi'], ['मीना की पिछली विजिट में बीपी 160 बाय 110 था', 'hi'],
    ['ಪೂಜಾ ಹೈ ರಿಸ್ಕ್', 'kn'], ['ಗೀತಾ ಭೇಟಿ ಮುಗಿದಿದೆ', 'kn'], ['ಬಾಕಿ ಭೇಟಿಗಳ ಪಟ್ಟಿ', 'kn'], ['ಭೇಟಿ ಆಗಿಲ್ಲ', 'kn'], ['ಇಂದು ಯಾರ ಮನೆಗೆ ಹೋಗಬೇಕು', 'kn'], ['ಈ ತಿಂಗಳು ಎಷ್ಟು ಭೇಟಿ', 'kn']])
    assert.doesNotMatch(ask(saved, text, lang).say.text, /^(Zyada khatra|Ho chuki|Aaj ho chuki)/, text);
});
test('"start" in Hindi and Kannada', async () => {
  const { startPhrase } = await import('../public/speech.js');
  for (const text of ['शुरू', 'शुरू करो', 'शुरू हो जाओ', 'आरंभ', 'स्टार्ट करो', 'ಶುರು', 'ಶುರುಮಾಡಿ', 'ಶುರು ಮಾಡೋಣ', 'ಸ್ಟಾರ್ಟ್ ಮಾಡಿ', 'ಪ್ರಾರಂಭಿಸಿ']) assert.equal(startPhrase(text), '', text);
});
