// Screen and mic wiring. All decisions live in core.js; this file only shows them, one step at a time, in Hindi, English or Kannada.
import { handle, initialState, restore, dueVisits, sampleVisits, syncFromOtherTab, claimSummary, highRisk, finishedAnswer } from './core.js';
import { toFhir } from './fhir.js';
import { SYMPTOMS, symptomWords, isUrgent } from './symptoms.js';
import { support, listen, speak, stopSpeaking, startPhrase } from './speech.js';
import { toSpeech as hi, inScript } from './script.js';
import { screenText, spokenEnglish, spokenKannada, referralMessage, mustHaveFullBp, EN, KN } from './messages.js';

const STORE = 'asha-vaani-v2'; // bump when the saved state's shape changes
const LANG_STORE = 'asha-vaani-lang';
let lang = 'hi';
try { const saved = localStorage.getItem(LANG_STORE); if (saved === 'en' || saved === 'kn') lang = saved; } catch { /* Hindi by default */ }
// Kannada falls back to English wherever a Kannada line has not been written yet.
const T = (hindi, english, kannada = english) => (lang === 'en' ? english : lang === 'kn' ? kannada : hindi);
const idleHint = () => T('माइक दबाइए और विज़िट बोलिए', 'Press the mic and say the visit', 'ಮೈಕ್ ಒತ್ತಿ ಭೇಟಿಯನ್ನು ಹೇಳಿ');

const ERRORS_HI = {
  'no-speech': 'जब तैयार हों, माइक दबाइए या “शुरू” बोलिए।',
  'not-allowed': 'माइक की अनुमति नहीं मिली। नीचे लिखकर भेजिए।',
  'service-not-allowed': 'माइक की अनुमति नहीं मिली। नीचे लिखकर भेजिए।',
  'audio-capture': 'माइक नहीं मिला। नीचे लिखकर भेजिए।',
  network: 'आवाज़ पहचानने के लिए इंटरनेट चाहिए। नीचे लिखकर भेजिए।',
  'wispr-failed': 'आवाज़ सेवा से जवाब नहीं मिला। नीचे लिखकर भेजिए।',
  'language-not-supported': 'यह ब्राउज़र इस भाषा को नहीं पहचानता। नीचे लिखकर भेजिए।',
};
const ERRORS_EN = {
  'no-speech': 'When you are ready, press the mic or say “start”.',
  'not-allowed': 'Mic permission was not given. Type below instead.',
  'service-not-allowed': 'Mic permission was not given. Type below instead.',
  'audio-capture': 'No mic found. Type below instead.',
  network: 'Speech recognition needs internet. Type below instead.',
  'wispr-failed': 'Wispr Flow did not answer. Type below instead.',
  'language-not-supported': 'This browser cannot recognise this language. Type below instead.',
};
// First draft: checked by a native speaker (docs/finale-goal.md, gate G9).
const ERRORS_KN = {
  'no-speech': 'ಸಿದ್ಧವಾದಾಗ ಮೈಕ್ ಒತ್ತಿ, ಅಥವಾ “ಶುರು” ಎನ್ನಿ.',
  'not-allowed': 'ಮೈಕ್‌ಗೆ ಅನುಮತಿ ಸಿಗಲಿಲ್ಲ. ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.',
  'service-not-allowed': 'ಮೈಕ್‌ಗೆ ಅನುಮತಿ ಸಿಗಲಿಲ್ಲ. ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.',
  'audio-capture': 'ಮೈಕ್ ಸಿಗಲಿಲ್ಲ. ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.',
  network: 'ಧ್ವನಿ ಗುರುತಿಸಲು ಇಂಟರ್ನೆಟ್ ಬೇಕು. ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.',
  'wispr-failed': 'ಧ್ವನಿ ಸೇವೆ ಉತ್ತರಿಸಲಿಲ್ಲ. ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.',
  'language-not-supported': 'ಈ ಬ್ರೌಸರ್ ಈ ಭಾಷೆಯನ್ನು ಗುರುತಿಸುವುದಿಲ್ಲ. ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.',
};
const WORDS_HI = { labels: { visit_type: 'विज़िट', months_pregnant: 'महीने', bp: 'बीपी', hb: 'एच बी', weight_kg: 'वज़न (किलो)', medicines: 'दवाई / टीका', follow_up_date: 'अगला चेकअप' },
  visits: { ANC: 'गर्भ जाँच (एएनसी)', PNC: 'प्रसव के बाद (पीएनसी)', newborn: 'नवजात', immunisation: 'टीकाकरण', TB: 'टीबी' },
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
const patientLine = p => { const baby = p.kind === 'newborn'; return T(`${hi(p.name)}${baby ? ' का बच्चा' : ''} · वार्ड ${p.ward}`, `${p.name}${baby ? "'s baby" : ''} · Ward ${p.ward}`, `${heard(p.name)}${baby ? ' ಅವರ ಮಗು' : ''} · ವಾರ್ಡ್ ${p.ward}`); };
// What she said or typed, in the letters of the screen's language.
const heard = text => inScript(text, lang);
const medicineList = d => d.medicines.map(m => words().medicines[m] ?? m).join(', ');

function load() {
  try {
    const stored = localStorage.getItem(STORE);
    if (stored) return restore(JSON.parse(stored));
  } catch { /* private window or blocked storage: start fresh */ }
  return demoState();
}
// Sample patients plus made-up past visits, so the lists and the claim sheet have something to show.
const demoState = () => ({ ...initialState(), visits: sampleVisits(localToday()) });
// Returns false when the browser would not store it, so the screen can say so instead of claiming it was saved.
function persist() {
  try { localStorage.setItem(STORE, JSON.stringify(state)); return true; } catch { return false; }
}
// Another tab saved: take its visits, keep whatever is open here.
addEventListener('storage', e => {
  if (e.key !== STORE || !e.newValue) return;
  try { state = syncFromOtherTab(state, JSON.parse(e.newValue)); } catch { return; }
  renderSide();
  renderLedger();
});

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

// `text` is a function, so switching language writes the whole conversation again in the new one.
let bubbles = [];
function addBubble(who, text) {
  const node = el('li', text(), who);
  bubbles.push([node, text]);
  $('log').append(node);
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
  const several = field === 'all' ? state.group : [];
  const visible = Boolean(d) && !show.saved && ['all', ...NUMBER_ROWS].includes(field) && ['readback', 'fix'].includes(state.mode);
  $('focus').hidden = !visible;
  if (!visible) return;
  $('focus').classList.toggle('danger', rowFlagged(field, show.flags));
  $('focus').classList.toggle('several', several.length > 0);
  $('focus-label').textContent = several.length ? '' : words().labels[field];
  const parts = f => (f === 'bp' ? [valueNode(d, 'bp_systolic'), el('span', '/'), valueNode(d, 'bp_diastolic')] : [valueNode(d, f)]);
  $('focus-value').replaceChildren(...(several.length ? several.map(f => {
    const line = el('span', null, 'one');
    line.append(el('small', words().labels[f]), ...parts(f));
    return line;
  }) : parts(field)));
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

// Every saved visit with all that was recorded, newest first, under the day it was made.
function renderLedger() {
  const L = words().labels;
  const rows = [];
  let day = null;
  for (const v of [...state.visits].reverse().sort((a, b) => b.date.localeCompare(a.date))) {
    if (v.date !== day) {
      day = v.date;
      const name = day === localToday() ? T('आज', 'Today', 'ಇಂದು') : day ? showDate(day) : T('तारीख नहीं', 'No date', 'ದಿನಾಂಕ ಇಲ್ಲ');
      rows.push(el('li', `${name} (${state.visits.filter(x => x.date === day).length})`, 'day'));
    }
    const p = state.patients.find(x => x.id === v.patient_id);
    const readings = [
      v.bp_systolic != null ? `${L.bp} ${v.bp_systolic}/${v.bp_diastolic}` : '',
      v.hb != null ? `${L.hb} ${v.hb}` : '',
      v.weight_kg != null ? `${L.weight_kg} ${v.weight_kg}` : '',
      symptomWords(v.symptoms ?? [], lang),
    ];
    const rest = [
      words().visits[v.visit_type] ?? '',
      v.months_pregnant != null ? T(`${v.months_pregnant} महीने`, `${v.months_pregnant} months`, `${v.months_pregnant} ತಿಂಗಳು`) : '',
      medicineList(v),
      v.follow_up_date ? `${L.follow_up_date}: ${showDate(v.follow_up_date)}` : '',
    ];
    const row = el('li', null, v.flags.length ? 'danger' : '');
    row.append(el('span', p ? patientLine(p) : ''), el('span', readings.filter(Boolean).join(' · '), 'readings'), el('span', rest.filter(Boolean).join(' · '), 'rest'));
    if ((v.flags.length || v.symptoms?.length || v.referred) && p) row.append(referralSteps(v, p));
    rows.push(row);
  }
  $('done-count').textContent = state.visits.length;
  $('ledger').replaceChildren(...(rows.length ? rows : [el('li', T('अभी कोई विज़िट सेव नहीं हुई', 'No visits saved yet', 'ಇನ್ನೂ ಯಾವುದೇ ಭೇಟಿ ಉಳಿಸಿಲ್ಲ'), 'muted')]));
}
$('show-done').addEventListener('click', () => {
  $('record').open = true;
  $('done').focus({ preventScroll: true });
  $('done').scrollIntoView({ block: 'start' });
});

// Refer -> referred -> ANM saw her. The message goes from her own phone; nothing is sent by the app.
function referralSteps(v, p) {
  const box = el('span', null, 'refer-steps');
  if (!v.seen) {
    const text = encodeURIComponent(referralMessage(v, p, lang));
    const wa = el('a', T('व्हाट्सऐप', 'WhatsApp', 'ವಾಟ್ಸಾಪ್'), 'wa');
    wa.href = `https://wa.me/?text=${text}`;
    wa.target = '_blank';
    wa.rel = 'noopener';
    const sms = el('a', T('एसएमएस', 'SMS', 'ಎಸ್‌ಎಂಎಸ್'), 'sms');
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
  else if (!v.seen) box.append(el('span', T('रेफ़र किया', 'Referred', 'ರೆಫರ್ ಆಗಿದೆ'), 'state'), step(T('एएनएम ने देख लिया', 'ANM saw her', 'ಎಎನ್‌ಎಂ ನೋಡಿದರು'), 'seen', { seen: true }));
  else box.append(el('span', T('एएनएम ने देख लिया ✓', 'ANM saw her ✓', 'ಎಎನ್‌ಎಂ ನೋಡಿದರು ✓'), 'state'));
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
    const reading = (v.flags.length ? v.flags : v.symptoms ?? []).map(f => (SYMPTOMS[f] || !v.flags.length ? symptomWords([f], lang) : { bp_pregnancy: bp, bp_postnatal: bp, severe_anaemia: `${T('एच बी', 'Hb', 'ಎಚ್‌ಬಿ')} ${v.hb}`, low_birth_weight: `${T('वज़न', 'Weight', 'ತೂಕ')} ${v.weight_kg}` }[f])).join(' + ');
    const li = el('li', `${patientLine(h.patient)} · ${reading} · `, h.status === 'seen' ? '' : 'waiting');
    li.append(el('b', { refer: T('रेफ़र करें', 'refer today', 'ಇಂದೇ ರೆಫರ್ ಮಾಡಿ'), anm: T('एएनएम का देखना बाकी', 'waiting for the ANM', 'ಎಎನ್‌ಎಂ ನೋಡುವುದು ಬಾಕಿ'), seen: T('एएनएम ने देखा', 'ANM saw her', 'ಎಎನ್‌ಎಂ ನೋಡಿದರು') }[h.status]));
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
  ANC: ['गर्भ जाँच (एएनसी)', 'Pregnancy check-ups (ANC)', 'ಗರ್ಭಿಣಿ ತಪಾಸಣೆ (ಎಎನ್‌ಸಿ)'], PNC: ['प्रसव के बाद (पीएनसी)', 'After delivery (PNC)', 'ಹೆರಿಗೆಯ ನಂತರ (ಪಿಎನ್‌ಸಿ)'],
  newborn: ['नवजात विज़िट', 'Newborn visits', 'ನವಜಾತ ಶಿಶು ಭೇಟಿ'], immunisation: ['टीकाकरण', 'Immunisation', 'ಲಸಿಕೆ'],
  TB: ['टीबी फ़ॉलोअप', 'TB follow-up', 'ಟಿಬಿ ಭೇಟಿ'], other: ['अन्य', 'Other', 'ಇತರ'],
  total: ['कुल विज़िट', 'Total visits', 'ಒಟ್ಟು ಭೇಟಿ'], danger: ['खतरे के लक्षण मिले', 'Danger signs found', 'ಅಪಾಯದ ಲಕ್ಷಣಗಳು'],
  referred: ['एएनएम को रेफ़र किया', 'Referred to the ANM', 'ಎಎನ್‌ಎಂ ಗೆ ರೆಫರ್'], seen: ['एएनएम ने देख लिया', 'ANM saw them', 'ಎಎನ್‌ಎಂ ನೋಡಿದರು'],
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
  const yesNo = [{ label: () => T('हाँ', 'Yes', 'ಹೌದು'), say: T('haan', 'yes', 'yes'), kind: 'yes' }, { label: () => T('नहीं', 'No', 'ಇಲ್ಲ'), say: T('nahi', 'no', 'no') }];
  const patient = state.patients.find(p => p.id === state.draft?.patient_id);
  const options = {
    readback: yesNo, confirm_name: yesNo, new_patient: yesNo, new_baby: yesNo, new_mother: yesNo, new_kind: yesNo,
    ask_missing: [{ label: () => T('नहीं लिया', 'Not taken', 'ತೆಗೆದುಕೊಂಡಿಲ್ಲ'), say: T('nahi liya', 'not taken', 'not taken') }],
    ask_symptoms: [{ label: () => T('कोई लक्षण नहीं', 'No symptoms', 'ಯಾವುದೇ ಲಕ್ಷಣ ಇಲ್ಲ'), say: T('nahi', 'no', 'no') }],
    pick: state.candidates.map(p => ({ label: () => T(`वार्ड ${p.ward}`, `Ward ${p.ward}`, `ವಾರ್ಡ್ ${p.ward}`), sub: heard(p.name), say: `ward ${p.ward}` })),
    // Not offered when the engine would refuse it.
    fix: mustHaveFullBp(state, patient) ? [] : [{ label: () => T('पता नहीं', 'Not known', 'ಗೊತ್ತಿಲ್ಲ'), say: T('pata nahi', 'not known', 'not known') }],
    idle: state.suggest ? yesNo : [],
  }[state.mode] ?? [];
  $('quick').replaceChildren(...options.map(({ label, sub, say, kind }) => {
    const button = el('button', label(), kind);
    button.type = 'button';
    if (sub) button.append(el('small', sub));
    button.addEventListener('click', () => { dropTurn(); stopSpeaking(); process(say, { typed: true, label }); });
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
  $('banner-text').textContent = flags.length ? `${flags.map(f => words().flags[f]).join(' + ')}: ${flags.some(isUrgent) ? T('अभी एएनएम को रेफ़र करें', 'refer to the ANM now', 'ಈಗಲೇ ಎಎನ್‌ಎಂ ಬಳಿ ಕಳುಹಿಸಿ') : T('आज ही एएनएम को रेफ़र करें', 'refer to the ANM today', 'ಇಂದೇ ಎಎನ್‌ಎಂ ಬಳಿ ಕಳುಹಿಸಿ')}` : '';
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

function process(text, { confidence, typed = false, label = () => heard(text) } = {}) {
  $('example').hidden = true;
  addBubble('you', label);
  const before = state.draft;
  const result = handle(state, text, { today: localToday(), confidence, typed, lang });
  state = result.state;
  const stored = persist();
  trackCorrections(before, state.draft);
  const then = state; // the reply is worded from the state it answered
  const opts = { patient: result.show.patient, saved: result.show.saved, monthCount: visitsThisMonth().length, show: result.show,
    names: followUps().filter(d => d.daysLate === -1).map(d => `${d.patient.name}, ward ${d.patient.ward}`) };
  const voice = text => (lang === 'en' ? spokenEnglish(text, then, opts) : lang === 'kn' ? spokenKannada(text, then, opts) : text);
  // A question asked mid-visit: the answer, then the visit's open question again.
  const resume = result.show.resume;
  const reply = () => [voice(result.say.text), resume ? voice(resume) : ''].filter(Boolean).join(' ');
  const spokenText = reply();
  addBubble('app', () => (lang === 'hi' ? hi(reply()) : reply()));
  const asked = () => [result.say.text, resume].filter(Boolean).map(text => screenText(text, then, { ...opts, lang })).join('\n');
  lastReply = { asked, show: result.show };
  $('ask').textContent = asked();
  document.body.classList.toggle('asked-followups', /^(Kal aapko|Kal koi|Baaki visit|Is mahine ki report)/.test(result.say.text));
  render(result.show);
  if (!stored) showSaveWarning(result.show.saved);
  if (result.show.done) $('record').open = true;
  if (result.show.report) {
    $('claim').open = true;
    $('claim').scrollIntoView({ block: 'center' });
  }
  // Hands-free: listen again once the reply has been spoken. After two unclear sentences in a noisy place it stays quiet and just listens.
  if (!state.noise) understoodAt = Date.now();
  // A finished visit or an answered question ends her turn: the mic then waits for a press or "start".
  if (handsFree && state.mode === 'idle' && !state.suggest && understood(result)) { rest(); setListening(false); }
  const mine = ++turn;
  if (handsFree && state.noise > 1) listenSoon();
  else speak(spokenText, () => { if (mine === turn) listenSoon(); }, lang);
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
  $('mic').classList.toggle('waiting', !on && waiting);
  $('mic').setAttribute('aria-pressed', String(on));
  $('mic-label').textContent = on ? T('सुन रही हूँ… (पूरा हुआ? दबाइए)', 'Listening… (done? press)', 'ಕೇಳುತ್ತಿದೆ… (ಮುಗಿಯಿತೇ? ಒತ್ತಿ)') : waiting ? T('दबाइए, या “शुरू” बोलिए', 'Press, or say “start”', 'ಒತ್ತಿ, ಅಥವಾ “ಶುರು” ಎನ್ನಿ') : T('बोलिए', 'Speak', 'ಹೇಳಿ');
}

// A press, or the word "start", turns the mic on (handsFree) until that visit or question is finished. Then it only waits for
// "start" (waiting): anything else said near the phone is dropped. Waiting also follows a press with nothing said and QUIET_MS with
// nothing understood. It goes fully off on a blocked mic, after WAIT_MS of waiting, and while the page is hidden.
const QUIET_MS = 120000, WAIT_MS = 600000, TRIES = 5;
let handsFree = false, waiting = false, understoodAt = 0, failures = 0, turn = 0, gap = null, awake = null;

// A phone that locks its screen also cuts the mic.
function keepAwake() {
  if (!handsFree || (awake && !awake.released)) return;
  navigator.wakeLock?.request('screen').then(lock => { if (handsFree) awake = lock; else lock.release(); }).catch(() => { /* the screen may sleep */ });
}
function dropTurn() {
  turn++;
  clearTimeout(gap); gap = null;
  const old = listener;
  listener = null; // its late events are ignored
  old?.abort();
  $('partial').textContent = '';
  setListening(false);
}
function rest() {
  handsFree = false; waiting = !wispr; understoodAt = Date.now(); failures = 0;
  awake?.release(); awake = null;
}
function micOff() {
  rest();
  waiting = false;
  dropTurn();
}
function standBy() {
  rest();
  dropTurn();
  listenSoon(300);
}
const understood = r => !state.noise && !/^(Visit ki jaankari nahi mili|Aise boliye)/.test(r.say.text);
// "Start the meeting" is not for the app; "start, Pooja BP 120 by 80" is.
const forTheApp = text => { const r = handle(state, text, { today: localToday(), lang }); return !r.state.noise && !/^(Visit ki jaankari nahi mili|Aise boliye|Awaaz saaf)/.test(r.say.text); };
// "Start" can work before the first press only where she has already allowed the mic: the page never asks by itself.
async function offerStart() {
  const allowed = await navigator.permissions?.query({ name: 'microphone' }).catch(() => null);
  if (allowed?.state === 'granted' && voice && !wispr && !handsFree && !waiting && !listener) standBy();
}
function listenSoon(ms = 0) {
  if (!(handsFree || waiting) || listener || document.hidden) return;
  if (waiting && Date.now() - understoodAt > WAIT_MS) return micOff();
  if (handsFree && Date.now() - understoodAt > QUIET_MS) { standBy(); return showMicMessage('no-speech'); }
  setListening(handsFree);
  clearTimeout(gap);
  gap = setTimeout(() => { gap = null; if ((handsFree || waiting) && !document.hidden) startListening(); }, ms);
}
document.addEventListener('visibilitychange', () => {
  if (!handsFree && !waiting) return;
  if (document.hidden) { dropTurn(); stopSpeaking(); }
  else { keepAwake(); listenSoon(300); }
});

function showMicMessage(code) {
  const message = () => T(ERRORS_HI, ERRORS_EN, ERRORS_KN)[code] ?? T('माइक में दिक्कत आई। दोबारा कोशिश करें।', 'Mic problem. Please try again.', 'ಮೈಕ್‌ನಲ್ಲಿ ತೊಂದರೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.');
  addBubble('app', message);
  $('ask').textContent = message();
  if (code !== 'no-speech') showTyping();
}

function startListening() {
  if (listener) return;
  setListening(!waiting);
  const mine = listener = listen({
    onPartial: text => { if (listener !== mine) return; failures = 0; $('partial').textContent = heard(text); },
    onResult: (text, confidence) => { failures = 0; $('partial').textContent = '';
      const after = startPhrase(text);
      if (!$('howto').hidden && (after === '' || (after !== null && forTheApp(after)))) showRegister();
      if (after === '') return turnOn();
      if (!waiting) return process(text, { confidence });
      if (!forTheApp(after)) return listenSoon(300);
      waiting = false; handsFree = true; keepAwake();
      process(after, { confidence });
    },
    onError: code => {
      if (waiting && code !== 'no-speech' && (!['network', 'aborted'].includes(code) || failures >= TRIES)) return micOff();
      if (waiting && code === 'no-speech') { failures = 0; return listenSoon(300); }
      if (waiting) return listenSoon(500 * ++failures);
      if (handsFree && code === 'no-speech') { failures = 0; return listenSoon(300); }
      // The phone or the network cut the turn short: try again a few times before giving up.
      if (handsFree && ['network', 'aborted'].includes(code) && ++failures <= TRIES) return listenSoon(500 * failures);
      const wasOn = handsFree;
      micOff();
      if (code !== 'aborted' || wasOn) showMicMessage(code);
    },
    onEnd: () => { if (listener !== mine) return; listener = null; $('partial').textContent = ''; setListening(false); },
  }, { wispr, names: state.patients.map(p => p.name), lang, startOnly: waiting,
    isAnswer: text => startPhrase(text) === '' || (!waiting && finishedAnswer(state, text, lang)) });
}

// After a press or "start". Mid-visit the open question is already on the screen, so it only listens.
function turnOn(atOnce = false) {
  const talking = atOnce || handsFree || state.mode !== 'idle';
  turn++;
  handsFree = !wispr; waiting = false; understoodAt = Date.now(); failures = 0;
  keepAwake();
  if (listener) dropTurn(); // the one that was waiting for "start"
  if (talking) return startListening();
  setListening(false);
  $('example').hidden = true;
  const prompt = () => T('बोलिए, किसकी विज़िट थी?', 'Whose visit was it?', 'ಯಾರ ಭೇಟಿ? ಹೇಳಿ.');
  addBubble('app', prompt);
  $('ask').textContent = prompt();
  const asked = turn;
  speak(prompt(), () => { if (asked === turn) startListening(); }, lang);
}

$('mic').addEventListener('click', () => {
  turn++;
  stopSpeaking();
  if (handsFree && gap) { standBy(); return showMicMessage('no-speech'); }
  if (listener && !waiting) { // words heard: they are sent now. Nothing heard: back to waiting.
    if (handsFree && !$('partial').textContent) { standBy(); return showMicMessage('no-speech'); }
    return listener.stop();
  }
  const cutIn = waiting && !listener && !gap; // pressed while the app was still speaking: she can talk at once
  clearTimeout(gap); gap = null;
  turnOn(cutIn);
});

// Typed and sample sentences: the answer appears at the top, so bring it into view.
function submitText(text) {
  dropTurn();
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
  if (handsFree || waiting) standBy(); else micOff();
  stopSpeaking();
  state = demoState();
  $('save-warning').hidden = persist();
  corrections = {};
  document.body.classList.remove('asked-followups');
  $('log').replaceChildren();
  bubbles = [];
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
$('browser-note').hidden = !note;
globalThis.speechSynthesis?.getVoices(); // voices load lazily in Chrome
const BROWSER_NOTES = {
  insecure: ['माइक के लिए सुरक्षित पता चाहिए। नीचे लिखकर भेजिए।', 'The mic needs http://localhost or https. Type in the box below instead.', 'ಮೈಕ್‌ಗೆ ಸುರಕ್ಷಿತ ವಿಳಾಸ ಬೇಕು. ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.'],
  unsupported: ['यह ब्राउज़र आवाज़ नहीं पहचानता। आवाज़ के लिए क्रोम खोलिए, या नीचे लिखिए।', 'This browser has no speech recognition. Use Chrome for voice, or type in the box below.', 'ಈ ಬ್ರೌಸರ್ ಧ್ವನಿಯನ್ನು ಗುರುತಿಸುವುದಿಲ್ಲ. ಧ್ವನಿಗೆ ಕ್ರೋಮ್ ಬಳಸಿ, ಅಥವಾ ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.'],
  other: ['आवाज़ क्रोम में सबसे अच्छी चलती है। माइक न चले तो नीचे लिखिए।', 'Voice works best in Chrome. If the mic does not respond, type in the box below.', 'ಧ್ವನಿ ಕ್ರೋಮ್‌ನಲ್ಲಿ ಚೆನ್ನಾಗಿ ಕೆಲಸ ಮಾಡುತ್ತದೆ. ಮೈಕ್ ಕೆಲಸ ಮಾಡದಿದ್ದರೆ ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.'],
};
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
  $('typed').dataset.hiPlaceholder ??= $('typed').placeholder;
  $('typed').placeholder = T($('typed').dataset.hiPlaceholder, $('typed').dataset.enPlaceholder, $('typed').dataset.knPlaceholder);
  $('browser-note').textContent = note ? T(...BROWSER_NOTES[note]) : '';
  $('provider').textContent = wispr ? T('आवाज़: विस्पर फ़्लो', 'Speech: Wispr Flow', 'ಧ್ವನಿ: ವಿಸ್ಪರ್ ಫ್ಲೋ') : T('आवाज़: ब्राउज़र', 'Speech: this browser', 'ಧ್ವನಿ: ಬ್ರೌಸರ್');
  bubbles.forEach(([node, text]) => { node.textContent = text(); });
  document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  setListening(false);
}

// Two tabs. The page opens on "How to use"; only a visit left half done opens the register straight away.
function showTab(name) {
  const howto = name === 'howto';
  if (howto) { micOff(); stopSpeaking(); } // then it only waits for "start", as everywhere
  $('howto').hidden = !howto;
  document.querySelector('.book').hidden = $('demo').hidden = howto;
  document.querySelectorAll('[data-tab]').forEach(b => (b.dataset.tab === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  window.scrollTo(0, 0);
  offerStart();
}
const showRegister = () => showTab('register');
document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
$('start').addEventListener('click', () => { showTab('register'); $('mic').focus(); });

// Draw whatever is open, in the current language, without changing it.
function redraw() {
  applyLanguage();
  if (lastReply) {
    $('ask').textContent = lastReply.asked();
    return render(lastReply.show);
  }
  $('ask').textContent = state.mode === 'idle' ? idleHint() : T('एक विज़िट अधूरी है। “हाँ” से पूरा करें या रद्द करें।', 'A visit is unfinished. Say yes to finish it, or cancel.', 'ಒಂದು ಭೇಟಿ ಅಪೂರ್ಣವಾಗಿದೆ. “ಹೌದು” ಎಂದು ಮುಗಿಸಿ, ಅಥವಾ ರದ್ದು ಮಾಡಿ.');
  // An empty sentence makes the engine report the open visit's danger flags; the result is not kept.
  const flags = state.draft ? handle(state, '', { today: localToday() }).show.flags : [];
  render({ draft: state.draft, patient: state.patients.find(p => p.id === state.draft?.patient_id), confirmed: state.confirmed, pending: state.pending, flags });
}

document.querySelectorAll('[data-lang]').forEach(button => button.addEventListener('click', () => {
  if (button.dataset.lang === lang) return;
  dropTurn();
  stopSpeaking();
  lang = button.dataset.lang;
  try { localStorage.setItem(LANG_STORE, lang); } catch { /* not remembered next time */ }
  redraw();
  listenSoon(300); // if the mic was on, it goes on in the new language
}));

$('example').hidden = state.mode !== 'idle';
redraw();
// Inside the Android app (it adds native.js) there is nothing to download.
if (document.querySelector('script[src="native.js"]')) $('get-app').remove();
showTab(state.mode === 'idle' ? 'howto' : 'register');

fetch('/api/config').then(r => (r.ok ? r.json() : { wispr: false })).catch(() => ({ wispr: false })).then(config => {
  wispr = Boolean(config.wispr) && Boolean(navigator.mediaDevices?.getUserMedia) && globalThis.isSecureContext;
  applyLanguage();
  if (wispr) { micOff(); $('mic').disabled = false; $('browser-note').hidden = true; }
});
