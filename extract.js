// Rule-based field extraction from a normalised sentence. A value that was not said stays null.
import { findSymptoms, namesNoSymptom } from './symptoms.js';

const NUM = '(\\d+(?:\\.\\d+)?)';
// Up to four filler words between a label and its number, never jumping over another label.
const GAP = '(?:\\s+(?!by\\b|over\\b|bp\\b|hb\\b|weight\\b|vajan\\b)[a-z]+){0,4}?\\s+';

const KILO = 'kg|kgs|kilo|kilos|kilogram|kilograms';

const WEEKDAYS = [
  [0, /\b(sunday|ravivaar|ravivar|itvaar|itwar)\b/], [1, /\b(monday|somvaar|somvar|somwar)\b/],
  [2, /\b(tuesday|mangalvaar|mangalvar|mangalwar)\b/], [3, /\b(wednesday|budhvaar|budhvar|budhwar)\b/],
  [4, /\b(thursday|guruvaar|guruvar|guruwar|veervar)\b/], [5, /\b(friday|shukravaar|shukravar|shukrawar)\b/],
  [6, /\b(saturday|shanivaar|shanivar|shaniwar)\b/],
];

const MEDICINES = [
  ['iron', /\b(iron|ifa|folic)\b/], ['calcium', /\bcalcium\b/], ['ORS', /\bors\b/],
  ['paracetamol', /\bparacetamol\b/], ['vaccine', /\b(vaccine|vaccination|teeka|tika|teeke|polio|bcg)\b/],
];

export const addDays = (iso, days) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const nextWeekday = (today, day) => {
  const now = new Date(`${today}T00:00:00Z`).getUTCDay();
  return addDays(today, ((day - now + 7) % 7) || 7);
};

// "2 hafte pehle" is a time span, not a reading.
const isTimeSpan = (s, match) => /^\s+(hafte|hafta|din|mahine|mahina|mahino|months?|saal|weeks?|days?|years?|baje|hours?)\b/.test(s.slice(match.index + match[0].length));

// "iron nahi diya", "refused iron", "iron is pending": mentioned, but not given today.
const NOT_GIVEN_AFTER = 'nahi|nai|not|never|pending|finished|(?:she )?refused|stopped|unavailable|will|to be|needed|due|missed|over|out of|baaki|baki|khatam|khatm|khatma|mana|band|denge|dungi|doongi|dena|deni|chahiye';
const NOT_GIVEN_BEFORE = 'no|not|never|without|refused?|refuses|refusing|declined|stop|stopped|skipped|missed|out of|need|needs|needed|will|should|must|forgot|advised?|told|asked|pending';
const negated = (s, words) =>
  new RegExp(`\\b(?:${words})(?:\\s+(?:tablets?|goli|goliyan|ki|ka|ko|dawai|abhi|bhi|kal|lene|khane|se|was|were|is|are|has|have|stock|yet|still))*\\s+(?:${NOT_GIVEN_AFTER})\\b(?! shuru)`).test(s) ||
  new RegExp(`\\b(?:${NOT_GIVEN_BEFORE})(?:\\s+(?:to|give|given|giving|take|taken|taking|get|receive|received|start|eat|eating|be|been|her|him|any|the|some|yet|of|more)){0,5}\\s+(?:${words})\\b`).test(s);

// A past reading, or a relative's, is never today's reading for this patient.
const READING = 'bp|hb|hemoglobin|haemoglobin|weight|vajan|wajan|wazan';
const NOT_HERS = 'last|previous|past|earlier|pichhl[aei]|pichl[aei]|pichal[aei]|husband|mother|father|sister|brother|pati|saas|sasur';
const PAST_AFTER = '(?:(?:was|is|tha|thi|in|on|the)\\s+)*(?:(?:last|previous|pichhl[aei]|pichl[aei])\\s+(?:month|week|visit|time|mahine|hafte|baar)|yesterday|\\d+\\s+(?:days?|weeks?|months?)\\s+ago|\\d+\\s+(?:din|hafte|mahine)\\s+(?:pehle|pahle))\\b';
const FIELD_OF = label => (label === 'bp' ? 'bp' : label === 'hb' || label.endsWith('globin') ? 'hb' : 'weight_kg');
function notCurrent(s) {
  const before = [...s.matchAll(new RegExp(`\\b(?:${NOT_HERS})(?:\\s+(?!today\\b|now\\b|aaj\\b|abhi\\b)[a-z]+){0,2}?\\s+(${READING})\\b`, 'g'))];
  const after = [...s.matchAll(new RegExp(`\\b(${READING})(?:\\s+[a-z]+){0,4}?\\s+[\\d.]+(?:\\s+(?:by|over|kg|kilo)\\s*[\\d.]*)?\\s*${PAST_AFTER}`, 'g'))];
  return [...new Set([...before, ...after].map(m => FIELD_OF(m[1])))];
}

// "did not come on Friday" and "last Friday" are history, not the next visit.
function isFollowUpDay(s, re) {
  const m = s.match(re);
  if (!m) return false;
  // Only the words since any other weekday: "not Monday, Friday" means Friday.
  const near = s.slice(0, m.index).trim().split(' ').slice(-4).join(' ').replace(/.*(day|vaar|var)\b/, '');
  const then = s.slice(m.index + m[0].length).trim().split(' ').slice(0, 3).join(' ');
  if (/\b(next|follow|agla|agli|check ?up|back|return|will)\b/.test(near)) return true;
  return !/\b(last|past|previous|pichhl[aei]|pichl[aei]|not|did|came|visited|went|missed|since)\b/.test(near) && !/\b(nahi|nai|(aayi|aaya|aai|gayi|gaya) (thi|tha)|came|visited)\b/.test(then);
}

// ---------- the next visit's date ----------
const MONTHS = 'january february march april may june july august september october november december'.split(' ');
const MONTH = `(${MONTHS.map(m => (m === 'may' ? m : `${m.slice(0, 3)}(?:${m.slice(3)}|${m === 'september' ? 't' : ''})`)).join('|')})`;
const COMING_BACK = /\b(?:next|follow|agla|agli|agle|check ?up|visits?|back|return|again|phir|dobara|come|coming|aana|aaungi|aungi|aaunga|jaana|jana|jaungi|jaunga|go|going|will|see|barut\w*|hogut\w*)\b/;
const NOT_A_VISIT = /\b(?:delivery|delivered|due date|edd|lmp|period|born|birth|janm|paida|last|pichhl[aei]|since|came|went|visited|started|fell|aayi thi|aaya tha|gayi thi)\b/;
const addMonths = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`), day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d.toISOString().slice(0, 10);
};
const realDate = (y, m, d) => {
  const t = new Date(Date.UTC(y, m, d));
  return t.getUTCMonth() === ((m % 12) + 12) % 12 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
};
// "20 December", "20 tarikh", "2 hafte baad", "after two weeks", "parso". Returns { date, rest }: the sentence without the date,
// so its numbers are never read as a BP or a month of pregnancy. date null = a date was said but cannot be used.
function spokenNextVisit(s, today) {
  const none = { rest: s };
  const [y, m] = today.split('-').map(Number);
  const usable = match => {
    const before = s.slice(0, match.index).split(' ').slice(-6).join(' ');
    const after = s.slice(match.index + match[0].length).trim().split(' ').slice(0, 4).join(' ');
    return !NOT_A_VISIT.test(before) && !/^(?:ko |ke |mein |the )?(?:delivery|due|delivered|born)\b/.test(after) && !/\b(?:aayi|aaya|gayi|gaya) (?:thi|tha)\b/.test(after);
  };
  const cut = match => `${s.slice(0, match.index)} ${s.slice(match.index + match[0].length)}`.replace(/\s+/g, ' ').trim();
  const day = s.match(new RegExp(`\\b(\\d{1,2})(?: (?:st|nd|rd|th))?(?: of)? ${MONTH}\\b`)), named = day ?? s.match(new RegExp(`\\b${MONTH} (\\d{1,2})\\b(?! by\\b)`));
  if (named) {
    const [d, name] = day ? [Number(day[1]), day[2]] : [Number(named[2]), named[1]];
    if (!usable(named)) return { rest: cut(named) };
    const month = MONTHS.findIndex(x => x.startsWith(name.slice(0, 3)));
    let date = realDate(y, month, d);
    // January said in December is next January; "2 December" said on the 12th is the past.
    if (date && date < today) date = month + 1 < m ? realDate(y + 1, month, d) : null;
    return date === today ? { rest: cut(named) } : { date, rest: cut(named) };
  }
  const dayOnly = s.match(/\b(\d{1,2})(?: (?:st|nd|rd|th))? (?:tarikh|tareekh|tariq|tarik|date)\b/) ?? (COMING_BACK.test(s) ? s.match(/\bon (?:the )?(\d{1,2})(?: (?:st|nd|rd|th))?\b(?! (?:by|over|tablets?)\b)/) : null);
  if (dayOnly) {
    if (!usable(dayOnly)) return { rest: cut(dayOnly) };
    const d = Number(dayOnly[1]);
    let date = realDate(y, m - 1, d);
    if (!date || date <= today) date = realDate(m === 12 ? y + 1 : y, m % 12, d);
    return { date, rest: cut(dayOnly) };
  }
  const UNIT = '(din|days?|hafte|hafta|weeks?|mahine|mahina|months?)';
  const span = s.match(new RegExp(`\\b(\\d{1,2}|a|an|ek|next|agle|agla) ${UNIT} (?:ke |ka )?(?:baad|later|mein|bad)\\b`)) ??
    s.match(new RegExp(`\\bafter (\\d{1,2}|a|an) ${UNIT}\\b`)) ??
    (COMING_BACK.test(s) ? s.match(new RegExp(`\\b(?:in|within) (\\d{1,2}|a|an) ${UNIT}\\b(?! (?:pregnan|of)\\w*)`)) ?? s.match(/\b(next|agle|agla) (week|weeks|hafte|hafta|month|mahine)\b/) : null);
  if (span && usable(span)) {
    const n = Number(span[1]) || 1;
    return { date: /^m/.test(span[2]) ? addMonths(today, n) : addDays(today, n * (/^d/.test(span[2]) ? 1 : 7)), rest: cut(span) };
  }
  const second = s.match(/\bday after tomorrow\b/) ?? (COMING_BACK.test(s) ? s.match(/\bparso\b/) : null);
  if (second && usable(second)) return { date: addDays(today, 2), rest: cut(second) };
  return none;
}

function bloodPressure(s) {
  const out = {};
  const pairs = [...s.matchAll(/(?<=^|\s)(\d{2,3})\s+(?:by|over|bata)\s+(\d{2,3})(?=\s|$)/g)];
  // Two different readings in one sentence: never choose for her.
  if (new Set(pairs.map(p => `${p[1]}/${p[2]}`)).size > 1) return { bpMentioned: true, unclear: ['bp'] };
  if (pairs.length) return { bp_systolic: Number(pairs[0][1]), bp_diastolic: Number(pairs[0][2]), bpMentioned: true };
  if (/\bbp (check )?(nahi|nai) (liya|kiya|hua|dekha|napa|le|ho)\b/.test(s)) return out;
  if (/\bbp (was |is )?not (been )?(taken|checked|measured|done)\b|\bnot (take|taken|check|checked|measure|measured) ([a-z]+ (s )?)?(the |her )?bp\b/.test(s)) return out;
  // "BP 140 90" without "by". Chrome often writes a spoken "BP" as "pe".
  const bare = s.match(/\b(?:bp|pe)\s+(\d{2,3})\s+(\d{2,3})(?=\s|$)/);
  if (bare && Number(bare[1]) >= 60 && Number(bare[1]) <= 250 && Number(bare[2]) >= 30 && Number(bare[2]) < Number(bare[1])) {
    return { bp_systolic: Number(bare[1]), bp_diastolic: Number(bare[2]), bpMentioned: true };
  }
  const lowerOnly = s.match(new RegExp(`\\b(?:by|over|neeche|niche|lower|bottom)${GAP}(\\d{2,3})(?=\\s|$)`));
  const upperOnly = s.match(new RegExp(`\\b(?:upar|upper|top)${GAP}(\\d{2,3})(?=\\s|$)`));
  if (lowerOnly) out.bp_diastolic = Number(lowerOnly[1]);
  if (upperOnly) out.bp_systolic = Number(upperOnly[1]);
  if (!lowerOnly && !upperOnly) {
    const single = s.match(new RegExp(`\\bbp${GAP}(\\d{2,3})(?=\\s|$)`));
    if (single) out.bp_systolic = Number(single[1]);
  }
  if (/\bbp\b/.test(s) || lowerOnly || upperOnly) out.bpMentioned = true;
  return out;
}

// A BP-sized number that nothing claims was probably a BP heard badly. It is never stored, only asked about.
const STRAY = /(?<![\d.])(\d{2,3})(?![\d.])(?!\s+(?:kgs?|kilos?|kilograms?|gram|grams|gm|g|goli|tablets?|rupay|rupaye|rupees|din|hafte|hafta|mahine|mahina|saal|baje|number|pills?|days?|weeks?|months?|years?)\b)/g;
function hasStrayBp(s, f) {
  if (f.bpMentioned || /\bbp\b/.test(s)) return false;
  // Set aside numbers that have their own label; whatever is left over is unexplained.
  const rest = s.replace(/\b(?:sugar|pulse|temperature|temp|bukhar|fever|jvara|hb|hemoglobin|haemoglobin|vajan|wajan|wazan|weight|ward)(?:\s+(?!pe\b)[a-z]+){0,2}\s+\d+(?:\.\d+)?/g, ' ').replace(/\b\d+(?:\.\d+)?\s+(?:degrees?|fever|bukhar)\b/g, ' ');
  return [...rest.matchAll(STRAY)].some(m => Number(m[1]) >= 60 && Number(m[1]) <= 250);
}

export function extract(sentence, today) {
  const { date, rest: s } = spokenNextVisit(sentence, today);
  const f = bloodPressure(s);
  if (hasStrayBp(s, f)) f.bpMentioned = true;
  // "140 ... upar 150" in one breath: two candidates, so ask rather than choose.
  if (f.bp_systolic != null !== (f.bp_diastolic != null)) {
    const claimed = f.bp_systolic ?? f.bp_diastolic;
    if (hasStrayBp(s.replace(/\bbp\b/g, ' ').replace(new RegExp(`\\b${claimed}\\b`), ' '), {})) {
      delete f.bp_systolic;
      delete f.bp_diastolic;
      f.unclear = ['bp'];
    }
  }

  const stale = notCurrent(s);
  if (stale.includes('bp') && (f.bp_systolic != null || f.bp_diastolic != null)) {
    delete f.bp_systolic;
    delete f.bp_diastolic;
    f.unclear = ['bp'];
  }

  const unclear = f.unclear ?? [];
  const take = (field, match) => {
    if (!match) return;
    if (isTimeSpan(s, match) || stale.includes(field)) unclear.push(field);
    else f[field] = Number(match[1]);
  };

  // "Hb 6 5": a decimal point was lost on the way. Ask, never cut it to 6. Counted things ("11 5 tablets") are separate numbers.
  const LOST_POINT = '(\\d{1,2}) (\\d)(?![\\d.])(?!\\s+(?:tablets?|goli|goliyan|iron|calcium|ors|mahine|mahina|months?|din|days?|hafte|hafta|weeks?|saal|years?|baje|baar|times?|ward|by|over)\\b)';
  const lost = label => new RegExp(`\\b(?:${label})${GAP}${LOST_POINT}`).test(s);
  if (lost('hb|hemoglobin|haemoglobin')) unclear.push('hb');
  else take('hb', s.match(new RegExp(`\\b(?:hb|hemoglobin|haemoglobin)${GAP}${NUM}`)));
  // "Pooja's Hb is low": Hb was said but no number, so it is asked for.
  if (f.hb == null && !unclear.includes('hb') && /\b(?:hb|hemoglobin)\b/.test(s) && !declined(s, 'hb|hemoglobin') && !/\b(?:what|which|who|how|kya|kitna|eshtu|test)\b/.test(s)) unclear.push('hb');

  const gramsOnly = s.match(/(?<![\d.])(\d{4})\s+(?:grams?|gm|g)\b/) || s.match(/\b(?:weight|vajan|wajan|wazan)\s+(?:[a-z]+\s+){0,2}(\d{3})\s+(?:grams?|gm|g)\b/);
  const kiloGram = s.match(new RegExp(`${NUM}\\s+(?:${KILO})\\s+(?:aur\\s+)?(\\d{2,3})\\s+(?:gram|grams|gm|g)\\b`));
  if (kiloGram) f.weight_kg = Math.round((Number(kiloGram[1]) + Number(kiloGram[2]) / 1000) * 1000) / 1000;
  else if (gramsOnly) f.weight_kg = Number(gramsOnly[1]) / 1000;
  else if (lost('weight|vajan|wajan|wazan') || new RegExp(`(?<!ward )(?<![\\d.])\\b\\d{1,2} \\d (?:${KILO})\\b`).test(s)) unclear.push('weight_kg');
  else take('weight_kg', s.match(new RegExp(`${NUM}\\s+(?:${KILO})\\b`)) ||
    s.match(new RegExp(`\\b(?:weight|vajan|wajan|wazan)${GAP}${NUM}`)));

  // "Rekha ka baby 1 month ka" is the baby's age, not a pregnancy.
  const babyAge = /\b(baby|newborn|navjaat|bachcha|bachchi|bachche|child)\b/.test(s) && !/\b(pregnant|pregnancy|anc|garbhvati|garbhwati)\b/.test(s);
  // Said right beside the baby ("baby 5 din ka", "5 days old"), so "next visit in 5 days" is never an age.
  const age = babyAge && (s.match(/\b(?:baby|newborn|navjaat|bachcha|bachchi|bachche)(?:\s+(?:is|s|ka|ki|abhi|now|only))*\s+(\d+)\s+(din|days?|hafte|hafta|weeks?|mahine|mahina|months?)\b(?!\s+(?:pehle|pahle|baad|ago|ke|later|mein|late)\b)/) ||
    s.match(/\b(\d+)\s+(din|days?|hafte|hafta|weeks?|mahine|mahina|months?)\s+(?:ka|ki|old)\b/));
  if (age) f.baby_age_days = Number(age[1]) * (/^d/.test(age[2]) ? 1 : /^[hw]/.test(age[2]) ? 7 : 30);
  const months = !babyAge && s.match(/(?<![\d.])(\d+(?:\.\d+)?)\s+(?:mahine|mahina|mahino|months?|tingalu)\b(?!\s+(?:pehle|pahle|baad|se|ago)\b)/);
  if (months) f.months_pregnant = Number(months[1]);
  if (unclear.length) f.unclear = unclear;

  const mentioned = MEDICINES.filter(([, re]) => re.test(s));
  const notGiven = mentioned.filter(([, re]) => negated(s, re.source.replaceAll('\\b', ''))).map(([name]) => name);
  const meds = mentioned.map(([name]) => name).filter(name => !notGiven.includes(name));
  const genericWords = 'goli|goliyan|tablet|tablets|medicines?|dawai|dava';
  if (!mentioned.some(([m]) => m === 'iron' || m === 'calcium') && new RegExp(`\\b(${genericWords})\\b`).test(s)) {
    if (negated(s, genericWords)) notGiven.push('tablet');
    else meds.push('tablet');
  }
  if (meds.length) f.medicines = meds;
  if (notGiven.length) f.notGiven = notGiven;

  if (meds.includes('vaccine') || /\b(immunisation|immunization|tikakaran)\b/.test(s)) f.visit_type = 'immunisation';
  else if (/\btb\b/.test(s)) f.visit_type = 'TB';
  else if (/\b(pnc|delivery ke baad)\b/.test(s)) f.visit_type = 'PNC';
  else if ((/\b(pregnant|pregnancy|anc|garbhvati|garbhwati)\b/.test(s) && !/\b(not|never) pregnant\b|\b(pregnant|garbhvati|garbhwati) (nahi|nai)\b/.test(s)) || f.months_pregnant != null) f.visit_type = 'ANC';
  else if (/\b(newborn|navjaat|baby)\b/.test(s)) f.visit_type = 'newborn';

  const { found, denied } = findSymptoms(s);
  if (found.length) f.symptoms = found;
  if (denied.length) f.noSymptoms = denied;
  if (!found.length && !denied.length && namesNoSymptom(s) && !questionType(s)) f.askSymptoms = true;
  // "Pooja's baby is moving less" is still about the pregnancy.
  if (found.includes('moves_less') && f.visit_type === 'newborn') delete f.visit_type;

  const day = WEEKDAYS.find(([, re]) => isFollowUpDay(s, re));
  if (date) f.follow_up_date = date;
  else if (date === null) f.dateUnclear = true;
  else if (day) f.follow_up_date = nextWeekday(today, day[0]);
  else if (/\b(kal|tomorrow)\b/.test(s) && /\b(check ?up|follow ?up|agla|agli|aana|jaana|next)\b/.test(s)) f.follow_up_date = addDays(today, 1);

  return f;
}

// True when the sentence carries any health information.
const ASIDE = ['notGiven', 'noSymptoms', 'dateUnclear'];
export const hasHealthInfo = f => Object.keys(f).some(k => !ASIDE.includes(k));
// Health data other than a date, used to tell a visit apart from a question or command.
export const hasCareData = f => Object.keys(f).some(k => k !== 'follow_up_date' && !ASIDE.includes(k));

export const isNo = s => /\b(nahi|nahin|nai|no|not|galat|wrong|incorrect)\b/.test(s);

// Only a plain yes confirms: every word must be part of saying yes.
const YES_WORDS = new Set('haan han haa ha sahi theek thik ok okay yes yeah yep yup correct right sure fine good absolutely confirm confirmed save bilkul ji'.split(' '));
const YES_FILLERS = new Set('hai he h hain save karo kar ekdam that it s its thats please sir ma am madam mam thank you thanks all these those they are numbers number sab sabhi sare saare ye yeh hi ivu ella ellavu ive ide'.split(' '));
export const isYes = s => {
  const words = s.split(' ');
  // "is that right" is a question; "that is right" and "yes it is correct" are answers.
  if (words[0] === 'is' || words[0] === 'are') return false;
  return words.some(w => YES_WORDS.has(w)) && words.every(w => YES_WORDS.has(w) || YES_FILLERS.has(w) || w === 'is');
};

export const isCancel = s => !/\b(not|never) ((want|going|to|please) ){0,3}(cancel|delete|discard)/.test(s) && !/\b(cancel|hata|chhod|chod|rehne) (\w+ )?(mat|nahi)\b|\bmat (cancel|hata)/.test(s) &&
  /\b(cancel|radd|rad kar|rehne do|rehne 2|chhod do|chod do|chhod 2|chod 2|hata do|hata 2)\b|\b(delete|discard)( (this|that|the|it|whole|visit|entry|record))*$/.test(s);

// "BP nahi liya", "weight not taken": she says it was not measured, so it is not asked again.
export const declined = (s, label) => new RegExp(`\\b(?:${label})\\b(?:\\s+[a-z]+){0,2}?\\s+(?:nahi|nai|not)\\b|\\b(?:not|nahi)\\s+(?:[a-z]+\\s+){0,3}?(?:${label})\\b`).test(s);

export const isSkip = s => /\b(not know|not sure|not (taken|measured|checked|take|measure|check|available|remember)|no idea|leave it|pata nahi|nahi pata|nahi (liya|kiya|dekha|napa|mila)|skip)\b/.test(s);

// She has made the referral: "referred Pooja", "referral done", "hospital bhej diya". A plan or a doubt ("should be referred") is not a referral.
const DID = 'diya|kiya|di|ki(?=$| hai| thi)|ho gay[aei]|ho gai|ho chuk[aei]|done|given|gave|made|sent|aytu|ayitu|agide';
const PLACE = 'anm|hospital|aspatal|aspatre\\w*|phc|chc|clinic|doctor';
const SENT = 'sent|bheja|bheji|bhej (?:diya|di|chuk[aei])|kaluhisid\\w*';
const REFERRED = new RegExp(`\\breferred\\b|\\brefer (?:kar )?(?:${DID})\\b|\\breferral (?:kar |de |bana |likh )?(?:${DID})\\b|\\b(?:gave|given|made|did|done)\\b.*\\breferral\\b|` +
  `^(?!.*\\b(?:reports?|message|photo|sample|sai[mn]pal|blood|khoon|home|ghar)\\b)(?:.*\\b(?:${SENT})\\b.*\\b(?:${PLACE})\\b|.*\\b(?:${PLACE})\\b.*\\b(?:${SENT})\\b)`);
const NOT_YET = /\b(?:not|nahi|nai|never|who|whom|should|needs?|must|will|shall|have to|has to|to be|going to|want|if|karna|karana|karani|karni|karung[ai]|karunga|karenge|karegi|madabeku|madbeku|madona|madi|madutt\w*|madt\w*)\b/;

// Words that make a sentence a question about the list, not a visit.
const ASKING = /\b(who|whom|where|what|which|kaun|kis|kisko|kiske|kiska|kahan|list|schedule|plan|homes?|houses?|visits)\b/;
// "tell me the high risk patients", "hai risk vale marij dikhao", "apayada rogigala patti"; or just "high risk".
const RISK = /\b(?:high ?risk|hai ?risk|jokhim|ganbhira|gambhira|at risk|risky|danger|khata?r[ae]|apaya\w*)\b/;
const ASKS_LIST = /\b(?:who|whom|which|what|lists?|show|give|tell|get|see|patients|women|people|how many|kaun|kis|kisko|kiske|kiska|kisak[aie]|kitne|dikha\w*|bata\w*|suchi|soochi|marij\w*|mareej\w*|yar\w*|yava|patti|toris\w*|kodi|heli|rogi\w*|pesh[ae]nt\w*|mahila\w*|aurat\w*|apayada pregnant)\b/;
const ONLY_RISK = /^(?:the )?(?:high ?risk|hai ?risk)(?: list)?$/;
// Visits already made: "list of visits done", "ho chuki visit dikhao", "mugida bhetigala patti". Not "visit not done", and not a count for the month.
const DONE = /\b(?:done|dan|completed?|finished|saved|past|previous|ho chuki|ho gay?i|hui|puri|pichha?li|pichli|kamplited|ka[mn]plit|mugida|mugisida|mugidide|agir[uo]\w*|agive|agide|ada|madida|hindina)\b/;
const VISITED = s => !/\b(?:not|nahi|nai|baaki|baki|chhoo?t\w*|chhuti|missed|overdue|due|left|pending|next|tomorrow|kal|this month|is mahine|report)\b/.test(s) && (!/\bhow many\b/.test(s) || /\b(?:today|aaj)\b/.test(s)) &&
  (/\b(?:who|whom|which)\b.*\b(?:(?:did|have) i (?:visit(?:ed)?|see|seen)|i (?:have )?visited)\b/.test(s) || /\bkiske (?:ghar|paas|yahan) ga(?:i|yi|ya) th[ia]\b|\bkisaki visit ki$|\bwho home hogidde\b|^nanu who visits$|^(?:my |meri |nanna )?(?:visits? ki list|visits? list|list of visits|bhetigala patti)\b/.test(s) ||
    (/\b(?:visits?|vijits|bheti\w*)\b/.test(s) && DONE.test(s) && (ASKS_LIST.test(s) || /^(?:my |the |all |today |aaj |ivattu )*(?:visits? (?:done|dan|completed)|(?:completed|past|previous|ho chuki|puri hui|ki hui|pichha?li|mugida|mugisida|agir[uo]\w*|ada|madida|hindina) (?:bheti\w*|visits?))(?: today| aaj)?$/.test(s))));
export const questionType = s => {
  // "help", "what can I say", "aap kya kar sakte ho".
  if (/^(?:please )?(?:help|madad|sahayata)(?: (?:me|please|karo|chahiye|beku|madi|kar 2|kijiye))*$/.test(s) ||
    /^(?:what|how) (?:can|should|do) (?:i|you) (?:do|say|ask|speak|use)\b(?: (?:it|this|here))?$/.test(s) || /^(?:aap |main |mujhe |yahan )?kya(?: kya)? (?:kar sakt[ei]|bol sakt[ei]|bolna|bolun|boloon|bolu|poochh? sakt[ei])(?: (?:ho|hai|hain|hoon|hun))?$/.test(s) || /^what (?:say|to say)$/.test(s)) return 'help';
  // "nanna monthly report ready maadu", "meri report dikhao"; a lab or blood report is something else.
  if (/\b(report|riport|repot|varadi|claim|klaim|klem)\b/.test(s) && !/\b(lab|blood|test|khoon|rakta|scan)\b/.test(s)) return 'report';
  if ((RISK.test(s) && ASKS_LIST.test(s)) || ONLY_RISK.test(s)) return 'highrisk';
  if (VISITED(s)) return 'done';
  if (/\b(referrals?|refer)\b/.test(s) && /\b(baaki|baki|pending|kitne|kitna|how many|who|whom|which|kaun|kiska|kiske|list|left|needs?)\b/.test(s)) return 'referrals';
  if (/\b(baaki|baki|overdue|missed|miss|chhoot|chhut|reh gay[aie]|rah gay[aie])\b/.test(s) && /\b(kaun|kiske|kis|kiska|who|whom|which|visits?|bheti\w*|ghar|homes?)\b/.test(s)) return 'overdue';
  if (/\b(today|aaj)\b/.test(s) && ASKING.test(s)) return 'today';
  if (/\banm\b/.test(s) && /\b(dekh|dekha|dekhi|saw|seen|checked|examined)\b/.test(s) && !/\b(not|nahi|nai|never)\b/.test(s)) return 'seen';
  if (/\btomorrow\b/.test(s) && (ASKING.test(s) || /\bfollow ?ups\b/.test(s))) return 'followups';
  if (/\bkal\b/.test(s) && /\b(kis|kisko|kiske|kiska|kaun|kahan|list)\b/.test(s)) return 'followups';
  if (/\bwho\b.*\b(visit|see)\b|\btomorrow s? ?visits?\b|\bvisits? tomorrow\b/.test(s) || /\bkiske (paas|yahan|ghar)\b/.test(s) || /\bkal\b.*\b(kiske|kis|kaun)\b/.test(s)) return 'followups';
  if (/\b(kitna kaam|kitne visit|kitni visit|kitani visit|kitna visit|how many visits|total visits)\b/.test(s) || (/\bthis month\b/.test(s) && /\b(visits|count|work|total|how)\b/.test(s))) return 'month';
  if (REFERRED.test(s) && !NOT_YET.test(s)) return 'referred';
  // Any other mention ("referrals", "need to refer Pooja") is answered with who is still to be referred. Nothing is marked.
  if (/\brefer(?:red|rals?)?\b/.test(s)) return 'referrals';
  return null;
};
