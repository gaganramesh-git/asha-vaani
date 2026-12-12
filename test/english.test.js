import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState } from '../public/core.js';
import { screenText, spokenEnglish } from '../public/messages.js';

const step = (state, t) => handle(state, t, { today: '2026-11-30', lang: 'en' });
const run = (...turns) => turns.reduce((r, t) => step(r.state, t), { state: initialState() });
const bp = r => [r.state.draft?.bp_systolic ?? null, r.state.draft?.bp_diastolic ?? null];
const P = "Pooja's BP was 120 by 80";

test('EN: full visit, ward choice, correction, save', () => {
  const start = ['Sunita Devi, seven months pregnant, BP 140 by 90, gave iron, next check-up Tuesday', 'ward three'];
  const r = run(...start);
  assert.deepEqual([...bp(r), r.state.draft.months_pregnant, r.state.draft.follow_up_date], [140, 90, 7, '2026-12-01']);
  for (const fix of ['no, upper 150', 'no, the top number was 150', 'no BP was 150']) {
    assert.deepEqual(bp(run(...start, fix)), [150, 90], fix);
    assert.equal(run(...start, fix, 'yes').state.visits.length, 1, fix);
  }
  assert.deepEqual(bp(run(...start, 'the bottom number was 80')), [140, 80]);
  assert.deepEqual(bp(run("Pooja's BP one forty over ninety")), [140, 90]);
});

test('EN: only a plain yes saves', () => {
  for (const t of ['yes', "yes that's correct", "that's right", 'correct', 'yes it is correct', 'yeah', 'okay save it']) assert.equal(run(P, t).state.visits.length, 1, t);
  for (const t of ['no', 'not correct', "that's not right", 'incorrect', 'yes but wait', 'wait', 'is that right', 'yes 150']) assert.equal(run(P, t).state.visits.length, 0, t);
});

test('EN: negated care is never recorded as given', () => {
  for (const t of ['I did not give iron', "I didn't give iron", 'iron was not given', 'no iron given', "I haven't given iron", 'iron not given', 'without iron tablets', 'she did not take any iron']) {
    assert.deepEqual(run(`Pooja's Hb is 11, ${t}`).state.draft.medicines, [], t);
  }
  assert.deepEqual(run("Pooja's Hb is 11, gave iron").state.draft.medicines, ['iron']);
  for (const t of ["Pooja's BP was not taken, Hb 11", "I did not check Pooja's BP, Hb 11", "Pooja's BP not measured, Hb 11"]) assert.equal(run(t).state.draft.bp_mentioned, false, t);
});

test('EN: another patient never enters the open record', () => {
  for (const t of ["Geeta's BP is 160 by 100", 'Geeta BP 160 by 100', 'Geeta Devi BP 160 by 100', "Rekha's baby weight 2.2 kg"]) assert.deepEqual(bp(run(P, t)), [120, 80], t);
  for (const t of ['her BP was 130 by 85', 'the BP was 130 by 85', 'no BP 130 by 85', "Pooja's BP was 130 by 85", 'actually BP 130 by 85', 'it was BP 130 by 85', 'sorry the correct BP is 130 by 85']) assert.deepEqual(bp(run(P, t)), [130, 85], t);
});

test('EN: the word "do" is not the number two, and unknown values can be skipped', () => {
  for (const t of ['I do not know', 'do it again', 'what do I do']) assert.equal(run("Rekha's baby weight 2.8 kg", t).state.draft.weight_kg, 2.8, t);
  for (const t of ["I don't know", 'I do not know', 'skip', 'not measured']) assert.equal(run("Pooja's BP checked, Hb 11", t).state.mode, 'readback', t);
});

test('HI: the verb "do" is not the number two either', () => {
  const r = ['पूजा का वजन 65 किलो', 'ठीक कर दो'].reduce((x, t) => handle(x.state, t, { today: '2026-11-30' }), { state: initialState() });
  assert.equal(r.state.draft.weight_kg, 65);
  assert.equal(handle(initialState(), 'रेखा का बेबी वजन दो पॉइंट दो किलो', { today: '2026-11-30' }).state.draft.weight_kg, 2.2);
});

test('EN: questions, cancel, danger and off-topic', () => {
  for (const t of ['Who do I visit tomorrow?', 'Who should I visit tomorrow', "What are tomorrow's visits"]) assert.match(run(t).say.text, /Meena/, t);
  assert.match(run(P, 'yes', 'How many visits this month?').say.text, /kul 1/);
  assert.match(run("Pooja's BP 150 by 95", 'yes', 'I have referred her').say.text, /referral likh diya/);
  assert.ok(run(P, "don't cancel").state.draft);
  assert.equal(run(P, 'cancel this visit').state.draft, null);
  assert.deepEqual(run("Rekha's baby, weight 2.2 kg").show.flags, ['low_birth_weight']);
  assert.deepEqual(run("Pooja's Hb is 6.5").show.flags, ['severe_anaemia']);
  assert.equal(run('make me some tea').state.mode, 'idle');
  assert.equal(run("Pooja's BP 410 by 90").state.mode, 'fix');
});

test('a referral goes to the patient who was named, in both languages', () => {
  const two = ["Pooja's BP 150 by 95", 'yes', "Rekha's baby weight 2.2 kg", 'yes'];
  const referred = r => r.state.visits.map(v => v.referred);
  for (const t of ['I have referred Pooja', 'referred Pooja', 'Pooja ko refer kar diya']) assert.deepEqual(referred(run(...two, t)), [true, false], t);
  for (const t of ['I referred her', 'refer kar diya', "I referred Rekha's baby"]) assert.deepEqual(referred(run(...two, t)), [false, true], t);
  for (const t of ['I referred her to the hospital', 'ANM ko refer kar diya']) assert.deepEqual(referred(run(...two, t)), [false, true], t);
  const sunitas = ['Sunita ward 3 Hb 6, BP not taken', 'yes', 'Sunita ward 5 Hb 6, BP not taken', 'yes'];
  assert.deepEqual(referred(run(...sunitas, 'I referred Sunita')), [false, false]);
  assert.deepEqual(referred(run(...sunitas, 'I referred Sunita', 'I referred Sunita ward 3')), [true, false]);
  for (const t of ['I have not referred Pooja', 'I referred Meena', 'I referred Geeta', 'Geeta ko refer kar diya', 'Pooja ko refer nahi kar diya']) assert.deepEqual(referred(run(...two, t)), [false, false], t);
});

test('EN: screen and voice are English in every step', () => {
  const flows = [
    ['Sunita Devi, BP 140 by 90, gave iron, next check-up Tuesday', 'something', 'ward 3', 'hmm what', 'no', 'yes', 'no 150', 'yes', 'yes'],
    ["Pooja's BP 150 by 95", "Rekha's weight 2 kilo", 'cancel'], ["Pooja's BP checked", 'something', "I don't know"], ["Pooja's BP 410 by 90", 'yes', "don't know"],
    ["Pooja's BP 120 by 80 then 160 by 100"], ["Pooja's Hb 2 weeks ago 6"], ["Pooja's BP 150 by 90", 'yes', 'I referred her', 'I referred her', 'who do I visit tomorrow', 'how many visits this month'],
    ['how many visits this month'], ['make me tea please'], ['BP 120 by 80 today', 'Mohan', 'cancel'], ['Geeta Devi BP 120 by 80', 'hmm', 'no'], ['Pooje Hb 6', 'hmm'], ["Rekha's baby weight 2.2 kg", 'yes'], [''],
  ];
  for (const flow of flows) {
    let state = initialState();
    for (const said of flow) {
      const r = step(state, said);
      state = r.state;
      const opts = { patient: r.show.patient, saved: r.show.saved, monthCount: 1, lang: 'en', show: r.show };
      for (const text of [screenText(r.say.text, state, opts), spokenEnglish(r.say.text, state, opts)]) {
        assert.doesNotMatch(text, /[ऀ-ॿ]|\b(kya|hai|nahi|boliye|visit ki|karein|wali|suna|wala|dobara|sahi)\b/i, `after "${said}": ${text}`);
      }
    }
  }
  const r = run(P);
  assert.match(spokenEnglish(r.say.text, r.state, { patient: r.show.patient, show: r.show }), /120 over 80/);
});

test('EN: treatment that was refused, pending, planned or advised is not recorded as given', () => {
  for (const t of ['she refused iron', 'iron is pending', 'iron finished', 'she stopped iron', 'she stopped taking iron', 'ran out of iron', 'did not receive iron', 'iron will be given tomorrow',
    'need to give iron', 'will give iron', 'advised to take iron', 'I forgot to give iron', 'didnt give iron', 'iron is out of stock']) assert.deepEqual(run(`Pooja's Hb 11, ${t}`).state.draft.medicines, [], t);
  for (const t of ['gave iron', 'iron tablets given', 'gave her iron', 'gave iron follow up will be Tuesday', 'gave iron she will come on Monday', 'she did not come last week gave iron']) assert.deepEqual(run(`Pooja's Hb 11, ${t}`).state.draft.medicines, ['iron'], t);
  assert.deepEqual(run("Pooja's Hb 11, gave iron and will give calcium").state.draft.medicines, ['iron']);
});

test('every medicine can be "not given", in both languages', () => {
  for (const m of ['iron', 'calcium', 'ORS', 'paracetamol', 'vaccine']) {
    for (const t of [`${m} not given`, `did not give ${m}`, `${m} nahi diya`]) assert.deepEqual(run(`Pooja's Hb 11, ${t}`).state.draft.medicines, [], t);
    assert.deepEqual(run(`Pooja's Hb 11, gave ${m}`).state.draft.medicines, [m]);
  }
});

test('HI: the same for Hindi', () => {
  const meds = t => handle(initialState(), t, { today: '2026-11-30' }).state.draft.medicines;
  for (const t of ['iron baaki hai', 'iron khatam ho gayi', 'iron kal denge', 'iron dena hai', 'iron lene se mana kiya', 'आयरन नहीं दिया', 'आयरन बाकी है', 'आयरन खत्म हो गई', 'आयरन कल देंगे', 'आयरन देना है', 'आयरन लेने से मना किया']) assert.deepEqual(meds(`Pooja ka Hb 11, ${t}`), [], t);
  for (const t of ['iron diya', 'iron ki goli di', 'आयरन दिया', 'आयरन की गोली दी', 'iron tablets diye', 'iron de diya hai']) assert.deepEqual(meds(`Pooja ka Hb 11, ${t}`), ['iron'], t);
});

test('EN: a past reading or a relative\'s reading is asked about, never stored', () => {
  for (const t of ['last month BP was 160 by 100', 'her previous BP was 160 by 100', 'husband BP 160 by 100', "her mother's BP 160 by 100", 'BP was 160 by 100 last month', 'BP 160 by 100 yesterday', 'BP 160 by 100 two weeks ago', 'pichhle mahine BP 160 by 100', 'pati ka BP 160 by 100']) {
    const r = run(`Pooja ${t}`);
    assert.deepEqual([...bp(r), r.state.mode], [null, null, 'fix'], t);
    assert.deepEqual(bp(run(`Pooja ${t}`, 'BP 120 by 80')), [120, 80], t);
  }
  const hb = run("Pooja's last Hb was 6");
  assert.deepEqual([hb.state.draft.hb, hb.state.mode], [null, 'fix']);
});

test('EN: a past weekday is not a follow-up', () => {
  for (const t of ['she did not come on Friday', 'last Friday', 'I visited on Sunday', 'shukravaar ko nahi aayi']) assert.equal(run(`${P} ${t}`).state.draft.follow_up_date, null, t);
  for (const t of ['next visit on Friday', 'come back Friday', 'she will come on Friday', 'iron not given follow up Friday', 'shukravaar ko aana hai', 'not Monday, Friday']) assert.equal(run(`${P} ${t}`).state.draft.follow_up_date, '2026-12-04', t);
});

test('EN: more ways of naming someone else are blocked', () => {
  for (const t of ['Geeta has BP 160 by 100', 'patient Geeta BP 160 by 100', 'for Geeta BP 160 by 100', 'BP of Geeta is 160 by 100', 'next patient BP 160 by 100', 'another patient BP 160 by 100', 'agla patient BP 160 by 100']) assert.deepEqual(bp(run(P, t)), [120, 80], t);
  for (const t of ['she has BP 130 by 85', 'BP of 130 by 85', 'the reading of her BP is 130 by 85', 'patient has BP 130 by 85', 'for her BP 130 by 85']) assert.deepEqual(bp(run(P, t)), [130, 85], t);
});

test('EN: spoken and misheard forms of a reading', () => {
  for (const t of ['140 upon 90', '140 bye 90', '140 buy 90', '140 x 90', '140 and 90', 'one 40 by 90', '1 40 by 90', 'one hundred and forty by ninety', 'one hundred and forty over ninety']) assert.deepEqual(bp(run(`Pooja BP ${t}`)), [140, 90], t);
  for (const t of ['no, upper one 150', 'systolic 150', 'first number is 150', 'a per 150', 'no it is 150 by 90', 'the upper one is 150']) assert.deepEqual(bp(run('Pooja BP 140 by 90', t)), [150, 90], t);
  for (const t of ['diastolic 80', 'second number is 80', 'the lower one should be 80']) assert.deepEqual(bp(run('Pooja BP 140 by 90', t)), [140, 80], t);
  for (const [t, kg] of [['2.2 kilograms', 2.2], ['weight 2200 grams', 2.2], ['weight 2 and a half kg', 2.5], ['two and a half kilos', 2.5], ['weighs 2.2', 2.2], ['2 kilograms 200 grams', 2.2]]) assert.equal(run(`Rekha's baby ${t}`).state.draft.weight_kg, kg, t);
  assert.equal(run("Pooja's hemoglobin was found to be 6.5").state.draft.hb, 6.5);
  assert.equal(run("Pooja's BP 120 by 80, two and a half months pregnant").state.draft.months_pregnant, 2.5);
  assert.deepEqual(bp(run('Pooja BP 130 and 140')), [null, null]);
});

test('EN: wards, yes, skip, cancel and questions in other words', () => {
  for (const t of ['ward tree', 'ward free', 'third ward', '3rd ward', 'the ward 3 one', 'Ward No 3', 'ward number three']) assert.equal(run('Sunita BP 140 by 90', t).state.draft.patient_id, 'p1', t);
  for (const t of ['fifth ward', 'ward fine', 'Ward No. 5']) assert.equal(run('Sunita BP 140 by 90', t).state.draft.patient_id, 'p2', t);
  for (const t of ['not ward 3', 'ward 4', 'first one']) assert.equal(run('Sunita BP 140 by 90', t).state.draft.patient_id, null, t);
  for (const t of ['yes sir', "yes ma'am", 'sure', 'save it', 'confirm', 'yup', 'all good', 'fine', 'absolutely', 'yes thank you']) assert.equal(run(P, t).state.visits.length, 1, t);
  for (const t of ['not sure', 'absolutely not', 'do not save it', 'dont save', 'not fine', 'not good', 'is that fine', 'save mat karo', 'delete the BP']) {
    const r = run(P, t);
    assert.deepEqual([r.state.visits.length, Boolean(r.state.draft)], [0, true], t);
  }
  for (const t of ['no idea', 'I did not check', 'not available', 'did not measure it', "don't remember", 'leave it']) assert.equal(run('Pooja BP checked, Hb 11', t).state.mode, 'readback', t);
  for (const t of ['delete this visit', 'discard', 'delete it']) assert.equal(run(P, t).state.draft, null, t);
  for (const t of ['please dont cancel', 'do not delete this visit', 'I do not want to cancel']) assert.ok(run(P, t).state.draft, t);
  for (const t of ['who is tomorrow', "tomorrow's follow ups", 'follow ups for tomorrow', 'what is my schedule tomorrow', 'where do I go tomorrow']) assert.match(run(t).say.text, /Meena/, t);
  for (const t of ['my visits this month', 'what is my count this month', 'total visits', 'how much work this month']) assert.match(run(t).say.text, /^Is mahine/, t);
});
