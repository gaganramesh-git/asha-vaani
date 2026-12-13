// Speech in and out. Two interchangeable recognisers: Sarvam (when the server has a key) or the browser's.
// Both report through the same callbacks: onPartial(text), onEnd(), onResult(text, confidence), onError(code).
import { toSpeech } from './devanagari.js';

const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;

export function support() {
  const ua = navigator.userAgent;
  const isChrome = /Chrome\//.test(ua) && !/Edg\/|OPR\//.test(ua);
  if (!globalThis.isSecureContext) return { voice: false, note: 'The mic needs http://localhost or https. Type in the box below instead.' };
  if (!Recognition) return { voice: false, note: 'This browser has no speech recognition. Use Chrome for voice, or type in the box below.' };
  if (!isChrome) return { voice: true, note: 'Voice works best in Chrome. If the mic does not respond, type in the box below.' };
  return { voice: true, note: '' };
}

const SILENCE_MS = 3000;    // a turn ends after this long without new words
const FIRST_WORD_MS = 10000; // how long to wait for her to begin

// Chrome ends a turn at any short pause, so we keep it listening and decide the end ourselves:
// a longer silence, or a tap on the mic. Whatever was heard is delivered exactly once, after listening has ended.
function browserListener(cb, lang) {
  const rec = new Recognition();
  let timer, text = '', confidence, aborted = false, ended = false, error = null;
  const stopAfter = ms => { clearTimeout(timer); timer = setTimeout(() => rec.stop(), ms); };
  rec.lang = { en: 'en-IN', kn: 'kn-IN' }[lang] ?? 'hi-IN';
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 3;
  rec.onresult = e => {
    const results = [...e.results];
    const heard = results.map(r => r[0].transcript.trim()).filter(Boolean).join(' ');
    const scores = results.filter(r => r.isFinal && r[0].confidence > 0).map(r => r[0].confidence);
    confidence = scores.length ? Math.min(...scores) : undefined;
    if (heard !== text) stopAfter(SILENCE_MS);
    text = heard;
    cb.onPartial(text);
  };
  rec.onerror = e => { error = e.error; };
  rec.onend = () => {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    cb.onEnd();
    if (aborted) return;
    if (text) cb.onResult(text, confidence);
    else cb.onError(error ?? 'no-speech');
  };
  rec.start();
  stopAfter(FIRST_WORD_MS);
  return { stop: () => rec.stop(), abort: () => { aborted = true; rec.abort(); } };
}

// Sarvam is sent 16 kHz mono WAV, so the recording is resampled and wrapped in a WAV header here.
async function toWavBase64(blob) {
  const context = new AudioContext();
  const audio = await context.decodeAudioData(await blob.arrayBuffer());
  await context.close();
  const offline = new OfflineAudioContext(1, Math.ceil(audio.duration * 16000), 16000);
  const source = offline.createBufferSource();
  source.buffer = audio;
  source.connect(offline.destination);
  source.start();
  const samples = (await offline.startRendering()).getChannelData(0);
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const ascii = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  ascii(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); ascii(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true); view.setUint32(28, 32000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  ascii(36, 'data'); view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  const bytes = new Uint8Array(view.buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

// Tap to start, tap again to stop (or it stops by itself after 20 seconds; Sarvam takes up to 30).
// A Sarvam failure is reported as onError('sarvam-failed', reason), so the page can fall back to the phone's speech.
function sarvamListener(cb, lang) {
  let recorder, timer, aborted = false;
  navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
    if (aborted) return stream.getTracks().forEach(t => t.stop());
    const chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = e => chunks.push(e.data);
    recorder.onstop = async () => {
      clearTimeout(timer);
      stream.getTracks().forEach(t => t.stop());
      if (aborted) return cb.onEnd();
      cb.onPartial('Sarvam…');
      let reply = null, reason = 'unreachable';
      try {
        const response = await fetch('/api/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ audio: await toWavBase64(new Blob(chunks)), lang }),
        });
        reply = await response.json().catch(() => null);
        if (!response.ok) { reason = reply?.reason ?? 'upstream'; reply = null; }
      } catch { /* no signal, or the recording could not be converted */ }
      if (aborted) return cb.onEnd();
      if (!reply) cb.onError('sarvam-failed', reason);
      else if (reply.text) cb.onResult(reply.text, undefined);
      else cb.onError('no-speech'); // silence: ask again, Sarvam stays on
      cb.onEnd();
    };
    recorder.start();
    timer = setTimeout(() => recorder.stop(), 20000);
  }).catch(() => { cb.onError('not-allowed'); cb.onEnd(); });
  const stop = () => { if (recorder?.state === 'recording') recorder.stop(); };
  return { stop, abort: () => { aborted = true; stop(); } };
}

// engine: 'sarvam' (through our server) or 'browser' (the phone's own recogniser), as stt.js chooses.
export const listen = (cb, { engine = 'browser', lang = 'hi' } = {}) => (engine === 'sarvam' ? sarvamListener(cb, lang) : browserListener(cb, lang));

// Replies are read aloud by the phone's own voice for that language when it has one.
// Most laptops and many phones have no Kannada voice, so then Sarvam's voice reads it (when the server has a key).
let cloudVoice = false;
export const setCloudVoice = on => { cloudVoice = Boolean(on); };
let playing = null; // the Sarvam reply now playing or being fetched: { stop() }

export function deviceVoice(lang, voices = globalThis.speechSynthesis?.getVoices() ?? []) {
  const code = v => v.lang.toLowerCase().replace('_', '-');
  return voices.find(v => code(v) === `${lang}-in`) ?? voices.find(v => code(v).split('-')[0] === lang) ?? null;
}

// Which voice will read a reply: 'device', 'sarvam' or 'none' (the reply then stays on screen only).
export const voiceFor = (lang, { voices, online = navigator.onLine } = {}) =>
  (deviceVoice(lang, voices) ? 'device' : cloudVoice && online ? 'sarvam' : 'none');

// Calls done() once, when speaking finishes or fails. Returns the voice used. Timers cover players that never report the end.
export function speak(text, done = () => {}, lang = 'hi') {
  stopSpeaking();
  const words = lang === 'hi' ? toSpeech(text) : text;
  let finished = false;
  let timer;
  const finish = () => { if (!finished) { finished = true; clearTimeout(timer); done(); } };
  const how = voiceFor(lang);
  if (how === 'device') {
    const voice = deviceVoice(lang);
    const utterance = new SpeechSynthesisUtterance(words);
    Object.assign(utterance, { voice, lang: voice.lang, rate: 1 });
    timer = setTimeout(finish, 3000 + text.length * 110);
    utterance.onend = finish;
    utterance.onerror = finish;
    globalThis.speechSynthesis.speak(utterance);
  } else if (how === 'sarvam') {
    sarvamSpeak(words, lang, finish);
  } else {
    finish();
  }
  return how;
}

function sarvamSpeak(text, lang, finish) {
  const controller = new AbortController();
  let audio = null;
  const done = () => { clearTimeout(safety); if (playing === me) playing = null; finish(); };
  const me = { stop() { controller.abort(); audio?.pause(); done(); } };
  playing = me;
  const safety = setTimeout(done, 20000 + text.length * 150); // slow network or a player that never ends
  fetch('/api/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, lang }), signal: controller.signal })
    .then(r => (r.ok ? r.json() : null))
    .then(reply => {
      if (!reply?.audio || playing !== me) return done(); // Sarvam failed or she moved on: the reply stays on screen
      audio = new Audio(`data:${reply.type || 'audio/mpeg'};base64,${reply.audio}`);
      audio.onended = done;
      audio.onerror = done;
      return audio.play().catch(done);
    })
    .catch(done);
}

export function stopSpeaking() {
  globalThis.speechSynthesis?.cancel();
  const current = playing;
  playing = null;
  current?.stop();
}
