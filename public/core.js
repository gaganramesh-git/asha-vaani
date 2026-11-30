// The conversation engine. handle(state, utterance, ctx) -> { state, say, show }. No DOM, no network.
import { normalise, toHindiWords } from './language.js';
import { extract, hasHealthInfo, hasCareData, isYes, isNo, isCancel, isSkip, questionType, addDays } from './extract.js';
import { dangerFlags, plausible, WARNINGS } from './rules.js';
import { SEED_PATIENTS } from './seed.js';

const MIN_CONFIDENCE = 0.6;
const NUMERIC = ['bp_systolic', 'bp_diastolic', 'hb', 'weight_kg', 'months_pregnant'];
const VISIT_BY_KIND = { pregnant: 'ANC', newborn: 'newborn', tb: 'TB', child: 'immunisation' };
const DAY_NAMES = ['ravivaar', 'somvaar', 'mangalvaar', 'budhvaar', 'guruvaar', 'shukravaar', 'shanivaar'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MEDICINE_WORDS = { iron: 'Iron', calcium: 'Calcium', ORS: 'ORS', paracetamol: 'Paracetamol', vaccine: 'Teeka', tablet: 'Goli' };
const NOT_NAMES = new Set(('bp hb ward pregnant baby weight vajan iron goli tablet teeka vaccine aaj kal is chai uska unka mera ' +
  'nahi haan agla checkup follow patient by ka ki ke ko aur tha hai').split(' '));

export const initialState = () => ({
  mode: 'idle', draft: null, patients: structuredClone(SEED_PATIENTS), visits: [],
  candidates: [], pending: null, confirmed: [], newName: null, newWard: null, noise: 0, rejected: false,
});

const emptyDraft = () => ({
  patient_id: null, visit_type: null, months_pregnant: null, bp_systolic: null, bp_diastolic: null,
  hb: null, weight_kg: null, medicines: [], follow_up_date: null, bp_mentioned: false, unclear: [],
});

function mergeFields(draft, f) {
  for (const k of [...NUMERIC, 'visit_type', 'follow_up_date']) if (f[k] != null) draft[k] = f[k];
  if (f.medicines) draft.medicines = [...new Set([...draft.medicines, ...f.medicines])];
  if (f.notGiven) draft.medicines = draft.medicines.filter(m => !f.notGiven.includes(m));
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
const bpIncomplete = d => d.bp_mentioned && (d.bp_systolic == null || d.bp_diastolic == null);
const oddField = d => NUMERIC.find(f => d[f] != null && !plausible(f, d[f]));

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

function matchPatients(sentence, patients) {
  const words = sentence.split(' ');
  const first = p => p.name.toLowerCase().split(' ')[0];
  let found = patients.filter(p => words.some(w => soundKey(w) === soundKey(first(p))));
  let exact = true;
  if (!found.length) {
    found = patients.filter(p => words.some(w => w.length >= 4 && !NOT_NAMES.has(w) && editDistance(soundKey(w), soundKey(first(p))) === 1));
    exact = false;
  }
  const ward = sentence.match(/\bward (\d+)\b/);
  if (ward && found.some(p => p.ward === Number(ward[1]))) found = found.filter(p => p.ward === Number(ward[1]));
  return { found, exact };
}

function guessNewName(sentence) {
  const m = sentence.match(/^([a-z]{3,})(?: (devi|kumari|bai|begum|khatoon))?/);
  if (!m || NOT_NAMES.has(m[1])) return null;
  const followedByMarker = m[2] || new RegExp(`^${m[1]} (ka|ki|ko|ke|s)\\b`).test(sentence);
  if (!followedByMarker) return null;
  return [m[1], m[2]].filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
}

// Words that can come before "ka / ki / ko / ke" without being a person's name.
const NOT_A_PERSON = new Set(('bp hb date vajan weight wala wali upar neeche niche lower upper agla agli checkup check follow aaj kal ' +
  'uska uski unka unki isko usko mahine mahina pregnant pregnancy baby bachche bachcha bachchi hemoglobin haemoglobin sugar tablet ' +
  'tablets goli iron teeka vaccine calcium dawai dava khoon din patient number kilo gram devi kumari yadav ward anm ors visit naya ' +
  'sahi galat delivery doctor refer reading polio bcg paracetamol subah shaam sham raat dopahar parso hafte hafta saal date time ' +
  'the her his their and but sorry actually now then nahi haan yes not wrong correct change make please wait that this what she here there today tomorrow mother child boy girl woman lady baby new only also again ' +
  'him them hospital phc chc aspatal check give gave took was has had with for doctor nurse mera meri uski iski ye yeh woh lekin par toh phir dobara abhi total ' +
  'monday tuesday wednesday thursday friday saturday sunday somvaar mangalvaar budhvaar guruvaar shukravaar shanivaar ravivaar ' +
  'somvar mangalvar budhvar guruvar shukravar shanivar ravivar itvaar baad abhi dono sab tak wale').split(' '));

// True when the sentence is about someone other than the people this visit could belong to.
function namesSomeoneElse(sentence, patients, allowed) {
  const { found } = matchPatients(sentence, patients);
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
  if (d.follow_up_date) parts.push(`Agla check-up ${spokenDate(d.follow_up_date)}.`);
  return parts.join(' ');
}

// Decide the next question for the current draft: bad value, missing value, then number-by-number read-back.
function advance(state, { withSummary = false } = {}) {
  const d = state.draft;
  const odd = oddField(d);
  if (odd) {
    Object.assign(state, { mode: 'fix', pending: odd });
    const names = { bp_systolic: 'BP', bp_diastolic: 'BP', hb: 'Hb', weight_kg: 'Vajan', months_pregnant: 'Mahina' };
    return reply(state, `${names[odd]} ${d[odd]} suna. Ye sahi nahi ho sakta. Sahi number dobara boliye.`);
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

function save(state) {
  const patient = patientOf(state);
  const flags = dangerFlags(state.draft, patient);
  const { bp_mentioned, unclear, ...fields } = state.draft;
  state.visits.push({ ...fields, flags, referred: false, date: state.today });
  const count = state.visits.filter(v => v.date.slice(0, 7) === state.today.slice(0, 7)).length;
  const saved = state.draft;
  Object.assign(state, { mode: 'idle', draft: null, pending: null, confirmed: [], candidates: [], newName: null, newWard: null, rejected: false });
  const text =[`Save ho gaya. Is mahine aapke ${count} visit ho gaye.`, warningText(flags)].filter(Boolean).join(' ');
  return reply(state, text, { draft: saved, patient, flags, saved: true });
}

function setPatient(state, patient) {
  state.draft.patient_id = patient.id;
  state.draft.visit_type ??= VISIT_BY_KIND[patient.kind] ?? null;
  state.candidates = [];
  return advance(state, { withSummary: true });
}

function reset(state, text) {
  Object.assign(state, { mode: 'idle', draft: null, pending: null, confirmed: [], candidates: [], newName: null, newWard: null, rejected: false });
  return reply(state, text);
}

function answerQuestion(state, type, s) {
  if (type === 'followups') {
    const tomorrow = addDays(state.today, 1);
    const ids = new Set(state.visits.filter(v => v.follow_up_date === tomorrow).map(v => v.patient_id));
    state.patients.filter(p => p.followUpIn === 1).forEach(p => ids.add(p.id));
    const list = state.patients.filter(p => ids.has(p.id)).map(p => `${label(p)}, ward ${toHindiWords(p.ward)}`);
    return reply(state, list.length ? `Kal aapko jaana hai: ${list.join('; ')}.` : 'Kal koi follow-up nahi hai.');
  }
  if (type === 'month') {
    const month = state.visits.filter(v => v.date.slice(0, 7) === state.today.slice(0, 7));
    const counts = {};
    month.forEach(v => { const t = v.visit_type ?? 'anya'; counts[t] = (counts[t] ?? 0) + 1; });
    const parts = Object.entries(counts).map(([t, n]) => `${n} ${t}`);
    return reply(state, month.length ? `Is mahine: ${parts.join(', ')}, kul ${month.length}.` : 'Is mahine abhi koi visit save nahi hui.');
  }
  if (state.draft) return reply(state, 'Pehle ye visit poori karein, phir "refer kar diya" boliye.');
  const { found } = matchPatients(s, state.patients);
  const other = s.match(/\breferred ([a-z]{3,})/)?.[1];
  const unknown = !found.length && ((other && !NOT_A_PERSON.has(other)) || namesSomeoneElse(s, state.patients, state.patients));
  const open = unknown ? [] : [...state.visits].reverse().filter(v => v.flags.length && !v.referred && state.patients.some(p => p.id === v.patient_id) && (!found.length || found.some(p => p.id === v.patient_id)));
  // Two Sunitas waiting: ask, never choose.
  if (found.length > 1 && new Set(open.map(v => v.patient_id)).size > 1) return reply(state, 'Kis patient ka visit tha? Naam aur ward boliye.');
  const flagged = open[0];
  if (!flagged) return reply(state, 'Koi referral baaki nahi hai.');
  flagged.referred = true;
  const who = state.patients.find(p => p.id === flagged.patient_id);
  return reply(state, `Theek hai, ${label(who)}, ward ${toHindiWords(who.ward)} ka referral likh diya.`);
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
    if (!hasHealthInfo(fields)) return reset(state, 'Visit ki jaankari nahi mili. Patient ka naam aur kya kiya, boliye.');
    Object.assign(state, { draft: emptyDraft(), confirmed: [], pending: null });
    mergeFields(state.draft, fields);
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
    return reply(state, 'Ye naam list mein nahi mila. Patient ka naam dobara boliye, ya "cancel" boliye.');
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
    const changed = [...NUMERIC, 'follow_up_date'].some(f => fields[f] != null && fields[f] !== state.draft[f]) ||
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
      if (touched.length && !oddField(state.draft) && !bpIncomplete(state.draft)) {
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
      return oddField(state.draft) ? advance(state) : reply(state, withWarning(state, again()));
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
    if (dangerFlags(d, patientOf(state)).includes('bp_pregnancy')) {
      return reply(state, withWarning(state, 'BP zyada lag raha hai, isliye poora BP dobara naap kar boliye, ya "cancel" boliye.'));
    }
    Object.assign(d, { bp_systolic: null, bp_diastolic: null, bp_mentioned: false });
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
  const canContinue = draftOk && {
    pick: saved.candidates.length > 1, confirm_name: saved.candidates.length === 1, need_name: true,
    new_patient: saved.newName, new_ward: saved.newName, new_kind: saved.newName && saved.newWard,
    fix: known && NUMERIC.includes(saved.pending), readback: known && [null, 'bp', 'hb', 'weight_kg'].includes(saved.pending),
  }[saved.mode] && Object.hasOwn(MODES, saved.mode);
  return canContinue ? { ...fresh, ...saved, patients: kept.patients, visits } : kept;
}

export function handle(previous, utterance, ctx = {}) {
  const state = structuredClone(previous);
  state.today = ctx.today ?? new Date().toISOString().slice(0, 10);
  const s = normalise(utterance, ctx.lang);
  // Browsers report 0 (or nothing) when they have no confidence score, so only a real low score counts.
  const lowConfidence = ctx.confidence > 0 && ctx.confidence < MIN_CONFIDENCE;
  const tooShort = state.mode === 'idle' && !ctx.typed && String(utterance).trim().split(/\s+/).length < 3;
  if (!s || lowConfidence || (tooShort && !questionType(s))) {
    state.noise++;
    return reply(state, 'Awaaz saaf nahi aayi. Thoda paas se dobara boliye.');
  }
  state.noise = 0;
  if (state.mode !== 'idle' && isCancel(s)) return reset(state, 'Theek hai, ye visit hata di.');
  // A sentence carrying health data is a visit, even if it also contains a command phrase.
  const fields = extract(s, state.today);
  const asked = questionType(s);
  if (asked === 'referred') delete fields.visit_type; // "referred Rekha's baby" is not a visit
  const question = hasCareData(fields) ? null : asked;
  if (question) return answerQuestion(state, question, s);
  // Never let another patient's details land in the visit that is still open.
  const open = patientOf(state);
  const spokenWard = Number(s.match(/\bward (\d+)\b/)?.[1]);
  const newcomer = state.newName ? [{ id: null, name: state.newName, ward: state.mode === 'new_ward' ? spokenWard : state.newWard }] : [];
  const allowed = open ? [open] : { pick: state.candidates, confirm_name: state.candidates, new_patient: newcomer, new_ward: newcomer, new_kind: newcomer }[state.mode];
  if (allowed?.length && namesSomeoneElse(s, state.patients, allowed)) {
    const who = open ? label(open) : allowed[0].name;
    return reply(state, `Abhi ${who} ki visit khuli hai. Pehle ise poori karein, ya "cancel" boliye.`);
  }
  return MODES[state.mode](state, s);
}
