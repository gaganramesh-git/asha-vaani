import test from 'node:test';
import assert from 'node:assert/strict';

let rec;
globalThis.webkitSpeechRecognition = class {
  constructor() { rec = this; }
  start() { this.running = true; }
  stop() { if (this.running) { this.running = false; this.onend(); } }
  abort() { this.stop(); }
  hear(...parts) { this.onresult({ results: parts.map(([transcript, isFinal, confidence = 0]) => Object.assign([{ transcript, confidence }], { isFinal })) }); }
};
const { listen } = await import('../public/speech.js');

function begin(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const log = [];
  const handle = listen({ onPartial: () => {}, onEnd: () => log.push('end'), onResult: (text, c) => log.push(`result:${text}:${c}`), onError: e => log.push(`error:${e}`) });
  return { log, handle, tick: ms => t.mock.timers.tick(ms) };
}

test('a 2.5 second pause mid-sentence does not cut her off', t => {
  const { log, tick } = begin(t);
  rec.hear(['सुनीता देवी', true, 0.9]);
  tick(2500);
  assert.deepEqual(log, []);
  rec.hear(['सुनीता देवी', true, 0.9], ['बीपी 140 बाय 90', false]);
  tick(2500);
  assert.deepEqual(log, []);
  tick(600);
  assert.deepEqual(log, ['end', 'result:सुनीता देवी बीपी 140 बाय 90:0.9']);
});

test('tapping the mic finishes at once and delivers the words once, after listening ended', t => {
  const { log, handle, tick } = begin(t);
  rec.hear(['हाँ', false]);
  handle.stop();
  handle.stop();
  tick(20000);
  assert.deepEqual(log, ['end', 'result:हाँ:undefined']);
});

test('it waits 10 seconds for the first word, then says nothing was heard', t => {
  const { log, tick } = begin(t);
  tick(9900);
  assert.deepEqual(log, []);
  tick(200);
  assert.deepEqual(log, ['end', 'error:no-speech']);
});

test('aborting delivers nothing; a blocked mic reports its reason', t => {
  const a = begin(t);
  rec.hear(['हाँ', true, 0.9]);
  a.handle.abort();
  assert.deepEqual(a.log, ['end']);
  const b = listen({ onPartial() {}, onEnd() {}, onResult() { assert.fail(); }, onError: e => assert.equal(e, 'not-allowed') });
  assert.ok(b);
  rec.onerror({ error: 'not-allowed' });
  rec.stop();
});
