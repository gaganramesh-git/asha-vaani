// Questions can be asked at any point, in many ways, in all three languages; an open visit carries on afterwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState, sampleVisits } from '../public/core.js';
import { screenText } from '../public/messages.js';

const TODAY = '2026-12-11';
const demo = () => ({ ...initialState(), visits: sampleVisits(TODAY) }); // Meena 3 days late, Kamla tomorrow, Pooja referral waiting
const say = (state, t, lang = 'hi') => handle(state, t, { today: TODAY, lang });
const run = (lang, ...turns) => turns.reduce((r, t) => say(r.state, t, lang), { state: demo() });

const ASK = {
  tomorrow: { expect: /Kamla Devi/, phrases: [['en', 'whom do I add tomorrow'], ['en', 'who should I go to tomorrow'], ['en', "tomorrow's list"], ['en', 'what do I have tomorrow'],
    ['hi', 'kal kisko dekhna hai'], ['hi', 'kal kahan jaana hai'], ['hi', 'kal ki list'], ['hi', 'कल किसके घर जाना है'], ['kn', 'ನಾಳೆ ಯಾರನ್ನು ನೋಡಬೇಕು'], ['kn', 'ನಾಳೆ ಯಾರ ಮನೆಗೆ ಹೋಗಬೇಕು']] },
  today: { expect: /Meena.*3 din/, phrases: [['en', 'who do I visit today'], ['en', "today's visits"], ['hi', 'aaj kiske paas jaana hai'], ['hi', 'आज किसके घर जाना है'], ['kn', 'ಇಂದು ಯಾರ ಮನೆಗೆ ಹೋಗಬೇಕು']] },
  overdue: { expect: /Meena.*3 din/, phrases: [['en', 'who did I miss'], ['en', 'who is overdue'], ['hi', 'kaun reh gaya'], ['hi', 'kiska visit baaki hai'], ['kn', 'ಯಾರು ಬಾಕಿ ಇದ್ದಾರೆ']] },
  month: { expect: /^Is mahine/, phrases: [['en', 'how many visits did I do'], ['en', 'my count this month'], ['hi', 'kitne visit hue'], ['hi', 'is mahine kitna kaam hua'], ['kn', 'ಈ ತಿಂಗಳು ಎಷ್ಟು ಭೇಟಿ']] },
  referrals: { expect: /Pooja Yadav/, phrases: [['en', 'which referrals are pending'], ['en', 'who needs a referral'], ['hi', 'kitne refer baaki hain'], ['hi', 'kiska referral baaki hai'], ['kn', 'ಯಾರಿಗೆ ರೆಫರಲ್ ಬಾಕಿ ಇದೆ']] },
};

test('every question is understood in many ways, in Hindi, English and Kannada', () => {
  for (const [kind, { expect, phrases }] of Object.entries(ASK)) {
    for (const [lang, t] of phrases) {
      const r = say(demo(), t, lang);
      assert.match(r.say.text, expect, `${kind} | ${lang}: ${t} -> ${r.say.text}`);
      assert.equal(r.state.visits.length, demo().visits.length, `${t}: nothing saved`);
    }
  }
});

test('a question in the middle of a visit is answered, and the visit carries on exactly where it was', () => {
  const points = {
    readback: ['Pooja BP 120 by 80'],
    fix: ['Pooja BP by 90'],
    pick: ['Sunita BP 120 by 80'],
    ask_missing: ['Pooja ko iron diya'],
    new_ward: ['Geeta Devi BP 120 by 80', 'haan'],
    need_info: ['Pooja'],
  };
  for (const [mode, start] of Object.entries(points)) {
    for (const [kind, { expect, phrases }] of Object.entries(ASK)) {
      const [lang, t] = phrases[0];
      const before = run('hi', ...start);
      assert.equal(before.state.mode, mode, `setup ${mode}`);
      const r = say(before.state, t, lang);
      assert.match(r.say.text, expect, `${mode} + ${kind}: ${t}`);
      assert.deepEqual([r.state.mode, r.state.draft, r.state.pending], [before.state.mode, before.state.draft, before.state.pending], `${mode} + ${kind}: the visit is untouched`);
      assert.equal(r.show.resume, before.say.text, `${mode} + ${kind}: the open question is repeated`);
    }
  }
  // ...and the visit can then be finished normally.
  const done = ['Pooja BP 120 by 80', 'kal kiske paas jaana hai', 'haan'].reduce((r, t) => say(r.state, t), { state: demo() });
  assert.equal(done.state.visits.length, demo().visits.length + 1);
});

test('the screen shows the answer and then the open visit\'s question, in each language', () => {
  const open = run('hi', 'Pooja BP 120 by 80');
  for (const lang of ['hi', 'en', 'kn']) {
    const r = say(open.state, lang === 'kn' ? 'ನಾಳೆ ಯಾರ ಮನೆಗೆ ಹೋಗಬೇಕು' : 'who do I visit tomorrow', lang);
    const resume = screenText(r.show.resume, r.state, { lang });
    assert.match(resume, lang === 'hi' ? /बीपी/ : lang === 'en' ? /BP/ : /ಬಿಪಿ/, `${lang}: ${resume}`);
  }
});

test('a visit sentence that mentions tomorrow or today is still a visit', () => {
  for (const t of ['Pooja ko kal dobara jaana hai, BP 120 by 80', 'Pooja BP 120 by 80, next visit tomorrow', 'aaj Pooja ka BP 120 by 80 tha', 'Pooja ka referral kal karna hai, BP 150 by 95']) {
    assert.equal(say(demo(), t).state.draft?.patient_id, 'p5', t);
  }
});

test('the monthly report opens by voice, in any language mode and at any point', () => {
  const ask = [['kn', 'ನನ್ನ ಮಂತ್ಲಿ ರಿಪೋರ್ಟ್ ರೆಡಿ ಮಾಡು'], ['kn', 'nanna monthly report ready maadu'], ['en', 'nanna montly report ready maadu'], ['hi', 'nanna monthly report ready maadu'], ['kn', 'ನನ್ನ ತಿಂಗಳ ವರದಿ ತೋರಿಸು'], ['kn', 'ವರದಿ'],
    ['en', 'show my monthly report'], ['en', 'monthly report'], ['en', 'get my report ready'], ['en', 'open the claim sheet'],
    ['hi', 'meri monthly report dikhao'], ['hi', 'mahine ki report banao'], ['hi', 'मेरी मंथली रिपोर्ट तैयार करो'], ['hi', 'महीने की रिपोर्ट'], ['hi', 'claim sheet dikhao']];
  for (const [lang, t] of ask) {
    const r = handle(demo(), t, { today: TODAY, lang, confidence: 0.9 });
    assert.equal(r.show.report, true, `${lang}: ${t} -> ${r.say.text}`);
    assert.match(r.say.text, /4 visit, 2 /);
    const line = screenText(r.say.text, r.state, { lang });
    assert.match(line, { hi: /रिपोर्ट/, en: /monthly report is ready/i, kn: /ವರದಿ/ }[lang], line);
    const open = say(run('hi', 'Pooja BP 120 by 80').state, t, lang);
    assert.deepEqual([open.show.report, open.state.mode, open.state.draft.bp_systolic], [true, 'readback', 120], `mid-visit: ${t}`);
  }
  // A lab report is not the monthly report, and a visit stays a visit.
  for (const t of ['Pooja ki blood report aayi, Hb 9', 'Pooja report BP 120 by 80']) assert.equal(say(demo(), t).state.draft?.patient_id, 'p5', t);
  assert.notEqual(say(demo(), 'lab report nahi aayi').show.report, true);
});
