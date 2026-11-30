import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState, restore } from '../public/core.js';
import { screenText, spokenEnglish } from '../public/messages.js';

const run = (lang, ...turns) => turns.reduce((r, t) => handle(r.state, t, { today: '2026-11-30', lang }), { state: initialState() });
const geeta = r => r.state.patients.find(p => p.name === 'Geeta Devi');

test('new patient: ward and pregnancy are asked, and a high BP is flagged', () => {
  for (const [lang, ...turns] of [
    ['en', 'Geeta Devi BP 160 by 110', 'yes', 'ward 2', 'yes'],
    ['en', 'Geeta Devi BP 160 by 110', 'yes', 'ward two', 'she is pregnant'],
    ['hi', 'गीता देवी का बीपी 160 बाय 110', 'हाँ', 'वार्ड दो', 'हाँ'],
    ['hi', 'Geeta Devi ka BP 160 by 110', 'haan', 'do', 'haan pregnant hai'],
    ['en', 'Geeta Devi ward 2 BP 160 by 110', 'yes', 'yes'],
    ['en', 'Geeta Devi pregnant BP 160 by 110', 'yes', 'ward 2'],
    ['en', 'Geeta Devi ward 2 seven months pregnant BP 160 by 110', 'yes'],
  ]) {
    const r = run(lang, ...turns);
    assert.deepEqual([geeta(r) ?? r.state.patients.at(-1), r.show.flags, r.state.mode].map((x, i) => (i ? x : [x.ward, x.kind])), [[2, 'pregnant'], ['bp_pregnancy'], 'readback'], turns.join(' | '));
    assert.equal(run(lang, ...turns, 'haan').state.visits.length, 1);
  }
});

test('new patient: not pregnant, baby, and cancel', () => {
  for (const no of ['no', 'nahi', 'she is not pregnant', 'pregnant nahi hai']) {
    const r = run('en', 'Geeta Devi BP 160 by 110', 'yes', 'ward 2', no);
    assert.deepEqual([geeta(r).kind, r.show.flags, r.state.draft.visit_type], ['other', [], null], no);
  }
  assert.deepEqual(run('en', 'Geeta Devi not pregnant BP 160 by 110', 'yes', 'ward 2', 'no').show.flags, []);
  assert.deepEqual(run('en', 'Geeta Devi baby weight 2.2 kg', 'yes', 'ward 2').show.flags, ['low_birth_weight']);
  assert.equal(geeta(run('en', 'Geeta Devi BP 160 by 110', 'yes', 'ward 2', 'cancel')), undefined);
});

test('new patient: nothing is guessed', () => {
  for (const t of ['hmm', 'not ward 3', 'ward 3 or 4', 'no', 'ward 0', '2.5', 'ward 500', "I don't know"]) {
    const r = run('en', 'Geeta Devi BP 160 by 110', 'yes', t);
    assert.deepEqual([r.state.mode, geeta(r)], ['new_ward', undefined], t);
  }
  for (const t of ['hmm', "I don't know", 'not sure', 'maybe', 'pata nahi', 'is she pregnant']) assert.equal(run('en', 'Geeta Devi BP 160 by 110', 'yes', 'ward 2', t).state.mode, 'new_kind', t);
  // A correction in the middle changes the reading, never the ward.
  const r = run('en', 'Geeta Devi BP 160 by 110', 'yes', 'BP 120 by 80', 'ward 2', 'no');
  assert.deepEqual([r.state.draft.bp_systolic, geeta(r).ward], [120, 2]);
  assert.equal(run('en', 'Geeta Devi BP 160 by 110', 'yes', "Pooja's BP 120 by 80").state.draft.bp_systolic, 160);
});

test('new patient: both languages show and say the questions', () => {
  for (const turns of [['Geeta Devi BP 160 by 110', 'yes'], ['Geeta Devi BP 160 by 110', 'yes', 'ward 2']]) {
    const r = run('en', ...turns);
    assert.doesNotMatch(screenText(r.say.text, r.state, {}).replace('Geeta', ''), /[A-Za-z]{2}/);
    for (const text of [screenText(r.say.text, r.state, { lang: 'en' }), spokenEnglish(r.say.text, r.state, { show: r.show })]) assert.match(text, turns.length === 2 ? /^Which ward is Geeta Devi in\?$/ : /^Is Geeta Devi pregnant\?$/);
  }
});

test('damaged saved data never breaks the app, and saved visits are kept', () => {
  const good = run('en', "Pooja's BP 150 by 95", 'yes', "Meena's Hb 11").state;
  assert.deepEqual(restore(structuredClone(good)), good);
  for (const broken of [{ mode: 'oldmode' }, { mode: 'toString' }, { mode: undefined }, { mode: 'readback', draft: null }, { draft: {} }, { candidates: null }, { confirmed: 'x' }, { mode: 'pick', candidates: [] }, { mode: 'fix', pending: null }, { mode: 'fix', pending: 'x' }, { mode: 'new_ward', newName: null }, { draft: { ...good.draft, patient_id: 'p99' } }]) {
    const state = restore({ ...structuredClone(good), ...broken });
    assert.equal(state.mode, 'idle', JSON.stringify(broken));
    assert.equal(state.visits.length, 1);
    assert.equal(handle(state, "Pooja's BP 120 by 80", { today: '2026-11-30', lang: 'en' }).state.mode, 'readback');
  }
  for (const junk of [null, 5, 'x', [], {}, { patients: 'a', visits: 'b' }, { patients: [null], visits: [null, 3] }]) {
    const state = restore(junk);
    assert.ok(state.patients.length && Array.isArray(state.visits));
    for (const t of ["Pooja's BP 120 by 80", 'who do I visit tomorrow', 'how many visits this month', 'I referred her']) handle(state, t, { today: '2026-11-30', lang: 'en' });
  }
  const odd = restore({ ...initialState(), visits: [{ patient_id: 'gone', date: '2026-11-01', flags: ['bp_pregnancy'] }, { patient_id: 'p5' }, good.visits[0]] });
  assert.ok(odd.visits.some(v => v.patient_id === 'p5' && v.bp_systolic === 150));
  for (const t of ['I referred her', 'I referred her', 'how many visits this month']) handle(odd, t, { today: '2026-11-30', lang: 'en' });
});
