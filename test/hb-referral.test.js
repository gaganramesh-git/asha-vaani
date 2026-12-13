// "Hb" and "referral" the way phones really write them, in all three languages. A referral is marked done only when she says it is done.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState } from '../public/core.js';

const TODAY = '2026-12-13';
const run = (lang, lines, state = initialState()) => lines.reduce((r, t) => handle(r.state, t, { today: TODAY, lang }), { state });
const FLAGGED = { en: ['Pooja BP 150 by 95', 'yes', 'no'], hi: ['पूजा बीपी 150 बाय 95', 'हाँ', 'नहीं'], kn: ['ಪೂಜಾ ಬಿಪಿ 150 ಬೈ 95', 'ಹೌದು', 'ಇಲ್ಲ'] };
const after = (lang, t) => { const r = run(lang, [...FLAGGED[lang], t]); return { said: r.say.text, marked: Boolean(r.state.visits.find(v => v.patient_id === 'p5' || v.bp_systolic === 150)?.referred) }; };

const HB = {
  en: ['HB', 'H B', 'H.B.', 'hb level', 'haemoglobin', 'hemo globin', 'hmoglobin', 'HP', 'etch b', 'edge b', 'age b', 'H be', 'each be', 'H bee', 'aitch bee', 'HPV'].map(w => `Pooja ${w} 9.5`),
  hi: ['एचबी', 'एच बी', 'एच.बी.', 'HB', 'एच वी', 'एचपी', 'एच पी', 'हेच बी', 'हेचबी', 'ऐच बी', 'ऐचबी', 'एच भी', 'हीमोग्लोबिन', 'हिमोग्लोबिन', 'हीमोग्लोबीन', 'हेमोग्लोबिन', 'हीमो ग्लोबिन', 'हिमोग्लोबिन लेवल', 'एज बी'].map(w => `पूजा का ${w} 9.5 है`),
  kn: ['ಎಚ್‌ಬಿ', 'ಎಚ್ ಬಿ', 'ಹೆಚ್ ಬಿ', 'ಎಚ್.ಬಿ.', 'HB', 'ಎಚ್ ಪಿ', 'ಹೆಚ್ ಪಿ', 'ಎಚ್ ವಿ', 'ಎಚ್ಚ್ ಬಿ', 'ಹಿಮೋಗ್ಲೋಬಿನ್', 'ಹಿಮೋ ಗ್ಲೋಬಿನ್', 'ಹೀಮೋಗ್ಲೋಬಿನ್'].map(w => `ಪೂಜಾ ${w} 9.5`),
};
for (const [lang, lines] of Object.entries(HB)) test(`Hb is heard however the phone writes it: ${lang}`, () => {
  for (const t of lines) assert.equal(run(lang, [t]).state.draft?.hb, 9.5, t);
});
test('things that only look like Hb are not Hb', () => {
  for (const [lang, t] of [['en', 'Pooja HbA1c 6.5'], ['en', 'HPV vaccine given to Pooja'], ['en', 'Pooja HPV vaccine 9 months'], ['en', 'Pooja HP gas 14 kg'], ['en', 'Pooja age 19 BP 120 by 80'], ['hi', 'पूजा की एज 19 बीपी 120 बाय 80'], ['hi', 'पूजा एच पी 2']])
    assert.equal(run(lang, [t]).state.draft?.hb ?? null, null, t);
});
test('Hb said without a number is asked for, then filled in', () => {
  for (const [lang, t, n] of [['en', 'Pooja HB is low', '6.5'], ['en', 'Pooja HB', '6.5'], ['hi', 'पूजा का एचबी कम है', '6.5'], ['hi', 'पूजा का हिमोग्लोबिन', '6.5'], ['kn', 'ಪೂಜಾ ಎಚ್‌ಬಿ ಕಡಿಮೆ ಇದೆ', '6.5']]) {
    const asked = run(lang, [t]);
    assert.equal(asked.state.mode, 'fix', t); assert.equal(asked.state.pending, 'hb', t);
    assert.equal(run(lang, [n], asked.state).state.draft.hb, 6.5, t);
  }
});
test('Hb said first, with no name: she is asked whose it is, never told the voice was unclear', () => {
  for (const [lang, t] of [['en', 'HB'], ['en', 'HB 6.5'], ['hi', 'एचबी 6.5'], ['hi', 'एचबी'], ['kn', 'ಎಚ್‌ಬಿ 6.5']]) {
    const r = run(lang, [t]);
    assert.doesNotMatch(r.say.text, /saaf nahi/, t);
    if (/6/.test(t)) assert.equal(run(lang, [{ en: 'Pooja', hi: 'पूजा', kn: 'ಪೂಜಾ' }[lang]], r.state).state.draft?.hb, 6.5, t);
  }
});
test('Hb not taken is not asked for', () => {
  for (const [lang, t] of [['en', 'Pooja BP 120 by 80 HB not taken'], ['hi', 'पूजा बीपी 120 बाय 80 एचबी नहीं लिया'], ['kn', 'ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80 ಎಚ್‌ಬಿ ತೆಗೆದುಕೊಂಡಿಲ್ಲ']]) assert.notEqual(run(lang, [t]).state.pending, 'hb', t);
});

const DONE = {
  en: ['I referred Pooja', 'refered Pooja', 'Pooja was referred to the ANM', 'referral done for Pooja', 'Pooja referral done', 'I gave a referral to Pooja', 'made a referral for Pooja', 'I sent Pooja to the ANM', 'I sent Pooja to hospital', 'Pooja sent to ANM'],
  hi: ['पूजा को रेफर कर दिया', 'पूजा को रेफ़र कर दिया', 'पूजा को रिफर कर दिया', 'पूजा को रैफर कर दिया', 'पूजा को रेफेर किया', 'पूजा रेफर हो गई', 'पूजा का रेफरल हो गया', 'पूजा का रेफ़रल कर दिया', 'पूजा को रेफरल दे दिया', 'पूजा को एएनएम के पास भेज दिया', 'पूजा को अस्पताल भेज दिया'],
  kn: ['ಪೂಜಾ ಅವರನ್ನು ರೆಫರ್ ಮಾಡಿದೆ', 'ಪೂಜಾ ರಿಫರ್ ಮಾಡಿದೆ', 'ಪೂಜಾ ರೆಫೆರ್ ಮಾಡಿದೆ', 'ಪೂಜಾ ರೆಫರಲ್ ಆಯ್ತು', 'ಪೂಜಾ ರೆಫರಲ್ ಮಾಡಿದೆ', 'ಪೂಜಾಗೆ ರೆಫರಲ್ ಕೊಟ್ಟೆ', 'ಪೂಜಾ refer ಮಾಡಿದೆ', 'ಪೂಜಾ ಅವರನ್ನು ಎಎನ್‌ಎಂ ಬಳಿ ಕಳುಹಿಸಿದೆ', 'ಪೂಜಾ ಅವರನ್ನು ಆಸ್ಪತ್ರೆಗೆ ಕಳುಹಿಸಿದೆ'],
};
for (const [lang, lines] of Object.entries(DONE)) test(`a referral she has made is written down: ${lang}`, () => { for (const t of lines) assert.ok(after(lang, t).marked, `${t} -> ${after(lang, t).said}`); });

const LIST = {
  en: ['referral', 'referrals', 'referals', 'show referrals', 'show me the referrals', 'open referrals', 'any referrals', 'tell me the referrals', 'who is to be referred', 'who has not been referred', 'who should I refer', 'refer Pooja', 'need to refer Pooja', 'Pooja should be referred', 'Pooja needs to be referred', 'I will refer Pooja', 'I did not refer Pooja', 'Pooja not referred yet', 'should I refer Pooja'],
  hi: ['रेफरल', 'रेफ़रल', 'रेफरल दिखाओ', 'रिफरल दिखाओ', 'रेफरल बताओ', 'रेफरल लिस्ट', 'रेफरल की सूची', 'किसका रेफरल बाकी है', 'रेफरल बाकी', 'कितने रेफरल हैं', 'किसको रेफर करना है', 'किस किस को रेफर करना है', 'पूजा को रेफर करना है', 'पूजा को रेफर करूँगी', 'पूजा को रेफर नहीं किया', 'पूजा को रेफर कर दो'],
  kn: ['ರೆಫರಲ್', 'ರೆಫರಲ್ ತೋರಿಸು', 'ರಿಫರಲ್ ತೋರಿಸಿ', 'ರೆಫರಲ್ ಪಟ್ಟಿ', 'ರೆಫರಲ್ಸ್', 'ರೆಫರಲ್‌ಗಳು', 'ರೆಫರಲ್ ಹೇಳು', 'ಯಾರಿಗೆ ರೆಫರಲ್ ಬಾಕಿ ಇದೆ', 'ಯಾರನ್ನು ರೆಫರ್ ಮಾಡಬೇಕು', 'ಪೂಜಾ ಅವರನ್ನು ರೆಫರ್ ಮಾಡಬೇಕು', 'ಪೂಜಾ ಅವರನ್ನು ರೆಫರ್ ಮಾಡುತ್ತೇನೆ', 'ಪೂಜಾ ಅವರನ್ನು ರೆಫರ್ ಮಾಡಿಲ್ಲ', 'ಪೂಜಾ ಅವರನ್ನು ರೆಫರ್ ಮಾಡಿ'],
};
for (const [lang, lines] of Object.entries(LIST)) test(`asking about referrals, or one still to make, shows the list and marks nothing: ${lang}`, () => {
  for (const t of lines) { const r = after(lang, t); assert.equal(r.marked, false, `${t} was marked as done`); assert.match(r.said, /^Refer baaki: .*Pooja Yadav/, t); }
});
test('a referral for someone not on the list never marks another patient', () => {
  for (const [lang, t] of [['en', 'I referred Lakshmi'], ['en', 'I sent Lakshmi to hospital'], ['en', 'referral done for Lakshmi'], ['hi', 'लक्ष्मी को रेफर कर दिया'], ['hi', 'लक्ष्मी को अस्पताल भेज दिया'], ['hi', 'लक्ष्मी का रेफरल हो गया'], ['kn', 'ಲಕ್ಷ್ಮಿ ಅವರನ್ನು ರೆಫರ್ ಮಾಡಿದೆ'], ['kn', 'ಲಕ್ಷ್ಮಿ ರೆಫರ್ ಮಾಡಿದೆ'], ['kn', 'ಲಕ್ಷ್ಮಿ ಅವರನ್ನು ಆಸ್ಪತ್ರೆಗೆ ಕಳುಹಿಸಿದೆ']]) assert.equal(after(lang, t).marked, false, t);
});
test('sending a message or a sample is not a referral', () => {
  for (const [lang, t] of [['en', 'I sent the report to the ANM'], ['en', 'sent blood sample to hospital'], ['hi', 'पूजा का सैंपल अस्पताल भेज दिया']]) assert.equal(after(lang, t).marked, false, t);
});
test('a visit that also mentions a referral is still a visit', () => {
  for (const t of ['Pooja BP 160 by 100 needs referral', 'Pooja BP 160 by 100, referred to ANM']) assert.equal(run('en', [t]).state.draft?.bp_systolic, 160, t);
});
