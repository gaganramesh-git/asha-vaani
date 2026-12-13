// Finale evals: bug fixes B1-B3 and features 1-4 (see docs/finale-goal.md). Written before the code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState, restore, dueVisits, sampleVisits, syncFromOtherTab, claimSummary } from '../public/core.js';
import { screenText, spokenEnglish, referralMessage } from '../public/messages.js';

const TODAY = '2026-12-10';
const step = (lang, state, t) => handle(state, t, { today: TODAY, lang });
const run = (lang, ...turns) => turns.reduce((r, t) => step(lang, r.state, t), { state: initialState() });
const withVisits = visits => ({ ...initialState(), visits });
const visit = (patient_id, date, more = {}) => ({ patient_id, date, visit_type: null, months_pregnant: null, bp_systolic: null, bp_diastolic: null,
  hb: null, weight_kg: null, medicines: [], follow_up_date: null, flags: [], referred: false, ...more });

test('B1/2: an overdue follow-up stays listed until a later visit, most late first, then today and tomorrow', () => {
  const s = withVisits([
    visit('p4', '2026-12-01', { follow_up_date: '2026-12-07' }),
    visit('p6', '2026-12-05', { follow_up_date: '2026-12-11' }),
    visit('p5', '2026-12-02', { follow_up_date: '2026-12-10' }),
    visit('p3', '2026-12-01', { follow_up_date: '2026-12-03' }), visit('p3', '2026-12-04'),
  ]);
  const due = dueVisits(s, TODAY);
  assert.deepEqual(due.map(d => [d.patient.id, d.due, d.daysLate]), [['p4', '2026-12-07', 3], ['p5', '2026-12-10', 0], ['p6', '2026-12-11', -1]]);
  assert.deepEqual(dueVisits(initialState(), TODAY).map(d => [d.patient.id, d.due]), [['p4', '2026-12-11']], 'sample follow-up with no visits yet');
  assert.deepEqual(dueVisits(withVisits([visit('p4', '2026-12-09')]), TODAY), [], 'a visit clears the sample follow-up');
  assert.deepEqual(dueVisits(withVisits([visit('p4', '2026-12-01', { follow_up_date: '2026-12-25' })]), TODAY), [], 'far future is not listed');
});

test('2: overdue and tomorrow can be asked by voice in all three languages', () => {
  const s = withVisits([visit('p4', '2026-12-01', { follow_up_date: '2026-12-07' }), visit('p6', '2026-12-05', { follow_up_date: '2026-12-11' })]);
  for (const [lang, t] of [['hi', 'kaun baaki hai'], ['hi', 'kiske ghar jaana baaki hai'], ['en', 'who is overdue'], ['en', 'which visits did I miss'], ['kn', 'ಯಾರು ಬಾಕಿ ಇದ್ದಾರೆ']]) {
    const r = handle(s, t, { today: TODAY, lang });
    assert.match(r.say.text, /Meena.*3 din/, `${lang}: ${t}`);
  }
  const tomorrow = handle(s, 'Kal kiske paas jaana hai?', { today: TODAY });
  assert.match(tomorrow.say.text, /Kamla Devi/);
  assert.match(tomorrow.say.text, /Meena/, 'overdue is mentioned with tomorrow');
  assert.match(handle(withVisits([]), 'kaun baaki hai', { today: TODAY }).say.text, /^Koi visit baaki nahi/);
  for (const lang of ['hi', 'en', 'kn']) {
    const r = handle(s, lang === 'kn' ? 'ಯಾರು ಬಾಕಿ ಇದ್ದಾರೆ' : 'who is overdue', { today: TODAY, lang });
    assert.match(screenText(r.say.text, r.state, { lang }), lang === 'hi' ? /बाकी/ : lang === 'en' ? /overdue/i : /ಬಾಕಿ/, lang);
  }
});

test('3: a pregnant patient with no BP is asked for it once; "not taken" skips it', () => {
  const r = run('hi', 'Pooja ko iron diya');
  assert.equal(r.state.mode, 'ask_missing');
  assert.match(r.say.text, /BP liya/);
  assert.deepEqual([r.state.draft.bp_systolic, r.state.visits.length], [null, 0]);
  const given = run('hi', 'Pooja ko iron diya', 'BP 120 by 80 tha');
  assert.deepEqual([given.state.draft.bp_systolic, given.state.draft.bp_diastolic, given.state.mode], [120, 80, 'readback']);
  for (const skip of ['nahi liya', 'BP nahi liya', 'pata nahi', 'not taken', 'skip']) {
    // She heard the whole entry with the question, so "not taken" finishes the visit.
    const r2 = run('hi', 'Pooja ko iron diya', skip);
    assert.deepEqual([r2.state.mode, r2.state.visits.length, r2.state.visits[0].bp_systolic, r2.state.visits[0].medicines], ['idle', 1, null, ['iron']], skip);
  }
  const danger = run('hi', 'Pooja ko iron diya', 'BP 160 by 110');
  assert.deepEqual(danger.show.flags, ['bp_pregnancy']);
  assert.equal(run('hi', 'Pooja ka BP nahi liya, iron diya').state.mode, 'readback', 'said up front: not asked');
  assert.equal(run('hi', 'Pooja ka BP 120 by 80').state.mode, 'readback');
  assert.equal(run('hi', 'Meena ko goli di').state.mode, 'readback', 'TB patient: not asked');
  const baby = run('hi', 'Rekha ka baby, teeka laga');
  assert.deepEqual([baby.state.mode, baby.state.pending], ['ask_missing', 'weight_kg']);
  assert.deepEqual(run('hi', 'Rekha ka baby, teeka laga', '2.2 kilo').show.flags, ['low_birth_weight']);
  assert.equal(run('hi', 'Rekha ka baby, teeka laga', 'vajan nahi liya').state.visits.length, 1);
  const en = run('en', 'Pooja, gave iron');
  for (const text of [screenText(en.say.text, en.state, { lang: 'en' }), spokenEnglish(en.say.text, en.state, { show: en.show })]) assert.match(text, /Was BP taken/);
  assert.match(screenText(en.say.text, en.state, {}), /बीपी लिया/);
  assert.equal(restore(structuredClone(en.state)).mode, 'ask_missing');
});

test('1: referral message, and referred -> ANM saw her by voice', () => {
  const v = visit('p5', '2026-12-10', { visit_type: 'ANC', bp_systolic: 160, bp_diastolic: 110, flags: ['bp_pregnancy'] });
  const p = initialState().patients.find(x => x.id === 'p5');
  const en = referralMessage(v, p, 'en');
  for (const part of ['Pooja Yadav', 'ward 1', '160/110', 'high BP', '10 Dec']) assert.ok(en.includes(part), part);
  assert.match(referralMessage(v, p, 'hi'), /पूजा यादव.*160\/110/s);
  assert.match(referralMessage(v, p, 'kn'), /160\/110/);
  assert.equal(referralMessage(visit('p5', '2026-12-10'), p, 'en'), null, 'nothing to refer');
  const saved = run('hi', 'Pooja ka BP 160 by 110', 'haan');
  assert.deepEqual(saved.state.visits.map(x => [x.referred, x.seen ?? false]), [[false, false]]);
  for (const [lang, t] of [['hi', 'ANM ne dekh liya'], ['en', 'ANM saw her'], ['en', 'the ANM has seen Pooja'], ['kn', 'ANM ನೋಡಿದರು']]) {
    const r = ['refer kar diya', t].reduce((x, u) => handle(x.state, u, { today: TODAY, lang }), saved);
    assert.deepEqual(r.state.visits.map(x => [x.referred, x.seen]), [[true, true]], t);
  }
  const notYet = handle(saved.state, 'ANM ne dekh liya', { today: TODAY });
  assert.match(notYet.say.text, /refer nahi/, 'cannot be seen before it is referred');
  assert.equal(notYet.state.visits[0].seen ?? false, false);
});

test('4: claim sheet counts this month only and invents no money', () => {
  const s = withVisits([
    visit('p5', '2026-12-02', { visit_type: 'ANC', flags: ['bp_pregnancy'], referred: true, seen: true }),
    visit('p1', '2026-12-03', { visit_type: 'ANC' }),
    visit('p3', '2026-12-04', { visit_type: 'newborn', flags: ['low_birth_weight'], referred: true }),
    visit('p6', '2026-12-05', { visit_type: 'immunisation' }),
    visit('p4', '2026-12-06', { visit_type: 'TB' }),
    visit('p4', '2026-11-28', { visit_type: 'TB' }),
  ]);
  const sheet = claimSummary(s, '2026-12');
  assert.deepEqual(sheet.rows.map(r => [r.key, r.count]), [['ANC', 2], ['PNC', 0], ['newborn', 1], ['immunisation', 1], ['TB', 1], ['other', 0]]);
  assert.deepEqual([sheet.total, sheet.danger, sheet.referred, sheet.seen], [5, 2, 2, 1]);
  assert.ok(!JSON.stringify(sheet).match(/₹|rs\.|rupee/i));
});

test('B2: a visit saved in another tab is kept, and an open visit here is not lost', () => {
  const mine = run('hi', 'Pooja ka BP 120 by 80').state;
  const theirs = run('hi', 'Meena ko goli di', 'haan').state;
  const merged = syncFromOtherTab(mine, theirs);
  assert.equal(merged.visits.length, 1);
  assert.deepEqual([merged.mode, merged.draft.bp_systolic], ['readback', 120]);
  assert.equal(handle(merged, 'haan', { today: TODAY }).state.visits.length, 2);
  assert.equal(syncFromOtherTab(mine, null), mine, 'damaged data from the other tab changes nothing');
});

test('sample visits make the demo show overdue, referral and claim data, and are made up', () => {
  const s = { ...initialState(), visits: sampleVisits(TODAY) };
  assert.ok(dueVisits(s, TODAY).some(d => d.daysLate > 0));
  assert.ok(s.visits.some(v => v.flags.length && !v.referred));
  assert.ok(claimSummary(s, TODAY.slice(0, 7)).total >= 1);
  assert.ok(s.visits.every(v => v.date <= TODAY));
  assert.ok(s.visits.every(v => s.patients.some(p => p.id === v.patient_id)));
});

// Council findings, 10 Dec: each was reproduced before it was fixed.
test('1: "ANM saw her" never guesses: two waiting or an unknown name asks instead', () => {
  const base = withVisits([
    visit('p5', '2026-12-08', { visit_type: 'ANC', flags: ['bp_pregnancy'], referred: true }),
    visit('p3', '2026-12-09', { visit_type: 'newborn', flags: ['low_birth_weight'], referred: true }),
  ]);
  const seen = r => r.state.visits.map(v => v.seen ?? false);
  const unnamed = handle(base, 'ANM ne dekh liya', { today: TODAY });
  assert.deepEqual(seen(unnamed), [false, false]);
  assert.match(unnamed.say.text, /^Kis patient/);
  assert.deepEqual(seen(handle(base, 'ANM ne Pooja ko dekh liya', { today: TODAY })), [true, false]);
  for (const t of ['ANM ne Riya ko dekh liya', 'ANM saw Geeta', 'ANM ne Pooji ko dekh liya']) {
    assert.deepEqual(seen(handle(base, t, { today: TODAY, lang: 'en' })), [false, false], t);
  }
  const one = withVisits([visit('p5', '2026-12-08', { flags: ['bp_pregnancy'], referred: true })]);
  assert.deepEqual(seen(handle(one, 'ANM ne dekh liya', { today: TODAY })), [true], 'only one waiting: no doubt');
});

test('3: a baby\'s age in months is not a pregnancy, so a newborn is not asked for BP', () => {
  for (const t of ['Rekha ka baby 1 month ka hai, weight 2.5 kilo', 'Rekha ka bachcha 2 mahine ka, vajan 3 kilo', "Rekha's baby is one month old, weight 2.5 kg"]) {
    const r = run('hi', t);
    assert.deepEqual([r.state.draft.months_pregnant, r.state.draft.visit_type, r.state.mode], [null, 'newborn', 'readback'], t);
  }
  assert.equal(run('hi', 'Pooja 7 mahine pregnant, BP 120 by 80').state.draft.months_pregnant, 7);
});

test('3: a newborn weight a baby cannot have is questioned, not just read back', () => {
  const r = run('hi', 'Rekha ka baby, teeka laga', '22');
  assert.deepEqual([r.state.mode, r.state.pending], ['fix', 'weight_kg']);
  for (const lang of ['hi', 'en', 'kn']) assert.match(screenText(r.say.text, r.state, { lang, patient: r.show.patient }), /22/, lang);
  assert.equal(run('hi', 'Rekha ka baby, teeka laga', '22', '2.2 kilo').state.draft.weight_kg, 2.2);
  assert.equal(run('hi', 'Rekha ka baby vajan 22 kilo').state.mode, 'fix');
  assert.equal(run('hi', 'Kamla Devi ka vajan 22 kilo').state.mode, 'readback', 'a child of 22 kg is fine');
});

test('2: a sentence about a named patient is a visit, not the overdue question', () => {
  for (const t of ['sunita ke ghar gayi baaki visit kal', 'Pooja ka iron baaki hai']) {
    assert.notEqual(run('hi', t).state.mode, 'idle', t);
  }
  assert.match(handle(withVisits([visit('p4', '2026-12-01', { follow_up_date: '2026-12-07' })]), 'kaun baaki hai', { today: TODAY }).say.text, /Meena/);
});

test('every Hindi and English example on the How to use page does what it says', () => {
  const s = withVisits([visit('p4', '2026-12-01', { follow_up_date: '2026-12-07' }), visit('p5', '2026-12-09', { flags: ['bp_pregnancy'], referred: true })]);
  for (const [lang, t] of [['hi', 'कौन बाकी है?'], ['en', 'Who is overdue?']]) assert.match(handle(s, t, { today: TODAY, lang }).say.text, /Meena/, t);
  for (const [lang, t] of [['hi', 'ANM ने पूजा को देख लिया'], ['en', 'The ANM saw Pooja']]) assert.deepEqual(handle(s, t, { today: TODAY, lang }).state.visits.map(v => v.seen ?? false), [false, true], t);
});

test('a new name can always be added, in every language, and is confirmed before it is', () => {
  for (const [lang, t, name] of [
    ['kn', 'ಗೀತಾ ಬಿಪಿ 120 ಬೈ 80', 'Gita'], ['kn', 'ಗೀತಾ ಅವರ ಬಿಪಿ 120 ಬೈ 80', 'Gita'], ['kn', 'ಲಕ್ಷ್ಮಿ ಅವರಿಗೆ ಐರನ್ ಕೊಟ್ಟೆ', 'Lakshmi'],
    ['kn', 'ಶಾಂತಾ ಏಳು ತಿಂಗಳು ಗರ್ಭಿಣಿ ಬಿಪಿ 130 ಬೈ 85', 'Shanta'], ['kn', 'ರಾಧಾ ಮಗು ತೂಕ 2.8 ಕೆಜಿ', 'Radha'],
    ['hi', 'Geeta BP 120 by 80', 'Geeta'], ['hi', 'गीता बीपी 120 बाय 80', 'Gita'], ['en', 'Lakshmi, BP 120 by 80, gave iron', 'Lakshmi'], ['en', 'Visited Radha, BP 120 by 80', 'Radha'],
  ]) {
    const r = handle(initialState(), t, { today: TODAY, lang });
    assert.deepEqual([r.state.mode, r.state.newName], ['new_patient', name], `${lang}: ${t}`);
  }
  // Asked "whose visit?", a name that is not on the list is offered as a new patient, never refused.
  for (const [lang, t, name] of [['hi', 'Geeta', 'Geeta'], ['en', 'Radha Kumari', 'Radha Kumari'], ['kn', 'ಗೀತಾ', 'Gita']]) {
    const r = ['BP 120 by 80', t].reduce((x, u) => handle(x.state, u, { today: TODAY, lang }), { state: initialState() });
    assert.deepEqual([r.state.mode, r.state.newName], ['new_patient', name], `${lang}: ${t}`);
  }
  for (const t of ['hmm', 'cancel', 'nahi', 'BP 120 by 80', 'I do not know']) {
    const r = ['BP 120 by 80', t].reduce((x, u) => handle(x.state, u, { today: TODAY }), { state: initialState() });
    assert.notEqual(r.state.mode, 'new_patient', t);
  }
  const added = ['ಗೀತಾ ಬಿಪಿ 120 ಬೈ 80', 'ಹೌದು', 'ವಾರ್ಡ್ ಎರಡು', 'ಇಲ್ಲ', 'ಹೌದು'].reduce((x, u) => handle(x.state, u, { today: TODAY, lang: 'kn' }), { state: initialState() });
  assert.deepEqual([added.state.visits.length, added.state.patients.at(-1).name, added.state.patients.at(-1).ward], [1, 'Gita', 2]);
  // Existing patients and everyday words are not new names.
  assert.equal(handle(initialState(), 'Pooja BP 120 by 80', { today: TODAY }).state.draft.patient_id, 'p5');
  for (const t of ['Baby weight 2.8 kg', 'Today BP 120 by 80', 'Mother BP 120 by 80', 'Iron given, BP 120 by 80']) assert.notEqual(handle(initialState(), t, { today: TODAY, lang: 'en' }).state.mode, 'new_patient', t);
});

test('a new name said on its own (spoken, not typed) opens the visit instead of being taken for noise', () => {
  for (const [lang, t, name] of [['kn', 'ಗೀತಾ', 'Gita'], ['kn', 'ಗೀತಾ ದೇವಿ', 'Gita Devi'], ['hi', 'Geeta', 'Geeta'], ['en', 'Radha Kumari', 'Radha Kumari']]) {
    const spoken = (state, u) => handle(state, u, { today: TODAY, lang, confidence: 0.9 });
    const r = spoken(initialState(), t);
    assert.equal(r.state.mode, 'need_info', `${lang}: ${t} -> ${r.say.text}`);
    assert.match(r.say.text, new RegExp(`^${name}\\. `));
    const next = spoken(r.state, lang === 'kn' ? 'ಬಿಪಿ 120 ಬೈ 80' : 'BP 120 by 80');
    assert.deepEqual([next.state.mode, next.state.newName], ['new_patient', name], `${lang}: ${t} then BP`);
  }
  for (const noise of ['hmm', 'okay', 'haan', 'the', 'uh huh']) assert.equal(handle(initialState(), noise, { today: TODAY, confidence: 0.9 }).state.mode, 'idle', noise);
});
