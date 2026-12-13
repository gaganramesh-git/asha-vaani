// The two lists she asks for by voice, in the words people use.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState } from '../public/core.js';
import { screenText } from '../public/messages.js';

const today = '2026-12-13';
const ask = (state, text, lang = 'en') => handle(state, text, { today, lang });
const saved = ['Pooja BP 150 by 95 gave iron', 'yes', 'yes'].reduce((s, t) => ask(s, t).state, initialState());

const RISK = { en: ['high risk', 'high-risk patients', 'give me the list of high risk patients', 'tell me the high risk patients', 'give high risk patients', 'patients at risk', 'who is high risk'],
  hi: ['हाई रिस्क', 'हाई रिस्क मरीज', 'हाई रिस्क मरीजों की लिस्ट दो', 'खतरे वाले मरीज दिखाओ', 'ज्यादा खतरे वाले मरीज', 'खतरा किसको है'],
  kn: ['ಹೈ ರಿಸ್ಕ್', 'ಹೈ ರಿಸ್ಕ್ ರೋಗಿಗಳ ಪಟ್ಟಿ', 'ಅಪಾಯದ ರೋಗಿಗಳ ಪಟ್ಟಿ ಕೊಡಿ', 'ಹೆಚ್ಚು ಅಪಾಯದ ರೋಗಿಗಳು', 'ಯಾರಿಗೆ ಅಪಾಯ ಇದೆ'] };
const DONE = { en: ['visits done', 'visit done', 'give me the visits done list', 'list of visits done', 'show completed visits', 'who have I visited', 'which visits are done'],
  hi: ['हो चुकी विजिट दिखाओ', 'पूरी हुई विजिट की लिस्ट', 'विजिट डन लिस्ट', 'हो चुकी विजिट'],
  kn: ['ಮುಗಿದ ಭೇಟಿಗಳ ಪಟ್ಟಿ', 'ಮುಗಿದ ಭೇಟಿಗಳನ್ನು ತೋರಿಸಿ', 'ಆದ ಭೇಟಿಗಳು'] };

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
