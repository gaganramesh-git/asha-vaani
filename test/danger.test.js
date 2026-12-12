// What a mentor found by talking freely: danger symptoms, spoken dates, the mother's reading, the wrong patient, "help".
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState, restore, sampleVisits, highRisk } from '../public/core.js';
import { screenText, spokenEnglish, spokenKannada, referralMessage } from '../public/messages.js';
import { toFhir } from '../public/fhir.js';

const TODAY = '2026-12-12'; // a Saturday
const step = (state, t, lang = 'hi') => handle(state, t, { today: TODAY, lang, confidence: 0.9 });
const run = (lang, ...turns) => turns.reduce((r, t) => step(r.state, t, lang), { state: initialState() });
const SCRIPT = { hi: /[ऀ-ॿ]/, en: /^[^ऀ-෿]*$/, kn: /[ಀ-೿]/ };

test('danger symptoms are flagged, read back and saved', () => {
  for (const [lang, t, flag] of [
    ['en', 'Pooja Yadav BP 120 by 80 and she is bleeding heavily', 'bleeding'], ['en', 'Pooja is bleeding', 'bleeding'],
    ['hi', 'Pooja ko khoon aa raha hai, BP 120 by 80', 'bleeding'], ['hi', 'पूजा को ब्लीडिंग हो रही है', 'bleeding'], ['hi', 'पूजा को खून आ रहा है', 'bleeding'],
    ['kn', 'ಪೂಜಾ ಅವರಿಗೆ ರಕ್ತಸ್ರಾವ ಆಗುತ್ತಿದೆ', 'bleeding'], ['hi', 'Pooja ki bleeding nahi ruk rahi', 'bleeding'],
    ['en', 'Pooja had fits yesterday', 'fits'], ['en', 'Pooja BP 120 by 80 and had a fit today', 'fits'], ['hi', 'Pooja ko daura pada', 'fits'], ['hi', 'पूजा को दौरे पड़े', 'fits'], ['kn', 'ಪೂಜಾಗೆ ಫಿಟ್ಸ್ ಬಂತು', 'fits'],
    ['en', 'Pooja has a severe headache', 'headache'], ['hi', 'Pooja ko tez sir dard hai', 'headache'], ['kn', 'ಪೂಜಾ ಅವರಿಗೆ ತಲೆನೋವು ಇದೆ', 'headache'],
    ['en', 'Pooja has blurred vision', 'vision'], ['hi', 'Pooja ko dhundhla dikh raha hai', 'vision'],
    ['en', 'Pooja has swelling on her face', 'swelling_face'], ['hi', 'Pooja ke chehre par sujan hai', 'swelling_face'],
    ['hi', 'Pooja ko bukhar hai 102', 'fever'], ['en', 'Pooja temperature 102', 'fever'], ['kn', 'ಪೂಜಾ ಅವರಿಗೆ ಜ್ವರ ಇದೆ', 'fever'],
    ['hi', 'Pooja ke pet mein dard hai', 'belly_pain'], ['en', 'Pooja has severe stomach pain', 'belly_pain'],
    ['en', 'Pooja has trouble breathing', 'breathing'], ['hi', 'Pooja ko saans lene mein dikkat hai', 'breathing'],
    ['en', 'Pooja BP 120 by 80 baby is moving less', 'moves_less'], ['hi', 'Pooja ka baby hil nahi raha', 'moves_less'],
    ['en', "Pooja's water broke", 'water_broke'], ['en', 'Pooja fainted today', 'unconscious'], ['hi', 'Pooja behosh ho gayi', 'unconscious'],
    ['hi', 'Rekha ka baby doodh nahi pee raha', 'not_feeding'], ['en', "Rekha's baby is not feeding", 'not_feeding'], ['kn', 'ರೇಖಾ ಮಗು ಹಾಲು ಕುಡಿಯುತ್ತಿಲ್ಲ', 'not_feeding'],
    ['hi', 'रेखा का बच्चा दूध नहीं पी रहा', 'not_feeding'], ['hi', 'Rekha ke baby ka sharir thanda hai', 'cold'], ['en', "Rekha's baby feels cold", 'cold'],
    ['en', "Rekha's baby has fast breathing", 'breathing'], ['hi', 'पूजा को सिर में दर्द और चक्कर', 'headache'], ['hi', 'Pooja ko chakkar aa raha hai', 'dizzy'], ['en', "Rekha's baby has yellow skin", 'yellow'],
    ['hi', 'Meena ko khansi mein khoon aaya', 'coughing_blood'], ['en', 'Meena is coughing blood', 'coughing_blood'],
  ]) {
    const r = run(lang, t);
    assert.ok(r.show.flags.includes(flag), `${t} -> ${r.show.flags} | ${r.say.text}`);
    assert.ok(r.state.draft?.patient_id, `${t}: no patient`);
    const line = { hi: r.say.text, en: spokenEnglish(r.say.text, r.state, { patient: r.show.patient }), kn: spokenKannada(r.say.text, r.state, { patient: r.show.patient }) }[lang];
    assert.match(line, { hi: /Dhyan dijiye/, en: /Warning/, kn: /ಎಚ್ಚರಿಕೆ/ }[lang], `${t}: warning not spoken: ${line}`);
    const shown = screenText(r.say.text, r.state, { lang, patient: r.show.patient });
    assert.match(shown, SCRIPT[lang], shown);
    if (lang === 'hi') assert.doesNotMatch(shown, /[A-Za-z]{4,}/, shown);
  }
});

test('several newborn danger signs in one sentence are all saved, on the baby', () => {
  const r = run('hi', 'Rekha ka baby ko tez bukhar hai aur doodh nahi pee raha, vajan 2.9', 'haan');
  assert.deepEqual([r.state.visits[0].patient_id, r.state.visits[0].weight_kg, [...r.state.visits[0].flags].sort()], ['p3', 2.9, ['fever', 'not_feeding']]);
  assert.match(r.say.text, /Dhyan dijiye/);
});

test('no false alarm: denied, conditional, a relative, or other uses of the words', () => {
  for (const [lang, t] of [['en', 'Pooja BP 120 by 80, no bleeding'], ['en', 'Pooja BP 120 by 80, no fever, bleeding or fits'], ['en', 'Pooja BP 120 by 80, she is not bleeding'],
    ['hi', 'Pooja ka BP 120 by 80, bleeding nahi hai'], ['hi', 'Pooja ka BP 120 by 80, bukhar nahi hai'], ['hi', 'Pooja ka BP 120 by 80, koi bleeding nahi'], ['kn', 'ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80 ಜ್ವರ ಇಲ್ಲ'],
    ['en', 'Pooja BP 120 by 80, I told her to come if there is bleeding'], ['hi', 'Pooja BP 120 by 80, agar bleeding ho to bulana'], ['en', 'Pooja BP 120 by 80, her husband has fever'],
    ['en', 'Pooja blood pressure 120 by 80'], ['en', 'Pooja BP 120 by 80, blood test done'], ['hi', 'Pooja ke ghar daura kiya, BP 120 by 80'], ['en', 'Pooja is fit and fine, BP 120 by 80'],
    ['hi', 'Pooja ko na bukhar hai na bleeding, BP 120 by 80'], ['en', 'Pooja fits well in the programme, BP 120 by 80'], ['hi', 'Pooja ko ulti ho rahi hai, BP 120 by 80'],
    ['en', 'Pooja BP 120 by 80, mild headache'], ['en', 'Pooja BP 120 by 80, temperature 98'], ['hi', 'Pooja ka BP 120 by 80, pair mein sujan']]) {
    const r = run(lang, t);
    assert.deepEqual([r.show.flags, r.state.draft.bp_systolic], [[], 120], `${t} -> ${r.show.flags} | ${r.say.text}`);
  }
});

test('a symptom can be added or taken back by voice before saving, and is not lost while another question is open', () => {
  const added = run('hi', 'Pooja ka BP 120 by 80', 'bleeding bhi ho rahi hai');
  assert.deepEqual(added.show.flags, ['bleeding']);
  assert.deepEqual(step(added.state, 'bleeding nahi hai').show.flags, []);
  assert.deepEqual(run('hi', 'Pooja ko goli di', 'bleeding ho rahi hai').show.flags, ['bleeding']);
  assert.equal(run('hi', 'Pooja ko goli di', 'bleeding ho rahi hai').state.pending, 'bp', 'BP is still asked');
  assert.deepEqual(run('en', 'Geeta is bleeding', 'yes').show.flags, ['bleeding']);
});

test('a symptom reaches the high-risk list, the ANM message and the export, in every language', () => {
  const s = run('hi', 'Pooja ka BP 120 by 80, bleeding ho rahi hai', 'haan').state;
  assert.deepEqual(highRisk(s).map(h => h.patient.id), ['p5']);
  for (const lang of ['hi', 'en', 'kn']) {
    const word = { hi: /खून|ब्लीडिंग/, en: /bleeding/i, kn: /ರಕ್ತಸ್ರಾವ/ }[lang];
    assert.match(referralMessage(s.visits[0], s.patients.find(p => p.id === 'p5'), lang), word);
    const r = step(s, 'khatra kisko hai');
    assert.match(screenText(r.say.text, r.state, { lang }), word);
  }
  assert.match(JSON.stringify(toFhir(s, TODAY)), /bleeding/i);
  const only = run('hi', 'Pooja ko bleeding ho rahi hai', 'nahi liya', 'haan').state;
  assert.doesNotMatch(referralMessage(only.visits[0], only.patients.find(p => p.id === 'p5'), 'en'), /: \./);
});

test('spoken dates set the next visit', () => {
  for (const [lang, t, date] of [['en', 'next visit 20 December', '2026-12-20'], ['en', 'next visit on December 20th', '2026-12-20'], ['en', 'next visit on the 20th', '2026-12-20'],
    ['hi', 'agla visit 20 tarikh ko', '2026-12-20'], ['hi', 'agla visit 5 tarikh ko', '2027-01-05'], ['hi', 'अगला विज़िट 20 दिसंबर को', '2026-12-20'], ['en', 'next visit 4 January', '2027-01-04'],
    ['hi', '2 hafte baad aana hai', '2026-12-26'], ['hi', 'do hafte baad', '2026-12-26'], ['hi', '15 din baad aana hai', '2026-12-27'], ['hi', 'दो हफ्ते बाद आना है', '2026-12-26'],
    ['en', 'next visit after two weeks', '2026-12-26'], ['en', 'I will come back in 10 days', '2026-12-22'], ['en', 'next visit next week', '2026-12-19'], ['en', 'come back after a month', '2027-01-12'],
    ['hi', 'parso phir aana hai', '2026-12-14'], ['en', 'next visit day after tomorrow', '2026-12-14'], ['kn', 'ಮುಂದಿನ ಭೇಟಿ 20 ಡಿಸೆಂಬರ್', '2026-12-20'], ['kn', '2 ವಾರ ಬಿಟ್ಟು ಬರುತ್ತೇನೆ', '2026-12-26'], ['kn', '10 ದಿನದ ನಂತರ ಬರುತ್ತೇನೆ', '2026-12-22']]) {
    const r = run(lang, `${lang === 'kn' ? 'ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80' : 'Pooja BP 120 by 80'}, ${t}`);
    assert.deepEqual([r.state.draft.follow_up_date, r.state.draft.bp_systolic, r.state.draft.months_pregnant], [date, 120, null], `${t} -> ${r.say.text}`);
  }
});

test('a date that is not the next visit is not stored as one', () => {
  for (const [lang, t] of [['en', 'delivery date is 20 January'], ['hi', '5 din pehle bukhar tha'], ['en', 'she came on 2 December'], ['en', 'fell 3 days after the last visit'], ['en', 'take iron for 15 days'], ['en', 'she is 6 months pregnant']]) {
    assert.equal(run(lang, `Pooja BP 120 by 80, ${t}`).state.draft.follow_up_date, null, t);
  }
  const unclear = run('en', 'Pooja BP 120 by 80, next visit 45 December');
  assert.deepEqual([unclear.state.draft.follow_up_date, unclear.state.draft.date_unclear], [null, true]);
  assert.equal(step(unclear.state, '20 December', 'en').state.draft.follow_up_date, '2026-12-20');
  assert.match(unclear.say.text, /date saaf nahi/);
  assert.equal(step(unclear.state, '20 December', 'en').state.draft.date_unclear, false);
});

test("the mother's BP never lands on her baby", () => {
  for (const [lang, t, yes] of [['hi', 'Rekha BP 150 by 100', 'haan'], ['en', 'Rekha has BP 150 over 100', 'yes'], ['kn', 'ರೇಖಾ ಬಿಪಿ 150 ಬೈ 100', 'ಹೌದು']]) {
    const r = run(lang, t);
    assert.equal(r.state.mode, 'new_mother', `${t} -> ${r.say.text}`);
    assert.match(screenText(r.say.text, r.state, { lang }), SCRIPT[lang]);
    const added = step(r.state, yes, lang);
    const mother = added.state.patients.at(-1);
    assert.deepEqual([mother.name, mother.ward, mother.kind, added.state.draft.patient_id, added.show.flags], ['Rekha Kumari', 2, 'mother', mother.id, ['bp_postnatal']]);
    const saved = step(added.state, yes, lang).state;
    assert.deepEqual([saved.visits[0].patient_id, saved.visits[0].visit_type, saved.visits[0].flags], [mother.id, 'PNC', ['bp_postnatal']]);
    // From now on "Rekha" is the mother and "Rekha ka baby" is the same baby as before.
    assert.equal(step(saved, 'Rekha ko goli di').state.draft.patient_id, mother.id);
    assert.equal(step(saved, 'Rekha ka baby ka vajan 2.9 kilo').state.draft.patient_id, 'p3');
    assert.equal(restore(JSON.parse(JSON.stringify(r.state))).mode, 'new_mother');
  }
  assert.equal(run('hi', 'Rekha ko bleeding ho rahi hai').state.mode, 'new_mother');
  assert.ok(run('hi', 'Rekha ko bleeding ho rahi hai').show.flags.includes('bleeding'));
  // Both in one sentence: one at a time, nothing stored.
  assert.equal(run('en', "Rekha's baby weight 2.9 kg, mother BP 150 by 100").state.draft, null);
  // While the baby's visit is open.
  const open = run('hi', 'Rekha ka baby ka vajan 2.9 kilo', 'BP 150 by 100');
  assert.deepEqual([open.state.draft.patient_id, open.state.draft.bp_systolic], ['p3', null]);
  assert.equal(run('hi', 'Rekha ka vajan 2.9 kilo').state.draft.patient_id, 'p3');
});

test('the wrong patient is corrected by voice; the readings move and are confirmed again', () => {
  for (const [lang, t] of [['en', 'wait it was Meena not Pooja'], ['en', 'no, Meena'], ['en', 'not Pooja, Meena'], ['hi', 'nahi ye Meena ka tha'], ['hi', 'Pooja nahi Meena'], ['hi', 'galat hai, Meena ka tha'], ['hi', 'नहीं ये मीना का था'], ['kn', 'ಪೂಜಾ ಅಲ್ಲ ಮೀನಾ']]) {
    const r = step(run(lang, 'Pooja BP 120 by 80').state, t, lang);
    assert.deepEqual([r.state.draft.patient_id, r.state.draft.bp_systolic, r.state.mode, r.state.confirmed, r.state.draft.visit_type], ['p4', 120, 'readback', [], 'TB'], `${t} -> ${r.say.text}`);
    assert.match(r.say.text, /Meena/);
  }
  assert.equal(run('en', 'Pooja BP 120 by 80', 'it was Sunita not Pooja').state.mode, 'pick');
  assert.equal(run('en', 'Pooja BP 120 by 80', 'it was Geeta not Pooja').state.mode, 'new_patient');
  assert.equal(run('en', 'Sunita ward 3 BP 120 by 80', 'no, ward 5').state.draft.patient_id, 'p2');
  assert.equal(run('en', 'Pooja BP 120 by 80', 'wrong patient', 'Meena').state.draft.patient_id, 'p4');
  // Still Pooja.
  for (const t of ['it was Pooja not Meena', 'Meena ka BP 140 by 90', 'Meena']) assert.equal(run('en', 'Pooja BP 120 by 80', t).state.draft.patient_id, 'p5', t);
  // The danger rule follows the patient.
  assert.deepEqual(run('en', 'Meena BP 150 by 95').show.flags, []);
  assert.deepEqual(run('en', 'Meena BP 150 by 95', 'no, Pooja').show.flags, ['bp_pregnancy']);
});

test('"help" explains what to say, in every language, and is never a patient', () => {
  for (const [lang, t] of [['en', 'help'], ['en', 'help me'], ['en', 'what can you do'], ['en', 'what can I say'], ['hi', 'madad'], ['hi', 'मदद'], ['hi', 'aap kya kar sakte ho'], ['hi', 'kya bolna hai'], ['kn', 'ಸಹಾಯ'], ['kn', 'ಏನು ಹೇಳಬೇಕು']]) {
    const r = run(lang, t);
    assert.equal(r.state.mode, 'idle', `${t} -> ${r.say.text}`);
    assert.match(r.say.text, /^Aise boliye/, t);
    const line = screenText(r.say.text, r.state, { lang });
    assert.match(line, SCRIPT[lang], line); assert.match(line, /120/);
  }
  const mid = run('en', 'Pooja BP 120 by 80', 'help');
  assert.deepEqual([mid.state.mode, mid.state.draft.bp_systolic, Boolean(mid.show.resume)], ['readback', 120, true]);
  assert.equal(run('en', 'I helped Pooja, BP 120 by 80').state.draft.patient_id, 'p5');
});

test('old saved data without symptoms still opens, and the samples have none by accident', () => {
  const s = restore({ ...initialState(), visits: sampleVisits(TODAY) });
  assert.equal(s.visits.length, 4);
  const old = run('hi', 'Pooja ka BP 120 by 80').state; delete old.draft.symptoms;
  assert.deepEqual(step(restore(old), 'bleeding hai').show.flags, ['bleeding']);
});
