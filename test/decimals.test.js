// Decimals as different browsers write them. A decimal may be read, or asked about, but never cut off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, initialState } from '../public/core.js';

const go = (lang, ...turns) => turns.reduce((r, t) => handle(r.state, t, { today: '2026-12-12', lang, confidence: 0.9 }), { state: initialState() });
const all = (lang, prefix, field, want, forms) => { for (const n of forms) assert.equal(go(lang, `${prefix} ${n}`).state.draft?.[field] ?? null, want, `${lang}: ${prefix} ${n}`); };

test('English decimals, however the browser writes them', () => {
  all('en', "Pooja's Hb is", 'hb', 6.5, ['6.5', '6. 5', '6 .5', '6 . 5', '6,5', '6, 5', '6·5', '6 point 5', 'six point five', 'Six point 5', '6 pt 5', '6 dot 5', 'six dot five', '6-point-5', '6.5.', '6 points 5', '6 decimal 5', '6 and a half', '6.50']);
  all('en', "Rekha's baby weight", 'weight_kg', 2.2, ['2.2 kg', '2 point 2 kg', '2. 2 kg', '2,2 kg', '2, 2 kg', '2.2kg', 'two point two kg', '2 point to kg', 'to point to kg', '2 point two kilos', '2.2 KG.']);
  all('en', "Rekha's baby weight", 'weight_kg', 2.25, ['2.25 kg', '2 point 2 5 kg', 'two point two five kg', '2 point 25 kg']);
});

test('Hindi decimals, including half, quarter and spelling variants', () => {
  all('hi', 'पूजा का एचबी', 'hb', 6.5, ['6.5', '6. 5', '6, 5', '6,5', '६.५', 'छह पॉइंट पांच', 'छः पॉइंट पाँच', 'छ पॉइंट पांच', '6 पॉइंट 5', '6 पॉइन्ट 5', '6 प्वाइंट 5', '6 प्वॉइंट 5', '6 पोइंट 5', '6 पॉईंट 5', '6 पाइंट 5', '6 दशमलव 5', '6 बिंदु 5', '6 डॉट 5', 'साढ़े छह', 'साढे छह', 'साढ़े 6', '6 पॉइंट पांच है।']);
  all('hi', 'रेखा का बेबी वजन', 'weight_kg', 2.2, ['2.2 किलो', 'दो पॉइंट दो किलो', '2. 2 किलो', '2, 2 किलो', '2.2 किलोग्राम', '2.2 केजी', 'दो दशमलव दो किलो']);
  all('hi', 'रेखा का बेबी वजन', 'weight_kg', 2.5, ['ढाई किलो', 'अढ़ाई किलो', '2.5 किलो']);
  all('hi', 'रेखा का बेबी वजन', 'weight_kg', 2.25, ['सवा दो किलो']);
  all('hi', 'रेखा का बेबी वजन', 'weight_kg', 2.75, ['पौने तीन किलो']);
});

test('Kannada decimals, including "and a half"', () => {
  all('kn', 'ಪೂಜಾ ಎಚ್‌ಬಿ', 'hb', 6.5, ['6.5', '6. 5', '6, 5', '6 ಪಾಯಿಂಟ್ 5', '6 ಪಾಯಿಂಟ 5', '6 ಪಾಯಂಟ್ 5', 'ಆರು ಪಾಯಿಂಟ್ ಐದು', 'ಆರೂವರೆ', 'ಆರುವರೆ']);
  all('kn', 'ರೇಖಾ ಮಗು ತೂಕ', 'weight_kg', 2.5, ['ಎರಡೂವರೆ ಕೆಜಿ', '2. 5 ಕೆಜಿ']);
});

test('two separate numbers are never joined into a decimal', () => {
  for (const t of ["Pooja's Hb is 11, 5 tablets given", "Pooja's Hb is 11. 5 iron tablets given", 'Pooja ka Hb 11, 5 mahine pregnant', 'Pooja Hb 11. 2 weeks later again']) assert.equal(go('en', t).state.draft.hb, 11, t);
  const bp = go('en', 'Pooja BP 140,90');
  assert.ok([140, null].includes(bp.state.draft.bp_systolic) && bp.state.draft.bp_systolic !== 140.9);
  const both = go('en', "Pooja's BP 120 by 80. Hb 9, weight 55 kg").state.draft;
  assert.deepEqual([both.bp_systolic, both.bp_diastolic, both.hb, both.weight_kg], [120, 80, 9, 55]);
  const ward = go('en', "Rekha's baby ward 2, 3 kg").state.draft;
  assert.equal(ward.weight_kg, 3);
});

test('"Hb 6 5" with nothing between is asked about, never cut to 6', () => {
  for (const [lang, t, field] of [['en', "Pooja's Hb is 6 5", 'hb'], ['hi', 'पूजा का एचबी 6 5', 'hb'], ['en', "Rekha's baby weight 2 2 kg", 'weight_kg']]) {
    const r = go(lang, t);
    assert.deepEqual([r.state.mode, r.state.pending, r.state.draft[field]], ['fix', field, null], t);
  }
});

test('answering only the number, the Safari way, also works', () => {
  const asked = ["Pooja's Hb is 6 5"];
  for (const [lang, n] of [['en', '6. 5'], ['en', '6, 5'], ['en', 'six point five'], ['hi', '6. 5'], ['hi', 'साढ़े छह']]) assert.equal(go(lang, ...asked, n).state.draft.hb, 6.5, n);
  assert.equal(go('en', "Pooja's Hb is 9, BP not taken", 'no, 9. 5').state.draft.hb, 9.5);
});
