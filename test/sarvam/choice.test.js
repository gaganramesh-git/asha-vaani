// Goal evals S08-S10: which engine listens, what the switch says, and Sarvam's own script.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sarvamReady, chooseEngine, initialChoice, engineLabel, COOL_OFF_MS, STT_STORE } from '../../public/stt.js';
import { handle, initialState } from '../../public/core.js';

const ready = { ok: true, reason: null };
const base = { choice: 'sarvam', ready, online: true, browserVoice: true, failedAt: 0, now: 10_000_000 };

test('S08 Sarvam is ready only with a server key, a secure page and a microphone', () => {
  assert.deepEqual(sarvamReady({ config: { sarvam: true }, secure: true, mic: true }), { ok: true, reason: null });
  assert.equal(sarvamReady({ config: null, secure: true, mic: true }).reason, 'no-server');
  assert.equal(sarvamReady({ config: { sarvam: false }, secure: true, mic: true }).reason, 'no-key');
  assert.equal(sarvamReady({ config: { sarvam: true }, secure: false, mic: true }).reason, 'not-secure');
  assert.equal(sarvamReady({ config: { sarvam: true }, secure: true, mic: false }).reason, 'no-mic');
});

test('S08 chosen and ready, Sarvam listens', () => {
  assert.deepEqual(chooseEngine(base), { engine: 'sarvam', reason: null });
});

test('S08 when Sarvam cannot work, the phone listens and says why', () => {
  for (const reason of ['no-server', 'no-key', 'not-secure', 'no-mic']) {
    assert.deepEqual(chooseEngine({ ...base, ready: { ok: false, reason } }), { engine: 'browser', reason });
  }
  assert.deepEqual(chooseEngine({ ...base, online: false }), { engine: 'browser', reason: 'offline' });
});

test('S08 after a Sarvam failure the phone listens for the cooling-off time, then Sarvam again', () => {
  const failedAt = base.now - 1000;
  assert.deepEqual(chooseEngine({ ...base, failedAt }), { engine: 'browser', reason: 'after-failure' });
  assert.deepEqual(chooseEngine({ ...base, failedAt, now: failedAt + COOL_OFF_MS + 1 }), { engine: 'sarvam', reason: null });
  assert.ok(COOL_OFF_MS >= 60_000 && COOL_OFF_MS <= 5 * 60_000);
});

test('S08 choosing Phone never uses Sarvam; with no voice at all she types', () => {
  assert.deepEqual(chooseEngine({ ...base, choice: 'browser' }), { engine: 'browser', reason: null });
  assert.deepEqual(chooseEngine({ ...base, choice: 'browser', browserVoice: false }), { engine: 'typing', reason: 'no-voice' });
  assert.deepEqual(chooseEngine({ ...base, browserVoice: false, online: false }), { engine: 'typing', reason: 'offline' });
  assert.deepEqual(chooseEngine({ ...base, browserVoice: false }), { engine: 'sarvam', reason: null }, 'Sarvam works without browser speech');
});

test('S09 the switch starts on Sarvam when it is ready, else Phone, and keeps her own choice', () => {
  assert.equal(initialChoice(null, ready), 'sarvam');
  assert.equal(initialChoice(null, { ok: false, reason: 'no-key' }), 'browser');
  assert.equal(initialChoice('browser', ready), 'browser');
  assert.equal(initialChoice('sarvam', { ok: false, reason: 'no-key' }), 'sarvam', 'kept; the label explains the fallback');
  assert.equal(initialChoice('junk', ready), 'sarvam');
  assert.equal(typeof STT_STORE, 'string');
});

test('S09 the label names the engine in use, with the reason, in Hindi, English and Kannada', () => {
  const states = [
    { engine: 'sarvam', reason: null }, { engine: 'browser', reason: null }, { engine: 'typing', reason: 'no-voice' },
    ...['no-server', 'no-key', 'not-secure', 'no-mic', 'offline', 'after-failure'].map(reason => ({ engine: 'browser', reason })),
  ];
  for (const s of states) {
    const [hi, en, kn] = ['hi', 'en', 'kn'].map(l => engineLabel(l, s));
    for (const text of [hi, en, kn]) assert.ok(text && text.length > 3, `${JSON.stringify(s)}: ${text}`);
    assert.match(kn, /[ಀ-೿]/, `Kannada text for ${JSON.stringify(s)}`);
    assert.match(hi, /[ऀ-ॿ]/, `Hindi text for ${JSON.stringify(s)}`);
    assert.match(en, s.engine === 'sarvam' ? /Sarvam/ : s.engine === 'typing' ? /[Tt]yp/ : /[Pp]hone/);
    assert.notEqual(en, hi); assert.notEqual(en, kn);
  }
  // Each reason reads differently, so the label really says why.
  const reasons = ['no-server', 'no-key', 'not-secure', 'no-mic', 'offline', 'after-failure'].map(reason => engineLabel('en', { engine: 'browser', reason }));
  assert.equal(new Set(reasons).size, reasons.length);
});

test('S09 the page has the switch with Hindi, English and Kannada labels', () => {
  const html = readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');
  const sarvam = html.match(/<button[^>]*id="stt-sarvam"[^>]*>/)?.[0];
  const phone = html.match(/<button[^>]*id="stt-browser"[^>]*>/)?.[0];
  assert.ok(sarvam && phone, 'both switch buttons exist');
  assert.match(phone, /data-en="Phone"/);
  assert.match(phone, /data-kn="[^"]*[ಀ-೿]/);
  assert.match(html, /id="stt"[^>]*role="group"[^>]*data-en-label="[^"]+"[^>]*data-kn-label="[^"]+"/);
  assert.ok(!/Wispr/i.test(html), 'no Wispr left on the page');
});

const visit = (text, lang) => handle(initialState(), text, { today: '2026-12-10', lang }).state.draft;
test('S10 Sarvam transcripts in Devanagari and Kannada script give the same visit as Roman text', () => {
  const roman = visit('Pooja ka BP 150 by 95 tha', 'hi');
  for (const [text, lang] of [['पूजा का बीपी 150 बाय 95 था', 'hi'], ['ಪೂಜಾ ಅವರ ಬಿಪಿ 150 ಬೈ 95 ಇತ್ತು', 'kn'], ['Pooja BP was 150 by 95', 'en']]) {
    const d = visit(text, lang);
    assert.equal(d.patient_id, roman.patient_id, text);
    assert.equal(d.bp_systolic, 150, text);
    assert.equal(d.bp_diastolic, 95, text);
  }
});
