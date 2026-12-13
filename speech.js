// Speech in and out. Two interchangeable recognisers: Wispr Flow (when the server has a key) or the browser's.
// Both report through the same callbacks: onPartial(text), onEnd(), onResult(text, confidence), onError(code).
import { toSpeech } from './script.js';

const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;

// The note is a key; app.js has the words in each language.
export function support() {
  const ua = navigator.userAgent;
  const isChrome = /Chrome\//.test(ua) && !/Edg\/|OPR\//.test(ua);
  if (!globalThis.isSecureContext) return { voice: false, note: 'insecure' };
  if (!Recognition) return { voice: false, note: 'unsupported' };
  if (!isChrome) return { voice: true, note: 'other' };
  return { voice: true, note: '' };
}

const SILENCE_MS = 3000;    // a turn ends after this long without new words
const ANSWER_MS = 1000;    // a plain "yes" to a yes or no question needs no long wait
const HANG_MS = 6000;       // a browser that has not ended by then will not
const WAIT_WORD_MS = 50000; // one turn of waiting for "start"; the app then begins another
const FIRST_WORD_MS = 10000; // how long to wait for her to begin

// Chrome ends a turn at any short pause, so we keep it listening and decide the end ourselves:
// a longer silence, or a tap on the mic. Whatever was heard is delivered exactly once, after listening has ended.
// Chrome on Android can send the same words twice, or a growing copy of them, as separate results: keep the last copy.
// Numbers alone are kept ("5" "5" may be 5.5), so the app asks instead of guessing.
const withoutRepeats = parts => parts.filter((p, i) => !(parts[i + 1] && /[^\d\s.]/.test(p) && `${parts[i + 1]} `.toLowerCase().startsWith(`${p} `.toLowerCase())));

// "Start", "शुरू करो", "ಶುರು ಮಾಡಿ": returns what was said after it ('' when nothing), or null when the phrase does not begin with it.
const START = /^(?:(?:ok|okay|hey|please|asha|vaani|vani|mic|ओके|माइक|आशा|वाणी|ಓಕೆ|ಮೈಕ್|ಆಶಾ|ವಾಣಿ)[\s,]+)*(?:start|begin|shuru|आरंभ|आरम्भ|स्टार्ट|शुरू|शुरु|चालू|ಸ್ಟಾರ್ಟ್|ಶುರುಮಾಡಿ|ಶುರುಮಾಡು|ಶುರು|ಪ್ರಾರಂಭ|ಪ್ರಾರಂಭಿಸಿ|ಆರಂಭ|ಆರಂಭಿಸಿ)(?=[\s,.!।]|$)(?:[\s,.!।]+(?:start|now|please|karo|kar|do|करो|करिए|करें|कीजिए|कर|दो|हो|जाओ|ಮಾಡಿ|ಮಾಡು|ಮಾಡೋಣ)(?=[\s,.!।]|$))*[\s,.!।]*/i;
export const startPhrase = text => (START.test(text.trim()) ? text.trim().replace(START, '') : null);

function browserListener(cb, lang, isAnswer, startOnly) {
  const rec = new Recognition();
  let timer, text = '', confidence, aborted = false, ended = false, error = null;
  // If the browser never says it has stopped, end the turn anyway, or the mic would look on but hear nothing.
  const stop = () => { clearTimeout(timer); timer = setTimeout(() => rec.onend(), HANG_MS); rec.stop(); };
  const stopAfter = ms => { clearTimeout(timer); timer = setTimeout(stop, ms); };
  rec.lang = { en: 'en-IN', kn: 'kn-IN' }[lang] ?? 'hi-IN';
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 3;
  rec.onresult = e => {
    const results = [...e.results];
    let parts = withoutRepeats(results.map(r => r[0].transcript.trim()).filter(Boolean));
    if (startOnly) { // other people's talk is dropped here: not shown, not kept
      const at = parts.findLastIndex(p => startPhrase(p) !== null);
      if (at < 0) return;
      parts = ['start', startPhrase(parts[at]), ...parts.slice(at + 1)].filter(Boolean);
    }
    const heard = parts.join(' ');
    const scores = results.filter(r => r.isFinal && r[0].confidence > 0).map(r => r[0].confidence);
    confidence = scores.length ? Math.min(...scores) : undefined;
    if (heard !== text) stopAfter(isAnswer(heard) ? ANSWER_MS : SILENCE_MS);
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
  stopAfter(startOnly ? WAIT_WORD_MS : FIRST_WORD_MS);
  return { stop, abort: () => { aborted = true; rec.abort(); } };
}

// Wispr needs 16 kHz mono WAV, so the recording is resampled and wrapped in a WAV header here.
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

// Tap to start, tap again to stop (or it stops by itself after 20 seconds).
function wisprListener(cb, names) {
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
      try {
        cb.onPartial('…');
        const response = await fetch('/api/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ audio: await toWavBase64(new Blob(chunks)), names }),
        });
        if (!response.ok) throw new Error(`transcribe ${response.status}`);
        const { text } = await response.json();
        if (text) cb.onResult(text, undefined);
        else cb.onError('no-speech');
      } catch {
        cb.onError('wispr-failed');
      }
      cb.onEnd();
    };
    recorder.start();
    timer = setTimeout(() => recorder.stop(), 20000);
  }).catch(() => { cb.onError('not-allowed'); cb.onEnd(); });
  const stop = () => { if (recorder?.state === 'recording') recorder.stop(); };
  return { stop, abort: () => { aborted = true; stop(); } };
}

export const listen = (cb, { wispr = false, names = [], lang = 'hi', isAnswer = () => false, startOnly = false } = {}) => (wispr ? wisprListener(cb, names) : browserListener(cb, lang, isAnswer, startOnly));

// Calls done() once, when speaking finishes. The timer covers browsers that never fire onend.
export function speak(text, done = () => {}, lang = 'hi') {
  const synth = globalThis.speechSynthesis;
  const voices = synth?.getVoices() ?? [];
  const voice = voices.find(v => v.lang.toLowerCase().replace('_', '-') === `${lang}-in`) ?? voices.find(v => v.lang.toLowerCase().startsWith(lang));
  if (!voice) return done(); // no voice for this language on the device: the reply stays on screen
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(lang === 'hi' ? toSpeech(text) : text);
  Object.assign(utterance, { voice, lang: voice.lang, rate: 1 });
  let finished = false;
  const finish = () => { if (!finished) { finished = true; clearTimeout(timer); done(); } };
  const timer = setTimeout(finish, 3000 + text.length * 110);
  utterance.onend = finish;
  utterance.onerror = finish;
  synth.speak(utterance);
}

export const stopSpeaking = () => globalThis.speechSynthesis?.cancel();
