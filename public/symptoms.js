// Danger symptoms she says in words. A fixed list, matched by fixed patterns; never a model, never a diagnosis.
// Sources (docs/sources.md): CDC urgent maternal warning signs; WHO pre-eclampsia, newborn mortality and tuberculosis fact sheets.
// The number thresholds stay in rules.js, which is frozen. A medical officer should check both before real use.
import { dangerFlags as numberFlags, WARNINGS as NUMBER_WARNINGS, LIMITS, plausible } from './rules.js';

const BLOOD = '(?:khoon(?! ki (?:kami|jaanch|janch|dawai|report))|blood(?! (?:pressure|test|tests|report|sugar|group))|rakta\\w*)';
const HANDS_FACE = '(?:face|hands?|fingers|chehr\\w*|chehar\\w*|munh|muh|ha+th\\w*|mukha\\w*|kai)';
const SWELL = '(?:swelling|swollen|swelled|su+jan|soojan|suja|uta|bavu)';
const BABY = '(?:baby|newborn|navjaat|bachcha|bachche|bachchi|magu)';
const PAIN = '(?:dard|pain|ache|novu)';

// who: "anyone", "mother" (pregnant or just delivered), "baby", or null = written down but not a danger sign by itself.
// self: the pattern already contains its own "not" ("not feeding"), so a "nahi" beside it does not cancel it.
export const SYMPTOMS = {
  coughing_blood: { who: ['anyone'], re: new RegExp(`\\b(?:khansi|khaansi|cough\\w*|balgam|sputum|kemm\\w*)(?: \\w+){0,3} ${BLOOD}\\b|\\b${BLOOD}(?: \\w+){0,3} (?:cough\\w*|sputum|khansi|balgam)\\b`),
    roman: 'khansi mein khoon', hi: 'खाँसी में खून', en: 'coughing blood', kn: 'ಕೆಮ್ಮಿನಲ್ಲಿ ರಕ್ತ' },
  bleeding: { who: ['anyone'], re: new RegExp(`\\bbl(?:ee|i)ding\\w*|\\bbleeds?\\b|\\braktasrava?\\w*|\\brakt ?srav\\b|\\b(?:los(?:t|ing)|passing|vomiting) (?:a lot of |too much |much )?blood\\b|\\b${BLOOD}(?: (?:bahut|zyada|bhi|tez|abhi|thoda))* (?:aa|aaya|aya|aata|ata|a|bah|nikal|gir|ja|jaa|bar\\w*|hog\\w*|ki ulti)\\b`),
    roman: 'khoon beh raha hai', hi: 'खून बह रहा है', en: 'bleeding', kn: 'ರಕ್ತಸ್ರಾವ' },
  fits: { who: ['anyone'], re: /\b(?:fits(?! (?:well|in|into|the|her|him|perfectly))|phitsu?|seizures?|convuls\w*|mirgi|apasmara|selet\w*|jhata?ke|jhatka)\b|\b(?:a|having|had) fit\b(?! and)|\bfit (?:aay[aie]|aa|aai|pad\w*)\b|\bdaur[aei] (?:pad\w*|aa\w*|a|aya|aye)\b/,
    roman: 'daure', hi: 'दौरे', en: 'fits', kn: 'ಫಿಟ್ಸ್' },
  unconscious: { who: ['anyone'], re: /\b(?:unconscious|faint\w*|passed out|behosh\w*|prajne tapp\w*)\b/,
    roman: 'behoshi', hi: 'बेहोशी', en: 'fainting', kn: 'ಪ್ರಜ್ಞೆ ತಪ್ಪಿದೆ' },
  breathing: { who: ['anyone'], self: true, re: /\b(?:trouble|difficulty|difficult|problem|fast|rapid|heavy)(?: in| with)? breathing\b|\bbreathing(?: is| very| too| so)* (?:trouble|difficulty|difficult|problem|fast|heavy)\b|\bbreathless\w*|\bshort(?:ness)? of breath\b|\b(?:can|could) not breathe?\b|\bsaans (?:(?:lene|lena) (?:mein |me )?(?:bahut |zyada )?(?:dikkat|taklif|takleef|pareshani|mushkil)|(?:bahut )?(?:phool|tez|ful)\w*|nahi)\b|\busira\w*(?: \w+)? (?:tondare|kashta)\b/,
    roman: 'saans mein dikkat', hi: 'साँस में दिक्कत', en: 'trouble breathing', kn: 'ಉಸಿರಾಟದ ತೊಂದರೆ' },
  fever: { who: ['mother', 'baby'], re: /\b(?:fever|feverish|bukha+r|jvara?\w*|jwara?\w*)\b/,
    roman: 'bukhar', hi: 'बुखार', en: 'fever', kn: 'ಜ್ವರ' },
  headache: { who: ['mother'], re: new RegExp(`\\bheadaches?\\b|\\bhead (?:pain|ache)\\b|\\bs[ia]ra? ?(?:mein |me )?(?:bahut |tez |zyada |kaafi )*dard\\b|\\btale ?(?:tumba )?novu\\w*`),
    roman: 'sir dard', hi: 'सिर दर्द', en: 'headache', kn: 'ತಲೆನೋವು' },
  vision: { who: ['mother'], re: /\bblurr?\w*|\bdhu?ndh?a?la\w*|\b(?:vision|eyesight|nazar) (?:(?:is|has) )?(?:problem|change\w*|loss|kam|dhu\w*)\b|\bkannu ma(?:n|b)\w*/,
    roman: 'dhundhla dikhna', hi: 'धुंधला दिखना', en: 'blurred vision', kn: 'ಕಣ್ಣು ಮಂಜಾಗಿದೆ' },
  swelling_face: { who: ['mother'], re: new RegExp(`\\b${SWELL}(?: \\w+){0,4} ${HANDS_FACE}\\b|\\b${HANDS_FACE}(?: \\w+){0,4} ${SWELL}\\b`),
    roman: 'chehre ya haath par sujan', hi: 'चेहरे या हाथ पर सूजन', en: 'swelling of the face or hands', kn: 'ಮುಖ ಅಥವಾ ಕೈ ಊತ' },
  belly_pain: { who: ['mother'], re: new RegExp(`\\b(?:stomach|belly|tummy|abdom\\w*|pet|hotte)(?: (?:mein|me|is|bahut|tez|zyada|severe|bad))* ?${PAIN}\\w*|\\bpain in (?:the |her )?(?:stomach|belly|tummy|abdomen)\\b`),
    roman: 'pet dard', hi: 'पेट दर्द', en: 'belly pain', kn: 'ಹೊಟ್ಟೆ ನೋವು' },
  water_broke: { who: ['mother'], re: /\bwaters? (?:has |have )?(?:broke|broken|leak\w*)\b|\b(?:fluid|water) (?:is )?leak\w*|\bleaking (?:fluid|water)\b|\b(?:paani|pani) (?:ki thaili|chhoot|chhut|toot|nikal|gir)\w*/,
    roman: 'paani nikalna', hi: 'पानी निकलना', en: 'water leaking', kn: 'ನೀರು ಹೋಗುತ್ತಿದೆ' },
  moves_less: { who: ['mother', 'baby'], self: true, re: new RegExp(`\\b${BABY}(?: \\w+){0,3} (?:not (?:moving|kicking|move|kick)|(?:moving|kicking|moves|kicks) (?:less|very less|little)|less (?:movement|moving)|movements? (?:(?:is|has|very|bahut|ho) )*(?:less|kam|stopped|reduced|slow\\w*|band|nahi)|stopped (?:moving|kicking)|hil\\w* (?:\\w+ )?(?:nahi|kam|band)|(?:nahi|kam) hil\\w*)\\b|\\b(?:no|less|reduced) (?:fetal |foetal |baby )?movements?\\b`),
    roman: 'bachcha kam hil raha hai', hi: 'बच्चा कम हिल रहा है', en: 'baby moving less', kn: 'ಮಗುವಿನ ಚಲನೆ ಕಡಿಮೆ' },
  not_feeding: { who: ['baby'], self: true, re: /\b(?:not|stopped|refus\w*|poor\w*)(?: \w+)? (?:feed\w*|drink\w*|suck\w*|breastfeed\w*|taking milk|milk)\b|\bfeeding (?:problem|is poor|poorly)\w*|\b(?:doodh|dudh|milk|halu) (?:\w+ )?(?:nahi|not|band)\b/,
    roman: 'doodh nahi pee raha', hi: 'दूध नहीं पी रहा', en: 'not feeding', kn: 'ಹಾಲು ಕುಡಿಯುತ್ತಿಲ್ಲ' },
  cold: { who: ['baby'], re: new RegExp(`\\b(?:feels?|feeling|body|skin|${BABY} is)(?: (?:is|very|so))* cold\\b|\\bcold to touch\\b|\\b(?:sharir|badan|${BABY}|ha+th|pair)(?: \\w+){0,2} (?:thand|thanda|thande|thandi)\\b|\\btannag\\w*`),
    roman: 'sharir thanda', hi: 'शरीर ठंडा', en: 'feels cold', kn: 'ಮೈ ತಣ್ಣಗಿದೆ' },
  weak: { who: ['baby'], self: true, re: new RegExp(`\\bweak cry\\w*|\\b(?:limp|drowsy|unresponsive|sust|susta)\\b|\\bnot crying\\b|\\b(?:very|too|always) sleepy\\b|\\bro\\w* nahi\\b|\\bnahi ro\\b`),
    roman: 'bachcha sust hai', hi: 'बच्चा सुस्त है', en: 'weak or drowsy', kn: 'ಮಗು ಸುಸ್ತಾಗಿದೆ' },
  yellow: { who: ['baby'], re: new RegExp(`\\b(?:jaundice|piliya|peeliya|kamale)\\b|\\byellow (?:skin|eyes|palms?|soles?)\\b|\\b(?:skin|eyes?|palms?|soles?|body|sharir|aankh\\w*|ha+th|pair|${BABY})(?: \\w+){0,2} (?:yellow|peel[aei])\\b`),
    roman: 'sharir peela', hi: 'शरीर पीला', en: 'yellow skin', kn: 'ಮೈ ಹಳದಿ' },
  dizzy: { who: ['mother'], re: /\b(?:dizz\w*|giddy|giddiness|chakkar|tale ?suttu\w*)\b/,
    roman: 'chakkar', hi: 'चक्कर', en: 'dizziness', kn: 'ತಲೆಸುತ್ತು' },
  vomiting: { who: null, re: /\b(?:vomit\w*|ulti|ultiyan|ultiyaan|vanti\w*)\b/, roman: 'ulti', hi: 'उल्टी', en: 'vomiting', kn: 'ವಾಂತಿ' },
  cough: { who: null, re: /\b(?:cough\w*|khansi|khaansi|kemm\w*)\b/, roman: 'khansi', hi: 'खाँसी', en: 'cough', kn: 'ಕೆಮ್ಮು' },
  swelling: { who: null, re: new RegExp(`\\b${SWELL}\\b`), roman: 'sujan', hi: 'सूजन', en: 'swelling', kn: 'ಊತ' },
};

// "no bleeding", "bukhar nahi hai", "no fever bleeding or fits" - but "bleeding nahi ruk rahi" is bleeding that does not stop.
const FILLER = '(?:any|a|the|or|ya|kisi|tarah|ka|ki|have|has|had|having|got|high|heavy|severe|more|is|signs?|of|fever|bukhar|headache|fits|bleeding|swelling|pain)';
const NO_BEFORE = new RegExp(`\\b(?:no|not|without|never|koi|kuch|na)(?: ${FILLER})* $`);
const NO_AFTER = /^\s*(?:(?:bhi|abhi|aur|kuch|koi|hai|ho|hui|hua|aa|aaya|aayi|is|was|now|at all|today|aaj|ya \w+|or \w+)\s+)*(?:nahi|nai|no|not|band ho|stopped|khatam)\b(?! (?:ruk|band|stop|going|kam|ja|jaa|theek|getting|controlled))/;
const KOI = /\b(?:koi|kuch)(?: \w+)* $/;
// "come if there is bleeding", "agar bleeding ho": advice, not a finding.
const CONDITION = /\b(?:if|agar|unless|in case)(?: \w+){0,5} $/;
const RELATIVE = /\b(?:husband|father|brother|sister|pati|sasur|saas|bhai|behan)(?: \w+){0,3} $/;
const MILD = /\b(?:mild|slight|little|halka|halki|thoda|thodi|svalpa)(?: \w+)? $/;

// Returns what she reported and what she said is not there.
export function findSymptoms(sentence) {
  const found = [], denied = [];
  let s = sentence;
  for (const [key, { re, self }] of Object.entries(SYMPTOMS)) {
    const m = s.match(re);
    if (!m) continue;
    const before = s.slice(0, m.index), after = s.slice(m.index + m[0].length);
    if (CONDITION.test(before) || RELATIVE.test(before) || (['headache', 'belly_pain'].includes(key) && MILD.test(before))) continue;
    // "koi bleeding" alone is not a no; it needs its "nahi".
    const no = !self && ((NO_BEFORE.test(before) && !(KOI.test(before) && !NO_AFTER.test(after))) || NO_AFTER.test(after));
    (no ? denied : found).push(key);
    // The same words are not counted twice ("khansi mein khoon aaya", "swelling on her face").
    if (key === 'coughing_blood' || key === 'swelling_face') s = `${before} ${after}`;
  }
  // A measured fever: 100.4 F (CDC) or 38 C and above.
  const t = sentence.match(/\b(?:temperature|temp|tapman|fever|bukhar|jvara)(?: [a-z]+){0,3} (\d{2,3}(?:\.\d+)?)\b/);
  if (t && ((t[1] >= 100.4 && t[1] <= 110) || (t[1] >= 38 && t[1] <= 43)) && !found.includes('fever') && !denied.includes('fever')) found.push('fever');
  return { found, denied };
}

const isBaby = (d, p) => p?.kind === 'newborn' || (!p && d.visit_type === 'newborn');
const isMother = (d, p) => p?.kind === 'pregnant' || p?.kind === 'mother' || (p?.kind !== 'newborn' && ['ANC', 'PNC'].includes(d.visit_type)) || (!isBaby(d, p) && d.months_pregnant != null);

// Every danger sign for this visit: the frozen number rules first, then what she described.
export function dangerFlags(draft, patient) {
  const flags = numberFlags(draft, patient);
  if (!draft) return flags;
  const high = (field, limit) => draft[field] != null && plausible(field, draft[field]) && draft[field] >= limit;
  // High BP can also start in the weeks after birth (CDC), so the same limits apply to a mother who has delivered.
  if (!flags.includes('bp_pregnancy') && (patient?.kind === 'mother' || draft.visit_type === 'PNC') &&
    (high('bp_systolic', LIMITS.pregnancyBpSystolic) || high('bp_diastolic', LIMITS.pregnancyBpDiastolic))) flags.push('bp_postnatal');
  const is = { anyone: true, mother: isMother(draft, patient), baby: isBaby(draft, patient) };
  for (const key of draft.symptoms ?? []) if (SYMPTOMS[key]?.who?.some(w => is[w])) flags.push(key);
  return flags;
}

// Symptoms that can only be the mother's, so "Rekha is bleeding" is not her newborn.
export const MOTHERS_OWN = ['bleeding', 'headache', 'vision', 'swelling_face', 'belly_pain', 'water_broke'];
export const symptomWords = (keys, lang) => keys.map(k => SYMPTOMS[k]?.[lang] ?? k).join(', ');

const warn = text => Object.fromEntries(Object.entries(SYMPTOMS).filter(([, x]) => x.who).map(([key, x]) => [key, text(x)]));
const BP_POSTNATAL = 'Dhyan dijiye: delivery ke baad BP zyada hai. Aaj hi ANM ko refer karein.';
// Symptoms say "now", not "today": bleeding or fits should not wait.
export const WARNINGS = { ...NUMBER_WARNINGS, bp_postnatal: BP_POSTNATAL, ...warn(x => `Dhyan dijiye: ${x.roman}. Abhi ANM ko refer karein.`) };
export const WARNINGS_EN = { bp_postnatal: 'Warning: blood pressure is high after delivery. Refer to the ANM today.', ...warn(x => `Warning: ${x.en}. Refer to the ANM now.`) };
export const WARNINGS_KN = { bp_postnatal: 'ಎಚ್ಚರಿಕೆ: ಹೆರಿಗೆಯ ನಂತರ ಬಿಪಿ ಹೆಚ್ಚಾಗಿದೆ. ಇಂದೇ ಎಎನ್‌ಎಂ ಬಳಿ ಕಳುಹಿಸಿ.', ...warn(x => `ಎಚ್ಚರಿಕೆ: ${x.kn}. ಈಗಲೇ ಎಎನ್‌ಎಂ ಬಳಿ ಕಳುಹಿಸಿ.`) };
export const isUrgent = flag => Boolean(SYMPTOMS[flag]);
