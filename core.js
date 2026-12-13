// The conversation engine. handle(state, utterance, ctx) -> { state, say, show }. No DOM, no network.
import { normalise, toHindiWords } from './language.js';
import { extract, hasHealthInfo, hasCareData, isYes, isNo, isCancel, isSkip, questionType, addDays, declined } from './extract.js';
import { plausible } from './rules.js';
import { dangerFlags, WARNINGS, MOTHERS_OWN, symptomWords } from './symptoms.js';
import { SEED_PATIENTS } from './seed.js';

const MIN_CONFIDENCE = 0.6;
const NUMERIC = ['bp_systolic', 'bp_diastolic', 'hb', 'weight_kg', 'months_pregnant'];
const VISIT_BY_KIND = { pregnant: 'ANC', newborn: 'newborn', tb: 'TB', child: 'immunisation', mother: 'PNC' };
const DAY_NAMES = ['ravivaar', 'somvaar', 'mangalvaar', 'budhvaar', 'guruvaar', 'shukravaar', 'shanivaar'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MEDICINE_WORDS = { iron: 'Iron', calcium: 'Calcium', ORS: 'ORS', paracetamol: 'Paracetamol', vaccine: 'Teeka', tablet: 'Goli' };
const NOT_NAMES = new Set(('bp hb ward pregnant baby weight vajan iron goli tablet teeka vaccine aaj kal is chai uska unka mera ' +
  'nahi haan agla checkup follow patient by ka ki ke ko aur tha hai').split(' '));

export const initialState = () => ({
  mode: 'idle', draft: null, patients: structuredClone(SEED_PATIENTS), visits: [],
  candidates: [], pending: null, confirmed: [], newName: null, newWard: null, heard: null, asked: [], forBaby: false, mother: null, noise: 0, rejected: false,
});

const emptyDraft = () => ({
  patient_id: null, visit_type: null, months_pregnant: null, bp_systolic: null, bp_diastolic: null,
  hb: null, weight_kg: null, baby_age_days: null, medicines: [], symptoms: [], follow_up_date: null, date_unclear: false, bp_mentioned: false, unclear: [],
});

function mergeFields(draft, f) {
  for (const k of [...NUMERIC, 'visit_type', 'follow_up_date', 'baby_age_days']) if (f[k] != null) draft[k] = f[k];
  if (f.medicines) draft.medicines = [...new Set([...draft.medicines, ...f.medicines])];
  if (f.notGiven) draft.medicines = draft.medicines.filter(m => !f.notGiven.includes(m));
  if (f.symptoms || f.noSymptoms) draft.symptoms = [...new Set([...(draft.symptoms ?? []), ...(f.symptoms ?? [])])].filter(x => !f.noSymptoms?.includes(x) || f.symptoms?.includes(x));
  if (f.follow_up_date) draft.date_unclear = false;
  else if (f.dateUnclear) Object.assign(draft, { follow_up_date: null, date_unclear: true });
  if (f.bpMentioned) draft.bp_mentioned = true;
  for (const field of f.unclear ?? []) {
    if (field === 'bp') Object.assign(draft, { bp_systolic: null, bp_diastolic: null });
    else draft[field] = null;
  }
  // A clear value answers an earlier unclear one.
  draft.unclear = [...new Set([...draft.unclear, ...(f.unclear ?? [])])]
    .filter(u => (u === 'bp' ? draft.bp_systolic == null || draft.bp_diastolic == null : draft[u] == null));
}

const patientOf = s => s.patients.find(p => p.id === s.draft?.patient_id) ?? null;
const label = p => (p.kind === 'newborn' ? `${p.name} ka baby` : p.name);
const spokenDate = iso => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${DAY_NAMES[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()]}`;
};
// The lower number is always below the upper one; "80 by 120" was heard or said the wrong way round.
const bpSwapped = d => d.bp_systolic != null && d.bp_diastolic != null && d.bp_diastolic >= d.bp_systolic;
const bpIncomplete = d => d.bp_mentioned && (d.bp_systolic == null || d.bp_diastolic == null);
// A newborn above 8 kg is a mishearing ("22" for 2.2). The frozen limits allow it because they also cover adults.
const NEWBORN_MAX_KG = 8;
const PREGNANT_MIN_KG = 25; // below this it is her baby's weight, or a mishearing
const isNewborn = (d, p) => p?.kind === 'newborn' || d.visit_type === 'newborn';
const oddField = (d, p) => NUMERIC.find(f => d[f] != null && !plausible(f, d[f])) ??
  ((isNewborn(d, p) && d.weight_kg > NEWBORN_MAX_KG) || (['pregnant', 'mother'].includes(p?.kind) && d.weight_kg != null && d.weight_kg < PREGNANT_MIN_KG) ? 'weight_kg' : undefined);

// ---------- patient matching ----------
function editDistance(a, b) {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

// Spelling variants that sound the same: pooja/puja, meena/mina, kamla/kamala.
const soundKey = w => w.replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/aa/g, 'a').replace(/(?<=[^aeiou])a(?=[^aeiou]a$)/g, '');

// Chrome's usual slips for a name: "puchha" or "bhuja" for Pooja. Only ever used to ask "Pooja bola?".
const looseKey = w => soundKey(w).replace(/chh?|jh|z/g, 'j').replace(/[bp]h|b|f/g, 'p');
const SOUNDS_LIKE_A_NAME = new Set('pura poora puri poori dekha dekhi lekha kamara kamra puchha pucha'.split(' '));

// "Meena ka baby", "Meena's baby", "baby ka vajan 2.8": the sentence is about the baby, not the woman named.
const BABY = /\b(?:baby|newborn|navjaat|bachcha|bachchi|bachche)\b/;
const aboutBaby = s => /\b(?:ka|ki|ke|ko|s|avara|avaru)\s+(?:baby|newborn|navjaat|bachcha|bachchi|bachche)\b/.test(s) ||
  /\b(?:baby|newborn|navjaat|bachcha|bachchi|bachche)\b(?:\s+(?:ka|ki|ke|s|is|ko))*\s+(?:vajan|weight|\d)/.test(s);
const isChild = p => p.kind === 'newborn' || p.kind === 'child';

function matchPatients(sentence, patients) {
  const words = sentence.split(' ');
  const first = p => p.name.toLowerCase().split(' ')[0];
  // "pujaki" and "sunitadevi": the next word joined on.
  const stem = w => (w.length >= 6 ? w.replace(/(ka|ki|ke|ko|ji|ige|ge|devi|kumari|yadav)$/, '') : w);
  let found = patients.filter(p => words.some(w => [w, stem(w)].some(x => soundKey(x) === soundKey(first(p)))));
  let exact = true;
  if (!found.length) {
    const likely = words.filter((w, i) => w.length >= 4 && !NOT_NAMES.has(w) && (!SOUNDS_LIKE_A_NAME.has(w) || words.length === 1 || /^(ka|ki|ke|ko|bp|hb)$/.test(words[i + 1])));
    const pairs = words.slice(1).map((w, i) => words[i] + w);
    found = patients.filter(p => likely.some(w => editDistance(soundKey(w), soundKey(first(p))) === 1 || looseKey(w) === looseKey(first(p))) ||
      pairs.some(w => soundKey(w) === soundKey(first(p))));
    exact = false;
  }
  const ward = sentence.match(/\bward (\d+)\b/);
  if (ward && found.some(p => p.ward === Number(ward[1]))) found = found.filter(p => p.ward === Number(ward[1]));
  // A mother and her baby share a name: "Meena ka baby" is the baby, "Meena" is the mother.
  const saidBaby = BABY.test(sentence);
  if (found.some(p => p.motherId) && found.some(p => !p.motherId)) {
    found = saidBaby ? [...new Set(found.map(p => patients.find(b => b.motherId === p.id) ?? p))] : found.filter(p => !p.motherId);
  }
  return { found, exact };
}

// A new person's name: the first word, when what follows it is about her ("Geeta BP…", "ಗೀತಾ ಅವರ…", "Radha ka…").
const NOT_NEW_NAMES = new Set(('today mother father husband she her patient child visited gave given checked please hello hii namaste namaskar namaskara ' +
  'ram ram dhanyavaad thanks thank sorry help madad sahaya suno sunie suniye acha accha achha theek chalo chai pani khana').split(' '));
const capitalise = words => words.map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
function guessNewName(sentence) {
  const s = sentence.replace(/^(?:visited|visit|met|went to|saw)\s+/, '');
  // A title (Devi, Kumari…) marks a name by itself; a bare first name needs what follows to be about her.
  const m = s.match(/^([a-z]{3,}) (devi|kumari|bai|begum|khatoon)\b/) ||
    s.match(/^([a-z]{3,})(?= (?:ka|ki|ko|ke|s|ne|avara|avaru|avarige|avarannu|bp|hb|hemoglobin|haemoglobin|weight|vajan|wajan|pregnant|baby|\d)\b|$)/);
  if (!m || NOT_NAMES.has(m[1]) || NOT_NEW_NAMES.has(m[1])) return null;
  return capitalise([m[1], m[2]].filter(Boolean));
}

// Asked "whose visit?", a short answer that is only a name (a vowel in every word, no numbers, not yes/no/skip).
// Unasked (the first thing said), only one word or a name with a title counts, so short chatter is not taken for a name.
function nameOnly(s, { asked = true } = {}) {
  const words = s.split(' ');
  if (!asked && words.length > 1 && !(words.length === 2 && /^(devi|kumari|bai|begum|khatoon)$/.test(words[1]))) return null;
  if (words.length > 3 || isNo(s) || isYes(s) || isSkip(s) || /\d/.test(s)) return null;
  const title = (w, i) => i > 0 && /^(devi|kumari|bai|begum|khatoon)$/.test(w);
  if (!words.every((w, i) => title(w, i) || (/^[a-z]{3,}$/.test(w) && /[aeiou]/.test(w) && !NOT_NAMES.has(w) && !NOT_A_PERSON.has(w) && !NOT_NEW_NAMES.has(w)))) return null;
  return capitalise(words);
}

// Words that can come before "ka / ki / ko / ke" without being a person's name.
const NOT_A_PERSON = new Set(('bp hb date vajan weight wala wali upar neeche niche lower upper agla agli checkup check follow aaj kal ' +
  'uska uski unka unki isko usko mahine mahina pregnant pregnancy baby bachche bachcha bachchi hemoglobin haemoglobin sugar tablet ' +
  'tablets goli iron teeka vaccine calcium dawai dava khoon din patient number kilo gram devi kumari yadav ward anm ors visit naya ' +
  'sahi galat delivery doctor refer reading polio bcg paracetamol subah shaam sham raat dopahar parso hafte hafta saal date time ' +
  'the her his their and but sorry actually now then nahi haan yes not wrong correct change make please wait that this what she here there today tomorrow mother child boy girl woman lady baby new only also again ' +
  'pura poora puri poori blood pressure him them hospital phc chc aspatal check give gave took was has had with for doctor nurse mera meri uski iski ye yeh woh lekin par toh phir dobara abhi total ' +
  'monday tuesday wednesday thursday friday saturday sunday somvaar mangalvaar budhvaar guruvaar shukravaar shanivaar ravivaar ' +
  'somvar mangalvar budhvar guruvar shukravar shanivar ravivar itvaar baad abhi dono sab tak wale kar diya kiya done').split(' '));

// True when the sentence is about someone other than the people this visit could belong to.
function namesSomeoneElse(sentence, patients, allowed) {
  const matched = matchPatients(sentence, patients);
  const found = matched.exact ? matched.found : []; // a near-miss such as "pura" is not a name
  if (found.length && !found.some(p => allowed.some(a => a.id === p.id))) return true;
  const ward = sentence.match(/\bward (?:number )?(\d+)\b/);
  if (ward && !found.length && !allowed.some(a => a.ward === Number(ward[1]))) return true;
  if (ward && found.length && !allowed.some(a => a.ward === Number(ward[1]))) return true;
  const allowedNames = allowed.map(a => soundKey(a.name.toLowerCase().split(' ')[0]));
  const spoken = [...sentence.matchAll(/\b([a-z]{3,})(?= (?:ka|ki|ko|ke|s|devi|kumari|bai|begum|khatoon)\b)/g)].map(m => m[1]);
  // "Geeta BP 160 by 100": a name can also come straight before the reading.
  const leading = sentence.match(/^([a-z]{3,}) (?:bp|hb|weight|vajan)\b/);
  if (leading) spoken.push(leading[1]);
  if (/\b(next|another|other|agl[aei]|dusr[aei]|doosr[aei]) (patient|mareez|marij)\b/.test(sentence)) return true;
  // "Geeta has BP…", "BP of Geeta…", "for Geeta BP…"
  for (const m of sentence.matchAll(/\b([a-z]{3,}) (?:has|had) (?:a )?(?:bp|hb|weight|hemoglobin)\b|\b(?:bp|hb|weight|hemoglobin|reading) (?:of|for) ([a-z]{3,})\b|\b(?:patient|for) ([a-z]{3,}) (?:bp|hb|weight|hemoglobin)\b/g)) spoken.push(m[1] ?? m[2] ?? m[3]);
  return spoken.some(w => !NOT_A_PERSON.has(w) && !allowedNames.includes(soundKey(w)));
}

// ---------- replies ----------
function reply(state, text, extra = {}) {
  const patient = patientOf(state);
  // What an open visit is waiting on, so it can be asked again after a question.
  state.prompt = state.mode === 'idle' ? null : text;
  return {
    state,
    say: { text },
    show: { draft: state.draft, patient, flags: dangerFlags(state.draft, patient), pending: state.pending, confirmed: state.confirmed, offerText: state.noise >= 2, ...extra },
  };
}

const warningText = flags => flags.map(f => WARNINGS[f]).join(' ');
const withWarning = (state, text) => [warningText(dangerFlags(state.draft, patientOf(state))), text].filter(Boolean).join(' ');

function pickQuestion(candidates) {
  const wards = candidates.map(p => `ward ${toHindiWords(p.ward)} wali`);
  return `${wards.join(' ya ')} ${candidates[0].name.split(' ')[0]}?`;
}

const fieldPrompt = (d, field) => ({
  bp: () => `BP ${toHindiWords(d.bp_systolic)} by ${toHindiWords(d.bp_diastolic)}. Sahi hai?`,
  hb: () => `Hb ${d.hb}. Sahi hai?`,
  weight_kg: () => `Vajan ${d.weight_kg} kilo. Sahi hai?`,
}[field]());

const numbersToConfirm = d => [
  d.bp_systolic != null && d.bp_diastolic != null ? 'bp' : null,
  d.hb != null ? 'hb' : null,
  d.weight_kg != null ? 'weight_kg' : null,
].filter(Boolean);

function summary(state) {
  const d = state.draft, p = patientOf(state);
  const parts = [`${label(p)}, ward ${toHindiWords(p.ward)}.`];
  if (d.months_pregnant != null) parts.push(`${toHindiWords(d.months_pregnant)} mahine.`);
  if (d.medicines.length) parts.push(`${d.medicines.map(m => MEDICINE_WORDS[m]).join(', ')} di gayi.`);
  if (d.symptoms?.length) parts.push(`Lakshan: ${symptomWords(d.symptoms, 'roman')}.`);
  if (d.follow_up_date) parts.push(`Agla check-up ${spokenDate(d.follow_up_date)}.`);
  if (d.date_unclear) parts.push('Agle visit ki date saaf nahi thi.');
  return parts.join(' ');
}

// Decide the next question for the current draft: bad value, missing value, then number-by-number read-back.
function advance(state, { withSummary = false } = {}) {
  const d = state.draft;
  const odd = oddField(d, patientOf(state));
  if (odd) {
    Object.assign(state, { mode: 'fix', pending: odd });
    const names = { bp_systolic: 'BP', bp_diastolic: 'BP', hb: 'Hb', weight_kg: 'Vajan', months_pregnant: 'Mahina' };
    return reply(state, `${names[odd]} ${d[odd]} suna. Ye sahi nahi ho sakta. Sahi number dobara boliye.`);
  }
  if (bpSwapped(d)) {
    Object.assign(d, { bp_systolic: null, bp_diastolic: null, bp_mentioned: true, unclear: [...new Set([...d.unclear, 'bp'])] });
    state.confirmed = state.confirmed.filter(f => f !== 'bp');
    Object.assign(state, { mode: 'fix', pending: 'bp_systolic' });
    return reply(state, withWarning(state, 'Neeche wala number upar wale se kam hona chahiye. Poora BP dobara boliye.'));
  }
  if (bpIncomplete(d)) {
    state.pending = d.bp_systolic == null ? 'bp_systolic' : 'bp_diastolic';
    state.mode = 'fix';
    const side = state.pending === 'bp_systolic' ? 'upar' : 'neeche';
    const question = d.unclear.includes('bp') ? 'Aaj ka sahi BP kaunsa hai? Poora BP boliye.' : `BP ka ${side} wala number kya tha?`;
    return reply(state, withWarning(state, question));
  }
  const vague = d.unclear.find(f => f !== 'bp');
  if (vague) {
    Object.assign(state, { mode: 'fix', pending: vague });
    const names = { hb: 'Hb', weight_kg: 'Vajan' };
    return reply(state, withWarning(state, `${names[vague]} ka number saaf nahi tha. Sirf number boliye, ya "pata nahi" boliye.`));
  }
  const missing = missingVital(state);
  if (missing) {
    state.asked = [...(state.asked ?? []), missing];
    Object.assign(state, { mode: 'ask_missing', pending: missing });
    return reply(state, withWarning(state, MISSING_PROMPT[missing]));
  }
  const next = numbersToConfirm(d).find(f => !state.confirmed.includes(f));
  if (next) {
    Object.assign(state, { mode: 'readback', pending: next });
    const text = [withSummary ? summary(state) : '', fieldPrompt(d, next)].filter(Boolean).join(' ');
    return reply(state, withSummary ? withWarning(state, text) : text);
  }
  if (withSummary) {
    Object.assign(state, { mode: 'readback', pending: null });
    return reply(state, withWarning(state, `${summary(state)} Sahi hai?`));
  }
  return save(state);
}

// A pregnant woman's BP and a newborn's weight are the readings the danger rules need, so a visit without them asks once.
const MISSING_PROMPT = {
  bp: 'BP liya tha? Number boliye, ya "nahi liya" boliye.',
  weight_kg: 'Bachche ka vajan liya tha? Kilo mein boliye, ya "nahi liya" boliye.',
};
function missingVital(state) {
  const d = state.draft, p = patientOf(state);
  if (!p) return null;
  const asked = state.asked ?? [];
  const pregnant = p.kind === 'pregnant' || d.visit_type === 'ANC';
  const newborn = p.kind === 'newborn' || d.visit_type === 'newborn';
  if (pregnant && !d.bp_mentioned && d.bp_systolic == null && d.bp_diastolic == null && !asked.includes('bp')) return 'bp';
  if (newborn && d.weight_kg == null && !asked.includes('weight_kg')) return 'weight_kg';
  return null;
}

// The next routine visit, from the national schedules. A suggestion only: it is written after she says yes.
// Newborn home visits (HBNC, Health Ministry): days 3, 7, 14, 21, 28, 42. Pregnancy visits: windows opening at weeks 14, 28, 36.
const NEWBORN_DAYS = [3, 7, 14, 21, 28, 42];
const PREGNANCY_WEEKS = [14, 28, 36];
export function suggestVisit(visit, today) {
  // With a danger sign she needs the ANM today, so a routine date would be the wrong message.
  if (visit.flags.length || visit.follow_up_date) return null;
  let inDays = null;
  if (visit.visit_type === 'newborn' && visit.baby_age_days != null) {
    const next = NEWBORN_DAYS.find(day => day > visit.baby_age_days);
    if (next) inDays = next - visit.baby_age_days;
  } else if (visit.visit_type === 'ANC' && visit.months_pregnant != null) {
    const daysNow = visit.months_pregnant * 30.44;
    const next = PREGNANCY_WEEKS.map(w => w * 7).find(day => day > daysNow);
    if (next) inDays = Math.max(1, Math.round(next - daysNow));
  }
  return inDays == null ? null : addDays(today, inDays);
}
const shortDate = iso => { const d = new Date(`${iso}T00:00:00Z`); return `${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()]}`; };

// Everyone with a danger sign in a saved visit: still to refer first, then waiting for the ANM, then seen.
export function highRisk(state) {
  const status = v => (v.seen ? 'seen' : v.referred ? 'anm' : 'refer');
  const order = { refer: 0, anm: 1, seen: 2 };
  return state.patients.flatMap(patient => {
    const flagged = state.visits.filter(v => v.patient_id === patient.id && v.flags.length).reverse();
    const visit = flagged.sort((a, b) => order[status(a)] - order[status(b)])[0];
    return visit ? [{ patient, visit, status: status(visit) }] : [];
  }).sort((a, b) => order[a.status] - order[b.status] || (a.visit.date < b.visit.date ? 1 : -1));
}
const readingText = v => [v.flags.some(f => f.startsWith('bp_')) ? `BP ${v.bp_systolic}/${v.bp_diastolic}` : '', v.flags.includes('severe_anaemia') ? `Hb ${v.hb}` : '',
  v.flags.includes('low_birth_weight') ? `${v.weight_kg} kilo` : '', ...v.flags.filter(f => v.symptoms?.includes(f)).map(f => symptomWords([f], 'roman'))].filter(Boolean).join(' + ');

function save(state) {
  const patient = patientOf(state);
  const flags = dangerFlags(state.draft, patient);
  const { bp_mentioned, unclear, date_unclear, ...fields } = state.draft;
  state.visits.push({ ...fields, flags, referred: false, date: state.today });
  const count = state.visits.filter(v => v.date.slice(0, 7) === state.today.slice(0, 7)).length;
  const saved = state.draft;
  Object.assign(state, { mode: 'idle', draft: null, pending: null, confirmed: [], candidates: [], newName: null, newWard: null, heard: null, asked: [], forBaby: false, mother: null, rejected: false });
  const date = suggestVisit(state.visits.at(-1), state.today);
  state.suggest = date ? { patient_id: patient.id, date } : null;
  const text = [`Save ho gaya. Is mahine aapke ${count} visit ho gaye.`, warningText(flags), date ? `Agla visit ${shortDate(date)} ko rakhein?` : ''].filter(Boolean).join(' ');
  return reply(state, text, { draft: saved, patient, flags, saved: true, suggest: date });
}

function setPatient(state, patient) {
  // "Rekha BP 150 by 100" when only her newborn is on the list: the reading is the mother's, never the baby's.
  if (patient.kind === 'newborn' && !patient.motherId) {
    const d = state.draft;
    const hers = d.bp_systolic != null || d.bp_diastolic != null || d.hb != null || d.months_pregnant != null || d.unclear.includes('bp');
    if (hers && (d.weight_kg != null || d.baby_age_days != null)) return reset(state, 'Maa aur bachche ki visit alag alag boliye. Pehle ek ki baat boliye.');
    if (hers || (!state.saidBaby && d.symptoms?.some(x => MOTHERS_OWN.includes(x)))) {
      if (d.visit_type === 'newborn') d.visit_type = null;
      d.visit_type ??= 'PNC';
      Object.assign(state, { mode: 'new_mother', mother: patient.id, candidates: [], pending: null, forBaby: false });
      return reply(state, withWarning(state, `${patient.name} ki apni visit hai, bachche ki nahi. ${patient.name}, ward ${toHindiWords(patient.ward)}, ko naya patient banaun?`));
    }
  }
  // "Pooja's baby is moving less": she is pregnant, so it is her visit.
  if (patient.kind === 'pregnant' && state.draft.symptoms?.includes('moves_less') && state.draft.weight_kg == null) state.forBaby = false;
  if (state.forBaby && !isChild(patient)) {
    const d = state.draft;
    const known = state.patients.find(p => p.motherId === patient.id);
    // Her BP and the baby's weight in one sentence belong to two records: never mix them.
    if (d.bp_mentioned || d.hb != null) return reset(state, 'Maa aur bachche ki visit alag alag boliye. Pehle ek ki baat boliye.');
    if (!known) {
      d.visit_type ??= 'newborn';
      Object.assign(state, { mode: 'new_baby', mother: patient.id, candidates: [], pending: null });
      return reply(state, withWarning(state, `${patient.name} ka baby naya patient hai, ward ${toHindiWords(patient.ward)}. Naya bana doon?`));
    }
    patient = known;
  }
  state.draft.patient_id = patient.id;
  state.draft.visit_type ??= VISIT_BY_KIND[patient.kind] ?? null;
  state.candidates = [];
  return advance(state, { withSummary: true });
}

function reset(state, text) {
  Object.assign(state, { mode: 'idle', draft: null, pending: null, confirmed: [], candidates: [], newName: null, newWard: null, heard: null, asked: [], forBaby: false, mother: null, rejected: false });
  return reply(state, text);
}

const lateText = d => `${label(d.patient)}, ward ${d.patient.ward}, ${d.daysLate > 0 ? `${d.daysLate} din late` : 'aaj'}`;

function answerQuestion(state, type, s) {
  const due = dueVisits(state, state.today);
  if (type === 'followups') {
    const list = due.filter(d => d.daysLate === -1).map(d => `${label(d.patient)}, ward ${toHindiWords(d.patient.ward)}`);
    const late = due.filter(d => d.daysLate >= 0);
    const text = list.length ? `Kal aapko jaana hai: ${list.join('; ')}.` : 'Kal koi follow-up nahi hai.';
    return reply(state, late.length ? `${text} Pehle se baaki: ${late.map(lateText).join('; ')}.` : text);
  }
  if (type === 'help') return reply(state, 'Aise boliye: Pooja ka BP 120 by 80, iron di, agla visit 2 hafte baad. Ya poochiye: kal kiske ghar jaana hai, meri report dikhao.');
  if (type === 'report') {
    const r = claimSummary(state, state.today.slice(0, 7));
    return reply(state, `Is mahine ki report taiyaar hai: ${r.total} visit, ${r.danger} khatre, ${r.referred} refer, ANM ne ${r.seen} dekhe.`, { report: true });
  }
  if (type === 'highrisk') {
    const words = { refer: 'refer baaki', anm: 'ANM baaki', seen: 'ANM ne dekha' };
    const list = highRisk(state).map(h => `${label(h.patient)}, ward ${h.patient.ward}, ${readingText(h.visit)}, ${words[h.status]}`);
    return reply(state, list.length ? `Zyada khatra: ${list.join('; ')}.` : 'Kisi patient mein khatra nahi dikha.');
  }
  if (type === 'referrals') {
    const latest = [...state.visits].reverse().filter(v => v.flags.length && state.patients.some(p => p.id === v.patient_id));
    const who = v => { const p = state.patients.find(x => x.id === v.patient_id); return `${label(p)}, ward ${p.ward}`; };
    const toRefer = latest.filter(v => !v.referred).map(who);
    const toSee = latest.filter(v => v.referred && !v.seen).map(who);
    if (!toRefer.length && !toSee.length) return reply(state, 'Koi referral baaki nahi hai.');
    return reply(state, [toRefer.length ? `Refer baaki: ${toRefer.join('; ')}.` : '', toSee.length ? `ANM ka dekhna baaki: ${toSee.join('; ')}.` : ''].filter(Boolean).join(' '));
  }
  if (type === 'overdue' || type === 'today') {
    const late = due.filter(d => d.daysLate >= 0);
    return reply(state, late.length ? `Baaki visit: ${late.map(lateText).join('; ')}.` : 'Koi visit baaki nahi hai.');
  }
  if (type === 'seen') return markSeen(state, s);
  if (type === 'month') {
    const month = state.visits.filter(v => v.date.slice(0, 7) === state.today.slice(0, 7));
    const counts = {};
    month.forEach(v => { const t = v.visit_type ?? 'anya'; counts[t] = (counts[t] ?? 0) + 1; });
    const parts = Object.entries(counts).map(([t, n]) => `${n} ${t}`);
    return reply(state, month.length ? `Is mahine: ${parts.join(', ')}, kul ${month.length}.` : 'Is mahine abhi koi visit save nahi hui.');
  }
  if (state.draft) return reply(state, 'Pehle ye visit poori karein, phir "refer kar diya" boliye.');
  const { found } = matchPatients(s, state.patients);
  const others = [/\b(?:referred|sent|referral (?:done |made |given )?(?:for|to)) ([a-z]{3,})/, /^([a-z]{3,}) (?:referred|referral|avar[a-z]*|ka|ki|ko)\b/].map(r => s.match(r)?.[1]);
  const unknown = !found.length && (others.some(w => w && !NOT_A_PERSON.has(w)) || namesSomeoneElse(s, state.patients, state.patients));
  if (unknown) return reply(state, 'Kis patient ka visit tha? Naam aur ward boliye.');
  const open = [...state.visits].reverse().filter(v => v.flags.length && !v.referred && state.patients.some(p => p.id === v.patient_id) && (!found.length || found.some(p => p.id === v.patient_id)));
  // Two Sunitas waiting: ask, never choose.
  if (found.length > 1 && new Set(open.map(v => v.patient_id)).size > 1) return reply(state, 'Kis patient ka visit tha? Naam aur ward boliye.');
  const flagged = open[0];
  if (!flagged) return reply(state, 'Koi referral baaki nahi hai.');
  flagged.referred = true;
  const who = state.patients.find(p => p.id === flagged.patient_id);
  return reply(state, `Theek hai, ${label(who)}, ward ${toHindiWords(who.ward)} ka referral likh diya.`);
}

// "ANM ne dekh liya": the latest referred visit (of the named patient, if one is named) is marked as seen.
function markSeen(state, s) {
  const { found, exact } = matchPatients(s, state.patients);
  const ask = () => reply(state, 'Kis patient ka visit tha? Naam aur ward boliye.');
  // A near-miss name, or a name not on the list: never mark someone else.
  const other = s.match(/\b(?:saw|seen|checked|examined)\s+([a-z]{3,})\b/)?.[1];
  if ((found.length && !exact) || (!found.length && (namesSomeoneElse(s, state.patients, state.patients) || (other && !NOT_A_PERSON.has(other) && !['him', 'them'].includes(other))))) return ask();
  const mine = v => !found.length || found.some(p => p.id === v.patient_id);
  const latest = [...state.visits].reverse();
  const waiting = latest.filter(v => v.referred && !v.seen && mine(v));
  // Two people waiting and no way to tell which: ask, never choose.
  if (new Set(waiting.map(v => v.patient_id)).size > 1) return ask();
  const visit = waiting[0];
  if (!visit) {
    const waiting = latest.find(v => v.flags.length && !v.referred && mine(v));
    const who = waiting && state.patients.find(p => p.id === waiting.patient_id);
    return reply(state, who ? `${label(who)} ka refer nahi hua hai. Pehle "refer kar diya" boliye.` : 'Koi referral baaki nahi hai.');
  }
  visit.seen = true;
  const who = state.patients.find(p => p.id === visit.patient_id);
  return reply(state, `Theek hai, ${label(who)} ko ANM ne dekh liya, likh diya.`);
}

const validWard = n => Number.isInteger(n) && n >= 1 && n <= 99;

// A new patient is added only once her ward and pregnancy are known: the BP warning depends on it.
function askNewPatient(state) {
  if (state.newWard == null) {
    state.mode = 'new_ward';
    return reply(state, withWarning(state, `${state.newName} kis ward mein hain? Ward number boliye.`));
  }
  const known = { ANC: 'pregnant', newborn: 'newborn', PNC: 'other' }[state.draft.visit_type];
  if (known) return addPatient(state, known);
  state.mode = 'new_kind';
  return reply(state, withWarning(state, `Kya ${state.newName} pregnant hain? Haan ya nahi boliye.`));
}

function addPatient(state, kind) {
  const patient = { id: `p${state.patients.length + 1}`, name: state.newName, ward: state.newWard, kind };
  state.patients.push(patient);
  return setPatient(state, patient);
}

// ---------- one handler per conversation mode ----------
const MODES = {
  idle(state, s) {
    const fields = extract(s, state.today);
    const { found, exact } = matchPatients(s, state.patients);
    // "Iron nahi diya, BP nahi liya" for a named patient is still a visit.
    if (found.length && (fields.notGiven || declined(s, 'bp') || declined(s, 'vajan|weight|wajan'))) fields.visited = true;
    if (!hasHealthInfo(fields) && found.length && s.split(' ').length <= 8) {
      // "Kiska visit tha?" "Pooja." Keep what was heard and ask for the rest.
      Object.assign(state, { mode: 'need_info', heard: s });
      return reply(state, `${exact && found.length === 1 ? `${label(found[0])}. ` : ''}Visit mein kya kiya, boliye.`);
    }
    // A new name on its own ("whose visit?" "Geeta"): keep it and ask what was done; it is offered as a new patient next.
    if (!hasHealthInfo(fields) && !found.length && nameOnly(s, { asked: false })) {
      Object.assign(state, { mode: 'need_info', heard: s });
      return reply(state, `${nameOnly(s, { asked: false })}. Visit mein kya kiya, boliye.`);
    }
    if (!hasHealthInfo(fields)) return reset(state, 'Visit ki jaankari nahi mili. Patient ka naam aur kya kiya, boliye.');
    Object.assign(state, { draft: emptyDraft(), confirmed: [], pending: null });
    mergeFields(state.draft, fields);
    // "Pooja ka baby hua, BP 120 by 80" has only her reading, so it is her visit.
    const hers = fields.bpMentioned || fields.hb != null;
    state.saidBaby = BABY.test(s);
    state.forBaby = aboutBaby(s) && !(hers && fields.weight_kg == null && fields.baby_age_days == null);
    state.asked = [declined(s, 'bp') && 'bp', declined(s, 'vajan|weight|wajan') && 'weight_kg'].filter(Boolean);
    if (found.length === 1 && exact) return setPatient(state, found[0]);
    if (found.length === 1) {
      Object.assign(state, { mode: 'confirm_name', candidates: found });
      return reply(state, `${found[0].name} bola?`);
    }
    if (found.length > 1) {
      Object.assign(state, { mode: 'pick', candidates: found });
      return reply(state, pickQuestion(found));
    }
    const newName = guessNewName(s);
    if (newName) {
      const ward = Number(s.match(/\bward (\d+)\b/)?.[1]);
      Object.assign(state, { mode: 'new_patient', newName, newWard: validWard(ward) ? ward : null });
      return reply(state, `${newName} naya patient hai. Naya bana doon?`);
    }
    state.mode = 'need_name';
    return reply(state, 'Kis patient ka visit tha? Naam boliye.');
  },

  ask_missing(state, s) {
    const field = state.pending;
    const fields = extract(s, state.today);
    const numbers = s.match(/\d+(?:\.\d+)?/g) ?? [];
    if (fields.symptoms || fields.noSymptoms) mergeFields(state.draft, { symptoms: fields.symptoms, noSymptoms: fields.noSymptoms });
    const answered = field === 'bp' ? fields.bp_systolic != null || fields.bp_diastolic != null || fields.unclear || fields.bpMentioned
      : fields.weight_kg != null;
    if (answered || NUMERIC.some(f => fields[f] != null)) {
      mergeFields(state.draft, fields);
      return advance(state, { withSummary: true });
    }
    if (field === 'weight_kg' && numbers.length === 1) {
      mergeFields(state.draft, { weight_kg: Number(numbers[0]) });
      return advance(state, { withSummary: true });
    }
    if (!numbers.length && (isSkip(s) || (isNo(s) && !fields.symptoms && !fields.noSymptoms))) return advance(state, { withSummary: true });
    return reply(state, withWarning(state, MISSING_PROMPT[field]));
  },

  need_info(state, s) {
    const { found, exact } = matchPatients(s, state.patients);
    const named = found.length > 0 && exact;
    if (!named && !hasHealthInfo(extract(s, state.today))) return reply(state, 'Visit mein kya kiya, boliye.');
    return MODES.idle(state, named ? s : `${state.heard} ${s}`);
  },

  pick(state, s) {
    const fields = extract(s, state.today);
    if (hasHealthInfo(fields)) mergeFields(state.draft, fields);
    // "ward 3 nahi" rejects a ward, and health values are never a ward number.
    if (isNo(s) || hasCareData(fields)) return reply(state, pickQuestion(state.candidates));
    // Only the wards on offer can match, so the words around the number do not have to be recognised.
    // Chrome may also misspell the number ("tin") or join it to the word before ("vardatin").
    const sounds = (word, ward) => {
      if (/^\d/.test(word)) return Number(word) === ward;
      const spoken = soundKey(toHindiWords(ward));
      return spoken.length >= 3 && soundKey(word).endsWith(spoken);
    };
    const words = s.split(' ');
    const numbers = new Set(words.filter(w => /^\d/.test(w)));
    const chosen = numbers.size > 1 ? [] : state.candidates.filter(p => words.some(w => sounds(w, p.ward)));
    return chosen.length === 1 ? setPatient(state, chosen[0]) : reply(state, pickQuestion(state.candidates));
  },

  confirm_name(state, s) {
    if (isYes(s)) return setPatient(state, state.candidates[0]);
    if (isNo(s)) { state.mode = 'need_name'; return reply(state, 'Patient ka naam dobara boliye.'); }
    return reply(state, `${state.candidates[0].name} bola? Haan ya nahi boliye.`);
  },

  need_name(state, s) {
    const { found, exact } = matchPatients(s, state.patients);
    if (found.length === 1 && exact) return setPatient(state, found[0]);
    if (found.length === 1) { Object.assign(state, { mode: 'confirm_name', candidates: found }); return reply(state, `${found[0].name} bola?`); }
    if (found.length > 1) { Object.assign(state, { mode: 'pick', candidates: found }); return reply(state, pickQuestion(found)); }
    const newName = nameOnly(s);
    if (newName) {
      Object.assign(state, { mode: 'new_patient', newName });
      return reply(state, `${newName} naya patient hai. Naya bana doon?`);
    }
    return reply(state, 'Ye naam list mein nahi mila. Patient ka naam dobara boliye, ya "cancel" boliye.');
  },

  new_baby(state, s) {
    const mother = state.patients.find(p => p.id === state.mother);
    if (isNo(s)) {
      Object.assign(state, { mode: 'need_name', forBaby: false, mother: null });
      state.draft.visit_type = null;
      return reply(state, 'Patient ka naam dobara boliye.');
    }
    if (!isYes(s)) return reply(state, withWarning(state, `${mother.name} ka baby naya patient hai, ward ${toHindiWords(mother.ward)}. Naya bana doon?`));
    const baby = { id: `p${state.patients.length + 1}`, name: mother.name, ward: mother.ward, kind: 'newborn', motherId: mother.id };
    state.patients.push(baby);
    return setPatient(state, baby);
  },

  new_mother(state, s) {
    const baby = state.patients.find(p => p.id === state.mother);
    if (isNo(s)) {
      Object.assign(state, { mode: 'need_name', mother: null });
      state.draft.visit_type = null;
      return reply(state, 'Patient ka naam dobara boliye.');
    }
    if (!isYes(s)) return reply(state, withWarning(state, `${baby.name} ki apni visit hai, bachche ki nahi. ${baby.name}, ward ${toHindiWords(baby.ward)}, ko naya patient banaun?`));
    const mother = { id: `p${state.patients.length + 1}`, name: baby.name, ward: baby.ward, kind: 'mother' };
    state.patients.push(mother);
    baby.motherId = mother.id;
    return setPatient(state, mother);
  },

  new_patient(state, s) {
    if (isNo(s)) { state.mode = 'need_name'; return reply(state, 'Patient ka naam dobara boliye.'); }
    if (!isYes(s)) return reply(state, `${state.newName} ko naya patient banaun? Haan ya nahi boliye.`);
    return askNewPatient(state);
  },

  new_ward(state, s) {
    const fields = extract(s, state.today);
    if (hasHealthInfo(fields)) mergeFields(state.draft, fields);
    const numbers = s.match(/\d+(?:\.\d+)?/g) ?? [];
    if (!hasCareData(fields) && !isNo(s) && numbers.length === 1 && validWard(Number(numbers[0]))) state.newWard = Number(numbers[0]);
    return askNewPatient(state);
  },

  new_kind(state, s) {
    const fields = extract(s, state.today);
    const answered = /\b(not pregnant|pregnant nahi|pregnant nai)\b/.test(s) ? 'other'
      : isNo(s) ? (isSkip(s) || /pregnan/.test(s) ? null : 'other')
      : isYes(s) || (fields.visit_type === 'ANC' && !s.startsWith('is ')) ? 'pregnant' : null;
    if (hasHealthInfo(fields)) mergeFields(state.draft, answered === 'pregnant' ? { ...fields, visit_type: 'ANC' } : { ...fields, visit_type: null });
    return answered ? addPatient(state, answered) : askNewPatient(state);
  },

  fix(state, s) {
    const field = state.pending;
    const fields = extract(s, state.today);
    const bare = s.match(/\d+(?:\.\d+)?/g);
    if (!bare && isSkip(s)) return skipField(state, field);
    // A lone number answers the question we just asked, even if the user repeats the label.
    if (NUMERIC.some(f => f !== field && fields[f] != null) && fields[field] != null) mergeFields(state.draft, fields);
    else if (bare?.length === 1 && !fields.unclear) mergeFields(state.draft, { [field]: Number(bare[0]) });
    else if (NUMERIC.some(f => fields[f] != null) || fields.unclear) mergeFields(state.draft, fields);
    else {
      const side = field === 'bp_systolic' ? 'BP ka upar wala number' : field === 'bp_diastolic' ? 'BP ka neeche wala number' : 'Sahi number';
      return reply(state, `${side} dobara boliye. Pata na ho to "pata nahi", ya "cancel" boliye.`);
    }
    return advance(state, { withSummary: !state.confirmed.length });
  },

  readback(state, s) {
    const fields = extract(s, state.today);
    const changed = [...NUMERIC, 'follow_up_date'].some(f => fields[f] != null && fields[f] !== state.draft[f]) || Boolean(fields.dateUnclear) ||
      fields.symptoms?.some(x => !state.draft.symptoms?.includes(x)) || fields.noSymptoms?.some(x => state.draft.symptoms?.includes(x)) ||
      fields.medicines?.some(m => !state.draft.medicines.includes(m)) ||
      fields.notGiven?.some(m => state.draft.medicines.includes(m)) || Boolean(fields.unclear);
    if (changed) {
      state.rejected = false;
      delete fields.visit_type;
      mergeFields(state.draft, fields);
      const touched = [
        fields.bp_systolic != null || fields.bp_diastolic != null ? 'bp' : null,
        fields.hb != null ? 'hb' : null,
        fields.weight_kg != null ? 'weight_kg' : null,
      ].filter(Boolean);
      state.confirmed = state.confirmed.filter(f => !touched.includes(f));
      if (touched.length && !oddField(state.draft, patientOf(state)) && !bpIncomplete(state.draft) && !bpSwapped(state.draft)) {
        state.pending = touched[0];
        return reply(state, withWarning(state, fieldPrompt(state.draft, touched[0])));
      }
      return advance(state, { withSummary: !touched.length });
    }
    const again = () => (state.pending ? fieldPrompt(state.draft, state.pending) : `${summary(state)} Sahi hai?`);
    if (isYes(s)) {
      // After a "no", the first "haan" only gets a fresh read-back; nothing she rejected is saved unheard.
      if (state.rejected) { state.rejected = false; return reply(state, withWarning(state, again())); }
      if (state.pending) state.confirmed.push(state.pending);
      return advance(state);
    }
    const numbers = s.match(/\d+(?:\.\d+)?/g) ?? [];
    if (numbers.length === 1 && (state.pending === 'hb' || state.pending === 'weight_kg')) {
      state.rejected = false;
      state.draft[state.pending] = Number(numbers[0]);
      return oddField(state.draft, patientOf(state)) ? advance(state) : reply(state, withWarning(state, again()));
    }
    if (numbers.length) {
      state.rejected = true;
      return reply(state, 'Kaunsa number badalna hai? Jaise "upar wala 150" ya "BP 150 by 90" boliye.');
    }
    if (isNo(s)) {
      state.rejected = true;
      return reply(state, 'Kya galat hai? Sirf woh boliye.');
    }
    return reply(state, `Haan ya nahi boliye. ${again()}`);
  },
};

// "Pata nahi": drop the value she cannot give, unless what we already have is a danger sign.
function skipField(state, field) {
  const d = state.draft;
  d[field] = null;
  d.unclear = d.unclear.filter(u => u !== field && !(field.startsWith('bp_') && u === 'bp'));
  if (field.startsWith('bp_')) {
    if (dangerFlags(d, patientOf(state)).some(f => f.startsWith('bp_'))) {
      return reply(state, withWarning(state, 'BP zyada lag raha hai, isliye poora BP dobara naap kar boliye, ya "cancel" boliye.'));
    }
    Object.assign(d, { bp_systolic: null, bp_diastolic: null, bp_mentioned: false });
    state.asked = [...(state.asked ?? []), 'bp']; // she has answered about BP; do not ask again
  }
  return advance(state, { withSummary: !state.confirmed.length });
}

// Saved data can be damaged or from an older version. Visits are kept; a conversation that cannot continue is dropped.
export function restore(saved) {
  const fresh = initialState();
  if (!Array.isArray(saved?.patients) || !Array.isArray(saved?.visits)) return fresh;
  const patients = saved.patients.filter(p => p?.id && typeof p.name === 'string' && p.name);
  const visits = saved.visits.filter(v => v && typeof v === 'object')
    .map(v => ({ ...v, date: typeof v.date === 'string' ? v.date : '', flags: Array.isArray(v.flags) ? v.flags : [], medicines: Array.isArray(v.medicines) ? v.medicines : [] }));
  const kept = { ...fresh, patients: patients.length ? patients : fresh.patients, visits };
  const d = saved.draft;
  const draftOk = Array.isArray(d?.medicines) && Array.isArray(d.unclear) && Array.isArray(saved.confirmed) && Array.isArray(saved.candidates);
  const known = patients.some(p => p.id === d?.patient_id);
  if (saved.mode === 'need_info' && typeof saved.heard === 'string') return { ...kept, mode: 'need_info', heard: saved.heard };
  const canContinue = draftOk && {
    pick: saved.candidates.length > 1, confirm_name: saved.candidates.length === 1, need_name: true,
    new_baby: patients.some(p => p.id === saved.mother), new_mother: patients.some(p => p.id === saved.mother), new_patient: saved.newName, new_ward: saved.newName, new_kind: saved.newName && saved.newWard,
    fix: known && NUMERIC.includes(saved.pending), ask_missing: known && ['bp', 'weight_kg'].includes(saved.pending), readback: known && [null, 'bp', 'hb', 'weight_kg'].includes(saved.pending),
  }[saved.mode] && Object.hasOwn(MODES, saved.mode);
  return canContinue ? { ...fresh, ...saved, asked: Array.isArray(saved.asked) ? saved.asked : [], patients: kept.patients, visits } : kept;
}

// ---------- lists built from saved visits ----------
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

// Each patient's open follow-up comes from her latest visit, and stays until a later visit is saved.
// daysLate: 3 = three days overdue, 0 = today, -1 = tomorrow. Later dates are not listed.
export function dueVisits(state, today) {
  const out = [];
  for (const patient of state.patients) {
    const latest = state.visits.filter(v => v.patient_id === patient.id).reduce((a, v) => (!a || v.date >= a.date ? v : a), null);
    const due = latest ? latest.follow_up_date : patient.followUpIn != null ? addDays(today, patient.followUpIn) : null;
    if (!due) continue;
    const daysLate = daysBetween(due, today);
    if (daysLate >= -1) out.push({ patient, due, daysLate });
  }
  return out.sort((a, b) => b.daysLate - a.daysLate || a.patient.ward - b.patient.ward);
}

// Monthly summary for her incentive claim: counts only. Payment amounts vary by state and are not guessed.
export const CLAIM_ROWS = ['ANC', 'PNC', 'newborn', 'immunisation', 'TB', 'other'];
export function claimSummary(state, month) {
  const visits = state.visits.filter(v => v.date.startsWith(month));
  const typeOf = v => (CLAIM_ROWS.includes(v.visit_type) ? v.visit_type : 'other');
  return {
    month,
    rows: CLAIM_ROWS.map(key => ({ key, count: visits.filter(v => typeOf(v) === key).length })),
    total: visits.length,
    danger: visits.filter(v => v.flags.length).length,
    referred: visits.filter(v => v.referred).length,
    seen: visits.filter(v => v.seen).length,
  };
}

// Made-up past visits so the demo shows an overdue home, a referral waiting and a month's work.
export function sampleVisits(today) {
  const day = n => addDays(today, n);
  const v = (patient_id, date, more) => ({ patient_id, date, visit_type: null, months_pregnant: null, bp_systolic: null, bp_diastolic: null,
    hb: null, weight_kg: null, medicines: [], follow_up_date: null, flags: [], referred: false, ...more });
  return [
    v('p4', day(-6), { visit_type: 'TB', medicines: ['tablet'], follow_up_date: day(-3) }),
    v('p6', day(-5), { visit_type: 'immunisation', medicines: ['vaccine'], follow_up_date: day(1) }),
    v('p3', day(-4), { visit_type: 'newborn', weight_kg: 2.3, flags: ['low_birth_weight'], referred: true, seen: true, follow_up_date: day(3) }),
    v('p5', day(-2), { visit_type: 'ANC', months_pregnant: 5, bp_systolic: 150, bp_diastolic: 95, medicines: ['iron'], flags: ['bp_pregnancy'], follow_up_date: day(5) }),
  ];
}

// Another open tab saved: take its patients and visits, keep the visit still open here.
export function syncFromOtherTab(mine, theirs) {
  if (!Array.isArray(theirs?.patients) || !Array.isArray(theirs?.visits)) return mine;
  const other = restore(theirs);
  return { ...mine, patients: other.patients, visits: other.visits };
}

// "It was Meena, not Pooja": the readings move to the right patient, and everything is confirmed again.
const CORRECTING = /\b(?:not|no|nahi|wrong|galat|sorry|actually|wait|change|badal\w*|it was|tha|thi)\b/;
function wrongPatient(state, s, fields) {
  const open = patientOf(state);
  if (!open || !['readback', 'ask_missing', 'fix'].includes(state.mode) || hasCareData(fields) || !(CORRECTING.test(s) || state.rejected)) return null;
  const first = p => p.name.toLowerCase().split(' ')[0];
  const denied = name => new RegExp(`\\bnot (?:for |the )?${name}\\b|\\b${name}(?: (?:devi|kumari|yadav))? (?:nahi|no)\\b`).test(s);
  const spoken = new Map(s.split(' ').map(w => [soundKey(w), w]));
  const said = p => spoken.get(soundKey(first(p)));
  const { found, exact } = matchPatients(s, state.patients);
  // "No, ward 5": the other Sunita.
  const wards = [...s.matchAll(/\bward (\d+)\b/g)].map(m => Number(m[1])).filter(w => w !== open.ward);
  const namesake = wards.length ? state.patients.filter(p => p.id !== open.id && p.kind === open.kind && wards.includes(p.ward) && soundKey(first(p)) === soundKey(first(open))) : [];
  const others = namesake.length && (!found.length || found.every(p => soundKey(first(p)) === soundKey(first(open)))) ? namesake : exact ? found.filter(p => soundKey(first(p)) !== soundKey(first(open)) && !denied(said(p) ?? first(p))) : [];
  const stranger = !found.some(p => p.id !== open.id) && (s.match(/\b(?:it was|its|to|for) ([a-z]{3,})\b/)?.[1] ?? s.match(/\b([a-z]{3,}) (?:ka|ki|ke) (?:tha|thi|hai)\b/)?.[1]);
  const newName = stranger && soundKey(stranger) !== soundKey(first(open)) && !NOT_A_PERSON.has(stranger) ? nameOnly(stranger) : null;
  if (!others.length && !newName) return null;
  Object.assign(state.draft, { patient_id: null, visit_type: state.draft.months_pregnant != null ? 'ANC' : null });
  Object.assign(state, { confirmed: [], pending: null, asked: [], rejected: false, saidBaby: BABY.test(s), forBaby: aboutBaby(s), candidates: others });
  if (newName) {
    Object.assign(state, { mode: 'new_patient', newName, newWard: null });
    return reply(state, `${newName} naya patient hai. Naya bana doon?`);
  }
  if (others.length === 1) return setPatient(state, others[0]);
  state.mode = 'pick';
  return reply(state, pickQuestion(others));
}

export function handle(previous, utterance, ctx = {}) {
  const state = structuredClone(previous);
  state.today = ctx.today ?? new Date().toISOString().slice(0, 10);
  const s = normalise(utterance, ctx.lang);
  // Browsers report 0 (or nothing) when they have no confidence score, so only a real low score counts.
  const lowConfidence = ctx.confidence > 0 && ctx.confidence < MIN_CONFIDENCE;
  const tooShort = state.mode === 'idle' && !ctx.typed && String(utterance).trim().split(/\s+/).length < 3 && !matchPatients(s, state.patients).found.length && !nameOnly(s, { asked: false }) && !(state.suggest && (isYes(s) || isNo(s)));
  if (!s || lowConfidence || (tooShort && !questionType(s) && !/\b(?:hb|hemoglobin)\b/.test(s))) {
    state.noise++;
    return reply(state, 'Awaaz saaf nahi aayi. Thoda paas se dobara boliye.');
  }
  state.noise = 0;
  // "Agla visit 14 December ko rakhein?": only the very next answer counts.
  const { suggest } = state;
  state.suggest = null;
  if (suggest && state.mode === 'idle' && s.split(' ').length <= 4 && !hasCareData(extract(s, state.today))) {
    const visit = state.visits.findLast(v => v.patient_id === suggest.patient_id);
    if (isYes(s) && visit) {
      visit.follow_up_date = suggest.date;
      return reply(state, `Agla visit ${shortDate(suggest.date)} ko likh diya.`);
    }
    if (isNo(s)) return reply(state, 'Theek hai, date nahi rakhi.');
    const own = extract(s, state.today).follow_up_date;
    if (own && visit) {
      visit.follow_up_date = own;
      return reply(state, `Agla visit ${shortDate(own)} ko likh diya.`);
    }
  }
  if (state.mode !== 'idle' && isCancel(s)) return reset(state, 'Theek hai, ye visit hata di.');
  // A sentence carrying health data is a visit, even if it also contains a command phrase.
  const fields = extract(s, state.today);
  const asked = questionType(s);
  if (asked === 'referred') delete fields.visit_type; // "referred Rekha's baby" is not a visit
  const named = matchPatients(s, state.patients);
  // "Sunita ke ghar gayi, baaki visit kal" is about a visit to Sunita, not the overdue list.
  const question = hasCareData(fields) || (['overdue', 'report'].includes(asked) && named.exact && named.found.length) ? null : asked;
  if (question) {
    // Answer, then carry on with the open visit exactly where it was.
    const resume = state.mode !== 'idle' ? state.prompt : null;
    const answer = answerQuestion(state, question, s);
    if (resume) { answer.state.prompt = resume; answer.show.resume = resume; }
    return answer;
  }
  const moved = wrongPatient(state, s, fields);
  if (moved) return moved;
  // Never let another patient's details land in the visit that is still open.
  const open = patientOf(state);
  const spokenWard = Number(s.match(/\bward (\d+)\b/)?.[1]);
  const newcomer = state.newName ? [{ id: null, name: state.newName, ward: state.mode === 'new_ward' ? spokenWard : state.newWard }] : [];
  const allowed = open ? [open] : { pick: state.candidates, confirm_name: state.candidates, new_patient: newcomer, new_ward: newcomer, new_kind: newcomer }[state.mode];
  const heard = extract(s, state.today);
  const babyElse = open && !isChild(open) && aboutBaby(s) && (heard.weight_kg != null || heard.baby_age_days != null || heard.medicines?.includes('vaccine'));
  // Said before the patient is settled ('Pooja bola?', 'bleeding bhi hai'): keep the symptom.
  if (state.draft && ['confirm_name', 'need_name', 'new_patient', 'new_baby', 'new_mother', 'fix'].includes(state.mode)) mergeFields(state.draft, { symptoms: heard.symptoms, noSymptoms: heard.noSymptoms });
  // A baby's open visit never takes a BP or Hb: that is the mother's.
  const hersElse = open?.kind === 'newborn' && (heard.bp_systolic != null || heard.hb != null);
  if (babyElse || hersElse || (allowed?.length && namesSomeoneElse(s, state.patients, allowed))) {
    const who = open ? label(open) : allowed[0].name;
    return reply(state, `Abhi ${who} ki visit khuli hai. Pehle ise poori karein, ya "cancel" boliye.`);
  }
  return MODES[state.mode](state, s);
}
