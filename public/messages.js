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
    if (d.unclear?.includes('bp')) return 'दो अलग बीपी सुने। सही वाला पूरा बीपी बोलिए।';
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
export function screenText(reply, state, { patient = null, saved = false, monthCount = 0 } = {}) {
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
  if (state.mode === 'new_patient') return `${hi(state.newName)} नया मरीज़ है। नया बनाऊँ?`;
  return hi(text);
}
