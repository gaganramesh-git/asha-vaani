// Goal evals S02-S07: the server's relay to Sarvam, against a fake Sarvam.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeSarvam, relay, wavBase64, KEY } from './fake-sarvam.js';

async function withRelay(opts, fn) {
  const sarvam = await fakeSarvam();
  const r = await relay({ sarvam, ...opts });
  try { await fn(r, sarvam); } finally { await r.close(); await sarvam.close(); }
}

test('S02 /api/config says Sarvam is ready only when a key is set, and never shows the key', async () => {
  await withRelay({}, async r => {
    const res = await fetch(`${r.base}/api/config`);
    const text = await res.text();
    assert.equal(JSON.parse(text).sarvam, true);
    assert.equal(JSON.parse(text).accounts, true);
    assert.ok(!text.includes(KEY));
  });
  await withRelay({ key: '' }, async r => {
    assert.equal((await (await fetch(`${r.base}/api/config`)).json()).sarvam, false);
  });
});

test('S03 the relay sends the audio as multipart with the key header and the language, and returns the transcript', async () => {
  await withRelay({}, async (r, sarvam) => {
    for (const [lang, code] of [['hi', 'hi-IN'], ['en', 'en-IN'], ['kn', 'kn-IN']]) {
      const res = await r.post({ audio: wavBase64(), lang });
      assert.equal(res.status, 200, res.text);
      assert.equal(res.json.text, 'Pooja ka BP 150 by 95 tha');
      const call = sarvam.calls.at(-1);
      assert.equal(call.method, 'POST');
      assert.equal(call.key, KEY);
      assert.match(call.type, /^multipart\/form-data; boundary=/);
      assert.ok(call.hasFile, 'a file field with a filename');
      assert.ok(call.wav, 'the audio arrives as WAV bytes, not base64 text');
      assert.equal(call.language, code);
      assert.equal(call.model, undefined, 'Sarvam picks its default model unless one is configured');
    }
  });
});

test('S03 an unknown language is sent as auto-detect, and a configured model is passed on', async () => {
  await withRelay({ model: 'saaras:v3' }, async (r, sarvam) => {
    await r.post({ audio: wavBase64(), lang: 'xx' });
    assert.equal(sarvam.calls.at(-1).language, 'unknown');
    assert.equal(sarvam.calls.at(-1).model, 'saaras:v3');
  });
});

test('S04 without a key the relay answers no-key and never calls Sarvam', async () => {
  await withRelay({ key: '   ' }, async (r, sarvam) => {
    const res = await r.post({ audio: wavBase64(), lang: 'hi' });
    assert.equal(res.status, 503);
    assert.equal(res.json.reason, 'no-key');
    assert.equal(sarvam.calls.length, 0);
  });
});

test('S05 each Sarvam failure maps to its one reason', async () => {
  const cases = [
    [{ status: 402, body: { error: { message: 'Insufficient quota', code: 'insufficient_quota_error' } } }, 'no-credit'],
    [{ status: 429, body: { error: { message: 'Quota exceeded', code: 'insufficient_quota_error' } } }, 'no-credit'],
    [{ status: 403, body: { error: { message: 'Invalid API key', code: 'invalid_api_key_error' } } }, 'bad-key'],
    [{ status: 429, body: { error: { message: 'Rate limited', code: 'rate_limit_exceeded_error' } } }, 'busy'],
    [{ status: 400, body: { error: { message: 'Audio longer than 30 seconds', code: 'invalid_request_error' } } }, 'bad-audio'],
    [{ status: 500, body: { error: { message: 'boom', code: 'internal_server_error' } } }, 'upstream'],
    [{ status: 503, body: { error: { message: 'Service overloaded' } } }, 'upstream'],
    [{ status: 200, body: { error: 'not json transcript' } }, 'upstream'],
    [{ hang: true }, 'timeout'],
    [{ destroy: true }, 'unreachable'],
  ];
  await withRelay({ timeoutMs: 300 }, async (r, sarvam) => {
    for (const [reply, reason] of cases) {
      sarvam.reply(reply);
      const res = await r.post({ audio: wavBase64(), lang: 'hi' });
      assert.equal(res.json?.reason, reason, `${JSON.stringify(reply)} -> ${res.text}`);
      assert.ok(res.status >= 500 || res.status === 429 || res.status === 402, `an error status, got ${res.status}`);
    }
  });
});

test('S05 an empty transcript is silence: 200 with empty text, not a failure', async () => {
  await withRelay({}, async (r, sarvam) => {
    sarvam.reply({ status: 200, body: { request_id: 'r2', transcript: '   ', language_code: null } });
    const res = await r.post({ audio: wavBase64(), lang: 'kn' });
    assert.equal(res.status, 200);
    assert.equal(res.json.text, '');
    assert.equal(res.json.reason, undefined);
  });
});

test('S05 Sarvam unreachable at its address maps to unreachable', async () => {
  const r = await relay({ sarvam: { url: 'http://127.0.0.1:9/speech-to-text' }, timeoutMs: 2000 });
  try {
    const res = await r.post({ audio: wavBase64(), lang: 'hi' });
    assert.equal(res.json.reason, 'unreachable');
  } finally { await r.close(); }
});

test('S06 the key never appears in a response or a log line', async () => {
  await withRelay({ timeoutMs: 300 }, async (r, sarvam) => {
    const seen = [];
    const replies = [
      { status: 200, body: { transcript: 'ok' } },
      { status: 403, body: { error: { message: `Invalid API key ${KEY}`, code: 'invalid_api_key_error' } } },
      { status: 500, body: { error: { message: `upstream echoed ${KEY}` } } },
      { hang: true },
    ];
    for (const reply of replies) { sarvam.reply(reply); seen.push((await r.post({ audio: wavBase64(), lang: 'hi' })).text); }
    seen.push(await (await fetch(`${r.base}/api/config`)).text());
    for (const t of [...seen, ...r.logs]) assert.ok(!t.includes(KEY), `leaked in: ${t}`);
    assert.ok(r.logs.length >= 3, 'failures are logged (without the key)');
  });
});

test('S07 cross-origin, non-JSON, oversized or audio-less requests are refused', async () => {
  await withRelay({}, async (r, sarvam) => {
    assert.equal((await r.post({ audio: wavBase64() }, { Origin: 'https://evil.example' })).status, 403);
    assert.equal((await r.post('audio=x', { 'Content-Type': 'text/plain' })).status, 403);
    assert.equal((await r.post({ lang: 'hi' })).status, 400);
    assert.equal((await r.post({ audio: '', lang: 'hi' })).status, 400);
    assert.equal((await r.post({ audio: 'a'.repeat(1_600_000), lang: 'hi' })).status, 413);
    assert.equal((await r.post('{not json')).status, 400);
    assert.equal(sarvam.calls.length, 0, 'none of these reached Sarvam');
  });
});

test('S07 the per-minute cap holds and frees up after a minute', async () => {
  let t = 1_000_000;
  await withRelay({ now: () => t }, async (r, sarvam) => {
    for (let i = 0; i < 20; i++) assert.equal((await r.post({ audio: wavBase64(), lang: 'hi' })).status, 200);
    const capped = await r.post({ audio: wavBase64(), lang: 'hi' });
    assert.equal(capped.status, 429);
    assert.equal(capped.json.reason, 'busy');
    assert.equal(sarvam.calls.length, 20);
    t += 61_000;
    assert.equal((await r.post({ audio: wavBase64(), lang: 'hi' })).status, 200);
  });
});
