// A baby is never written into the mother's record.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState, restore } from '../public/core.js';
import { screenText } from '../public/messages.js';
import { toFhir } from '../public/fhir.js';

const TODAY = '2026-12-12';
const step = (state, t, lang = 'hi') => handle(state, t, { today: TODAY, lang, confidence: 0.9 });
const run = (lang, ...turns) => turns.reduce((r, t) => step(r.state, t, lang), { state: initialState() });
const SCRIPT = { hi: /[ऀ-ॿ]/, en: /^[^ऀ-෿]*$/, kn: /[ಀ-೿]/ };

test('"Meena ka baby": the baby is offered as a new patient, in every language and spelling', () => {
  for (const [lang, t, yes] of [['hi', 'meena ka baby ka vazan 2.8 kilo', 'haan'], ['hi', 'मीना के बच्चे का वज़न 2.8 किलो', 'हाँ'], ['hi', 'Meena ki bachchi ka wajan 2.8 kilo hai', 'haan'],
    ['en', "Meena's baby weight 2.8 kg", 'yes'], ['en', 'Meena baby weighs 2.8 kilos', 'yes'], ['kn', 'ಮೀನಾ ಮಗು ತೂಕ 2.8 ಕೆಜಿ', 'ಹೌದು'], ['kn', 'ಮೀನಾ ಅವರ ಮಗುವಿನ ತೂಕ 2.8 ಕೆಜಿ', 'ಹೌದು']]) {
    const r = run(lang, t);
    assert.deepEqual([r.state.mode, r.state.draft.patient_id], ['new_baby', null], `${t} -> ${r.say.text}`);
    const line = screenText(r.say.text, r.state, { lang });
    assert.match(line, SCRIPT[lang], line); assert.match(line, /4/);
    const added = step(r.state, yes, lang);
    const baby = added.state.patients.at(-1);
    assert.deepEqual([baby.kind, baby.ward, baby.motherId, added.state.draft.patient_id, added.state.draft.weight_kg], ['newborn', 4, 'p4', baby.id, 2.8], t);
    const saved = step(added.state, yes, lang);
    assert.deepEqual(saved.state.visits.map(v => [v.patient_id, v.weight_kg, v.visit_type]), [[baby.id, 2.8, 'newborn']], t);
  }
});

test('a low birth weight is flagged for the baby, never for the mother', () => {
  const r = run('hi', 'Meena ka baby ka vajan 2.1 kilo');
  assert.deepEqual(r.show.flags, ['low_birth_weight']);
  const saved = run('hi', 'Meena ka baby ka vajan 2.1 kilo', 'haan', 'haan').state;
  assert.equal(saved.patients.find(p => p.id === saved.visits[0].patient_id).motherId, 'p4');
  assert.match(JSON.stringify(toFhir(saved, TODAY)), /Meena's baby/);
});

test('after that, "Meena" is the mother and "Meena ka baby" is the same baby', () => {
  const s = run('hi', 'Meena ka baby ka vajan 2.8 kilo', 'haan', 'haan').state;
  assert.equal(step(s, 'Meena ko goli di').state.draft.patient_id, 'p4');
  const again = step(s, 'Meena ka baby ka vajan 3 kilo');
  assert.deepEqual([again.state.mode, again.state.draft.patient_id, again.state.patients.length], ['readback', s.patients.at(-1).id, s.patients.length]);
});

test('during the mother\'s open visit, the baby\'s weight does not enter her record', () => {
  for (const t of ['Meena ka baby ka vajan 2.8 kilo', 'baby ka vajan 2.8 kilo', 'bachche ka vazan 2.8 kilo']) {
    const r = run('hi', 'Meena ko goli di', t);
    assert.deepEqual([r.state.draft.patient_id, r.state.draft.weight_kg], ['p4', null], `${t} -> ${r.say.text}`);
  }
});

test('mother and baby in one sentence: asks for one at a time and stores neither', () => {
  for (const lang of ['hi', 'en', 'kn']) {
    const r = run(lang, lang === 'kn' ? 'ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80 ಮಗುವಿನ ತೂಕ 2.8 ಕೆಜಿ' : 'Pooja BP 120 by 80, baby weight 2.8 kg');
    assert.deepEqual([r.state.mode, r.state.draft, r.state.visits.length], ['idle', null, 0], lang);
    assert.match(screenText(r.say.text, r.state, { lang }), SCRIPT[lang]);
  }
  // Only the mother has a reading: it is her visit.
  assert.equal(run('hi', 'Pooja ka baby hua hai, Pooja ka BP 120 by 80').state.draft.patient_id, 'p5');
});

test('two Sunitas: the ward is asked first, then the baby is offered', () => {
  const r = run('hi', 'Sunita ka baby vajan 2.8 kilo', 'ward 5');
  assert.equal(r.state.mode, 'new_baby');
  const done = step(r.state, 'haan').state;
  assert.deepEqual([done.patients.at(-1).motherId, done.patients.at(-1).ward], ['p2', 5]);
});

test('"no" keeps the weight out of the mother\'s record; a pregnant woman of 2.8 kg is questioned', () => {
  const no = run('hi', 'Meena ka baby ka vajan 2.8 kilo', 'nahi');
  assert.deepEqual([no.state.patients.length, no.state.visits.length, no.state.mode], [6, 0, 'need_name']);
  const light = run('hi', 'Pooja ka vajan 2.8 kilo, BP nahi liya');
  assert.deepEqual([light.state.mode, light.state.pending], ['fix', 'weight_kg']);
  for (const lang of ['hi', 'en', 'kn']) assert.match(screenText(light.say.text, light.state, { lang, patient: light.show.patient }), /2\.8/);
});

test('babies and children already on the list work as before, and an open question survives a reload', () => {
  assert.equal(run('hi', 'Rekha ka baby ka vazan 2.8 kilo').state.draft.patient_id, 'p3');
  assert.equal(run('hi', 'Kamla Devi ke bachche ko teeka laga').state.draft.patient_id, 'p6');
  const open = run('hi', 'Meena ka baby ka vajan 2.8 kilo').state;
  assert.equal(restore(structuredClone(open)).mode, 'new_baby');
});
