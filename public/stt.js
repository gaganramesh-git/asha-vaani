// Which speech recogniser listens, and what the switch at the top says about it. Pure: no page, no network.
// Sarvam (cloud, through our server) or the phone's own (the browser's), and typing when neither can listen.

export const STT_STORE = 'asha-vaani-stt';
export const COOL_OFF_MS = 2 * 60_000; // after a Sarvam failure, the phone listens this long before Sarvam is tried again

// Sarvam can only listen with a server that holds a key, a secure page (for the microphone) and a recorder.
export function sarvamReady({ config, secure, mic }) {
  if (!config) return { ok: false, reason: 'no-server' };
  if (!config.sarvam) return { ok: false, reason: 'no-key' };
  if (!secure) return { ok: false, reason: 'not-secure' };
  if (!mic) return { ok: false, reason: 'no-mic' };
  return { ok: true, reason: null };
}

// Her choice stays hers. The first time, Sarvam if it can work, else the phone.
export const initialChoice = (stored, ready) => (stored === 'sarvam' || stored === 'browser' ? stored : ready.ok ? 'sarvam' : 'browser');

export function chooseEngine({ choice, ready, online = true, browserVoice, failedAt = 0, now = Date.now() }) {
  const phone = reason => (browserVoice ? { engine: 'browser', reason } : { engine: 'typing', reason: reason ?? 'no-voice' });
  if (choice !== 'sarvam') return phone(browserVoice ? null : 'no-voice');
  if (!ready?.ok) return phone(ready?.reason ?? 'no-server');
  if (online === false) return phone('offline');
  if (failedAt && now - failedAt < COOL_OFF_MS) return phone('after-failure');
  return { engine: 'sarvam', reason: null };
}

const pick = (lang, [hi, en, kn]) => (lang === 'en' ? en : lang === 'kn' ? kn : hi);

// Why Sarvam is not listening. First draft of the Kannada: to be checked by a native speaker.
const WHY = {
  'no-server': ['Sarvam के लिए सर्वर नहीं', 'no server for Sarvam', 'Sarvam ಗೆ ಸರ್ವರ್ ಇಲ್ಲ'],
  'no-key': ['Sarvam की चाबी सेट नहीं', 'Sarvam key not set', 'Sarvam ಕೀ ಹೊಂದಿಸಿಲ್ಲ'],
  'not-secure': ['Sarvam को https चाहिए', 'Sarvam needs https', 'Sarvam ಗೆ https ಬೇಕು'],
  'no-mic': ['माइक की अनुमति नहीं', 'no microphone access', 'ಮೈಕ್ ಅನುಮತಿ ಇಲ್ಲ'],
  offline: ['सिग्नल नहीं', 'no signal', 'ಸಿಗ್ನಲ್ ಇಲ್ಲ'],
  'after-failure': ['Sarvam नहीं चला, थोड़ी देर में फिर', 'Sarvam failed, trying again soon', 'Sarvam ವಿಫಲವಾಯಿತು, ಸ್ವಲ್ಪ ಸಮಯದಲ್ಲಿ ಮತ್ತೆ'],
  'no-voice': ['इस फ़ोन पर आवाज़ पहचान नहीं', 'no speech recognition on this phone', 'ಈ ಫೋನ್‌ನಲ್ಲಿ ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆ ಇಲ್ಲ'],
};

// The line beside the switch: always the engine actually listening, and why when it is not the one she chose.
export function engineLabel(lang, { engine, reason }) {
  const head = {
    sarvam: ['आवाज़ पहचान: Sarvam', 'Speech: Sarvam', 'ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆ: Sarvam'],
    browser: ['आवाज़ पहचान: फ़ोन', 'Speech: phone', 'ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆ: ಫೋನ್'],
    typing: ['नीचे लिखकर भेजिए', 'Type below', 'ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ'],
  }[engine];
  const text = pick(lang, head);
  return reason && WHY[reason] ? `${text} (${pick(lang, WHY[reason])})` : text;
}

// What went wrong with Sarvam, as the server reports it.
const FAILED = {
  'no-key': WHY['no-key'],
  'no-credit': ['Sarvam का क्रेडिट खत्म', 'Sarvam credit is used up', 'Sarvam ಕ್ರೆಡಿಟ್ ಮುಗಿದಿದೆ'],
  'bad-key': ['Sarvam ने चाबी नहीं मानी', 'Sarvam refused the key', 'Sarvam ಕೀ ಒಪ್ಪಲಿಲ್ಲ'],
  busy: ['Sarvam व्यस्त है', 'Sarvam is busy', 'Sarvam ಕಾರ್ಯನಿರತವಾಗಿದೆ'],
  'bad-audio': ['रिकॉर्डिंग पढ़ी नहीं जा सकी', 'the recording could not be read', 'ರೆಕಾರ್ಡಿಂಗ್ ಓದಲಾಗಲಿಲ್ಲ'],
  timeout: ['Sarvam ने बहुत देर लगाई', 'Sarvam took too long', 'Sarvam ತುಂಬಾ ಸಮಯ ತೆಗೆದುಕೊಂಡಿತು'],
  unreachable: ['Sarvam तक नहीं पहुँचे', 'Sarvam could not be reached', 'Sarvam ತಲುಪಲಾಗಲಿಲ್ಲ'],
  upstream: ['Sarvam में दिक्कत आई', 'Sarvam had a problem', 'Sarvam ನಲ್ಲಿ ತೊಂದರೆ ಆಯಿತು'],
};

// Said after a Sarvam failure: what happened, and what listens now. Nothing she said is kept, so she says it again.
export function fallbackMessage(lang, reason, next) {
  const why = pick(lang, FAILED[reason] ?? FAILED.upstream);
  const then = next === 'browser'
    ? ['फिर से बोलिए: अब फ़ोन सुन रहा है।', 'Please say it again: the phone is listening now.', 'ಮತ್ತೆ ಹೇಳಿ: ಈಗ ಫೋನ್ ಕೇಳುತ್ತಿದೆ.']
    : ['नीचे लिखकर भेजिए।', 'Type it below instead.', 'ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.'];
  return `${why}. ${pick(lang, then)}`;
}
