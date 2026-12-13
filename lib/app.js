// The whole server as a function, so tests can start one on any port with its own database.
// Static files, the optional Sarvam speech relay, and accounts + sync.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.js';
import { hashPassword, verifyPassword, newToken, hashToken, readCookie, sessionCookie, loginLimiter, SESSION_DAYS } from './auth.js';

const ROOT = fileURLToPath(new URL('../public', import.meta.url));
const SARVAM_URL = 'https://api.sarvam.ai/speech-to-text';
const SARVAM_TTS_URL = 'https://api.sarvam.ai/text-to-speech';
const MAX_SPEAK_CHARS = 1000; // a reply is a sentence or two; Sarvam takes up to 2,500
const SARVAM_LANG = { hi: 'hi-IN', en: 'en-IN', kn: 'kn-IN' };
const MAX_BODY = 1_500_000; // about 30 seconds of 16 kHz audio in base64 (Sarvam takes up to 30 s)
const MAX_RECORDS = 2000;   // records in one sync
const MAX_RECORD_BYTES = 8000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const USERNAME = /^[a-z0-9][a-z0-9._-]{2,31}$/i;
const RECORD_ID = /^[A-Za-z0-9_-]{1,64}$/;
const KINDS = new Set(['patient', 'visit']);

const fail = (status, error) => Object.assign(new Error(error), { status });

function send(res, status, body, type = 'application/json; charset=utf-8', headers = {}) {
  res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache', ...headers });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw fail(413, 'too large');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw fail(400, 'bad request'); }
}

// Only this app's own pages may call the API: browsers send Origin on POST, and it must match this host.
function sameOrigin(req) {
  try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; }
}

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

function checkAccount(body) {
  const username = typeof body?.username === 'string' ? body.username.trim() : '';
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!USERNAME.test(username)) throw fail(400, 'username: 3 to 32 letters, numbers, dot, dash or underscore');
  if (!name || name.length > 80) throw fail(400, 'name is required');
  if (password.length < 8 || password.length > 200) throw fail(400, 'password must be at least 8 characters');
  return { username, name, password };
}

function checkSync(body) {
  if (!isObject(body) || !Number.isSafeInteger(body.since) || body.since < 0 || !Array.isArray(body.records)) throw fail(400, 'bad request');
  if (body.records.length > MAX_RECORDS) throw fail(413, 'too many records');
  for (const r of body.records) {
    if (!isObject(r) || !KINDS.has(r.kind) || typeof r.id !== 'string' || !RECORD_ID.test(r.id)) throw fail(400, 'bad record');
    if (!Number.isSafeInteger(r.updatedAt) || r.updatedAt < 0 || !isObject(r.data) || r.data.id !== r.id) throw fail(400, 'bad record');
    if (JSON.stringify(r.data).length > MAX_RECORD_BYTES) throw fail(413, 'record too large');
  }
  return body;
}

// One reason per Sarvam failure, so the page knows what to say and what to fall back to.
// Sarvam reports running out of credit as insufficient_quota_error, under 402 or 429.
export function sarvamReason(status, body) {
  const code = String(body?.error?.code ?? '');
  if (status === 402 || code === 'insufficient_quota_error') return 'no-credit';
  if (status === 401 || status === 403) return 'bad-key';
  if (status === 429) return 'busy';
  if (status === 400 || status === 413 || status === 415 || status === 422) return 'bad-audio';
  return 'upstream';
}
const REASON_STATUS = { 'no-key': 503, 'no-credit': 402, busy: 429, timeout: 504 };

export function createApp({ dbPath, sarvamKey = '', sarvamUrl = SARVAM_URL, sarvamModel = '', sttTimeoutMs = 15_000,
  sarvamTtsUrl = SARVAM_TTS_URL, sarvamSpeaker = '', now = Date.now, secureCookies = false, log = console.error } = {}) {
  const store = openStore(dbPath);
  const KEY = sarvamKey.trim();
  const limiter = loginLimiter({ now });
  const cookieOpts = { secure: secureCookies };

  // Caps what a leaked or shared address can spend on Sarvam. The Origin check stops other pages, not scripts.
  // Listening and speaking each get their own budget: a visit is one recording and one reply per turn.
  function minuteLimit(max) {
    let recent = [];
    return () => {
      recent = recent.filter(t => now() - t < 60_000);
      if (recent.length >= max) return true;
      recent.push(now());
      return false;
    };
  }
  const overLimit = minuteLimit(20);
  const overSpeakLimit = minuteLimit(30);

  // The page sends 16 kHz WAV as base64 JSON; Sarvam wants the file itself, as multipart.
  // Only the reason goes back and into the log: never Sarvam's own message, which could echo the key.
  const failed = (res, reason) => send(res, REASON_STATUS[reason] ?? 502, { error: 'speech service failed', reason });
  async function transcribe(req, res) {
    const body = await readBody(req);
    if (typeof body?.audio !== 'string' || !body.audio) return send(res, 400, { error: 'audio required' });
    const audio = Buffer.from(body.audio, 'base64');
    if (!audio.length) return send(res, 400, { error: 'audio required' });
    if (!KEY) return failed(res, 'no-key');
    if (overLimit()) return failed(res, 'busy');
    const form = new FormData();
    form.append('file', new Blob([audio], { type: 'audio/wav' }), 'visit.wav');
    form.append('language_code', SARVAM_LANG[body.lang] ?? 'unknown');
    if (sarvamModel) form.append('model', sarvamModel);
    let upstream;
    try {
      upstream = await fetch(sarvamUrl, { method: 'POST', headers: { 'api-subscription-key': KEY }, body: form, signal: AbortSignal.timeout(sttTimeoutMs) });
    } catch (e) {
      const reason = e.name === 'TimeoutError' || e.name === 'AbortError' ? 'timeout' : 'unreachable';
      log(`Sarvam request did not complete: ${reason}`);
      return failed(res, reason);
    }
    let reply = null;
    try { reply = await upstream.json(); } catch { /* not JSON */ }
    if (!upstream.ok || typeof reply?.transcript !== 'string') {
      const reason = upstream.ok ? 'upstream' : sarvamReason(upstream.status, reply);
      log(`Sarvam request failed: status ${upstream.status}, ${reason}`);
      return failed(res, reason);
    }
    send(res, 200, { text: reply.transcript.trim() }); // empty text is silence, not a failure
  }

  // Reads a reply aloud with Sarvam's voice, for languages the phone has no voice for (Kannada on most laptops).
  async function speakText(req, res) {
    const body = await readBody(req);
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text || text.length > MAX_SPEAK_CHARS || !SARVAM_LANG[body.lang]) return send(res, 400, { error: 'text and lang required' });
    if (!KEY) return failed(res, 'no-key');
    if (overSpeakLimit()) return failed(res, 'busy');
    const request = { text, language_code: SARVAM_LANG[body.lang], output_audio_codec: 'mp3' };
    if (sarvamSpeaker) request.speaker = sarvamSpeaker;
    let upstream;
    try {
      upstream = await fetch(sarvamTtsUrl, { method: 'POST', headers: { 'api-subscription-key': KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(request), signal: AbortSignal.timeout(sttTimeoutMs) });
    } catch (e) {
      const reason = e.name === 'TimeoutError' || e.name === 'AbortError' ? 'timeout' : 'unreachable';
      log(`Sarvam voice request did not complete: ${reason}`);
      return failed(res, reason);
    }
    let reply = null;
    try { reply = await upstream.json(); } catch { /* not JSON */ }
    const audio = reply?.audios?.[0];
    if (!upstream.ok || typeof audio !== 'string' || !audio) {
      const reason = upstream.ok ? 'upstream' : sarvamReason(upstream.status, reply);
      log(`Sarvam voice request failed: status ${upstream.status}, ${reason}`);
      return failed(res, reason);
    }
    send(res, 200, { audio, type: 'audio/mpeg' });
  }

  // ---------- accounts ----------
  function currentUser(req) {
    const token = readCookie(req);
    if (!token) return null;
    const hash = hashToken(token);
    const s = store.session(hash);
    if (!s) return null;
    if (s.expires_at <= now()) { store.dropSession(hash); return null; }
    return store.getUser(s.user_id) ?? null;
  }

  function startSession(res, user, status) {
    store.dropExpired(now());
    const token = newToken();
    store.addSession(hashToken(token), user.id, now() + SESSION_DAYS * 86400_000);
    send(res, status, { user: store.publicUser(user) }, undefined, { 'Set-Cookie': sessionCookie(token, cookieOpts) });
  }

  async function createAccount(fields, role, supervisorId) {
    if (store.findUser(fields.username)) throw fail(409, 'username taken');
    const pass = await hashPassword(fields.password);
    try { return store.addUser({ username: fields.username, name: fields.name, role, pass, supervisorId }, now()); }
    catch (e) { if (/UNIQUE/.test(e.message)) throw fail(409, 'username taken'); throw e; }
  }

  const routes = {
    'GET /api/config': () => ({ sarvam: Boolean(KEY), accounts: true }),

    // Anyone can register as an ANM; ASHA accounts are made by their ANM.
    'POST /api/signup': async ({ body, res }) => {
      const user = await createAccount(checkAccount(body), 'anm', null);
      return startSession(res, user, 201);
    },

    'POST /api/login': async ({ body, res }) => {
      const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      if (!username || !password) throw fail(400, 'username and password required');
      if (limiter.locked(username)) throw fail(429, 'too many attempts, try again in 15 minutes');
      const user = store.findUser(username);
      if (!(await verifyPassword(password, user?.pass)) || !user) { limiter.fail(username); throw fail(401, 'wrong username or password'); }
      limiter.clear(username);
      return startSession(res, user, 200);
    },

    'POST /api/logout': ({ req, res }) => {
      const token = readCookie(req);
      if (token) store.dropSession(hashToken(token));
      send(res, 200, { ok: true }, undefined, { 'Set-Cookie': sessionCookie('', cookieOpts) });
    },

    'GET /api/me': ({ user }) => ({ user: store.publicUser(user) }),

    'POST /api/ashas': async ({ body, user }) => {
      if (user.role !== 'anm') throw fail(403, 'only an ANM can add ASHAs');
      const asha = await createAccount(checkAccount(body), 'asha', user.id);
      return [201, { user: store.publicUser(asha) }];
    },

    'POST /api/sync': ({ body, user }) => {
      if (user.role !== 'asha') throw fail(403, 'only an ASHA has a register to sync');
      const { since, records } = checkSync(body);
      return store.sync(user.id, since, records, now());
    },

    // Read-only: the ANM sees her own ASHAs, their visits, and danger flags not yet referred.
    'GET /api/supervisor': ({ user }) => {
      if (user.role !== 'anm') throw fail(403, 'only an ANM can see this page');
      const ashas = store.ashasOf(user.id).map(a => {
        const records = store.recordsOf(a.id);
        const patients = records.filter(r => r.kind === 'patient').map(r => r.data);
        const visits = records.filter(r => r.kind === 'visit').map(r => r.data).sort((x, y) => String(y.date).localeCompare(String(x.date)));
        const byId = new Map(patients.map(p => [p.id, p]));
        const openFlags = visits.filter(v => Array.isArray(v.flags) && v.flags.length && v.referred !== true)
          .map(v => ({ visit: v, patient: byId.get(v.patient_id) ?? null }));
        return { ...store.publicUser(a), lastSyncAt: a.last_sync_at, patients, visits, openFlags };
      });
      return { anm: store.publicUser(user), ashas };
    },
  };
  const PUBLIC = new Set(['GET /api/config', 'POST /api/signup', 'POST /api/login', 'POST /api/logout']);

  async function api(req, res, route) {
    const handler = routes[route];
    if (!handler) return send(res, 404, { error: 'not found' });
    // Every POST must come from this app's own page, as JSON.
    if (req.method === 'POST' && (!sameOrigin(req) || !req.headers['content-type']?.startsWith('application/json'))) throw fail(403, 'forbidden');
    const user = PUBLIC.has(route) ? null : currentUser(req);
    if (!PUBLIC.has(route) && !user) throw fail(401, 'please log in');
    const body = req.method === 'POST' ? await readBody(req) : undefined;
    const out = await handler({ req, res, body, user });
    if (res.headersSent) return;
    const [status, payload] = Array.isArray(out) ? out : [200, out];
    send(res, status, payload);
  }

  async function serveFile(pathname, res) {
    let relative;
    try { relative = normalize(decodeURIComponent(pathname)); } catch { return send(res, 400, { error: 'bad path' }); }
    const file = join(ROOT, relative === sep ? 'index.html' : relative);
    if (!file.startsWith(ROOT + sep) || !TYPES[extname(file)]) return send(res, 404, 'Not found', 'text/plain');
    try { send(res, 200, await readFile(file), TYPES[extname(file)]); }
    catch { send(res, 404, 'Not found', 'text/plain'); }
  }

  const server = createServer(async (req, res) => {
    try {
      let pathname;
      try { ({ pathname } = new URL(`http://localhost${req.url}`)); } catch { return send(res, 400, { error: 'bad request' }); }
      if (req.method === 'POST' && pathname === '/api/transcribe') {
        if (!sameOrigin(req) || !req.headers['content-type']?.startsWith('application/json')) return send(res, 403, { error: 'forbidden' });
        return await transcribe(req, res);
      }
      if (req.method === 'POST' && pathname === '/api/speak') {
        if (!sameOrigin(req) || !req.headers['content-type']?.startsWith('application/json')) return send(res, 403, { error: 'forbidden' });
        return await speakText(req, res);
      }
      if (pathname.startsWith('/api/')) return await api(req, res, `${req.method} ${pathname}`);
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method not allowed' });
      await serveFile(pathname, res);
    } catch (e) {
      if (!e.status) console.error('Request failed:', e.message);
      if (!res.headersSent) send(res, e.status ?? 500, { error: e.status ? e.message : 'server error' });
    }
  });

  let closed = false;
  async function close() {
    if (closed) return;
    closed = true;
    await new Promise(resolve => { server.close(() => resolve()); server.closeAllConnections?.(); });
    store.close();
  }

  return { server, store, close };
}
