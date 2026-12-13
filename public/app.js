// Screen and mic wiring. All decisions live in core.js; this file only shows them, one step at a time, in Hindi, English or Kannada.
import { handle, initialState, restore, dueVisits, sampleVisits, syncFromOtherTab, claimSummary, highRisk } from './core.js';
import { toFhir } from './fhir.js';
import { SYMPTOMS, symptomWords, isUrgent } from './symptoms.js';
import { support, listen, speak as speakAloud, stopSpeaking, setCloudVoice } from './speech.js';
import { toSpeech as hi } from './devanagari.js';
import { screenText, spokenEnglish, spokenKannada, referralMessage, mustHaveFullBp, EN, KN } from './messages.js';
import { createAccount, cachedUser, registerKey } from './account.js';
import { STT_STORE, COOL_OFF_MS, sarvamReady, initialChoice, chooseEngine, engineLabel, fallbackMessage } from './stt.js';

const STORE = 'asha-vaani-v2'; // bump when the saved state's shape changes
const START_PROMPT = 'Boliye, kiska visit tha?';
const LANG_STORE = 'asha-vaani-lang';
let lang = 'hi';
try { const saved = localStorage.getItem(LANG_STORE); if (saved === 'en' || saved === 'kn') lang = saved; } catch { /* Hindi by default */ }
// Kannada falls back to English wherever a Kannada line has not been written yet.
const T = (hindi, english, kannada = english) => (lang === 'en' ? english : lang === 'kn' ? kannada : hindi);
const idleHint = () => T('माइक दबाइए और विज़िट बोलिए', 'Press the mic and say the visit', 'ಮೈಕ್ ಒತ್ತಿ ಭೇಟಿಯನ್ನು ಹೇಳಿ');

const ERRORS_HI = {
  'no-speech': 'जब तैयार हों, माइक दबाकर बोलिए।',
  'not-allowed': 'माइक की अनुमति नहीं मिली। नीचे लिखकर भेजिए।',
  'service-not-allowed': 'माइक की अनुमति नहीं मिली। नीचे लिखकर भेजिए।',
  'audio-capture': 'माइक नहीं मिला। नीचे लिखकर भेजिए।',
  network: 'आवाज़ पहचानने के लिए इंटरनेट चाहिए। नीचे लिखकर भेजिए।',
  'language-not-supported': 'यह ब्राउज़र इस भाषा को नहीं पहचानता। नीचे लिखकर भेजिए।',
};
const ERRORS_EN = {
  'no-speech': 'Press the mic when you are ready.',
  'not-allowed': 'Mic permission was not given. Type below instead.',
  'service-not-allowed': 'Mic permission was not given. Type below instead.',
  'audio-capture': 'No mic found. Type below instead.',
  network: 'Speech recognition needs internet. Type below instead.',
  'language-not-supported': 'This browser cannot recognise this language. Type below instead.',
};
// First draft: checked by a native speaker (docs/finale-goal.md, gate G9).
const ERRORS_KN = {
  'no-speech': 'ಸಿದ್ಧವಾದಾಗ ಮೈಕ್ ಒತ್ತಿ ಮಾತನಾಡಿ.',
  'not-allowed': 'ಮೈಕ್‌ಗೆ ಅನುಮತಿ ಸಿಗಲಿಲ್ಲ. ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.',
  'service-not-allowed': 'ಮೈಕ್‌ಗೆ ಅನುಮತಿ ಸಿಗಲಿಲ್ಲ. ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.',
  'audio-capture': 'ಮೈಕ್ ಸಿಗಲಿಲ್ಲ. ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.',
  network: 'ಧ್ವನಿ ಗುರುತಿಸಲು ಇಂಟರ್ನೆಟ್ ಬೇಕು. ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.',
  'language-not-supported': 'ಈ ಬ್ರೌಸರ್ ಈ ಭಾಷೆಯನ್ನು ಗುರುತಿಸುವುದಿಲ್ಲ. ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.',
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
const WORDS_KN = {
  labels: { visit_type: 'ಭೇಟಿ', months_pregnant: 'ತಿಂಗಳು', bp: 'ಬಿಪಿ', hb: 'ಎಚ್‌ಬಿ', weight_kg: 'ತೂಕ (ಕೆಜಿ)', medicines: 'ಔಷಧಿ / ಲಸಿಕೆ', follow_up_date: 'ಮುಂದಿನ ತಪಾಸಣೆ' },
  visits: KN.visits, medicines: KN.medicines,
  flags: { bp_pregnancy: 'ಬಿಪಿ ಹೆಚ್ಚಾಗಿದೆ', severe_anaemia: 'ತೀವ್ರ ರಕ್ತಹೀನತೆ', low_birth_weight: 'ಮಗುವಿನ ತೂಕ ಕಡಿಮೆ' },
};
const words = () => T(WORDS_HI, WORDS_EN, WORDS_KN);
for (const [w, l, postnatal] of [[WORDS_HI, 'hi', 'प्रसव के बाद बीपी ज़्यादा है'], [WORDS_EN, 'en', 'Blood pressure is high after delivery'], [WORDS_KN, 'kn', 'ಹೆರಿಗೆಯ ನಂತರ ಬಿಪಿ ಹೆಚ್ಚಾಗಿದೆ']]) {
  w.labels.symptoms = { hi: 'लक्षण', en: 'Symptoms', kn: 'ಲಕ್ಷಣಗಳು' }[l];
  w.flags.bp_postnatal = postnatal;
  for (const [key, x] of Object.entries(SYMPTOMS)) w.flags[key] = x[l][0].toUpperCase() + x[l].slice(1);
}
const FLAGGED_ROW = { bp: ['bp_pregnancy', 'bp_postnatal'], hb: ['severe_anaemia'], weight_kg: ['low_birth_weight'], symptoms: Object.keys(SYMPTOMS) };
const rowFlagged = (key, flags) => Boolean(FLAGGED_ROW[key]?.some(f => flags?.includes(f)));
const CORRECTABLE = ['bp_systolic', 'bp_diastolic', 'hb', 'weight_kg'];

const $ = id => document.getElementById(id);
const localToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const showDate = iso => new Date(`${iso}T00:00:00Z`).toLocaleDateString(T('hi-IN', 'en-IN', 'kn-IN'), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const patientLine = p => { const baby = p.kind === 'newborn'; return T(`${hi(p.name)}${baby ? ' का बच्चा' : ''} · वार्ड ${p.ward}`, `${p.name}${baby ? "'s baby" : ''} · Ward ${p.ward}`, `${p.name}${baby ? ' ಅವರ ಮಗು' : ''} · ವಾರ್ಡ್ ${p.ward}`); };
const medicineList = d => d.medicines.map(m => words().medicines[m] ?? m).join(', ');

// Logged out, the register is this phone's own. Logged in, each ASHA has her own register on the phone.
let storeKey = cachedUser() ? registerKey(cachedUser()) : STORE;
function load() {
  try {
    const stored = localStorage.getItem(storeKey);
    if (stored) return restore(JSON.parse(stored));
  } catch { /* private window or blocked storage: start fresh */ }
  return demoState();
}
// Sample patients plus made-up past visits, so the lists and the claim sheet have something to show.
const demoState = () => ({ ...initialState(), visits: sampleVisits(localToday()) });
// Returns false when the browser would not store it, so the screen can say so instead of claiming it was saved.
function save() {
  try { localStorage.setItem(storeKey, JSON.stringify(state)); return true; } catch { return false; }
}
function persist() {
  const stored = save();
  account.changed(); // sync runs later; saving never waits for the network
  return stored;
}
// Another tab saved: take its visits, keep whatever is open here.
addEventListener('storage', e => {
  if (e.key !== storeKey || !e.newValue) return;
  try { state = syncFromOtherTab(state, JSON.parse(e.newValue)); } catch { return; }
  renderSide();
  renderLedger();
});

let state = load();
const account = createAccount({
  $: id => document.getElementById(id),
  T, // account lines have no Kannada yet, so Kannada shows the English line
  getState: () => state,
  // Records from the server: keep them and redraw, but this is not a new save.
  setState: next => { state = next; save(); redraw(); },
  onUserChange: user => {
    listener?.abort();
    stopSpeaking();
    storeKey = user ? registerKey(user) : STORE;
    state = load();
    corrections = {};
    lastReply = null;
    $('log').replaceChildren();
    redraw();
  },
});
let listener = null;
// Speech recognition: her choice on the switch (Sarvam or the phone's own), and what can actually listen.
let sttLoaded = false;                               // until /api/config answers, nothing is known about Sarvam
let sttReady = { ok: false, reason: 'no-server' };
let sttChoice = 'browser';
let sttFailedAt = 0;                                 // when Sarvam last failed: the phone listens for a while after
let sttTimer = null;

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
  change.append(el('span', T('पहले', 'was', 'ಹಿಂದೆ'), 'sr-only'), el('del', corrections[field]), el('span', T('अब', 'now', 'ಈಗ'), 'sr-only'), now);
  return change;
}

// The one value being asked about, large.
function renderFocus(show) {
  const field = show.pending?.startsWith('bp') ? 'bp' : show.pending;
  const d = show.draft;
  const visible = Boolean(d) && !show.saved && ['bp', 'hb', 'weight_kg'].includes(field) && ['readback', 'fix'].includes(state.mode);
  $('focus').hidden = !visible;
  if (!visible) return;
  $('focus').classList.toggle('danger', rowFlagged(field, show.flags));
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
    d.months_pregnant != null ? T(`${d.months_pregnant} महीने`, `${d.months_pregnant} months`, `${d.months_pregnant} ತಿಂಗಳು`) : null,
    medicineList(d) || null,
    symptomWords(d.symptoms ?? [], lang) || null,
    d.follow_up_date ? `${T('अगला चेकअप', 'Next check-up', 'ಮುಂದಿನ ತಪಾಸಣೆ')} ${showDate(d.follow_up_date)}` : d.date_unclear ? dateUnclear() : null,
  ].filter(Boolean);
  $('details').hidden = !facts.length;
  $('details').textContent = facts.join(' · ');
}

const dateUnclear = () => T('अगली विज़िट की तारीख साफ़ नहीं थी, दोबारा बोलिए', 'The next visit date was not clear, say it again', 'ಮುಂದಿನ ಭೇಟಿಯ ದಿನಾಂಕ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ, ಮತ್ತೆ ಹೇಳಿ');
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
    patient: [T('मरीज़', 'Patient', 'ರೋಗಿ'), d && show.patient ? plain(patientLine(show.patient)) : null],
    visit_type: [LABELS.visit_type, d?.visit_type ? plain(words().visits[d.visit_type] ?? d.visit_type) : null],
    months_pregnant: [LABELS.months_pregnant, d?.months_pregnant != null ? plain(d.months_pregnant) : null],
    bp: [LABELS.bp, d && (d.bp_systolic != null || d.bp_diastolic != null) ? pair() : null],
    hb: [LABELS.hb, d ? number('hb') : null],
    weight_kg: [LABELS.weight_kg, d ? number('weight_kg') : null],
    symptoms: [LABELS.symptoms, d?.symptoms?.length ? plain(symptomWords(d.symptoms, lang)) : null],
    medicines: [LABELS.medicines, d && medicineList(d) ? plain(medicineList(d)) : null],
    follow_up_date: [LABELS.follow_up_date, d?.follow_up_date ? plain(showDate(d.follow_up_date)) : d?.date_unclear && !show.saved ? plain(dateUnclear()) : null],
  };
  const list = el('dl');
  for (const [key, [label, value]] of Object.entries(rows)) {
    const row = el('div', null, 'row');
    const cell = el('dd');
    if (value) {
      const sure = show.saved || show.confirmed?.includes(key);
      row.classList.add(sure ? 'ink' : 'pencil');
      if (NUMBER_ROWS.includes(key)) row.classList.add('vital');
      if (rowFlagged(key, show.flags)) row.classList.add('danger');
      cell.append(value);
      if (NUMBER_ROWS.includes(key)) cell.append(el('span', sure ? T('पक्का', 'confirmed', 'ದೃಢೀಕರಿಸಲಾಗಿದೆ') : T('जाँच बाकी', 'to confirm', 'ಪರಿಶೀಲಿಸಬೇಕು'), 'state'));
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
      v.bp_systolic != null ? `${T('बीपी', 'BP', 'ಬಿಪಿ')} ${v.bp_systolic}/${v.bp_diastolic}` : '',
      v.hb != null ? `${T('एच बी', 'Hb', 'ಎಚ್‌ಬಿ')} ${v.hb}` : '',
      v.weight_kg != null ? `${T('वज़न', 'Weight', 'ತೂಕ')} ${v.weight_kg}` : '',
      symptomWords(v.symptoms ?? [], lang),
    ];
    const row = el('li', null, v.flags.length ? 'danger' : '');
    row.append(el('span', p ? patientLine(p) : ''), el('span', values.filter(Boolean).join(' · ')));
    if (v.flags.length && p) row.append(referralSteps(v, p));
    return row;
  });
  $('ledger').replaceChildren(...(rows.length ? rows : [el('li', T('अभी कोई विज़िट सेव नहीं हुई', 'No visits saved yet', 'ಇನ್ನೂ ಯಾವುದೇ ಭೇಟಿ ಉಳಿಸಿಲ್ಲ'), 'muted')]));
}

// Refer -> referred -> ANM saw her. The message goes from her own phone; nothing is sent by the app.
function referralSteps(v, p) {
  const box = el('span', null, 'refer-steps');
  if (!v.seen) {
    const text = encodeURIComponent(referralMessage(v, p, lang));
    const wa = el('a', 'WhatsApp', 'wa');
    wa.href = `https://wa.me/?text=${text}`;
    wa.target = '_blank';
    wa.rel = 'noopener';
    const sms = el('a', 'SMS', 'sms');
    sms.href = `sms:?&body=${text}`;
    box.append(wa, sms);
  }
  const step = (label, className, change) => {
    const b = el('button', label, className);
    b.type = 'button';
    b.addEventListener('click', () => { Object.assign(v, change); if (!persist()) showSaveWarning(); renderLedger(); renderSide(); });
    return b;
  };
  if (!v.referred) box.append(step(T('रेफ़र कर दिया', 'Mark referred', 'ರೆಫರ್ ಮಾಡಿದೆ'), 'refer', { referred: true }));
  else if (!v.seen) box.append(el('span', T('रेफ़र किया', 'Referred', 'ರೆಫರ್ ಆಗಿದೆ'), 'state'), step(T('ANM ने देख लिया', 'ANM saw her', 'ANM ನೋಡಿದರು'), 'seen', { seen: true }));
  else box.append(el('span', T('ANM ने देख लिया ✓', 'ANM saw her ✓', 'ANM ನೋಡಿದರು ✓'), 'state'));
  return box;
}

const visitsThisMonth = () => state.visits.filter(v => v.date.slice(0, 7) === localToday().slice(0, 7));

const followUps = () => dueVisits(state, localToday());
const whenText = d => (d.daysLate > 0 ? T(`${d.daysLate} दिन देर`, `${d.daysLate} ${d.daysLate === 1 ? 'day' : 'days'} late`, `${d.daysLate} ದಿನ ತಡ`)
  : d.daysLate === 0 ? T('आज', 'today', 'ಇಂದು') : T('कल', 'tomorrow', 'ನಾಳೆ'));

function renderSide() {
  const month = visitsThisMonth();
  $('count').textContent = month.length;
  const counts = {};
  month.forEach(v => { const t = words().visits[v.visit_type] ?? T('अन्य', 'Other', 'ಇತರ'); counts[t] = (counts[t] ?? 0) + 1; });
  $('breakdown').textContent = Object.entries(counts).map(([t, n]) => `${t}: ${n}`).join(' · ');
  const items = followUps().map(d => {
    const li = el('li', `${patientLine(d.patient)} · `, d.daysLate > 0 ? 'late' : '');
    li.append(el('b', whenText(d)));
    return li;
  });
  $('followups').replaceChildren(...(items.length ? items : [el('li', T('कोई विज़िट बाकी नहीं', 'No visits due', 'ಯಾವುದೇ ಭೇಟಿ ಬಾಕಿ ಇಲ್ಲ'))]));
  const risky = highRisk(state).map(h => {
    const v = h.visit;
    const bp = `${T('बीपी', 'BP', 'ಬಿಪಿ')} ${v.bp_systolic}/${v.bp_diastolic}`;
    const reading = v.flags.map(f => (SYMPTOMS[f] ? symptomWords([f], lang) : { bp_pregnancy: bp, bp_postnatal: bp, severe_anaemia: `${T('एच बी', 'Hb', 'ಎಚ್‌ಬಿ')} ${v.hb}`, low_birth_weight: `${T('वज़न', 'Weight', 'ತೂಕ')} ${v.weight_kg}` }[f])).join(' + ');
    const li = el('li', `${patientLine(h.patient)} · ${reading} · `, h.status === 'seen' ? '' : 'waiting');
    li.append(el('b', { refer: T('रेफ़र करें', 'refer today', 'ಇಂದೇ ರೆಫರ್ ಮಾಡಿ'), anm: T('ANM का देखना बाकी', 'waiting for the ANM', 'ANM ನೋಡುವುದು ಬಾಕಿ'), seen: T('ANM ने देखा', 'ANM saw her', 'ANM ನೋಡಿದರು') }[h.status]));
    // Send to the ANM from here too, so nobody has to look for it under past visits.
    if (h.status !== 'seen') li.append(referralSteps(v, h.patient));
    return li;
  });
  $('highrisk-box').hidden = !risky.length;
  $('highrisk').replaceChildren(...risky);
  renderClaim();
}

// The month's counts for her incentive claim. Payment amounts differ by state, so none are shown.
const CLAIM_LABELS = {
  ANC: ['गर्भ जाँच (ANC)', 'Pregnancy check-ups (ANC)', 'ಗರ್ಭಿಣಿ ತಪಾಸಣೆ (ANC)'], PNC: ['प्रसव के बाद (PNC)', 'After delivery (PNC)', 'ಹೆರಿಗೆಯ ನಂತರ (PNC)'],
  newborn: ['नवजात विज़िट', 'Newborn visits', 'ನವಜಾತ ಶಿಶು ಭೇಟಿ'], immunisation: ['टीकाकरण', 'Immunisation', 'ಲಸಿಕೆ'],
  TB: ['टीबी फ़ॉलोअप', 'TB follow-up', 'ಟಿಬಿ ಭೇಟಿ'], other: ['अन्य', 'Other', 'ಇತರ'],
  total: ['कुल विज़िट', 'Total visits', 'ಒಟ್ಟು ಭೇಟಿ'], danger: ['खतरे के लक्षण मिले', 'Danger signs found', 'ಅಪಾಯದ ಲಕ್ಷಣಗಳು'],
  referred: ['ANM को रेफ़र किया', 'Referred to the ANM', 'ANM ಗೆ ರೆಫರ್'], seen: ['ANM ने देख लिया', 'ANM saw them', 'ANM ನೋಡಿದರು'],
};
function renderClaim() {
  const sheet = claimSummary(state, localToday().slice(0, 7));
  const label = key => T(...CLAIM_LABELS[key]);
  const month = new Date(`${sheet.month}-01T00:00:00Z`).toLocaleDateString(T('hi-IN', 'en-IN', 'kn-IN'), { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const rows = [...sheet.rows.map(r => [label(r.key), r.count]), ['', ''], ...['total', 'danger', 'referred', 'seen'].map(k => [label(k), sheet[k]])];
  const table = el('table');
  for (const [name, count] of rows) {
    const tr = el('tr', null, name ? '' : 'gap');
    tr.append(el('th', name), el('td', String(count)));
    table.append(tr);
  }
  $('claim-month').textContent = month;
  $('claim-table').replaceChildren(table);
}

// Tap answers for whatever the app is waiting on. They go through the same engine as speech.
function quickReplies() {
  const yesNo = [{ label: T('हाँ', 'Yes', 'ಹೌದು'), say: T('haan', 'yes', 'yes'), kind: 'yes' }, { label: T('नहीं', 'No', 'ಇಲ್ಲ'), say: T('nahi', 'no', 'no') }];
  const patient = state.patients.find(p => p.id === state.draft?.patient_id);
  const options = {
    readback: yesNo, confirm_name: yesNo, new_patient: yesNo, new_baby: yesNo, new_mother: yesNo, new_kind: yesNo,
    ask_missing: [{ label: T('नहीं लिया', 'Not taken', 'ತೆಗೆದುಕೊಂಡಿಲ್ಲ'), say: T('nahi liya', 'not taken', 'not taken') }],
    pick: state.candidates.map(p => ({ label: T(`वार्ड ${p.ward}`, `Ward ${p.ward}`, `ವಾರ್ಡ್ ${p.ward}`), sub: T(hi(p.name), p.name), say: `ward ${p.ward}` })),
    // Not offered when the engine would refuse it.
    fix: mustHaveFullBp(state, patient) ? [] : [{ label: T('पता नहीं', 'Not known', 'ಗೊತ್ತಿಲ್ಲ'), say: T('pata nahi', 'not known', 'not known') }],
    idle: state.suggest ? yesNo : [],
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
  $('banner-text').textContent = flags.length ? `${flags.map(f => words().flags[f]).join(' + ')}: ${flags.some(isUrgent) ? T('अभी ANM को रेफ़र करें', 'refer to the ANM now', 'ಈಗಲೇ ANM ಬಳಿ ಕಳುಹಿಸಿ') : T('आज ही ANM को रेफ़र करें', 'refer to the ANM today', 'ಇಂದೇ ANM ಬಳಿ ಕಳುಹಿಸಿ')}` : '';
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
const cancelLabel = () => T('यह विज़िट रद्द करें', 'Cancel this visit', 'ಈ ಭೇಟಿಯನ್ನು ರದ್ದು ಮಾಡಿ');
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
    $('cancel-visit').textContent = T('पक्का रद्द करें? फिर से दबाइए', 'Really cancel? Press again', 'ಖಚಿತವಾಗಿ ರದ್ದು ಮಾಡಬೇಕೇ? ಮತ್ತೆ ಒತ್ತಿ');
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
  const stored = persist();
  trackCorrections(before, state.draft);
  const opts = { patient: result.show.patient, saved: result.show.saved, monthCount: visitsThisMonth().length, lang, show: result.show,
    names: followUps().filter(d => d.daysLate === -1).map(d => `${d.patient.name}, ward ${d.patient.ward}`) };
  const voice = text => (lang === 'en' ? spokenEnglish(text, state, opts) : lang === 'kn' ? spokenKannada(text, state, opts) : text);
  // A question asked mid-visit: the answer, then the visit's open question again.
  const resume = result.show.resume;
  const spokenText = [voice(result.say.text), resume ? voice(resume) : ''].filter(Boolean).join(' ');
  lastReply = { text: result.say.text, opts, show: result.show };
  addBubble('app', T(hi(spokenText), spokenText));
  $('ask').textContent = [screenText(result.say.text, state, opts), resume ? screenText(resume, state, opts) : ''].filter(Boolean).join('\n');
  document.body.classList.toggle('asked-followups', /^(Kal aapko|Kal koi|Baaki visit|Is mahine ki report)/.test(result.say.text));
  render(result.show);
  if (!stored) showSaveWarning(result.show.saved);
  if (result.show.report) {
    $('claim').open = true;
    $('claim').scrollIntoView({ block: 'center' });
  }
  // Hands-free: while a visit is open, listen again once the reply has been spoken.
  // Only the phone's own recogniser knows when she stops talking; Sarvam waits for a tap.
  const keepListening = spoken && engineNow().engine === 'browser' && (state.mode !== 'idle' || state.suggest) && state.noise < 2;
  speak(spokenText, () => { if (keepListening) startListening(); }, lang);
}

// Every reply is spoken through here. When neither the phone nor Sarvam can speak this language, say so on screen
// instead of going quiet: the reply is still written above.
function speak(text, done, language = lang) {
  const how = speakAloud(text, done, language);
  const note = $('voice-note');
  note.hidden = how !== 'none';
  if (how === 'none') {
    note.textContent = {
      hi: 'इस फ़ोन पर हिंदी आवाज़ नहीं है, इसलिए जवाब सिर्फ़ स्क्रीन पर लिखा है।',
      en: 'This phone has no English voice, so replies are only written on screen.',
      kn: 'ಈ ಫೋನ್‌ನಲ್ಲಿ ಕನ್ನಡ ಧ್ವನಿ ಇಲ್ಲ, ಆದ್ದರಿಂದ ಉತ್ತರ ಪರದೆಯ ಮೇಲೆ ಮಾತ್ರ ಇದೆ.',
    }[language];
    note.lang = language;
  }
  return how;
}

// The browser refused to store (private mode, full or blocked storage): never let "Saved" stand unchallenged.
function showSaveWarning(justSaved = false) {
  $('save-warning').hidden = false;
  $('save-warning').textContent = T('यह इस फ़ोन पर सेव नहीं हुआ: ब्राउज़र स्टोरेज भरा या बंद है। पेज बंद करने पर यह मिट जाएगा।',
    'Not saved on this device: the browser storage is full or blocked. It will be lost when this page closes.',
    'ಈ ಸಾಧನದಲ್ಲಿ ಉಳಿಸಲಾಗಿಲ್ಲ: ಬ್ರೌಸರ್ ಸಂಗ್ರಹ ತುಂಬಿದೆ ಅಥವಾ ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ. ಪುಟ ಮುಚ್ಚಿದರೆ ಇದು ಹೋಗುತ್ತದೆ.');
  if (justSaved) $('saved-note').hidden = true;
}

function setListening(on) {
  $('mic').classList.toggle('on', on);
  $('mic').setAttribute('aria-pressed', String(on));
  $('mic-label').textContent = on ? T('सुन रही हूँ… (पूरा हुआ? दबाइए)', 'Listening… (done? press)', 'ಕೇಳುತ್ತಿದೆ… (ಮುಗಿಯಿತೇ? ಒತ್ತಿ)') : T('बोलिए', 'Speak', 'ಹೇಳಿ');
}

const engineNow = () => chooseEngine({ choice: sttChoice, ready: sttReady, online: navigator.onLine, browserVoice: voice, failedAt: sttFailedAt, now: Date.now() });

// The switch shows her choice; the line beside it always names the engine that will actually listen, and why.
function renderStt() {
  $('stt-sarvam').setAttribute('aria-pressed', String(sttChoice === 'sarvam'));
  $('stt-browser').setAttribute('aria-pressed', String(sttChoice === 'browser'));
  $('stt-sarvam').disabled = sttLoaded && !sttReady.ok;
  $('stt-browser').disabled = !voice;
  if (!sttLoaded) { $('stt-status').textContent = T('आवाज़ पहचान जाँच रहे हैं…', 'Checking speech…', 'ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ…'); return; }
  const now = engineNow();
  $('stt-status').textContent = engineLabel(lang, now);
  $('stt-sarvam').title = sttReady.ok ? '' : engineLabel(lang, { engine: 'browser', reason: sttReady.reason });
  $('mic').disabled = now.engine === 'typing';
  $('browser-note').hidden = now.engine === 'sarvam' || !note;
  // After a failure, show Sarvam back on the switch's line once the cooling-off time is over.
  clearTimeout(sttTimer);
  if (now.reason === 'after-failure') sttTimer = setTimeout(renderStt, sttFailedAt + COOL_OFF_MS - Date.now() + 50);
}

function chooseStt(choice) {
  listener?.abort();
  sttChoice = choice;
  sttFailedAt = 0; // pressing the switch tries Sarvam again at once
  try { localStorage.setItem(STT_STORE, choice); } catch { /* not remembered next time */ }
  renderStt();
}
$('stt-sarvam').addEventListener('click', () => chooseStt('sarvam'));
$('stt-browser').addEventListener('click', () => chooseStt('browser'));
addEventListener('online', renderStt);
addEventListener('offline', renderStt);

function startListening() {
  if (listener) return;
  const { engine } = engineNow();
  if (engine === 'typing') return showTyping();
  let retry = false;
  setListening(true);
  listener = listen({
    onPartial: text => { $('partial').textContent = text; },
    onResult: (text, confidence) => { $('partial').textContent = ''; process(text, { confidence, spoken: true }); },
    onError: (code, reason) => {
      if (code === 'aborted') return;
      if (code === 'sarvam-failed') {
        // Nothing she said is lost from the visit: she says it again, and the phone listens this time.
        sttFailedAt = Date.now();
        const next = engineNow().engine;
        const message = fallbackMessage(lang, reason, next);
        addBubble('app', message);
        $('ask').textContent = message;
        renderStt();
        if (next === 'browser') retry = message; else showTyping();
        return;
      }
      const message = T(ERRORS_HI, ERRORS_EN, ERRORS_KN)[code] ?? T('माइक में दिक्कत आई। दोबारा कोशिश करें।', 'Mic problem. Please try again.', 'ಮೈಕ್‌ನಲ್ಲಿ ತೊಂದರೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.');
      addBubble('app', message);
      $('ask').textContent = message;
      if (code !== 'no-speech') showTyping();
    },
    onEnd: () => {
      listener = null; $('partial').textContent = ''; setListening(false);
      if (retry) speak(retry, () => startListening(), lang);
    },
  }, { engine, lang });
}

$('mic').addEventListener('click', () => {
  stopSpeaking();
  if (listener) return listener.stop();
  if (state.mode !== 'idle') return startListening();
  $('example').hidden = true;
  const english = 'Whose visit was it?', kannada = 'ಯಾರ ಭೇಟಿ? ಹೇಳಿ.';
  addBubble('app', T(hi(START_PROMPT), english, kannada));
  $('ask').textContent = T('बोलिए, किसकी विज़िट थी?', english, kannada);
  speak(T(START_PROMPT, english, kannada), startListening, lang);
});

// Typed and sample sentences: the answer appears at the top, so bring it into view.
function submitText(text) {
  listener?.abort();
  process(text, { typed: true });
  if (!lastReply?.show.report) window.scrollTo(0, 0);
}

$('type-form').addEventListener('submit', e => {
  e.preventDefault();
  const text = $('typed').value.trim();
  if (!text) return;
  $('typed').value = '';
  submitText(text);
});

document.querySelectorAll('[data-say]').forEach(button => button.addEventListener('click', () => submitText(T(button.dataset.say, button.dataset.sayEn ?? button.dataset.say, button.dataset.sayKn ?? button.dataset.sayEn ?? button.dataset.say))));

$('reset').addEventListener('click', () => {
  listener?.abort();
  stopSpeaking();
  state = demoState();
  $('save-warning').hidden = persist();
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

// Print only the claim sheet.
document.querySelector('#claim .print').addEventListener('click', () => {
  $('claim').open = true;
  document.body.classList.add('printing-claim');
  print();
});
// The same visits as a FHIR file, so another health system can read them. It is saved on this device and sent nowhere.
document.querySelector('#claim .export').addEventListener('click', () => {
  const link = el('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(toFhir(state, localToday()), null, 2)], { type: 'application/fhir+json' }));
  link.download = `asha-vaani-${localToday()}.fhir.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});
addEventListener('afterprint', () => document.body.classList.remove('printing-claim'));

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
    node.textContent = T(node.dataset.hi, node.dataset.en, node.dataset.kn ?? node.dataset.en);
  });
  document.querySelectorAll('[data-en-label]').forEach(node => {
    node.dataset.hiLabel ??= node.getAttribute('aria-label');
    node.setAttribute('aria-label', T(node.dataset.hiLabel, node.dataset.enLabel, node.dataset.knLabel ?? node.dataset.enLabel));
  });
  document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  account.render();
  setListening(false);
  renderStt();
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
  $('ask').textContent = state.mode === 'idle' ? idleHint() : T('एक विज़िट अधूरी है। “हाँ” से पूरा करें या रद्द करें।', 'A visit is unfinished. Say yes to finish it, or cancel.', 'ಒಂದು ಭೇಟಿ ಅಪೂರ್ಣವಾಗಿದೆ. “ಹೌದು” ಎಂದು ಮುಗಿಸಿ, ಅಥವಾ ರದ್ದು ಮಾಡಿ.');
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

fetch('/api/config').then(r => (r.ok ? r.json() : null)).catch(() => null).then(config => {
  account.start(config ?? {}); // no server (the static demo) or no accounts: stays local-only
  setCloudVoice(config?.sarvam); // Sarvam's voice reads replies in languages the phone cannot speak
  sttReady = sarvamReady({ config, secure: globalThis.isSecureContext,
    mic: Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder === 'function' });
  let stored = null;
  try { stored = localStorage.getItem(STT_STORE); } catch { /* first choice again */ }
  sttChoice = initialChoice(stored, sttReady);
  sttLoaded = true;
  renderStt();
});
