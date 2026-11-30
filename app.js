// Screen and mic wiring. All decisions live in core.js; this file only shows them, one step at a time, in Hindi or English.
import { handle, initialState, restore } from './core.js';
import { support, listen, speak, stopSpeaking } from './speech.js';
import { toSpeech as hi } from './devanagari.js';
import { addDays } from './extract.js';
import { screenText, spokenEnglish, mustHaveFullBp, EN } from './messages.js';

const STORE = 'asha-vaani-v2'; // bump when the saved state's shape changes
const START_PROMPT = 'Boliye, kiska visit tha?';
const LANG_STORE = 'asha-vaani-lang';
let lang = 'hi';
try { if (localStorage.getItem(LANG_STORE) === 'en') lang = 'en'; } catch { /* Hindi by default */ }
const T = (hindi, english) => (lang === 'en' ? english : hindi);
const idleHint = () => T('माइक दबाइए और विज़िट बोलिए', 'Press the mic and say the visit');

const ERRORS_HI = {
  'no-speech': 'जब तैयार हों, माइक दबाकर बोलिए।',
  'not-allowed': 'माइक की अनुमति नहीं मिली। नीचे लिखकर भेजिए।',
  'service-not-allowed': 'माइक की अनुमति नहीं मिली। नीचे लिखकर भेजिए।',
  'audio-capture': 'माइक नहीं मिला। नीचे लिखकर भेजिए।',
  network: 'आवाज़ पहचानने के लिए इंटरनेट चाहिए। नीचे लिखकर भेजिए।',
  'wispr-failed': 'Wispr Flow से जवाब नहीं मिला। नीचे लिखकर भेजिए।',
};
const ERRORS_EN = {
  'no-speech': 'Press the mic when you are ready.',
  'not-allowed': 'Mic permission was not given. Type below instead.',
  'service-not-allowed': 'Mic permission was not given. Type below instead.',
  'audio-capture': 'No mic found. Type below instead.',
  network: 'Speech recognition needs internet. Type below instead.',
  'wispr-failed': 'Wispr Flow did not answer. Type below instead.',
};
const WORDS_HI = { labels: { visit_type: 'विज़िट', months_pregnant: 'महीने', bp: 'बीपी', hb: 'एच बी', weight_kg: 'वज़न (किलो)', medicines: 'दवाई / टीका', follow_up_date: 'अगला चेकअप' },
  visits: { ANC: 'गर्भ जाँच (ANC)', PNC: 'प्रसव के बाद (PNC)', newborn: 'नवजात', immunisation: 'टीकाकरण', TB: 'टीबी' },
  medicines: { iron: 'आयरन', calcium: 'कैल्शियम', ORS: 'ओ आर एस', paracetamol: 'पैरासिटामोल', vaccine: 'टीका', tablet: 'गोली' },
  flags: { bp_pregnancy: 'बीपी ज़्यादा है', severe_anaemia: 'खून की बहुत कमी है', low_birth_weight: 'बच्चे का वज़न कम है' } };
const WORDS_EN = {
  labels: { visit_type: 'Visit', months_pregnant: 'Months', bp: 'BP', hb: 'Hb', weight_kg: 'Weight (kg)', medicines: 'Medicine / vaccine', follow_up_date: 'Next check-up' },
  visits: EN.visits, medicines: EN.medicines,
  flags: { bp_pregnancy: 'Blood pressure is high', severe_anaemia: 'Severe anaemia', low_birth_weight: 'Baby\'s weight is low' },
};
const words = () => T(WORDS_HI, WORDS_EN);
const FLAGGED_ROW = { bp: 'bp_pregnancy', hb: 'severe_anaemia', weight_kg: 'low_birth_weight' };
const CORRECTABLE = ['bp_systolic', 'bp_diastolic', 'hb', 'weight_kg'];

const $ = id => document.getElementById(id);
const localToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const showDate = iso => new Date(`${iso}T00:00:00Z`).toLocaleDateString(T('hi-IN', 'en-IN'), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const patientLine = p => T(`${hi(p.name)} · वार्ड ${p.ward}`, `${p.name} · Ward ${p.ward}`);
const medicineList = d => d.medicines.map(m => words().medicines[m] ?? m).join(', ');

function load() {
  try {
    return restore(JSON.parse(localStorage.getItem(STORE)));
  } catch { /* private window or blocked storage: start fresh */ }
  return initialState();
}
function persist() {
  try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* the app still works without storage */ }
}

let state = load();
let listener = null;
let wispr = false;
let lastReply = null;          // what is on screen, so switching language can redraw it
let corrections = {};          // field -> the value that was struck out in the open visit
const { voice, note } = support();

// On a wide screen the register is the right-hand page and stays open; on a phone it is a drawer.
const wide = matchMedia('(min-width: 900px)');
const layoutRecord = () => { $('record').open = wide.matches; };
wide.addEventListener('change', layoutRecord);
layoutRecord();
$('record').querySelector('summary').addEventListener('click', e => { if (wide.matches) e.preventDefault(); });

function addBubble(who, text) {
  $('log').append(el('li', text, who));
  $('log').scrollTop = $('log').scrollHeight;
}

// Compare the open record before and after a sentence: a replaced value gets struck through.
function trackCorrections(before, after) {
  if (!after) return; // just saved or cancelled: the page still shows what was written
  if (!before || before.patient_id !== after.patient_id) { corrections = {}; return; }
  for (const field of CORRECTABLE) {
    if (before[field] != null && after[field] != null && before[field] !== after[field]) corrections[field] = before[field];
    if (corrections[field] === after[field]) delete corrections[field];
  }
}

// Digits sit in boxes, as on a printed form. The whole number is kept as text for screen readers.
function boxes(value) {
  const node = el('span', null, 'boxes');
  node.append(el('span', value, 'sr-only'));
  for (const c of String(value)) {
    const cell = el('span', c, /\d/.test(c) ? 'cell' : 'dot');
    cell.setAttribute('aria-hidden', 'true');
    node.append(cell);
  }
  return node;
}

// A corrected value keeps the struck-out old one beside it, like a hand correction in a register.
function valueNode(draft, field, show = boxes) {
  const value = draft[field] ?? '?';
  if (!(field in corrections)) return show(value);
  const change = el('span', null, 'change');
  const now = el('ins');
  now.append(show(value));
  change.append(el('span', T('पहले', 'was'), 'sr-only'), el('del', corrections[field]), el('span', T('अब', 'now'), 'sr-only'), now);
  return change;
}

// The one value being asked about, large.
function renderFocus(show) {
  const field = show.pending?.startsWith('bp') ? 'bp' : show.pending;
  const d = show.draft;
  const visible = Boolean(d) && !show.saved && ['bp', 'hb', 'weight_kg'].includes(field) && ['readback', 'fix'].includes(state.mode);
  $('focus').hidden = !visible;
  if (!visible) return;
  $('focus').classList.toggle('danger', show.flags.includes(FLAGGED_ROW[field]));
  $('focus-label').textContent = words().labels[field];
  const parts = field === 'bp' ? [valueNode(d, 'bp_systolic'), el('span', '/'), valueNode(d, 'bp_diastolic')] : [valueNode(d, field)];
  $('focus-value').replaceChildren(...parts);
}

// Who this is about, plus the other entries she is also confirming.
function renderContext(show) {
  const d = show.draft;
  const open = Boolean(d) && !show.saved;
  $('who').hidden = !(open && show.patient);
  if (open && show.patient) $('who').textContent = patientLine(show.patient);
  const facts = !open ? [] : [
    words().visits[d.visit_type],
    d.months_pregnant != null ? T(`${d.months_pregnant} महीने`, `${d.months_pregnant} months`) : null,
    medicineList(d) || null,
    d.follow_up_date ? `${T('अगला चेकअप', 'Next check-up')} ${showDate(d.follow_up_date)}` : null,
  ].filter(Boolean);
  $('details').hidden = !facts.length;
  $('details').textContent = facts.join(' · ');
}

const NUMBER_ROWS = ['bp', 'hb', 'weight_kg'];

// The register form: every row is printed; what she says is written in. Pencil until confirmed, then ink.
function renderCard(show) {
  const d = show.draft;
  const LABELS = words().labels;
  const plain = v => el('span', v);
  const pair = () => {
    const cell = el('span');
    cell.append(valueNode(d, 'bp_systolic', plain), ' / ', valueNode(d, 'bp_diastolic', plain));
    return cell;
  };
  const number = field => (d[field] == null ? null : valueNode(d, field, plain));
  const rows = {
    patient: [T('मरीज़', 'Patient'), d && show.patient ? plain(patientLine(show.patient)) : null],
    visit_type: [LABELS.visit_type, d?.visit_type ? plain(words().visits[d.visit_type] ?? d.visit_type) : null],
    months_pregnant: [LABELS.months_pregnant, d?.months_pregnant != null ? plain(d.months_pregnant) : null],
    bp: [LABELS.bp, d && (d.bp_systolic != null || d.bp_diastolic != null) ? pair() : null],
    hb: [LABELS.hb, d ? number('hb') : null],
    weight_kg: [LABELS.weight_kg, d ? number('weight_kg') : null],
    medicines: [LABELS.medicines, d && medicineList(d) ? plain(medicineList(d)) : null],
    follow_up_date: [LABELS.follow_up_date, d?.follow_up_date ? plain(showDate(d.follow_up_date)) : null],
  };
  const list = el('dl');
  for (const [key, [label, value]] of Object.entries(rows)) {
    const row = el('div', null, 'row');
    const cell = el('dd');
    if (value) {
      const sure = show.saved || show.confirmed?.includes(key);
      row.classList.add(sure ? 'ink' : 'pencil');
      if (NUMBER_ROWS.includes(key)) row.classList.add('vital');
      if (show.flags?.includes(FLAGGED_ROW[key])) row.classList.add('danger');
      cell.append(value);
      if (NUMBER_ROWS.includes(key)) cell.append(el('span', sure ? T('पक्का', 'confirmed') : T('जाँच बाकी', 'to confirm'), 'state'));
    }
    row.append(el('dt', label), cell);
    list.append(row);
  }
  $('card').replaceChildren(list);
  $('card-empty').hidden = Boolean(d);
}

function renderLedger() {
  const rows = [...state.visits].reverse().slice(0, 5).map(v => {
    const p = state.patients.find(x => x.id === v.patient_id);
    const values = [
      v.bp_systolic != null ? `${T('बीपी', 'BP')} ${v.bp_systolic}/${v.bp_diastolic}` : '',
      v.hb != null ? `${T('एच बी', 'Hb')} ${v.hb}` : '',
      v.weight_kg != null ? `${T('वज़न', 'Weight')} ${v.weight_kg}` : '',
    ];
    const row = el('li', null, v.flags.length ? 'danger' : '');
    row.append(el('span', p ? patientLine(p) : ''), el('span', [...values, v.flags.length ? (v.referred ? T('रेफ़र किया', 'Referred') : T('रेफ़र करें', 'Refer')) : ''].filter(Boolean).join(' · ')));
    return row;
  });
  $('ledger').replaceChildren(...(rows.length ? rows : [el('li', T('अभी कोई विज़िट सेव नहीं हुई', 'No visits saved yet'), 'muted')]));
}

const visitsThisMonth = () => state.visits.filter(v => v.date.slice(0, 7) === localToday().slice(0, 7));

function followUps() {
  const tomorrow = addDays(localToday(), 1);
  const due = new Set(state.visits.filter(v => v.follow_up_date === tomorrow).map(v => v.patient_id));
  state.patients.filter(p => p.followUpIn === 1).forEach(p => due.add(p.id));
  return state.patients.filter(p => due.has(p.id));
}

function renderSide() {
  const month = visitsThisMonth();
  $('count').textContent = month.length;
  const counts = {};
  month.forEach(v => { const t = words().visits[v.visit_type] ?? T('अन्य', 'Other'); counts[t] = (counts[t] ?? 0) + 1; });
  $('breakdown').textContent = Object.entries(counts).map(([t, n]) => `${t}: ${n}`).join(' · ');
  const items = followUps().map(p => el('li', patientLine(p)));
  $('followups').replaceChildren(...(items.length ? items : [el('li', T('कल कोई फ़ॉलोअप नहीं है', 'No follow-ups tomorrow'))]));
}

// Tap answers for whatever the app is waiting on. They go through the same engine as speech.
function quickReplies() {
  const yesNo = [{ label: T('हाँ', 'Yes'), say: T('haan', 'yes'), kind: 'yes' }, { label: T('नहीं', 'No'), say: T('nahi', 'no') }];
  const patient = state.patients.find(p => p.id === state.draft?.patient_id);
  const options = {
    readback: yesNo, confirm_name: yesNo, new_patient: yesNo, new_kind: yesNo,
    pick: state.candidates.map(p => ({ label: T(`वार्ड ${p.ward}`, `Ward ${p.ward}`), sub: T(hi(p.name), p.name), say: `ward ${p.ward}` })),
    // Not offered when the engine would refuse it.
    fix: mustHaveFullBp(state, patient) ? [] : [{ label: T('पता नहीं', 'Not known'), say: T('pata nahi', 'not known') }],
  }[state.mode] ?? [];
  $('quick').replaceChildren(...options.map(({ label, sub, say, kind }) => {
    const button = el('button', label, kind);
    button.type = 'button';
    if (sub) button.append(el('small', sub));
    button.addEventListener('click', () => { listener?.abort(); stopSpeaking(); process(say, { typed: true }); });
    return button;
  }));
}

function render(show) {
  document.body.classList.toggle('visit-open', state.mode !== 'idle');
  renderContext(show);
  renderFocus(show);
  renderCard(show);
  const flags = show.flags ?? [];
  $('banner').hidden = !flags.length;
  $('banner-text').textContent = flags.length ? `${flags.map(f => words().flags[f]).join(' + ')}: ${T('आज ही ANM को रेफ़र करें', 'refer to the ANM today')}` : '';
  $('saved-note').hidden = !show.saved;
  $('saved-who').textContent = show.saved && show.patient ? patientLine(show.patient) : '';
  disarmCancel();
  $('cancel-visit').hidden = state.mode === 'idle';
  if (show.offerText) showTyping();
  renderSide();
  renderLedger();
  quickReplies();
}

// Cancelling throws away the visit, so it takes two separate taps. Saying "cancel" works at once.
const cancelLabel = () => T('यह विज़िट रद्द करें', 'Cancel this visit');
let cancelArmedAt = 0;
let cancelTimer;
function disarmCancel() {
  clearTimeout(cancelTimer);
  cancelArmedAt = 0;
  $('cancel-visit').classList.remove('armed');
  $('cancel-visit').textContent = cancelLabel();
}
$('cancel-visit').addEventListener('click', () => {
  if (!cancelArmedAt) {
    cancelArmedAt = Date.now();
    $('cancel-visit').classList.add('armed');
    $('cancel-visit').textContent = T('पक्का रद्द करें? फिर से दबाइए', 'Really cancel? Press again');
    cancelTimer = setTimeout(disarmCancel, 6000);
    return;
  }
  if (Date.now() - cancelArmedAt < 700) return; // a double tap is not a decision
  stopSpeaking();
  submitText('cancel');
});

function showTyping() {
  $('demo').open = true;
  $('typed').focus();
}

function process(text, { confidence, typed = false, spoken = false } = {}) {
  $('example').hidden = true;
  addBubble('you', text);
  const before = state.draft;
  const result = handle(state, text, { today: localToday(), confidence, typed, lang });
  state = result.state;
  persist();
  trackCorrections(before, state.draft);
  const opts = { patient: result.show.patient, saved: result.show.saved, monthCount: visitsThisMonth().length, lang, show: result.show, names: followUps().map(p => `${p.name}, ward ${p.ward}`) };
  const spokenText = lang === 'en' ? spokenEnglish(result.say.text, state, opts) : result.say.text;
  lastReply = { text: result.say.text, opts, show: result.show };
  addBubble('app', T(hi(spokenText), spokenText));
  $('ask').textContent = screenText(result.say.text, state, opts);
  document.body.classList.toggle('asked-followups', result.say.text.startsWith('Kal aapko'));
  render(result.show);
  // Hands-free: while a visit is open, listen again once the reply has been spoken.
  const keepListening = spoken && !wispr && state.mode !== 'idle' && state.noise < 2;
  speak(spokenText, () => { if (keepListening) startListening(); }, lang);
}

function setListening(on) {
  $('mic').classList.toggle('on', on);
  $('mic').setAttribute('aria-pressed', String(on));
  $('mic-label').textContent = on ? T('सुन रही हूँ… (पूरा हुआ? दबाइए)', 'Listening… (done? press)') : T('बोलिए', 'Speak');
}

function startListening() {
  if (listener) return;
  setListening(true);
  listener = listen({
    onPartial: text => { $('partial').textContent = text; },
    onResult: (text, confidence) => { $('partial').textContent = ''; process(text, { confidence, spoken: true }); },
    onError: code => {
      if (code === 'aborted') return;
      const message = T(ERRORS_HI, ERRORS_EN)[code] ?? T('माइक में दिक्कत आई। दोबारा कोशिश करें।', 'Mic problem. Please try again.');
      addBubble('app', message);
      $('ask').textContent = message;
      if (code !== 'no-speech') showTyping();
    },
    onEnd: () => { listener = null; $('partial').textContent = ''; setListening(false); },
  }, { wispr, names: state.patients.map(p => p.name), lang });
}

$('mic').addEventListener('click', () => {
  stopSpeaking();
  if (listener) return listener.stop();
  if (state.mode !== 'idle') return startListening();
  $('example').hidden = true;
  const english = 'Whose visit was it?';
  addBubble('app', T(hi(START_PROMPT), english));
  $('ask').textContent = T('बोलिए, किसकी विज़िट थी?', english);
  speak(T(START_PROMPT, english), startListening, lang);
});

// Typed and sample sentences: the answer appears at the top, so bring it into view.
function submitText(text) {
  listener?.abort();
  process(text, { typed: true });
  window.scrollTo(0, 0);
}

$('type-form').addEventListener('submit', e => {
  e.preventDefault();
  const text = $('typed').value.trim();
  if (!text) return;
  $('typed').value = '';
  submitText(text);
});

document.querySelectorAll('[data-say]').forEach(button => button.addEventListener('click', () => submitText(T(button.dataset.say, button.dataset.sayEn ?? button.dataset.say))));

$('reset').addEventListener('click', () => {
  listener?.abort();
  stopSpeaking();
  state = initialState();
  persist();
  corrections = {};
  document.body.classList.remove('asked-followups');
  $('log').replaceChildren();
  $('example').hidden = false;
  lastReply = null;
  $('ask').textContent = idleHint();
  $('record').open = wide.matches;
  $('demo').open = Boolean(note);
  render({ draft: null, flags: [] });
  window.scrollTo(0, 0);
});

if (!voice) $('mic').disabled = true;
if (note) $('demo').open = true; // any voice warning brings the text box forward
$('browser-note').textContent = note;
$('browser-note').hidden = !note;
globalThis.speechSynthesis?.getVoices(); // voices load lazily in Chrome
// Fixed page text carries its English beside it; the Hindi is remembered from the page itself.
function applyLanguage() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-en]').forEach(node => {
    node.dataset.hi ??= node.textContent;
    node.textContent = T(node.dataset.hi, node.dataset.en);
  });
  document.querySelectorAll('[data-en-label]').forEach(node => {
    node.dataset.hiLabel ??= node.getAttribute('aria-label');
    node.setAttribute('aria-label', T(node.dataset.hiLabel, node.dataset.enLabel));
  });
  document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  setListening(false);
}

// Two tabs. A first-time visitor starts on "How to use"; after that the register opens straight away.
const SEEN_STORE = 'asha-vaani-howto-seen';
function showTab(name) {
  const howto = name === 'howto';
  if (howto) { listener?.abort(); stopSpeaking(); }
  else { try { localStorage.setItem(SEEN_STORE, '1'); } catch { /* shown again next time */ } }
  $('howto').hidden = !howto;
  document.querySelector('.book').hidden = $('demo').hidden = howto;
  document.querySelectorAll('[data-tab]').forEach(b => (b.dataset.tab === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  window.scrollTo(0, 0);
}
document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
$('start').addEventListener('click', () => { showTab('register'); $('mic').focus(); });

// Draw whatever is open, in the current language, without changing it.
function redraw() {
  applyLanguage();
  if (lastReply) {
    $('ask').textContent = screenText(lastReply.text, state, { ...lastReply.opts, lang });
    return render(lastReply.show);
  }
  $('ask').textContent = state.mode === 'idle' ? idleHint() : T('एक विज़िट अधूरी है। “हाँ” से पूरा करें या रद्द करें।', 'A visit is unfinished. Say yes to finish it, or cancel.');
  // An empty sentence makes the engine report the open visit's danger flags; the result is not kept.
  const flags = state.draft ? handle(state, '', { today: localToday() }).show.flags : [];
  render({ draft: state.draft, patient: state.patients.find(p => p.id === state.draft?.patient_id), confirmed: state.confirmed, pending: state.pending, flags });
}

document.querySelectorAll('[data-lang]').forEach(button => button.addEventListener('click', () => {
  if (button.dataset.lang === lang) return;
  listener?.abort();
  stopSpeaking();
  lang = button.dataset.lang;
  try { localStorage.setItem(LANG_STORE, lang); } catch { /* not remembered next time */ }
  redraw();
}));

$('example').hidden = state.mode !== 'idle';
redraw();
let seen = false;
try { seen = Boolean(localStorage.getItem(SEEN_STORE)); } catch { /* show it */ }
showTab(seen || state.mode !== 'idle' ? 'register' : 'howto');

fetch('/api/config').then(r => (r.ok ? r.json() : { wispr: false })).catch(() => ({ wispr: false })).then(config => {
  wispr = Boolean(config.wispr) && Boolean(navigator.mediaDevices?.getUserMedia) && globalThis.isSecureContext;
  $('provider').textContent = wispr ? 'Speech: Wispr Flow' : 'Wispr key not set: using browser speech';
  if (wispr) { $('mic').disabled = false; $('browser-note').hidden = true; }
});
