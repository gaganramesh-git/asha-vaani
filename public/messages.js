// What the screen says. The spoken reply is a full sentence; the screen gets a short line with digits.
import { toSpeech as hi, inScript } from './script.js';
import { plausible } from './rules.js';
import { WARNINGS, WARNINGS_EN, WARNINGS_KN, SYMPTOMS, dangerFlags, symptomWords } from './symptoms.js';

const FIELD = { bp: 'बीपी', bp_systolic: 'बीपी', bp_diastolic: 'बीपी', hb: 'एच बी', weight_kg: 'वज़न', months_pregnant: 'महीना' };
const READBACK = { bp: 'बीपी सही है?', hb: 'एच बी सही है?', weight_kg: 'वज़न सही है?', all: 'क्या ये नंबर सही हैं?' };

// "22" heard for a newborn's 2.2 kg (matches NEWBORN_MAX_KG in core.js).
const babyTooHeavy = (state, patient) => state.pending === 'weight_kg' && state.draft?.weight_kg > 8 &&
  (patient?.kind === 'newborn' || state.draft?.visit_type === 'newborn');

// A pregnant woman of 2.8 kg: it is her baby's weight, or a mishearing (matches PREGNANT_MIN_KG in core.js).
const motherTooLight = (state, patient) => state.pending === 'weight_kg' && ['pregnant', 'mother'].includes(patient?.kind) && state.draft?.weight_kg != null && state.draft.weight_kg < 25;

// True when "pata nahi" would be refused because the half we do have is already a danger sign.
export function mustHaveFullBp(state, patient) {
  const field = state.pending;
  if (state.mode !== 'fix' || !field?.startsWith('bp_')) return false;
  return dangerFlags({ ...state.draft, [field]: null }, patient).some(f => f.startsWith('bp_'));
}

function fixText(state, patient) {
  const d = state.draft;
  const field = state.pending;
  if (d[field] != null && !plausible(field, d[field])) return `${FIELD[field]} ${d[field]} नहीं हो सकता। दोबारा बोलिए।`;
  if (babyTooHeavy(state, patient)) return `बच्चे का वज़न ${d.weight_kg} किलो नहीं हो सकता। दोबारा बोलिए।`;
  if (motherTooLight(state, patient)) return `वज़न ${d.weight_kg} किलो नहीं हो सकता। बच्चे का है तो रद्द करके “बच्चे का वज़न” बोलिए।`;
  if (field.startsWith('bp_')) {
    const needAll = mustHaveFullBp(state, patient);
    const known = field === 'bp_systolic' ? d.bp_diastolic : d.bp_systolic;
    if (needAll && known != null) return `${known} ज़्यादा है, इसलिए पूरा बीपी चाहिए। दोबारा नापकर बोलिए।`;
    if (d.unclear?.includes('bp')) return 'आज का सही बीपी कौन-सा है? पूरा बोलिए।';
    return `बीपी का ${field === 'bp_systolic' ? 'ऊपर' : 'नीचे'} वाला नंबर क्या था?`;
  }
  return `${FIELD[field]} का नंबर साफ़ नहीं था। सिर्फ़ नंबर बोलिए।`;
}

// The mother named in "Meena ka baby naya patient hai".
const motherOf = state => state.patients.find(p => p.id === state.mother) ?? { name: '', ward: '' };

// [pattern in the engine's reply, screen text]
const FIXED = [
  [/^Aise boliye/, 'ऐसे बोलिए: “पूजा का बीपी 120 बाय 80, आयरन दी, अगली विज़िट 2 हफ्ते बाद”। या पूछिए: “कल किसके घर जाना है”, “मेरी रिपोर्ट दिखाओ”।'],
  [/^Maa aur bachche ki visit alag/, 'माँ और बच्चे की विज़िट अलग-अलग बोलिए। पहले एक की बात बोलिए।'],
  [/Neeche wala number upar wale se kam/, 'नीचे वाला नंबर ऊपर वाले से कम होना चाहिए। पूरा बीपी दोबारा बोलिए।'],
  [/^Agla visit .* ko likh diya/, 'अगली विज़िट की तारीख लिख दी।'],
  [/date nahi rakhi/, 'ठीक है, तारीख नहीं लिखी।'],
  [/khatra nahi dikha/, 'किसी मरीज़ में खतरे का लक्षण नहीं मिला।'],
  [/^Kya lakshan ya bimari/, 'क्या लक्षण या बीमारी है? जैसे बुखार, चक्कर, कमज़ोरी, फीकी त्वचा।'],
  [/^Theek hai, refer nahi likha/, 'ठीक है, रेफ़रल नहीं लिखा।'],
  [/Neeche se ANM ko message/, 'रेफ़रल लिख दिया। नीचे व्हाट्सऐप से एएनएम को भेजिए।'],
  [/^Visit mein kya kiya/, 'विज़िट में क्या किया? बोलिए।'],
  [/BP liya tha\?/, 'बीपी लिया था? नंबर बोलिए, या “नहीं लिया” बोलिए।'],
  [/vajan liya tha\?/, 'बच्चे का वज़न लिया था? किलो में बोलिए, या “नहीं लिया” बोलिए।'],
  [/^Koi visit baaki nahi/, 'कोई विज़िट बाकी नहीं है।'],
  [/ko ANM ne dekh liya/, 'एएनएम ने देख लिया, लिख दिया।'],
  [/ka refer nahi hua hai/, 'पहले रेफ़र करें, फिर “एएनएम ने देख लिया” बोलिए।'],
  [/^Visit ki jaankari nahi mili/, 'विज़िट की जानकारी नहीं मिली। मरीज़ का नाम और काम बोलिए।'],
  [/^Awaaz saaf nahi aayi/, 'आवाज़ साफ़ नहीं आई। पास से दोबारा बोलिए।'],
  [/visit hata di/, 'विज़िट रद्द हो गई।'],
  [/kuch nahi badla/, 'कुछ नहीं बदला। पहले वाली एंट्री वैसी ही है।'],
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
const REFER_ASK = { hi: 'एएनएम को रेफ़र करें?', en: 'Refer to the ANM?', kn: 'ಎಎನ್‌ಎಂಗೆ ರೆಫರ್ ಮಾಡಲೇ?' };
export function screenText(reply, state, opts = {}) {
  const line = screenLine(reply, state, opts);
  return opts.saved && opts.show?.refer ? `${line}\n${REFER_ASK[opts.lang ?? 'hi']}` : line;
}
function screenLine(reply, state, { patient = null, saved = false, monthCount = 0, lang = 'hi', show = {}, suggest = show.suggest } = {}) {
  if (lang === 'en') return englishText(reply, state, { patient, saved, monthCount, suggest, changed: show.changed });
  if (lang === 'kn') return kannadaText(reply, state, { patient, saved, monthCount, suggest, changed: show.changed });
  if (show.changed) return 'बदल दिया।';
  if (saved) return `सेव हो गया। इस महीने ${monthCount} विज़िट।${suggest ? `\nअगली विज़िट ${dayMonth(suggest, 'hi')} को रखें?` : ''}`;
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
  const report = reportLine(text, 'hi');
  if (report) return report;
  if (text.startsWith('Zyada khatra: ')) return riskList(text, 'hi');
  if (/^(Aaj ho|Ho) chuki visit \d/.test(text)) return doneList(text, 'hi');
  if (/^(Refer baaki|ANM ka dekhna baaki)/.test(text)) return referralList(text, 'hi');
  const lateHi = text.match(/^Baaki visit: (.*)\.$/);
  if (lateHi) return `बाकी विज़िट: ${lateList(lateHi[1], 'hi')}`;
  if (/^Kal aapko jaana hai/.test(text)) return 'कल इन घरों में जाना है। सूची नीचे है।';
  if (/ka referral likh diya\.$/.test(text)) return 'रेफ़रल लिख दिया।';

  if (state.mode === 'need_info') return `${hi(text.split('. ')[0])}। विज़िट में क्या किया?`;
  if (state.mode === 'fix') return fixText(state, patient);
  if (state.mode === 'readback') {
    if (text.startsWith('Haan ya nahi')) return 'हाँ या नहीं बोलिए।';
    if (text.endsWith('Sahi hai?')) return READBACK[state.pending] ?? 'क्या यह सही है?';
  }
  if (state.mode === 'pick') return `कौन सी ${hi(state.candidates[0].name.split(' ')[0])}?`;
  if (state.mode === 'confirm_name') return `क्या ${hi(state.candidates[0].name)} बोला?`;
  if (state.mode === 'new_mother') return `यह ${hi(motherOf(state).name)} की अपनी विज़िट है, बच्चे की नहीं। उन्हें नया मरीज़ बनाऊँ? (वार्ड ${motherOf(state).ward})`;
  if (state.mode === 'new_baby') return `${hi(motherOf(state).name)} का बच्चा (वार्ड ${motherOf(state).ward}) नया मरीज़ है। नया बनाऊँ?`;
  if (state.mode === 'new_ward') return `${hi(state.newName)} किस वार्ड में हैं?`;
  if (state.mode === 'new_kind') return `क्या ${hi(state.newName)} गर्भवती हैं?`;
  if (state.mode === 'new_patient') return `${hi(state.newName)} नया मरीज़ है। नया बनाऊँ?`;
  return hi(text);
}

// A patient's name, "Rekha Kumari ka baby" included, in the letters of the screen's language.
const kn = name => inScript(name, 'kn');
function shownName(name, lang) {
  if (lang === 'hi') return hi(name);
  const own = name.replace(/ ka baby$/, ''), baby = own !== name;
  return lang === 'kn' ? `${kn(own)}${baby ? ' ಅವರ ಮಗು' : ''}` : `${own}${baby ? "'s baby" : ''}`;
}

// "Meena, ward 4, 3 din late; Pooja Yadav, ward 1, aaj" in the screen's language.
function lateList(list, lang) {
  return list.split('; ').map(item => {
    const [name, ward, when] = item.split(', ');
    const n = Number(when.match(/\d+/)?.[0]);
    const late = { hi: [`${n} दिन देर`, 'आज'], en: [`${n} ${n === 1 ? 'day' : 'days'} late`, 'due today'], kn: [`${n} ದಿನ ತಡ`, 'ಇಂದು'] }[lang];
    return `${shownName(name, lang)} (${lang === 'hi' ? 'वार्ड' : lang === 'kn' ? 'ವಾರ್ಡ್' : 'ward'} ${ward.replace('ward ', '')}, ${n ? late[0] : late[1]})`;
  }).join('; ');
}

// The WhatsApp or SMS text for the ANM: who, which ward, what was found, and when. Nothing to refer: null.
export const DANGER_WORDS = {
  bp_pregnancy: { en: 'high BP in pregnancy', hi: 'गर्भावस्था में बीपी ज़्यादा', kn: 'ಗರ್ಭಾವಸ್ಥೆಯಲ್ಲಿ ಬಿಪಿ ಹೆಚ್ಚು' },
  severe_anaemia: { en: 'severe anaemia', hi: 'खून की बहुत कमी', kn: 'ತೀವ್ರ ರಕ್ತಹೀನತೆ' },
  low_birth_weight: { en: 'low birth weight', hi: 'बच्चे का वज़न कम', kn: 'ಮಗುವಿನ ತೂಕ ಕಡಿಮೆ' },
  bp_postnatal: { en: 'high BP after delivery', hi: 'प्रसव के बाद बीपी ज़्यादा', kn: 'ಹೆರಿಗೆಯ ನಂತರ ಬಿಪಿ ಹೆಚ್ಚು' },
  ...SYMPTOMS,
};
export function referralMessage(visit, patient, lang = 'en') {
  if (!(visit?.flags?.length || visit?.symptoms?.length) || !patient) return null;
  const word = (h, e, k) => ({ hi: h, en: e, kn: k }[lang]);
  const date = dayMonth(visit.date, lang);
  const readings = [
    visit.bp_systolic != null ? `${word('बीपी', 'BP', 'ಬಿಪಿ')} ${visit.bp_systolic}/${visit.bp_diastolic ?? '?'}` : null,
    visit.hb != null ? `${word('एचबी', 'Hb', 'ಎಚ್‌ಬಿ')} ${visit.hb}` : null,
    visit.weight_kg != null ? `${word('वज़न', 'Weight', 'ತೂಕ')} ${visit.weight_kg} ${word('किलो', 'kg', 'ಕೆಜಿ')}` : null,
  ].filter(Boolean).join(', ');
  const danger = visit.flags.map(f => DANGER_WORDS[f]?.[lang] ?? f).join(', ');
  const others = symptomWords((visit.symptoms ?? []).filter(x => !visit.flags.includes(x)), lang);
  const found = [danger && `${word('खतरा', 'Danger sign', 'ಅಪಾಯ')}: ${danger}`, others && `${word('लक्षण', 'Symptoms', 'ಲಕ್ಷಣಗಳು')}: ${others}`].filter(Boolean).join('. ');
  const baby = patient.kind === 'newborn';
  if (lang === 'hi') return `आशा वाणी रेफ़रल: ${hi(patient.name)}${baby ? ' का बच्चा' : ''}, वार्ड ${patient.ward}. ${date}${readings ? `: ${readings}` : ''}. ${found}. कृपया आज ही देखें।`;
  if (lang === 'kn') return `ಆಶಾ ವಾಣಿ ರೆಫರಲ್: ${kn(patient.name)}${baby ? ' ಅವರ ಮಗು' : ''}, ವಾರ್ಡ್ ${patient.ward}. ${date}${readings ? `: ${readings}` : ''}. ${found}. ದಯವಿಟ್ಟು ಇಂದೇ ನೋಡಿ.`;
  return `ASHA Vaani referral: ${patient.name}${baby ? '\'s baby' : ''}, ward ${patient.ward}. ${date}${readings ? `: ${readings}` : ''}. ${found}. Please see her today.`;
}


const dayMonth = (iso, lang) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(`${lang}-IN`, { day: 'numeric', month: 'long', timeZone: 'UTC' });

// "Is mahine ki report taiyaar hai: 4 visit, 2 khatre, 1 refer, ANM ne 1 dekhe."
function reportLine(text, lang) {
  const m = text.match(/^Is mahine ki report taiyaar hai: (\d+) visit, (\d+) khatre, (\d+) refer, ANM ne (\d+) dekhe/);
  if (!m) return null;
  const [, total, danger, referred, seen] = m;
  if (lang === 'hi') return `महीने की रिपोर्ट तैयार है: ${total} विज़िट, ${danger} खतरे, ${referred} रेफ़र, एएनएम ने ${seen} देखे।`;
  if (lang === 'kn') return `ತಿಂಗಳ ವರದಿ ಸಿದ್ಧವಾಗಿದೆ: ${total} ಭೇಟಿ, ${danger} ಅಪಾಯ, ${referred} ರೆಫರ್, ಎಎನ್‌ಎಂ ನೋಡಿದ್ದು ${seen}.`;
  return `Your monthly report is ready: ${total} ${total === '1' ? 'visit' : 'visits'}, ${danger} ${danger === '1' ? 'danger sign' : 'danger signs'}, ${referred} referred, ${seen} seen by the ANM.`;
}

// "Zyada khatra: Pooja Yadav, ward 1, BP 150/95, refer baaki; ..." in the screen's language.
function riskList(text, lang) {
  const status = { 'refer baaki': { hi: 'रेफ़र करना बाकी', en: 'still to refer', kn: 'ರೆಫರ್ ಬಾಕಿ' }, 'ANM baaki': { hi: 'एएनएम का देखना बाकी', en: 'waiting for the ANM', kn: 'ಎಎನ್‌ಎಂ ನೋಡುವುದು ಬಾಕಿ' }, 'ANM ne dekha': { hi: 'एएनएम ने देखा', en: 'ANM saw her', kn: 'ಎಎನ್‌ಎಂ ನೋಡಿದರು' } };
  const items = text.replace('Zyada khatra: ', '').replace(/\.$/, '').split('; ').map(item => {
    const [name, ward, reading, step] = item.split(', ');
    const shown = shownName(name, lang);
    return `${shown} (${{ hi: 'वार्ड', en: 'ward', kn: 'ವಾರ್ಡ್' }[lang]} ${ward.replace('ward ', '')}): ${reading.split(' + ').map(r => Object.values(SYMPTOMS).find(x => x.roman === r)?.[lang] ?? (lang === 'en' ? r : inScript(r.replace('kilo', 'kg'), lang))).join(' + ').replace('kilo', { hi: 'किलो', en: 'kg', kn: 'ಕೆಜಿ' }[lang]).replace('BP', { hi: 'बीपी', en: 'BP', kn: 'ಬಿಪಿ' }[lang])}, ${status[step][lang]}`;
  });
  return `${{ hi: 'ज़्यादा खतरा', en: 'High risk', kn: 'ಹೆಚ್ಚು ಅಪಾಯ' }[lang]}: ${items.join('; ')}`;
}

// "Ho chuki visit 7: Pooja Yadav, ward 1; ..." in the screen's language.
function doneList(text, lang) {
  const [, today, count, names] = text.match(/^(Aaj ho|Ho) chuki visit (\d+)(?:: (.*))?\.$/);
  const title = { hi: ['हो चुकी विज़िट', 'आज हो चुकी विज़िट'], en: ['Visits done', 'Visits done today'], kn: ['ಮುಗಿದ ಭೇಟಿಗಳು', 'ಇಂದು ಮುಗಿದ ಭೇಟಿಗಳು'] }[lang][today === 'Aaj ho' ? 1 : 0];
  const list = names?.split('; ').map(item => {
    const [name, ward] = item.split(', ');
    return `${shownName(name, lang)} (${{ hi: 'वार्ड', en: 'ward', kn: 'ವಾರ್ಡ್' }[lang]} ${ward.replace('ward ', '')})`;
  }).join('; ');
  return `${title}: ${count}${lang === 'hi' ? '।' : '.'}${list ? ` ${list}` : ''}`;
}

// "Refer baaki: Pooja Yadav, ward 1. ANM ka dekhna baaki: Rekha Kumari ka baby, ward 2." in the screen's language.
function referralList(text, lang) {
  const part = re => text.match(re)?.[1]?.split('; ').map(item => {
    const [name, ward] = item.split(', ');
    const shown = shownName(name, lang);
    return `${shown} (${{ hi: 'वार्ड', en: 'ward', kn: 'ವಾರ್ಡ್' }[lang]} ${ward.replace('ward ', '')})`;
  }).join('; ');
  const refer = part(/Refer baaki: ([^.]*)\./), see = part(/ANM ka dekhna baaki: ([^.]*)\./);
  const words = { hi: ['रेफ़र करना बाकी', 'एएनएम का देखना बाकी'], en: ['Still to refer', 'Waiting for the ANM'], kn: ['ರೆಫರ್ ಬಾಕಿ', 'ಎಎನ್‌ಎಂ ನೋಡುವುದು ಬಾಕಿ'] }[lang];
  return [refer ? `${words[0]}: ${refer}.` : '', see ? `${words[1]}: ${see}.` : ''].filter(Boolean).join(' ');
}

// ---------- English ----------
export const EN = {
  fields: { bp: 'BP', bp_systolic: 'BP', bp_diastolic: 'BP', hb: 'Hb', weight_kg: 'Weight', months_pregnant: 'Month' },
  warnings: {
    bp_pregnancy: 'Warning: blood pressure is high. Refer to the ANM today.',
    severe_anaemia: 'Warning: severe anaemia. Refer to the ANM today.',
    low_birth_weight: 'Warning: the baby\'s weight is low. Refer to the ANM today.',
    ...WARNINGS_EN,
  },
  visits: { ANC: 'Pregnancy check (ANC)', PNC: 'After delivery (PNC)', newborn: 'Newborn', immunisation: 'Immunisation', TB: 'TB' },
  medicines: { iron: 'Iron', calcium: 'Calcium', ORS: 'ORS', paracetamol: 'Paracetamol', vaccine: 'Vaccine', tablet: 'Tablet' },
};

const FIXED_EN = [
  [/^Aise boliye/, 'Say a visit like this: “Pooja BP 120 by 80, gave iron, next visit in 2 weeks”. Or ask: “who do I visit tomorrow”, “show my report”.'],
  [/^Maa aur bachche ki visit alag/, 'Say the mother\'s visit and the baby\'s visit separately, one at a time.'],
  [/Neeche wala number upar wale se kam/, 'The lower number must be less than the upper one. Say the full BP again.'],
  [/^Agla visit .* ko likh diya/, 'The next visit date is set.'],
  [/date nahi rakhi/, 'Okay, no date set.'],
  [/khatra nahi dikha/, 'No danger signs recorded.'],
  [/^Kya lakshan ya bimari/, 'What symptoms or disease? For example: fever, dizziness, weakness, pale skin.'],
  [/^Theek hai, refer nahi likha/, 'Okay, no referral noted.'],
  [/Neeche se ANM ko message/, 'Referral noted. Send it to the ANM on WhatsApp below.'],
  [/^Visit mein kya kiya/, 'What was done? Say it now.'],
  [/BP liya tha\?/, 'Was BP taken? Say the numbers, or say “not taken”.'],
  [/vajan liya tha\?/, 'Was the baby weighed? Say the weight in kilos, or say “not taken”.'],
  [/^Koi visit baaki nahi/, 'No visits are overdue.'],
  [/ko ANM ne dekh liya/, 'Noted: the ANM has seen her.'],
  [/ka refer nahi hua hai/, 'She has not been referred yet. Refer her first.'],
  [/^Visit ki jaankari nahi mili/, 'No visit details heard. Say the patient\'s name and what was done.'],
  [/^Awaaz saaf nahi aayi/, 'I could not hear that clearly. Please say it again, closer.'],
  [/visit hata di/, 'Visit cancelled.'],
  [/kuch nahi badla/, 'Nothing changed. The saved visit stays as it was.'],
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
  if (motherTooLight(state, patient)) return `${d.weight_kg} kg is not possible for the mother. Say it again, or cancel and say “baby's weight”.`;
  if (babyTooHeavy(state, patient)) return `${d.weight_kg} kg is not possible for a baby. Please say the weight again.`;
  if (field.startsWith('bp_')) {
    const known = field === 'bp_systolic' ? d.bp_diastolic : d.bp_systolic;
    if (mustHaveFullBp(state, patient) && known != null) return `${known} is high, so the full BP is needed. Measure again and say it.`;
    if (d.unclear?.includes('bp')) return 'Which BP is today\'s? Say the full BP.';
    return `What was the ${field === 'bp_systolic' ? 'upper' : 'lower'} BP number?`;
  }
  return `The ${name} number was not clear. Say only the number.`;
}

function englishText(reply, state, { patient, saved, monthCount, suggest, changed }) {
  if (changed) return 'Changed.';
  if (saved) return `Saved. ${monthCount} ${monthCount === 1 ? 'visit' : 'visits'} this month.${suggest ? `\nSuggested next visit: ${dayMonth(suggest, 'en')}. Set it?` : ''}`;
  const text = Object.values(WARNINGS).reduce((t, warning) => t.replace(warning, ''), reply).trim() || reply;
  const known = FIXED_EN.find(([pattern]) => pattern.test(text));
  if (known) return known[1];
  if (/ki visit khuli hai/.test(text)) return `Finish ${patient?.name ?? state.candidates[0]?.name ?? state.newName}'s visit first, or cancel it.`;
  const month = text.match(/^Is mahine: .*kul (\d+)\.$/);
  if (month) return `${month[1]} ${month[1] === '1' ? 'visit' : 'visits'} this month.`;
  const report = reportLine(text, 'en');
  if (report) return report;
  if (text.startsWith('Zyada khatra: ')) return riskList(text, 'en');
  if (/^(Aaj ho|Ho) chuki visit \d/.test(text)) return doneList(text, 'en');
  if (/^(Refer baaki|ANM ka dekhna baaki)/.test(text)) return referralList(text, 'en');
  const lateEn = text.match(/^Baaki visit: (.*)\.$/);
  if (lateEn) return `Overdue visits: ${lateList(lateEn[1], 'en')}`;
  if (/^Kal aapko jaana hai/.test(text)) return 'Tomorrow\'s visits are listed below.';
  if (/ka referral likh diya\.$/.test(text)) return 'Referral noted.';
  if (state.mode === 'need_info') return `${text.split('. ')[0].replace(' ka baby', '\'s baby')}. What was done? Say it now.`;
  if (state.mode === 'fix') return englishFix(state, patient);
  if (state.mode === 'readback') {
    if (text.startsWith('Haan ya nahi')) return 'Please say yes or no.';
    if (text.endsWith('Sahi hai?')) return state.pending === 'all' ? 'Are these numbers correct?' : state.pending ? `Is the ${{ bp: 'BP', hb: 'Hb', weight_kg: 'weight' }[state.pending]} correct?` : 'Is this correct?';
  }
  if (state.mode === 'pick') return `Which ${state.candidates[0].name.split(' ')[0]}?`;
  if (state.mode === 'confirm_name') return `Did you say ${state.candidates[0].name}?`;
  if (state.mode === 'new_mother') return `This is ${motherOf(state).name}'s own visit, not the baby's. Add her as a patient? (ward ${motherOf(state).ward})`;
  if (state.mode === 'new_baby') return `${motherOf(state).name}'s baby (ward ${motherOf(state).ward}) is a new patient. Add the baby?`;
  if (state.mode === 'new_ward') return `Which ward is ${state.newName} in?`;
  if (state.mode === 'new_kind') return `Is ${state.newName} pregnant?`;
  if (state.mode === 'new_patient') return `${state.newName} is a new patient. Add them?`;
  return text;
}

// What is said aloud in English. Numbers are always spoken before she is asked to confirm them.
export function spokenEnglish(reply, state, { patient = null, saved = false, monthCount = 0, show = {}, names = [], suggest = show.suggest } = {}) {
  const parts = Object.entries(WARNINGS).filter(([, warning]) => reply.includes(warning)).map(([flag]) => EN.warnings[flag]);
  const d = state.draft;
  const readback = state.mode === 'readback' && reply.endsWith('Sahi hai?');
  const asked = state.pending === 'all' ? state.group : [state.pending];
  if (d && (readback || (state.mode === 'ask_missing' && /liya tha\?/.test(reply)))) {
    if (patient && reply.includes(`${patient.name}`) && /, ward /.test(reply)) {
      parts.push(`${patient.name}${patient.kind === 'newborn' ? '\'s baby' : ''}, ward ${patient.ward}.`);
      if (d.months_pregnant != null) parts.push(`${d.months_pregnant} months.`);
      if (d.medicines.length) parts.push(`${d.medicines.map(m => EN.medicines[m] ?? m).join(', ')} given.`);
      if (d.symptoms?.length) parts.push(`Symptoms: ${symptomWords(d.symptoms, 'en')}.`);
      if (d.date_unclear) parts.push('The next visit date was not clear.');
      if (d.follow_up_date) parts.push(`Next check-up ${new Date(`${d.follow_up_date}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}.`);
    }
    if (!readback) return [...parts, englishText(reply, state, { patient })].join(' ');
    if (asked.includes('bp')) parts.push(`BP ${d.bp_systolic} over ${d.bp_diastolic}.`);
    if (asked.includes('hb')) parts.push(`Hb ${d.hb}.`);
    if (asked.includes('weight_kg')) parts.push(`Weight ${d.weight_kg} kilos.`);
    parts.push(state.pending === 'all' ? 'Are these correct?' : 'Is that correct?');
    return parts.join(' ');
  }
  if (state.mode === 'pick' && / wali .*\?$/.test(reply)) {
    return [...parts, `Which ${state.candidates[0].name.split(' ')[0]}: ${state.candidates.map(p => `ward ${p.ward}`).join(' or ')}?`].join(' ');
  }
  if (reply.startsWith('Kal aapko jaana hai') && names.length) return `Tomorrow: ${names.join('; ')}.`;
  const line = englishText(reply, state, { patient, saved, monthCount, suggest, changed: show.changed });
  // After a save the warning comes last, as it does in Hindi.
  return (saved ? [line, ...parts, show.refer ? REFER_ASK.en : ''].filter(Boolean) : [...parts, line]).join(' ');
}

// ---------- Kannada (first draft: a native speaker checks every line, docs/finale-goal.md gate G9) ----------
export const KN = {
  fields: { bp: 'ಬಿಪಿ', bp_systolic: 'ಬಿಪಿ', bp_diastolic: 'ಬಿಪಿ', hb: 'ಎಚ್‌ಬಿ', weight_kg: 'ತೂಕ', months_pregnant: 'ತಿಂಗಳು' },
  warnings: {
    bp_pregnancy: 'ಎಚ್ಚರಿಕೆ: ಬಿಪಿ ಹೆಚ್ಚಾಗಿದೆ. ಇಂದೇ ಎಎನ್‌ಎಂ ಬಳಿ ಕಳುಹಿಸಿ.',
    severe_anaemia: 'ಎಚ್ಚರಿಕೆ: ತೀವ್ರ ರಕ್ತಹೀನತೆ. ಇಂದೇ ಎಎನ್‌ಎಂ ಬಳಿ ಕಳುಹಿಸಿ.',
    low_birth_weight: 'ಎಚ್ಚರಿಕೆ: ಮಗುವಿನ ತೂಕ ಕಡಿಮೆ. ಇಂದೇ ಎಎನ್‌ಎಂ ಬಳಿ ಕಳುಹಿಸಿ.',
    ...WARNINGS_KN,
  },
  visits: { ANC: 'ಗರ್ಭಿಣಿ ತಪಾಸಣೆ (ಎಎನ್‌ಸಿ)', PNC: 'ಹೆರಿಗೆಯ ನಂತರ (ಪಿಎನ್‌ಸಿ)', newborn: 'ನವಜಾತ ಶಿಶು', immunisation: 'ಲಸಿಕೆ ಭೇಟಿ', TB: 'ಟಿಬಿ' },
  medicines: { iron: 'ಐರನ್', calcium: 'ಕ್ಯಾಲ್ಸಿಯಂ', ORS: 'ORS', paracetamol: 'ಪ್ಯಾರಸಿಟಮಾಲ್', vaccine: 'ಲಸಿಕೆ', tablet: 'ಮಾತ್ರೆ' },
};

const FIXED_KN = [
  [/^Aise boliye/, 'ಹೀಗೆ ಹೇಳಿ: “ಪೂಜಾ ಬಿಪಿ 120 ಬೈ 80, ಐರನ್ ಕೊಟ್ಟೆ, 2 ವಾರದ ನಂತರ ಭೇಟಿ”. ಅಥವಾ ಕೇಳಿ: “ನಾಳೆ ಯಾರ ಮನೆಗೆ ಹೋಗಬೇಕು”, “ನನ್ನ ವರದಿ ತೋರಿಸು”.'],
  [/^Visit ki jaankari nahi mili/, 'ಭೇಟಿಯ ವಿವರ ಸಿಗಲಿಲ್ಲ. ರೋಗಿಯ ಹೆಸರು ಮತ್ತು ಏನು ಮಾಡಿದಿರಿ ಎಂದು ಹೇಳಿ.'],
  [/^Awaaz saaf nahi aayi/, 'ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ. ಹತ್ತಿರದಿಂದ ಮತ್ತೆ ಹೇಳಿ.'],
  [/visit hata di/, 'ಭೇಟಿ ರದ್ದಾಯಿತು.'],
  [/kuch nahi badla/, 'ಏನೂ ಬದಲಾಗಿಲ್ಲ. ಉಳಿಸಿದ ಭೇಟಿ ಹಾಗೆಯೇ ಇದೆ.'],
  [/^Kya galat hai/, 'ಏನು ತಪ್ಪು? ಅದನ್ನು ಮಾತ್ರ ಹೇಳಿ.'],
  [/^Kaunsa number badalna/, 'ಯಾವ ಸಂಖ್ಯೆ ಬದಲಾಗಬೇಕು? ಉದಾಹರಣೆ: “ಮೇಲಿನದು 150”.'],
  [/^Kis patient ka visit tha\? Naam aur ward/, 'ಯಾರನ್ನು ಕಳುಹಿಸಿದಿರಿ? ಹೆಸರು ಮತ್ತು ವಾರ್ಡ್ ಹೇಳಿ.'],
  [/^Kis patient ka visit/, 'ಯಾರ ಭೇಟಿ? ಹೆಸರು ಹೇಳಿ.'],
  [/^Patient ka naam dobara/, 'ರೋಗಿಯ ಹೆಸರನ್ನು ಮತ್ತೆ ಹೇಳಿ.'],
  [/^Ye naam list mein nahi/, 'ಈ ಹೆಸರು ಪಟ್ಟಿಯಲ್ಲಿ ಇಲ್ಲ. ಮತ್ತೆ ಹೇಳಿ, ಅಥವಾ ರದ್ದು ಮಾಡಿ.'],
  [/^Pehle ye visit poori/, 'ಮೊದಲು ಈ ಭೇಟಿ ಮುಗಿಸಿ.'],
  [/^Koi referral baaki nahi/, 'ಯಾವುದೇ ರೆಫರಲ್ ಬಾಕಿ ಇಲ್ಲ.'],
  [/^Kal koi follow-up nahi/, 'ನಾಳೆ ಯಾವುದೇ ಭೇಟಿ ಇಲ್ಲ.'],
  [/^Is mahine abhi koi visit/, 'ಈ ತಿಂಗಳು ಇನ್ನೂ ಯಾವುದೇ ಭೇಟಿ ಉಳಿಸಿಲ್ಲ.'],
  [/^Maa aur bachche ki visit alag/, 'ತಾಯಿ ಮತ್ತು ಮಗುವಿನ ಭೇಟಿಯನ್ನು ಬೇರೆ ಬೇರೆಯಾಗಿ ಹೇಳಿ. ಮೊದಲು ಒಬ್ಬರದು ಹೇಳಿ.'],
  [/Neeche wala number upar wale se kam/, 'ಕೆಳಗಿನ ಸಂಖ್ಯೆ ಮೇಲಿನ ಸಂಖ್ಯೆಗಿಂತ ಕಡಿಮೆ ಇರಬೇಕು. ಪೂರ್ಣ ಬಿಪಿ ಮತ್ತೆ ಹೇಳಿ.'],
  [/^Agla visit .* ko likh diya/, 'ಮುಂದಿನ ಭೇಟಿಯ ದಿನಾಂಕ ಬರೆಯಲಾಗಿದೆ.'],
  [/date nahi rakhi/, 'ಸರಿ, ದಿನಾಂಕ ಬರೆದಿಲ್ಲ.'],
  [/khatra nahi dikha/, 'ಯಾವ ರೋಗಿಯಲ್ಲೂ ಅಪಾಯದ ಲಕ್ಷಣ ಕಂಡಿಲ್ಲ.'],
  [/^Kya lakshan ya bimari/, 'ಯಾವ ಲಕ್ಷಣ ಅಥವಾ ಕಾಯಿಲೆ? ಉದಾಹರಣೆ: ಜ್ವರ, ತಲೆಸುತ್ತು, ಸುಸ್ತು, ಚರ್ಮ ಬಿಳಿಚಿದೆ.'],
  [/^Theek hai, refer nahi likha/, 'ಸರಿ, ರೆಫರಲ್ ಬರೆದಿಲ್ಲ.'],
  [/Neeche se ANM ko message/, 'ರೆಫರಲ್ ಬರೆಯಲಾಗಿದೆ. ಕೆಳಗಿನ ವಾಟ್ಸಾಪ್‌ನಿಂದ ಎಎನ್‌ಎಂಗೆ ಕಳುಹಿಸಿ.'],
  [/^Visit mein kya kiya/, 'ಭೇಟಿಯಲ್ಲಿ ಏನು ಮಾಡಿದಿರಿ? ಹೇಳಿ.'],
  [/BP liya tha\?/, 'ಬಿಪಿ ನೋಡಿದಿರಾ? ಸಂಖ್ಯೆ ಹೇಳಿ, ಇಲ್ಲವೇ “ತೆಗೆದುಕೊಂಡಿಲ್ಲ” ಎನ್ನಿ.'],
  [/vajan liya tha\?/, 'ಮಗುವಿನ ತೂಕ ನೋಡಿದಿರಾ? ಕೆಜಿಯಲ್ಲಿ ಹೇಳಿ, ಇಲ್ಲವೇ “ತೆಗೆದುಕೊಂಡಿಲ್ಲ” ಎನ್ನಿ.'],
  [/^Koi visit baaki nahi/, 'ಯಾವುದೇ ಭೇಟಿ ಬಾಕಿ ಇಲ್ಲ.'],
  [/ko ANM ne dekh liya/, 'ಎಎನ್‌ಎಂ ನೋಡಿದ್ದಾರೆ ಎಂದು ಬರೆಯಲಾಗಿದೆ.'],
  [/ka refer nahi hua hai/, 'ಇನ್ನೂ ರೆಫರ್ ಮಾಡಿಲ್ಲ. ಮೊದಲು ರೆಫರ್ ಮಾಡಿ.'],
  [/ka referral likh diya\.$/, 'ರೆಫರಲ್ ಬರೆಯಲಾಗಿದೆ.'],
];

function kannadaText(reply, state, { patient, saved, monthCount, suggest, changed }) {
  if (changed) return 'ಬದಲಾಯಿಸಲಾಗಿದೆ.';
  if (saved) return `ಉಳಿಸಲಾಗಿದೆ. ಈ ತಿಂಗಳು ${monthCount} ಭೇಟಿ.${suggest ? `\nಮುಂದಿನ ಭೇಟಿಯ ದಿನ: ${dayMonth(suggest, 'kn')}. ಬರೆಯಲೇ?` : ''}`;
  const text = Object.values(WARNINGS).reduce((t, warning) => t.replace(warning, ''), reply).trim() || reply;
  const known = FIXED_KN.find(([pattern]) => pattern.test(text));
  if (known) return known[1];
  if (/ki visit khuli hai/.test(text)) return `ಮೊದಲು ${kn(patient?.name ?? state.candidates[0]?.name ?? state.newName)} ಅವರ ಭೇಟಿ ಮುಗಿಸಿ, ಅಥವಾ ರದ್ದು ಮಾಡಿ.`;
  const month = text.match(/^Is mahine: .*kul (\d+)\.$/);
  if (month) return `ಈ ತಿಂಗಳು ಒಟ್ಟು ${month[1]} ಭೇಟಿ.`;
  const report = reportLine(text, 'kn');
  if (report) return report;
  if (text.startsWith('Zyada khatra: ')) return riskList(text, 'kn');
  if (/^(Aaj ho|Ho) chuki visit \d/.test(text)) return doneList(text, 'kn');
  if (/^(Refer baaki|ANM ka dekhna baaki)/.test(text)) return referralList(text, 'kn');
  const late = text.match(/^Baaki visit: (.*)\.$/);
  if (late) return `ಬಾಕಿ ಭೇಟಿಗಳು: ${lateList(late[1], 'kn')}`;
  if (/^Kal aapko jaana hai/.test(text)) return 'ನಾಳೆಯ ಭೇಟಿಗಳು ಕೆಳಗೆ ಇವೆ.';
  const d = state.draft;
  if (state.mode === 'need_info') return `${shownName(text.split('. ')[0], 'kn')}. ಭೇಟಿಯಲ್ಲಿ ಏನು ಮಾಡಿದಿರಿ?`;
  if (state.mode === 'fix') {
    const field = state.pending;
    if (d[field] != null && !plausible(field, d[field])) return `${KN.fields[field]} ${d[field]} ಸಾಧ್ಯವಿಲ್ಲ. ಮತ್ತೆ ಹೇಳಿ.`;
    if (motherTooLight(state, patient)) return `ತಾಯಿಯ ತೂಕ ${d.weight_kg} ಕೆಜಿ ಸಾಧ್ಯವಿಲ್ಲ. ಮತ್ತೆ ಹೇಳಿ, ಅಥವಾ ರದ್ದು ಮಾಡಿ “ಮಗುವಿನ ತೂಕ” ಎಂದು ಹೇಳಿ.`;
    if (babyTooHeavy(state, patient)) return `ಮಗುವಿನ ತೂಕ ${d.weight_kg} ಕೆಜಿ ಸಾಧ್ಯವಿಲ್ಲ. ಮತ್ತೆ ಹೇಳಿ.`;
    if (field.startsWith('bp_')) {
      const knownHalf = field === 'bp_systolic' ? d.bp_diastolic : d.bp_systolic;
      if (mustHaveFullBp(state, patient) && knownHalf != null) return `${knownHalf} ಹೆಚ್ಚಾಗಿದೆ, ಆದ್ದರಿಂದ ಪೂರ್ಣ ಬಿಪಿ ಬೇಕು. ಮತ್ತೆ ಅಳೆದು ಹೇಳಿ.`;
      if (d.unclear?.includes('bp')) return 'ಇಂದಿನ ಸರಿಯಾದ ಬಿಪಿ ಯಾವುದು? ಪೂರ್ಣ ಬಿಪಿ ಹೇಳಿ.';
      return `ಬಿಪಿಯ ${field === 'bp_systolic' ? 'ಮೇಲಿನ' : 'ಕೆಳಗಿನ'} ಸಂಖ್ಯೆ ಎಷ್ಟು?`;
    }
    return `${KN.fields[field]} ಸಂಖ್ಯೆ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ. ಸಂಖ್ಯೆ ಮಾತ್ರ ಹೇಳಿ.`;
  }
  if (state.mode === 'readback') {
    if (text.startsWith('Haan ya nahi')) return 'ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.';
    if (text.endsWith('Sahi hai?')) return state.pending === 'all' ? 'ಈ ಸಂಖ್ಯೆಗಳು ಸರಿಯೇ?' : state.pending ? `${KN.fields[state.pending]} ಸರಿಯೇ?` : 'ಇದು ಸರಿಯೇ?';
  }
  if (state.mode === 'pick') return `ಯಾವ ${kn(state.candidates[0].name.split(' ')[0])}? ${state.candidates.map(p => `ವಾರ್ಡ್ ${p.ward}`).join(' ಅಥವಾ ')}`;
  if (state.mode === 'confirm_name') return `${kn(state.candidates[0].name)} ಎಂದು ಹೇಳಿದಿರಾ?`;
  if (state.mode === 'new_patient') return `${kn(state.newName)} ಹೊಸ ರೋಗಿ. ಸೇರಿಸಲೇ?`;
  if (state.mode === 'new_mother') return `ಇದು ${kn(motherOf(state).name)} ಅವರ ಸ್ವಂತ ಭೇಟಿ, ಮಗುವಿನದಲ್ಲ. ಅವರನ್ನು ಹೊಸ ರೋಗಿಯಾಗಿ ಸೇರಿಸಲೇ? (ವಾರ್ಡ್ ${motherOf(state).ward})`;
  if (state.mode === 'new_baby') return `${kn(motherOf(state).name)} ಅವರ ಮಗು (ವಾರ್ಡ್ ${motherOf(state).ward}) ಹೊಸ ರೋಗಿ. ಸೇರಿಸಲೇ?`;
  if (state.mode === 'new_ward') return `${kn(state.newName)} ಯಾವ ವಾರ್ಡ್‌ನಲ್ಲಿದ್ದಾರೆ?`;
  if (state.mode === 'new_kind') return `${kn(state.newName)} ಗರ್ಭಿಣಿಯೇ?`;
  return englishText(reply, state, { patient, saved, monthCount });
}

// Spoken in Kannada: the warning first, and numbers are always said before she is asked to confirm them.
export function spokenKannada(reply, state, { patient = null, saved = false, monthCount = 0, show = {}, suggest = show.suggest } = {}) {
  const warnings = Object.entries(WARNINGS).filter(([, warning]) => reply.includes(warning)).map(([flag]) => KN.warnings[flag]);
  const d = state.draft;
  const line = kannadaText(reply, state, { patient, saved, monthCount, suggest, changed: show.changed });
  const written = () => [
    `${shownName(patient.name, 'kn')}${patient.kind === 'newborn' ? ' ಅವರ ಮಗು' : ''}, ವಾರ್ಡ್ ${patient.ward}.`,
    d.months_pregnant != null ? `${d.months_pregnant} ತಿಂಗಳು.` : '',
    d.medicines.length ? `${d.medicines.map(m => KN.medicines[m] ?? m).join(', ')} ಕೊಟ್ಟಿದ್ದೀರಿ.` : '',
    d.symptoms?.length ? `ಲಕ್ಷಣಗಳು: ${symptomWords(d.symptoms, 'kn')}.` : '',
    d.date_unclear ? 'ಮುಂದಿನ ಭೇಟಿಯ ದಿನಾಂಕ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ.' : '',
    d.follow_up_date ? `ಮುಂದಿನ ಭೇಟಿ ${dayMonth(d.follow_up_date, 'kn')}.` : '',
  ].filter(Boolean).join(' ');
  const reopened = state.editing != null && patient && /, ward /.test(reply); // a saved visit: say whose it is
  if (state.mode === 'readback' && d && reply.endsWith('Sahi hai?') && (state.pending || reopened || reply.includes('Lakshan:'))) {
    const value = { bp: `${d.bp_systolic} ಬೈ ${d.bp_diastolic}`, hb: d.hb, weight_kg: `${d.weight_kg} ಕೆಜಿ` };
    const numbers = (state.pending === 'all' ? state.group : [state.pending]).filter(Boolean).map(f => `${KN.fields[f]} ${value[f]}.`).join(' ');
    const noted = reopened ? written() : reply.includes('Lakshan:') && d.symptoms?.length ? `ಲಕ್ಷಣಗಳು: ${symptomWords(d.symptoms, 'kn')}.` : '';
    return [...warnings, noted, state.pending ? `${numbers} ${state.pending === 'all' ? 'ಇವು ಸರಿಯೇ?' : 'ಸರಿಯೇ?'}` : 'ಇದು ಸರಿಯೇ?'].filter(Boolean).join(' ');
  }
  // Everything written so far is said before she answers "not taken", because that answer saves the visit.
  if (state.mode === 'ask_missing' && d && patient && /, ward .*liya tha\?/.test(reply)) {
    warnings.push(written());
  }
  return (saved ? [line, ...warnings, show.refer ? REFER_ASK.kn : ''].filter(Boolean) : [...warnings, line]).join(' ');
}
