// Zero-dependency server: static files, plus an optional Wispr Flow proxy so the API key never reaches the browser.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('./public', import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const KEY = process.env.WISPR_API_KEY?.trim() || '';
const WISPR_URL = 'https://platform-api.wisprflow.ai/api/v1/dash/api';
const MAX_BODY = 1_500_000; // about 30 seconds of 16 kHz audio in base64
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('too large'), { status: 413 });
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

// Only this app's own pages may spend the key: browsers send Origin on POST, and it must match this host.
function sameOrigin(req) {
  try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; }
}

// Caps what a leaked or shared address can spend. The Origin check stops other web pages, not scripts like curl,
// so with a key set, keep the port local (see README).
const MAX_PER_MINUTE = 20;
let recent = [];
function overLimit() {
  const now = Date.now();
  recent = recent.filter(t => now - t < 60_000);
  if (recent.length >= MAX_PER_MINUTE) return true;
  recent.push(now);
  return false;
}

async function transcribe(req, res) {
  if (!KEY) return send(res, 503, { error: 'Wispr key not set' });
  if (!sameOrigin(req) || !req.headers['content-type']?.startsWith('application/json')) return send(res, 403, { error: 'forbidden' });
  if (overLimit()) return send(res, 429, { error: 'too many requests' });
  let body;
  try { body = await readBody(req); } catch (e) { return send(res, e.status ?? 400, { error: 'bad request' }); }
  if (typeof body?.audio !== 'string' || !body.audio) return send(res, 400, { error: 'audio required' });
  const names = Array.isArray(body.names) ? body.names.filter(n => typeof n === 'string').slice(0, 100).map(n => n.slice(0, 80)) : [];
  try {
    const upstream = await fetch(WISPR_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ audio: body.audio, language: ['hi', 'en'], context: { app: { name: 'ASHA Vaani', type: 'other' }, dictionary_context: names } }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!upstream.ok) {
      console.error(`Wispr request failed with status ${upstream.status}`);
      return send(res, 502, { error: 'speech service failed' });
    }
    const { text } = await upstream.json();
    send(res, 200, { text: String(text ?? '') });
  } catch (e) {
    console.error(`Wispr request error: ${e.name}`);
    send(res, 502, { error: 'speech service unreachable' });
  }
}

async function serveFile(pathname, res) {
  let relative;
  try { relative = normalize(decodeURIComponent(pathname)); } catch { return send(res, 400, { error: 'bad path' }); }
  const file = join(ROOT, relative === sep ? 'index.html' : relative);
  if (!file.startsWith(ROOT + sep) || !TYPES[extname(file)]) return send(res, 404, 'Not found', 'text/plain');
  try { send(res, 200, await readFile(file), TYPES[extname(file)]); }
  catch { send(res, 404, 'Not found', 'text/plain'); }
}

createServer((req, res) => {
  let pathname;
  try { ({ pathname } = new URL(`http://localhost${req.url}`)); } catch { return send(res, 400, { error: 'bad request' }); }
  if (req.method === 'POST' && pathname === '/api/transcribe') return transcribe(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method not allowed' });
  if (pathname === '/api/config') return send(res, 200, { wispr: Boolean(KEY) });
  serveFile(pathname, res);
}).listen(PORT, '0.0.0.0', () => {
  console.log(`ASHA Vaani running at http://localhost:${PORT}`);
  console.log(KEY ? 'Speech: Wispr Flow' : 'Wispr key not set: the browser\'s speech recognition will be used');
});
