// A stand-in for Sarvam's speech-to-text endpoint, built from its published API:
// POST multipart/form-data with `file` (+ optional `language_code`, `model`), header `api-subscription-key`,
// answering {request_id, transcript, language_code} or {error: {message, code}}.
// Each test sets what the next call returns; every call is recorded for inspection.
import { createServer } from 'node:http';
import { createApp } from '../../lib/app.js';
import { tempDir, cleanup } from '../accounts/helpers.js';
import { join } from 'node:path';

export const KEY = 'sk_test_never_show_this_9f3a';

export async function fakeSarvam() {
  const calls = [];
  let next = { status: 200, body: { request_id: 'r1', transcript: 'Pooja ka BP 150 by 95 tha', language_code: 'hi-IN' } };
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString('latin1');
    // One multipart field's text value, e.g. field('language_code') -> 'hi-IN'.
    const field = name => raw.match(new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)\\r\\n`))?.[1];
    calls.push({ method: req.method, url: req.url, key: req.headers['api-subscription-key'], type: req.headers['content-type'] ?? '',
      hasFile: /name="file"; filename="[^"]+"/.test(raw), wav: raw.includes('RIFF') && raw.includes('WAVE'), language: field('language_code'), model: field('model') });
    const reply = next;
    if (reply.hang) return; // never answers: the relay must time out
    if (reply.destroy) return req.socket.destroy();
    if (reply.delayMs) await new Promise(r => setTimeout(r, reply.delayMs));
    res.writeHead(reply.status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(reply.body));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/speech-to-text`;
  return {
    url, calls,
    reply(r) { next = r; },
    close: () => new Promise(r => { server.close(() => r()); server.closeAllConnections?.(); }),
  };
}

// Our server wired to the fake, with its log lines captured.
export async function relay({ key = KEY, sarvam, timeoutMs = 400, model = '', now } = {}) {
  const dir = tempDir();
  const logs = [];
  const app = createApp({ dbPath: join(dir, 'a.db'), sarvamKey: key, sarvamUrl: sarvam?.url, sarvamModel: model, sttTimeoutMs: timeoutMs, now, log: (...a) => logs.push(a.join(' ')) });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const post = (body, headers = {}) => fetch(`${base}/api/transcribe`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }).then(async res => ({ status: res.status, text: await res.text() })).then(r => ({ ...r, json: (() => { try { return JSON.parse(r.text); } catch { return null; } })() }));
  return { base, post, logs, close: async () => { await app.close(); cleanup(dir); } };
}

// A tiny valid 16 kHz mono WAV (a short silence), base64, as the page sends it.
export function wavBase64(samples = 1600) {
  const b = Buffer.alloc(44 + samples * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + samples * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24);
  b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(samples * 2, 40);
  return b.toString('base64');
}
