// Goal evals S13-S15: replies are spoken in the page's language, by the phone's voice or by Sarvam's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeSarvam, relay, KEY, VOICE_REPLY } from './fake-sarvam.js';
import { handle, initialState } from '../../public/core.js';
import { spokenEnglish, spokenKannada } from '../../public/messages.js';

async function withRelay(opts, fn) {
  const sarvam = await fakeSarvam();
  sarvam.reply(VOICE_REPLY);
  const r = await relay({ sarvam, ...opts });
  try { await fn(r, sarvam); } finally { await r.close(); await sarvam.close(); }
}

// ---------- S13: the server's voice relay ----------
test('S13 /api/speak sends the reply text and language with the key header, and returns the audio', async () => {
  await withRelay({}, async (r, sarvam) => {
    for (const [lang, code, text] of [['kn', 'kn-IN', 'ಯಾರ ಭೇಟಿ? ಹೆಸರು ಹೇಳಿ.'], ['hi', 'hi-IN', 'किस मरीज़ की विज़िट थी?'], ['en', 'en-IN', 'Whose visit was it?']]) {
      const res = await r.speak({ text, lang });
      assert.equal(res.status, 200, res.text);
      assert.equal(res.json.audio, VOICE_REPLY.body.audios[0]);
      assert.equal(res.json.type, 'audio/mpeg');
      const call = sarvam.calls.at(-1);
      assert.equal(call.url, '/text-to-speech');
      assert.equal(call.key, KEY);
      assert.deepEqual(call.json, { text, language_code: code, output_audio_codec: 'mp3' });
    }
  });
  await withRelay({ speaker: 'kavitha' }, async (r, sarvam) => {
    await r.speak({ text: 'ಸರಿ', lang: 'kn' });
    assert.equal(sarvam.calls.at(-1).json.speaker, 'kavitha', 'a configured voice is passed on');
  });
});

test('S13 /api/speak refuses bad requests, needs a key, and maps each Sarvam failure to one reason', async () => {
  await withRelay({}, async (r, sarvam) => {
    for (const body of [{ lang: 'kn' }, { text: '', lang: 'kn' }, { text: 'hi', lang: 'fr' }, { text: 'x'.repeat(1001), lang: 'en' }]) {
      assert.equal((await r.speak(body)).status, 400, JSON.stringify(body).slice(0, 40));
    }
    assert.equal((await r.speak({ text: 'hi', lang: 'en' }, { Origin: 'https://evil.example' })).status, 403);
    assert.equal((await r.speak('text=hi', { 'Content-Type': 'text/plain' })).status, 403);
    assert.equal(sarvam.calls.length, 0, 'refused requests never reach Sarvam');
    for (const [reply, status, reason] of [
      [{ status: 402, body: { error: { code: 'insufficient_quota_error', message: 'no credit' } } }, 402, 'no-credit'],
      [{ status: 403, body: { error: { code: 'invalid_api_key_error', message: `bad key ${KEY}` } } }, 502, 'bad-key'],
      [{ status: 429, body: { error: { code: 'rate_limit_exceeded_error' } } }, 429, 'busy'],
      [{ status: 500, body: { error: { code: 'internal_server_error' } } }, 502, 'upstream'],
      [{ status: 200, body: { request_id: 'x', audios: [] } }, 502, 'upstream'],
      [{ hang: true }, 504, 'timeout'],
    ]) {
      sarvam.reply(reply);
      const res = await r.speak({ text: 'ಸರಿ', lang: 'kn' });
      assert.deepEqual([res.status, res.json.reason], [status, reason], JSON.stringify(reply).slice(0, 60));
      assert.ok(!res.text.includes(KEY));
    }
    assert.ok(r.logs.length > 0 && r.logs.every(l => !l.includes(KEY) && !l.includes('bad key')), 'logs carry the reason only');
  });
  await withRelay({ key: '' }, async (r, sarvam) => {
    const res = await r.speak({ text: 'ಸರಿ', lang: 'kn' });
    assert.deepEqual([res.status, res.json.reason], [503, 'no-key']);
    assert.equal(sarvam.calls.length, 0);
  });
});

test('S13 speaking has its own per-minute cap, separate from listening', async () => {
  let t = 0;
  await withRelay({ now: () => t }, async r => {
    for (let i = 0; i < 30; i++) assert.equal((await r.speak({ text: 'ok', lang: 'en' })).status, 200, `call ${i + 1}`);
    assert.equal((await r.speak({ text: 'ok', lang: 'en' })).json.reason, 'busy');
    t += 61_000;
    assert.equal((await r.speak({ text: 'ok', lang: 'en' })).status, 200, 'the cap resets after a minute');
  });
});

// ---------- S14: which voice reads a reply ----------
const voices = list => list.map(([lang, name]) => ({ lang, name }));
const WINDOWS = voices([['en-US', 'Microsoft Zira'], ['en-IN', 'Microsoft Heera'], ['hi-IN', 'Google हिन्दी']]);
const realFetch = globalThis.fetch;

function browser(t, { deviceVoices = WINDOWS, online = true, voiceReply = { ok: true, json: { audio: 'QUJD', type: 'audio/mpeg' } } } = {}) {
  const log = { spoken: [], posted: [], played: [], paused: 0 };
  globalThis.speechSynthesis = { getVoices: () => deviceVoices, cancel() {}, speak: u => { log.spoken.push(u); log.utterance = u; } };
  globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  globalThis.Audio = class {
    constructor(src) { this.src = src; log.audio = this; }
    play() { log.played.push(this.src); return Promise.resolve(); }
    pause() { log.paused++; }
  };
  globalThis.fetch = async (url, opts) => {
    log.posted.push({ url, body: JSON.parse(opts.body) });
    if (opts.signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    if (voiceReply === 'throw') throw new TypeError('offline');
    return { ok: voiceReply.ok, json: async () => voiceReply.json };
  };
  Object.defineProperty(globalThis.navigator, 'onLine', { value: online, configurable: true });
  t.after(() => { delete globalThis.speechSynthesis; delete globalThis.SpeechSynthesisUtterance; delete globalThis.Audio; globalThis.fetch = realFetch; });
  return log;
}
const tick = () => new Promise(r => setTimeout(r, 0));
const speech = await import('../../public/speech.js');

test('S14 the phone voice is used for its own language; Kannada with no phone voice goes to Sarvam; nothing at all leaves a note', t => {
  browser(t);
  speech.setCloudVoice(true);
  assert.equal(speech.voiceFor('hi', { voices: WINDOWS, online: true }), 'device');
  assert.equal(speech.voiceFor('en', { voices: WINDOWS, online: true }), 'device');
  assert.equal(speech.voiceFor('kn', { voices: WINDOWS, online: true }), 'sarvam', 'Windows has no Kannada voice');
  assert.equal(speech.voiceFor('kn', { voices: [...WINDOWS, { lang: 'kn-IN', name: 'Google ಕನ್ನಡ' }], online: true }), 'device');
  assert.equal(speech.voiceFor('en', { voices: voices([['en-GB', 'UK']]), online: true }), 'device', 'any English voice will do');
  assert.equal(speech.voiceFor('kn', { voices: voices([['kok-IN', 'Konkani']]), online: true }), 'sarvam', '"kok" is not Kannada');
  assert.equal(speech.voiceFor('kn', { voices: WINDOWS, online: false }), 'none', 'Sarvam needs a connection');
  speech.setCloudVoice(false);
  assert.equal(speech.voiceFor('kn', { voices: WINDOWS, online: true }), 'none', 'no key on the server');
  assert.equal(speech.voiceFor('hi', { voices: [], online: true }), 'none');
});

test('S14 a Kannada reply with no phone voice is fetched from Sarvam and played; the next step runs once it ends', async t => {
  const log = browser(t);
  speech.setCloudVoice(true);
  let done = 0;
  assert.equal(speech.speak('ಯಾರ ಭೇಟಿ? ಹೆಸರು ಹೇಳಿ.', () => done++, 'kn'), 'sarvam');
  await tick(); await tick();
  assert.deepEqual(log.posted, [{ url: '/api/speak', body: { text: 'ಯಾರ ಭೇಟಿ? ಹೆಸರು ಹೇಳಿ.', lang: 'kn' } }]);
  assert.deepEqual(log.played, ['data:audio/mpeg;base64,QUJD']);
  assert.equal(log.spoken.length, 0, 'no phone voice was used');
  assert.equal(done, 0, 'still playing');
  log.audio.onended();
  log.audio.onended();
  assert.equal(done, 1);
});

test('S14 Hindi and English use the phone voice; Hindi is spoken in Devanagari', t => {
  const log = browser(t);
  speech.setCloudVoice(true);
  assert.equal(speech.speak('Kis patient ka visit tha?', () => {}, 'hi'), 'device');
  assert.equal(log.utterance.voice.lang, 'hi-IN');
  assert.match(log.utterance.text, /[ऀ-ॿ]/, log.utterance.text);
  assert.equal(speech.speak('Whose visit was it?', () => {}, 'en'), 'device');
  assert.equal(log.utterance.voice.lang, 'en-IN');
  assert.equal(log.posted.length, 0);
});

test('S14 when Sarvam cannot speak, the reply stays on screen and the next step still runs once', async t => {
  for (const voiceReply of [{ ok: false, json: { reason: 'no-credit' } }, 'throw']) {
    const log = browser(t, { voiceReply });
    speech.setCloudVoice(true);
    let done = 0;
    speech.speak('ಸರಿ', () => done++, 'kn');
    await tick(); await tick();
    assert.equal(log.played.length, 0);
    assert.equal(done, 1, String(voiceReply.ok ?? voiceReply));
  }
  browser(t, { deviceVoices: [] });
  speech.setCloudVoice(false);
  let done = 0;
  assert.equal(speech.speak('ಸರಿ', () => done++, 'kn'), 'none');
  assert.equal(done, 1);
});

test('S14 tapping the mic stops Sarvam speaking at once, and a late answer is never played', async t => {
  const log = browser(t);
  speech.setCloudVoice(true);
  let done = 0;
  speech.speak('ಯಾರ ಭೇಟಿ?', () => done++, 'kn');
  speech.stopSpeaking();
  assert.equal(done, 1);
  await tick(); await tick();
  assert.equal(log.played.length, 0, 'the answer arrived after she moved on');
  assert.equal(done, 1);
  speech.speak('ಸರಿ', () => done++, 'kn');
  await tick(); await tick();
  speech.stopSpeaking();
  assert.equal(log.paused, 1, 'playing audio is paused');
  assert.equal(done, 2);
});

// ---------- S15: every reply in the page's language ----------
const HINDI_WORDS = /\b(hai|hain|ka|ki|ko|kya|nahi|boliye|kijiye|tha|thi|wali|wala|kaunsa|kal|aapko|baaki|likh|diya|mein|aur|sahi|haan|kis|kaun|dobara|pehle|ye|yeh|abhi|koi|liya)\b/i;
const NAMES = /\b(Pooja|Puja|Sunita|Rekha|Meena|Kamla|Kamala|Lakshmi|Devi|Yadav)\b/gi;
const run = (lang, turns) => turns.reduce((r, t) => handle(r.state, t, { today: '2026-12-10', lang }), { state: initialState() });
const spoken = (lang, r) => {
  const opts = { patient: r.show.patient, saved: r.show.saved, monthCount: r.state.visits.length, show: r.show, names: [] };
  return (lang === 'kn' ? spokenKannada : spokenEnglish)(r.say.text, r.state, opts);
};

test('S15 every kind of reply is spoken in Kannada script, with no Hindi left in', () => {
  for (const turns of [
    ['ಪೂಜಾ'], ['ಏನೋ ಹೇಳಿದೆ'], ['ಬಿಪಿ 120 ಬೈ 80'], ['ಐರನ್ ಕೊಟ್ಟೆ'], ['ಪೂಜಾ ಬಿಪಿ 160 ಬೈ 110'], ['ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80', 'ಹೌದು'],
    ['ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80', 'ಇಲ್ಲ'], ['ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80', 'ಏನೋ'], ['ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80', 'ರದ್ದು'], ['ಸುನೀತಾ ಬಿಪಿ 120 ಬೈ 80'],
    ['ಸುನೀತಾ ಬಿಪಿ 120 ಬೈ 80', 'ಮೂರು'], ['ಪೂಜಾ ಐರನ್ ಕೊಟ್ಟೆ'], ['ಪೂಜಾ ಬಿಪಿ 410 ಬೈ 90'], ['ಪೂಜಾ ಬಿಪಿ 80 ಬೈ 120'], ['ಪೂಜಾ ಎಚ್ ಬಿ 6.5'],
    ['ರೇಖಾ ಮಗು ತೂಕ 2.2 ಕೆಜಿ'], ['ರೇಖಾ ಮಗು 5 ದಿನ ತೂಕ 2.8 ಕೆಜಿ', 'ಹೌದು'], ['ರೇಖಾ ಬಿಪಿ 150 ಬೈ 100'], ['ಲಕ್ಷ್ಮಿ ಬಿಪಿ 120 ಬೈ 80'],
    ['ಲಕ್ಷ್ಮಿ ಬಿಪಿ 120 ಬೈ 80', 'ಹೌದು'], ['ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80 ರಕ್ತಸ್ರಾವ'], ['ನಾಳೆ ಯಾರ ಮನೆಗೆ ಹೋಗಬೇಕು'], ['ನನ್ನ ವರದಿ ತೋರಿಸು'],
    ['ಯಾರಿಗೆ ಅಪಾಯ ಇದೆ'], ['ಬಾಕಿ ಭೇಟಿ'], ['ರೆಫರಲ್ ಬಾಕಿ'], ['ಹೌದು'], ['ಇಲ್ಲ'], ['ರದ್ದು'],
  ]) {
    const line = spoken('kn', run('kn', turns));
    assert.match(line, /[ಀ-೿]/, `${turns.join(' | ')} -> ${line}`);
    assert.doesNotMatch(line.replace(NAMES, ''), HINDI_WORDS, `${turns.join(' | ')} -> ${line}`);
  }
});

test('S15 every kind of reply is spoken in English, with no Hindi left in', () => {
  for (const turns of [
    ['Pooja'], ['something random'], ['BP 120 by 80'], ['Pooja BP 160 by 110'], ['Pooja BP 120 by 80', 'yes'], ['Pooja BP 120 by 80', 'no'],
    ['Pooja BP 120 by 80', 'maybe'], ['Pooja BP 120 by 80', 'cancel'], ['Sunita BP 120 by 80'], ['Sunita BP 120 by 80', 'three'],
    ['Pooja gave iron'], ['Pooja BP 80 by 120'], ['Rekha baby weight 2.2 kg'], ['Rekha baby 5 days weight 2.8 kg', 'yes'],
    ['Rekha BP 150 by 100'], ['Lakshmi BP 120 by 80'], ['Lakshmi BP 120 by 80', 'yes'], ['who do I visit tomorrow'],
    ['show my monthly report'], ['who is at risk'], ['pending referrals'], ['yes'], ['cancel'],
  ]) {
    const line = spoken('en', run('en', turns));
    assert.doesNotMatch(line, /[ऀ-ॿಀ-೿]/, `${turns.join(' | ')} -> ${line}`);
    assert.doesNotMatch(line.replace(NAMES, ''), HINDI_WORDS, `${turns.join(' | ')} -> ${line}`);
  }
});
