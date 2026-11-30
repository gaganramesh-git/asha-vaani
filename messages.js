// What the screen says. The spoken reply is a full sentence; the screen gets a short line with digits.
import { toSpeech as hi } from './devanagari.js';
import { WARNINGS, plausible, dangerFlags } from './rules.js';

const FIELD = { bp: 'बीपी', bp_systolic: 'बीपी', bp_diastolic: 'बीपी', hb: 'एच बी', weight_kg: 'वज़न', months_pregnant: 'महीना' };
const READBACK = { bp: 'बीपी सही है?', hb: 'एच बी सही है?', weight_kg: 'वज़न सही है?' };

// True when "pata nahi" would be refused because the half we do have is already a danger sign.
export function mustHaveFullBp(state, patient) {
  const field = state.pending;
  if (state.mode !== 'fix' || !field?.startsWith('bp_')) return false;
  return dangerFlags({ ...state.draft, [field]: null }, patient).includes('bp_pregnancy');
}

function fixText(state, patient) {
  const d = state.draft;
  const field = state.pending;
  if (d[field] != null && !plausible(field, d[field])) return `${FIELD[field]} ${d[field]} नहीं हो सकता। दोबारा बोलिए।`;
  if (field.startsWith('bp_')) {
    const needAll = mustHaveFullBp(state, patient);
    const known = field === 'bp_systolic' ? d.bp_diastolic : d.bp_systolic;
    if (needAll && known != null) return `${known} ज़्यादा है, इसलिए पूरा बीपी चाहिए। दोबारा नापकर बोलिए।`;
    if (d.unclear?.includes('bp')) return 'आज का सही बीपी कौन-सा है? पूरा बोलिए।';
    return `बीपी का ${field === 'bp_systolic' ? 'ऊपर' : 'नीचे'} वाला नंबर क्या था?`;
  }
  return `${FIELD[field]} का नंबर साफ़ नहीं था। सिर्फ़ नंबर बोलिए।`;
}

// [pattern in the engine's reply, screen text]
const FIXED = [
  [/^Visit ki jaankari nahi mili/, 'विज़िट की जानकारी नहीं मिली। मरीज़ का नाम और काम बोलिए।'],
  [/^Awaaz saaf nahi aayi/, 'आवाज़ साफ़ नहीं आई। पास से दोबारा बोलिए।'],
  [/visit hata di/, 'विज़िट रद्द हो गई।'],
  [/^Kya galat hai/, 'क्या गलत है? माइक दबाकर सिर्फ़ वही बोलिए।'],
  [/^Kaunsa number badalna/, 'कौन-सा नंबर बदलना है? जैसे “ऊपर वाला 150”'],
  [/^Kis patient ka visit tha\? Naam aur ward/, 'किसे रेफ़र किया? नाम और वार्ड बोलिए।'],
  [/^Kis patient ka visit/, 'किस मरीज़ की विज़िट थी? नाम बोलिए।'],
  [/^Patient ka naam dobara/, 'मरीज़ का नाम दोबारा बोलिए।'],
  [/^Ye naam list mein nahi/, 'यह नाम सूची में नहीं मिला। नाम दोबारा बोलिए।'],
  [/^Pehle ye visit poori/, 'पहले यह विज़िट पूरी करें, फिर “रेफ़र कर दिया” बोलिए।'],
  [/^Koi referral baaki nahi/, 'कोई रेफ़रल बाकी नहीं है।'],
  [/^Kal koi follow-up nahi/, 'कल कोई फ़ॉलोअप नहीं है।'],
  [/^Is mahine abhi koi visit/, 'इस महीने अभी कोई विज़िट सेव नहीं हुई।'],
];

/**
 * reply: the engine's spoken text. state: engine state after the sentence.
 * Anything not recognised is shown in full, so a message is never hidden.
 */
export function screenText(reply, state, { patient = null, saved = false, monthCount = 0, lang = 'hi' } = {}) {
  if (lang === 'en') return englishText(reply, state, { patient, saved, monthCount });
  if (saved) return `सेव हो गया। इस महीने ${monthCount} विज़िट।`;
  // The red banner already shows the danger warning.
  const text = Object.values(WARNINGS).reduce((t, warning) => t.replace(warning, ''), reply).trim() || reply;

  const known = FIXED.find(([pattern]) => pattern.test(text));
  if (known) return known[1];
  if (/ki visit khuli hai/.test(text)) {
    const name = patient?.name ?? state.candidates[0]?.name ?? state.newName ?? '';
    return `पहले ${hi(name)} की विज़िट पूरी करें, या रद्द करें।`;
  }
  const month = text.match(/^Is mahine: .*kul (\d+)\.$/);
  if (month) return `इस महीने कुल ${month[1]} विज़िट।`;
  if (/^Kal aapko jaana hai/.test(text)) return 'कल इन घरों में जाना है। सूची नीचे है।';
  if (/ka referral likh diya\.$/.test(text)) return 'रेफ़रल लिख दिया।';

  if (state.mode === 'fix') return fixText(state, patient);
  if (state.mode === 'readback') {
    if (text.startsWith('Haan ya nahi')) return 'हाँ या नहीं बोलिए।';
    if (text.endsWith('Sahi hai?')) return READBACK[state.pending] ?? 'क्या यह सही है?';
  }
  if (state.mode === 'pick') return `कौन सी ${hi(state.candidates[0].name.split(' ')[0])}?`;
  if (state.mode === 'confirm_name') return `क्या ${hi(state.candidates[0].name)} बोला?`;
  if (state.mode === 'new_ward') return `${hi(state.newName)} किस वार्ड में हैं?`;
  if (state.mode === 'new_kind') return `क्या ${hi(state.newName)} गर्भवती हैं?`;
  if (state.mode === 'new_patient') return `${hi(state.newName)} नया मरीज़ है। नया बनाऊँ?`;
  return hi(text);
}

// ---------- English ----------
export const EN = {
  fields: { bp: 'BP', bp_systolic: 'BP', bp_diastolic: 'BP', hb: 'Hb', weight_kg: 'Weight', months_pregnant: 'Month' },
  warnings: {
    bp_pregnancy: 'Warning: blood pressure is high. Refer to the ANM today.',
    severe_anaemia: 'Warning: severe anaemia. Refer to the ANM today.',
    low_birth_weight: 'Warning: the baby\'s weight is low. Refer to the ANM today.',
  },
  visits: { ANC: 'Pregnancy check (ANC)', PNC: 'After delivery (PNC)', newborn: 'Newborn', immunisation: 'Immunisation', TB: 'TB' },
  medicines: { iron: 'Iron', calcium: 'Calcium', ORS: 'ORS', paracetamol: 'Paracetamol', vaccine: 'Vaccine', tablet: 'Tablet' },
};

const FIXED_EN = [
  [/^Visit ki jaankari nahi mili/, 'No visit details heard. Say the patient\'s name and what was done.'],
  [/^Awaaz saaf nahi aayi/, 'I could not hear that clearly. Please say it again, closer.'],
  [/visit hata di/, 'Visit cancelled.'],
  [/^Kya galat hai/, 'What is wrong? Press the mic and say only that.'],
  [/^Kaunsa number badalna/, 'Which number should change? For example, “upper 150”.'],
  [/^Kis patient ka visit tha\? Naam aur ward/, 'Who was referred? Say the name and ward.'],
  [/^Kis patient ka visit/, 'Which patient was this visit for? Say the name.'],
  [/^Patient ka naam dobara/, 'Say the patient\'s name again.'],
  [/^Ye naam list mein nahi/, 'That name is not on the list. Say it again, or cancel.'],
  [/^Pehle ye visit poori/, 'Finish this visit first, then say “I referred her”.'],
  [/^Koi referral baaki nahi/, 'No referrals are pending.'],
  [/^Kal koi follow-up nahi/, 'No follow-ups tomorrow.'],
  [/^Is mahine abhi koi visit/, 'No visits saved this month yet.'],
];

function englishFix(state, patient) {
  const d = state.draft;
  const field = state.pending;
  const name = EN.fields[field];
  if (d[field] != null && !plausible(field, d[field])) return `${name} ${d[field]} is not possible. Please say it again.`;
  if (field.startsWith('bp_')) {
    const known = field === 'bp_systolic' ? d.bp_diastolic : d.bp_systolic;
    if (mustHaveFullBp(state, patient) && known != null) return `${known} is high, so the full BP is needed. Measure again and say it.`;
    if (d.unclear?.includes('bp')) return 'Which BP is today\'s? Say the full BP.';
    return `What was the ${field === 'bp_systolic' ? 'upper' : 'lower'} BP number?`;
  }
  return `The ${name} number was not clear. Say only the number.`;
}

function englishText(reply, state, { patient, saved, monthCount }) {
  if (saved) return `Saved. ${monthCount} ${monthCount === 1 ? 'visit' : 'visits'} this month.`;
  const text = Object.values(WARNINGS).reduce((t, warning) => t.replace(warning, ''), reply).trim() || reply;
  const known = FIXED_EN.find(([pattern]) => pattern.test(text));
  if (known) return known[1];
  if (/ki visit khuli hai/.test(text)) return `Finish ${patient?.name ?? state.candidates[0]?.name ?? state.newName}'s visit first, or cancel it.`;
  const month = text.match(/^Is mahine: .*kul (\d+)\.$/);
  if (month) return `${month[1]} ${month[1] === '1' ? 'visit' : 'visits'} this month.`;
  if (/^Kal aapko jaana hai/.test(text)) return 'Tomorrow\'s visits are listed below.';
  if (/ka referral likh diya\.$/.test(text)) return 'Referral noted.';
  if (state.mode === 'fix') return englishFix(state, patient);
  if (state.mode === 'readback') {
    if (text.startsWith('Haan ya nahi')) return 'Please say yes or no.';
    if (text.endsWith('Sahi hai?')) return state.pending ? `Is the ${{ bp: 'BP', hb: 'Hb', weight_kg: 'weight' }[state.pending]} correct?` : 'Is this correct?';
  }
  if (state.mode === 'pick') return `Which ${state.candidates[0].name.split(' ')[0]}?`;
  if (state.mode === 'confirm_name') return `Did you say ${state.candidates[0].name}?`;
  if (state.mode === 'new_ward') return `Which ward is ${state.newName} in?`;
  if (state.mode === 'new_kind') return `Is ${state.newName} pregnant?`;
  if (state.mode === 'new_patient') return `${state.newName} is a new patient. Add them?`;
  return text;
}

// What is said aloud in English. Numbers are always spoken before she is asked to confirm them.
export function spokenEnglish(reply, state, { patient = null, saved = false, monthCount = 0, show = {}, names = [] } = {}) {
  const parts = Object.entries(WARNINGS).filter(([, warning]) => reply.includes(warning)).map(([flag]) => EN.warnings[flag]);
  const d = state.draft;
  const readback = state.mode === 'readback' && reply.endsWith('Sahi hai?');
  if (readback && d) {
    if (patient && reply.includes(`${patient.name}`) && /, ward /.test(reply)) {
      parts.push(`${patient.name}${patient.kind === 'newborn' ? '\'s baby' : ''}, ward ${patient.ward}.`);
      if (d.months_pregnant != null) parts.push(`${d.months_pregnant} months.`);
      if (d.medicines.length) parts.push(`${d.medicines.map(m => EN.medicines[m] ?? m).join(', ')} given.`);
      if (d.follow_up_date) parts.push(`Next check-up ${new Date(`${d.follow_up_date}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}.`);
    }
    if (state.pending === 'bp') parts.push(`BP ${d.bp_systolic} over ${d.bp_diastolic}.`);
    if (state.pending === 'hb') parts.push(`Hb ${d.hb}.`);
    if (state.pending === 'weight_kg') parts.push(`Weight ${d.weight_kg} kilos.`);
    parts.push('Is that correct?');
    return parts.join(' ');
  }
  if (state.mode === 'pick' && / wali .*\?$/.test(reply)) {
    return [...parts, `Which ${state.candidates[0].name.split(' ')[0]}: ${state.candidates.map(p => `ward ${p.ward}`).join(' or ')}?`].join(' ');
  }
  if (reply.startsWith('Kal aapko jaana hai') && names.length) return `Tomorrow: ${names.join('; ')}.`;
  const line = englishText(reply, state, { patient, saved, monthCount });
  // After a save the warning comes last, as it does in Hindi.
  return (saved ? [line, ...parts] : [...parts, line]).join(' ');
}
