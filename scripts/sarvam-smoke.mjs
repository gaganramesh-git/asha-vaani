// Goal eval S11 (SARVAM-GOAL.md): the real page in headless Chrome, its real mic button and switch, against a fake Sarvam.
// Chrome's fake microphone supplies the audio, so the whole path runs: record -> WAV -> our server -> "Sarvam" -> read-back.
// No dependencies: Node's built-in fetch and WebSocket. Prints one line per check; exit 1 if any fails.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeSarvam, KEY } from '../test/sarvam/fake-sarvam.js';

const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
  'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync);
const PORT = 3171, DEBUG = 9338, APP = `http://127.0.0.1:${PORT}/`;
const wait = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: Boolean(ok) }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !detail ? '' : ` -> ${detail}`}`); };

async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map(); const events = [];
  ws.onmessage = m => { const msg = JSON.parse(m.data); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } else events.push(msg); };
  const send = (method, params = {}) => new Promise(res => { pending.set(++id, res); ws.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => {
    const r = await send('Runtime.evaluate', { expression: `(async () => { ${expression} })()`, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'page error');
    return r.result?.result?.value;
  };
  return { ws, send, evaluate, events };
}

const HELPERS = `
  const $ = id => document.getElementById(id);
  const w = ms => new Promise(r => setTimeout(r, ms));
  const lang = async l => { document.querySelector('[data-lang="' + l + '"]').click(); await w(150); };
  const say = async t => { const i = $('typed'); i.value = t; i.form.requestSubmit(); await w(250); return $('ask').innerText; };
  const reset = async () => { document.querySelector('[data-tab="register"]')?.click(); $('reset').click(); await w(200); };
  const until = async (test, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (test()) return true; await w(100); } return false; };
  // Speak into the real mic button: tap, let the fake microphone record, tap again, wait for the answer.
  const speakIntoMic = async () => { const before = $('ask').innerText; $('mic').click(); await w(1500); $('mic').click();
    await until(() => $('ask').innerText !== before && !$('mic').classList.contains('on')); return $('ask').innerText; };
  const overflow = () => { const screen = document.documentElement.clientWidth; return document.documentElement.scrollWidth > screen ||
    [...document.querySelectorAll('header *, button, a, #ask, #tabs')].some(n => n.offsetParent && n.getBoundingClientRect().right > screen + 1); };
  const sw = () => ({ sarvam: $('stt-sarvam').getAttribute('aria-pressed'), phone: $('stt-browser').getAttribute('aria-pressed'),
    sarvamDisabled: $('stt-sarvam').disabled, status: $('stt-status').innerText });
`;

const sarvam = await fakeSarvam();
const server = spawn(process.execPath, ['server.js'], {
  env: { ...process.env, PORT: String(PORT), SARVAM_API_KEY: KEY, SARVAM_URL: sarvam.url, DATA_DIR: mkdtempSync(join(tmpdir(), 'asha-sarvam-data-')) },
  stdio: ['ignore', 'ignore', 'pipe'],
});
let serverLog = '';
server.stderr.on('data', d => { serverLog += d; });
const profile = mkdtempSync(join(tmpdir(), 'asha-sarvam-smoke-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
  '--disable-gpu', '--mute-audio', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', 'about:blank'], { stdio: 'ignore' });
try {
  for (let i = 0; i < 40; i++) { try { await fetch(`http://127.0.0.1:${DEBUG}/json/version`); await fetch(APP); break; } catch { await wait(250); } }
  const target = await (await fetch(`http://127.0.0.1:${DEBUG}/json/new?about:blank`, { method: 'PUT' })).json();
  const p = await connect(target.webSocketDebuggerUrl);
  await p.send('Runtime.enable'); await p.send('Log.enable'); await p.send('Page.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 780, deviceScaleFactor: 1, mobile: true });
  await p.send('Page.navigate', { url: APP });
  await wait(1500);

  // The switch starts on Sarvam, because the server has a key.
  const start = await p.evaluate(`${HELPERS} await reset(); await lang('en'); return sw();`);
  check('S11 with a key the switch starts on Sarvam and says so', start.sarvam === 'true' && start.phone === 'false' && !start.sarvamDisabled && start.status === 'Speech: Sarvam', JSON.stringify(start));

  // A spoken visit through Sarvam: the fake answers with a transcript, the page reads it back.
  sarvam.reply({ status: 200, body: { request_id: 's1', transcript: 'Pooja BP 120 by 80', language_code: 'en-IN' } });
  const heard = await p.evaluate(`${HELPERS} return { ask: await speakIntoMic(), stage: $('stage').innerText, card: $('card').textContent };`);
  const call = sarvam.calls.at(-1);
  check('S11 the recording reaches Sarvam as WAV, with the key and the page language', call && call.key === KEY && call.wav && call.language === 'en-IN', JSON.stringify(call));
  check('S11 Sarvam\'s transcript is read back for confirmation', /correct\?/.test(heard.ask) && /120/.test(heard.stage) && /80/.test(heard.stage) && /Pooja/.test(heard.stage + heard.card), JSON.stringify(heard));

  // Out of credit mid-visit: the page says why, the phone listens next, and the open visit is untouched.
  sarvam.reply({ status: 402, body: { error: { message: 'Insufficient quota', code: 'insufficient_quota_error' } } });
  const fell = await p.evaluate(`${HELPERS} const ask = await speakIntoMic(); await w(300); return { ask, log: $('log').textContent, stage: $('stage').innerText, card: $('card').textContent, sw: sw() };`);
  check('S11 out of credit, the page says so and asks her to say it again', /credit is used up/.test(fell.log) && /say it again/.test(fell.log), fell.log.slice(-300));
  check('S11 the line beside the switch names the phone as the engine now listening, and why', /^Speech: phone \(Sarvam failed/.test(fell.sw.status) && fell.sw.sarvam === 'true', JSON.stringify(fell.sw));
  check('S11 the open visit keeps its BP through the failure', /Pooja/.test(fell.stage + fell.card) && /120/.test(fell.stage + fell.card), fell.stage);
  const saved = await p.evaluate(`${HELPERS} await w(1500); if ($('mic').classList.contains('on')) $('mic').click(); await w(500); return await say('yes');`);
  check('S11 the visit still saves after the fallback', /^Saved/.test(saved), saved);

  // Pressing Sarvam again tries Sarvam at once; the choice of Phone is remembered across a reload.
  const again = await p.evaluate(`${HELPERS} $('stt-sarvam').click(); await w(100); const s = sw(); $('stt-browser').click(); await w(100); return { s, phone: sw(), stored: localStorage.getItem('asha-vaani-stt') };`);
  check('S11 pressing Sarvam again clears the fallback', again.s.status === 'Speech: Sarvam', JSON.stringify(again.s));
  check('S11 choosing Phone switches and is stored', again.phone.phone === 'true' && again.phone.sarvam === 'false' && /^Speech: phone$/.test(again.phone.status) && again.stored === 'browser', JSON.stringify(again));
  await p.evaluate(`location.reload(); return true;`).catch(() => true);
  await wait(1500);
  const kept = await p.evaluate(`${HELPERS} return sw();`);
  check('S11 the Phone choice survives a reload', kept.phone === 'true' && kept.sarvam === 'false', JSON.stringify(kept));

  // The switch and its line in every language, without sideways scroll on a 360 px phone.
  const langs = await p.evaluate(`${HELPERS} document.querySelector('[data-tab="register"]')?.click(); $('stt-sarvam').click(); const r = {};
    for (const l of ['hi', 'en', 'kn']) { await lang(l); r[l] = { status: $('stt-status').innerText, phone: $('stt-browser').innerText, over: overflow() }; } return r;`);
  check('S11 the switch reads in Hindi, English and Kannada', /[\u0900-\u097F]/.test(langs.hi.status) && /फ़ोन/.test(langs.hi.phone) && langs.en.phone === 'Phone' &&
    /[\u0C80-\u0CFF]/.test(langs.kn.status) && /ಫೋನ್/.test(langs.kn.phone), JSON.stringify(langs));
  check('S11 the switch fits a 360 px phone in every language', !langs.hi.over && !langs.en.over && !langs.kn.over, JSON.stringify(langs));

  // No page errors. A refused /api/transcribe shows up as Chrome's network line for that status: that is the fallback being tested, not a fault.
  const errors = p.events.filter(e => e.method === 'Runtime.exceptionThrown' ||
    (e.method === 'Log.entryAdded' && e.params.entry.level === 'error' && !/favicon|fonts\.g/.test(e.params.entry.url ?? e.params.entry.text) &&
      !(e.params.entry.source === 'network' && /\/api\/transcribe$/.test(e.params.entry.url ?? ''))));
  check('S11 no page errors in the console', errors.length === 0, JSON.stringify(errors.map(e => e.params?.exceptionDetails?.exception?.description ?? e.params?.entry?.text)).slice(0, 400));
  check('S11 the server never logged the key', !serverLog.includes(KEY), serverLog.slice(0, 200));
  p.ws.close();
} catch (e) {
  check('S11 Sarvam smoke run finished', false, e.message);
} finally {
  chrome.kill(); server.kill();
  await sarvam.close();
  await wait(300);
  rmSync(profile, { recursive: true, force: true });
}
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} Sarvam browser checks passed`);
process.exit(failed ? 1 : 0);
