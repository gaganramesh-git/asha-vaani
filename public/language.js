// Turns what speech recognition returns (Devanagari, Roman, number words) into one Roman form.

// Index = value. Alternatives separated by "|"; the first spelling is used for read-back.
const HINDI = ('shunya ek do teen chaar|char paanch|panch chhe|che|chhah|chah|cheh saat|sat aath|ath nau das ' +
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

const isNum = t => /^\d+(\.\d+)?$/.test(t);
const valueOf = t => (isNum(t) ? Number(t) : HINDI_VALUE.get(t) ?? EN_VALUE.get(t));

// Reads one spoken number starting at tokens[i]. Returns [value, tokensUsed] or null.
function readNumber(t, i) {
  if (t[i] === 'dhai') return [2.5, 1];
  if (t[i] === 'dedh') return [1.5, 1];
  if (t[i] === 'sade' || t[i] === 'saade') {
    const v = valueOf(t[i + 1]);
    return v === undefined ? null : [v + 0.5, 2];
  }
  const isHundred = w => w === 'sau' || w === 'hundred';
  // "1 40 by 90" is how Chrome often writes "one forty by ninety".
  if ((valueOf(t[i]) === 1 || valueOf(t[i]) === 2) && /^\d{2}$/.test(t[i + 1]) && Number(t[i + 1]) >= 10 && (t[i + 2] === 'by' || t[i + 2] === 'over') && t[i - 1] !== 'ward') {
    return [valueOf(t[i]) * 100 + Number(t[i + 1]), 2];
  }
  let value = valueOf(t[i]);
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
  if (t[i + used] === 'point') {
    const frac = valueOf(t[i + used + 1]);
    if (frac !== undefined) { value = Number(`${value}.${frac}`); used += 2; }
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
  !(valueOf(t[i + 1]) < 100) && t[i + 1] !== 'hundred' && t[i + 1] !== 'point';

// "do" is 2, but "kar do" / "de do" is a verb. In English mode some Hindi number words are ordinary words.
const BEFORE_VERB_DO = new Set('kar de bata rehne hata chhod chod bana likh badal kara'.split(' '));
const ENGLISH_WORDS = new Set('do sat bis tis asi che das'.split(' '));

export function normalise(raw, lang = 'hi') {
  const clean = canonical(String(raw))
    .replace(/[०-९]/g, d => '०१२३४५६७८९'.indexOf(d))
    .replace(/बी\.?\s?पी(?![\u0900-\u097F])\.?/g, ' bp ')
    .replace(/एच\.?\s?बी(?![\u0900-\u097F])\.?/g, ' hb ')
    .replace(/[ऀ-ॣ॰-ॿ]+/g, w => ` ${WORD_MAP.get(w) ?? transliterate(w)} `)
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\bcan't\b/g, 'can not').replace(/n't\b/g, ' not')
    .replace(/\b(do|did|does|is|was|are|were|has|have|had|could|would|should)nt\b/g, '$1 not').replace(/\bcant\b/g, 'can not').replace(/\bwont\b/g, 'will not')
    .replace(/\bb\.?\s?p\b\.?/g, 'bp')
    .replace(/\bh\.?\s?b\b\.?/g, 'hb')
    .replace(/(\d)\s*\/\s*(\d)/g, '$1 by $2')
    .replace(/(\d)([a-z])/g, '$1 $2')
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
  return out.join(' ').replace(/\b(\d{2,3}) (?:and|aur|x|buy) (\d{2,3})(?![\d.])/g, (all, up, low) =>
    (out.includes('bp') && up >= 60 && up <= 250 && low >= 30 && Number(low) < Number(up) ? `${up} by ${low}` : all));
}

export function toHindiWords(n) {
  if (!Number.isInteger(n) || n < 0 || n > 299) return String(n);
  const word = v => HINDI[v].split('|')[0];
  if (n < 100) return word(n);
  const rest = n % 100;
  return `${word(Math.floor(n / 100))} sau${rest ? ` ${word(rest)}` : ''}`;
}
