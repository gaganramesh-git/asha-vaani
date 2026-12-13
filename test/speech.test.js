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
const { listen, startPhrase } = await import('../public/speech.js');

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

test('a finished yes is acted on after 1 second, so she need not say it twice; anything else still gets 3', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const said = words => { const log = []; listen({ onPartial() {}, onEnd() {}, onResult: x => log.push(x), onError() {} }, { isAnswer: x => x === 'yes' }); rec.hear(...words); return log; };
  const yes = said([['yes', false]]);
  t.mock.timers.tick(900); assert.deepEqual(yes, []);
  t.mock.timers.tick(200); assert.deepEqual(yes, ['yes']);
  const more = said([['yes', false]]);
  t.mock.timers.tick(800); rec.hear(['yes but upper 140', false]);
  t.mock.timers.tick(2900); assert.deepEqual(more, []);
  t.mock.timers.tick(200); assert.deepEqual(more, ['yes but upper 140']);
});

test('the same words sent twice by the phone are kept once; numbers are never dropped', t => {
  const heard = (...parts) => { const { log, handle } = begin(t); rec.hear(...parts.map(p => [p, true])); handle.stop(); t.mock.timers.reset(); return log.at(-1).split(':')[1]; };
  assert.equal(heard('yes', 'yes'), 'yes');
  assert.equal(heard('Pooja', 'Pooja BP', 'Pooja BP 120 by 80'), 'Pooja BP 120 by 80');
  assert.equal(heard('5', '5'), '5 5');
  assert.equal(heard('Pooja BP 120', '120 by 80'), 'Pooja BP 120 120 by 80');
  assert.equal(heard('Sunita', 'ward 3'), 'Sunita ward 3');
});

test('waiting for "start": anything else is dropped, then "start" ends the wait quickly with what follows it', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const wait = () => { const log = []; listen({ onPartial: x => log.push(`partial:${x}`), onEnd() {}, onResult: x => log.push(x), onError: e => log.push(e) }, { startOnly: true, isAnswer: x => startPhrase(x) === '' }); return log; };
  const talk = wait();
  rec.hear(['Sunita BP 160 by 110', true], ['let us start lunch', true]);
  t.mock.timers.tick(49000); assert.deepEqual(talk, []);
  t.mock.timers.tick(2000); assert.deepEqual(talk, ['no-speech']);
  const start = wait();
  rec.hear(['some other talk', true], ['Start', false]);
  t.mock.timers.tick(1100); assert.deepEqual(start, ['partial:start', 'start']);
  const all = wait();
  rec.hear(['start', true], ['Pooja BP 120 by 80', true]);
  t.mock.timers.tick(3100); assert.equal(all.at(-1), 'start Pooja BP 120 by 80');
});

test('the word "start" in all three languages, and words that only look like it', () => {
  for (const said of ['start', 'Start.', 'ok start', 'start now', 'शुरू', 'शुरू करो', 'स्टार्ट करो', 'ಶುರು', 'ಶುರು ಮಾಡಿ', 'ಪ್ರಾರಂಭ']) assert.equal(startPhrase(said), '', said);
  assert.equal(startPhrase('शुरू करो पूजा का बीपी 120 बाय 80'), 'पूजा का बीपी 120 बाय 80');
  for (const said of ['started iron', 'starting', 'Pooja', 'we start', 'शुरुआत', '']) assert.equal(startPhrase(said), null, said);
});
