// One place that decides which letters the screen uses. Records keep one Roman spelling, so matching and exports never change;
// what she sees and hears is written in her language's own script.
import { toRoman, HINDI_SPELLING } from './language.js';
import { WORDS } from './devanagari.js';

// Names people write in one fixed way. Roman spellings vary (Gita, Geeta, Geetha), so they are compared after folding.
const NAMES = `sunita:सुनीता:ಸುನೀತಾ devi:देवी:ದೇವಿ rekha:रेखा:ರೇಖಾ kumari:कुमारी:ಕುಮಾರಿ meena:मीना:ಮೀನಾ pooja:पूजा:ಪೂಜಾ yadav:यादव:ಯಾದವ್ kamla:कमला:ಕಮಲಾ kamala:कमला:ಕಮಲಾ
lakshmi:लक्ष्मी:ಲಕ್ಷ್ಮಿ laxmi:लक्ष्मी:ಲಕ್ಷ್ಮಿ geeta:गीता:ಗೀತಾ savita:सविता:ಸವಿತಾ kavita:कविता:ಕವಿತಾ manjula:मंजुला:ಮಂಜುಳಾ shobha:शोभा:ಶೋಭಾ radha:राधा:ರಾಧಾ sudha:सुधा:ಸುಧಾ asha:आशा:ಆಶಾ usha:उषा:ಉಷಾ
roopa:रूपा:ರೂಪಾ shilpa:शिल्पा:ಶಿಲ್ಪಾ pushpa:पुष्पा:ಪುಷ್ಪಾ saraswati:सरस्वती:ಸರಸ್ವತಿ parvati:पार्वती:ಪಾರ್ವತಿ jyoti:ज्योति:ಜ್ಯೋತಿ renuka:रेणुका:ರೇಣುಕಾ nagamma:नागम्मा:ನಾಗಮ್ಮ anjali:अंजलि:ಅಂಜಲಿ
poonam:पूनम:ಪೂನಂ fatima:फ़ातिमा:ಫಾತಿಮಾ zeenat:ज़ीनत:ಜೀನತ್ manjunath:मंजुनाथ:ಮಂಜುನಾಥ anita:अनीता:ಅನಿತಾ sangeeta:संगीता:ಸಂಗೀತಾ seeta:सीता:ಸೀತಾ rani:रानी:ರಾಣಿ bai:बाई:ಬಾಯಿ begum:बेगम:ಬೇಗಂ bano:बानो:ಬಾನು khan:ख़ान:ಖಾನ್
singh:सिंह:ಸಿಂಗ್ sharma:शर्मा:ಶರ್ಮಾ gowda:गौड़ा:ಗೌಡ reddy:रेड्डी:ರೆಡ್ಡಿ patil:पाटिल:ಪಾಟೀಲ್ shetty:शेट्टी:ಶೆಟ್ಟಿ naik:नाइक:ನಾಯ್ಕ್ hegde:हेगड़े:ಹೆಗಡೆ rao:राव:ರಾವ್ kumar:कुमार:ಕುಮಾರ್ priya:प्रिया:ಪ್ರಿಯಾ divya:दिव्या:ದಿವ್ಯಾ
deepa:दीपा:ದೀಪಾ neha:नेहा:ನೇಹಾ shanti:शांति:ಶಾಂತಿ shanta:शांता:ಶಾಂತಾ sharada:शारदा:ಶಾರದಾ bhagya:भाग्या:ಭಾಗ್ಯ sumitra:सुमित्रा:ಸುಮಿತ್ರಾ suma:सुमा:ಸುಮಾ latha:लता:ಲತಾ mamta:ममता:ಮಮತಾ rukmini:रुक्मिणी:ರುಕ್ಮಿಣಿ
padma:पद्मा:ಪದ್ಮಾ vijaya:विजया:ವಿಜಯಾ jaya:जया:ಜಯಾ maya:माया:ಮಾಯಾ chaya:छाया:ಛಾಯಾ aarti:आरती:ಆರತಿ bharati:भारती:ಭಾರತಿ shalini:शालिनी:ಶಾಲಿನಿ nandini:नंदिनी:ನಂದಿನಿ ashwini:अश्विनी:ಅಶ್ವಿನಿ rajeshwari:राजेश्वरी:ರಾಜೇಶ್ವರಿ
bhavani:भवानी:ಭವಾನಿ gowri:गौरी:ಗೌರಿ gauri:गौरी:ಗೌರಿ ganga:गंगा:ಗಂಗಾ yamuna:यमुना:ಯಮುನಾ ratna:रत्ना:ರತ್ನಾ swati:स्वाति:ಸ್ವಾತಿ sneha:स्नेहा:ಸ್ನೇಹಾ kavya:काव्या:ಕಾವ್ಯಾ ramya:रम्या:ರಮ್ಯಾ soumya:सौम्या:ಸೌಮ್ಯಾ
shabana:शबाना:ಶಬಾನಾ salma:सलमा:ಸಲ್ಮಾ ayesha:आयशा:ಆಯೇಷಾ rajani:रजनी:ರಜನಿ mala:माला:ಮಾಲಾ leela:लीला:ಲೀಲಾ neelamma:नीलम्मा:ನೀಲಮ್ಮ yellamma:येल्लम्मा:ಯಲ್ಲಮ್ಮ gangamma:गंगम्मा:ಗಂಗಮ್ಮ`;

// Short forms and product names, exactly as a reader of that script would see them printed.
const SHORT = `anm:एएनएम:ಎಎನ್‌ಎಂ anc:एएनसी:ಎಎನ್‌ಸಿ pnc:पीएनसी:ಪಿಎನ್‌ಸಿ bp:बीपी:ಬಿಪಿ hb:एचबी:ಎಚ್‌ಬಿ tb:टीबी:ಟಿಬಿ ors:ओआरएस:ಒಆರ್‌ಎಸ್ bcg:बीसीजी:ಬಿಸಿಜಿ sms:एसएमएस:ಎಸ್‌ಎಂಎಸ್ whatsapp:व्हाट्सऐप:ವಾಟ್ಸಾಪ್ fhir:एफ़एचआईआर:ಎಫ್‌ಎಚ್‌ಐಆರ್
chrome:क्रोम:ಕ್ರೋಮ್ wispr:विस्पर:ವಿಸ್ಪರ್ flow:फ़्लो:ಫ್ಲೋ vaani:वाणी:ವಾಣಿ kg:किलो:ಕೆಜಿ ward:वार्ड:ವಾರ್ಡ್ baby:बेबी:ಬೇಬಿ by:बाय:ಬೈ iron:आयरन:ಐರನ್ calcium:कैल्शियम:ಕ್ಯಾಲ್ಸಿಯಂ paracetamol:पैरासिटामोल:ಪ್ಯಾರಸಿಟಮಾಲ್
folic:फ़ोलिक:ಫೋಲಿಕ್ acid:एसिड:ಆಸಿಡ್ polio:पोलियो:ಪೋಲಿಯೋ visit:विज़िट:ವಿಸಿಟ್ report:रिपोर्ट:ರಿಪೋರ್ಟ್ monthly:मंथली:ಮಂತ್ಲಿ weight:वेट:ವೇಟ್ high:हाई:ಹೈ risk:रिस्क:ರಿಸ್ಕ್ yes:यस:ಯೆಸ್ no:नो:ನೋ ok:ओके:ಓಕೆ okay:ओके:ಓಕೆ
next:नेक्स्ट:ನೆಕ್ಸ್ಟ್ who:हू:ಹೂ is:इज़:ಈಸ್ the:द:ದ and:एंड:ಅಂಡ್ was:वॉज़:ವಾಸ್ gave:गेव:ಗೇವ್ month:मंथ:ಮಂತ್ months:मंथ्स:ಮಂತ್ಸ್`;

const fold = w => w.toLowerCase().replace(/ee|ii|ea/g, 'i').replace(/oo|uu|ou/g, 'u').replace(/aa/g, 'a').replace(/ph/g, 'f').replace(/([td])h/g, '$1').replace(/w/g, 'v').replace(/(.)\1/g, '$1').replace(/h$/, '');
const table = (text, key) => new Map(text.split(/\s+/).map(row => { const [roman, hi, kn] = row.split(':'); return [key(roman), { hi, kn }]; }));
const names = table(NAMES, fold), short = table(SHORT, w => w);

// A name on no list: letter by letter. Roman does not say which vowels are long, so this is readable rather than perfect.
// Unicode lays Devanagari and Kannada out in the same order, so the Kannada letter is the Hindi one moved by a fixed step.
const STEP = 0x0C80 - 0x0900, VIRAMA = '्';
const CONSONANT = { ksh: 'क्ष', chh: 'छ', sh: 'श', ch: 'च', kh: 'ख', gh: 'घ', th: 'थ', dh: 'ध', ph: 'फ', bh: 'भ', jh: 'झ', k: 'क', g: 'ग', j: 'ज', t: 'त', d: 'द', n: 'न', p: 'प', b: 'ब', m: 'म',
  y: 'य', r: 'र', l: 'ल', v: 'व', w: 'व', s: 'स', h: 'ह', f: 'फ', z: 'ज', q: 'क', c: 'क', x: 'क्स' };
const VOWEL = { aa: ['आ', 'ा'], ai: ['ऐ', 'ै'], au: ['औ', 'ौ'], ee: ['ई', 'ी'], ii: ['ई', 'ी'], oo: ['ऊ', 'ू'], uu: ['ऊ', 'ू'], ou: ['औ', 'ौ'], a: ['अ', ''], i: ['इ', 'ि'], u: ['उ', 'ु'], e: ['ए', 'े'], o: ['ओ', 'ो'] };
const PIECE = /ksh|chh|sh|ch|kh|gh|th|dh|ph|bh|jh|aa|ai|au|ee|ii|oo|uu|ou|[a-z]/g;
function letters(word, lang) {
  const parts = word.toLowerCase().match(PIECE) ?? [];
  let out = '';
  parts.forEach((p, i) => {
    const last = i === parts.length - 1, before = CONSONANT[parts[i - 1]], next = parts[i + 1];
    if (VOWEL[p]) {
      if (!before) out += VOWEL[p][0];
      else out += last && p === 'a' ? 'ा' : last && p === 'i' && lang === 'hi' ? 'ी' : VOWEL[p][1];
      return;
    }
    if ((p === 'n' && /^(k|kh|g|gh|ch|chh|j|jh|t|th|d|dh)$/.test(next)) || (p === 'm' && /^(p|ph|b|bh)$/.test(next))) { out += out ? 'ं' : CONSONANT[p] + VIRAMA; return; }
    if (p === 'm' && last && lang === 'kn' && out) { out += 'ं'; return; }
    out += CONSONANT[p === 'th' && lang === 'kn' ? 't' : p];
    if (CONSONANT[next] || (last && lang === 'kn')) out += VIRAMA;
  });
  return lang === 'hi' ? out : [...out].map(c => String.fromCharCode(c.charCodeAt(0) + STEP)).join('');
}

const word = (w, lang) => {
  const low = w.toLowerCase(), listed = (short.get(low) ?? names.get(fold(low)))?.[lang];
  return lang === 'hi' ? WORDS.get(low) ?? listed ?? HINDI_SPELLING.get(low) ?? letters(w, lang) : listed ?? letters(w, lang);
};

const OTHER = { hi: /[\u0C80-\u0CFF\u200C\u200D]+/g, kn: /[\u0900-\u0963\u0966-\u097F]+/g, en: /[\u0900-\u0963\u0966-\u097F]+|[\u0C80-\u0CFF\u200C\u200D]+/g };
/** The same text with every word in the letters of `lang`: hi, kn or en. Digits and signs stay. */
export function inScript(text, lang) {
  const roman = String(text ?? '').replace(OTHER[lang], toRoman);
  if (lang === 'en') return roman;
  return roman.replace(/(?<=[a-z])['’]s\b/gi, '').replace(/[A-Za-z]+(?:-[A-Za-z]+)*/g, w => (w.includes('-') && !WORDS.has(w.toLowerCase()) ? w.split('-').map(p => word(p, lang)).join('-') : word(w, lang)));
}
// Hindi voices need Hindi letters.
export const toSpeech = text => inScript(text, 'hi');
