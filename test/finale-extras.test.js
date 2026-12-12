// Four changes: swapped BP, high-risk list, next-visit suggestion, FHIR export.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState, sampleVisits, highRisk, suggestVisit } from '../public/core.js';
import { toFhir } from '../public/fhir.js';
import { screenText, spokenEnglish, spokenKannada } from '../public/messages.js';

const TODAY = '2026-12-12';
const run = (lang, ...turns) => turns.reduce((r, t) => handle(r.state, t, { today: TODAY, lang }), { state: initialState() });
const SCRIPT = { hi: /[ऀ-ॿ]/, en: /^[^ऀ-෿]*$/, kn: /[ಀ-೿]/ };

test('a BP whose lower number is not below the upper one is asked again, never stored', () => {
  for (const [lang, t] of [['hi', 'Pooja ka BP 80 by 120'], ['en', 'Pooja BP 90 over 140'], ['en', 'Pooja BP 100 by 100'], ['kn', 'ಪೂಜಾ ಬಿಪಿ 80 ಬೈ 120']]) {
    const r = run(lang, t);
    assert.deepEqual([r.state.mode, r.state.draft.bp_systolic, r.state.draft.bp_diastolic], ['fix', null, null], t);
    const line = screenText(r.say.text, r.state, { lang });
    assert.match(line, SCRIPT[lang]); assert.doesNotMatch(line, /boliye|wala/);
    const fixed = handle(r.state, '120 by 80', { today: TODAY, lang });
    assert.deepEqual([fixed.state.draft.bp_systolic, fixed.state.draft.bp_diastolic, fixed.state.mode], [120, 80, 'readback'], t);
  }
  // A correction can create the same mistake.
  const c = run('hi', 'Pooja ka BP 120 by 80', 'neeche wala 130');
  assert.equal(c.state.mode, 'fix');
  assert.equal(handle(c.state, 'haan', { today: TODAY }).state.visits.length, 0);
});

test('high-risk list: every patient with a danger sign, waiting ones first, also by voice', () => {
  const s = { ...initialState(), visits: sampleVisits(TODAY) };
  assert.deepEqual(highRisk(s).map(h => [h.patient.id, h.status]), [['p5', 'refer'], ['p3', 'seen']]);
  for (const [lang, t] of [['hi', 'khatra kisko hai'], ['hi', 'high risk kaun hai'], ['hi', 'खतरा किसको है'], ['en', 'who is high risk'], ['en', 'list the high risk patients'], ['kn', 'ಯಾರಿಗೆ ಅಪಾಯ ಇದೆ']]) {
    const r = handle(s, t, { today: TODAY, lang });
    assert.match(r.say.text, /Pooja Yadav.*150\/95.*Rekha/, t);
    const line = screenText(r.say.text, r.state, { lang });
    assert.match(line, SCRIPT[lang], line); assert.match(line, /150\/95/);
  }
  assert.deepEqual(highRisk(initialState()), []);
  assert.match(handle(initialState(), 'who is high risk', { today: TODAY, lang: 'en' }).say.text, /nahi/);
  // Not a question: a visit that mentions danger stays a visit.
  assert.equal(handle(s, 'Pooja ka BP 160 by 110 hai, khatra hai', { today: TODAY }).state.draft.patient_id, 'p5');
});

test('next visit: suggested from the schedule, only when the facts are known, and only set after a yes', () => {
  const v = more => ({ visit_type: null, months_pregnant: null, baby_age_days: null, flags: [], follow_up_date: null, ...more });
  // Newborn home visits: days 3, 7, 14, 21, 28, 42.
  for (const [age, next] of [[1, '2026-12-14'], [3, '2026-12-16'], [5, '2026-12-14'], [28, '2026-12-26'], [42, null]]) assert.equal(suggestVisit(v({ visit_type: 'newborn', baby_age_days: age }), TODAY), next, `day ${age}`);
  // Pregnancy visits: the next window opens at week 14, 28 or 36.
  for (const [months, weeks] of [[2, 14], [5, 28], [7, 36]]) {
    const days = (Date.parse(suggestVisit(v({ visit_type: 'ANC', months_pregnant: months }), TODAY)) - Date.parse(TODAY)) / 86400000;
    assert.ok(Math.abs(months * 30.44 + days - weeks * 7) <= 1, `${months} months`);
  }
  assert.equal(suggestVisit(v({ visit_type: 'ANC', months_pregnant: 9 }), TODAY), null);
  assert.equal(suggestVisit(v({ visit_type: 'ANC' }), TODAY), null, 'months unknown: no guess');
  assert.equal(suggestVisit(v({ visit_type: 'ANC', months_pregnant: 7, flags: ['bp_pregnancy'] }), TODAY), null, 'danger sign: never a routine date');
  assert.equal(suggestVisit(v({ visit_type: 'newborn', baby_age_days: 5, follow_up_date: '2026-12-15' }), TODAY), null, 'she already gave a date');

  for (const [lang, t, yes, no] of [['hi', 'Rekha ka baby 5 din ka hai, vajan 2.8 kilo', 'haan', 'nahi'], ['en', "Rekha's baby is 5 days old, weight 2.8 kg", 'yes', 'no'], ['kn', 'ರೇಖಾ ಮಗು 5 ದಿನ ತೂಕ 2.8 ಕೆಜಿ', 'ಹೌದು', 'ಇಲ್ಲ']]) {
    const saved = run(lang, t, yes);
    assert.deepEqual([saved.state.visits.length, saved.state.mode, saved.state.visits[0].follow_up_date, saved.show.suggest], [1, 'idle', null, '2026-12-14'], t);
    const line = screenText(saved.say.text, saved.state, { lang, saved: true, monthCount: 1, suggest: saved.show.suggest });
    assert.match(line, SCRIPT[lang], line); assert.match(line, /14/);
    const speak = (u) => handle(saved.state, u, { today: TODAY, lang, confidence: 0.9 });
    assert.equal(speak(yes).state.visits[0].follow_up_date, '2026-12-14', `${lang} yes`);
    assert.equal(speak(no).state.visits[0].follow_up_date, null, `${lang} no`);
    assert.equal(speak(yes).state.visits.length, 1, 'no second visit');
    const other = handle(speak('Pooja BP 120 by 80').state, yes, { today: TODAY, lang });
    assert.equal(other.state.visits[0].follow_up_date, null, 'a later yes does not set the old date');
  }
  const en = run('en', "Rekha's baby is 5 days old, weight 2.8 kg", 'yes');
  assert.match(spokenEnglish(en.say.text, en.state, { saved: true, monthCount: 1, suggest: en.show.suggest }), /14 December/);
  assert.match(spokenKannada(en.say.text, en.state, { saved: true, monthCount: 1, suggest: en.show.suggest }), /14/);
});

test('FHIR export: a valid-looking bundle with standard codes, marked as test data, and nothing invented', () => {
  const s = { ...initialState(), visits: sampleVisits(TODAY) };
  const b = toFhir(s, TODAY);
  assert.deepEqual([b.resourceType, b.type, b.meta.tag[0].code], ['Bundle', 'collection', 'HTEST']);
  const all = type => b.entry.map(e => e.resource).filter(r => r.resourceType === type);
  assert.equal(all('Encounter').length, 4);
  assert.deepEqual(all('Patient').map(p => p.id).sort(), ['p3', 'p4', 'p5', 'p6'], 'only patients who were visited');
  const bp = all('Observation').find(o => o.code.coding?.[0].code === '85354-9');
  assert.deepEqual(bp.component.map(c => [c.code.coding[0].code, c.valueQuantity.value, c.valueQuantity.code]), [['8480-6', 150, 'mm[Hg]'], ['8462-4', 95, 'mm[Hg]']]);
  const kg = all('Observation').find(o => o.code.coding?.[0].code === '29463-7');
  assert.deepEqual([kg.valueQuantity.value, kg.valueQuantity.code], [2.3, 'kg']);
  assert.equal(all('Immunization').length, 1);
  assert.deepEqual(all('ServiceRequest').map(r => r.status).sort(), ['completed', 'draft']);
  // Every id is unique and every reference points at something in the bundle.
  const ids = b.entry.map(e => `${e.resource.resourceType}/${e.resource.id}`);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, ref] of JSON.stringify(b).matchAll(/"reference":"([^"]+)"/g)) assert.ok(ids.includes(ref), ref);
  assert.ok(b.entry.every(e => e.fullUrl.endsWith(`${e.resource.resourceType}/${e.resource.id}`)));
  assert.doesNotMatch(JSON.stringify(b), /null|undefined|"gender"|"birthDate"/, 'unknown facts are left out');
  assert.equal(toFhir(initialState(), TODAY).entry, undefined, 'no visits: no entries');
});
