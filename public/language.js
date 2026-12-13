// Turns what speech recognition returns (Devanagari, Roman, number words) into one Roman form.

// Index = value. Alternatives separated by "|"; the first spelling is used for read-back.
const HINDI = ('shunya ek do teen chaar|char paanch|panch chhe|che|chhah|chah|cheh|chh saat|sat aath|ath nau das ' +
  'gyarah barah terah chaudah pandrah solah satrah atharah unnis bees|bis ikkis bais teis chaubis pachees|pachis ' +
  'chhabbis sattais atthais untees tees|tis ikattis battis taintis chauntis paintis chhattis saintis adtis untalis ' +
  'chalis|chaalis|chalees iktalis bayalis taintalis chawalis paintalis chhiyalis saintalis adtalis unchas ' +
  'pachas|pachaas ikyavan bavan tirpan chauvan pachpan chhappan sattavan atthavan unsath saath|sath iksath basath ' +
  'tirsath chausath painsath chhiyasath sadsath adsath unhattar sattar ikhattar bahattar tihattar chauhattar ' +
  'pachhattar chhihattar satattar athattar unasi assi|asi ikyasi bayasi tirasi chaurasi pachasi chhiyasi sattasi ' +
  'atthasi navasi nabbe|nabbay|nabe ikyanve banve tiranve chauranve pachanve chhiyanve sattanve atthanve ninyanve').split(' ');

const HINDI_VALUE = new Map();
HINDI.forEach((w, n) => w.split('|').forEach(s => HINDI_VALUE.set(s, n)));

const EN_UNITS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const EN_TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const EN_VALUE = new Map([...EN_UNITS.map((w, i) => [w, i]), ...Object.entries(EN_TENS)]);

const DEVANAGARI_WORDS = {
  'सुनीता': 'sunita', 'देवी': 'devi', 'रेखा': 'rekha', 'कुमारी': 'kumari', 'मीना': 'meena', 'पूजा': 'pooja', 'यादव': 'yadav', 'कमला': 'kamla',
  'बीपी': 'bp', 'एचबी': 'hb', 'हीमोग्लोबिन': 'hemoglobin', 'बाय': 'by', 'बाई': 'by', 'बटा': 'by', 'पॉइंट': 'point', 'प्वाइंट': 'point', 'दशमलव': 'point',
  'महीने': 'mahine', 'महीना': 'mahina', 'प्रेग्नेंट': 'pregnant', 'प्रेगनेंट': 'pregnant', 'गर्भवती': 'pregnant',
  'आयरन': 'iron', 'गोली': 'goli', 'टेबलेट': 'tablet', 'टैबलेट': 'tablet', 'टीका': 'teeka', 'वैक्सीन': 'vaccine', 'कैल्शियम': 'calcium', 'टीबी': 'tb',
  'बच्चा': 'bachcha', 'बच्चे': 'bachche', 'बेबी': 'baby', 'नवजात': 'navjaat', 'वजन': 'vajan', 'वज़न': 'vajan', 'किलो': 'kilo',
  'चेकअप': 'checkup', 'अगला': 'agla', 'अगली': 'agli', 'कल': 'kal', 'किसके': 'kiske', 'पास': 'paas', 'जाना': 'jaana', 'कितना': 'kitna', 'कितने': 'kitne', 'काम': 'kaam', 'इस': 'is',
  'सोमवार': 'somvaar', 'मंगलवार': 'mangalvaar', 'बुधवार': 'budhvaar', 'गुरुवार': 'guruvaar', 'शुक्रवार': 'shukravaar', 'शनिवार': 'shanivaar', 'रविवार': 'ravivaar',
  'मंडे': 'monday', 'ट्यूसडे': 'tuesday', 'ट्यूज़डे': 'tuesday', 'वेडनेसडे': 'wednesday', 'थर्सडे': 'thursday', 'फ्राइडे': 'friday', 'सैटरडे': 'saturday', 'संडे': 'sunday',
  'हाँ': 'haan', 'हां': 'haan', 'सही': 'sahi', 'ठीक': 'theek', 'नहीं': 'nahi', 'नही': 'nahi', 'गलत': 'galat', 'ग़लत': 'galat',
  'वार्ड': 'ward', 'वाली': 'wali', 'वाला': 'wala', 'ऊपर': 'upar', 'उपर': 'upar', 'नीचे': 'neeche', 'रेफर': 'refer', 'कर': 'kar', 'दिया': 'diya',
  'शून्य': 'shunya', 'एक': 'ek', 'दो': 'do', 'तीन': 'teen', 'चार': 'chaar', 'पांच': 'paanch', 'पाँच': 'paanch', 'छह': 'chhe', 'छः': 'chhe', 'छे': 'chhe', 'सात': 'saat', 'आठ': 'aath', 'नौ': 'nau', 'दस': 'das',
  'ग्यारह': 'gyarah', 'बारह': 'barah', 'बीस': 'bees', 'पच्चीस': 'pachees', 'तीस': 'tees', 'पैंतीस': 'paintis', 'चालीस': 'chalis', 'पैंतालीस': 'paintalis', 'पचास': 'pachas', 'पचपन': 'pachpan', 'साठ': 'saath', 'पैंसठ': 'painsath', 'सत्तर': 'sattar', 'पचहत्तर': 'pachhattar', 'अस्सी': 'assi', 'पचासी': 'pachasi', 'नब्बे': 'nabbe', 'पचानवे': 'pachanve', 'सौ': 'sau',
  'बाद': 'baad', 'हफ्ते': 'hafte', 'हफ़्ते': 'hafte', 'हफ्ता': 'hafta', 'तारीख': 'tarikh', 'परसों': 'parso', 'विज़िट': 'visit', 'विजिट': 'visit', 'आना': 'aana',
  'जनवरी': 'january', 'फरवरी': 'february', 'मार्च': 'march', 'अप्रैल': 'april', 'मई': 'may', 'जून': 'june', 'जुलाई': 'july', 'अगस्त': 'august', 'सितंबर': 'september', 'अक्टूबर': 'october', 'नवंबर': 'november', 'दिसंबर': 'december',
  'में': 'mein', 'चक्कर': 'chakkar', 'उल्टी': 'ulti', 'खांसी': 'khansi', 'खाँसी': 'khansi', 'पीला': 'peela', 'पीली': 'peeli', 'पीले': 'peele',
  'खून': 'khoon', 'ख़ून': 'khoon', 'दूध': 'doodh', 'पानी': 'paani', 'बुखार': 'bukhar', 'बुख़ार': 'bukhar', 'मदद': 'madad',
  'खतरा': 'khatra', 'ख़तरा': 'khatra', 'किसको': 'kisko', 'दिन': 'din',
  'रद्द': 'cancel', 'कैंसल': 'cancel', 'कैंसिल': 'cancel',
  // Chrome often writes spoken English numbers and words in Devanagari.
  'ज़ीरो': 'zero', 'जीरो': 'zero', 'वन': 'one', 'टू': 'two', 'थ्री': 'three', 'फोर': 'four', 'फ़ोर': 'four', 'फाइव': 'five', 'फ़ाइव': 'five', 'सिक्स': 'six', 'सेवन': 'seven', 'एट': 'eight', 'नाइन': 'nine', 'टेन': 'ten',
  'इलेवन': 'eleven', 'ट्वेल्व': 'twelve', 'थर्टीन': 'thirteen', 'फोर्टीन': 'fourteen', 'फिफ्टीन': 'fifteen', 'सिक्सटीन': 'sixteen', 'सेवेंटीन': 'seventeen', 'एटीन': 'eighteen', 'नाइनटीन': 'nineteen',
  'ट्वेंटी': 'twenty', 'थर्टी': 'thirty', 'फोर्टी': 'forty', 'फॉर्टी': 'forty', 'फ़ोर्टी': 'forty', 'फिफ्टी': 'fifty', 'फ़िफ़्टी': 'fifty', 'सिक्सटी': 'sixty', 'सिक्स्टी': 'sixty', 'सेवेंटी': 'seventy', 'सेवंटी': 'seventy', 'एटी': 'eighty', 'ऐटी': 'eighty', 'नाइंटी': 'ninety', 'नाइनटी': 'ninety', 'नाइन्टी': 'ninety',
  'हंड्रेड': 'hundred', 'हन्ड्रेड': 'hundred', 'नेक्स्ट': 'next', 'ट्यूजडे': 'tuesday', 'ओवर': 'over',
  'साढ़े': 'sade', 'ढाई': 'dhai', 'डेढ़': 'dedh',
};

// Fallback for words not listed above: plain letter-by-letter transliteration.
const CONSONANTS = { क:'k',ख:'kh',ग:'g',घ:'gh',च:'ch',छ:'chh',ज:'j',झ:'jh',ट:'t',ठ:'th',ड:'d',ढ:'dh',ण:'n',त:'t',थ:'th',द:'d',ध:'dh',न:'n',प:'p',फ:'ph',ब:'b',भ:'bh',म:'m',य:'y',र:'r',ल:'l',व:'v',श:'sh',ष:'sh',स:'s',ह:'h',ङ:'n',ञ:'n' };
const VOWELS = { अ:'a',आ:'aa',इ:'i',ई:'i',उ:'u',ऊ:'u',ए:'e',ऐ:'ai',ओ:'o',औ:'au',ऑ:'o' };
const MATRAS = { 'ा':'a','ि':'i','ी':'i','ु':'u','ू':'u','े':'e','ै':'ai','ो':'o','ौ':'au','ॉ':'o','ृ':'ri' };

// Same letter can arrive precomposed or as base + nukta, so compare in one form.
const canonical = w => w.normalize('NFC');
const WORD_MAP = new Map(Object.entries(DEVANAGARI_WORDS).map(([k, v]) => [canonical(k), v]));

function transliterate(word) {
  let out = '';
  const chars = [...word.replace(/़/g, '')];
  chars.forEach((c, i) => {
    if (CONSONANTS[c]) {
      out += CONSONANTS[c];
      const next = chars[i + 1];
      if (next && !MATRAS[next] && next !== '्') out += 'a';
    } else out += VOWELS[c] ?? MATRAS[c] ?? (c === 'ं' || c === 'ँ' ? 'n' : '');
  });
  return out;
}

// ---------- Kannada ----------
// Kannada script becomes Roman letters, then the words below become the English words the engine already knows.
// First draft: a native speaker checks these (docs/finale-goal.md, gate G9), and every miss becomes a test.
const KN_CONSONANTS = { ಕ:'k',ಖ:'kh',ಗ:'g',ಘ:'gh',ಙ:'n',ಚ:'ch',ಛ:'chh',ಜ:'j',ಝ:'jh',ಞ:'n',ಟ:'t',ಠ:'th',ಡ:'d',ಢ:'dh',ಣ:'n',ತ:'t',ಥ:'th',ದ:'d',ಧ:'dh',ನ:'n',
  ಪ:'p',ಫ:'ph',ಬ:'b',ಭ:'bh',ಮ:'m',ಯ:'y',ರ:'r',ಱ:'r',ಲ:'l',ವ:'v',ಶ:'sh',ಷ:'sh',ಸ:'s',ಹ:'h',ಳ:'l',ೞ:'l' };
const KN_VOWELS = { ಅ:'a',ಆ:'a',ಇ:'i',ಈ:'i',ಉ:'u',ಊ:'u',ಋ:'ri',ಎ:'e',ಏ:'e',ಐ:'ai',ಒ:'o',ಓ:'o',ಔ:'au' };
const KN_MATRAS = { 'ಾ':'a','ಿ':'i','ೀ':'i','ು':'u','ೂ':'u','ೃ':'ri','ೆ':'e','ೇ':'e','ೈ':'ai','ೊ':'o','ೋ':'o','ೌ':'au' };
function transliterateKannada(word) {
  let out = '';
  const chars = [...word];
  chars.forEach((c, i) => {
    if (KN_CONSONANTS[c]) {
      out += KN_CONSONANTS[c];
      const next = chars[i + 1];
      if (!next || (!KN_MATRAS[next] && next !== '್')) out += 'a';
    } else out += KN_VOWELS[c] ?? KN_MATRAS[c] ?? (c === 'ಂ' ? 'n' : c === 'ಃ' ? 'h' : '');
  });
  return out;
}
const KN_WORDS = new Map(Object.entries({
  bipi: 'bp', bai: 'by', ovar: 'over', himoglobin: 'hemoglobin', echbi: 'hb', tuka: 'weight', keji: 'kg', kiji: 'kg', kilo: 'kilo', payint: 'point', vard: 'ward',
  tingalu: 'months', tingala: 'months', garbhini: 'pregnant', magu: 'baby', maguvige: 'baby', maguvina: 'baby', lasike: 'vaccine',
  airan: 'iron', kabbina: 'iron', kyalshiyam: 'calcium', matre: 'tablet', matregalu: 'tablets', kotte: 'gave', kottide: 'gave', kottiddene: 'gave', kottidini: 'gave',
  kottilla: 'not given', tegedukondilla: 'not taken', nodilla: 'not taken', gottilla: 'not know',
  haudu: 'yes', houdu: 'yes', sari: 'correct', sariyagide: 'correct', illa: 'no', tappu: 'wrong', raddu: 'cancel', kyansal: 'cancel', kensal: 'cancel',
  melinadu: 'upper', melina: 'upper', mele: 'upper', kelaginadu: 'lower', kelagina: 'lower', kelage: 'lower',
  nale: 'tomorrow', yaru: 'who', yara: 'who', hogabeku: 'go', manege: 'home', nodidaru: 'saw', nodiddare: 'saw', nodidru: 'saw',
  // Helper verbs that only mean "did": dropped, so they are never taken for a name.
  madide: '', madidini: '', madiddene: '', madidevu: '',
  sariyilla: 'wrong', alla: 'no', sistar: 'anm', refer: 'referred',
  bhanuvara: 'sunday', somavara: 'monday', mangalavara: 'tuesday', budhavara: 'wednesday', guruvara: 'thursday', shukravara: 'friday', shanivara: 'saturday',
  // Wards: "ward nanbar 3", "murane ward" (third ward), "3ne ward".
  nanbar: 'number', sankhye: 'number', ne: '', modalane: '1', ondane: '1', eradane: '2', murane: '3', nalkane: '4', aidane: '5', arane: '6', elane: '7', entane: '8', onbattane: '9', hattane: '10',
  modalanedu: '1', eradanedu: '2', muranedu: '3', nalkanedu: '4', aidanedu: '5',
  // What was done.
  gulige: 'tablet', pholik: 'folic', asid: '', kyalsiyan: 'calcium', kyalsiyam: 'calcium', pyarasitamal: 'paracetamol', chuchchumaddu: 'vaccine', injekshan: 'vaccine',
  poliyo: 'polio', bisiji: 'bcg', tibi: 'tb', hani: '', hakide: 'gave', hakiddene: 'gave', hakidevu: 'gave',
  basuri: 'pregnant', herige: 'delivery', herigeya: 'delivery', nantara: 'ke baad', navajata: 'newborn', shishu: 'baby',
  nodide: 'checked', nodiddene: 'checked', parikshe: '', parishile: '',
  dinagalu: 'days', vara: 'weeks', bittu: 'baad', bali: 'baad', dina: 'days', dinada: 'days', varada: 'weeks',
  indu: 'today', yarannu: 'who', yarige: 'who', nodabeku: 'see', ulididdare: 'left',
  mundina: 'next', tapasane: 'checkup', eshtu: 'how many', bheti: 'visits', bhetigalu: 'visits',
    sonne: 'zero', ondu: 'one', eradu: 'two', muru: 'three', nalku: 'four', aidu: 'five', aru: 'six', elu: 'seven', entu: 'eight', onbattu: 'nine', hattu: 'ten',
  halu: 'milk', sahaya: 'help', enu: 'what', helabeku: 'say',
  janavari: 'january', phebravari: 'february', march: 'march', epril: 'april', me: 'may', jun: 'june', julai: 'july', agast: 'august', agastu: 'august', septembar: 'september', aktobar: 'october', navembar: 'november', disembar: 'december', septenbar: 'september', navenbar: 'november', disenbar: 'december',
  ippattu: 'twenty', muvattu: 'thirty', nalavattu: 'forty', aivattu: 'fifty', aravattu: 'sixty', eppattu: 'seventy', enbattu: 'eighty', tonbattu: 'ninety',
  nuru: 'hundred', nura: 'hundred',
}));
// Joined numbers: "nalavattaidu" is forty + five.
const KN_TENS = { ippatt: 20, muvatt: 30, nalavatt: 40, aivatt: 50, aravatt: 60, eppatt: 70, enbatt: 80, tonbatt: 90 };
const KN_UNITS = { ondu: 1, eradu: 2, muru: 3, nalku: 4, aidu: 5, aru: 6, elu: 7, entu: 8, onbattu: 9 };
function kannadaNumber(w) {
  const m = w.match(/^(ippatt|muvatt|nalavatt|aivatt|aravatt|eppatt|enbatt|tonbatt)(?:[aiu])?(ondu|eradu|muru|nalku|aidu|aru|elu|entu|onbattu)$/);
  return m ? String(KN_TENS[m[1]] + KN_UNITS[m[2]]) : null;
}
// "aruvare": six and a half.
const kannadaHalf = w => { const m = w.match(/^(ondu|eradu|muru|nalku|aidu|aru|elu|entu|onbattu|hattu)vare$/); return m ? String((KN_UNITS[m[1]] ?? 10) + 0.5) : null; };
// "-illa" ends a Kannada "did not" verb: "kodalilla" (did not give). Mapped words above win.
// Word stems with many endings: "garbhiniyagiddare" (is pregnant), "matregalannu" (the tablets), "maguvige" (to the baby).
const KN_STEMS = [['garbhini', 'pregnant'], ['matre', 'tablet'], ['gulige', 'tablet'], ['lasike', 'vaccine'], ['maguv', 'baby'], ['kottidd', 'gave']];
const knStem = w => KN_STEMS.find(([stem]) => w.startsWith(stem))?.[1];
// "-alla" means "is not": "garbhiniyalla" is not pregnant, never pregnant.
const knNot = w => (w.length > 4 && w.endsWith('alla') && knStem(w) ? `not ${knStem(w)}` : null);
// "is not drinking", "is not moving": the verb must survive, or a danger sign reads as "not given".
const knVerbNot = w => (/^kudiy\w*illa$/.test(w) ? 'not drinking' : /^al(u|la)g\w*illa$/.test(w) ? 'not moving' : /^nil\w*illa$/.test(w) ? 'not stopping' : null);
const knWord = w => KN_WORDS.get(w) ?? knVerbNot(w) ?? kannadaNumber(w) ?? kannadaHalf(w) ?? knNot(w) ?? (w.length >= 6 && w.endsWith('illa') ? 'not given' : knStem(w) ?? w);
// "Hb", "hemoglobin" and "referral" come back from phones in many spellings ("हिमोग्लोबिन", "ऐच बी", "रिफर", "refered"): one form each.
const CLEAR_HB = /\b(?:hechch|echch|h?e+t?ch|h?ai?t?ch)[\s.\u200c]*a?(?:bi|bee|b)\b/gi;
const oneSpelling = text => text.replace(CLEAR_HB, ' hb ').replace(/\bha?e?i?mm?[aeo]* *gl[aeiou]+b[aeiou]+n\b/gi, 'hemoglobin')
  .replace(/\b(?:preference|r(?:e+|i|ai)(?:ph|ff?)[ea]?r+[ea]?n(?:c|s|t)\w*)\b/gi, 'referral') // phones hear "referrals" as "reference"
  .replace(/\br(?:e+|i|ai)(?:ph|ff?)[ea]?r+(al+s?|als|ed|d)?\b/gi, (all, end = '') => (/^al/i.test(end) ? 'referral' : end ? 'referred' : 'refer'));
// Heard less clearly ("HP", "edge b", "एच वी"): Hb only when a believable Hb number comes straight after it.
const UNCLEAR_HB = /\b(?:hp|hpv|hba|hbe|h (?:bee?|p|v)|(?:hechch|echch|h?e+t?ch|h?ai?t?ch|ich) ?a?(?:be|bhi|bi|b|pi|pee|p|vi|v)|(?:each|edge|age|ej) ?(?:b|be|bi|bee))(?= (?:(?:is|was|level|leval|count|hai|ka|now) ){0,2}(\d+(?:\.\d+)?)(?!\S| (?:by|over|months?|days?|weeks?|years?|doses?|kg|kilo|ml)\b))/g;
const unclearHb = text => (/\b(?:vaccine|teeka|injection|dose|gas)\b/.test(text) ? text : text.replace(UNCLEAR_HB, (all, n) => (n >= 3 && n <= 20 ? 'hb' : all)));

const kannadaToRoman = raw => oneSpelling(String(raw).normalize('NFC')
  .replace(/[೦-೯]/g, d => '೦೧೨೩೪೫೬೭೮೯'.indexOf(d))
  .replace(/ಎ[\s\u200c]*ಎನ್[\s\u200c]*ಎಂ/g, ' anm ')
  .replace(/ಒ[\s\u200c]*ಆರ್[\s\u200c]*ಎಸ್/g, ' ors ')
  .replace(/[\u0C80-\u0CFF]+/g, w => ` ${transliterateKannada(w)} `))
  .replace(/\breferral\s+madid/gi, 'referral done madid') // "madide" (did) is dropped elsewhere, but here it is the news
  .replace(/[a-z]+/gi, w => knWord(w.toLowerCase()));

// Roman Hindi back to its usual Hindi spelling: "kiske" -> "किसके".
export const HINDI_SPELLING = new Map(Object.entries(DEVANAGARI_WORDS).reverse().map(([hindi, roman]) => [roman, hindi]));
/** One Hindi or Kannada word in Roman letters, for showing it to someone reading another script. */
export const toRoman = w => { const c = canonical(w); return /[\u0C80-\u0CFF]/.test(c) ? transliterateKannada(c).replace(/^bipi$/, 'bp') : WORD_MAP.get(c) ?? transliterate(c); };

// How browsers write the decimal point when it is spoken.
const POINT = new Set('point points pt dot decimal bindu paint pvoint poynt payint payinta payant'.split(' '));
const SOUNDS_LIKE = { to: 2, too: 2, for: 4, ate: 8 };   // "2 point to kg"; used only beside a point

// Safari writes a spoken 6.5 as "6. 5", "6, 5" or "6,5". Join it only where one decimal is expected:
// after Hb or weight, before kg, or when it is the whole answer. "Hb 11, 5 tablets" stays two numbers.
const COUNTED = 'tablets?|goli|goliyan|iron|calcium|ors|mahine|mahina|months?|din|days?|hafte|hafta|weeks?|saal|years?|baje|baar|times?|ward|by|over';
function joinDecimal(all, whole, frac, offset, text) {
  const before = text.slice(0, offset), after = text.slice(offset + all.length);
  if (/\bward(?:\s+(?:no|number))?\W*$/.test(before) || new RegExp(`^\\s*(?:${COUNTED})\\b`).test(after)) return all;
  const unit = /^\s*(?:kgs?|kilos?|kilograms?)\b/.test(after);
  const labelled = /\b(?:hb|hemoglobin|haemoglobin|weight|weighs|weighed|vajan|wajan|wazan)\D*$/.test(before);
  const alone = !/\d/.test(before + after) && (before + after).trim().split(/\s+/).length <= 3;
  if (frac.length > 1 && /\s/.test(all) && !unit) return all;
  return unit || labelled || alone ? `${whole}.${frac}` : all;
}

const isNum = t => /^\d+(\.\d+)?$/.test(t);
const valueOf = t => (isNum(t) ? Number(t) : HINDI_VALUE.get(t) ?? EN_VALUE.get(t));

// Reads one spoken number starting at tokens[i]. Returns [value, tokensUsed] or null.
function readNumber(t, i) {
  if (/^a?(dhaa?i|rhai)$/.test(t[i])) return [2.5, 1];
  if (t[i] === 'dedh') return [1.5, 1];
  // saadhe = and a half, sava = and a quarter, paune = a quarter less.
  const part = /^saa?(d|dh|rh)e$/.test(t[i]) ? 0.5 : t[i] === 'sava' ? 0.25 : t[i] === 'paune' ? -0.25 : null;
  if (part !== null) {
    const v = valueOf(t[i + 1]);
    return v === undefined ? null : [v + part, 2];
  }
  const isHundred = w => w === 'sau' || w === 'hundred';
  // "1 40 by 90" is how Chrome often writes "one forty by ninety".
  if ((valueOf(t[i]) === 1 || valueOf(t[i]) === 2) && /^\d{2}$/.test(t[i + 1]) && Number(t[i + 1]) >= 10 && (t[i + 2] === 'by' || t[i + 2] === 'over') && t[i - 1] !== 'ward') {
    return [valueOf(t[i]) * 100 + Number(t[i + 1]), 2];
  }
  let value = valueOf(t[i]) ?? (POINT.has(t[i + 1]) ? SOUNDS_LIKE[t[i]] : undefined);
  let used = 1;
  if (isHundred(t[i])) value = 100;
  else if (value === undefined) return null;
  else if (value < 10 && isHundred(t[i + 1])) { value *= 100; used = 2; }
  if (value >= 100 && isHundred(t[i + used - 1])) {
    if (t[i] !== 'sau' && t[i + used] === 'and' && valueOf(t[i + used + 1]) < 100) used++;   // "one hundred and forty"
    const rest = valueOf(t[i + used]);
    if (rest !== undefined && rest < 100) {
      value += rest; used++;
      const unit = EN_VALUE.get(t[i + used]);
      if (EN_TENS[t[i + used - 1]] && unit > 0 && unit < 10) { value += unit; used++; }
    }
  } else if (EN_VALUE.has(t[i])) {
    const next = EN_VALUE.get(t[i + 1]);
    if (EN_TENS[t[i]] && next > 0 && next < 10) { value += next; used = 2; }        // "forty five"
    else if (value > 0 && value < 3 && EN_TENS[t[i + 1]]) {                         // "one forty"
      value = value * 100 + EN_TENS[t[i + 1]]; used = 2;
      const unit = EN_VALUE.get(t[i + 2]);
      if (unit > 0 && unit < 10) { value += unit; used = 3; }
    }
  }
  if (POINT.has(t[i + used])) {
    const frac = valueOf(t[i + used + 1]) ?? SOUNDS_LIKE[t[i + used + 1]];
    if (frac !== undefined) {
      value = `${value}.${frac}`; used += 2;
      // "two point two five kg": the second digit belongs to the decimal only when the unit or the end follows.
      const more = valueOf(t[i + used]);
      if (frac < 10 && more < 10 && Number.isInteger(more) && (!t[i + used + 1] || /^(kgs?|kilos?|kilograms?)$/.test(t[i + used + 1]))) { value += more; used++; }
      value = Number(value);
    }
  }
  if (t[i + used] === 'and') {                                                      // "two and a half"
    const half = t[i + used + 1] === 'a' ? 2 : 1;
    if (t[i + used + half] === 'half') { value += 0.5; used += half + 1; }
  }
  return [value, used];
}

// English ways of saying the words the extractor knows.
const ORDINALS = 'first second third fourth fifth sixth seventh eighth ninth tenth'.split(' ');
const englishWords = text => text
  .replace(/\b(\d+)\s*(?:st|nd|rd|th)\b/g, '$1')
  .replace(new RegExp(`\\b(${ORDINALS.join('|')}) ward\\b`, 'g'), (_, w) => `ward ${ORDINALS.indexOf(w) + 1}`)
  .replace(/\bward (?:tree|free)\b/g, 'ward 3').replace(/\bward fine\b/g, 'ward 5')
  .replace(/\b(?:systolic|first number|a per)\b/g, 'upper').replace(/\b(?:diastolic|second number)\b/g, 'lower')
  .replace(/\b(?:weighs|weighed|weighing)\b/g, 'weight')
  .replace(/\b(?:upon|bye)\b/g, 'by');
// In "the upper one" and "the ward 3 one", "one" is not a number.
const BEFORE_PRONOUN_ONE = new Set('upper lower top bottom the this that which right correct wrong first second third last next no'.split(' '));
const isPronounOne = (t, i) => t[i] === 'one' && (BEFORE_PRONOUN_ONE.has(t[i - 1]) || isNum(t[i - 1] ?? '')) &&
  !(valueOf(t[i + 1]) < 100) && t[i + 1] !== 'hundred' && !POINT.has(t[i + 1]);

// "do" is 2, but "kar do" / "de do" is a verb. In English mode some Hindi number words are ordinary words.
const BEFORE_VERB_DO = new Set('kar de bata rehne hata chhod chod bana likh badal kara'.split(' '));
const ENGLISH_WORDS = new Set('do sat bis tis asi che das'.split(' '));

export function normalise(raw, lang = 'hi') {
  // Kannada is read as Roman Kannada and English, so the English rules apply after it.
  if (lang === 'kn') { raw = kannadaToRoman(raw); lang = 'en'; }
  const clean = oneSpelling(canonical(String(raw))
    .replace(/[०-९]/g, d => '०१२३४५६७८९'.indexOf(d))
    .replace(/बी\.?\s?पी(?![\u0900-\u097F])\.?/g, ' bp ')
    .replace(/एच\.?\s?बी(?![\u0900-\u097F])\.?/g, ' hb ')
    .replace(/ए[.\s]*एन[.\s]*एम(?![\u0900-\u097F])/g, ' anm ').replace(/ओ[.\s]*आर[.\s]*एस(?![\u0900-\u097F])/g, ' ors ')
    .replace(/[ऀ-ॣ॰-ॿ]+/g, w => ` ${WORD_MAP.get(w) ?? transliterate(w)} `)
    .toLowerCase())
    .replace(/[’‘]/g, "'")
    .replace(/\bcan't\b/g, 'can not').replace(/n't\b/g, ' not')
    .replace(/\b(do|did|does|is|was|are|were|has|have|had|could|would|should)nt\b/g, '$1 not').replace(/\bcant\b/g, 'can not').replace(/\bwont\b/g, 'will not')
    .replace(/\bb\.?\s?p\b\.?|\bbb\b/g, 'bp') // Chrome also writes "BB"
    .replace(/\bh\.?\s?b\b\.?/g, 'hb')
    .replace(/(\d)\s*\/\s*(\d)/g, '$1 by $2')
    .replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/\b[vw]a[zj]h?a?n\b/g, 'vajan')
    .replace(/(?<![\d.,])(\d{1,2})\s*[.,·‧∙]\s*(\d{1,2})(?!\d)/g, joinDecimal)
    .replace(/[^a-z0-9.\s]|\.(?!\d)|(?<!\d)\./g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\bward (?:no|number|num) (?=\w)/g, 'ward ');
  const text = lang === 'en' ? englishWords(clean) : clean;
  const tokens = text.split(/\s+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < tokens.length;) {
    const word = tokens[i];
    const notNumber = (word === 'do' && BEFORE_VERB_DO.has(tokens[i - 1])) || (lang === 'en' && (ENGLISH_WORDS.has(word) || isPronounOne(tokens, i)));
    const n = notNumber ? null : readNumber(tokens, i);
    if (n) { out.push(String(n[0])); i += n[1]; }
    else out.push(tokens[i++]);
  }
  // "BP 140 and 90": only a believable upper and lower number are read as one BP.
  return unclearHb(out.join(' ')).replace(/\b(\d{2,3}) (?:and|aur|x|buy) (\d{2,3})(?![\d.])/g, (all, up, low) =>
    (out.includes('bp') && up >= 60 && up <= 250 && low >= 30 && Number(low) < Number(up) ? `${up} by ${low}` : all));
}

export function toHindiWords(n) {
  if (!Number.isInteger(n) || n < 0 || n > 299) return String(n);
  const word = v => HINDI[v].split('|')[0];
  if (n < 100) return word(n);
  const rest = n % 100;
  return `${word(Math.floor(n / 100))} sau${rest ? ` ${word(rest)}` : ''}`;
}
