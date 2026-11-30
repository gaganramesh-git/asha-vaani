// Screen and mic wiring. All decisions live in core.js; this file only shows them, one step at a time, in Hindi.
import { handle, initialState } from './core.js';
import { support, listen, speak, stopSpeaking } from './speech.js';
import { toSpeech as hi } from './devanagari.js';
import { addDays } from './extract.js';
import { screenText, mustHaveFullBp } from './messages.js';

const STORE = 'asha-vaani-v2'; // bump when the saved state's shape changes
const START_PROMPT = 'Boliye, kiska visit tha?';
const IDLE_HINT = 'माइक दबाइए और विज़िट बोलिए';
const ERRORS = {
  'no-speech': 'जब तैयार हों, माइक दबाकर बोलिए।',
  'not-allowed': 'माइक की अनुमति नहीं मिली। नीचे लिखकर भेजिए।',
  'service-not-allowed': 'माइक की अनुमति नहीं मिली। नीचे लिखकर भेजिए।',
  'audio-capture': 'माइक नहीं मिला। नीचे लिखकर भेजिए।',
  network: 'आवाज़ पहचानने के लिए इंटरनेट चाहिए। नीचे लिखकर भेजिए।',
  'wispr-failed': 'Wispr Flow से जवाब नहीं मिला। नीचे लिखकर भेजिए।',
};
const LABELS = { visit_type: 'विज़िट', months_pregnant: 'महीने', bp: 'बीपी', hb: 'एच बी', weight_kg: 'वज़न (किलो)', medicines: 'दवाई / टीका', follow_up_date: 'अगला चेकअप' };
const VISITS = { ANC: 'गर्भ जाँच (ANC)', PNC: 'प्रसव के बाद (PNC)', newborn: 'नवजात', immunisation: 'टीकाकरण', TB: 'टीबी' };
const MEDICINES = { iron: 'आयरन', calcium: 'कैल्शियम', ORS: 'ओ आर एस', paracetamol: 'पैरासिटामोल', vaccine: 'टीका', tablet: 'गोली' };
const FLAG_TITLES = { bp_pregnancy: 'बीपी ज़्यादा है', severe_anaemia: 'खून की बहुत कमी है', low_birth_weight: 'बच्चे का वज़न कम है' };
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
const hindiDate = iso => new Date(`${iso}T00:00:00Z`).toLocaleDateString('hi-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const patientLine = p => `${hi(p.name)} · वार्ड ${p.ward}`;
const medicineList = d => d.medicines.map(m => MEDICINES[m] ?? m).join(', ');

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (saved?.patients && saved?.visits) return saved;
  } catch { /* private window or blocked storage: start fresh */ }
  return initialState();
}
function persist() {
  try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* the app still works without storage */ }
}

let state = load();
let listener = null;
let wispr = false;
let corrections = {};          // field -> the value that was struck out in the open visit
let freshCorrections = [];     // fields changed by the latest sentence, so only those animate
const { voice, note } = support();

function addBubble(who, text) {
  $('log').append(el('li', text, who));
  $('log').scrollTop = $('log').scrollHeight;
}

// Compare the open record before and after a sentence: a replaced value gets struck through.
function trackCorrections(before, after) {
  freshCorrections = [];
  if (!after || !before || before.patient_id !== after.patient_id) { corrections = {}; return; }
  for (const field of CORRECTABLE) {
    if (before[field] != null && after[field] != null && before[field] !== after[field]) {
      corrections[field] = before[field];
      freshCorrections.push(field);
    }
    if (corrections[field] === after[field]) delete corrections[field];
  }
}

function valueNode(draft, field) {
  const value = draft[field] ?? '?';
  if (!(field in corrections)) return el('span', value);
  const change = el('span', null, freshCorrections.includes(field) ? 'change fresh' : 'change');
  change.append(el('span', 'पहले', 'sr-only'), el('del', corrections[field]), el('span', 'अब', 'sr-only'), el('ins', value));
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
  $('focus-label').textContent = LABELS[field];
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
    VISITS[d.visit_type],
    d.months_pregnant != null ? `${d.months_pregnant} महीने` : null,
    medicineList(d) || null,
    d.follow_up_date ? `अगला चेकअप ${hindiDate(d.follow_up_date)}` : null,
  ].filter(Boolean);
  $('details').hidden = !facts.length;
  $('details').textContent = facts.join(' · ');
}

function renderCard(show) {
  const card = $('card');
  card.replaceChildren();
  const d = show.draft;
  card.hidden = !d;
  $('card-empty').hidden = Boolean(d);
  if (!d) return;
  card.append(el('h2', show.patient ? patientLine(show.patient) : 'मरीज़?'));
  const rows = {
    visit_type: VISITS[d.visit_type] ?? d.visit_type, months_pregnant: d.months_pregnant,
    bp: d.bp_systolic != null || d.bp_diastolic != null ? `${d.bp_systolic ?? '?'} / ${d.bp_diastolic ?? '?'}` : null,
    hb: d.hb, weight_kg: d.weight_kg, medicines: medicineList(d) || null,
    follow_up_date: d.follow_up_date ? hindiDate(d.follow_up_date) : null,
  };
  const list = el('dl');
  for (const [key, value] of Object.entries(rows)) {
    if (value == null) continue;
    const row = el('div', null, show.flags.includes(FLAGGED_ROW[key]) ? 'row danger' : 'row');
    const cell = el('dd', value);
    if (show.saved || show.confirmed?.includes(key)) cell.append(el('span', '(पक्का)', 'tick'));
    row.append(el('dt', LABELS[key]), cell);
    list.append(row);
  }
  card.append(list);
  if (show.saved) card.append(el('p', 'रजिस्टर में सेव', 'stamp'));
}

const visitsThisMonth = () => state.visits.filter(v => v.date.slice(0, 7) === localToday().slice(0, 7));

function renderSide() {
  const month = visitsThisMonth();
  $('count').textContent = month.length;
  const counts = {};
  month.forEach(v => { const t = VISITS[v.visit_type] ?? 'अन्य'; counts[t] = (counts[t] ?? 0) + 1; });
  $('breakdown').textContent = Object.entries(counts).map(([t, n]) => `${t}: ${n}`).join(' · ');
  const tomorrow = addDays(localToday(), 1);
  const due = new Set(state.visits.filter(v => v.follow_up_date === tomorrow).map(v => v.patient_id));
  state.patients.filter(p => p.followUpIn === 1).forEach(p => due.add(p.id));
  const items = state.patients.filter(p => due.has(p.id)).map(p => el('li', patientLine(p)));
  $('followups').replaceChildren(...(items.length ? items : [el('li', 'कल कोई फ़ॉलोअप नहीं है')]));
}

// Tap answers for whatever the app is waiting on. They go through the same engine as speech.
function quickReplies() {
  const yesNo = [{ label: 'हाँ', say: 'haan', kind: 'yes' }, { label: 'नहीं', say: 'nahi' }];
  const patient = state.patients.find(p => p.id === state.draft?.patient_id);
  const options = {
    readback: yesNo, confirm_name: yesNo, new_patient: yesNo,
    pick: state.candidates.map(p => ({ label: `वार्ड ${p.ward}`, sub: hi(p.name), say: `ward ${p.ward}` })),
    // Not offered when the engine would refuse it.
    fix: mustHaveFullBp(state, patient) ? [] : [{ label: 'पता नहीं', say: 'pata nahi' }],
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
  $('banner-text').textContent = flags.length ? `${flags.map(f => FLAG_TITLES[f]).join(' + ')}: आज ही ANM को रेफ़र करें` : '';
  $('saved-note').hidden = !show.saved;
  $('saved-who').textContent = show.saved && show.patient ? patientLine(show.patient) : '';
  disarmCancel();
  $('cancel-visit').hidden = state.mode === 'idle';
  if (show.offerText) showTyping();
  renderSide();
  quickReplies();
}

// Cancelling throws away the visit, so it takes two separate taps. Saying "cancel" works at once.
const CANCEL_LABEL = 'यह विज़िट रद्द करें';
let cancelArmedAt = 0;
let cancelTimer;
function disarmCancel() {
  clearTimeout(cancelTimer);
  cancelArmedAt = 0;
  $('cancel-visit').classList.remove('armed');
  $('cancel-visit').textContent = CANCEL_LABEL;
}
$('cancel-visit').addEventListener('click', () => {
  if (!cancelArmedAt) {
    cancelArmedAt = Date.now();
    $('cancel-visit').classList.add('armed');
    $('cancel-visit').textContent = 'पक्का रद्द करें? फिर से दबाइए';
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
  const result = handle(state, text, { today: localToday(), confidence, typed });
  state = result.state;
  persist();
  trackCorrections(before, state.draft);
  addBubble('app', hi(result.say.text));
  $('ask').textContent = screenText(result.say.text, state, { patient: result.show.patient, saved: result.show.saved, monthCount: visitsThisMonth().length });
  document.body.classList.toggle('asked-followups', result.say.text.startsWith('Kal aapko'));
  render(result.show);
  // Hands-free: while a visit is open, listen again once the reply has been spoken.
  const keepListening = spoken && !wispr && state.mode !== 'idle' && state.noise < 2;
  speak(result.say.text, () => { if (keepListening) startListening(); });
}

function setListening(on) {
  $('mic').classList.toggle('on', on);
  $('mic').setAttribute('aria-pressed', String(on));
  $('mic-label').textContent = on ? 'सुन रही हूँ… (पूरा हुआ? दबाइए)' : 'बोलिए';
}

function startListening() {
  if (listener) return;
  setListening(true);
  listener = listen({
    onPartial: text => { $('partial').textContent = text; },
    onResult: (text, confidence) => { $('partial').textContent = ''; process(text, { confidence, spoken: true }); },
    onError: code => {
      if (code === 'aborted') return;
      const message = ERRORS[code] ?? 'माइक में दिक्कत आई। दोबारा कोशिश करें।';
      addBubble('app', message);
      $('ask').textContent = message;
      if (code !== 'no-speech') showTyping();
    },
    onEnd: () => { listener = null; $('partial').textContent = ''; setListening(false); },
  }, { wispr, names: state.patients.map(p => p.name) });
}

$('mic').addEventListener('click', () => {
  stopSpeaking();
  if (listener) return listener.stop();
  if (state.mode !== 'idle') return startListening();
  $('example').hidden = true;
  addBubble('app', hi(START_PROMPT));
  $('ask').textContent = 'बोलिए, किसकी विज़िट थी?';
  speak(START_PROMPT, startListening);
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

document.querySelectorAll('[data-say]').forEach(button => button.addEventListener('click', () => submitText(button.dataset.say)));

$('reset').addEventListener('click', () => {
  listener?.abort();
  stopSpeaking();
  state = initialState();
  persist();
  corrections = {};
  document.body.classList.remove('asked-followups');
  $('log').replaceChildren();
  $('example').hidden = false;
  $('ask').textContent = IDLE_HINT;
  $('record').open = false;
  $('demo').open = Boolean(note);
  render({ draft: null, flags: [] });
  window.scrollTo(0, 0);
});

if (!voice) $('mic').disabled = true;
if (note) $('demo').open = true; // any voice warning brings the text box forward
$('browser-note').textContent = note;
$('browser-note').hidden = !note;
globalThis.speechSynthesis?.getVoices(); // voices load lazily in Chrome
$('example').hidden = state.mode !== 'idle';
if (state.mode !== 'idle') $('ask').textContent = 'एक विज़िट अधूरी है। “हाँ” से पूरा करें या रद्द करें।';
// An empty sentence makes the engine report the open visit's danger flags; the result is not kept.
const resumedFlags = state.draft ? handle(state, '', { today: localToday() }).show.flags : [];
render({ draft: state.draft, patient: state.patients.find(p => p.id === state.draft?.patient_id), confirmed: state.confirmed, pending: state.pending, flags: resumedFlags });

fetch('/api/config').then(r => (r.ok ? r.json() : { wispr: false })).catch(() => ({ wispr: false })).then(config => {
  wispr = Boolean(config.wispr) && Boolean(navigator.mediaDevices?.getUserMedia) && globalThis.isSecureContext;
  $('provider').textContent = wispr ? 'Speech: Wispr Flow' : 'Wispr key not set: using browser speech';
  if (wispr) { $('mic').disabled = false; $('browser-note').hidden = true; }
});
