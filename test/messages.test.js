import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState } from '../public/core.js';
import { screenText, mustHaveFullBp } from '../public/messages.js';

const FLOWS = [
  ['Sunita Devi, BP 140 by 90, iron diye', 'kuch bhi', 'teen', 'kuch', 'nahi', 'haan', 'nahi 150', 'haan', 'haan'],
  ['Pooja ka BP 150 by 95 tha', 'Rekha ka weight 2 kilo', 'refer kar diya', 'cancel'],
  ['Pooja ka BP theek tha', 'kuch', 'pata nahi', 'haan'], ['Pooja ka BP 410 by 90', 'haan', 'pata nahi'],
  ['Pooja ka BP 120 by 80, phir 160 by 100'], ['Pooja ka Hb 2 hafte pehle 6 tha', 'kuch'],
  ['Pooja ka BP 150 by 90', 'haan', 'refer kar diya', 'refer kar diya', 'Kal kiske paas jaana hai', 'Is mahine kitna kaam hua'],
  ['Is mahine kitna kaam hua'], ['chai bana do na'], ['BP 120 by 80 tha aaj', 'Mohan', 'cancel'], ['a b c d'],
  ['Geeta Devi ka BP 120 by 80', 'kuch', 'nahi'], ['Pooje ka Hb 6', 'kuch'],
];

function everyScreen() {
  const screens = [];
  for (const flow of FLOWS) {
    let state = initialState();
    for (const said of flow) {
      const r = handle(state, said, { today: '2026-11-30', typed: true });
      state = r.state;
      screens.push({ said, shown: screenText(r.say.text, state, { patient: r.show.patient, saved: r.show.saved, monthCount: 1 }) });
    }
  }
  return screens;
}

test('every reply has a short Hindi screen line: no leftover Roman words or spelled-out BP', () => {
  for (const { said, shown } of everyScreen()) {
    const roman = shown.replace(/Geeta|Mohan/g, '').match(/[A-Za-z]{2,}/g);
    assert.equal(roman, null, `after "${said}": ${shown}`);
    assert.ok(shown.length <= 90, `too long after "${said}": ${shown}`);
    assert.doesNotMatch(shown, /सौ/, `spelled-out number after "${said}": ${shown}`);
  }
});

test('an impossible value is called impossible', () => {
  const r = handle(initialState(), 'Pooja ka BP 410 by 90', { today: '2026-11-30' });
  assert.match(screenText(r.say.text, r.state, { patient: r.show.patient }), /410 नहीं हो सकता/);
});

test('"pata nahi" is withheld, with the reason, when the known half is already dangerous', () => {
  const r = handle(initialState(), 'Pooja ka BP by 90 tha', { today: '2026-11-30' });
  assert.equal(mustHaveFullBp(r.state, r.show.patient), true);
  assert.match(screenText(r.say.text, r.state, { patient: r.show.patient }), /90 ज़्यादा है/);
});

test('saying radd in Hindi cancels, matching the button label', () => {
  const open = handle(initialState(), 'Pooja ka BP 120 by 80 tha', { today: '2026-11-30' });
  assert.equal(handle(open.state, 'रद्द करें', { today: '2026-11-30' }).state.draft, null);
});
